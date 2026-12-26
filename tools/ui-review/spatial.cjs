'use strict';
// The application under test is muted. These arrays are synthetic and are
// connected only to an offline destination, never a hardware audio output.
module.exports = async function spatial({e,runJS,click,change,drag,snap,theme,wait,page,ok,test,report,escape,press,stop,start}) {
  report.boundaries.push('Offline Web Audio rendering with synthetic stereo signals. No microphone, physical device or subjective evaluation.');
  const metrics=await runJS(async()=>{
    const C=SoundLabCore, R=RoomCorrection, db=x=>20*Math.log10(Math.max(x,1e-12));
    async function render(device,enabled,rate=48000,room='stage',calibrated=false,extra={}) {
      const prefs=C.normalize({device,enabled:true,surround:true,...C.rooms[room].field,separation:enabled,...extra});
      const n=rate*2,ctx=new OfflineAudioContext(2,n,rate);
      const graph=C.create(ctx),src=ctx.createBufferSource(),input=ctx.createBuffer(2,n,rate);
      const l=input.getChannelData(0),r=input.getChannelData(1);
      const window=(start,end,freq,amp,side)=>{
        for(let i=Math.floor(start*rate);i<end*rate;i++){
          const t=i/rate, fade=Math.min(1,(t-start)*200,(end-t)*200);
          const value=amp*fade*Math.sin(2*Math.PI*t*freq);
          l[i]+=value; r[i]+=side?-value:value;
        }
      };
      window(0,.34,1600,.18,false);      // centered upper midrange
      window(.4,.66,63,.18,false);        // kick, common component
      window(.7,.96,63,.18,true);         // bass hard out-of-phase
      window(1,1.28,6800,.18,true);       // side treble detail
      window(1.32,1.60,1710,.18,false);   // stronger mid with side
      window(1.32,1.60,2480,.043,true);
      window(1.64,1.92,2480,.043,true);   // release of dynamic control
      l[Math.floor(rate*1.95)]=.22;r[Math.floor(rate*1.95)]=-.22;
      // Render both production branches. A calibrated profile must keep
      // timing and measured EQ, but should not add another set of side taps.
      src.buffer=input; src.connect(graph.input);graph.configure(prefs);
      const roomGraph=R.create(ctx);graph.output.connect(roomGraph.input);
      src.connect(roomGraph.raw);roomGraph.output.connect(ctx.destination);
      if(calibrated) roomGraph.configure(R.plan({correction:[-.4,-2,-1],delay:[0,.42],trim:[-.2,0]},
        {amount:100,focus:55,width:90,depth:90,bass:1.2},prefs));
      src.start();
      const out=await ctx.startRendering(),a=out.getChannelData(0),b=out.getChannelData(1);
      const rms=(start,end,side=false)=>{
        let e=0,count=0;
        for(let i=Math.floor(start*rate);i<end*rate;i++){
          const v=(a[i]+b[i]*(side?-1:1))/2;
          e+=v*v;count++;
        }
        return db(Math.sqrt(e/count));
      };
      const tone=(start,end,freq)=>{
        let x=0,y=0,count=0;
        for(let i=Math.floor(start*rate);i<end*rate;i++){
          const w=2*Math.PI*i/rate*freq,v=(a[i]-b[i])/2;
          x+=v*Math.cos(w);y+=v*Math.sin(w);count++;
        }
        return db(2*Math.hypot(x,y)/count);
      };
      const p=C.metrics(a,b),detail=graph.inspect();
      const sig={voice:rms(.19,.31),leak:rms(.19,.31,true),tail:rms(.34,.37,true),bass:rms(.51,.64),
        sideBass:rms(.81,.94,true),sideHigh:rms(1.11,1.24,true),control:tone(1.48,1.58,2480)-tone(1.8,1.90,2480),
        near:rms(1.952,1.958,true),far:rms(1.963,1.978,true),peak:p.peak,trim:detail.trimDb,nodes:detail.nodes};
      graph.dispose();roomGraph.dispose();
      return sig;
    }
    const pair=async(device,rate=48000,room='stage')=>{
      const a=await render(device,false,rate,room),b=await render(device,true,rate,room);
      const delta=Object.fromEntries(Object.keys(a).map(k=>[k,+((b[k]-a[k]).toFixed(3))]));
      return {device,rate,room,delta,peak:+b.peak.toFixed(4),lateDb:+b.far.toFixed(3),firstDb:+b.near.toFixed(3)};
    };
    const samples=[];
    for(const device of ['speakers','headphones','laptop','bluetooth','neutral'])samples.push(await pair(device));
    for(const rate of [44100,96000])samples.push(await pair('headphones',rate,'cinema'));
    samples.push(await pair('speakers',48000,'natural'));
    const calibrated=await render('speakers',true,48000,'cinema',true);
    const disabled=await render('speakers',false);
    const zero=await render('speakers',true,48000,'stage',false,{frontFocus:0,instrumentSpace:0,bassAnchor:0});
    const mono=await render('speakers',true,48000,'stage',false,{mono:true});
    return {samples,calibrated,disabled,zero,mono};
  });
  report.spatialOffline=metrics;
  console.log(JSON.stringify(metrics.samples));
  // Run the live ramps (not the synchronous setup shortcut) against a virtual
  // audio clock. Switch a quieter processed path to original, back, and click
  // repeatedly between both spatial topologies inside a single fade.
  const fades=await runJS(async()=>{
    const rate=48000,n=rate,ctx=new OfflineAudioContext(2,n,rate);
    const clock=new Proxy(ctx,{get(target,k){
      if(k==='startRendering')return undefined;
      const v=target[k];return typeof v==='function'?v.bind(target):v;
    }});
    const lab=SoundLabCore.create(clock),room=RoomCorrection.create(clock);
    const prefs={enabled:true,surround:true,device:'speakers',...SoundLabCore.rooms.stage.field};
    const src=ctx.createBufferSource(),tone=ctx.createBuffer(2,n,rate);
    for(let i=0;i<n;i++)tone.getChannelData(0)[i]=tone.getChannelData(1)[i]=.12*Math.sin(2*Math.PI*360*i/rate);
    const eq=ctx.createGain();eq.gain.value=.7;
    src.buffer=tone;src.connect(eq).connect(lab.input);
    src.connect(room.raw);lab.output.connect(room.input);room.output.connect(ctx.destination);
    const set=on=>lab.configure({...prefs,separation:on});
    set(true);room.reference('edit');
    const events=[
      [.20,()=>room.reference('original')],[.42,()=>room.reference('edit')],
      [.59,()=>set(false)],[.61,()=>set(true)],[.63,()=>set(false)],[.65,()=>set(true)],[.82,()=>room.reference()]
    ].map(([t,fn])=>[ctx.suspend(t),fn]);
    src.start();
    const result=ctx.startRendering();let match;
    for(const [ready,action] of events){
      await ready;action();if(room.inspect().dry)match=room.inspect();await ctx.resume();
    }
    const out=await result;
    let highest=0,jump=0;
    for(const channel of [0,1]){
      const a=out.getChannelData(channel);
      for(let i=.16*rate;i<n;i++){
        highest=Math.max(highest,Math.abs(a[i]));jump=Math.max(jump,Math.abs(a[i]-a[i-1]));
      }
    }
    const state={highest,jump,match,created:lab.inspect().created,after:room.inspect()};
    lab.dispose();room.dispose();return state;
  });
  report.spatialFades=fades;
  console.log('fades',fades);
  test('raw and treated comparison never gain boosted',fades.match.rawLevel<=1&&fades.match.treatedLevel<=1);
  test('matched original without volume jump',fades.highest<.098&&fades.jump<.009);
  test('repeated A/B does not rebuild the previous field',fades.created===2);
  test('comparison release',!fades.after.dry&&!fades.after.audition&&fades.after.treatedLevel===1);
  const {samples,calibrated,zero,disabled,mono}=metrics;
  test('center and in-phase bass within 0.5 dB of the saved field',samples.every(({delta:d})=>Math.abs(d.voice)<.5&&Math.abs(d.bass)<.5));
  test('controlled mid reflections and shorter center tails',samples.every(({delta:d})=>d.leak < -5.5&&d.tail < -5.5));
  test('anchor lateral bass independently of treble',samples.every(({delta:d})=>d.sideBass < -3&&Math.abs(d.sideHigh)<.7));
  test('stronger first side arrival without a long tail',samples.every(({delta:d,lateDb})=>d.near>2.5&&lateDb< -64));
  test('presence detector releases with the center phrase',samples.every(({delta:d})=>d.control<-.48&&d.control>-1.6));
  test('bounded stereo peak on each device and after room correction',samples.every(x=>x.peak<.28&&x.peak>.15)&&calibrated.peak<.27&&calibrated.peak>.14);
  test('all-zero controls are transparent',Object.keys(disabled).every(k=>Math.abs(zero[k]-disabled[k])<.00001));
  test('mono hard bypass',mono.leak < -180 && mono.sideHigh < -180 && mono.sideBass < -180);
  const tap=async(selector,ms=160)=>{await click(selector);await wait(ms)};
  const saved=()=>e("JSON.stringify(SoundLab.status().prefs)");
  const draft=()=>e("SoundLab.inspect().graph.prefs");
  const storage=()=>e("JSON.stringify(['ripple-sound-lab','ripple-sound-per-device-v1','ripple-room-profiles-v1'].map(k=>localStorage.getItem(k)))");
  const position=async id=>{
    const layout=await runJS(()=>{
      const box=document.getElementById('soundLayers');
      const parent=document.querySelector('#soundLab .sound-lab-body >main');
      const b=box.getBoundingClientRect(),p=parent.getBoundingClientRect();
      return {width:b.width,overflow:box.scrollWidth-box.clientWidth,main:parent.scrollWidth-parent.clientWidth,top:b.top-p.top,bottom:p.bottom-b.bottom};
    });
    console.log(id,layout);
    test(id+' accessible in the viewport',layout.overflow<2&&layout.main<2&&layout.top>=-1&&layout.bottom>=-1);
  };
  await theme('light','liquid');
  await page('audio:.listening-goals');
  await tap('[data-hearing=intensity]');
  await tap('.ps-listen .tone-row button:last-of-type',520);
  await ok('open integrated spatial controls','document.querySelector("#soundLab").open&&!soundFieldPage.hidden&&layersEditor.hidden');
  await ok('default treatment off','!SoundLab.status().prefs.separation&&!SoundLab.inspect().graph.layers');
  const cold=await saved(),disk=await storage();
  await tap('#layersOpen',250);
  await tap('#layersPlayback',400);
  await ok('start local synthetic clip on demand','!audio.paused&&layersPlayback.textContent==="暂停"');
  await tap('.sound-room-choices [data-room=stage]');
  await drag('#layer-frontFocus',.76,.86);
  await change('#layer-instrumentSpace',49);
  await ok('temporary trial feeds DSP only','SoundLab.inspect().graph.layers&&SoundLab.inspect().graph.prefs.frontFocus>79&&SoundLab.inspect().graph.prefs.instrumentSpace===49');
  await position('edit');
  await snap('edit',260);
  const time=await e('audio.currentTime');
  await tap('[data-listen=original]',200);
  test('original does not interrupt or seek',await e('!audio.paused&&audio.currentTime')>time);
  await ok('raw comparison is upstream of lab and room filters','RoomAudio.describe().graph.dry&&RoomAudio.describe().graph.audition==="original"');
  await ok('raw view never displays modelled meters','!SoundLab.visual().active&&!document.querySelector(".sound-spatial-room").classList.contains("is-active")&&document.querySelector("#soundSignalProfile").textContent==="原声"');
  await snap('original',120);
  await press('ArrowRight','ArrowRight',39);
  await wait(180);
  await ok('keyboard selects current in place','document.activeElement.dataset.listen==="current"&&RoomAudio.describe().graph.audition==="current"');
  await ok('return to exact prior circuit','!RoomAudio.describe().graph.dry&&!SoundLab.inspect().graph.layers&&!SoundLab.inspect().graph.prefs.enabled');
  test('temporary state does not write to profiles',await saved()===cold&&await storage()===disk);
  await tap('[data-listen=edit]');
  await tap('#layersPlayback');
  await ok('pause clip explicitly','audio.paused');
  await tap('#layersRestore');
  await ok('restore trial values only','SoundLab.inspect().graph.prefs.frontFocus===SoundLabCore.separationDefaults.frontFocus');
  await escape();await wait(190);
  await ok('first escape cancels trial in place','document.querySelector("#soundLab").open&&layersEditor.hidden&&!RoomAudio.describe().graph.audition&&document.activeElement.id==="layersOpen"');
  test('cancelled trial left settings untouched',await saved()===cold&&await storage()===disk);
  await tap('[data-tune=headphones]');
  await tap('.sound-room-choices [data-room=stage]');
  const hp=await saved();
  await tap('#layersOpen');
  await tap('.sound-room-choices [data-room=cinema]');
  await change('#layer-frontFocus',81);
  await change('#layer-instrumentSpace',75);
  await change('#layer-bassAnchor',54);
  await position('headphones');
  const heard=await draft();
  await snap('headphones',200);
  await tap('#layersApply',350);
  test('Apply saves exactly the auditioned values',await saved()===JSON.stringify(heard)&&heard.device==='headphones'&&heard.separation&&heard.frontFocus===81);
  await ok('release A/B taps','!RoomAudio.describe().graph.audition&&!RoomAudio.describe().graph.dry');
  await snap('applied',170);
  await tap('#soundCompare');
  test('one undo for a full trial',await saved()===hp);
  await tap('#soundCompare');
  test('comparison returns to the saved trial',await saved()===JSON.stringify(heard));
  await tap('[data-tune=speakers]');
  await ok('new speaker preference independent from headphones','SoundLab.status().prefs.device==="speakers"&&!SoundLab.status().prefs.separation');
  await tap('#layersOpen');
  await change('#layer-instrumentSpace',43);
  await tap('[data-listen=original]');
  await tap('[data-tune=headphones]');
  await ok('device change cancels raw path','!RoomAudio.describe().graph.audition&&!RoomAudio.describe().graph.dry&&layersEditor.hidden');
  test('device change restores exact saved field',await saved()===JSON.stringify(heard));
  await tap('[data-tune=speakers]');
  await theme('dark','liquid');
  await tap('#layersOpen');
  await tap('.sound-room-choices [data-room=natural]');
  await change('#layer-instrumentSpace',43);
  await change('#layer-bassAnchor',72);
  await snap('speakers',220);
  await tap('#layersApply');
  const sp=await saved();
  await tap('#layersOff');
  await ok('bypass preserves numeric values','!SoundLab.status().prefs.separation&&SoundLab.status().prefs.instrumentSpace===43&&!SoundLab.inspect().graph.layers');
  await tap('#soundCompare');
  test('bypass reversible',await saved()===sp);
  await tap('#layersOpen');
  await tap('[data-listen=original]');
  await tap('[data-sound-tab=effects]');
  await ok('leaving tab releases original','layersEditor.hidden&&!RoomAudio.describe().graph.dry&&!RoomAudio.describe().graph.audition');
  await tap('[data-sound-tab=field]');
  await tap('#layersOpen');
  await tap('[data-listen=original]');
  await tap('#soundLabClose',380);
  await ok('close restores saved processing','!RoomAudio.describe().graph.audition&&!RoomAudio.describe().graph.dry&&!document.querySelector("#soundLab").open');
  test('close discards trial',await saved()===sp);
  await stop();await start();await wait(750);
  test('speaker settings restored on restart',await saved()===sp);
  await e("SoundLab.chooseDevice('headphones')");
  test('headphone settings restored on restart',await saved()===JSON.stringify(heard));
};
