'use strict';
const https = require('node:https');
const dns = require('node:dns').promises;
const net = require('node:net');

const MAX_RESPONSE_BYTES = 256 * 1024;
function publicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number);
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127)
      || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99)))
      || (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113));
  }
  if (family === 6) {
    // Only ordinary global-unicast addresses are accepted. Mapped IPv4,
    // link-local, unique-local, multicast, Teredo and 6to4 are excluded.
    let normalized; try { normalized = new URL(`https://[${address}]/`).hostname.slice(1, -1).toLowerCase(); } catch { return false; }
    return /^[23][0-9a-f]{3}:/.test(normalized) && !/^2001:(?::|0:|db8:|10:|20:)/.test(normalized) && !/^2002:/.test(normalized);
  }
  return false;
}
function validateEndpoint(endpoint) {
  if (typeof endpoint !== 'string' || endpoint.length > 2048) throw new Error('请输入有效的 HTTPS 推荐服务地址');
  const url = new URL(endpoint);
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (url.protocol !== 'https:' || url.username || url.password || url.hash
    || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')
    || (net.isIP(hostname) && !publicAddress(hostname))) throw new Error('推荐服务只接受公网 HTTPS 地址，不能包含账号密码');
  return url;
}
function normalizeRecommendations(payload, limit = 30) {
  if (!payload || !Array.isArray(payload.recommendations)) throw new Error('服务应返回 recommendations 数组');
  const clean = (value, maximum) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maximum) : '';
  return payload.recommendations.slice(0, Math.max(1, Math.min(30, Number(limit) || 30)))
    .map((item) => ({ title: clean(item?.title, 160), artist: clean(item?.artist, 160), genre: clean(item?.genre, 80), reason: clean(item?.reason, 240) }))
    .filter((item) => item.title && item.artist);
}
async function requestRecommendations(input, { signal, lookup = (hostname) => dns.lookup(hostname, { all: true, verbatim: true }), request = https.request } = {}) {
  const endpoint = validateEndpoint(input?.endpoint);
  const query = typeof input?.query === 'string' ? input.query.trim().slice(0, 240) : '';
  if (!query) throw new Error('请输入本次推荐需求');
  const limit = Math.max(1, Math.min(30, Math.floor(Number(input?.limit) || 15)));
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timeout = setTimeout(() => controller.abort(new Error('推荐服务请求超时')), 10000);
  try {
    if (controller.signal.aborted) throw new Error('请求已取消或超时');
    const hostname = endpoint.hostname.replace(/^\[|\]$/g, '');
    const addresses = net.isIP(hostname) ? [{ address: hostname, family: net.isIP(hostname) }] : await Promise.race([
      lookup(hostname), new Promise((_, reject) => controller.signal.addEventListener('abort', () => reject(new Error('请求已取消或超时')), { once: true }))
    ]);
    if (!addresses?.length || addresses.some((entry) => !publicAddress(entry.address))) throw new Error('推荐服务解析到了非公网地址');
    if (controller.signal.aborted) throw new Error('请求已取消或超时');
    const body = Buffer.from(JSON.stringify({ query, limit }));
    const raw = await new Promise((resolve, reject) => {
      const pending = request(endpoint, { method: 'POST', signal: controller.signal, maxHeaderSize: 16384,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': body.length },
        // Pin the already validated result for this request; the connection
        // cannot perform a second DNS resolution to a private destination.
        lookup: (_host, options, callback) => options.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family)
      }, (response) => {
        if (response.statusCode < 200 || response.statusCode >= 300) { response.destroy(); reject(new Error(`推荐服务返回 HTTP ${response.statusCode}；不跟随重定向`)); return; }
        if (Number(response.headers['content-length']) > MAX_RESPONSE_BYTES) { response.destroy(); reject(new Error('推荐服务响应超过 256 KiB')); return; }
        const chunks = []; let bytes = 0;
        response.on('data', (chunk) => { bytes += chunk.length; if (bytes > MAX_RESPONSE_BYTES) { response.destroy(); reject(new Error('推荐服务响应超过 256 KiB')); } else chunks.push(chunk); });
        response.on('error', reject); response.on('aborted', () => reject(new Error('推荐服务连接中断')));
        response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      });
      pending.on('error', reject); pending.end(body);
    });
    if (controller.signal.aborted) throw new Error('请求已取消或超时');
    let parsed; try { parsed = JSON.parse(raw); } catch { throw new Error('推荐服务返回了无效 JSON'); }
    return { recommendations: normalizeRecommendations(parsed, limit), checkedAt: Date.now() };
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}
module.exports = { requestRecommendations, validateEndpoint, publicAddress, normalizeRecommendations, MAX_RESPONSE_BYTES };
