'use strict';
// Record successful draws from each native renderer, and use a fixed
// timestamp and the same band data for each verse / chorus / verse comparison.
module.exports=async({evaluate:ev,wait,report,assert,capture,seek,click,out})=>{
  await ev(`(async()=>{
    await EntryMotion.finished;
    Appearance.set('dark');applyMaterial('liquid');setQuality('auto',false);
    state.playMode='one';syncPlayModeButton();
    await SourceBrowser.original();await ListeningDesign.go('immersive');
    audio.loop=true;setPlaybackIntent(true);await playAudio();
    document.head.insertAdjacentHTML('beforeend','<style>.toast,#endSceneView{visibility:hidden!important}</style>');
  })()`);
  await wait(850);
  assert(await ev("state.tracks[state.current]?.source==='studio'&&!audio.paused&&state.musicGlow===100"),'bundled composition playing at default lighting');
  if(process.env.RIPPLE_VERSE_CAPTIONS==='1')return require('./qa-verse-captions')({ev,assert,report,capture,wait});
  if(process.env.RIPPLE_EXHIBIT_INPUT==='1')return require('./qa-exhibit-scenes')({ev,assert,report,capture,wait});
  if(process.env.RIPPLE_VERSE_CITY==='1')return require('./qa-verse-narrative')({ev,assert,report,capture,wait});
  if(process.env.RIPPLE_FIELD_SWITCH==='1')return require('./qa-scene-switch')({ev,assert,report});
  if(!process.env.RIPPLE_QA_SCENES||process.env.RIPPLE_RECITAL==='1')await require('./qa-lyric-scenes')({evaluate:ev,wait,report,assert,capture,seek,click,out});
  await seek(Number(process.env.RIPPLE_WATCH_START||18));
  await ev(`(()=>{
    const probe=document.createElement('canvas'),sample=document.createElement('canvas');
    const g=probe.getContext('2d',{willReadFrequently:true}),buffer=sample.getContext('2d');
    probe.width=198;probe.height=128;
    const cinema=SceneCinema.render,orig=[];
    window.__light={run:null,restore:()=>{for(const f of orig)f()}};
    const travel=(id,type)=>{
      if(type==='shader')return SceneCinema.inspect().clocks.find(c=>c.scene===id).bands;
      if(type==='reeds'){const c=ReedMeadow.inspect();return [...c.bands,c.swell];}
      if(type==='landscape')return Object.values(NextScenes.inspect().current);
      if(type==='exhibit')return ExhibitScenes.inspect().motion;
      if(type==='stone')return Array.from(monolithRenderer.sunPath);
      if(type==='terrain')return Array.from(cyberRenderer.bandEnvelopes);
      const n=NarrativeScenes.inspect().scenicLight;
      return !n?null:n.travel||Object.values(n.flow||{});
    };
    const mark=(id,type,params)=>{
      const r=__light.run;
      if(!r||id!==r.id)return;
      const score=ScenePulse.material();
      if(score.energy>0)r.active++;
      r.type=type;
      r.frames++;r.min=Math.min(r.min,score.energy);r.max=Math.max(r.max,score.energy);
      if(state.beatFlash>0||state.cyberRipples.length||state.shockwaves.length||state.sceneBursts.some(b=>b.scene===id))r.automatic++;
      if(!r.first||r.frames%5===0){
        const v=travel(id,type);
        if(v?.length){r.first??=v;r.latest=v;}
      }
      const movement=score.groove;
      if(movement&&type!=='terrain'){
        const sample=[movement.low,movement.mid,movement.high];
        if(!r.motion)r.motion={min:sample.slice(),max:sample.slice()};
        for(let k=0;k<3;k++){
          r.motion.min[k]=Math.min(r.motion.min[k],sample[k]);
          r.motion.max[k]=Math.max(r.motion.max[k],sample[k]);
        }
      }
      r.last=params;r.crest=score.crest;r.story={...score.story};
      if(r.frames%10===1)(r.timeline??=[]).push([MusicSpace.clock(),score.crest,...Object.values(score.story)]);
    };
    function watch(host,field,type,idFrom){
      const fn=host[field];orig.push(()=>host[field]=fn);
      host[field]=function(...args){
        const ok=fn.apply(this,args);
        if(ok!==false)mark(idFrom(args),type,args.at(-1));
        return ok;
      };
    }
    watch(SceneCinema,'render','shader',a=>a[1]);
    watch(ReedMeadow,'render','reeds',()=>state.scene);
    watch(NextScenes,'render','landscape',a=>a[1]);
    watch(ExhibitScenes,'render','exhibit',a=>a[1]);
    watch(NarrativeScenes,'render','narrative',a=>a[1]);
    for(const [name,type,get] of [['drawArchitectureGpu','stone',()=>monolithRenderer],['drawCyberGpu','terrain',()=>cyberRenderer]]){
      const source=window[name];
      window[name]=function(...args){
        const host=get(),run=__light.run;
        if(!host||!run||run.id!==state.scene)return source(...args);
        const render=host.render;
        host.render=function(p){
          const ok=render.call(this,p);
          if(ok)mark(state.scene,type,p);
          return ok;
        };
        try{return source(...args);}finally{host.render=render;}
      };
      orig.push(()=>window[name]=source);
    }
    function compare(a,b){
      let drift=0,count=0,bias=0,marked=0;
      for(let i=0;i<a.length;i+=4){
        const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
        drift+=d;count+=Number(d>3);marked+=Number(d>12);
        bias+=(b[i]-a[i])*.2126+(b[i+1]-a[i+1])*.7152+(b[i+2]-a[i+2])*.0722;
      }
      return {drift:drift*4/a.length,changed:count*4/a.length,marked:marked*4/a.length,meanShift:bias*4/a.length};
    }
    __light.compare=r=>{
      const p=r.last;
      if(!p)return null;
      sample.width=p.width||innerWidth;sample.height=p.height||innerHeight;
      const host=r.type==='stone'?monolithRenderer:r.type==='terrain'?cyberRenderer:null;
      function read(crest,name,lead=0,travel=0,encore=0,wake=0,groove={low:0,mid:0,high:0},well=[0,0]){
        const story={lead,travel,encore,wake};
        const frame={...p,force:true,crest,story,groove,music:{...p.music,crest,story,groove,well},bursts:[],impulse:0};
        buffer.clearRect(0,0,sample.width,sample.height);
        if(host){
          frame.time=r.type==='stone'?host.lastRenderAt:host.lastTime;
          if(r.type==='terrain'){
            // Classic 8.100.64 terrain has no story/crest uniforms. Compare
            // actual regional excitation at one clock and restore live input.
            const saved=host.bandEnvelopes.slice();
            const tests={verse:[.08,.1,.08,.08,.05,.05,.04,.04],build:[.46,.39,.22,.2,.1,.12,.09,.03],
              chorus:[.97,.93,.61,.44,.32,.25,.13,.11],wake:[.11,.14,.33,.38,.19,.12,.1,.08],
              encore:[.32,.26,.57,.69,.95,.96,.77,.46]};
            r.stimulus='frequency-bands';
            try{host.bandEnvelopes.set(tests[name]||tests.verse);host.render(frame);}
            finally{host.bandEnvelopes.set(saved);}
          }else host.render(frame);
          buffer.fillStyle='#0b0a16';buffer.fillRect(0,0,sample.width,sample.height);
          buffer.drawImage(host.canvas,0,0,sample.width,sample.height);
        }else if(r.type==='reeds')ReedMeadow.render(buffer,frame);
        else if(r.type==='shader')cinema(buffer,r.id,frame);
        else if(r.type==='narrative')NarrativeScenes.render(buffer,r.id,frame);
        else if(r.type==='exhibit')ExhibitScenes.render(buffer,r.id,frame);
        else NextScenes.render(buffer,r.id,frame);
        g.clearRect(0,0,198,128);
        g.drawImage(sample,0,0,198,128);
        if(name)__light[name]=sample.toDataURL('image/webp',.945).split(',')[1];
        return g.getImageData(0,0,198,128).data;
      }
      const a=read(0,'verse'),build=read(.27,'build',.85,.09,0,.02);
      const b=read(.84,'chorus',1,.83,0,.64),tail=read(0,'wake',0,1,0,.45);
      const second=read(.84,'encore',1,1,.86,.64);
      // Keep the exact time, shot, refrain and media inputs, change one register.
      if(r.type!=='terrain'){
        r.register={};
        for(const k of ['low','mid','high']){
          const moment=read(0,null,0,0,0,0,{low:0,mid:0,high:0,[k]:.56});
          r.register[k]=compare(a,moment);
        }
      }
      const c=read(0);
      if(r.id==='singularity'){
        const hit=t=>read(0,'strain'+Math.round(t*100),0,0,0,0,undefined,[t,1]);
        r.lens=[0,.24,.65,1.13,1.8].map(t=>compare(c,hit(t)));
      }
      r.sequence={lead:compare(a,build),trace:compare(a,tail),return:compare(b,second)};
      const result=compare(a,b);
      result.repeat=compare(a,c).drift;
      return result;
    };
  })()`);
  report.scenes={};
  const registered=await ev("SceneRegistry.items.filter(i=>i.renderer!=='recital').map(i=>({id:i.id,stage:!!i.modeOnly})).sort((a,b)=>Number(a.stage)-Number(b.stage))");
  const focus=process.env.RIPPLE_QA_SCENES?.split(',');
  const items=focus?registered.filter(s=>focus.includes(s.id)):registered;
  if(focus)assert(items.length===focus.length,'all selected scenes found');
  const audioPrefs="JSON.stringify([state.eqGains,state.audioFx,state.volume,SoundLab.inspect().prefs])";
  const initial=await ev(audioPrefs);
  for(const {id,stage} of items){
    if(stage)await ev(`(async()=>{showSceneOnly(false);await ListeningStudio.chooseScenicStage('${id}');showSceneOnly(true);})()`);
    else await ev(`(()=>{const sc=SceneRegistry.byId.get('${id}');applyTheme(sc.theme,false);setScene(sc.id,false,false);setAtmosphere(sc.atmosphere,false,false);showSceneOnly(true);requestVisualPreview()})()`);
    await wait(stage?1480:755);
    await ev(`__light.run={id:'${id}',frames:0,active:0,min:2,max:0,automatic:0};true`);
    // Wait for the first successful native draw, including asynchronous
    // shader compilation on a cold cache, before measuring the live segment.
    const deadline=Date.now()+19000;
    while(!await ev('__light.run.frames>0')&&Date.now()<deadline)await wait(120);
    await wait(Number(process.env.RIPPLE_WATCH_MS)||1020);
    const sample=await ev(`(()=>{
      const r=__light.run;__light.run=null;
      r.pair=__light.compare(r);delete r.last;
      return {...r,playing:!audio.paused,current:audio.currentTime,
        error:SceneCinema.inspect().error||NextScenes.inspect().error||NarrativeScenes.inspect().error};
    })()`);
    report.scenes[id]=sample;
    if(sample.pair){
      console.log(id,'residue',sample.sequence.trace.drift.toFixed(2),'encore',sample.sequence.return.drift.toFixed(2));
      for(const key of ['verse','build','chorus','wake','encore',...(sample.lens?['strain0','strain24','strain65','strain113','strain180']:[])]){
        const data=await ev('__light.'+key);
        require('node:fs').writeFileSync(require('node:path').join(out,id+'-'+key+'.webp'),Buffer.from(data,'base64'));
      }
    }
    console.log(id,sample.frames,sample.type,sample.automatic,sample.pair?.drift.toFixed(2)||'',sample.error||'');
    await capture(id);
  }
  await ev("__light.restore();delete window.__light;true");
  assert(registered.length===25&&Object.keys(report.scenes).length===items.length,focus?'all selected scenes covered':'every registered scene covered');
  assert(await ev("new Set(SceneRegistry.items.map(x=>x.musicDetail)).size===31&&SceneRegistry.items.every(x=>x.musicDetail?.length>10)"),'every scene has a description of its own motion');
  const retired=["ripple","ink_wash","basalt_ember","gallery","prism","spectrum","halo","eclipse","tunnel"];
  assert(!registered.some(x=>retired.includes(x.id))&&['orrery','lunar','galaxy','cyber','fogged_car','sleeve_exhibit','metal_tide','sand_garden'].every(id=>registered.some(s=>s.id===id)),'the requested 25 scenes are accessible');
  for(const [id,s] of Object.entries(report.scenes)){
    assert(!s.error&&s.playing&&s.frames>2&&s.active>0&&s.max>s.min,'successful native draws during live sound in '+id);
    if(id==='singularity'){
      const front=s.lens;
      assert(front.length===5&&front[0].drift===0&&front[4].drift===0&&front[2].changed>.01&&
        front.slice(1,4).every(x=>x.meanShift<5)&&front[3].drift<front[2].drift,
        'lens shear starts and finishes at rest with local movement and restrained luminance');
    }
    if(id!=='cyber'){
      assert(s.motion?.max.some((x,k)=>x-s.motion.min[k]>.003),'live colour balance varies in '+id);
      assert(Object.values(s.register||{}).some(d=>d.drift>Math.max(.01,2*s.pair.repeat)&&d.changed>.0001),'local movement under a change of register in '+id);
    }
    assert(s.automatic===0,'no automatic pointer events or beat flashes in '+id);
    assert(s.first?.length&&s.latest?.some((x,i)=>Number.isFinite(x)&&Math.abs(x-s.first[i])>.00001),'music-driven native material advances in '+id);
    assert(s.sequence&&s.sequence.return.changed>.006&&s.sequence.return.drift>Math.max(.24,s.pair.repeat*2),
      id==='cyber'?'bass and treble lift different parts of the classic terrain':'equal-strength returns show a new composition in '+id);
    assert(s.sequence?.trace.drift>Math.max(.1,s.pair.repeat*2),id==='cyber'?'middle-band relief differs from quiet':'scene history remains after a return to quiet in '+id);
    assert(s.pair?.drift>1&&s.pair.changed>.045&&s.pair.drift>s.pair.repeat*2,'controlled audio changes the scene independently of time in '+id);
  }
  assert(await ev(audioPrefs)===initial,'no scene changes timbre, EQ, level or space');
  await ev("showSceneOnly(false);UiLayout.openDestination('visual:.visual-basics-setting');true");await wait(740);
  assert(await ev("!!$('#musicGlow').getClientRects().length&&$('#effectPanel').classList.contains('open')"),'music intensity belongs to visual settings');
  for(const level of [45,100,150,0]){
    await click('#musicGlowChoices [data-glow="'+level+'"]');
    assert(await ev("Number($('#musicGlow').value)==="+level+"&&ScenePulse.inspect().amount==="+level+"/100&&Number(localStorage.getItem('ripple-music-glow'))==="+level),'strength reaches the renderer and preferences '+level);
    if(level===150){await wait(580);await capture('music-glow');}
  }
  await wait(270);
  assert(await ev("!ScenePulse.inspect().enabled&&ScenePulse.material().energy===0&&!audio.paused"),'zero lighting strength keeps audio running');
  await click('#musicGlowChoices [data-glow="100"]');
  await ev("closePanel();state.comfortMotion=true;true");await wait(250);
  assert(await ev("!ScenePulse.inspect().enabled&&!audio.paused"),'comfortable motion suppresses light');
  await ev("state.comfortMotion=false;true");await wait(350);
  assert(await ev("ScenePulse.inspect().enabled"),'music resumes without reloading');
  assert(await ev("document.querySelectorAll('.scene-grid [data-scene]').length===31&&Object.values(AMBIENT_PRESETS).every(x=>SceneRegistry.byId.has(x.scene))"),'all gallery choices and presets resolve');
  assert(await ev("Object.values(ExpansionCatalog.retiredScenes).every(id=>SceneRegistry.byId.has(id))"),'every retired setting resolves directly');
  if(process.env.RIPPLE_FROST_QA==='1'){
    await ev("showSceneOnly(false);applyAmbientPreset('dusk_beacon',{announce:false,persist:false});applyMaterial('frosted');true");await wait(800);
    for(const theme of ['dark','light']){
      await ev("Appearance.set('"+theme+"');true");await wait(620);
      assert(await ev("document.body.classList.contains('mat-frosted')&&getComputedStyle(document.querySelector('.sidebar')).getPropertyValue('--frost-grain').includes('data:image')"),'frosted surface grain present in '+theme);
      await capture('frost-'+theme);
    }
  }
  await ev("setPlaybackIntent(false);audio.pause()");await wait(270);
  assert(await ev("!ScenePulse.inspect().enabled&&ScenePulse.value.energy===0"),'pause releases the envelopes');
  report.boundaries.push('Isolated, muted playback. All scenes checked for live signal, renderer activity and unsolicited flashes. Fixed clock and bands, simulated verse / rise / first / residue / second, then restore the initial state. First and second both use crest .84. Live audio is evaluated separately.');
};
