'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { VersionedStore } = require('./advanced-store');

const DEFAULT_MAX_TRACKS = 5000;
const DEFAULT_MAX_BYTES = 48 * 1024 * 1024;

class LibraryStore {
  constructor(directory, options = {}) {
    this.directory = directory;
    this.primaryPath = path.join(directory, 'library-v1.json');
    this.backupPath = path.join(directory, 'library-v1.backup.json');
    this.maxTracks = Math.max(1, Math.min(DEFAULT_MAX_TRACKS, Number(options.maxTracks) || DEFAULT_MAX_TRACKS));
    this.maxBytes = Math.max(1024 * 1024, Number(options.maxBytes) || DEFAULT_MAX_BYTES);
    this.writeQueue = Promise.resolve();
    this.identities = new VersionedStore(directory, 'track-identities', { maxBytes: 4 * 1024 * 1024 });
    this.identityState = null;
    this.identityLoading = null;
    this.identityQueue = Promise.resolve();
  }

  pathFor(source = 'primary') {
    return source === 'backup' ? this.backupPath : this.primaryPath;
  }

  async read(source = 'primary') {
    const target = this.pathFor(source);
    try {
      const stat = await fs.promises.stat(target);
      if (!stat.isFile() || stat.size > this.maxBytes) {
        return { found: false, source, error: '曲库存储文件无效或过大' };
      }
      return { found: true, source, raw: await fs.promises.readFile(target, 'utf8') };
    } catch (error) {
      if (error?.code === 'ENOENT') return { found: false, source };
      return { found: false, source, error: error?.message || '曲库存储读取失败' };
    }
  }

  async loadIdentities() {
    if (this.identityState) return this.identityState;
    if (this.identityLoading) return this.identityLoading;
    this.identityLoading = (async () => {
      const state = (await this.identities.read()).data;
      state.fingerprints = state.fingerprints && typeof state.fingerprints === 'object' ? state.fingerprints : {};
      state.paths = state.paths && typeof state.paths === 'object' ? state.paths : {};
      // Existing IDs remain authoritative during migration so lyric offsets,
      // favorites and resume positions survive the first re-import.
      const stored = await this.read();
      try {
        const parsed = JSON.parse(stored.raw || '[]');
        const tracks = Array.isArray(parsed) ? parsed : parsed.tracks || [];
        for (const track of tracks.slice(0, this.maxTracks)) {
          if (typeof track.id !== 'string' || typeof track.path !== 'string') continue;
          state.paths[path.resolve(track.path).toLowerCase()] = track.id;
          if (/^[a-f0-9]{64}$/.test(track.contentFingerprint || '')) state.fingerprints[track.contentFingerprint] = track.id;
        }
      } catch {}
      this.identityState = state;
      return state;
    })().finally(() => { this.identityLoading = null; });
    return this.identityLoading;
  }

  async identify(filePath) {
    const resolved = path.resolve(filePath);
    const handle = await fs.promises.open(resolved, 'r');
    let fingerprint;
    try {
      const stat = await handle.stat();
      if (!stat.isFile()) throw new Error('媒体文件无效');
      const digest = crypto.createHash('sha256').update(`ripple-content-v1:${stat.size}:`);
      const block = 65536;
      const positions = [...new Set([0, Math.max(0, Math.floor(stat.size / 2) - block / 2), Math.max(0, stat.size - block)])];
      const buffer = Buffer.allocUnsafe(Math.min(block, Math.max(1, stat.size)));
      for (const position of positions) {
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, position);
        digest.update(String(position)).update(buffer.subarray(0, bytesRead));
      }
      fingerprint = digest.digest('hex');
    } finally { await handle.close(); }
    const state = await this.loadIdentities();
    const normalizedPath = resolved.toLowerCase();
    const id = state.fingerprints[fingerprint] || state.paths[normalizedPath] || `local-${fingerprint}`;
    state.fingerprints[fingerprint] = id;
    state.paths[normalizedPath] = id;
    // Bounded persistent identity map. This is a sampled content fingerprint,
    // not an acoustic fingerprint; a rewritten file can acquire a new ID.
    for (const key of ['fingerprints', 'paths']) {
      const entries = Object.entries(state[key]);
      if (entries.length > this.maxTracks * 2) state[key] = Object.fromEntries(entries.slice(-this.maxTracks * 2));
    }
    return { id, contentFingerprint: fingerprint };
  }

  flushIdentities() {
    if (!this.identityState) return Promise.resolve();
    const snapshot = JSON.parse(JSON.stringify(this.identityState));
    return this.identities.write(snapshot);
  }

  write(payload = {}) {
    const tracks = Array.isArray(payload.tracks) ? payload.tracks.slice(0, this.maxTracks) : null;
    if (!tracks) return Promise.reject(new Error('曲库存储数据无效'));
    const serialized = JSON.stringify(tracks);
    if (Buffer.byteLength(serialized) > this.maxBytes) {
      return Promise.reject(new Error('曲库存储超过安全上限'));
    }
    const preserveBackup = payload.preserveBackup === true;
    const operation = this.writeQueue.then(() => this.commit(serialized, preserveBackup, tracks.length));
    this.writeQueue = operation.catch(() => {});
    return operation;
  }

  async commit(serialized, preserveBackup, trackCount) {
    await fs.promises.mkdir(this.directory, { recursive: true });
    const temporaryPath = path.join(
      this.directory,
      `.library-${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`
    );
    let handle;
    try {
      handle = await fs.promises.open(temporaryPath, 'w');
      await handle.writeFile(serialized, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;

      if (!preserveBackup) {
        try {
          await fs.promises.copyFile(this.primaryPath, this.backupPath);
        } catch (error) {
          if (error?.code !== 'ENOENT') throw error;
        }
      }

      try {
        await fs.promises.rename(temporaryPath, this.primaryPath);
      } catch (error) {
        // Windows can reject replacement renames while antivirus briefly holds
        // the old file. The verified backup remains available during fallback.
        if (!['EEXIST', 'EPERM'].includes(error?.code)) throw error;
        await fs.promises.rm(this.primaryPath, { force: true });
        await fs.promises.rename(temporaryPath, this.primaryPath);
      }
      return { ok: true, tracks: trackCount };
    } finally {
      await handle?.close().catch(() => {});
      await fs.promises.rm(temporaryPath, { force: true }).catch(() => {});
    }
  }
}

module.exports = { LibraryStore, DEFAULT_MAX_TRACKS, DEFAULT_MAX_BYTES };
