'use strict';
// Only for the muted, isolated ui-review harness. No microphone acquisition or
// hardware test tone. The synthetic capture goes through the shipped worker.
module.exports = async function room({e,click,change,snap,theme,wait,page,ok,test,report,escape,runJS,drag}) {
  const metrics = () => e("({page:document.querySelector('#roomCalibration main > section:not([hidden])')?.id, status:document.querySelector('#roomStatus')?.textContent, picked:RoomAudio.describe().type,active:RoomAudio.describe().enabled,button:document.querySelector('#roomAction')?.textContent, level:document.querySelector('#roomLevel')?.value})");
  const until = async (expr,limit=6000) => {
    const deadline = Date.now() + limit;
    while(!await e(expr)) {
      if(Date.now()>deadline)throw Error('timeout '+expr+' '+JSON.stringify(await metrics()));
      await wait(75);
    }
  };
  const layout = async step => {
    const state = await e("(()=>{const d=document.querySelector('#roomCalibration'), m=d.querySelector('main'), f=d.querySelector('footer'); return [d.scrollWidth-d.clientWidth,m.scrollWidth-m.clientWidth,f.getBoundingClientRect().bottom-innerHeight]})()");
    console.log(step,state);
    test(step+' fits width and footer',state.every(v=>v<2));
  };
  report.boundaries.push('Room measurement uses a synthetic L/R capture. No microphone permission, external hardware or room response measured.');
  const offline = await runJS(async () => {
    const rate=48000, A=RoomAcoustics, C=RoomCorrection;
    const options=A.signal(rate,.024), {frame:f,chirp,pilot}=options;
    // Web Audio's offline renderer executes the production AudioWorklet with
    // a buffer for the microphone. The destination cannot reach a sound card.
    async function render(error='') {
      const ctx=new OfflineAudioContext(2,f.total,rate);
      await ctx.audioWorklet.addModule('room-capture-worklet.js');
      const source=ctx.createBufferSource(), input=ctx.createBuffer(1,f.total,rate);
      const data=input.getChannelData(0);
      if (error==='clip') data[4000]=1;
      if (error==='noise') data.fill(.04);
      if (!error) {
        data.fill(.00001);
        for(let j=0;j<pilot.length;j++) data[f.head+420+j]+=.3*pilot[j];
        for(const t of f.start)for(let j=0;j<chirp.length;j++) data[t+420+j]+=.3*chirp[j];
      }
      source.buffer=input;
      const probe=new AudioWorkletNode(ctx,'ripple-room-probe',{numberOfInputs:1,numberOfOutputs:1,
        channelCount:1,channelCountMode:'explicit',outputChannelCount:[2],processorOptions:options});
      const finished=new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('probe timeout')),5000);
        probe.onprocessorerror=()=>reject(Error('probe exception'));
        probe.port.onmessage=({data})=>{
          if(data.type!=='progress'){clearTimeout(timer);resolve(data);}
        };
      });
      source.connect(probe).connect(ctx.destination);
      source.start();
      const [out,event]=await Promise.all([ctx.startRendering(),finished]);
      probe.port.close();
      const left=out.getChannelData(0),right=out.getChannelData(1);
      const silent=(arr,a,b)=>arr.subarray(a,b).every(x=>x===0);
      if(error) {
        const stopAt=error==='weak'?f.main:0;
        return event.type==='error' && event.code===error && silent(left,stopAt) && silent(right,stopAt);
      }
      return event.type==='complete' && event.samples.length===f.total &&
        event.samples.every((x,i)=>x===data[i]) && silent(left,0,f.head) && silent(right,0,f.head) &&
        f.start.every((t,i)=>silent(i%2?left:right,t,t+f.slot) &&
          chirp.every((x,j)=>x===(i%2?right:left)[t+j]));
    }
    // A centered mono signal must stay centered in the stereo field. Compare
    // the analytical graph to actual rendered Web Audio biquads at 160 Hz.
    const result={rate,trim:[0,0],delay:[0,0],correction:A.frequencies.map(f=>f===160?-3:0),
      measured:A.frequencies.map(()=>0)};
    const field=C.plan(result,{width:96,depth:98,amount:100});
    const c=new OfflineAudioContext(2,rate,rate),bank=C.create(c),osc=c.createOscillator();
    osc.frequency.value=160;
    bank.configure(field);osc.connect(bank.input);bank.output.connect(c.destination);
    osc.start();const buffer=await c.startRendering();
    const l=buffer.getChannelData(0),r=buffer.getChannelData(1);
    const rms=Math.sqrt(l.subarray(rate/2).reduce((sum,x)=>sum+x*x,0)*4/rate);
    const error=Math.abs(20*Math.log10(rms)+field.reserve-C.predicted(result,field)[2]);
    const center=l.every((x,i)=>Math.abs(x-r[i])<1e-6);
    bank.dispose();
    return {center,error,passes:await render(),excessive:await render('noise'),silent:await render('weak'),clip:await render('clip')};
  });
  report.roomOffline=offline;
  console.log('offline',offline);
  test('offline direct response agrees with graph and mono stays centered',offline.center && offline.error<.08);
  test('offline no input routed to speakers and L/R sweeps alternate',offline.passes);
  test('offline worklet aborts on background noise, weak pickup and clipping',offline.excessive && offline.silent && offline.clip);
  await theme('light','liquid');
  await page('audio:.listening-goals');
  await runJS(() => {
    window.roomCaptureCalls = 0;
    navigator.mediaDevices.enumerateDevices=async()=>[];
    SoundLab.chooseDevice('speakers');
    SoundLab.set({enabled:true,surround:false,clarity:11});
    window.roomOriginalSpeakers=JSON.stringify(SoundLab.status().prefs);
    SoundLab.chooseDevice('headphones');
    SoundLab.set({clarity:33,yaw:23});
    window.roomOriginalPhones=JSON.stringify(SoundLab.status().prefs);
    window.roomDeniedMock = navigator.mediaDevices.getUserMedia = async () => {
      window.roomCaptureCalls++;
      throw new DOMException('blocked in isolation','NotAllowedError');
    };
  });
  await wait(250);
  const unchanged="JSON.stringify([SoundLab.status().prefs,localStorage.getItem('ripple-sound-lab'),localStorage.getItem('ripple-sound-per-device-v1'),localStorage.getItem('ripple-room-profiles-v1')])";
  const snapshot=await e(unchanged);
  await click('.ps-destinations .rc-compact');
  await wait(200);
  await ok('room mounted without microphone','roomCalibration.open && roomCaptureCalls===0 && roomAction.disabled');
  await layout('quick');
  await change('#roomProfile','speakers');
  await wait(260);
  test('choosing a calibration target does not activate or persist a device',snapshot===await e(unchanged));
  await ok('temporary speaker target', 'RoomAudio.describe().staged && SoundLab.status().prefs.device==="headphones"');
  if (!await e('navigator.mediaDevices.getUserMedia===roomDeniedMock')) throw Error('capture mock missing');
  for (const mode of ['quick','pro']) {
    await click('[data-mode="'+mode+'"]');
    await click('#roomConsent');await click('#roomAction');
    await until('roomStatus.textContent.includes("未获麦克风权限") && !RoomAudio.describe().measuring');
    await ok(mode+' denial resets consent and leaves the room graph off',
      'roomAction.disabled && !roomConsent.checked && !RoomAudio.describe().graph.active && !RoomAudio.describe().preview');
    test(mode+' denial keeps both existing device profiles',snapshot===await e(unchanged));
    if (mode==='quick') await snap('permission',140);
  }
  await click('[data-mode="quick"]');
  await e('window.roomBlockedCount=roomCaptureCalls');
  await click('#roomConsent');
  await runJS(()=>{
    navigator.mediaDevices.enumerateDevices=async()=>[
      {kind:'audiooutput',deviceId:'default',groupId:'X',label:'System audio'},
      {kind:'audiooutput',deviceId:'simulated',groupId:'X',label:'蓝牙耳机'}
    ];
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await until('RoomAudio.describe().phones && roomStatus.textContent.includes("耳机")');
  await ok('new headphone endpoint revokes consent before a sweep',
    'roomAction.disabled && roomConsent.disabled && !roomConsent.checked && roomCaptureCalls===roomBlockedCount');
  await snap('headphones',120);
  await runJS(()=>{
    navigator.mediaDevices.enumerateDevices=async()=>[];
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  });
  await until('!RoomAudio.describe().phones && !roomConsent.disabled && roomAction.disabled');
  test('output loss did not alter the two tunings',snapshot===await e(unchanged));
  await runJS(module.exports.simulatedCapture);
  await click('#roomConsent');await click('#roomAction');
  await until('!roomResults.hidden');
  await click('[data-voice="voice"]');
  await ok('temporary preview active while saved tuning stays intact','RoomAudio.describe().graph.active && RoomAudio.describe().staged');
  await e('document.dispatchEvent(new CustomEvent("ripple:selection-changed",{detail:{previousTrack:{id:"fixture"},track:{id:"fixture"}}}))');
  await ok('source change cancels a temporary preview', '!RoomAudio.describe().preview && !RoomAudio.describe().graph.active && roomAction.disabled');
  await click('[data-voice="voice"]');
  await e('ListeningTimer.restore({mode:"time",scope:"music",soft:true,endAt:Date.now()+470})');
  await until('state.sleep.mode==="off" && roomStatus.textContent.includes("睡眠定时")');
  await ok('timer restores the saved listening path', '!RoomAudio.describe().preview && !RoomAudio.describe().graph.active && roomAction.disabled');
  await click('[data-voice="voice"]');
  await e('roomCalibration.close()');await wait(240);
  await ok('native close releases the preview and staged device','!RoomAudio.describe().graph.active && !RoomAudio.describe().preview && !RoomAudio.describe().staged');
  test('native close keeps both pre-existing device tunings',snapshot===await e(unchanged));
  await click('.ps-destinations .rc-compact');
  await change('#roomProfile','speakers');
  await wait(260); await snap('quick',150);
  await click('[data-mode="pro"]');await snap('professional',170);
  await click('#roomConsent');
  await ok('manual confirmation enables measurement','!roomAction.disabled');
  await e('window.roomRuns=0');
  await click('#roomAction');await snap('measuring',35);
  await until("roomAction.textContent==='测量第 2 点'");
  await click('#roomAction');await until("roomAction.textContent==='测量第 3 点'");
  await click('#roomAction');await until("!roomResults.hidden");
  await ok('3 complete positions and preview only','roomRuns===3 && !RoomAudio.describe().enabled && !localStorage.getItem("ripple-room-profiles-v1")');
  for (const id of ['neutral','voice','cinema','live']) {
    await click('[data-voice="'+id+'"]');
    await ok(id+' preview is temporary and available for save',
      'RoomAudio.describe().preview==="'+id+'" && !roomAction.disabled && !RoomAudio.describe().enabled');
  }
  await wait(200);await layout('preview');
  await ok('switch to active preview','RoomAudio.describe().graph.active && !RoomAudio.describe().enabled');
  await snap('live',180);
  await click('[data-voice="dry"]');await ok('true raw bypass','RoomAudio.describe().graph.dry && !RoomAudio.describe().graph.active');
  await click('[data-voice="only"]');await ok('measured corrections alone','!RoomAudio.describe().graph.dry && RoomAudio.describe().graph.active');
  await click('[data-voice="cinema"]');await click('#roomFine summary');
  const widthBefore=await e('roomFine.querySelector("[data-param=width]").value');
  await drag('#roomFine input[data-param=width]',.5,.74);
  test('manual change to proposed width',widthBefore!==await e('roomFine.querySelector("[data-param=width]").value'));
  await snap('fine',160);
  await click('#roomResetVoice');
  test('reset this proposal restores its own defaults',widthBefore===await e('roomFine.querySelector("[data-param=width]").value'));
  await click('#roomFine summary');await click('#roomVerify');
  await ok('verification requires new consent','roomAction.disabled');
  await click('#roomConsent');await click('#roomAction');
  await until("!roomResults.hidden && !roomVerifiedKey.hidden");
  await click('[data-voice="cinema"]');await snap('verification',170);
  await click('#roomBlind');await ok('blind segment ready','!roomComparison.hidden');
  await click('#roomAction');await until('!roomEars.hidden',12000);
  await click('[data-ear-choice="1"]');await click('#roomReplay');await click('#roomReveal');
  await snap('blind',170);
  await click('#roomAction');await click('#roomCalBack');
  await click('[data-voice="live"]');await wait(170);
  test('measurement, verification and blind trial kept both profiles intact',snapshot===await e(unchanged));
  await click('#roomAction');
  await ok('record requires explicit save','RoomAudio.describe().enabled && RoomAudio.describe().current.result.pointCount===3');
  await ok('save activates the original speaker tuning untouched','!RoomAudio.describe().staged && JSON.stringify(SoundLab.status().prefs)===roomOriginalSpeakers');
  await e('SoundLab.set({enabled:true,surround:true,separation:true})');
  await click('[data-voice="live"]');
  await ok('one spatial processor alongside room EQ', 'RoomAudio.describe().graph.active&&document.querySelector("#roomFine [data-param=depth]").disabled&&document.querySelector("#roomFine [data-param=width]").disabled&&!document.querySelector("#roomFine [data-param=amount]").disabled&&roomHearingNote.textContent.includes("声场分层")');
  await e('SoundLab.compare()');
  await click('[data-voice="cinema"]');
  await ok('release room width after restoring original field', '!document.querySelector("#roomFine [data-param=width]").disabled');
  await click('[data-voice="current"]');
  await click('#roomBypass');await ok('one click restores original','!RoomAudio.describe().enabled && !RoomAudio.describe().graph.active');
  await click('#roomUndo');await ok('undo restores saved record','RoomAudio.describe().enabled');
  await click('#roomHistory');await snap('saved',110);
  await click('#roomClose');
  await ok('return focus and clean preview',"!roomCalibration.open && document.activeElement.classList.contains('rc-compact') && !RoomAudio.describe().preview");
  await e("SoundLab.chooseDevice('headphones')");
  await ok('headphones stay isolated','!RoomAudio.describe().enabled && !RoomAudio.describe().graph.active && JSON.stringify(SoundLab.status().prefs)===roomOriginalPhones');
  await theme('dark','frosted');
  await e("SoundLab.open({page:'field'})");
  await wait(280);await snap('entry',120);
  await click('#soundFieldPage .rc-entry');await layout('dark');await snap('dark',130);
  await escape();await ok('Escape closes only room','!roomCalibration.open && soundLab.open');
  await ok('no hardware media requests','roomCaptureCalls===roomBlockedCount && navigator.mediaDevices.getUserMedia===roomDeniedMock');
  await e('RoomAudio.start=roomRealStart; SoundLab.close()');
};

// Reused by the silent viewer walkthrough. Only the captured waveform is simulated.
module.exports.simulatedCapture = function simulatedCapture(step=90) {
  window.roomRealStart=RoomAudio.start;
  window.roomRuns=0;
  window.roomTestCapture = async options => {
    const rate=48000,peak=.022, {chirp,frame}=RoomAcoustics.signal(rate,peak);
    const samples=new Float32Array(frame.total);
    const turn=roomRuns++;
    for(const [k,start] of frame.start.entries()) {
      const offset=start+Math.round(.038*rate)+(k%2?36:0);
      let x1=0,x2=0,y1=0,y2=0;
      const w=2*Math.PI*160/rate, alpha=Math.sin(w)/2.6, a=10**((options.verify?3:8)/40);
      for(let i=0;i<chirp.length;i++){
        const x=chirp[i]*(k%2?.16:.21);
        const y=((1+alpha*a)*x-2*Math.cos(w)*(x1-y1)+(1-alpha*a)*x2-(1-alpha/a)*y2)/(1+alpha/a);
        x2=x1;x1=x;y2=y1;y1=y;
        samples[offset+i]+=y;
        samples[offset+i+576]+=y*(.21+turn*.009);
      }
    }
    for(let n=0;n<5;n++){
      options.progress({fraction:n/5,phase:1+n,level:-20-n*2});
      await new Promise(r=>setTimeout(r,step));
    }
    const point = await new Promise((resolve,reject)=>{
      const worker = new Worker('room-analyse-worker.js');
      worker.onmessage = e=>{worker.terminate();e.data.point ? resolve(e.data.point) : reject(Error(e.data.code));};
      worker.onerror = e=>{worker.terminate();reject(Error(e.message || 'worker error'));};
      worker.postMessage({samples,rate,peak},[samples.buffer]);
    });
    return {point,devices:[],processed:false,input:'test-input',binding:RoomAudio.describe().binding};
  };
  RoomAudio.start = roomTestCapture;
};
