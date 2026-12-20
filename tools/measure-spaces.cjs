'use strict';
// node tools/measure-spaces.cjs <render-spaces folder> [ffmpeg executable]
// Compare the actual FLAC exports independently of the Web Audio graph.
// Never set a broadcast target or normalize the mix during measurement.
const assert=require('node:assert/strict'),path=require('node:path');
const fs=require('node:fs'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const root=path.resolve(process.argv[2]||'artifacts/spaces');
const ffmpeg=process.argv[3]||process.env.RIPPLE_FFMPEG||'ffmpeg';
const meta=JSON.parse(fs.readFileSync(path.join(root,'rooms.json'),'utf8'));
const keys=['dry',...['headphones','speakers'].flatMap(d=>['natural','stage','cinema'].map(k=>d+'-'+k))];
const min=Math.min(...keys.map(id=>meta.stems[id].rmsDb));
const data={source:meta.source,seconds:meta.seconds,rate:meta.rate,stems:{}};
function measure(input,filters=[]){
  const run=spawnSync(ffmpeg,['-nostdin','-nostats','-hide_banner','-i',input,'-map','0:a:0','-af',
    [...filters,'ebur128=peak=true:framelog=verbose'].join(','),'-f','null','-'],{encoding:'utf8',windowsHide:true,timeout:40000});
  if(run.error)throw run.error;
  assert.equal(run.status,0,run.stderr.slice(-600));
  const summary=run.stderr.split('Summary:').at(-1);
  function value(re){
    const v=Number(summary.match(re)?.[1]);
    assert(Number.isFinite(v),'Expected finite ebur128 summary values for '+path.basename(input));
    return v;
  }
  return {integratedLUFS:value(/\bI:\s*([-\d.]+)\s+LUFS/),rangeLU:value(/\bLRA:\s*([-\d.]+)\s+LU\b/),
    peakDbTP:value(/True peak:\s*Peak:\s*([-\d.]+)\s+dB/)};
}
for(const key of keys){
  const record=meta.stems[key],file=path.join(root,key+'.flac');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),record.flac);
  const trimDb=+(min-record.rmsDb).toFixed(5);
  const raw=measure(file);
  const matched=measure(file,['volume='+String(10**(trimDb/20))]);
  const mono=measure(file,['pan=mono|c0=0.5*c0+0.5*c1']);
  data.stems[key]={sha256:record.flac,trimDb,raw,matched,mono};
}
const results=Object.values(data.stems);
function spread(signal){
  const levels=results.map(s=>s[signal].integratedLUFS);
  return +(Math.max(...levels)-Math.min(...levels)).toFixed(1);
}
data.spreadLU={raw:spread('raw'),matched:spread('matched'),mono:spread('mono')};
data.highestTruePeakDbTP=Math.max(...results.flatMap(s=>[s.raw,s.matched,s.mono].map(v=>v.peakDbTP)));
fs.writeFileSync(path.join(root,'loudness.json'),JSON.stringify(data,null,2)+'\n');
console.log(data.spreadLU,data.highestTruePeakDbTP);
console.table(Object.entries(data.stems).map(([name,s])=>({name,raw:s.raw.integratedLUFS,matched:s.matched.integratedLUFS,
  mono:s.mono.integratedLUFS,peak:s.raw.peakDbTP,range:s.raw.rangeLU})));
assert(data.highestTruePeakDbTP<0,'A blind-listening sample reached digital full scale');
