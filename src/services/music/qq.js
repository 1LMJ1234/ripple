'use strict';

/**
 * QQ 音乐 Provider。
 * 使用官方网页版接口（musicu.fcg / soso / lyric / vkey）与用户本人
 * 本地登录 Cookie（uin + skey/p_skey + qqmusic_key/qm_keyst）。
 * 不绕过会员、版权、地区限制。
 */

const { MusicError, ERROR_CODES, throwIfAborted, toMusicError, httpError, isAccessError, assertPlatformAccess } = require('./errors');

const HOME = 'https://y.qq.com/';
const { scopedCookies, pickCookie } = require('./credential-cookies');
const QUALITY_LABEL = { auto: '自动', standard: '标准 128K', high: '高品质 320K', lossless: '无损 FLAC' };

function normalizeQuality(raw) {
  return Object.hasOwn(QUALITY_LABEL, raw) ? raw : 'auto';
}

/** 官方网页版鉴权 g_tk：由 p_skey/skey 哈希而来 */
function gtkHash(key) {
  let hash = 5381;
  for (let i = 0; i < key.length; i += 1) hash += (hash << 5) + key.charCodeAt(i);
  return hash & 0x7fffffff;
}

function musicuUrl(uin, gtk = 5381) {
  const params = new URLSearchParams({
    format: 'json',
    loginUin: String(uin || 0),
    hostUin: '0',
    g_tk: String(gtk),
    platform: 'yqq.json',
    needNewCode: '0'
  });
  return `https://u.y.qq.com/cgi-bin/musicu.fcg?${params}`;
}

function trackFromDetail(track) {
  const songMid = track?.mid || track?.songmid;
  if (!songMid) return null;
  const albumMid = track.album?.mid || track.albummid;
  return {
    platform: 'qq',
    id: String(songMid),
    mediaMid: track.file?.media_mid || track.file?.strMediaMid || track.media_mid || songMid,
    title: track.name || track.songname || track.title || '未知歌曲',
    artist: (track.singer || track.vec_singer || []).map((singer) => singer.name).join('/') || '未知歌手',
    album: track.album?.name || track.albumname || '',
    duration: Number.isFinite(track.interval) ? track.interval : undefined,
    qualities: [
      Number(track.file?.size_128mp3 || track.size128 || 0) > 0 ? 'standard' : '',
      Number(track.file?.size_320mp3 || track.size320 || 0) > 0 ? 'high' : '',
      Number(track.file?.size_flac || track.sizeflac || track.sizeape || 0) > 0 ? 'lossless' : ''
    ].filter(Boolean),
    coverUrl: albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : undefined,
    pageUrl: `https://y.qq.com/n/ryqq/songDetail/${songMid}`,
    extra: { mediaMid: track.file?.media_mid || track.file?.strMediaMid || track.media_mid || songMid }
  };
}

function firstPlaylistId(...values) {
  const value = values.find((entry) => entry !== undefined && entry !== null && String(entry).trim() && String(entry) !== '0');
  return value === undefined ? '' : String(value);
}

function normalizePlaylist(list, { legacy = false, uin = '' } = {}) {
  const dirId = firstPlaylistId(list?.dirId, list?.dirid, list?.folderId);
  const tid = firstPlaylistId(list?.tid, list?.dissid, list?.globalId, list?.id);
  const name = String(
    legacy ? (list?.diss_name || list?.dirname || list?.name || '')
      : (list?.dirName || list?.dirname || list?.name || list?.title || '')
  ).trim() || '未命名歌单';
  const liked = /我喜欢|喜欢的音乐|favorite|收藏歌曲/i.test(name) || dirId === '201';
  const id = firstPlaylistId(tid, dirId);
  if (!id) return null;
  return {
    id,
    tid,
    dirId,
    name: liked && /^(默认|收藏|未命名歌单)$/i.test(name) ? '我喜欢' : name,
    count: Number(list?.songNum ?? list?.songnum ?? list?.song_cnt ?? list?.total_song_num ?? 0),
    cover: list?.picUrl || list?.picurl || list?.cover || list?.diss_cover || '',
    special: liked ? 'liked' : '',
    pageUrl: liked && !tid
      ? `https://y.qq.com/n/ryqq_v2/profile/like?uin=${encodeURIComponent(uin)}`
      : `https://y.qq.com/n/ryqq_v2/playlist/${encodeURIComponent(id)}`
  };
}

function mergePlaylists(primary, fallback) {
  const output = [];
  const seen = new Set();
  for (const item of [...primary, ...fallback]) {
    if (!item?.id) continue;
    const key = item.special === 'liked' ? 'liked' : `${item.id}:${item.dirId || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output.sort((a, b) => Number(b.special === 'liked') - Number(a.special === 'liked'));
}

function qualityCandidates(payload) {
  const id = String(payload?.id || '');
  const mediaMid = String(payload?.mediaMid || payload?.extra?.mediaMid || payload?.media_mid || id);
  const quality = normalizeQuality(payload?.quality);
  const definitions = {
    lossless: [
      ['F000', '.flac', 'flac', '无损 FLAC'],
      ['A000', '.ape', 'ape', '无损 APE'],
      ['M800', '.mp3', 'mp3', '高品质 320K'],
      ['M500', '.mp3', 'mp3', '标准 128K'],
      ['C400', '.m4a', 'm4a', '流畅 M4A']
    ],
    high: [
      ['M800', '.mp3', 'mp3', '高品质 320K'],
      ['O600', '.ogg', 'ogg', '高品质 OGG'],
      ['M500', '.mp3', 'mp3', '标准 128K'],
      ['C400', '.m4a', 'm4a', '流畅 M4A']
    ],
    standard: [
      ['M500', '.mp3', 'mp3', '标准 128K'],
      ['C400', '.m4a', 'm4a', '流畅 M4A']
    ],
    auto: [
      ['F000', '.flac', 'flac', '无损 FLAC'],
      ['M800', '.mp3', 'mp3', '高品质 320K'],
      ['M500', '.mp3', 'mp3', '标准 128K'],
      ['C400', '.m4a', 'm4a', '流畅 M4A']
    ]
  };
  return definitions[quality].map(([prefix, extension, format, label]) => ({
    id,
    quality: format === 'flac' || format === 'ape' ? 'lossless'
      : prefix === 'M800' || format === 'ogg' ? 'high'
        : 'standard',
    label,
    format,
    bitrate: format === 'flac' || format === 'ape' ? 0 : prefix === 'M800' || format === 'ogg' ? 320000 : 128000,
    filename: `${prefix}${mediaMid}${extension}`
  }));
}

function createQQProvider(ctx) {
  const { http } = ctx;
  const optionalResult = (error) => { if (isAccessError(error)) throw error; return null; };

  /* ---------- 登录凭证 ---------- */

  let sessionAuthst = '';
  let sessionUin = '';
  let credentialRefreshAt = 0;
  let credentialRefreshPromise = null;
  let credentialSignature = '';
  let credentialVerified = false;

  async function readCredentials() {
    const cookies = scopedCookies(await ctx.getCookies('qq'), HOME);
    const uinCookie = pickCookie(cookies, ['qqmusic_uin', 'wxuin', 'uin', 'p_uin', 'euin']);
    const uin = (uinCookie?.value || '').replace(/\D/g, '');
    const skeyCookie = pickCookie(cookies, ['p_skey', 'skey', 'p_lskey', 'qm_keyst']);
    const authCookie = pickCookie(cookies, ['qqmusic_key', 'qm_keyst', 'p_lskey']);
    const signature = uin && skeyCookie ? `${uin}:${skeyCookie.name}:${skeyCookie.value}` : '';
    if (signature !== credentialSignature) {
      sessionAuthst = '';
      sessionUin = uin;
      credentialRefreshAt = 0;
      credentialVerified = false;
      credentialSignature = signature;
    }
    if (!uin || Number(uin) <= 10000 || !skeyCookie) return null;
    const authst = sessionAuthst || authCookie?.value || '';
    const rawCookieHeader = cookies.filter((cookie) => String(cookie.domain || '').includes('qq.com'))
      .map((cookie) => `${cookie.name}=${cookie.value}`);
    const cookieHeader = authst
      ? [`qqmusic_key=${authst}`, `qm_keyst=${authst}`, ...rawCookieHeader.filter((entry) => !/^(qqmusic_key|qm_keyst)=/.test(entry))].join('; ')
      : rawCookieHeader.join('; ');
    return { uin, gtk: gtkHash(skeyCookie.value), authst, cookieHeader,
      verified: credentialVerified && Date.now() - credentialRefreshAt < 4 * 60 * 1000 };
  }

  /** 刷新 musickey（authst）：登录后必须刷新，不沿用旧密钥。 */
  async function refreshCredentials(force = false) {
    const current = await readCredentials();
    if (!current) return null;
    if (!force && current.verified) return current;
    const requestedSignature = credentialSignature;
    if (credentialRefreshPromise?.signature === requestedSignature) return credentialRefreshPromise.promise;
    credentialVerified = false;
    const refreshRecord = { signature: requestedSignature, promise: null };
    refreshRecord.promise = (async () => {
      const cookies = scopedCookies(await ctx.getCookies('qq'), HOME);
      const byName = new Map();
      for (const cookie of cookies) if (!byName.has(cookie.name)) byName.set(cookie.name, cookie.value);
      const params = new URLSearchParams({
        from: '1',
        force_access: '1',
        wxopenid: byName.get('wxopenid') || current.uin,
        wxrefresh_token: byName.get('wxrefresh_token') || '',
        musickey: byName.get('qqmusic_key') || byName.get('qm_keyst') || byName.get('p_lskey') || '',
        musicuin: current.uin,
        get_access_token: '1',
        ct: '1001',
        format: 'json',
        inCharset: 'utf-8',
        outCharset: 'utf-8'
      });
      let refreshedAuthst = '';
      try {
        const data = await http.fetchJson(`https://c.y.qq.com/base/fcgi-bin/login_get_musickey.fcg?${params}`, {
          platform: 'qq',
          headers: { Referer: HOME },
          timeoutMs: 7000
        });
        assertPlatformAccess(data, 'QQ 音乐', { success: [0], pageUrl: HOME });
        if (Number(data?.code ?? -1) === 0 && typeof data?.music_key === 'string' && data.music_key) {
          const latest = await readCredentials();
          if (!latest || requestedSignature !== credentialSignature) return latest;
          const remoteUin = String(data?.musicuin || data?.uin || '').replace(/\D/g, '');
          if (remoteUin && remoteUin !== current.uin) return latest;
          refreshedAuthst = data.music_key;
          if (ctx.setCookies) {
            await ctx.setCookies('qq', [
              ['qqmusic_key', refreshedAuthst],
              ['qm_keyst', refreshedAuthst]
            ]).catch(() => {});
          }
        }
      } catch (error) {
        if (isAccessError(error)) throw error;
        // Cookie can still be used for an explicitly requested playback, but
        // a failed renewal is not evidence of a verified login.
        credentialVerified = false;
      }
      const next = await readCredentials();
      if (!next || !refreshedAuthst || next.uin !== current.uin || next.gtk !== current.gtk) return next;
      sessionAuthst = refreshedAuthst;
      sessionUin = next.uin;
      credentialRefreshAt = Date.now();
      credentialVerified = true;
      const remainder = next.cookieHeader.split(/;\s*/)
        .filter((entry) => !/^(qqmusic_key|qm_keyst)=/.test(entry))
        .join('; ');
      return {
        ...next,
        verified: true,
        authst: refreshedAuthst,
        cookieHeader: `qqmusic_key=${refreshedAuthst}; qm_keyst=${refreshedAuthst}${remainder ? `; ${remainder}` : ''}`
      };
    })();
    credentialRefreshPromise = refreshRecord;
    try {
      return await refreshRecord.promise;
    } finally {
      if (credentialRefreshPromise === refreshRecord) credentialRefreshPromise = null;
    }
  }

  async function postMusicu(body, cred, referer = HOME, signal) {
    const response = await http.request(musicuUrl(cred?.uin || 0, cred?.gtk || 5381), {
      // Chromium 会话 fetch 禁止显式 Cookie 头；musicu 一律走非会话通道 + 显式 Cookie
      session: 'never',
      headers: {
        Referer: referer,
        'Content-Type': 'application/json',
        ...(cred?.cookieHeader ? { Cookie: cred.cookieHeader } : {})
      },
      method: 'POST',
      body: JSON.stringify(body),
      timeoutMs: 9000,
      signal
    });
    if (!response.ok) throw httpError(response.status, HOME);
    const data = await response.json();
    assertPlatformAccess(data, 'QQ 音乐', { success: [0], pageUrl: HOME });
    return data;
  }

  /* ---------- 搜索 ---------- */

  async function legacySearch(query, { signal } = {}) {
    const params = new URLSearchParams({
      ct: '24', qqmusic_ver: '1298', remoteplace: 'txt.yqq.center', t: '0', aggr: '1', cr: '1',
      catZhida: '1', lossless: '0', flag_qc: '0', p: '1', n: '12', w: query, g_tk: '5381',
      loginUin: '0', hostUin: '0', format: 'json', inCharset: 'utf8', outCharset: 'utf-8',
      notice: '0', platform: 'yqq', needNewCode: '0'
    });
    const data = await http.fetchJson(`https://c.y.qq.com/soso/fcgi-bin/client_search_cp?${params}`, {
      headers: { Referer: HOME }, signal, timeoutMs: 8000
    });
    assertPlatformAccess(data, 'QQ 音乐', { success: [0], pageUrl: HOME });
    const list = data?.data?.song?.list;
    if (!Array.isArray(list)) throw new MusicError('QQ 音乐接口返回异常', { code: ERROR_CODES.API_CHANGED, retryable: true });
    return list.filter((item) => item.songmid).map((item) => {
      const mediaMid = item.media_mid || item.strMediaMid || item.songmid;
      return {
        platform: 'qq',
        id: String(item.songmid),
        mediaMid,
        title: item.songname || '未知歌曲',
        artist: (item.singer || []).map((singer) => singer.name).join('/') || '未知歌手',
        album: item.albumname || '',
        duration: Number.isFinite(item.interval) ? item.interval : undefined,
        qualities: [
          item.size128 > 0 ? 'standard' : '',
          item.size320 > 0 ? 'high' : '',
          item.sizeflac > 0 || item.sizeape > 0 ? 'lossless' : ''
        ].filter(Boolean),
        coverUrl: item.albummid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${item.albummid}.jpg` : undefined,
        pageUrl: `https://y.qq.com/n/ryqq/songDetail/${item.songmid}`,
        extra: { mediaMid, songid: item.songid }
      };
    });
  }

  async function search(query, { signal } = {}) {
    try {
      return await legacySearch(query, { signal });
    } catch (error) {
      throwIfAborted(signal, 'QQ 搜索已取消');
      if (isAccessError(error)) throw error;
      // The official web search module is also shipped in QQ's own
      // /ryqq/js/common.chunk.*.js. Use it only after a failed legacy route,
      // with the user's own session; never fabricate results from an empty
      // or filtered response.
      const cred = await readCredentials();
      const data = await postMusicu({
        req_0: { module: 'music.search.SearchCgiService', method: 'DoSearchForQQMusicDesktop',
          param: { remoteplace: 'txt.yqq.center', searchid: String(Date.now()), search_type: 0,
            query, page_num: 1, num_per_page: 12 } },
        comm: { uin: Number(cred?.uin || 0), authst: cred?.authst || '', format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
      }, cred, HOME, signal);
      assertPlatformAccess(data?.req_0, 'QQ 音乐', { success: [0], pageUrl: HOME });
      const songs = data?.req_0?.data?.body?.song?.list;
      const metadata = data?.req_0?.data?.meta;
      if (!Array.isArray(songs) || !metadata) {
        throw new MusicError('QQ 音乐未返回可确认的搜索数据，请稍后重试', { code: ERROR_CODES.API_CHANGED, retryable: true });
      }
      if (!songs.length && Number(metadata.is_filter) < 0) {
        throw new MusicError('QQ 官方搜索返回过滤状态，暂未提供可验证的结果；请在官方页面重试', {
          code: ERROR_CODES.API_CHANGED, pageUrl: HOME, retryable: true
        });
      }
      return songs.map(trackFromDetail).filter(Boolean);
    }
  }

  /* ---------- 播放地址 ---------- */

  /** vkey 申请：一次请求全部候选音质，取第一个拿到 purl 的。 */
  async function requestVkey(payload, cred, signal) {
    const candidates = qualityCandidates(payload);
    const effective = cred || { uin: '0', authst: '', gtk: 5381, cookieHeader: '' };
    const uin = String(effective.uin || '0');
    const body = {
      req_0: {
        module: 'vkey.GetVkeyServer',
        method: 'CgiGetVkey',
        param: {
          guid: String(Math.floor(Math.random() * 1e9)),
          songmid: candidates.map((candidate) => candidate.id),
          songtype: candidates.map(() => 0),
          filename: candidates.map((candidate) => candidate.filename),
          uin,
          loginflag: 1,
          platform: '20'
        }
      },
      comm: { uin: Number(uin) || 0, authst: effective.authst || '', format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
    };
    const data = await postMusicu(body, effective, HOME, signal);
    assertPlatformAccess(data?.req_0, 'QQ 音乐', { success: [0], pageUrl: HOME });
    const infoList = data?.req_0?.data?.midurlinfo || [];
    const sip = (data?.req_0?.data?.sip || []).find((entry) => /^https?:/.test(entry));
    const index = infoList.findIndex((info) => Boolean(info?.purl));
    if (index < 0 || !sip) return null;
    const chosen = candidates[index];
    return {
      url: `${sip.replace(/^http:/, 'https:')}${infoList[index].purl}`,
      quality: chosen?.quality || normalizeQuality(payload?.quality),
      qualityLabel: chosen?.label || QUALITY_LABEL[normalizeQuality(payload?.quality)],
      format: chosen?.format || 'mp3',
      bitrate: chosen?.bitrate || 0,
      vkey: infoList[index].vkey || ''
    };
  }

  /** 搜索结果缺 mediaMid 时用详情接口补齐，否则 filename 拼错必 403。 */
  async function enrichPayload(payload, signal) {
    if (payload?.mediaMid && payload.mediaMid !== payload.id) return payload;
    const id = String(payload?.id || '');
    if (!id) return payload;
    const body = {
      req_0: {
        module: 'music.pf_song_detail_svr',
        method: 'get_song_detail_yqq',
        param: { song_type: 0, song_mid: id, song_id: 0 }
      },
      comm: { uin: 0, format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
    };
    try {
      const data = await postMusicu(body, null, HOME, signal);
      const track = data?.req_0?.data?.track_info;
      const mediaMid = track?.file?.media_mid || track?.file?.strMediaMid || track?.media_mid || '';
      if (!mediaMid) return payload;
      return {
        ...payload,
        mediaMid,
        qualities: payload.qualities?.length ? payload.qualities : [
          Number(track.file?.size_128mp3 || 0) > 0 ? 'standard' : '',
          Number(track.file?.size_320mp3 || 0) > 0 ? 'high' : '',
          Number(track.file?.size_flac || track.file?.size_ape || 0) > 0 ? 'lossless' : ''
        ].filter(Boolean)
      };
    } catch (error) {
      if (isAccessError(error)) throw error;
      return payload;
    }
  }

  async function stream(payload, { onStage = () => {}, signal, directOnly = false } = {}) {
    if(ctx.qqNative?.hasSession()){
      onStage('account');const id=String(payload?.id||'').replace(/[^\w-]/g,'');
      const result=await ctx.qqNative.call('/getMusicPlay/'+id,{quality:payload?.quality==='lossless'?'flac':payload?.quality==='high'?'320':'128',mediaId:payload?.mediaMid||payload?.extra?.mediaMid},signal);
      if(result.data?.playUrl)return{url:result.data.playUrl,quality:payload?.quality||'auto',qualityLabel:QUALITY_LABEL[payload?.quality]||'账号可用音质',format:'',bitrate:0,via:'account',expiresAt:0,headers:{Referer:HOME}};
      throw new MusicError('QQ 音乐账号未放行这首歌',{code:ERROR_CODES.PERMISSION_DENIED,pageUrl:HOME});
    }
    const id = String(payload?.id || '');
    const pageUrl = `https://y.qq.com/n/ryqq/songDetail/${id}`;
    if (!id) throw new MusicError('缺少歌曲 ID', { code: ERROR_CODES.INVALID_INPUT });
    let lastError = null;
    const optionalStreamResult = (error) => { if (isAccessError(error)) throw error; lastError = error; return null; };
    // 1) 本人登录态 vkey（登录账号优先，覆盖用户已购/会员内容）
    onStage('account');
    const directDeadline = Date.now() + 15_000;
    const directTimeout = AbortSignal.timeout(15_000);
    const directSignal = signal ? AbortSignal.any([signal, directTimeout]) : directTimeout;
    let [enriched, cred] = await Promise.all([
      enrichPayload({ ...payload, pageUrl }, directSignal),
      refreshCredentials().catch(optionalStreamResult)
    ]);
    throwIfAborted(signal, 'QQ 音乐取流已取消');
    if (cred && !directSignal.aborted) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const accountStream = await requestVkey(enriched, cred, directSignal).catch(optionalStreamResult);
        throwIfAborted(signal, 'QQ 音乐取流已取消');
        if (accountStream?.url) {
          onStage('verify');
          const probe = await http.probeStream(accountStream.url, { headers: { Referer: HOME }, signal: directSignal }).catch(optionalStreamResult);
          if (!probe) break;
          if (!probe.ok && !probe.status) lastError = new MusicError('QQ 音源连接失败，请检查网络后重试', { code: ERROR_CODES.NETWORK_ERROR, retryable: true });
          if (probe.ok) return {
            ...accountStream,
            url: probe.finalUrl || accountStream.url,
            pageUrl,
            via: 'account',
            expiresAt: 0,
            headers: { Referer: HOME },
            verified: true
          };
          // vkey 过期：强制刷新凭证后重试一次，不缓存坏地址
          if (attempt === 0 && [401, 403].includes(probe.status) && directDeadline - Date.now() >= 8_000) {
            const renewed = await refreshCredentials(true).catch(optionalStreamResult);
            if (renewed) cred = renewed;
          } else break;
        } else {
          break;
        }
      }
    }

    // 2) 访客公开 vkey 回退（免费试听内容）
    onStage('fallback');
    const guestStream = !directSignal.aborted && await requestVkey(enriched, null, directSignal).catch(optionalStreamResult);
    throwIfAborted(signal, 'QQ 音乐取流已取消');
    if (guestStream?.url) {
      onStage('verify');
      const probe = await http.probeStream(guestStream.url, { headers: { Referer: HOME }, signal: directSignal }).catch(optionalStreamResult);
      if (probe && !probe.ok && !probe.status) lastError = new MusicError('QQ 音源连接失败，请检查网络后重试', { code: ERROR_CODES.NETWORK_ERROR, retryable: true });
      if (probe?.ok) return {
        ...guestStream,
        url: probe.finalUrl || guestStream.url,
        pageUrl,
        via: 'public',
        expiresAt: 0,
        headers: { Referer: HOME },
        verified: true
      };
    }

    // 3) 官方网页版嗅探（用户本人会话内播放，Electron 环境）
    if (ctx.sniff && !directOnly) {
      onStage('sniff');
      const sniffed = await ctx.sniff('qq', id, '', { signal }).catch(optionalStreamResult);
      throwIfAborted(signal, 'QQ 音乐取流已取消');
      if (sniffed?.url) {
        return { url: sniffed.url, pageUrl, quality: 'auto', qualityLabel: '网页自适应', format: '', bitrate: 0, via: 'official-page', expiresAt: 0, headers: { Referer: HOME }, verified: true };
      }
    }

    if (lastError) throw toMusicError(lastError, '音源连接失败');
    throw new MusicError(
      cred ? 'QQ 音乐未向当前账号放行该歌曲（可能为会员/版权内容），可在官方客户端收听' : '该歌曲需要登录 QQ 音乐后收听，或暂无试听权限',
      { code: cred?.verified ? ERROR_CODES.PERMISSION_DENIED : cred ? ERROR_CODES.AUTH_UNVERIFIED : ERROR_CODES.LOGIN_REQUIRED, pageUrl, retryable: false }
    );
  }

  /* ---------- 歌词 ---------- */

  async function lyric(payload, { signal } = {}) {
    const id = String(payload?.id || '').replace(/[^\w-]/g, '');
    if (!id) throw new MusicError('缺少歌曲 ID', { code: ERROR_CODES.INVALID_INPUT });
    const params = new URLSearchParams({
      songmid: id, format: 'json', nobase64: '1', g_tk: '5381', loginUin: '0', hostUin: '0',
      inCharset: 'utf8', outCharset: 'utf-8', notice: '0', platform: 'yqq', needNewCode: '0'
    });
    const data = await http.fetchJson(`https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?${params}`, {
      headers: { Referer: HOME }, timeoutMs: 8000, signal
    });
    assertPlatformAccess(data, 'QQ 音乐', { success: [0], pageUrl: HOME });
    if (!Object.hasOwn(data || {}, 'lyric')) {
      throw new MusicError('QQ 音乐未返回可确认的歌词数据，请稍后重试', { code: ERROR_CODES.API_CHANGED, retryable: true });
    }
    let lrc = data?.lyric || '';
    if (lrc && !lrc.includes('[')) {
      try { lrc = Buffer.from(lrc, 'base64').toString('utf8'); } catch { lrc = ''; }
    }
    // QQ 歌词翻译段以 [trans:] 起始，拆出后按翻译时间轴合并
    let tlrc = '';
    if (lrc.includes('[trans:]')) {
      const segments = lrc.split('[trans:]');
      lrc = segments[0];
      tlrc = segments.slice(1).join('\n');
    }
    return { lrc, tlrc };
  }

  /* ---------- 登录状态 ---------- */

  async function authStatus() {
    if(ctx.qqNative?.hasSession())return ctx.qqNative.status();
    const cookies = scopedCookies(await ctx.getCookies('qq'), HOME);
    const uinCookie = pickCookie(cookies, ['qqmusic_uin', 'wxuin', 'uin', 'p_uin', 'euin']);
    const uin = (uinCookie?.value || '').replace(/\D/g, '');
    const hasKey = cookies.some((cookie) => ['qm_keyst', 'qqmusic_key', 'p_skey', 'skey'].includes(cookie.name) && cookie.value);
    if (!uin || Number(uin) <= 10000 || !hasKey) return { logged: false, uin: '', sessionReady: cookies.length > 0, credentialPresent: false, verified: false };
    try {
      const cred = await refreshCredentials();
      if (!cred) return { logged: false, uin: '', sessionReady: true, credentialPresent: true, verified: false, needsLogin: true };
      if(cred.uin!==uin)return{logged:false,verified:false,credentialPresent:true,verificationUnavailable:true,needsLogin:false};
      // Profile verification also accepts a saved music key when legacy renewal
      // is unavailable. A cookie by itself still never proves account identity.
      const body = {
        req_0: { module: 'userInfo.VipQueryServer', method: 'SRFVipQuery_V2', param: { uin_list: [uin] } },
        req_1: { module: 'userInfo.BaseUserInfoServer', method: 'get_user_baseinfo_v2', param: { vec_uin: [uin] } },
        req_2: { module: 'music.UserInfo.userInfoServer', method: 'GetLoginUserInfo', param: {} },
        comm: { uin: Number(uin), authst: cred.authst, format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
      };
      const data = await postMusicu(body, cred);
      const latest = await readCredentials();
      if (!latest || latest.uin !== cred.uin || latest.gtk !== cred.gtk) return { logged: false, verified: false,
        credentialPresent: Boolean(latest), sessionReady: Boolean(latest), code: ERROR_CODES.AUTH_UNVERIFIED, needsLogin: !latest };
      const vip = data?.req_0?.data?.infoMap?.[uin];
      const info = data?.req_1?.data?.map_userinfo?.[uin];
      if(data?.req_2)assertPlatformAccess(data.req_2,'QQ 音乐',{success:[0],pageUrl:HOME});
      // Renewal confirms possession of this account's credential; profile
      // confirms identity. VIP lookup is optional and never gates login.
      assertPlatformAccess(data?.req_1, 'QQ 音乐', { success: [0], pageUrl: HOME });
      const privateInfo=data?.req_2?.data?.info;
      const credentialConfirmed=cred.verified||(data?.req_2?.code===0&&Boolean(privateInfo));
      const logged = credentialConfirmed && data?.req_1?.code === 0 && Boolean(info);
      return {
        logged, verified: logged, sessionReady: true, credentialPresent: true, needsLogin: false,
        verificationUnavailable: !logged,
        message: logged ? '' : '会话已保存，账号信息暂时无法验证，请重试',
        uin,
        nickname: info?.nick || info?.nickname || '',
        vip: data?.req_0?.code === 0 && Number(vip?.vip || vip?.svip || vip?.green_vip || 0) > 0,
        vipUnavailable: data?.req_0?.code !== 0 || !vip
      };
    } catch (error) {
      // Preserve the local session, but do not claim account verification when
      // the official profile check failed or timed out.
      return { logged: false, verified: false, sessionReady: true, credentialPresent: true, uin, nickname: '', vip: false,
        stale: true, verificationUnavailable: true,
        ...toMusicError(error, '暂时无法确认 QQ 音乐账号', { retryable: true }).toJSON(),
        verificationUnavailable: !isAccessError(error), needsLogin: error?.code === ERROR_CODES.LOGIN_REQUIRED };
    }
  }

  /* ---------- 我的歌单 ---------- */

  async function myPlaylists() {
    if(ctx.qqNative?.hasSession()){
      const login=await authStatus();if(!login?.logged)return{...login,playlists:[],error:login?.message||''};
      try{const data=await ctx.qqNative.call('/user/playlist');const playlists=(data.playlist||[]).map(list=>normalizePlaylist(list,{uin:login.uin})).filter(Boolean);
        if(!playlists.some(p=>p.special==='liked'))playlists.unshift({id:'201',dirId:'201',tid:'',name:'我喜欢',count:0,cover:'',special:'liked'});
        return{...login,playlists,error:''};
      }catch(error){return{...login,playlists:[],...toMusicError(error,'QQ 歌单同步失败').toJSON()};}
    }
    const result = { logged: false, uin: '', playlists: [], error: '' };
    let playlistWarning = '';
    const login = await authStatus();
    result.logged = Boolean(login.logged);
    result.uin = login.uin || '';
    if (!login.logged) return { ...result, ...login, error: login.error || login.message || '' };
    try {
      const cred = await refreshCredentials();
      if (!cred) throw new MusicError('登录凭证尚未刷新，请关闭登录窗口后重试', { code: ERROR_CODES.LOGIN_REQUIRED, retryable: true });
      result.uin = cred.uin;

      // 优先新版 musicasset 接口
      const ownedBody = {
        req_0: {
          module: 'music.musicasset.PlaylistBaseRead',
          method: 'GetPlaylistByUin',
          param: { uin: cred.uin, bWithoutStatus: false }
        },
        comm: { uin: Number(cred.uin), authst: cred.authst, format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
      };
      const ownedData = await postMusicu(ownedBody, cred).catch(optionalResult);
      assertPlatformAccess(ownedData?.req_0, 'QQ 音乐', { success: [0], pageUrl: HOME });
      const ownedLists = ownedData?.req_0?.data?.v_playlist;
      if (Array.isArray(ownedLists) && ownedLists.length) {
        result.playlists = ownedLists
          .map((list) => normalizePlaylist(list, { uin: cred.uin }))
          .filter(Boolean);
      }

      // 旧版 fcg 兼容
      if (!result.playlists.length) {
        const params = new URLSearchParams({
          hostUin: cred.uin, hostuin: cred.uin, sin: '0', size: '60', g_tk: String(cred.gtk),
          loginUin: cred.uin, format: 'json', inCharset: 'utf8', outCharset: 'utf-8',
          notice: '0', platform: 'yqq', needNewCode: '0'
        });
        const data = await http.fetchJson(`https://c6.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss?${params}`, {
          session: 'never',
          headers: { Referer: `https://y.qq.com/portal/profile.html?uin=${cred.uin}`, Cookie: cred.cookieHeader },
          timeoutMs: 8000
        }).catch(optionalResult);
        assertPlatformAccess(data, 'QQ 音乐', { success: [0], pageUrl: HOME });
        const lists = Array.isArray(data?.data?.disslist) ? data.data.disslist : [];
        result.playlists = lists
          .map((list) => normalizePlaylist(list, { legacy: true, uin: cred.uin }))
          .filter(Boolean);
        if (!result.playlists.length && Number(data?.code) === 4000) {
          playlistWarning = '官方页面隐私校验未放行公开歌单，已继续尝试账号私有目录';
        }
      }

      // 网页抓取兜底（Electron 注入）
      if ((!result.playlists.length || !result.playlists.some((list) => list.special === 'liked')) && ctx.scrapeQQPlaylists) {
        const scraped = await ctx.scrapeQQPlaylists(cred.uin).catch(() => []);
        if (scraped.length) result.playlists = mergePlaylists(result.playlists, scraped);
      }
      result.playlists = mergePlaylists(result.playlists, []);
      const hadRemotePlaylists = result.playlists.length > 0;
      // QQ 每个账号都保留 dirId=201 的默认收藏目录。即使公开歌单接口因
      // 隐私设置没有返回它，也应提供“我喜欢”入口并交给私有目录接口读取。
      if (!result.playlists.some((list) => list.special === 'liked')) {
        result.playlists.unshift({
          id: '201', tid: '', dirId: '201', name: '我喜欢', count: 0, cover: '', special: 'liked',
          pageUrl: `https://y.qq.com/n/ryqq_v2/profile/like?uin=${encodeURIComponent(cred.uin)}`
        });
      }
      if (!hadRemotePlaylists) result.error = playlistWarning || '官方接口未返回个人歌单；“我喜欢”入口仍需实际曲目授权确认';
    } catch (error) {
      const wrapped = toMusicError(error, '同步失败');
      Object.assign(result, wrapped.toJSON());
    }
    return result;
  }

  /* ---------- 歌单曲目 ---------- */

  async function fetchSongDetailsByIds(entries, cred, limit = 200, signal) {
    const requested = entries.slice(0, limit);
    const tracks = [];
    for (let offset = 0; offset < requested.length; offset += 40) {
      const chunk = requested.slice(offset, offset + 40);
      const body = {
        comm: { uin: Number(cred?.uin || 0), authst: cred?.authst || '', format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
      };
      chunk.forEach((entry, index) => {
        const songId = typeof entry === 'object' ? (entry.songid || entry.songId || entry.id) : entry;
        const songType = typeof entry === 'object' ? (entry.songtype || entry.songType || entry.type || 0) : 0;
        body[`req_${index}`] = {
          module: 'music.pf_song_detail_svr',
          method: 'get_song_detail_yqq',
          param: { song_type: Number(songType), song_mid: '', song_id: Number(songId || 0) }
        };
      });
      throwIfAborted(signal, '歌单拉取已取消');
      const data = await postMusicu(body, cred, HOME, signal).catch(optionalResult);
      if (!data) continue;
      chunk.forEach((_entry, index) => {
        const mapped = trackFromDetail(data?.[`req_${index}`]?.data?.track_info);
        if (mapped) tracks.push(mapped);
      });
    }
    return tracks;
  }

  function extractAssetSongLists(data) {
    const root = data?.req_0?.data || {};
    const candidates = [
      root.v_songInfo, root.vec_songinfo, root.songInfoList, root.songlist, root.songList,
      root.data?.v_songInfo, root.data?.songlist, root.playlist?.songlist
    ];
    const songs = candidates.find((entry) => Array.isArray(entry) && entry.length) || [];
    const tracks = songs
      .map((entry) => entry?.songInfo || entry?.songinfo || entry?.trackInfo || entry)
      .map(trackFromDetail)
      .filter(Boolean);
    const idCandidates = [root.v_songId, root.vec_songid_type, root.songIds, root.data?.v_songId];
    const ids = idCandidates.find((entry) => Array.isArray(entry) && entry.length) || [];
    return { root, tracks, ids };
  }

  async function readMusicAssetPlaylist(payload, cred, signal) {
    const dirId = Number(payload?.dirId || (payload?.special === 'liked' ? 201 : 0));
    if (!dirId) return null;
    const common = { uin: String(cred.uin), dirId, from: 0, size: 200, bOnlySong: false };
    const requests = [
      {
        module: 'music.musicasset.PlaylistDetailRead', method: 'GetPlaylistDetail',
        param: { ...common, globalId: Number(payload?.tid || 0), bTag: true, bPath: true }
      },
      ...(payload?.special === 'liked' ? [{
        module: 'music.musicasset.SongFavRead', method: 'GetSongFavList',
        param: { uin: String(cred.uin), dirId, offset: 0, start: 0, size: 200 }
      }] : [])
    ];
    for (const request of requests) {
      const body = {
        req_0: request,
        comm: { uin: Number(cred.uin), authst: cred.authst, format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
      };
      throwIfAborted(signal, '歌单拉取已取消');
      const data = await postMusicu(body, cred, HOME, signal).catch(optionalResult);
      assertPlatformAccess(data?.req_0, 'QQ 音乐', { success: [0], pageUrl: HOME });
      if (!data || Number(data?.req_0?.code ?? -1) !== 0) continue;
      const extracted = extractAssetSongLists(data);
      if (extracted.tracks.length) return { name: payload?.name || extracted.root?.dirName || 'QQ 歌单', tracks: extracted.tracks.slice(0, 200) };
      if (extracted.ids.length) {
        const tracks = await fetchSongDetailsByIds(extracted.ids, cred, 200, signal);
        if (tracks.length) return { name: payload?.name || extracted.root?.dirName || 'QQ 歌单', tracks };
      }
      if (Array.isArray(extracted.root?.v_songInfo) && !extracted.root.v_songInfo.length
        && Number(extracted.root.total_song_num || payload?.count || 0) === 0) {
        return { name: payload?.name || extracted.root?.dirName || 'QQ 歌单', tracks: [] };
      }
    }
    return null;
  }

  async function playlistTracks(payload, { signal } = {}) {
    if(ctx.qqNative?.hasSession()){
      const liked=payload?.special==='liked'||String(payload?.dirId)==='201',tracks=[];let more=false;
      for(let offset=0;offset<200;offset+=100){const result=await ctx.qqNative.call(liked?'/user/liked-songs':'/user/playlist-detail',{offset,limit:100,...(liked?{}:{tid:payload?.tid||payload?.id,dirid:payload?.dirId})},signal);tracks.push(...(result.songs||[]).map(t=>trackFromDetail(t.songInfo||t.songinfo||t)).filter(Boolean));more=Boolean(result.more);if(!more)break;}
      return{name:payload?.name||'QQ 歌单',tracks,more};
    }
    const id = firstPlaylistId(payload?.id, payload?.tid, payload?.dirId);
    if (!id) throw new MusicError('缺少歌单 ID', { code: ERROR_CODES.INVALID_INPUT });
    const cred = await refreshCredentials();
    if (!cred) throw new MusicError('未登录 QQ 音乐', { code: ERROR_CODES.LOGIN_REQUIRED, retryable: true });

    // “我喜欢”等账号私有目录使用 dirId，不是公开歌单 tid；必须先走 musicasset。
    const assetPlaylist = await readMusicAssetPlaylist(payload, cred, signal);
    if (Array.isArray(assetPlaylist?.tracks)) return assetPlaylist;

    // 新版 aiDissInfo
    const detailBody = {
      req_0: {
        module: 'music.srfDissInfo.aiDissInfo',
        method: 'uniform_get_Dissinfo',
        param: {
          disstid: Number(id), userinfo: 1, tag: 1, orderlist: 1,
          song_begin: 0, song_num: 200, onlysonglist: 0, enc_host_uin: ''
        }
      },
      comm: { uin: Number(cred.uin), authst: cred.authst, format: 'json', ct: 24, cv: 0, platform: 'yqq.json' }
    };
    const modernData = await postMusicu(detailBody, cred, `https://y.qq.com/n/ryqq_v2/playlist/${id}`, signal).catch(optionalResult);
    assertPlatformAccess(modernData?.req_0, 'QQ 音乐', { success: [0], pageUrl: HOME });
    const modernSongs = modernData?.req_0?.data?.songlist;
    if (modernData?.req_0?.code === 0 && Array.isArray(modernSongs) && modernSongs.length) {
      const detail = modernData.req_0.data.dirinfo;
      return {
        name: detail?.title || detail?.dissname || detail?.dirName || '歌单',
        tracks: modernSongs.slice(0, 200)
          .map((entry) => entry.songInfo || entry.songinfo || entry)
          .filter((song) => song.mid || song.songmid)
          .map(trackFromDetail)
          .filter(Boolean)
      };
    }
    // 私密歌单走 songid 列表 → 批量详情
    const privateSongIds = modernData?.req_0?.data?.vec_songid_type;
    if (modernData?.req_0?.code === 0 && Array.isArray(privateSongIds) && privateSongIds.length) {
      const detailed = await fetchSongDetailsByIds(privateSongIds, cred, 200, signal);
      if (detailed.length) {
        return { name: payload?.name || modernData?.req_0?.data?.dirinfo?.title || 'QQ 歌单', tracks: detailed };
      }
    }
    // 旧版 getcdinfo
    const params = new URLSearchParams({
      type: '1', json: '1', utf8: '1', onlysong: '0', new_format: '1', disstid: id,
      format: 'json', g_tk: String(cred.gtk), loginUin: cred.uin, hostUin: '0',
      inCharset: 'utf8', outCharset: 'utf-8', notice: '0', platform: 'yqq', needNewCode: '0'
    });
    const data = await http.fetchJson(`https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?${params}`, {
      session: 'never',
      headers: { Referer: HOME, Cookie: cred.cookieHeader },
      timeoutMs: 9000, signal
    }).catch(optionalResult);
    assertPlatformAccess(data, 'QQ 音乐', { success: [0], pageUrl: HOME });
    const cd = data?.cdlist?.[0];
    const songs = Array.isArray(cd?.songlist) ? cd.songlist : [];
    if (!songs.length && ctx.scrapeQQPlaylistTracks) {
      const scraped = await ctx.scrapeQQPlaylistTracks({ ...payload, id, uin: cred.uin }).catch(() => []);
      if (scraped.length) {
        return { name: payload?.name || modernData?.req_0?.data?.dirinfo?.title || cd?.dissname || '歌单', tracks: scraped };
      }
    }
    if (!songs.length && (payload?.special === 'liked' || Number(modernData?.req_0?.data?.total_song_num || payload?.count || 0) > 0)) {
      throw new MusicError('QQ 音乐已识别账号与歌单，但官方接口未向第三方桌面会话放行该私密歌单的曲目', { code: ERROR_CODES.PERMISSION_DENIED, pageUrl: payload?.pageUrl || HOME });
    }
    if (!Array.isArray(cd?.songlist) && !Array.isArray(modernSongs)) {
      throw new MusicError('QQ 音乐未返回可确认的歌单曲目，请检查网络后重试', { code: ERROR_CODES.API_CHANGED, retryable: true });
    }
    return {
      name: cd?.dissname || '歌单',
      tracks: songs.slice(0, 200).filter((song) => song.songmid).map((song) => ({
        platform: 'qq',
        id: String(song.songmid),
        mediaMid: song.media_mid || song.strMediaMid || song.songmid,
        title: song.songname || song.title || '未知歌曲',
        artist: (song.singer || []).map((singer) => singer.name).join('/') || '未知歌手',
        album: song.albumname || '',
        duration: Number.isFinite(song.interval) ? song.interval : undefined,
        qualities: [
          Number(song.size128 || 0) > 0 ? 'standard' : '',
          Number(song.size320 || 0) > 0 ? 'high' : '',
          Number(song.sizeflac || song.sizeape || 0) > 0 ? 'lossless' : ''
        ].filter(Boolean),
        coverUrl: song.albummid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${song.albummid}.jpg` : undefined,
        pageUrl: `https://y.qq.com/n/ryqq/songDetail/${song.songmid}`,
        extra: { mediaMid: song.media_mid || song.strMediaMid || song.songmid }
      }))
    };
  }

  return { platform: 'qq', search, stream, lyric, myPlaylists, playlistTracks, authStatus, refreshCredentials };
}

module.exports = { createQQProvider };
