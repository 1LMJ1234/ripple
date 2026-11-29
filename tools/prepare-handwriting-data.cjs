'use strict';
// Build a local-only stroke asset directly from AnimCJK, not Folia's application code.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),cache=path.join(root,'artifacts/reference');
const source=path.join(cache,'animcjk-graphics-source'),out=path.join(root,'src/assets/narrative/handwriting');
const commit='99dba566b92daf45ae20d05e6c91d3f68d8619f2';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const expected='3bb2150fe12edc7d82e18df0044c3e942aca6b8f399f8fd17aa0eee5197cbd62';
const input=fs.readFileSync(source);if(hash(input)!==expected)throw Error('AnimCJK source digest mismatch');
const characters={};
for(const line of input.toString('utf8').split(/\r?\n/)){if(!line.trim())continue;const value=JSON.parse(line);if(!value.character||!Array.isArray(value.medians))continue;characters[value.character]=value.medians;}
fs.mkdirSync(out,{recursive:true});
const notice='Ripple ordered handwriting medians. Modified 2026-11-02 by Ripple: extracted only character and medians from AnimCJK graphicsZhHans.txt at commit '+commit+'. Original coordinates and stroke order retained. No outlines included. Dataset remains under the Arphic Public License. Copyright 2016-2026 FM&SH; derived from Arphic PL KaitiM GB/Big5 and Make Me a Hanzi. See COPYING.txt and ARPHICPL.TXT. Upstream: https://github.com/parsimonhi/animCJK';
const asset=JSON.stringify({notice,source:{commit,sha256:expected},characters});
for(const [file,digest]of [['COPYING.txt','19baa5148c9709776a95d78bf451a909086d7eb424b548c044c70fc1bf8330f2'],['ARPHICPL.TXT','3a5e90c0957524a89e48203febcd4492ca4393678abaa7e5b4d70f3ff32b386d']]){
  const meta=JSON.parse(fs.readFileSync(path.join(cache,'animcjk-'+file+'.json'),'utf8')),bytes=Buffer.from(meta.content,'base64');
  if(hash(bytes)!==digest)throw Error('License digest mismatch: '+file);fs.writeFileSync(path.join(out,file),bytes);
}
fs.writeFileSync(path.join(out,'NOTICE.txt'),notice+'\n');fs.writeFileSync(path.join(out,'medians.json'),asset);
console.log(JSON.stringify({characters:Object.keys(characters).length,bytes:Buffer.byteLength(asset),sourceSha256:expected}));
