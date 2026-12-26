'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { ERROR_CODES, MusicError, throwIfAborted, toMusicError } = require('./errors');

const MEDIA_URL = /^stream:\/\/navidrome\/(audio|cover)\/([a-f0-9]{24}\.[A-Za-z0-9_-]{1,467})$/;

function parseProfile(input) {
  let server;
  try { server = new URL(String(input?.server || '').trim()); } catch {}
  if (!server || !['https:', 'http:'].includes(server.protocol) || server.username || server.password
      || server.search || server.hash || server.href.length > 2048) {
    throw new MusicError('请填写完整的 Navidrome 服务器地址，例如 https://music.example.com', {
      code: ERROR_CODES.INVALID_INPUT
    });
  }
  const username = String(input?.username || '').trim();
  const password = typeof input?.password === 'string' ? input.password : '';
  if (!username || username.length > 160 || !password || password.length > 512) {
    throw new MusicError('请输入服务器的用户名和密码', { code: ERROR_CODES.INVALID_INPUT });
  }
  server.pathname = server.pathname.replace(/\/+$/, '') + '/';
  const namespace = createHash('sha256').update(JSON.stringify([server.href, username])).digest('hex').slice(0, 24);
  return { server: server.href, username, password, namespace, controller: new AbortController() };
}

function resourceId(profile, id) {
  if (typeof id !== 'string' || !id || Buffer.byteLength(id) > 350) return '';
  return `${profile.namespace}.${Buffer.from(id).toString('base64url')}`;
}

function sourceId(profile, key) {
  if (!profile) throw new MusicError('请先连接 Navidrome 曲库', { code: ERROR_CODES.LOGIN_REQUIRED });
  const [namespace, encoded, extra] = String(key || '').split('.');
  if (namespace !== profile.namespace) {
    throw new MusicError('这首歌来自另一份 Navidrome 曲库，请连接原来的服务器与账号', {
      code: ERROR_CODES.PERMISSION_DENIED
    });
  }
  const id = encoded && encoded.length <= 467 ? Buffer.from(encoded, 'base64url').toString('utf8') : '';
  if (extra !== undefined || !id || resourceId(profile, id) !== key) {
    throw new MusicError('Navidrome 曲目 ID 无效', { code: ERROR_CODES.INVALID_INPUT });
  }
  return id;
}

function requestUrl(profile, method, params) {
  const url = new URL(`rest/${method}.view`, profile.server);
  const salt = randomBytes(12).toString('hex');
  const token = createHash('md5').update(profile.password + salt, 'utf8').digest('hex');
  url.search = new URLSearchParams({ ...params, u: profile.username, s: salt, t: token, v: '1.16.1', c: 'Ripple', f: 'json' });
  return url;
}

function serverError(status, code) {
  if (status === 401 || Number(code) === 40) {
    return new MusicError('Navidrome 拒绝登录，请检查账号或密码', { code: ERROR_CODES.LOGIN_REQUIRED, status });
  }
  if (status === 403 || [41, 50].includes(Number(code))) {
    return new MusicError('Navidrome 账号没有执行此操作的权限', { code: ERROR_CODES.PERMISSION_DENIED, status });
  }
  if (status === 404 || Number(code) === 70) {
    return new MusicError('Navidrome 未找到所请求的内容', { code: ERROR_CODES.NOT_FOUND, status });
  }
  if (status >= 300 && status < 400) {
    return new MusicError('服务器要求跳转，请填写 Navidrome 的最终服务地址', { code: ERROR_CODES.INVALID_INPUT, status });
  }
  const retryable = status === 429 || status >= 500;
  return new MusicError('Navidrome 接口暂时未返回可用内容', {
    code: retryable ? ERROR_CODES.NETWORK_ERROR : ERROR_CODES.API_CHANGED, status, retryable
  });
}

function toTrack(profile, item) {
  const id = resourceId(profile, item?.id);
  if (!id || !item.title || item.isVideo === true) return null;
  const artwork = resourceId(profile, item.coverArt);
  const duration = Number(item.duration);
  return {
    platform: 'navidrome',
    id,
    title: String(item.title).slice(0, 400),
    artist: String(item.artist || '未知歌手').slice(0, 400),
    album: String(item.album || '').slice(0, 400),
    duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
    coverUrl: artwork ? `stream://navidrome/cover/${artwork}` : '',
    qualities: []
  };
}

function lyricText(data) {
  const tracks = data?.lyricsList?.structuredLyrics;
  if (!Array.isArray(tracks)) return '';
  const timed = tracks.find((track) => track.synced && Array.isArray(track.line)
    && track.line.some((line) => Number.isFinite(line?.start) && typeof line.value === 'string' && line.value.trim()));
  if (!timed) return '';
  return timed.line.slice(0, 4000).flatMap((line) => {
    if (!Number.isFinite(line?.start) || typeof line.value !== 'string' || line.start < 0 || line.start >= 86400000) return [];
    const ms = Math.floor(line.start);
    const seconds = String(Math.floor(ms / 1000) % 60).padStart(2, '0');
    const fraction = String(ms % 1000).padStart(3, '0');
    return [`[${Math.floor(ms / 60000)}:${seconds}.${fraction}]${line.value.replace(/[\r\n]+/g, ' ').slice(0, 1000)}`];
  }).join('\n');
}

function createNavidromeSource({ file, safeStorage, fetchImpl = global.fetch }) {
  let profile = null;
  let pending = null;
  try {
    if (safeStorage.isEncryptionAvailable() && fs.existsSync(file)) {
      profile = parseProfile(JSON.parse(safeStorage.decryptString(fs.readFileSync(file))));
    }
  } catch { /* Stale credentials can be replaced by connecting again. */ }

  function status() {
    return profile ? { connected: true, server: profile.server, username: profile.username } : { connected: false };
  }

  async function request(current, method, params, { signal, range, json = false } = {}) {
    const deadline = new AbortController();
    const timer = setTimeout(() => deadline.abort(), 8000);
    const signals = [current.controller.signal, deadline.signal];
    if (signal) signals.push(signal);
    try {
      const response = await fetchImpl(requestUrl(current, method, params), {
        redirect: 'manual',
        signal: AbortSignal.any(signals),
        headers: range ? { Range: range, 'Accept-Encoding': 'identity' } : { 'Accept-Encoding': 'identity' }
      });
      const reportedError = !json && /^application\/json\b/i.test(response.headers.get('content-type') || '');
      if (!json && !reportedError && (response.ok || response.status === 416)) return response;
      if (!response.ok) {
        await response.body?.cancel();
        throw serverError(response.status);
      }
      const data = (await response.json())?.['subsonic-response'];
      if (reportedError || data?.status !== 'ok') throw serverError(response.status, data?.error?.code);
      return data;
    } catch (error) {
      throwIfAborted(signal);
      throwIfAborted(current.controller.signal);
      throw toMusicError(error, '无法访问 Navidrome，请检查地址和网络', {
        code: ERROR_CODES.NETWORK_ERROR, retryable: true
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async function connect(input) {
    pending?.controller.abort();
    let next;
    try {
      next = parseProfile(input);
      if (!safeStorage.isEncryptionAvailable() || safeStorage.getSelectedStorageBackend?.() === 'basic_text') {
        throw new MusicError('系统凭据加密不可用，无法保存 Navidrome 账号', { code: ERROR_CODES.PERMISSION_DENIED });
      }
      pending = next;
      await request(next, 'ping', {}, { json: true });
      throwIfAborted(next.controller.signal);
      const { server, username, password } = next;
      const encrypted = safeStorage.encryptString(JSON.stringify({ server, username, password }));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temporary = `${file}.${randomUUID()}.tmp`;
      try {
        fs.writeFileSync(temporary, encrypted, { mode: 0o600 });
        fs.renameSync(temporary, file);
      } finally {
        fs.rmSync(temporary, { force: true });
      }
      profile?.controller.abort();
      profile = next;
      return status();
    } catch (error) {
      return { ...status(), ...toMusicError(error, '无法保存 Navidrome 连接').toJSON() };
    } finally {
      if (pending === next) pending = null;
    }
  }

  // Cancel a replacement while keeping the active session, its media
  // streams and the saved profile intact.
  function cancelPending() {
    pending?.controller.abort();
    return status();
  }

  function disconnect() {
    cancelPending();
    try {
      fs.rmSync(file, { force: true });
      profile?.controller.abort();
      profile = null;
      return status();
    } catch (error) {
      return { ...status(), ...toMusicError(error, '无法删除保存的 Navidrome 连接').toJSON() };
    }
  }

  async function search(query, { signal } = {}) {
    const current = profile;
    if (!current) throw new MusicError('请先连接 Navidrome 曲库', { code: ERROR_CODES.LOGIN_REQUIRED });
    const data = await request(current, 'search3', { query, songCount: 40, artistCount: 0, albumCount: 0 }, { signal, json: true });
    throwIfAborted(current.controller.signal);
    const songs = data.searchResult3?.song;
    return Array.isArray(songs) ? songs.slice(0, 40).map((item) => toTrack(current, item)).filter(Boolean) : [];
  }

  async function lyric(payload, { signal } = {}) {
    const current = profile;
    const id = sourceId(current, payload.id);
    const data = await request(current, 'getLyricsBySongId', { id }, { signal, json: true });
    throwIfAborted(current.controller.signal);
    return { lrc: lyricText(data), tlrc: '' };
  }

  async function media(kind, key, options = {}) {
    const current = profile;
    const id = sourceId(current, key);
    const isAudio = kind === 'audio';
    const response = await request(current, isAudio ? 'stream' : 'getCoverArt',
      isAudio ? { id } : { id, size: 640 }, options);
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() || '';
    const valid = isAudio ? /^(?:audio\/|application\/(?:ogg|octet-stream)$|video\/mp4$)/.test(type)
      : /^image\/(?:jpeg|png|webp|gif|avif)$/.test(type);
    if ((isAudio && response.status === 416) || (valid && response.body)) return response;
    let code;
    try {
      if (type === 'application/json') code = (await response.json())?.['subsonic-response']?.error?.code;
    } finally {
      if (!response.bodyUsed) await response.body?.cancel();
    }
    throw serverError(response.status, code);
  }

  async function stream(payload, { signal, onStage = () => {} } = {}) {
    onStage('connect');
    const response = await media('audio', payload.id, { signal, range: 'bytes=0-1' });
    await response.body?.cancel();
    if (!response.ok) throw serverError(response.status);
    return { url: `stream://navidrome/audio/${payload.id}`, qualityLabel: '服务器音源', via: 'navidrome' };
  }

  function canOpenCover(url) {
    const [, kind, key] = MEDIA_URL.exec(url) || [];
    return kind === 'cover' && Boolean(profile && key.startsWith(`${profile.namespace}.`));
  }

  async function openCover(url, options) {
    const [, kind, key] = MEDIA_URL.exec(url) || [];
    if (kind !== 'cover') throw serverError(404);
    return media(kind, key, options);
  }

  async function proxy(request) {
    const [, kind, key] = MEDIA_URL.exec(request.url) || [];
    if (!kind || request.method !== 'GET') return new Response(null, { status: 400 });
    const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    try {
      const response = await media(kind, key, { signal: request.signal, range: kind === 'audio' ? request.headers.get('range') : null });
      for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
        const value = response.headers.get(name);
        if (value) headers[name] = value;
      }
      return new Response(response.body, { status: response.status, headers });
    } catch (error) {
      const status = error.code === ERROR_CODES.LOGIN_REQUIRED ? 401
        : error.code === ERROR_CODES.PERMISSION_DENIED ? 403
          : error.code === ERROR_CODES.NOT_FOUND ? 404 : 502;
      return new Response(null, { status, headers });
    }
  }

  return { status, connect, cancelPending, disconnect, search, lyric, stream, canOpenCover, openCover, proxy };
}

module.exports = { createNavidromeSource };
