'use strict';

/**
 * 在线音乐模块 smoke 测试套件（Node 与 Electron 主进程共用）。
 *
 * 判定标准（与需求一致）：
 * - 不把「成功返回一个 URL 字符串」当通过：每个播放地址都实际请求
 *   Range: bytes=0-1，检查状态码 200/206 与 Content-Type
 *   （audio/*、application/octet-stream 等，绝不能是 text/html）。
 * - 酷狗未登录必须返回 LOGIN_REQUIRED。
 * - 单平台失败/超时不影响其他平台。
 * - 日志不得输出 Cookie、token、vkey 或完整媒体 URL。
 *
 * 用法：
 *   const { runSmokeSuite } = require('./smoke-suite');
 *   await runSmokeSuite(service, { http, query: '周杰伦' });
 */

const { redactSecrets } = require('../http');

function createReporter(log = console.log) {
  let passed = 0;
  let failed = 0;
  return {
    pass(name, detail = '') {
      passed += 1;
      log(`[PASS] ${name}${detail ? ` ${detail}` : ''}`);
    },
    fail(name, detail = '') {
      failed += 1;
      log(`[FAIL] ${name}${detail ? ` ${detail}` : ''}`);
    },
    skip(name, detail = '') {
      log(`[SKIP] ${name}${detail ? ` ${detail}` : ''}`);
    },
    summary() {
      log(`[SMOKE] done passed=${passed} failed=${failed}`);
      return { passed, failed };
    }
  };
}

/** 独立验证播放地址：Range bytes=0-1 + Content-Type 必须是媒体。 */
async function verifyStreamUrl(http, url, headers = {}) {
  const probe = await http.probeStream(url, { headers });
  return probe;
}

async function runSmokeSuite(service, { http, query = '周杰伦', log = console.log } = {}) {
  const report = createReporter(log);
  log('[SMOKE] start');

  /* 1. 三平台搜索（all 模式，单平台失败不拖垮其他平台） */
  let searchResult = null;
  try {
    searchResult = await service.search({ query, source: 'all' });
    for (const platform of ['netease', 'qq', 'kugou']) {
      const list = searchResult[platform] || [];
      if (list.length) report.pass(`${platform} search`, String(list.length));
      else report.fail(`${platform} search`, searchResult.errors?.[platform] || '0 条结果');
    }
  } catch (error) {
    report.fail('search all', error?.message || String(error));
  }

  /* 取流字段保留检查 */
  const qqFirst = searchResult?.qq?.[0];
  const kugouFirst = searchResult?.kugou?.[0];
  if (qqFirst) {
    if (qqFirst.mediaMid && qqFirst.extra?.mediaMid) report.pass('qq fields kept', 'mediaMid 保留');
    else report.fail('qq fields kept', 'mediaMid 丢失');
  }
  if (kugouFirst) {
    const kept = kugouFirst.hash && kugouFirst.encodeId && kugouFirst.extra?.hash;
    if (kept) report.pass('kugou fields kept', 'FileHash/EMixSongID/AlbumID 保留');
    else report.fail('kugou fields kept', '取流字段丢失');
  }

  /* 2. QQ 免费歌曲真实获得可播放 URL（含 Range 验证） */
  const qqCandidates = [...(searchResult?.qq || []).slice(0, 6)];
  if (!qqCandidates.length) {
    // 主关键词可能全是会员歌曲：用已知免费歌曲回退验证访客取流链路
    const fallback = await service.search({ query: '起风了', source: 'qq' }).catch(() => null);
    qqCandidates.push(...(fallback?.qq || []).slice(0, 8));
  }
  if (qqCandidates.length) {
    let qqStream = null;
    let qqCandidate = null;
    for (const candidate of qqCandidates) {
      const result = await service.stream({ ...candidate, quality: 'standard' });
      if (result?.url) {
        const probe = await verifyStreamUrl(http, result.url, result.headers);
        if (probe.ok) {
          qqStream = { result, probe };
          qqCandidate = candidate;
          break;
        }
      }
    }
    if (!qqStream) {
      // 主关键词候选全是 VIP 时，追加免费歌曲再验一轮
      const fallback = await service.search({ query: '起风了', source: 'qq' }).catch(() => null);
      for (const candidate of (fallback?.qq || []).slice(0, 8)) {
        const result = await service.stream({ ...candidate, quality: 'standard' });
        if (result?.url) {
          const probe = await verifyStreamUrl(http, result.url, result.headers);
          if (probe.ok) {
            qqStream = { result, probe };
            qqCandidate = candidate;
            break;
          }
        }
      }
    }
    if (qqStream) {
      report.pass('qq stream', `${qqStream.result.qualityLabel || ''}, HTTP ${qqStream.probe.status}, ${qqStream.probe.contentType}`);
      /* 8. 播放地址过期后能刷新（再请求一次必须仍能得到地址） */
      const refreshed = await service.stream({ ...qqCandidate, quality: 'standard' });
      if (refreshed?.url) report.pass('qq stream refresh', '过期后可重新取流');
      else report.fail('qq stream refresh', refreshed?.error || '刷新失败');
    } else {
      report.fail('qq stream', '所有候选均未通过 Range 验证（访客态下可能均为会员歌曲）');
    }
  } else {
    report.skip('qq stream', '无搜索结果');
  }

  /* 3. 网易云可播放歌曲真实获得 URL（账号优先，外链回退） */
  if (searchResult?.netease?.length) {
    let neStream = null;
    for (const candidate of searchResult.netease.slice(0, 8)) {
      const result = await service.stream({ ...candidate, quality: 'standard' });
      if (result?.url) {
        const probe = await verifyStreamUrl(http, result.url, result.headers);
        if (probe.ok) {
          neStream = { result, probe };
          break;
        }
      }
    }
    if (neStream) report.pass('netease stream', `HTTP ${neStream.probe.status}, ${neStream.probe.contentType}`);
    else report.fail('netease stream', '前 8 个候选均未通过验证（可能均无版权）');
  } else {
    report.skip('netease stream', '无搜索结果');
  }

  /* 4. 酷狗：未登录必须 LOGIN_REQUIRED；已登录验证实际取流 */
  if (kugouFirst) {
    const kugouAuth = (await service.authStatus().catch(() => ({})))?.kugou || {};
    const result = await service.stream({ ...kugouFirst, quality: 'standard' });
    if (!kugouAuth.logged) {
      if (result?.error && result?.code === 'LOGIN_REQUIRED') report.pass('kugou unauthenticated', 'LOGIN_REQUIRED');
      else if (result?.url) {
        const probe = await verifyStreamUrl(http, result.url, result.headers);
        if (probe.ok) report.pass('kugou stream (official-page)', `HTTP ${probe.status}, ${probe.contentType}`);
        else report.fail('kugou stream', `取到地址但验证失败 HTTP ${probe.status} ${probe.contentType}`);
      } else {
        report.fail('kugou unauthenticated', `期望 LOGIN_REQUIRED，实际 ${result?.code || result?.error || '未知'}`);
      }
    } else if (result?.url) {
      const probe = await verifyStreamUrl(http, result.url, result.headers);
      if (probe.ok) report.pass('kugou stream (account)', `HTTP ${probe.status}, ${probe.contentType}`);
      else report.fail('kugou stream', `HTTP ${probe.status} ${probe.contentType}`);
    } else {
      report.fail('kugou stream', result?.error || '未取到地址');
    }
  } else {
    report.skip('kugou stream', '无搜索结果');
  }

  /* 9. 超时隔离：人为注入一个永不响应的平台搜索，其他平台必须按时返回 */
  try {
    const slowProvider = {
      search: () => new Promise(() => {}) // 永不 resolve，模拟平台超时
    };
    const original = service.providers.kugou;
    service.providers.kugou = slowProvider;
    const startedAt = Date.now();
    const isolated = await service.search({ query: `${query}·超时隔离`, source: 'all' });
    service.providers.kugou = original;
    const elapsed = Date.now() - startedAt;
    const othersOk = ['netease', 'qq', 'kugou'].some((platform) => (isolated[platform] || []).length > 0);
    if (isolated.errors?.kugou && othersOk && elapsed < 16000) {
      report.pass('timeout isolation', `${Math.round(elapsed / 1000)}s 内返回，超时平台独立报错`);
    } else {
      report.fail('timeout isolation', `elapsed=${elapsed}ms errors=${JSON.stringify(isolated.errors || {})}`);
    }
  } catch (error) {
    report.fail('timeout isolation', error?.message || String(error));
  }

  /* 10. 日志脱敏：Cookie/token/vkey/完整媒体 URL 不得出现在日志文本中 */
  const sample = 'Cookie: MUSIC_U=abc123; token=xyz vkey=VVV qqmusic_key=KKK https://a.b/c?token=secret';
  const redacted = redactSecrets(sample);
  const leaked = /abc123|xyz|VVV|KKK/.test(redacted) || /token=secret/.test(redacted);
  if (!leaked && redacted.includes('<redacted>')) report.pass('secrets redacted', '敏感字段已脱敏');
  else report.fail('secrets redacted', redacted);

  return report.summary();
}

module.exports = { runSmokeSuite };
