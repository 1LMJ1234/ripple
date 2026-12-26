'use strict';

/**
 * 在线音乐统一服务门面。
 *
 * renderer.js 只看到本模块返回的统一结构，不再判断平台私有字段：
 * - 歌曲：{ platform, id, title, artist, album, duration, coverUrl, pageUrl, qualities, extra }
 *   （为兼容既有渲染层，mediaMid/hash/encodeId 等仍保留在顶层，同时镜像进 extra）
 * - 播放地址：{ url, quality, qualityLabel, format, bitrate, expiresAt, via, pageUrl, headers }
 * - 失败：{ error, code, pageUrl, retryable }
 */

const path = require('path');
const { createHttp } = require('./http');
const { MemoryCache, RequestDeduplicator, DiskJsonCache, CoverStore } = require('./cache');
const { ERROR_CODES, MusicError, isMusicError, abortError, throwIfAborted, toMusicError } = require('./errors');
const { createNeteaseProvider } = require('./netease');
const { createQQProvider } = require('./qq');
const { createKugouProvider } = require('./kugou');

const Catalog = require('../../source-catalog');
const PLATFORMS = Catalog.publicSearch;
const SEARCH_TIMEOUT_MS = 10000;
const NEGATIVE_LYRIC_TTL_MS = 6 * 60 * 60 * 1000;

const STREAM_HOST_SUFFIXES = [
  'music.163.com', 'music.126.net', '126.net', 'y.qq.com', 'qqmusic.qq.com', 'tc.qq.com', 'gtimg.cn',
  'kugou.com', 'kugou.net' 
];

function raceWithAbort(promise, signal, message = '操作已取消') {
  if (!signal) return promise;
  throwIfAborted(signal, message);
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError(signal, message));
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(promise).then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      }
    );
  });
}

function refererFor(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch { return 'https://music.163.com/'; }
  if (host.includes('163') || host.includes('126')) return 'https://music.163.com/';
  if (host.includes('kugou')) return 'https://www.kugou.com/';
  return 'https://y.qq.com/';
}

function allowedMediaHost(url) {
  try {
    const host = new URL(url).hostname;
    return STREAM_HOST_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

function catalogText(value) {
  return typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase() : '';
}

function catalogArtists(value) {
  return catalogText(value).split(/\s*[/、]\s*/).filter(Boolean).sort().join('/');
}

function albumVersion(album) {
  return (album.match(/\b(?:live|remix|instrumental|demo|acoustic|remaster(?:ed)?)\b|现场|伴奏|重制/g) || []).sort().join('/');
}

/**
 * @param {object} ctx
 * @param {(platform:string)=>Promise<Array>} ctx.getCookies 读取平台分区 Cookie
 * @param {(platform:string, url:string)=>Promise<string>} ctx.cookieHeaderFor
 * @param {(platform:string, pairs:Array<[string,string]>)=>Promise<void>} [ctx.setCookies]
 * @param {(platform:string)=>(Function|null)} [ctx.getSessionFetch] Electron 分区会话 fetch
 * @param {Function} [ctx.fetchImpl] 非会话 fetch（测试注入）
 * @param {(platform:string,id:string,pageUrl:string)=>Promise<object|null>} [ctx.sniff] 网页嗅探（仅 Electron）
 * @param {Function} [ctx.scrapeQQPlaylists] / [ctx.scrapeQQPlaylistTracks] QQ 网页抓取兜底（仅 Electron）
 * @param {string} ctx.cacheDir 磁盘缓存目录
 * @param {(file:string)=>string} ctx.fileUrlFor 本地文件 → file:// URL
 * @param {(msg:string)=>void} [ctx.log]
 */
function createMusicService(ctx) {
  const http = createHttp({
    getSessionFetch: ctx.getSessionFetch,
    fetchImpl: ctx.fetchImpl,
    log: ctx.log
  });
  const providerCtx = { ...ctx, http };
  const providers = {
    netease: createNeteaseProvider(providerCtx),
    qq: createQQProvider(providerCtx),
    kugou: createKugouProvider(providerCtx),
  };
  const searchCache = new MemoryCache({ ttlMs: 5 * 60 * 1000, maxSize: 120 });
  const streamCache = new Map();
  const STREAM_TTL_MS = 120_000;
  const streamSession = { netease: 0, qq: 0, kugou: 0 };
  const dedupe = new RequestDeduplicator();
  const lyricCache = new DiskJsonCache(path.join(ctx.cacheDir, 'lyric-cache'));
  const coverStore = new CoverStore(path.join(ctx.cacheDir, 'cover-cache'));
  const log = typeof ctx.log === 'function' ? ctx.log : () => {};
  let isolatedRequest = 0;

  /* ---------- 搜索 ---------- */

  function searchOne(platform, query, signal) {
    const controller = new AbortController();
    let timer;
    // race 超时：即使 provider 不听 AbortSignal（卡住/挂起），也必须按时放行其他平台
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new MusicError('平台搜索超时', { code: ERROR_CODES.NETWORK_ERROR, retryable: true }));
      }, SEARCH_TIMEOUT_MS);
    });
    const combinedSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    return raceWithAbort(Promise.race([providers[platform].search(query, { signal: combinedSignal }), timeout]), signal, '搜索已取消')
      .finally(() => clearTimeout(timer));
  }

  async function search(rawRequest, options = {}) {
    const signal = options.signal;
    throwIfAborted(signal, '搜索已取消');
    const request = rawRequest && typeof rawRequest === 'object' ? rawRequest : { query: rawRequest, source: 'all' };
    const query = String(request.query || '').trim().slice(0, 200);
    const result = { netease: [], qq: [], kugou: [], errors: {}, diagnostics: {} };
    if (Catalog.isAdapter(request.source) && ctx.catalog) {
      const key=request.source;
      result[key]=[];
      try {
        const found=await ctx.catalog.search(key,query,{signal,folder:request.folder});
        result[key]=found.rows;
        result.notice=found.notice||'';
      } catch(error){
        throwIfAborted(signal, '搜索已取消');
        const failure=toMusicError(error, '音源暂时无法搜索').toJSON();
        result.errors[key]=failure.error;
        result.diagnostics[key]=failure;
      }
      return result;
    }
    if (request.source === 'navidrome' && ctx.navidrome) {
      result.navidrome = [];
      if (!query) return result;
      try {
        result.navidrome = await ctx.navidrome.search(query, { signal });
      } catch (error) {
        throwIfAborted(signal, '搜索已取消');
        const failure = toMusicError(error, 'Navidrome 搜索失败').toJSON();
        result.errors.navidrome = failure.error;
        result.diagnostics.navidrome = failure;
      }
      return result;
    }
    const source = ['all', ...PLATFORMS].includes(request.source) ? request.source : 'all';
    if (request.source && !['all', ...PLATFORMS].includes(request.source)) return { ...result, error:'不支持此来源或来源已移除', code:ERROR_CODES.INVALID_INPUT };
    if (!query) return result;
    const cacheKey = `${source}:${query}`;
    const cached = searchCache.get(cacheKey);
    if (cached) return cached;
    const run = async () => {
      const selected = source === 'all' ? PLATFORMS : [source];
      const settled = await Promise.allSettled(selected.map((platform) => searchOne(platform, query, signal)));
      throwIfAborted(signal, '搜索已取消');
      settled.forEach((entry, index) => {
        const platform = selected[index];
        if (entry.status === 'fulfilled') {
          result[platform] = entry.value;
        } else {
          // 单平台失败/超时不拖垮其他平台
          result.errors[platform] = isMusicError(entry.reason)
            ? entry.reason.message
            : String(entry.reason?.message || entry.reason);
          result.diagnostics[platform] = toMusicError(entry.reason, result.errors[platform], { retryable: true }).toJSON();
        }
      });
      // A partial multi-provider response is useful for this request but must
      // not hide the failed platform for the next five minutes.
      if (Object.keys(result.errors).length === 0) searchCache.set(cacheKey, result);
      return result;
    };
    return signal ? run() : dedupe.run(`search:${cacheKey}`, run);
  }

  async function findStreamAlternates(payload, { signal } = {}) {
    const platform = payload?.platform;
    const title = catalogText(payload?.title);
    const artists = catalogArtists(payload?.artist);
    const duration = Number(payload?.duration);
    if (!PLATFORMS.includes(platform) || !title || title === '未知歌曲' || !artists || artists.includes('未知歌手')
      || !Number.isFinite(duration) || duration <= 0) {
      return { candidates: [], error: '歌曲信息不足，无法查找其他平台的版本', code: ERROR_CODES.INVALID_INPUT };
    }
    const album = catalogText(payload.album);
    const version = albumVersion(album);
    const query = `${payload.title.trim()} ${payload.artist.trim()}`;
    const targets = PLATFORMS.filter((source) => source !== platform);
    const results = await Promise.all(targets.map((source) => search({ query, source }, { signal })));
    throwIfAborted(signal, '查找音源已取消');
    const candidates = [];
    const unavailable = [];
    targets.forEach((source, index) => {
      const result = results[index];
      if (result.errors[source]) {
        unavailable.push(source);
        return;
      }
      const matches = new Map();
      for (const item of result[source]) {
        const candidateDuration = Number(item?.duration);
        const gap = Math.abs(candidateDuration - duration);
        const candidateAlbum = catalogText(item?.album);
        if (!item?.id || !Number.isFinite(candidateDuration) || candidateDuration <= 0 || gap > 3
          || albumVersion(candidateAlbum) !== version
          || catalogText(item.title) !== title || catalogArtists(item.artist) !== artists) continue;
        const sameAlbum = Boolean(album && candidateAlbum === album);
        const match = { item, gap, sameAlbum };
        const previous = matches.get(item.id);
        if (!previous || Number(sameAlbum) > Number(previous.sameAlbum) || sameAlbum === previous.sameAlbum && gap < previous.gap) {
          matches.set(item.id, match);
        }
      }
      candidates.push(...[...matches.values()]
        .sort((a, b) => Number(b.sameAlbum) - Number(a.sameAlbum) || a.gap - b.gap)
        .slice(0, 2).map(({ item }) => ({ ...item, platform: source })));
    });
    return { candidates, unavailable };
  }

  /* ---------- 播放地址 ---------- */

  async function stream(payload, requestOptions = {}) {
    const options = typeof requestOptions === 'function' ? { onStage: requestOptions } : (requestOptions || {});
    const onStage = typeof options.onStage === 'function' ? options.onStage : () => {};
    const signal = options.signal;
    const operationId = String(options.operationId || '');
    const platform = payload?.platform;
    const id = String(payload?.id || '');
    const privateSource = platform === 'navidrome' ? ctx.navidrome : Catalog.isAdapter(platform) ? ctx.catalog : null;
    if ((!privateSource && !PLATFORMS.includes(platform)) || !id) {
      return { error: '未知平台或缺少歌曲 ID', code: ERROR_CODES.INVALID_INPUT, retryable: false };
    }
    try {
      throwIfAborted(signal, '取流已取消');
      if (privateSource) {
        if (options.preflight) return { skipped: true };
        return await privateSource.stream(payload, { onStage, signal });
      }
      const provider = providers[platform];
      const cacheKey = JSON.stringify([platform, id, payload?.quality || 'auto']);
      const cached = streamCache.get(cacheKey);
      if (!payload.refresh && cached?.provider === provider && cached.expiresAt > Date.now()) {
        onStage('cached');
        return { ...cached.result, cacheHit: true };
      }
      if (options.preflight && payload.refresh) return { skipped: true };
      if (cached) streamCache.delete(cacheKey);
      // Renderer operations have independent cancellation lifecycles. Do not
      // let one canceled operation own the deduplicated Promise of another.
      const requestIdentity = operationId || (signal ? `isolated-${++isolatedRequest}` : '');
      const dedupeKey = JSON.stringify([cacheKey, streamSession[platform], Boolean(payload.refresh), Boolean(options.preflight), requestIdentity]);
      const providerRequest = dedupe.run(dedupeKey, () =>
        provider.stream(payload, { onStage, signal, operationId, directOnly: Boolean(options.preflight) }));
      const resolved = await raceWithAbort(providerRequest, signal);
      throwIfAborted(signal, '取流已取消');
      if (providers[platform] !== provider) throw new MusicError('账号已切换，请重新播放', {
        code: ERROR_CODES.LOGIN_REQUIRED, retryable: true
      });
      // 未在 provider 内验证过的地址，统一做 Range bytes=0-1 + Content-Type 验证
      if (!resolved.verified && resolved.url) {
        onStage('verify');
        const probe = await raceWithAbort(http.probeStream(resolved.url, {
          headers: resolved.headers || {},
          signal
        }), signal);
        throwIfAborted(signal, '取流已取消');
        if (!probe.ok) {
          throw new MusicError('播放地址验证失败（已过期或不是媒体内容）', {
            code: ERROR_CODES.NETWORK_ERROR, pageUrl: resolved.pageUrl || payload?.pageUrl || '', retryable: true
          });
        }
      }
      const { verified, ...rest } = resolved;
      if (providers[platform] !== provider) throw new MusicError('账号已切换，请重新播放', {
        code: ERROR_CODES.LOGIN_REQUIRED, retryable: true
      });
      const now = Date.now();
      const expiresAt = Math.min(now + STREAM_TTL_MS, Number(rest.expiresAt) || Infinity);
      if (rest.url && expiresAt > now) {
        rest.expiresAt = expiresAt;
        streamCache.set(cacheKey, { provider, platform, expiresAt, result: rest });
        if (streamCache.size > 96) streamCache.delete(streamCache.keys().next().value);
      }
      return rest;
    } catch (error) {
      if (signal?.aborted) throw abortError(signal, '取流已取消');
      const wrapped = toMusicError(error, '未能获取播放地址', { pageUrl: payload?.pageUrl || '' });
      return wrapped.toJSON();
    }
  }

  /* ---------- 歌词 ---------- */

  async function lyric(payload, options = {}) {
    const signal = options.signal;
    throwIfAborted(signal, '歌词获取已取消');
    const platform = payload?.platform;
    const id = String(payload?.id || '');
    if (Catalog.isAdapter(platform) && ctx.catalog && id) return ctx.catalog.lyric(payload);
    if (platform === 'navidrome' && ctx.navidrome && id) {
      try {
        const result = await ctx.navidrome.lyric(payload, { signal });
        return result.lrc ? result : { error: '服务器暂无同步歌词' };
      } catch (error) {
        throwIfAborted(signal, '歌词获取已取消');
        return toMusicError(error, 'Navidrome 歌词获取失败').toJSON();
      }
    }
    if (!PLATFORMS.includes(platform) || !id) return { error: '缺少歌曲 ID' };
    const cacheKey = `${platform}-${id}`;
    const cached = await lyricCache.get(cacheKey);
    throwIfAborted(signal, '歌词获取已取消');
    const tracks = (record) => ({
      lrc: typeof record?.lrc === 'string' ? record.lrc : '',
      tlrc: typeof record?.tlrc === 'string' ? record.tlrc : '',
      ...(typeof record?.ylrc === 'string' && record.ylrc ? {ylrc:record.ylrc} : {}),
      ...(typeof record?.rlrc === 'string' && record.rlrc ? {rlrc:record.rlrc} : {})
    });
    const cachedLyrics = cached?.lrc || cached?.ylrc;
    if (!options.force && cachedLyrics && (platform !== 'netease' || cached.wordTracks)) return tracks(cached);
    if (!options.force && cached?.empty && Number(cached.cachedAt) > 0
      && Date.now() - Number(cached.cachedAt) < NEGATIVE_LYRIC_TTL_MS) {
      return { error: '该平台暂无歌词' };
    }
    try {
      const identity = signal ? `:isolated-${++isolatedRequest}` : '';
      const result = tracks(await raceWithAbort(dedupe.run(`lyric:${cacheKey}${identity}`,
        () => providers[platform].lyric(payload, { signal })), signal, '歌词获取已取消'));
      throwIfAborted(signal, '歌词获取已取消');
      const available = Boolean(result.lrc || result.ylrc);
      await lyricCache.set(cacheKey, available
        ? { ...result, wordTracks:true, cachedAt: Date.now() }
        : { empty: true, cachedAt: Date.now() });
      return available ? result : { error: '该平台暂无歌词' };
    } catch (error) {
      if (signal?.aborted) throw abortError(signal, '歌词获取已取消');
      const wrapped = toMusicError(error, '歌词获取失败');
      if (!options.force && cachedLyrics && wrapped.retryable) return tracks(cached);
      return wrapped.toJSON();
    }
  }

  /* ---------- 详情（封面） ---------- */

  async function detail(payload) {
    try {
      if(Array.isArray(payload?.ids)){
        const ids=payload.ids;
        if(ids.length>12||ids.some(id=>typeof id!=='string'||!/^\d{1,15}$/.test(id)))return {error:'歌曲 ID 无效'};
        return await dedupe.run('album-covers:'+ids.join(','),()=>providers.netease.detail({ids}));
      }
      return await dedupe.run(`detail:${payload?.id}`, () => providers.netease.detail(payload));
    } catch (error) {
      const wrapped = toMusicError(error, '封面信息获取失败');
      return { error: wrapped.message };
    }
  }

  /* ---------- 封面代理 + 磁盘缓存 ---------- */

  async function cover(rawUrl, options = {}) {
    const signal = options.signal;
    throwIfAborted(signal, '封面获取已取消');
    const url = String(rawUrl || '');
    // catalog is an opaque local URL. Never copy private covers to the disk cache.
    if (ctx.catalog?.canOpenCover(url)) return {url};
    const privateCover = ctx.navidrome?.canOpenCover(url);
    if (!privateCover && (!/^https:\/\//.test(url) || !allowedMediaHost(url))) return { error: '封面来源不受支持' };
    const key = coverStore.keyFor(url);
    const existing = coverStore.findExisting(key);
    if (existing) return { url: ctx.fileUrlFor(existing) };
    try {
      const identity = signal ? `:isolated-${++isolatedRequest}` : '';
      return await raceWithAbort(dedupe.run(`cover:${key}${identity}`, async () => {
        const response = privateCover ? await ctx.navidrome.openCover(url, { signal }) : await http.request(url, {
          headers: { Referer: refererFor(url) },
          timeoutMs: 9000, signal
        });
        throwIfAborted(signal, '封面获取已取消');
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const type = String(response.headers.get('content-type') || '');
        if (!type.includes('image')) throw new Error('封面响应不是图片');
        const buffer = Buffer.from(await response.arrayBuffer());
        throwIfAborted(signal, '封面获取已取消');
        if (!buffer.length || buffer.length > 8 * 1024 * 1024) throw new Error('封面大小异常');
        const file = await coverStore.save(key, buffer, type);
        throwIfAborted(signal, '封面获取已取消');
        return { url: ctx.fileUrlFor(file) };
      }), signal, '封面获取已取消');
    } catch (error) {
      if (signal?.aborted) throw abortError(signal, '封面获取已取消');
      // 封面失败不能阻止播放：只返回 error，由渲染层降级
      return { error: `封面下载失败：${error?.message || '网络异常'}` };
    }
  }

  /* ---------- 我的歌单 ---------- */

  async function myPlaylists() {
    const [netease, qq, kugou] = await Promise.all(
      PLATFORMS.map((platform) =>
        providers[platform].myPlaylists().catch((error) => ({
          logged: false, playlists: [], error: `连接失败：${error?.message || '会话异常'}`
        })))
    );
    return { netease, qq, kugou, checkedAt: Date.now() };
  }

  async function playlistTracks(payload, options = {}) {
    const signal = options.signal;
    throwIfAborted(signal, '歌单拉取已取消');
    const platform = payload?.platform;
    if (!['netease', 'qq'].includes(platform)) {
      return { error: '该平台暂未开放歌单曲目', tracks: [] };
    }
    try {
      const identity = signal ? `:isolated-${++isolatedRequest}` : '';
      const result = await raceWithAbort(dedupe.run(`plist:${platform}:${payload?.id}${identity}`,
        () => providers[platform].playlistTracks(payload, { signal })), signal, '歌单拉取已取消');
      throwIfAborted(signal, '歌单拉取已取消');
      return result;
    } catch (error) {
      if (signal?.aborted) throw abortError(signal, '歌单拉取已取消');
      const wrapped = toMusicError(error, '歌单拉取失败');
      return { ...wrapped.toJSON(), tracks: [] };
    }
  }

  /* ---------- 登录状态 ---------- */

  async function authStatus(platform = '') {
    if (platform && !PLATFORMS.includes(platform)) return { logged: false, verified: false, code: ERROR_CODES.INVALID_INPUT, message: '不支持此来源或来源已移除' };
    if (PLATFORMS.includes(platform)) {
      return providers[platform].authStatus().catch((error) => ({ logged: false, verified: false,
        verificationUnavailable: true, ...toMusicError(error, '账号确认失败', { retryable: true }).toJSON() }));
    }
    const entries = await Promise.all(PLATFORMS.map(async (platform) => [
      platform,
      await providers[platform].authStatus().catch((error) => ({ logged: false, verified: false,
        verificationUnavailable: true, ...toMusicError(error, '账号确认失败', { retryable: true }).toJSON() }))
    ]));
    return Object.fromEntries(entries);
  }

  async function cacheStats() {
    const [lyrics, covers] = await Promise.all([
      lyricCache.stats(),
      coverStore.stats()
    ]);
    return {
      bytes: lyrics.bytes + covers.bytes,
      files: lyrics.files + covers.files,
      lyrics,
      covers
    };
  }

  function disposeCaches() {
    lyricCache.dispose?.();
    coverStore.dispose?.();
  }
  function invalidatePlatform(platform) {
    const factories = { netease: createNeteaseProvider, qq: createQQProvider, kugou: createKugouProvider };
    if (Object.hasOwn(factories, platform)) {
      streamSession[platform] += 1;
      providers[platform] = factories[platform](providerCtx);
    }
    for (const [key, entry] of streamCache) if (entry.platform === platform) streamCache.delete(key);
    searchCache.store.clear();
  }

  function invalidateStreamUrl(url) {
    for (const [key, entry] of streamCache) if (entry.result.url === url) streamCache.delete(key);
  }

  return {
    search,
    findStreamAlternates,
    stream,
    lyric,
    peekLyric: key => lyricCache.get(key, { touch: false }),
    detail,
    cover,
    myPlaylists,
    playlistTracks,
    authStatus,
    cacheStats,
    disposeCaches,
    invalidatePlatform,
    invalidateStreamUrl,
    providers,
    helpers: { refererFor, allowedMediaHost, redactSecrets: http.redactSecrets, DESKTOP_UA: http.DESKTOP_UA }
  };
}

module.exports = { createMusicService, PLATFORMS, ERROR_CODES };
