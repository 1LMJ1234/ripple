'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../../../lyric-library-core');
const parser = require('../../../lyric-editor-core');

const parse = (lrc, ylrc) => core.parse({ lrc, ylrc }, parser);
const local = { id:'qq:42', path:'fixture', title:'折纸机' };
const remote = { id:'qq:42', source:'qq', onlineId:'42', title:'折纸机' };

async function scan(index, tracks, query) {
  const hits = [];
  let done, failed;
  await index.scan(tracks, query, {
    current: () => true,
    pause: () => new Promise(resolve => setImmediate(resolve)),
    publish(batch, count, errors) {
      hits.push(...batch);
      done = count;
      failed = errors;
    }
  });
  return { hits, done, failed };
}

test('mixed script, punctuation and symbols retain line boundaries', async () => {
  const index = new core.Index(() => [{ lrc:'沿～街，Ｃａｆｅ\u0301／１７\n第 2 站→Ｃ＋＋' }], parser);
  const find = async query => (await scan(index, [local], query)).hits.length;
  assert.equal(await find('沿街 café17'), 1);
  assert.equal(await find('～！？'), 0);
  assert.equal(await find('C++'), 1);
  assert.equal(await find('17第'), 0);
});

test('plain repeats keep distinct positions, tag-only lines are never searchable text', () => {
  const lines = parse('[ar:线盒]\r\n[00:02.100]\r整齐地叠好\n整齐地叠好\n[00:03]\n放入抽屉');
  assert.deepEqual(lines.map(({ t, text }) => [t, text]), [[null,'整齐地叠好'],[null,'整齐地叠好'],[null,'放入抽屉']]);
  assert.deepEqual(parse('[00:00][ti:听筒]\n[00:01]青苔').map(row => row.text), ['青苔']);
  assert.deepEqual(parse('[00:00][ti:线团]\n画了三道圈').map(row => row.text), ['画了三道圈']);
  assert.equal(core.start(lines[1], 235), null);
});

test('deduplicate only identical cues at a single time, including interleaved rows', () => {
  const lines = parse('[00:01]汽水\n[00:01]苏打\n[00:01]汽水\n[00:05]汽水');
  assert.deepEqual(lines.map(({ t, text }) => [t, text]), [[1,'汽水'],[1,'苏打'],[5,'汽水']]);
});

test('spaced timestamps, inline words and the file offset keep millisecond precision', () => {
  const lines = parse('[00:01.222] \t[00:04.210]　[00:11:234]手 <00:01.522>电筒\n[offset:+211]');
  assert.deepEqual(lines.map(({ t, text }) => [t, text]), [[1.011,'手 电筒'],[3.999,'手 电筒'],[11.023,'手 电筒']]);
  assert.equal(Math.round(core.start(lines[2], 120) * 1000), 11143);
  assert.deepEqual(parse('\uFEFF[00:01]\u00a0[00:02]响片').map(row => row.t), [1,2]);
  assert.equal(parse('[00:12]备注 [00:20] [00:22]')[0].text, '备注 [00:20] [00:22]');
  assert.equal(parse('[00:01]\n[00:04]单行').length, 1);
  assert.equal(parse('[00:01]备选', '[4351,530](4351,530,0)优先')[0].t, 4.351);
});

test('cache identity includes source even within a batch of identical IDs', async () => {
  const index = new core.Index(keys => keys.map(key => ({ lrc:key.local ? '[00:12]线轴' : '[00:26]开关' })), parser);
  for (const tracks of [[local, remote], [local, remote], [remote, local]]) {
    const { hits } = await scan(index, tracks, '开关');
    assert.equal(hits.length, 1);
    assert.equal(hits[0].track, remote);
    assert.equal(hits[0].doc.lines[hits[0].index].t, 26);
  }
});

test('an expired cache entry cannot survive in the window index', async () => {
  const realNow = Date.now;
  let clock = realNow(), reads = 0;
  const entry = { lrc:'[00:31]线轴', expiresAt:clock + 200 };
  const index = new core.Index(keys => core.readBatch(keys, { cached() { reads++; return entry; } }), parser);
  try {
    Date.now = () => clock;
    assert.equal((await scan(index, [remote], '线轴')).hits.length, 1);
    clock += 200;
    assert.equal((await scan(index, [remote], '线轴')).hits.length, 0);
    assert.equal(reads, 2);
  } finally {
    Date.now = realNow;
  }
});

test('one unreadable file preserves other results, failed entries alone retry', async () => {
  const tracks = [local, ...Array.from({ length:core.BATCH + 1 }, (_, i) => ({ id:'fixture-' + i, path:'fixture' }))];
  const batches = [];
  const index = new core.Index(keys => {
    batches.push(keys.length);
    return core.readBatch(keys, {
      offline(id) {
        if (id.endsWith(local.id) && batches.length === 1) throw new Error('fixture error');
        return { lrc:'[00:03.050]藻井' };
      }
    });
  }, parser);
  const first = await scan(index, tracks, '藻井');
  assert.equal(first.done, tracks.length);
  assert.equal(first.failed, 1);
  assert.equal(first.hits.length, tracks.length - 1);
  assert.ok(!index.records.has(local.id));
  const second = await scan(index, tracks, '藻井');
  assert.equal(second.failed, 0);
  assert.equal(second.hits.length, tracks.length);
  assert.deepEqual(batches, [core.BATCH, 2, 1]);
});

test('reader failures are redacted and stale asynchronous batches publish nothing', async () => {
  const records = await core.readBatch([core.source(local), core.source(remote)], {
    offline:() => { throw new Error('temporary local read failure'); },
    cached:() => ({ allowIndex:false, lrc:'[00:02]磨砂' })
  });
  assert.deepEqual(records, [{ error:true }, null]);
  let resume;
  const index = new core.Index(() => new Promise(resolve => { resume = resolve; }), parser);
  const old = scan(index, [local, remote], '磨砂');
  index.invalidate(local.id);
  resume([{ error:true }, { lrc:'[00:02]磨砂' }]);
  const result = await old;
  assert.equal(result.done, undefined);
  assert.deepEqual(result.hits, []);
  assert.equal(index.records.size, 0);
});

test('5000 recordings, 205000 cues, incremental reads and no query or path in requests', async t => {
  const tracks = Array.from({length:5000}, (_, i) => ({ id:'a' + i, path:'fixture', title:'折纸机' }));
  const lrc = Array.from({length:40}, (_, i) => '[00:' + (i+1) + '.222]纸轮二号转过' + i + '圈，折成ＡＢＣ').join('\n');
  let reads = 0;
  const index = new core.Index(keys => {
    reads += keys.length;
    assert.ok(keys.length <= core.BATCH);
    assert.ok(!/fixture|抽屉|折纸机/.test(JSON.stringify(keys)));
    return keys.map(key => ({ lrc:lrc + '\n[00:56.310]落进抽屉' + key.id }));
  }, parser);
  const elapsed = [];
  for (let i = 0; i < 11; i++) {
    const before = performance.now();
    const { hits } = await scan(index, tracks, '抽屉a4216');
    elapsed.push(performance.now() - before);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].track, tracks[4216]);
    assert.equal(hits[0].index, 40);
  }
  assert.equal(reads, 5000);
  index.invalidate('a4216');
  await scan(index, tracks, '抽屉');
  assert.equal(reads, 5001);
  const cold = elapsed.shift();
  elapsed.sort((a,b) => a-b);
  t.diagnostic('cold ' + cold.toFixed(1) + ' ms, warm median ' + ((elapsed[4] + elapsed[5])/2).toFixed(1) + ' ms');
});
