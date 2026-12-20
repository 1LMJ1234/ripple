'use strict';

/**
 * 网易云音乐 Provider。
 * 仅使用官方网页端接口与用户本人本地登录态（MUSIC_U 等 Cookie）。
 */

const { MusicError, ERROR_CODES, throwIfAborted, toMusicError, isAccessError, assertPlatformAccess } = require('./errors');
const { MemoryCache } = require('./cache');

const HOME = 'https://music.163.com/';
const QUALITY_BR = { auto: 999000, standard: 128000, high: 320000, lossless: 999000 };
const QUALITY_LABEL = { auto: '自动', standard: '标准 128K', high: '高品质 320K', lossless: '无损 FLAC' };

function normalizeQuality(raw) {
  return Object.hasOwn(QUALITY_BR, raw) ? raw : 'auto';
}

function actualQuality(format, bitrate) {
  const normalizedFormat = String(format || 'mp3').toLowerCase();
  const actualBitrate = Number(bitrate || 0);
  if (['flac', 'ape', 'alac'].includes(normalizedFormat) || actualBitrate >= 700000) {
    return { quality: 'lossless', qualityLabel: `无损 ${normalizedFormat.toUpperCase()}`, format: normalizedFormat };
  }
  if (actualBitrate >= 256000) {
    return { quality: 'high', qualityLabel: `高品质 ${Math.round(actualBitrate / 1000)}K`, format: normalizedFormat };
  }
  return {
    quality: 'standard',
    qualityLabel: actualBitrate ? `标准 ${Math.round(actualBitrate / 1000)}K` : '标准音质',
    format: normalizedFormat
  };
}

function toTrack(song) {
  const id = String(song.id);
  return {
    platform: 'netease',
    id,
    title: song.name || '未知歌曲',
    artist: (song.artists || song.ar || []).map((artist) => artist.name).join('/') || '未知歌手',
    album: song.album?.name || song.al?.name || '',
    duration: Number.isFinite(song.duration) ? song.duration / 1000
      : Number.isFinite(song.dt) ? song.dt / 1000 : undefined,
    coverUrl: song.al?.picUrl || song.album?.picUrl || undefined,
    pageUrl: `https://music.163.com/song?id=${id}`,
    qualities: ['standard', 'high', 'lossless'],
    extra: {}
  };
}

function createNeteaseProvider(ctx) {
  const { http } = ctx;
  const art = new MemoryCache({ttlMs:15*60*1000,maxSize:300});
  const headers = (cookieHeader = '') => ({
    Referer: HOME,
    ...(cookieHeader ? { Cookie: cookieHeader } : {})
  });

  async function accountCookie() {
    return ctx.cookieHeaderFor('netease', HOME).catch(() => '');
  }

  async function authStatus() {
    const cookies = await ctx.getCookies('netease').catch(() => []);
    const credentialPresent = cookies.some((cookie) => cookie.name === 'MUSIC_U' && cookie.value);
    if (!credentialPresent) return { logged: false, sessionReady: cookies.length > 0, verified: false, credentialPresent: false };
    const state = { logged: false, vip: false, nickname: '', sessionReady: true, credentialPresent: true, verified: false };
    try {
      const cookieHeader = cookies
        .filter((cookie) => String(cookie.domain || '').includes('163'))
        .map((cookie) => `${cookie.name}=${cookie.value}`).join('; ');
      const data = await http.fetchJson('https://music.163.com/api/nuser/account/get', {
        platform: 'netease', headers: headers(cookieHeader), timeoutMs: 6000
      });
      assertPlatformAccess(data, '网易云', { success: [200], pageUrl: HOME });
      const userId = data?.profile?.userId || data?.account?.id;
      const accountId = Number(data?.account?.id || userId);
      const profileId = Number(data?.profile?.userId || userId);
      state.logged = Number(data?.code) === 200 && Number.isSafeInteger(accountId) && accountId > 0
        && Number.isSafeInteger(profileId) && profileId === accountId;
      state.verified = state.logged;
      state.vip = state.logged && Number(data?.profile?.vipType || 0) > 0;
      state.nickname = state.logged ? data?.profile?.nickname || '' : '';
      if (!state.logged) Object.assign(state, { code: ERROR_CODES.LOGIN_REQUIRED, needsLogin: true,
        message: '官方接口未确认有效账号，请重新登录后检查' });
    } catch (error) {
      Object.assign(state, toMusicError(error, '暂时无法确认网易云账号', { retryable: true }).toJSON(),
        { stale: true, verificationUnavailable: !isAccessError(error), needsLogin: error?.code === ERROR_CODES.LOGIN_REQUIRED });
    }
    return state;
  }

  async function search(query, { signal } = {}) {
    // /get/web now returns an opaque result string. The official public POST
    // search route still returns ordinary song metadata without account access.
    const data = await http.fetchJson('https://music.163.com/api/search/get', {
      platform: 'netease', method: 'POST', body: new URLSearchParams({ s: query, type: '1', offset: '0', limit: '12' }).toString(),
      headers: { ...headers(), 'Content-Type': 'application/x-www-form-urlencoded' }, signal, timeoutMs: 8000
    });
    if ([301, 401].includes(Number(data?.code))) throw new MusicError('网易云要求登录后搜索', { code: ERROR_CODES.LOGIN_REQUIRED });
    if ([403, 460, -460].includes(Number(data?.code))) throw new MusicError('网易云拒绝该搜索，请在官方页面确认', { code: ERROR_CODES.PERMISSION_DENIED });
    if (Number(data?.code) === 429) throw new MusicError('网易云请求过于频繁，请稍后重试', { code: ERROR_CODES.RATE_LIMITED, retryable: true });
    const songs = data?.result?.songs;
    if (!songs && Number(data?.code) === 200 && Number(data?.result?.songCount) === 0) return [];
    if (!Array.isArray(songs)) throw new MusicError('网易云接口返回异常', { code: ERROR_CODES.API_CHANGED, retryable: true });
    return songs.map(toTrack);
  }

  async function accountStream(id, quality, signal, cookieHeader) {
    if (!cookieHeader.includes('MUSIC_U')) return null;
    const br = QUALITY_BR[quality];
    const url = `https://music.163.com/api/song/enhance/player/url?ids=[${id}]&br=${br}`;
    const data = await http.fetchJson(url, { platform: 'netease', headers: headers(cookieHeader), timeoutMs: 8000, signal });
    assertPlatformAccess(data, '网易云', { success: [200], pageUrl: HOME });
    const song = data?.data?.[0];
    if (!song || song.code !== 200 || !song.url) return null;
    const bitrate = Number(song.br || 0);
    const actual = actualQuality(song.type, bitrate);
    return {
      url: song.url,
      preview: !!song.freeTrialInfo,
      ...actual,
      bitrate,
      via: 'account'
    };
  }

  async function outerUrlStream(id, signal) {
    const outer = `https://music.163.com/song/media/outer/url?id=${id}.mp3`;
    const probe = await http.probeStream(outer, { headers: headers(), signal });
    if (!probe.ok && !probe.status) throw new MusicError('网易云音源连接失败，请检查网络后重试', { code: ERROR_CODES.NETWORK_ERROR, retryable: true });
    if (!probe.ok) return null;
    return {
      url: probe.finalUrl || outer,
      quality: 'standard',
      qualityLabel: '标准（外链）',
      format: 'mp3',
      bitrate: 128000,
      via: 'public',
      verified: true
    };
  }

  async function stream(payload, { onStage = () => {}, signal, directOnly = false } = {}) {
    const id = String(payload?.id || '').replace(/\D/g, '');
    const pageUrl = `https://music.163.com/song?id=${id}`;
    if (!id) throw new MusicError('缺少歌曲 ID', { code: ERROR_CODES.INVALID_INPUT });
    const quality = normalizeQuality(payload?.quality);
    let lastError = null;
    const optionalResult = (error) => { if (isAccessError(error)) throw error; lastError = error; return null; };

    onStage('account');
    const cookieHeader = await accountCookie();
    throwIfAborted(signal, '网易云取流已取消');
    const account = await accountStream(id, quality, signal, cookieHeader).catch(optionalResult);
    throwIfAborted(signal, '网易云取流已取消');
    if (account?.url) {
      onStage('verify');
      const probe = await http.probeStream(account.url, { headers: { Referer: HOME }, signal });
      throwIfAborted(signal, '网易云取流已取消');
      if (probe.ok) return { ...account, url: probe.finalUrl || account.url, pageUrl, expiresAt: 0, headers: { Referer: HOME }, verified: true };
      if (!probe.status) lastError = new MusicError('网易云音源连接失败，请检查网络后重试', { code: ERROR_CODES.NETWORK_ERROR, retryable: true });
    }

    onStage('connect');
    const outer = await outerUrlStream(id, signal).catch(optionalResult);
    throwIfAborted(signal, '网易云取流已取消');
    if (outer?.url) return { ...outer, pageUrl, expiresAt: 0, headers: { Referer: HOME } };

    if (ctx.sniff && !directOnly) {
      onStage('sniff');
      const sniffed = await ctx.sniff('netease', id, '', { signal }).catch(optionalResult);
      throwIfAborted(signal, '网易云取流已取消');
      if (sniffed?.url) {
        return { url: sniffed.url, pageUrl, quality: 'auto', qualityLabel: '网页自适应', format: '', bitrate: 0, via: 'official-page', expiresAt: 0, headers: { Referer: HOME }, verified: true };
      }
    }
    if (lastError && toMusicError(lastError, '音源连接失败').code === ERROR_CODES.NETWORK_ERROR) throw toMusicError(lastError, '音源连接失败');
    const logged = /(?:^|;\s*)MUSIC_U=[^;]+/.test(cookieHeader);
    throw new MusicError(
      logged ? '该歌曲暂无版权或需要会员，可在官方网页版收听' : '该歌曲需要登录或暂无版权，可在官方网页版收听',
      { code: logged ? ERROR_CODES.COPYRIGHT : ERROR_CODES.LOGIN_REQUIRED, pageUrl, retryable: false }
    );
  }

  async function lyric(payload, { signal } = {}) {
    const id = String(payload?.id || '').replace(/\D/g, '');
    if (!id) throw new MusicError('缺少歌曲 ID', { code: ERROR_CODES.INVALID_INPUT });
    const url = `https://music.163.com/api/song/lyric?id=${id}&lv=1&kv=1&yv=1&tv=-1&rv=1`;
    const data = await http.fetchJson(url, { platform: 'netease', headers: headers(await accountCookie()), timeoutMs: 8000, signal });
    assertPlatformAccess(data, '网易云', { success: [200], pageUrl: HOME });
    const source = data?.lrc;
    const timed = data?.yrc?.lyric || source?.yrc?.lyric;
    const ylrc = typeof timed === 'string' ? timed : '';
    if (!data?.nolyric && !data?.uncollected && !ylrc && !Object.hasOwn(data?.lrc || {}, 'lyric')) {
      throw new MusicError('网易云未返回可确认的歌词数据，请稍后重试', { code: ERROR_CODES.API_CHANGED, retryable: true });
    }
    return {
      lrc:source?.lyric || '',
      ylrc,
      tlrc:(ylrc && (data?.ytlrc?.lyric || source?.ytlrc?.lyric)) || data?.tlyric?.lyric || '',
      rlrc:(ylrc && (data?.yromalrc?.lyric || source?.yromalrc?.lyric)) || data?.romalrc?.lyric || source?.romalrc?.lyric || ''
    };
  }

  // The public search endpoint often omits album covers. Resolve only the
  // returned numeric song IDs in one bounded metadata request, without cookies.
  async function covers(ids) {
    if(!Array.isArray(ids)||ids.length>12||ids.some(id=>typeof id!=='string'||!/^\d{1,15}$/.test(id)))
      throw new MusicError('歌曲 ID 无效',{code:ERROR_CODES.INVALID_INPUT});
    const result={},missing=new Set();
    for(const id of ids){
      const known=art.get(id);
      if(known)result[id]=known;else missing.add(id);
    }
    if(missing.size){
      const url=HOME+'api/song/detail/?ids='+encodeURIComponent('['+[...missing].join(',')+']');
      const data=await http.fetchJson(url,{headers:headers(),timeoutMs:4600});
      for(const song of Array.isArray(data?.songs)?data.songs:[]){
        const id=String(song?.id);
        if(!missing.has(id))continue;
        let picture;
        try{picture=new URL(song?.album?.picUrl||song?.al?.picUrl);}catch{continue;}
        if(!/^https?:$/.test(picture.protocol)||picture.port||picture.username||picture.password||
           !/^(?:[a-z0-9-]+\.)*music\.126\.net$/i.test(picture.hostname))continue;
        picture.protocol='https:';
        result[id]=picture.href;art.set(id,picture.href);
      }
    }
    return {covers:result};
  }

  async function detail(payload) {
    if(Array.isArray(payload?.ids))return covers(payload.ids);
    const id = String(payload?.id || '').replace(/\D/g, '');
    if (!id) throw new MusicError('缺少歌曲 ID', { code: ERROR_CODES.INVALID_INPUT });
    const known=art.get(id);
    if(known)return {picUrl:known};
    const url = `https://music.163.com/api/song/detail/?id=${id}&ids=%5B${id}%5D`;
    const data = await http.fetchJson(url, { headers: headers(), timeoutMs: 8000 });
    const picUrl = data?.songs?.[0]?.album?.picUrl;
    if (!picUrl) throw new MusicError('未找到封面', { code: ERROR_CODES.NOT_FOUND });
    return { picUrl };
  }

  async function myPlaylists() {
    const result = { logged: false, nickname: '', playlists: [], error: '' };
    const login = await authStatus();
    result.logged = Boolean(login.logged);
    result.nickname = login.nickname || '';
    if (!login.logged) return { ...result, ...login, error: login.error || login.message || '' };
    try {
      const cookieHeader = await accountCookie();
      const account = await http.fetchJson('https://music.163.com/api/nuser/account/get', { platform: 'netease', headers: headers(cookieHeader), timeoutMs: 6000 });
      assertPlatformAccess(account, '网易云', { success: [200], pageUrl: HOME });
      const uid = account?.profile?.userId;
      if (!uid) throw new MusicError('账号信息中没有用户 ID', { code: ERROR_CODES.API_CHANGED });
      result.nickname = result.nickname || account?.profile?.nickname || '';
      let data;
      let lastError;
      for (const endpoint of [
        `https://music.163.com/api/user/playlist?uid=${uid}&limit=60&offset=0`,
        `https://music.163.com/api/v1/user/playlist?uid=${uid}&limit=60&offset=0`
      ]) {
        try {
          data = await http.fetchJson(endpoint, { platform: 'netease', headers: headers(cookieHeader), timeoutMs: 8000 });
          assertPlatformAccess(data, '网易云', { success: [200], pageUrl: HOME });
          if (Array.isArray(data?.playlist)) break;
        } catch (error) {
          if (isAccessError(error)) throw error;
          lastError = error;
        }
      }
      const lists = Array.isArray(data?.playlist) ? data.playlist : null;
      if (!lists) throw toMusicError(lastError, '平台未返回歌单列表', { retryable: true });
      result.playlists = [
        { id: 'daily', name: '每日推荐', count: 30, cover: '', special: 'daily' },
        ...lists.map((list) => ({
          id: String(list.id),
          name: list.name || '未命名歌单',
          count: list.trackCount || 0,
          cover: list.coverImgUrl || '',
          special: list.specialType === 5 || /喜欢/.test(list.name || '') ? 'liked' : ''
        }))
      ];
    } catch (error) {
      const wrapped = toMusicError(error, '同步失败');
      Object.assign(result, wrapped.toJSON());
    }
    return result;
  }

  async function playlistTracks(payload, { signal } = {}) {
    const id = String(payload?.id || '');
    if (!id) throw new MusicError('缺少歌单 ID', { code: ERROR_CODES.INVALID_INPUT });
    const cookieHeader = await accountCookie();
    if (id === 'daily') {
      const data = await http.fetchJson('https://music.163.com/api/v3/discovery/recommend/songs', { platform: 'netease', headers: headers(cookieHeader), timeoutMs: 9000, signal });
      assertPlatformAccess(data, '网易云', { success: [200], pageUrl: HOME });
      const songs = data?.data?.dailySongs;
      if (!Array.isArray(songs)) throw new MusicError('每日推荐接口返回异常', { code: ERROR_CODES.API_CHANGED, retryable: true });
      return { name: '每日推荐', tracks: songs.slice(0, 30).map(toTrack) };
    }
    const data = await http.fetchJson(`https://music.163.com/api/v6/playlist/detail?id=${id}&n=200`, { platform: 'netease', headers: headers(cookieHeader), timeoutMs: 9000, signal });
    assertPlatformAccess(data, '网易云', { success: [200], pageUrl: HOME });
    const tracks = data?.playlist?.tracks;
    if (!Array.isArray(tracks)) throw new MusicError('歌单接口返回异常', { code: ERROR_CODES.API_CHANGED, retryable: true });
    return { name: data?.playlist?.name || '歌单', tracks: tracks.slice(0, 200).map(toTrack) };
  }

  return { platform: 'netease', search, stream, lyric, detail, myPlaylists, playlistTracks, authStatus };
}

module.exports = { createNeteaseProvider };
