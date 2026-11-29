'use strict';

/**
 * 酷狗音乐 Provider。
 * 使用官方网页版接口（complexsearch / wwwapi play/songinfo / yy getdata）
 * 与用户本人本地登录 Cookie（KuGoo、KugooID、token、userid、kg_mid）。
 * 未登录时明确返回 LOGIN_REQUIRED；不绕过会员与付费权限。
 */

const crypto = require('crypto');
const { scopedCookies, pickCookie } = require('./credential-cookies');
const { MusicError, ERROR_CODES, throwIfAborted, isAccessError, assertPlatformAccess } = require('./errors');

const HOME = 'https://www.kugou.com/';
const WEB_SECRET = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt';

/** 官方网页接口签名：md5(secret + 排序拼接参数 + secret) 大写 */
function signedParams(params) {
  const canonical = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('');
  return {
    ...params,
    signature: crypto.createHash('md5').update(`${WEB_SECRET}${canonical}${WEB_SECRET}`).digest('hex').toUpperCase()
  };
}

function createKugouProvider(ctx) {
  const { http } = ctx;

  /* ---------- 登录凭证 ---------- */

  /** 从 persist:kugou 分区读取账号凭证；未登录返回 { userId:'0', token:'' } */
  async function readAccount() {
    const cookies = scopedCookies(await ctx.getCookies('kugou'), HOME);
    const cookieValue = (...names) => {
      return pickCookie(cookies, names)?.value || '';
    };
    let kugooCookie = cookieValue('KuGoo');
    try { kugooCookie = decodeURIComponent(kugooCookie); } catch { /* 保留原始值 */ }
    const accountField = (name) => kugooCookie.match(new RegExp(`(?:^|[&;])${name}=([^&;]+)`, 'i'))?.[1] || '';
    const clienttime = String(Date.now());
    const mid = cookieValue('kg_mid', 'mid') || crypto.createHash('md5').update(`ripple-${clienttime}`).digest('hex');
    return {
      mid,
      dfid: cookieValue('kg_dfid', 'dfid') || '-',
      userId: cookieValue('userid', 'KugooID') || accountField('KugooID') || '0',
      token: cookieValue('token', 'KUGOU_API_VIP_KEY', 'KugooPwd') || accountField('KugooPwd') || '',
      cookieHeader: cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join('; '),
      logged: Boolean(
        (cookieValue('userid', 'KugooID') || accountField('KugooID'))
        && (cookieValue('token', 'KUGOU_API_VIP_KEY', 'KugooPwd') || accountField('KugooPwd'))
      )
    };
  }

  async function authStatus() {
    const account = await readAccount();
    const cookies = await ctx.getCookies('kugou').catch(() => []);
    return {
      logged: false, verified: false,
      credentialPresent: account.logged && account.userId !== '0',
      sessionReady: cookies.length > 0, portalOnly: true,
      verificationUnavailable: account.logged && account.userId !== '0',
      code: account.logged ? ERROR_CODES.AUTH_UNVERIFIED : ERROR_CODES.LOGIN_REQUIRED,
      needsLogin: !account.logged,
      retryable: account.logged,
      message: account.logged ? '网页会话已保存，账号暂无法验证；可重新验证或打开官方页面。歌单同步尚不可用' : '请在酷狗官方页面登录'
    };
  }

  /* ---------- 搜索 ---------- */

  async function search(query, { signal } = {}) {
    const clienttime = String(Date.now());
    const mid = crypto.createHash('md5').update(`ripple-${clienttime}`).digest('hex');
    const params = signedParams({
      srcappid: '2919',
      clientver: '1000',
      clienttime,
      mid,
      uuid: mid,
      dfid: '-',
      keyword: query,
      page: '1',
      pagesize: '12',
      bitrate: '0',
      isfuzzy: '0',
      inputtype: '0',
      platform: 'WebFilter',
      userid: '0',
      iscorrection: '1',
      privilege_filter: '0',
      filter: '10',
      token: '',
      appid: '1014'
    });
    const url = `https://complexsearch.kugou.com/v2/search/song?${new URLSearchParams(params)}`;
    const data = await http.fetchJson(url, { headers: { Referer: HOME }, signal, timeoutMs: 10000 });
    const list = data?.data?.lists;
    if (!Array.isArray(list)) throw new MusicError(data?.error_msg || '酷狗接口返回异常', { code: ERROR_CODES.API_CHANGED, retryable: true });
    return list.filter((item) => item.FileHash && item.EMixSongID).map((item) => {
      const image = String(item.Image || item.trans_param?.union_cover || '').replace('{size}', '400');
      // 取流所需字段全部保留：FileHash/HQFileHash/SQFileHash/EMixSongID/AlbumID
      return {
        platform: 'kugou',
        id: String(item.EMixSongID),
        encodeId: String(item.EMixSongID),
        hash: item.FileHash,
        highHash: item.HQFileHash || '',
        losslessHash: item.SQFileHash || '',
        albumId: String(item.AlbumID || ''),
        title: item.SongName || item.OriSongName || '未知歌曲',
        artist: item.SingerName || (item.Singers || []).map((singer) => singer.name).join('/') || '未知歌手',
        album: item.AlbumName || '',
        duration: Number(item.Duration) || undefined,
        qualities: [
          item.FileHash ? 'standard' : '',
          item.HQFileHash ? 'high' : '',
          item.SQFileHash ? 'lossless' : ''
        ].filter(Boolean),
        coverUrl: image ? image.replace(/^http:/, 'https:') : undefined,
        pageUrl: `https://www.kugou.com/mixsong/${encodeURIComponent(item.EMixSongID)}.html`,
        extra: {
          hash: item.FileHash,
          highHash: item.HQFileHash || '',
          losslessHash: item.SQFileHash || '',
          albumId: String(item.AlbumID || ''),
          encodeId: String(item.EMixSongID)
        }
      };
    });
  }

  /* ---------- 播放地址 ---------- */

  function pickHash(payload) {
    const quality = ['lossless', 'high', 'standard', 'auto'].includes(payload?.quality) ? payload.quality : 'auto';
    const losslessHash = payload?.losslessHash || payload?.extra?.losslessHash || '';
    const highHash = payload?.highHash || payload?.extra?.highHash || '';
    const standardHash = payload?.hash || payload?.extra?.hash || '';
    if (quality === 'lossless' && losslessHash) return { hash: losslessHash, quality: 'lossless', qualityLabel: '无损 FLAC', format: 'flac' };
    if ((quality === 'high' || quality === 'auto' || quality === 'lossless') && highHash) return { hash: highHash, quality: 'high', qualityLabel: '高品质 320K', format: 'mp3' };
    return { hash: standardHash, quality: 'standard', qualityLabel: '标准 128K', format: 'mp3' };
  }

  function classifyFailure(body) {
    const ssaCode = body?.['SSA-CODE'];
    const privilege = body?.privilege;
    if (ssaCode) return { code: ERROR_CODES.API_CHANGED, message: '酷狗接口风控校验未通过（接口可能已变化）' };
    if (Number(privilege) === 0 || Number(privilege) >= 8) return { code: ERROR_CODES.VIP_REQUIRED, message: '该歌曲需要酷狗会员或付费权限' };
    return null;
  }

  async function accountStream(payload, account, chosen, signal) {
    const encodeId = String(payload?.encodeId || payload?.extra?.encodeId || payload?.id || '');
    const clienttime = String(Date.now());
    const params = signedParams({
      srcappid: '2919',
      clientver: '20000',
      clienttime,
      mid: account.mid,
      uuid: account.mid,
      dfid: account.dfid,
      appid: '1014',
      platid: '4',
      encode_album_audio_id: encodeId,
      hash: chosen.hash,
      token: account.token,
      userid: account.userId
    });
    const headers = {
      Referer: payload?.pageUrl || HOME,
      Cookie: [account.cookieHeader, `kg_mid=${account.mid}`].filter(Boolean).join('; ')
    };
    const data = await http.fetchJson(`https://wwwapi.kugou.com/play/songinfo?${new URLSearchParams(params)}`, {
      platform: 'kugou',
      headers,
      timeoutMs: 9000,
      signal
    });
    const body = data?.data || data;
    const failure = classifyFailure(body);
    if (failure) throw new MusicError(failure.message, { code: failure.code, pageUrl: payload?.pageUrl || '' });
    const streamUrl = body?.play_url || body?.play_url_https || body?.audio_url || body?.url
      || body?.backup_url?.[0] || body?.backupUrl?.[0];
    if (!streamUrl || !/^https?:\/\//.test(streamUrl)) return null;
    return { url: String(streamUrl).replace(/^http:/, 'https:'), bitrate: Number(body?.bitrate || 0) * 1000 || 0 };
  }

  async function stream(payload, { onStage = () => {}, signal, directOnly = false } = {}) {
    const id = String(payload?.id || '');
    const pageUrl = payload?.pageUrl || `https://www.kugou.com/mixsong/${encodeURIComponent(id)}.html`;
    if (!id) throw new MusicError('缺少歌曲 ID', { code: ERROR_CODES.INVALID_INPUT });
    const chosen = pickHash(payload);
    if (!chosen.hash) throw new MusicError('搜索结果缺少取流 hash，请重新搜索后再播放', { code: ERROR_CODES.INVALID_INPUT, pageUrl });

    onStage('account');
    // 每次取新地址时读取当前会话。
    const account = await readAccount();
    throwIfAborted(signal, '酷狗取流已取消');
    if (!account.logged) {
      // 未登录不伪造请求、不绕过登录：直接返回 LOGIN_REQUIRED
      throw new MusicError('酷狗播放需要登录：请在「我的」页登录酷狗账号后重试', {
        code: ERROR_CODES.LOGIN_REQUIRED, pageUrl, retryable: false
      });
    }

    let lastError = null;
    try {
      const resolved = await accountStream({ ...payload, pageUrl }, account, chosen, signal);
      if (resolved?.url) {
        onStage('verify');
        const probe = await http.probeStream(resolved.url, { headers: { Referer: HOME }, signal });
        if (probe.ok) {
          return {
            url: probe.finalUrl || resolved.url,
            pageUrl,
            quality: chosen.quality,
            qualityLabel: chosen.qualityLabel,
            format: chosen.format,
            bitrate: resolved.bitrate,
            via: 'account',
            expiresAt: 0,
            headers: { Referer: HOME },
            verified: true
          };
        }
      }
    } catch (error) {
      if (isAccessError(error)) throw error;
      lastError = error;
    }
    throwIfAborted(signal, '酷狗取流已取消');

    if (ctx.sniff && !directOnly) {
      onStage('sniff');
      const sniffed = await ctx.sniff('kugou', id, pageUrl, { signal }).catch(() => null);
      throwIfAborted(signal, '酷狗取流已取消');
      if (sniffed?.url) {
        return { url: sniffed.url, pageUrl, quality: 'auto', qualityLabel: '网页自适应', format: '', bitrate: 0, via: 'official-page', expiresAt: 0, headers: { Referer: HOME }, verified: true };
      }
    }
    if (lastError) throw lastError;
    throw new MusicError('酷狗未向当前账号会话放行该音质；请切换到标准音质重试', {
      code: ERROR_CODES.VIP_REQUIRED, pageUrl, retryable: true
    });
  }

  /* ---------- 歌词 ---------- */

  async function lyric(payload, { signal } = {}) {
    const chosen = pickHash(payload);
    if (!chosen.hash) throw new MusicError('缺少歌曲 hash', { code: ERROR_CODES.INVALID_INPUT });
    const mid = crypto.createHash('md5').update(`ripple-lyric-${Date.now()}`).digest('hex');
    const url = `https://wwwapi.kugou.com/yy/index.php?${new URLSearchParams({
      r: 'play/getdata',
      hash: chosen.hash,
      album_id: String(payload?.albumId || payload?.extra?.albumId || ''),
      mid,
      platid: '4'
    })}`;
    const data = await http.fetchJson(url, {
      platform: 'kugou',
      headers: { Referer: payload?.pageUrl || HOME },
      timeoutMs: 9000, signal
    });
    assertPlatformAccess(data, '酷狗', { success: [0, 200], pageUrl: HOME });
    if (data?.status === 0 || data?.status === '0') {
      throw new MusicError('酷狗未返回可确认的歌词数据，请稍后重试', { code: ERROR_CODES.API_CHANGED, retryable: true });
    }
    if (![data, data?.data].some((entry) => entry && (Object.hasOwn(entry, 'lyrics') || Object.hasOwn(entry, 'lyric')))) {
      throw new MusicError('酷狗未返回可确认的歌词数据，请稍后重试', { code: ERROR_CODES.API_CHANGED, retryable: true });
    }
    return { lrc: data?.data?.lyrics || data?.data?.lyric || data?.lyrics || '', tlrc: '' };
  }

  /* ---------- 我的歌单 ---------- */

  async function myPlaylists() {
    const login = await authStatus();
    const result = { ...login, playlists: [], error: '' };
    if (login.credentialPresent) {
      // 酷狗未向第三方桌面应用开放个人歌单接口，不伪造数据
      result.error = '当前未接入可验证的酷狗个人歌单接口，请在官方页面查看歌单';
    }
    return result;
  }

  return { platform: 'kugou', search, stream, lyric, myPlaylists, authStatus };
}

module.exports = { createKugouProvider };
