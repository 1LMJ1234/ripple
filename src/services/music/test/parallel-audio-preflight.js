'use strict';
// No chirp should be emitted when only unrelated sounds arrive during the
// preflight. Use independent noise realizations instead of tuning to a seed.
const assert=require('node:assert/strict');
const {A,preflight}=require('./parallel-audio-room-signal');
function trial(rate,seed,type,options){
  const {frame:f,pilot}=options;
  let s=seed, phase=seed, drift=0, prior=0;
  const random=()=> (s=Math.imul(s,1664525)+1013904223|0)/2147483648;
  const mic=new Float32Array(f.main+128);
  const w=2*Math.PI/rate;
  const hz=220+Math.abs(random())*2150;
  const pole=Math.exp(-w*(30+seed*4));
  for(let i=0;i<mic.length;i++){
    const x=random(), time=i/rate;
    prior=pole*prior+(1-pole)*x;
    drift+=w*(hz+16*Math.sin(19*time));
    phase+=w*(2800-1900*time/1.7);
    switch(type){
      case 'fan': mic[i]=prior*.0008;break;
      case 'line': mic[i]=.00015*Math.sin(hz*w*i)+x*.00001;break;
      case 'variable': mic[i]=.00015*Math.sin(drift)+.00002*x;break;
      case 'hum': mic[i]=.0003*(Math.sin(50*w*i)+.34*Math.sin(150*w*i))+prior*.0001;break;
      case 'reverse': mic[i]=.00025*Math.sin(phase);break;
      case 'impulses': mic[i]=Math.abs(x)>.9998 ? .12*x : .000015*x;break;
      case 'speechGate': mic[i]=Math.sin(time*24+seed)>.45 ? .002*prior : 0;break;
      case 'veryQuiet': mic[i]=.000011*x;break;
      default: mic[i]=.00003*x;
    }
  }
  if(type==='veryQuiet'){
    const offset=f.head+Math.round(rate*(.005+(seed%39)*.01));
    // Independent 6 dB half-send. Simulates one dominant speaker.
    for(let j=0;j<pilot.length;j++)mic[offset+j]+=pilot[j]*.0033;
  }
  return !preflight({options,rate,mic});
}
const repeats=Number(process.argv[2] || 8);
const rates=[22050,44100,48000,96000];
let total=0,good=0;
const errors=[],misses=[];
for(const rate of rates){
  const options=A.signal(rate,.4*10**(-36/20));
  for(const type of ['white','fan','line','variable','hum','reverse','impulses','speechGate','veryQuiet']){
    for(let i=0;i<repeats;i++){
      const seed=i*19+37;
      const accepted=trial(rate,seed,type,options);
      if(type==='veryQuiet'){
        good++;
        if(!accepted)misses.push({rate,type,seed});
      }else{
        total++;
        if(accepted)errors.push({rate,type,seed});
      }
    }
  }
}
console.log(JSON.stringify({noProbe:total,valid:good,errors,misses},null,2));
assert.deepEqual(errors,[]);
assert.deepEqual(misses,[]);
