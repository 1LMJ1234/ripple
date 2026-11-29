'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { atomicWriteFile, protectedCacheFiles } = require('./services/music/cache');

const MAX_RECORD_BYTES = 2 * 1024 * 1024;
function validEnvelope(envelope, version) {
  return Boolean(envelope && Number.isInteger(envelope.version) && envelope.version >= 1 && envelope.version <= version
    && envelope.data && typeof envelope.data === 'object' && !Array.isArray(envelope.data));
}
function safeId(id) {
  if (typeof id !== 'string' || !id || id.length > 512) throw new Error('歌曲 ID 无效');
  return crypto.createHash('sha256').update(id).digest('hex');
}
function inside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

class VersionedStore {
  constructor(directory, name, { maxBytes = MAX_RECORD_BYTES, version = 1 } = {}) {
    this.directory = directory;
    this.target = path.join(directory, `${name}.json`);
    this.backup = path.join(directory, `${name}.backup.json`);
    this.maxBytes = maxBytes;
    this.version = version;
    this.queue = Promise.resolve(); this.pendingWrites = 0;
  }
  async read() {
    for (const target of [this.target, this.backup]) {
      try {
        const stat = await fs.promises.stat(target);
        if (!stat.isFile() || stat.size > this.maxBytes) continue;
        const envelope = JSON.parse(await fs.promises.readFile(target, 'utf8'));
        if (!validEnvelope(envelope, this.version)) continue;
        return { data: envelope.data, recovered: target === this.backup, version: this.version };
      } catch {}
    }
    return { data: {}, recovered: false, version: this.version };
  }
  write(data, { isCurrent } = {}) {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return Promise.reject(new Error('数据记录无效'));
    const raw = JSON.stringify({ version: this.version, updatedAt: Date.now(), data });
    if (Buffer.byteLength(raw) > this.maxBytes) return Promise.reject(new Error('数据超过安全上限'));
    this.pendingWrites += 1;
    const job = this.queue.then(async () => {
      const ensureCurrent = () => {
        if (typeof isCurrent === 'function' && !isCurrent()) {
          const error = new Error('记录提交已取消'); error.name = 'AbortError'; throw error;
        }
      };
      ensureCurrent();
      await fs.promises.mkdir(this.directory, { recursive: true });
      // Preserve only a valid snapshot; a corrupt primary must not replace the
      // last usable backup during recovery.
      try {
        const stat = await fs.promises.stat(this.target);
        if (stat.isFile() && stat.size <= this.maxBytes) {
          const previous = JSON.parse(await fs.promises.readFile(this.target, 'utf8'));
          if (validEnvelope(previous, this.version)) await atomicWriteFile(this.backup, JSON.stringify(previous));
        }
      } catch (error) { if (!['ENOENT'].includes(error?.code) && !(error instanceof SyntaxError)) throw error; }
      // Cancellation may discard a queued commit. Once atomic replacement
      // starts, finish it so neither the primary nor its backup is truncated.
      ensureCurrent();
      await atomicWriteFile(this.target, raw);
      return { ok: true, version: this.version };
    });
    this.queue = job.catch(() => {}).finally(() => { this.pendingWrites -= 1; });
    return job;
  }
}

class MatchStore {
  constructor(directory) { this.directory = directory; this.jobs = new Map(); }
  store(id) {
    const key = safeId(id);
    if (!this.jobs.has(key)) this.jobs.set(key, new VersionedStore(this.directory, key, { maxBytes: 3 * 1024 * 1024 }));
    // Do not evict a queued writer: resets must execute after earlier confirms.
    if (this.jobs.size > 5000) for (const [oldKey, store] of this.jobs) {
      if (oldKey !== key && !store.pendingWrites) { this.jobs.delete(oldKey); break; }
    }
    return this.jobs.get(key);
  }
  async get(id) { return (await this.store(id).read()).data.match || null; }
  async set(id, match, options = {}) {
    const normalized = {
      platform: String(match.platform || ''), songId: String(match.songId || match.id || ''),
      title: String(match.title || '').slice(0, 400), artist: String(match.artist || '').slice(0, 400),
      album: String(match.album || '').slice(0, 400), duration: Math.max(0, Math.min(86400, Number(match.duration) || 0)),
      lrc: String(match.lrc || '').slice(0, 400000), tlrc: String(match.tlrc || '').slice(0, 200000),
      ylrc: String(match.ylrc || '').slice(0, 200000), rlrc: String(match.rlrc || '').slice(0, 100000),
      coverUrl: String(match.coverUrl || '').slice(0, 8192), coverSourceUrl: String(match.coverSourceUrl || '').slice(0, 8192),
      pure: match.pure === true, userConfirmed: true, confirmedAt: Date.now()
    };
    if (!normalized.pure && (!['netease', 'qq', 'kugou'].includes(normalized.platform) || !normalized.songId || normalized.songId.length > 192)) throw new Error('匹配候选无效');
    await this.store(id).write({ match: normalized }, options);
    return normalized;
  }
  async reset(id) { await this.store(id).write({ match: null }); return { ok: true }; }
}

// This manager moves only app-owned cache files. It never accepts a path from
// the renderer and never enters the local media directories.
class CacheManager {
  constructor(userDirectory, { undoMs = 60000, trashBytes = 1024 * 1024 * 1024 } = {}) {
    this.root = path.resolve(userDirectory);
    this.trash = path.join(this.root, 'cache-trash');
    this.undoMs = Math.max(1000, Math.min(300000, undoMs));
    this.trashBytes = trashBytes;
    this.operations = new Map();
    this.queue = Promise.resolve();
    this.roots = {
      online: [path.join(this.root, 'online-cache'), path.join(this.root, 'online-media-cache'), path.join(this.root, 'online-audio-cache')],
      offline: [path.join(this.root, 'offline-library-cache')]
    };
  }
  async enumerate(scope = 'all') {
    const roots = scope === 'all' ? Object.values(this.roots).flat() : this.roots[scope];
    if (!roots) throw new Error('缓存类别无效');
    const results = [];
    const pending = roots.map((root) => ({ directory: root, base: root }));
    while (pending.length) {
      const { directory, base } = pending.pop();
      let entries = [];
      try { entries = await fs.promises.readdir(directory, { withFileTypes: true }); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      for (const entry of entries) {
        const target = path.join(directory, entry.name);
        if (!inside(base, target) || entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) { pending.push({ directory: target, base }); continue; }
        if (!entry.isFile() || entry.name.startsWith('.') || entry.name.endsWith('.tmp') || entry.name.endsWith('.partial')) continue;
        // Restrict deletion to the exact file families written by Ripple.
        if (!/^(?:net-)?[a-zA-Z0-9_-]+\.(?:json|jpg|jpeg|png|webp|gif|avif|audio)$/.test(entry.name)) continue;
        const stat = await fs.promises.stat(target).catch(() => null);
        if (!stat?.isFile()) continue;
        const category = base.endsWith('online-audio-cache') ? 'audio' : directory.endsWith('covers') || directory.endsWith('cover-cache') ? 'covers' : 'lyrics';
        results.push({ target, relative: path.relative(this.root, target), bytes: stat.size, modifiedAt: stat.mtimeMs, accessedAt: stat.atimeMs, category, scope: this.roots.offline.includes(base) ? 'offline' : 'online', protected: protectedCacheFiles.has(path.resolve(target)) });
      }
    }
    return results;
  }
  async stats() {
    await this.expireTrash();
    const files = await this.enumerate();
    const result = { online: { bytes: 0, files: 0 }, offline: { bytes: 0, files: 0 }, categories: {}, protectedFiles: 0, undo: [] };
    for (const file of files) {
      result[file.scope].bytes += file.bytes; result[file.scope].files += 1;
      const category = result.categories[file.category] ||= { bytes: 0, files: 0 };
      category.bytes += file.bytes; category.files += 1;
      if (file.protected) result.protectedFiles += 1;
    }
    for (const operation of this.operations.values()) if (operation.expiresAt > Date.now()) result.undo.push({ token: operation.token, bytes: operation.bytes, files: operation.files.length, expiresAt: operation.expiresAt });
    return result;
  }
  clean(options = {}) {
    const job = this.queue.then(() => this.cleanNow(options));
    this.queue = job.catch(() => {});
    return job;
  }
  async cleanNow(options) {
    await this.expireTrash();
    let candidates = await this.enumerate(options.scope || 'all');
    const protectedCount = candidates.filter((file) => file.protected).length;
    candidates = candidates.filter((file) => !file.protected);
    if (Number.isFinite(Number(options.olderThanDays)) && Number(options.olderThanDays) > 0) candidates = candidates.filter((file) => Math.max(file.modifiedAt, file.accessedAt) < Date.now() - Number(options.olderThanDays) * 86400000);
    const order = options.order === 'size' ? (a, b) => b.bytes - a.bytes : (a, b) => a.accessedAt - b.accessedAt;
    candidates.sort(order);
    const pendingBytes = [...this.operations.values()].reduce((total, operation) => total + operation.bytes, 0);
    const available = Math.max(0, this.trashBytes - pendingBytes);
    const limit = Math.max(0, Math.min(available, Number.isFinite(Number(options.bytes)) ? Number(options.bytes) : available));
    const token = crypto.randomBytes(12).toString('hex');
    const operation = { token, expiresAt: Date.now() + this.undoMs, bytes: 0, files: [] };
    const destination = path.join(this.trash, token);
    await fs.promises.mkdir(destination, { recursive: true });
    for (const file of candidates) {
      if (operation.bytes >= limit) break;
      if (operation.bytes + file.bytes > limit) continue;
      if (protectedCacheFiles.has(path.resolve(file.target))) continue;
      const moved = path.join(destination, crypto.createHash('sha256').update(file.relative).digest('hex'));
      try { await fs.promises.rename(file.target, moved); } catch { continue; }
      operation.files.push({ relative: file.relative, name: path.basename(moved) }); operation.bytes += file.bytes;
    }
    if (!operation.files.length) { await fs.promises.rmdir(destination).catch(() => {}); return { ok: true, bytes: 0, files: 0, protectedFiles: protectedCount }; }
    await atomicWriteFile(path.join(destination, 'operation.json'), JSON.stringify(operation));
    this.operations.set(token, operation);
    return { ok: true, token, bytes: operation.bytes, files: operation.files.length, expiresAt: operation.expiresAt, protectedFiles: protectedCount };
  }
  async undo(token) {
    if (!/^[a-f0-9]{24}$/.test(String(token))) throw new Error('恢复标识无效');
    const directory = path.join(this.trash, token);
    const operation = this.operations.get(token) || JSON.parse(await fs.promises.readFile(path.join(directory, 'operation.json'), 'utf8'));
    if (operation.expiresAt < Date.now()) return { ok: false, error: '撤销窗口已结束' };
    let restored = 0;
    for (const item of operation.files) {
      const target = path.resolve(this.root, item.relative);
      if (!Object.values(this.roots).flat().some((root) => inside(root, target)) || !/^[a-f0-9]{64}$/.test(item.name)) continue;
      if (fs.existsSync(target)) continue;
      await fs.promises.mkdir(path.dirname(target), { recursive: true });
      await fs.promises.rename(path.join(directory, item.name), target).then(() => { restored += 1; }).catch(() => {});
    }
    this.operations.delete(token);
    // A newer download wins every collision. The older app-owned copy has no
    // remaining restoration purpose after undo completes.
    if (inside(this.trash, directory)) await fs.promises.rm(directory, { recursive: true, force: true });
    return { ok: true, restored };
  }
  async expireTrash() {
    await fs.promises.mkdir(this.trash, { recursive: true });
    const entries = await fs.promises.readdir(this.trash, { withFileTypes: true });
    const present = new Set(entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name));
    for (const token of this.operations.keys()) if (!present.has(token)) this.operations.delete(token);
    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[a-f0-9]{24}$/.test(entry.name)) continue;
      const directory = path.join(this.trash, entry.name);
      let operation;
      try { operation = JSON.parse(await fs.promises.readFile(path.join(directory, 'operation.json'), 'utf8')); } catch { continue; }
      if (Number(operation.expiresAt) > Date.now()) { this.operations.set(entry.name, operation); continue; }
      // Resolve the target once, entirely in this app-owned directory.
      if (inside(this.trash, directory)) await fs.promises.rm(directory, { recursive: true, force: true });
      this.operations.delete(entry.name);
    }
  }
}

module.exports = { VersionedStore, MatchStore, CacheManager, inside, safeId };
