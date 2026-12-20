/* Streaming musical contrast. Estimate changes, without assigning verse/chorus
 * labels or seeking the source. The only input is the existing visualizer FFT.
 * All intervals and refractory periods are in seconds of the playback clock. */
(function(root){
  'use strict';
  const edges=[30,85,155,270,460,780,1300,2200,3600,5900,9900,16000];
  const clamp=x=>Number.isFinite(x)?Math.max(0,Math.min(1,x)):0;
  const blend=(dt,seconds)=>1-Math.exp(-dt/seconds);
  function create(){
    const count=edges.length-1;
    const near=new Float32Array(count),far=new Float32Array(count),bins=new Uint32Array(edges.length);
    const collected=new Float64Array(count);
    const value={sequence:0,phase:1,strength:0,lift:0,contrast:0,direction:0};
    let last=NaN,sampled=0,valid=0,silent=0,age=Infinity,change=0,sign=0,mean=0,deviation=0,rate=0,size=0;
    function reset(){
      last=NaN;
      collected.fill(0);
      age=Infinity;
      sampled=valid=silent=change=sign=mean=deviation=0;
      value.phase=1;
      value.sequence=value.strength=value.lift=value.contrast=value.direction=0;
    }
    function update(input){
      const fft=input.spectrum,at=input.timeSeconds;
      if(!input.playing||!fft?.length||!Number.isFinite(at)){
        if(Number.isFinite(last))reset();
        return value;
      }
      const hz=input.sampleRate>0?input.sampleRate:48000;
      if(hz!==rate||size!==fft.length){
        reset();
        rate=hz;size=fft.length;
        for(let i=0;i<=count;i++)bins[i]=Math.min(size,Math.round(edges[i]*2*size/rate));
      }
      if(!Number.isFinite(last)||at<last-.04||at-last>.65) {
        reset();last=at;return value;
      }
      const dt=Math.max(0,at-last);
      if(!dt)return value;
      last=at;age+=dt;
      value.phase=Math.min(1,age/2.65);
      value.lift=value.phase<1?value.strength*Math.sin(Math.PI*value.phase)**2:0;
      // Integrate the whole interval, including the overlap with the next
      // window. A single arbitrary frame every 100 ms aliases the drum beat.
      const span=sampled+dt,steps=Math.floor(span*10+1e-8);
      const elapsed=steps*.1,carry=steps?Math.max(0,span-elapsed):0;
      sampled=steps?carry:span;
      let distance=0,instant=0,brightness=0,energy=0,total=0;
      const a=steps?blend(elapsed,.28):0,b=steps?blend(elapsed,3.1):0;
      for(let band=0;band<count;band++){
        const start=bins[band],end=bins[band+1];
        if(end<=start)continue;
        let sum=0;
        for(let i=start;i<end;i++)sum+=fft[i];
        const current=clamp(sum/((end-start)*255));
        collected[band]+=current*(dt-carry);
        if(!steps)continue;
        const part=collected[band]/elapsed;
        collected[band]=current*carry;
        if(valid===0)near[band]=far[band]=part;
        near[band]+=(part-near[band])*a;
        const delta=near[band]-far[band];
        instant+=(part-far[band])**2;
        distance+=delta*delta;
        brightness+=delta*(.6+band/count);
        far[band]+=(near[band]-far[band])*b;
        energy+=part;total++;
      }
      if(!steps)return value;
      if(!total||energy/total<.018){
        silent+=elapsed;change=sign=0;
        value.contrast*=1-blend(elapsed,.21);
        if(silent>.35){valid=0;value.phase=1;value.strength=value.lift=0;}
        return value;
      }
      silent=0;valid+=elapsed;
      const contrast=Math.sqrt(distance/total);
      const gate=Math.max(.054,mean+.94*deviation+.005);
      value.contrast=clamp(contrast/Math.max(.13,gate*1.6));
      // A transient must outlast the short window and the local variability.
      // On a boundary, start a new reference instead of firing on its decay.
      const threshold=change?.9*gate:gate; // hysteresis during the 300 ms confirmation
      if(valid>3.25&&age>3.8&&contrast>threshold&&instant/total>(.68*gate)**2){
        change+=Math.min(elapsed,.14);
        sign+=brightness*elapsed;
      }else change=sign=0;
      if(change>=.29){
        value.sequence++;
        value.direction=sign>=0?1:-1;
        value.strength=clamp(.59+Math.max(0,contrast-gate)*5);
        value.phase=value.lift=age=valid=change=sign=0;
        far.set(near);
      }
      const k=blend(elapsed,valid<1?.55:4.5);
      deviation+=(Math.abs(contrast-mean)-deviation)*k;
      mean+=(contrast-mean)*k;
      return value;
    }
    return {update,reset,value};
  }
  if(typeof module==='object'&&module.exports)module.exports={create};
  else root.MusicPassages={create};
})(globalThis);
