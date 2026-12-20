'use strict';
// node tools/build-spaces.cjs <render-spaces directory> <destination.html>
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
const source=path.resolve(process.argv[2]||'artifacts/spaces');
const target=path.resolve(process.argv[3]||path.join(root,'dist/release-'+version,'Ripple-'+version+'-listen.html'));
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const report=JSON.parse(fs.readFileSync(path.join(source,'rooms.json'),'utf8'));
if(report.rate!==48000||report.start!==24||report.seconds!==18)throw Error('Unexpected source segment');
for(const [key,file] of [['source','assets/audio/tidal-notes.flac'],['core','sound-lab-core.js'],['guard','peak-guard.js']]){
  if(report[key]!==hash(fs.readFileSync(path.join(root,'src',file))))throw Error('Re-render after changing '+file);
}
const sound={},meta={};
for(const name of ['dry',...['headphones','speakers'].flatMap(device=>['natural','stage','cinema'].map(key=>device+'-'+key))]){
  const record=report.stems[name],bytes=fs.readFileSync(path.join(source,name+'.flac'));
  if(bytes.slice(0,4).toString()!=='fLaC'||hash(bytes)!==record.flac||!(record.peakDb<0)||!Number.isFinite(record.rmsDb)||record.envelope.length!==200)throw Error('Invalid stem '+name);
  sound[name]=bytes.toString('base64');
  meta[name]={level:record.rmsDb,peak:record.peakDb,wave:record.envelope};
}
const cover=fs.readFileSync(path.join(root,'src/assets/beacon-evening.jpg')).toString('base64');
const page=fs.readFileSync(path.join(__dirname,'spaces.html'),'utf8');
const replacements={cover,version,sound:JSON.stringify(sound),meta:JSON.stringify(meta).replace(/</g,'\\u003c')};
fs.mkdirSync(path.dirname(target),{recursive:true});
fs.writeFileSync(target,page.replace(/\{\{(cover|version|sound|meta)\}\}/g,(_,k)=>replacements[k]));
console.log(path.basename(target),fs.statSync(target).size,hash(fs.readFileSync(target)));
