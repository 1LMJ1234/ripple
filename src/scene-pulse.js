// A single media clock drives material parameters. This module does not draw
// on a scene or launch events. Only the settings panel has a small meter.
(function(root){
  'use strict';
  const clamp=x=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0;
  const edges=[30,75,128,210,350,580,950,1540,2500,4000,6400,10000,16000];
  const keys=['bass','voice','air','energy','phrase','swell'];
  const voices=['low','mid','high'];
  const storyKeys=['lead','travel','encore','wake'];
  const freshStory=()=>({lead:0,travel:0,encore:0,wake:0});
  const smooth=x=>{const u=clamp(x);return u*u*(3-2*u);};

  // A return needs a sustained opening, a distinct intervening passage and
  // evidence from the arrangement. A target change (.84 -> 1) is still one event.
  function choreography(story){
    const markers=new Map(),signature=new Float32Array(12);
    let opening,episode,first,arrival,release,kind,imprint,colour,lastSlot,lastTime;
    function reset(clear=true){
      Object.assign(story,freshStory());
      opening=first=arrival=release=-Infinity;episode=0;kind=false;imprint=null;
      colour=0;lastSlot=-1;lastTime=-1;
      if(clear)markers.clear();
    }
    reset();
    function restore(t){
      reset(false);
      const prior=t>.5&&markers.get(Math.floor(4*t));
      if(!prior)return;
      ({opening,episode,first,arrival,release,kind,imprint,colour}=prior);
      Object.assign(story,prior.story);
    }
    function advance(t,dt,sec,levels,ref,refrain,forecast){
      if(lastTime===t)return;
      lastTime=t;
      const active=sec.target>0;
      if(active!==kind){
        kind=active;
        if(active)opening=t;
        else release=t;
      }
      // Quantise only the stored history. Paths themselves use media seconds.
      const slot=Math.floor(t*4);
      if(active&&slot!==lastSlot){
        let distance=0;
        for(let i=0;i<12;i++){
          signature[i]=clamp((levels[i]-ref+48)/48);
          if(imprint)distance+=Math.abs(signature[i]-imprint[i]);
        }
        colour=imprint?clamp(1-distance/4):0;
        if(t-opening>=.4&&episode===0){
          episode=1;first=opening;imprint=signature.slice();
        }else if(episode===1&&opening-first>=5&&opening-release>1.25&&t-opening>=.45){
          // A different instrumental climax takes the longer route. It can
          // still carry the subject forward without claiming a lyric repeat.
          if(refrain||colour>.62||t-opening>=1.55){episode=2;arrival=opening+(colour>.62||refrain?0:.95);}
        }
      }
      const prep=active?1:Math.max(forecast||0,sec.rising?.38:0);
      story.lead+=(prep-story.lead)*(1-Math.exp(-dt/(prep>story.lead?.44:1.1)));
      story.wake+=(sec.output-story.wake)*(1-Math.exp(-dt/(sec.output>story.wake?2.25:4.4)));
      if(episode)story.travel=smooth((t-first)/5.8);
      if(episode>1)story.encore=smooth((t-arrival)/6.6);
      if(slot!==lastSlot){
        lastSlot=slot;
        markers.set(slot,{opening,episode,first,arrival,release,kind,imprint,colour,story:{...story},section:sec});
        if(markers.size>7200)markers.delete(markers.keys().next().value);
      }
    }
    return {advance,reset,restore,sectionAt:t=>t>.5&&markers.get(Math.floor(t*4))?.section,
      inspect:()=>({episode,colour,first,arrival})};
  }
  // Reuse PCM already decoded for gapless playback / loudness. Never fetch a
  // stream, duplicate the whole buffer or delay the audio thread to predict a cue.
  const scores=new WeakMap();
  function preview(buffer,t){
    if(!buffer?.length||!buffer.sampleRate||buffer.duration>900)return 0;
    let levels=scores.get(buffer);
    if(!levels){
      const step=Math.floor(buffer.sampleRate/4);
      levels=new Float32Array(Math.floor(buffer.length/step));scores.set(buffer,levels);
      const samples=new Float32Array(step);
      let q=0;
      function chunk(){
        for(let end=Math.min(levels.length,q+40);q<end;q++){
          buffer.copyFromChannel(samples,0,q*step);
          let sum=0;
          for(let i=0;i<step;i+=8)sum+=samples[i]*samples[i];
          levels[q]=Math.sqrt(sum*8/step);
        }
        if(q<levels.length)setTimeout(chunk,12);
      }
      setTimeout(chunk,0);
    }
    const i=Math.floor(t*4);
    if(i<10||i+6>=levels.length||levels[i+6]===0)return 0;
    const old=levels.slice(i-10,i).sort()[5],next=levels.slice(i+1,i+7).sort()[1];
    return .72*smooth((next-old*1.14)/Math.max(.012,old*.64));
  }
  const empty=()=>({gravity:new Float32Array(4),well:new Float32Array(2),relief:new Float32Array(12),groove:{low:0,mid:0,high:0},story:freshStory(),crest:0,bass:0,voice:0,air:0,energy:0,phrase:0,swell:0,bands:new Float32Array(12)});
  // Look for a return of at least two full lyric lines. An isolated repeated
  // word, an adjacent stutter, or a gap in subtitles cannot create a refrain.
  function refrains(lines){
    const found=[],pairs=new Map();
    let previous='';
    for(let i=0;i<(lines?.length||0);i++){
      const line=lines[i],text=String(line?.text||'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
      if(previous.length>=3&&text.length>=3&&previous!==text&&line.t-lines[i-1].t>0&&line.t-lines[i-1].t<10){
        const key=previous+'|'+text,prior=pairs.get(key);
        if(prior===undefined)pairs.set(key,i);
        else if(line.t-lines[prior].t>=13&&i-prior>=3){
          for(const j of [prior,i]){
            const from=lines[j-1].t,to=Math.min(lines[j].t+7,lines[j+1]?.t??(lines[j].t+4));
            if(to-from>=3)found.push([from,to]);
          }
        }
      }
      previous=text;
    }
    found.sort((a,b)=>a[0]-b[0]);
    const result=[];
    for(const section of found){
      const last=result.at(-1);
      if(last&&section[0]<=last[1]+1.7)last[1]=Math.max(last[1],section[1]);
      else result.push(section);
    }
    return result;
  }
  // A visual cue is continuous on both sides of a returning verse. It never
  // changes lyric timing or the audio detector's own decision.
  function refrainEnvelope(sections,t){
    let arc=0;
    for(const [a,b] of sections){
      if(t<a-1.15)break;
      if(t<b+1.75)arc=Math.max(arc,smooth((t-a+1.15)/1.82)*smooth((b+1.75-t)/1.94));
    }
    return arc;
  }
  // Integrate in quarter-second media windows, then compare a robust recent
  // level with the preceding arrangement. Only a held transition can change
  // the destination. Once open it stays open, even after novelty wears off.
  function sectionState(){
    let sum,elapsed,hist,age,hold,up,down,target,base,peak,index,range,from,progress,output,quiet;
    function reset(){
      hist=[];sum=elapsed=age=hold=up=down=target=base=peak=index=range=from=output=quiet=0;progress=1;
    }
    reset();
    function aim(next){
      from=output;target=next;progress=up=down=hold=0;
    }
    function observe(x,refrain){
      hist.push(x);if(hist.length>84)hist.shift();
      if(hist.length<4)return;
      const recent=hist.slice(-4).sort((a,b)=>a-b);
      index=(recent[1]+recent[2])*.5;
      const past=hist.slice(0,-4).sort((a,b)=>a-b);
      if(!target){
        if(past.length>=10){
          base=past[Math.floor(past.length*.39)];
          range=past[Math.floor(past.length*.76)]-past[Math.floor(past.length*.24)];
        }
        const threshold=.015+Math.min(.046,range*.38);
        const building=past.length>=10&&index-base>threshold&&recent[0]>base+threshold*.25;
        up=building||refrain&&age>1&&index>.09&&index>base-.035?up+1:0;
        if(up>=2){
          // A seek into a refrain has no earlier verse to compare against.
          // Anchor it to the audible mix so the end of the lines can release it.
          if(past.length<10)base=index;
          peak=Math.max(index,base+.04);
          aim(index-base>.091?1:.84);
        }
      }else{
        hold+=.25;
        peak=Math.max(peak,index);
        const returning=index<base+.34*Math.min(.24,peak-base);
        down=returning&&!refrain?down+1:0;
        if(hold>=4&&down>=4){
          aim(0);hist=hist.slice(-5);
        }else if(hold>=2&&target<1&&index-base>.10)aim(1);
      }
    }
    function advance(dt,level,audible,refrain){
      if(audible){quiet=0;age+=dt;}else quiet+=dt;
      if(quiet>1.1){
        if(target)aim(0);
        age=elapsed=sum=up=down=base=range=peak=index=0;hist.length=0;
      }else if(audible){
        const portion=Math.min(.25-elapsed,dt);
        sum+=level*portion;elapsed+=portion;
        if(elapsed>=.25-1e-7){
          observe(sum*4,refrain);
          elapsed=Math.max(0,dt-portion);sum=level*elapsed;
        }
      }
      progress=Math.min(1,progress+dt/(target>from?1.64:2.48));
      const u=progress*progress*(3-2*progress);
      output=from+(target-from)*u;
      return output;
    }
    function restore(s){
      if(!s)return;
      ({index,base,range,target,hold,output,peak,from,progress}=s);
      hist=Array(12).fill(base).concat([index,index,index,index]);age=4;
    }
    return {reset,advance,restore,inspect:()=>({index,base,range,target,hold,output,peak,from,progress,rising:up>0})};
  }
  function create(){
    const section=sectionState();
    const value=empty(),band=value.bands,body=new Float32Array(12),base=new Float32Array(12);
    const indexes=new Uint32Array(edges.length),levels=new Float32Array(12);

    // Track changes of orchestration within a phrase. Work on relative
    // log spectra so a master gain step cannot kick all three layers.
    const quick=new Float64Array(3),resting=new Float64Array(3),motion=new Float64Array(3);
    const spans=[0,3,8,12],lag=[.098,.11,.068],inertia=[.152,.115,.095];
    // A voice can move from one end of its register to the other without
    // changing the sum or the peak. Follow the centre of its spectral mass.
    const average=new Float64Array(12),detail=new Float64Array(12);
    const tilt=new Float64Array(3),neutral=new Float64Array(3);
    // Keep two travelling disturbances on the source clock. Use the rise in
    // the bottom octave relative to the rest of the mix. Broad gain changes,
    // held notes and a seek into a loud section must not launch a wave.
    // Short magnetic flares still use the onset pair. The optical lens gets
    // one uninterrupted crossing and a quiet interval before a new downbeat.
    const gravity=value.gravity,well=value.well;
    let lastWell=-Infinity;
    let foundation=0,backing=0,lastImpact=-Infinity,armed=true;
    function detectImpact(t,dt,audible,first,response){
      for(let i=0;i<4;i+=2)if(gravity[i+1]>0){
        gravity[i]+=dt;
        if(gravity[i]>1.53){gravity[i]=0;gravity[i+1]=0;}
      }
      if(well[1]>0){
        well[0]=t-lastWell;
        if(well[0]>=1.8)well.fill(0);
      }
      const low=Math.max(levels[0],levels[1]-.9,.70*levels[2]+.30*levels[1]-3);
      const bed=(levels[3]+levels[4]+levels[5]+levels[6]+levels[7]+levels[8])/6;
      if(first){foundation=low;backing=bed;return;}
      const rise=low-foundation;
      const contrast=rise-Math.max(0,bed-backing);
      if(rise<1.05||!audible)armed=true;
      const threshold=4.8-2.15*clamp(response);
      if(audible&&armed&&low>-68&&low>=bed-5&&rise>threshold&&
          (contrast>threshold*.77||foundation<-85&&low>bed+6)&&t-lastImpact>.245){
        lastImpact=t;armed=false;
        gravity[2]=gravity[0];gravity[3]=gravity[1];
        gravity[0]=0;gravity[1]=.41+.59*clamp((rise-threshold+.32*(low-bed))/13);
        const accent=contrast-threshold;
        if(t-lastWell>=2.2&&accent>1.8&&low>bed-2){
          lastWell=t;well[0]=0;
          const w=clamp((accent-1.8+.15*Math.max(0,low-bed))/12);
          well[1]=.24+.76*w*w*(3-2*w);
        }
      }
      const follow=1-Math.exp(-dt/.112);
      foundation+=rise*follow;
      backing+=(bed-backing)*follow;
    }
    let primed=false;
    function gesture(dt,audible,ref,response){
      const speed=.74+.38*clamp(response);
      for(let i=0;i<3;i++){
        let sum=0,peak=0,mass=0,moment=0;
        const start=spans[i],count=spans[i+1]-start;
        const follow=1-Math.exp(-dt*speed/lag[i]),adapt=1-Math.exp(-dt/1.38);
        for(let j=start;j<spans[i+1];j++){
          const level=clamp((levels[j]-ref+49)/53);
          sum+=level;peak=Math.max(peak,level);
          const weight=level*level*level;
          moment+=weight*((j-start)*2/(count-1)-1);mass+=weight;
          if(!primed)average[j]=level;
          if(audible)average[j]+=(level-average[j])*adapt;
          const delta=audible?Math.tanh((level-average[j])*4.5):0;
          detail[j]+=(delta-detail[j])*(1-Math.exp(-dt*speed/.145));
          value.relief[j]+=(detail[j]-value.relief[j])*(1-Math.exp(-dt*speed/.135));
        }
        // Weak partials near the noise floor cannot steer a large object.
        const centre=moment/(mass+.24);
        const part=.68*sum/count+.32*peak;
        if(!primed){quick[i]=resting[i]=part;tilt[i]=neutral[i]=centre;}
        const before=quick[i];
        if(audible){
          quick[i]+=(part-quick[i])*follow;
          tilt[i]+=(centre-tilt[i])*follow;
          neutral[i]+=(centre-neutral[i])*adapt;
          resting[i]+=(part-resting[i])*(1-Math.exp(-dt/1.66));
        }
        const colour=(before+quick[i])*.5-resting[i];
        const target=audible?Math.tanh(9.1*colour+1.65*(tilt[i]-neutral[i])):0;
        const old=motion[i],rate=1-Math.exp(-dt*speed/inertia[i]);
        motion[i]+=(target-motion[i])*rate;
        const key=voices[i];
        value.groove[key]+=((motion[i]+old)*.5-value.groove[key])*rate;
      }
      primed=audible;
    }
    const path=choreography(value.story);
    let at=NaN,key=null,generation=-1,scale=0,rest=0;
    function reset(clear=true){
      path.reset(clear);
      primed=false;motion.fill(0);detail.fill(0);value.relief.fill(0);for(const key of voices)value.groove[key]=0;
      band.fill(0);body.fill(0);base.fill(0);
      for(const k of keys)value[k]=0;
      at=NaN;rest=0;section.reset();value.crest=0;
      gravity.fill(0);lastImpact=-Infinity;armed=true;
      well.fill(0);lastWell=-Infinity;
    }
    function sample(db,wave,hz,features,response=.68){
      const t=features.timeSeconds;
      if(!db?.length||!wave?.length||!features.playing||!Number.isFinite(t)||!(hz>0)){reset();return value;}
      if(!Number.isFinite(at)||key!==features.trackId||generation!==features.generation||t<at-.035||t-at>.55){
        const replacement=key!==features.trackId||generation!==features.generation||t<.5;
        reset(replacement);
        if(!replacement){path.restore(t);section.restore(path.sectionAt(t));}
        key=features.trackId;generation=features.generation;
      }
      if(t<=at)return value;
      const first=!Number.isFinite(at);
      let dt=first?1/60:Math.min(.13,t-at);
      at=t;
      const bins=db.length*2/hz;
      if(bins!==scale){
        scale=bins;
        for(let j=0;j<edges.length;j++)indexes[j]=Math.min(db.length-1,Math.max(1,Math.round(edges[j]*scale)));
      }
      let sum=0;
      for(let i=0;i<wave.length;i+=2)sum+=wave[i]*wave[i];
      const rms=Math.sqrt(sum/Math.ceil(wave.length/2));
      // Timbre, not gain: remove the common dB offset before applying inertia.
      // The runner-up keeps a single strong kick from suppressing every other
      // instrument. A short rest holds the previous balance across beat gaps.
      let top=-120,next=-120;
      for(let j=0;j<12;j++){
        const lo=indexes[j],hi=Math.max(lo+1,indexes[j+1]);
        let peak=-120,total=0;
        for(let k=lo;k<hi;k++){
          const a=Number.isFinite(db[k])?Math.max(-120,db[k]):-120;
          peak=Math.max(peak,a);total+=a;
        }
        const level=.86*peak+.14*Math.max(peak-34,total/(hi-lo));
        levels[j]=level;
        if(level>top){next=top;top=level;}else next=Math.max(next,level);
      }
      const audible=rms>.00055&&top>-86;
      detectImpact(t,dt,audible,first,response);
      let width=0;
      const ref=Math.max(top-10,next);
      for(let i=0;i<12;i++)width+=clamp((levels[i]-ref+47)/45)*(.85+i*.0273);
      const level=.53*clamp((20*Math.log10(rms+1e-7)+54)/48)+.47*width/12;
      value.crest=section.advance(dt,level,audible,features.refrain===true);
      path.advance(t,dt,section.inspect(),levels,ref,features.refrain===true,features.forecast);
      gesture(dt,audible,ref,response);
      rest=audible?0:rest+dt;
      if(!audible){
        if(rest<=.36)return value;
        dt=Math.min(dt,rest-.36);
      }
      const reference=ref;
      const rate=dt*(.79+.31*clamp(response));
      const collect=1-Math.exp(-rate/.41),release=1-Math.exp(-rate/.68);
      const spread=1-Math.exp(-rate/.47),adapt=1-Math.exp(-dt/7.2);
      let fullness=0;
      for(let j=0;j<12;j++){
        const ratio=audible?clamp((levels[j]-reference+43)/47):0;
        // Subtract the long-running colour of the mix. A newly audible part
        // can take over a region without an identical motion in other regions.
        if(first)base[j]=ratio;
        base[j]+=(ratio-base[j])*adapt;
        const target=clamp(ratio+.54*(ratio-base[j]));
        const before=body[j];
        body[j]+=(target-body[j])*(target>body[j]?collect:release);
        band[j]+=((before+body[j])*.5-band[j])*spread;
        fullness+=band[j];
      }
      value.bass=.66*Math.max(band[0],band[1],band[2])+.34*(band[0]+band[1]+band[2])/3;
      value.voice=.64*Math.max(band[3],band[4],band[5],band[6],band[7])+.072*(band[3]+band[4]+band[5]+band[6]+band[7]);
      value.air=.68*Math.max(band[8],band[9],band[10],band[11])+.08*(band[8]+band[9]+band[10]+band[11]);
      // Let orchestration and the recorded passage alter motion over seconds.
      // Neither a transient nor an instantaneous RMS value controls exposure.
      const density=.58*fullness/12+.14*(value.bass+value.voice+value.air);
      const phrasing=audible?clamp((features.passage?.lift||0)+.35*(features.passage?.contrast||0)):0;
      value.phrase+=(phrasing-value.phrase)*(1-Math.exp(-dt/1.62));
      value.energy+=(density-value.energy)*(1-Math.exp(-dt/.54));
      const open=clamp(.79*density+.38*value.phrase);
      value.swell+=(open-value.swell)*(1-Math.exp(-dt/(open>value.swell?.87:1.42)));
      if(!audible&&!value.story.travel&&!value.crest&&value.swell<.001&&value.energy<.001&&!band.some(x=>x>.001))reset();
      return value;
    }
    return {value,sample,reset,inspect:()=>({...section.inspect(),...path.inspect()})};
  }
  if(typeof module==='object'&&module.exports){module.exports={create,refrains,refrainEnvelope};return;}
  const track=create(),v=track.value,mix=empty();
  let enabled=false,amount=0,db,wave,paused=false,lastLines,lastRevision,sections=[];
  const held=empty();
  let prevId,prevGeneration,prevTime,returnArc=0;
  function refrainAt(lines,revision,t){
    if(lastLines!==lines||lastRevision!==revision){
      sections=refrains(lines);lastLines=lines;lastRevision=revision;
    }
    returnArc=refrainEnvelope(sections,t);
    return sections.some(([a,b])=>t>=a-.35&&t<b);
  }
  function update(analyser,hz,features,active,strength,response){
    const previous=enabled||paused;
    paused=Boolean(previous&&features?.holdScene&&strength>0&&prevId===features.trackId&&
      prevGeneration===features.generation&&Math.abs(prevTime-features.timeSeconds)<.55);
    enabled=Boolean(active&&analyser&&strength>0&&features?.playing&&hz>0);
    amount=enabled?Math.min(1.5,strength):0;
    if(enabled){
      if(db?.length!==analyser.frequencyBinCount){
        db=new Float32Array(analyser.frequencyBinCount);wave=new Float32Array(analyser.fftSize);
      }
      analyser.getFloatFrequencyData(db);
      analyser.getFloatTimeDomainData(wave);
      track.sample(db,wave,hz,features,response);
      prevId=features.trackId;prevGeneration=features.generation;prevTime=features.timeSeconds;
    }else if(previous&&!paused)track.reset(!features?.seeking);

    for(const k of voices){
      held.groove[k]=paused?v.groove[k]:0;
      mix.groove[k]=Math.max(-1,Math.min(1,v.groove[k]*(paused?strength:amount)));
    }
    if(paused){held.gravity.set(v.gravity);held.well.set(v.well);}
    else{held.gravity.fill(0);held.well.fill(0);}
    mix.reprise=clamp(returnArc*(paused?strength:amount));
    held.crest=paused?v.crest:0;
    mix.crest=clamp(v.crest*(paused?strength:amount));
    for(const k of storyKeys){
      held.story[k]=paused?v.story[k]:0;
      // Gain affects the light, not how far a train can get down a track.
      const gain=paused?strength:amount;
      mix.story[k]=(k==='travel'||k==='encore')?(gain>0?v.story[k]:0):clamp(v.story[k]*gain);
    }
    for(const k of keys)mix[k]=v[k]*amount;
    for(let j=0;j<12;j++){
      // Preserve the original terrain. Only the ridges corresponding to
      // notes in motion lift or settle, never the entire camera or disc.
      held.bands[j]=paused?v.bands[j]:0;
      const gain=paused?strength:amount;
      mix.relief[j]=v.relief[j]*gain;
      mix.bands[j]=Math.max(0,v.bands[j]*gain+.28*mix.relief[j]);
    }
  }
  function axis(k){return clamp(mix[k]);}
  // Sample the same continuous score for the columns and the Canvas fallback.
  function column(position){
    const x=clamp(position)*11,i=Math.floor(x),t=x-i;
    return clamp(mix.bands[i]+(mix.bands[Math.min(11,i+1)]-mix.bands[i])*t*t*(3-2*t));
  }
  let meterAt=-Infinity;
  function meter(now){
    if(now-meterAt<50)return;
    meterAt=now;
    const canvas=document.getElementById('musicGlowMeter');
    if(!canvas)return;
    const c=canvas.getContext('2d');
    c.clearRect(0,0,126,40);
    c.fillStyle=getComputedStyle(canvas).color;
    for(let i=0;i<12;i++){
      const height=3+36*clamp(v.bands[i]*amount);
      c.fillRect(4+10*i,38-height,6,height);
    }
  }
  root.ScenePulse={get value(){return paused?held:v;},update,axis,column,refrainAt,preview,material:()=>mix,meter,
    inspect:()=>({enabled,amount,section:track.inspect(),...(paused?held:v),bands:Array.from(paused?held.bands:v.bands)})};
})(typeof window==='object'?window:globalThis);
