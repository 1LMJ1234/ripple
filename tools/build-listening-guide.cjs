'use strict';
// node tools/build-listening-guide.cjs <render-sound-comparison output> [destination]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.argv[2]||'artifacts/sound-comparison');
const output=path.resolve(process.argv[3]||path.join(root,'dist/release-8.100.57/Ripple-8.100.57-guide.html'));
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
const input=JSON.parse(fs.readFileSync(path.join(dir,'comparison.json'),'utf8'));
if(input.rate!==48000||input.start!==24||input.seconds!==18)throw Error('Invalid source segment');
for(const [field,file] of [['source','assets/audio/tidal-notes.flac'],['core','sound-lab-core.js'],['limiter','peak-guard.js']]){
  if(input[field]!==hash(fs.readFileSync(path.join(root,'src',file))))throw Error('Re-render after changing '+file);
}
const audio={},metrics={};
for(const key of ['dry','old-headphones','old-speakers','new-headphones','new-speakers']){
  const row=input.stems[key];
  const raw=fs.readFileSync(path.join(dir,key+'.flac'));
  if(hash(raw)!==row.sha||row.peakDb>0||!Number.isFinite(row.rmsDb)||row.envelope.length!==180)throw Error('Invalid stem '+key);
  audio[key]=raw.toString('base64');
  metrics[key]={rmsDb:row.rmsDb,envelope:row.envelope,measurement:row.measurement};
}
const cover=fs.readFileSync(path.join(root,'src/assets/beacon-evening.jpg')).toString('base64');
const template=fs.readFileSync(path.join(__dirname,'listening-guide.html'),'utf8');
const data={cover,metrics:JSON.stringify(metrics).replace(/</g,'\\u003c'),audio:JSON.stringify(audio)};
fs.mkdirSync(path.dirname(output),{recursive:true});
fs.writeFileSync(output,template.replace(/\{\{(cover|metrics|audio)\}\}/g,(_,k)=>data[k]));
console.log(path.basename(output),fs.statSync(output).size);
