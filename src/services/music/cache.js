'use strict';

/**
 * 缓存与请求去重。
 * - MemoryCache：带 TTL 与容量上限的内存缓存（搜索结果等）。
 * - dedupe：同一 key 的并发请求合并为一个 Promise。
 * - DiskJsonCache：歌词等小型 JSON 的磁盘缓存。
 * - CoverStore：远程封面的磁盘缓存（下载 → 校验 → 落盘 → file:// 引用）。
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const CACHE_MANIFEST_VERSION = 1;
const CACHE_MANIFEST_FILE = '.ripple-cache-manifest.json';
const DEFAULT_JSON_CACHE_BYTES = 96 * 1024 * 1024;
const DEFAULT_JSON_CACHE_ENTRIES = 12000;
const DEFAULT_COVER_CACHE_BYTES = 768 * 1024 * 1024;
const DEFAULT_COVER_CACHE_ENTRIES = 4000;
// Shared by every manifest so quota eviction also respects the currently
// playing media, its artwork and confirmed local matches.
const protectedCacheFiles = new Set();
function protectCacheFiles(files = []) {
  protectedCacheFiles.clear();
  for (const file of files.slice(0, 32)) if (typeof file === 'string') protectedCacheFiles.add(path.resolve(file));
}

async function atomicWriteFile(target, data) {
  const temporary = `${target}.${process.pid}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  await fs.promises.writeFile(temporary, data);
  try {
    await fs.promises.rename(temporary, target);
  } catch (error) {
    if (!['EEXIST', 'EPERM'].includes(error?.code)) throw error;
    await fs.promises.unlink(target).catch((unlinkError) => {
      if (unlinkError?.code !== 'ENOENT') throw unlinkError;
    });
    await fs.promises.rename(temporary, target);
  } finally {
    await fs.promises.unlink(temporary).catch(() => {});
  }
}

class MemoryCache {
  constructor({ ttlMs = 5 * 60 * 1000, maxSize = 120 } = {}) {
    this.ttlMs = ttlMs;
    this.maxSize = maxSize;
    this.store = new Map();
  }

  get(key) {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.at > this.ttlMs) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key, value) {
    this.store.set(key, { at: Date.now(), value });
    while (this.store.size > this.maxSize) {
      this.store.delete(this.store.keys().next().value);
    }
  }
}

class RequestDeduplicator {
  constructor() {
    this.inflight = new Map();
  }

  run(key, task) {
    if (this.inflight.has(key)) return this.inflight.get(key);
    const promise = Promise.resolve()
      .then(task)
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, promise);
    return promise;
  }
}

class CacheManifest {
  constructor(directory, {
    maxBytes,
    maxEntries,
    isManagedFile,
    touchPersistMs = 30000,
    touchGranularityMs = 60000
  }) {
    this.directory = directory;
    this.manifestPath = path.join(directory, CACHE_MANIFEST_FILE);
    this.maxBytes = Math.max(1, Number(maxBytes) || 1);
    this.maxEntries = Math.max(1, Number(maxEntries) || 1);
    this.isManagedFile = isManagedFile;
    this.touchPersistMs = Math.max(1000, Number(touchPersistMs) || 30000);
    this.touchGranularityMs = Math.max(1000, Number(touchGranularityMs) || 60000);
    this.manifest = null;
    this.loading = null;
    this.queue = Promise.resolve();
    this.touchTimer = null;
    this.disposed = false;
  }

  emptyManifest() {
    return { version: CACHE_MANIFEST_VERSION, bytes: 0, files: 0, entries: Object.create(null) };
  }

  normalizeManifest(value) {
    if (!value || value.version !== CACHE_MANIFEST_VERSION || !value.entries || typeof value.entries !== 'object') {
      throw new Error('Invalid cache manifest');
    }
    const manifest = this.emptyManifest();
    for (const [name, entry] of Object.entries(value.entries)) {
      if (path.basename(name) !== name || !this.isManagedFile(name)) throw new Error('Invalid cache manifest entry');
      const size = Array.isArray(entry) ? Number(entry[0]) : Number(entry?.size);
      const accessedAt = Array.isArray(entry) ? Number(entry[1]) : Number(entry?.at);
      if (!Number.isFinite(size) || size < 0 || !Number.isFinite(accessedAt) || accessedAt < 0) {
        throw new Error('Invalid cache manifest metadata');
      }
      const normalizedSize = Math.trunc(size);
      manifest.entries[name] = [normalizedSize, Math.trunc(accessedAt)];
      manifest.bytes += normalizedSize;
      manifest.files += 1;
    }
    return manifest;
  }

  async rebuild() {
    const manifest = this.emptyManifest();
    let entries = [];
    try {
      entries = await fs.promises.readdir(this.directory, { withFileTypes: true });
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      return manifest;
    }
    const files = entries.filter((entry) => entry.isFile() && this.isManagedFile(entry.name));
    for (let offset = 0; offset < files.length; offset += 32) {
      const batch = files.slice(offset, offset + 32);
      const stats = await Promise.all(batch.map(async (entry) => {
        try {
          return await fs.promises.stat(path.join(this.directory, entry.name));
        } catch {
          return null;
        }
      }));
      for (let index = 0; index < batch.length; index += 1) {
        const stat = stats[index];
        if (!stat?.isFile()) continue;
        const size = Math.max(0, Math.trunc(stat.size));
        const accessedAt = Math.max(0, Math.trunc(stat.atimeMs || stat.mtimeMs || Date.now()));
        manifest.entries[batch[index].name] = [size, accessedAt];
        manifest.bytes += size;
        manifest.files += 1;
      }
    }
    return manifest;
  }

  async ensure() {
    if (this.manifest) return this.manifest;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      await fs.promises.mkdir(this.directory, { recursive: true });
      try {
        const raw = await fs.promises.readFile(this.manifestPath, 'utf8');
        this.manifest = this.normalizeManifest(JSON.parse(raw));
        // The index is a hint, not the source of truth: external removal and
        // interrupted writes must not produce ghost statistics after restart.
        const actual = await this.rebuild();
        for (const [name, entry] of Object.entries(actual.entries)) {
          if (this.manifest.entries[name]) entry[1] = Math.max(entry[1], this.manifest.entries[name][1]);
        }
        this.manifest = actual;
        await this.persistDirect();
      } catch {
        // Missing, truncated or externally damaged manifests are disposable.
        // Rebuilding from managed files preserves existing cache hits.
        this.manifest = await this.rebuild().catch(() => this.emptyManifest());
        await this.persistDirect().catch(() => {});
      }
      return this.manifest;
    })().finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  enqueue(task) {
    const result = this.queue.then(task, task);
    this.queue = result.catch(() => {});
    return result;
  }

  serializableManifest() {
    return {
      version: CACHE_MANIFEST_VERSION,
      bytes: this.manifest?.bytes || 0,
      files: this.manifest?.files || 0,
      entries: this.manifest?.entries || {}
    };
  }

  async persistDirect() {
    if (!this.manifest || this.disposed) return;
    await atomicWriteFile(this.manifestPath, JSON.stringify(this.serializableManifest()));
  }

  scheduleTouchPersist() {
    if (this.touchTimer || this.disposed) return;
    this.touchTimer = setTimeout(() => {
      this.touchTimer = null;
      this.enqueue(() => this.persistDirect()).catch(() => {});
    }, this.touchPersistMs);
    this.touchTimer.unref?.();
  }

  async touch(filePath) {
    if (this.disposed) return;
    const name = path.basename(filePath);
    if (!this.isManagedFile(name)) return;
    const manifest = await this.ensure();
    const entry = manifest.entries[name];
    if (!entry) {
      let stat;
      try {
        stat = await fs.promises.stat(filePath);
      } catch {
        return;
      }
      if (stat.isFile()) await this.record(filePath, stat.size);
      return;
    }
    const now = Date.now();
    if (now - entry[1] < this.touchGranularityMs) return;
    entry[1] = now;
    this.scheduleTouchPersist();
  }

  async enforceQuota(protectedName) {
    const manifest = this.manifest;
    if (manifest.bytes <= this.maxBytes && manifest.files <= this.maxEntries) return;
    const candidates = Object.entries(manifest.entries)
      .filter(([name]) => name !== protectedName && !protectedCacheFiles.has(path.resolve(this.directory, name)))
      .sort((left, right) => left[1][1] - right[1][1]);
    for (const [name, entry] of candidates) {
      if (manifest.bytes <= this.maxBytes && manifest.files <= this.maxEntries) break;
      try {
        await fs.promises.unlink(path.join(this.directory, name));
      } catch (error) {
        if (error?.code !== 'ENOENT') continue;
      }
      delete manifest.entries[name];
      manifest.bytes = Math.max(0, manifest.bytes - entry[0]);
      manifest.files = Math.max(0, manifest.files - 1);
    }
  }

  record(filePath, size) {
    const name = path.basename(filePath);
    if (!this.isManagedFile(name)) return Promise.resolve();
    return this.enqueue(async () => {
      if (this.disposed) return;
      clearTimeout(this.touchTimer);
      this.touchTimer = null;
      const manifest = await this.ensure();
      const previous = manifest.entries[name];
      const normalizedSize = Math.max(0, Math.trunc(Number(size) || 0));
      if (previous) manifest.bytes -= previous[0];
      else manifest.files += 1;
      manifest.entries[name] = [normalizedSize, Date.now()];
      manifest.bytes += normalizedSize;
      await this.enforceQuota(name);
      await this.persistDirect();
    });
  }

  async stats() {
    await this.ensure();
    await this.queue;
    return {
      bytes: this.manifest.bytes,
      files: this.manifest.files,
      maxBytes: this.maxBytes,
      maxEntries: this.maxEntries
    };
  }

  remove(filePath) {
    const name = path.basename(filePath);
    if (!this.isManagedFile(name) || path.resolve(path.dirname(filePath)) !== path.resolve(this.directory)) return Promise.reject(new Error('Invalid cache deletion'));
    return this.enqueue(async () => {
      const manifest = await this.ensure();
      await fs.promises.unlink(filePath).catch((error) => { if (error.code !== 'ENOENT') throw error; });
      const entry = manifest.entries[name];
      if (entry) { delete manifest.entries[name]; manifest.bytes = Math.max(0, manifest.bytes - entry[0]); manifest.files = Math.max(0, manifest.files - 1); }
      await this.persistDirect();
      return { ok: true };
    });
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.touchTimer);
    this.touchTimer = null;
  }
}

class DiskJsonCache {
  constructor(directory, options = {}) {
    this.directory = directory;
    this.index = new CacheManifest(directory, {
      maxBytes: options.maxBytes ?? DEFAULT_JSON_CACHE_BYTES,
      maxEntries: options.maxEntries ?? DEFAULT_JSON_CACHE_ENTRIES,
      isManagedFile: (name) => name !== CACHE_MANIFEST_FILE && name.endsWith('.json'),
      touchPersistMs: options.touchPersistMs,
      touchGranularityMs: options.touchGranularityMs
    });
  }

  fileFor(key) {
    const safe = String(key).replace(/[^\w.-]/g, '_').slice(0, 120);
    return path.join(this.directory, `${safe}.json`);
  }

  async get(key, { touch = true } = {}) {
    const file = this.fileFor(key);
    try {
      const raw = await fs.promises.readFile(file, 'utf8');
      const value = JSON.parse(raw);
      if (touch) this.index.touch(file).catch(() => {});
      return value;
    } catch {
      return undefined;
    }
  }

  async set(key, value) {
    try {
      await fs.promises.mkdir(this.directory, { recursive: true });
      const file = this.fileFor(key);
      const serialized = JSON.stringify(value);
      await atomicWriteFile(file, serialized);
      await this.index.record(file, Buffer.byteLength(serialized));
    } catch {
      // 缓存写入失败不阻塞主流程
    }
  }

  stats() {
    return this.index.stats();
  }

  delete(key) { return this.index.remove(this.fileFor(key)); }

  dispose() {
    this.index.dispose();
  }
}

class CoverStore {
  constructor(directory, options = {}) {
    this.directory = directory;
    this.filePrefix = typeof options.filePrefix === 'string' ? options.filePrefix : 'net-';
    this.extensions = Array.isArray(options.extensions) && options.extensions.length
      ? options.extensions.map((extension) => String(extension).toLowerCase())
      : ['.jpg', '.png', '.webp'];
    this.keyPattern = options.keyPattern instanceof RegExp ? options.keyPattern : /^[\w-]+$/;
    this.index = new CacheManifest(directory, {
      maxBytes: options.maxBytes ?? DEFAULT_COVER_CACHE_BYTES,
      maxEntries: options.maxEntries ?? DEFAULT_COVER_CACHE_ENTRIES,
      isManagedFile: (name) => {
        if (!name.startsWith(this.filePrefix)) return false;
        const extension = path.extname(name).toLowerCase();
        if (!this.extensions.includes(extension)) return false;
        const key = name.slice(this.filePrefix.length, name.length - extension.length);
        this.keyPattern.lastIndex = 0;
        return this.keyPattern.test(key);
      },
      touchPersistMs: options.touchPersistMs,
      touchGranularityMs: options.touchGranularityMs
    });
  }

  keyFor(url) {
    return crypto.createHash('sha256').update(String(url)).digest('hex').slice(0, 32);
  }

  findExisting(key) {
    for (const ext of this.extensions) {
      const file = path.join(this.directory, `${this.filePrefix}${key}${ext}`);
      if (fs.existsSync(file)) {
        this.index.touch(file).catch(() => {});
        return file;
      }
    }
    return '';
  }

  async save(key, buffer, contentType) {
    await fs.promises.mkdir(this.directory, { recursive: true });
    const type = String(contentType || '').toLowerCase();
    const preferredExtension = type.includes('png') ? '.png'
      : type.includes('webp') ? '.webp'
        : type.includes('avif') ? '.avif'
          : type.includes('gif') ? '.gif'
            : '.jpg';
    const extension = this.extensions.includes(preferredExtension) ? preferredExtension : this.extensions[0];
    const file = path.join(this.directory, `${this.filePrefix}${key}${extension}`);
    await atomicWriteFile(file, buffer);
    await this.index.record(file, buffer.length);
    return file;
  }

  stats() {
    return this.index.stats();
  }

  dispose() {
    this.index.dispose();
  }
}

module.exports = { MemoryCache, RequestDeduplicator, DiskJsonCache, CoverStore, CacheManifest, atomicWriteFile, protectCacheFiles, protectedCacheFiles };
