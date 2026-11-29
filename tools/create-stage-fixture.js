'use strict';
const fs=require('node:fs'),path=require('node:path');
const rate=22050,duration=12,frames=rate*duration,data=Buffer.alloc(44+frames*2);let noise=42;
data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(1,22);data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*2,28);data.writeUInt16LE(2,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(frames*2,40);
for(let i=0;i<frames;i++){
  const t=i/rate,k=t%.5,h=t%.25;noise=(Math.imul(noise,1664525)+1013904223)>>>0;const n=noise/2147483648-1;
  const kick=Math.sin(Math.PI*2*(55*k+1.8*(1-Math.exp(-k/.025))))*Math.exp(-k/.075)*.68;
  const snare=Math.floor(t*2)%2?n*Math.exp(-k/.035)*.38:0,hat=n*Math.exp(-h/.009)*.13;
  const music=(Math.sin(t*Math.PI*440)+Math.sin(t*Math.PI*554.36))*.035;
  data.writeInt16LE(Math.round(Math.max(-.98,Math.min(.98,kick+snare+hat+music))*32767),44+i*2);
}
fs.writeFileSync(path.join(__dirname,'fixtures/audio/stage-beats.wav'),data);console.log('Original percussive QA fixture: '+data.length+' bytes');
