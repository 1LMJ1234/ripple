'use strict';
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { requestRecommendations, validateEndpoint, publicAddress, normalizeRecommendations, MAX_RESPONSE_BYTES } = require('../../../external-recommendation');
function mockRequest({ status = 200, body, declaredSize, delay = 0, onRequest } = {}) {
  return (url, options, callback) => {
    const pending = new EventEmitter();
    pending.end = (bytes) => {
      onRequest?.(url, options, JSON.parse(bytes));
      let timer = setTimeout(() => {
        const response = new EventEmitter(); response.statusCode = status;
        response.headers = declaredSize ? { 'content-length': String(declaredSize) } : {};
        let destroyed = false; response.destroy = () => { destroyed = true; };
        callback(response);
        if (!destroyed) { response.emit('data', Buffer.from(body ?? JSON.stringify({ recommendations: [{ title: 'Track', artist: 'Artist', reason: 'Local matching' }] }))); if (!destroyed) response.emit('end'); }
      }, delay);
      const abort = () => { clearTimeout(timer); pending.emit('error', new Error('canceled')); };
      options.signal.addEventListener('abort', abort, { once: true });
      if (options.signal.aborted) abort();
    };
    return pending;
  };
}
(async () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '172.31.2.3', '192.168.1.1', '169.254.1.1', '100.64.0.1', '224.1.1.1', '0.0.0.0', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '2001:0000::1', '2001:0db8::1', '2002:7f00:1::']) assert.equal(publicAddress(address), false, address);
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(publicAddress(address), true, address);
  for (const endpoint of ['http://example.com/', 'https://localhost/x', 'https://test.localhost/', 'https://127.0.0.1/', 'https://[::1]/', 'https://user:secret@example.com/', 'https://test.local/']) assert.throws(() => validateEndpoint(endpoint));
  const request = { endpoint: 'https://recommend.example/api', query: 'rainy evening', limit: 50, history: ['private'], cookie: 'secret' };
  let received;
  const result = await requestRecommendations(request, { lookup: async () => [{ address: '1.1.1.1', family: 4 }], request: mockRequest({ onRequest: (_url, options, body) => { received = { options, body }; } }) });
  assert.equal(result.recommendations[0].title, 'Track'); assert.deepEqual(received.body, { query: 'rainy evening', limit: 30 });
  assert.equal(received.options.headers.Cookie, undefined); assert.equal(received.options.headers.Authorization, undefined);
  await new Promise((resolve) => received.options.lookup('recommend.example', { all: true }, (error, addresses) => { assert.equal(error, null); assert.equal(addresses[0].address, '1.1.1.1'); resolve(); }));
  await assert.rejects(requestRecommendations(request, { lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.2', family: 4 }], request: mockRequest() }), /非公网/);
  const goodLookup = async () => [{ address: '1.1.1.1', family: 4 }];
  await assert.rejects(requestRecommendations(request, { lookup: goodLookup, request: mockRequest({ status: 302 }) }), /不跟随/);
  await assert.rejects(requestRecommendations(request, { lookup: goodLookup, request: mockRequest({ declaredSize: MAX_RESPONSE_BYTES + 1 }) }), /256 KiB/);
  await assert.rejects(requestRecommendations(request, { lookup: goodLookup, request: mockRequest({ body: 'x'.repeat(MAX_RESPONSE_BYTES + 1) }) }), /256 KiB/);
  await assert.rejects(requestRecommendations(request, { lookup: goodLookup, request: mockRequest({ body: 'not JSON' }) }), /JSON/);
  const controller = new AbortController();
  const canceled = requestRecommendations(request, { signal: controller.signal, lookup: goodLookup, request: mockRequest({ delay: 100 }) }); setTimeout(() => controller.abort(), 10); await assert.rejects(canceled);
  const preCanceled = new AbortController(); preCanceled.abort(); let resolved = false;
  await assert.rejects(requestRecommendations(request, { signal: preCanceled.signal, lookup: () => { resolved = true; return new Promise(() => {}); } }), /取消/); assert.equal(resolved, false);
  assert.equal(normalizeRecommendations({ recommendations: [{ title: '<song>\u0000', artist: 'Singer', html: 'ignored' }, { title: 'missing artist' }] }).length, 1);
  assert.deepEqual(Object.keys(result.recommendations[0]), ['title', 'artist', 'genre', 'reason']);
  console.log('EXTERNAL_RECOMMENDATION_OK public HTTPS / DNS pin / bounded POST / no credentials or history / cancellation / redirect refusal / schema');
})().catch((error) => { console.error(error); process.exitCode = 1; });
