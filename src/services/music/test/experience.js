'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../../../experience-tools');
const rows = Array.from({length: 70}, (_,i) => ({score:100-i*.1,track:{id:`s${i}`,artist:i<50?'one':`different${i}`,genre:i<50?'folk':'jazz'}}));
assert.equal(core.diversify(rows,0,5).map(row=>row.track.id).join(','),'s0,s1,s2,s3,s4');
const diverse = core.diversify(rows,1,12);
assert(new Set(diverse.map(row=>row.track.artist)).size > 8);
assert.equal(rows.length,70);
assert.equal(new Set(diverse.map(row=>row.track.id)).size,12);
assert.equal(core.percentile([], .95),0);
assert.equal(core.percentile([40,10,30,20], .5),20);
assert.equal(core.percentile([40,10,30,20], 1),40);
const invalid = core.normalizeHabits({ song: {heard:-1,completed:'bad',skipped:Infinity,updatedAt:NaN}, good:{heard:10,completed:2,skipped:3,updatedAt:5} });
assert.deepEqual(invalid.song,{heard:0,completed:0,skipped:1e6,updatedAt:0});
assert.deepEqual(invalid.good,{heard:10,completed:2,skipped:3,updatedAt:5});
assert.deepEqual(core.normalizeHabits([]),{});
assert.equal(Object.keys(core.boundedRecords(Object.fromEntries(Array.from({length:6000},(_,i)=>[`id${i}`,i])))).length,5000);
assert(!Object.hasOwn(core.boundedRecords({['x'.repeat(2100)]:1}), 'x'.repeat(2100)));
function fnBody(source, name, until) {
  const start = source.indexOf(`function ${name}`);
  const end = source.indexOf(`function ${until}`, start + 1);
  assert.ok(start >= 0 && end > start, `${name} body`);
  return source.slice(start, end);
}
const tools = fs.readFileSync(path.join(__dirname, '../../../experience-tools.js'), 'utf8');
const helper = fnBody(tools, 'publishedNow', 'selected');
assert.match(helper, /MusicSpace\.sampleMediaClock\(\)/);
assert.match(helper, /return MusicSpace\.clock\(\)/);
assert.equal(helper.includes('audio.currentTime'), false);
for (const [name, until] of [['selected', 'sampledPosition'], ['sampledPosition', 'ended'], ['setPrivate', 'bindCurrent']]) {
  const body = fnBody(tools, name, until);
  assert.equal(body.includes('audio.currentTime'), false, `${name} reads the published clock`);
  assert.match(body, /publishedNow\(\)/);
}
assert.match(fnBody(tools, 'sampledPosition', 'ended'), /!audio\.paused && !audio\.seeking && delta > 0 && delta < 2\.5/);
console.log('[PASS] recommendation diversity changes ordering without repeats, statistics remain bounded and malformed preference records recover; habit position reads the published clock');
