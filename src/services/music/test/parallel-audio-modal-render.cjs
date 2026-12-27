'use strict';
// The production correction graph runs on a silent OfflineAudioContext.
// Suspend at exact edits so Chromium applies the live automation ramps.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root,'work','parallel-audio-79','round2','transport');
if (!process.versions.electron) {
  fs.mkdirSync(work,{recursive:true});
  const dir = fs.mkdtempSync(path.join(work,'modal-'));
  const env = {...process.env,TEMP:dir,TMP:dir,TMPDIR:dir,LOCALAPPDATA:dir,APPDATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+dir,'--mute-audio','--disable-background-networking',__filename],
    {cwd:root,env,windowsHide:true,stdio:'inherit',timeout:45000});
  if (child.error) throw child.error;
  process.exitCode=child.status ?? 1;
} else {
  const {app,BrowserWindow,session}=require('electron');
  const dir=process.env.TEMP;
  assert.equal(path.dirname(dir),work);
  app.setPath('userData',dir); app.setPath('sessionData',dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('parallel-audio-modal');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_wc,_permission,done)=>done(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,cb)=>cb({cancel:true}));
    const win=new BrowserWindow({show:false,webPreferences:{session:isolated,backgroundThrottling:false,sandbox:true}});
    win.webContents.setAudioMuted(true);
    await win.loadURL('data:text/html,<title>Offline modal correction</title>');
    const load=name=>fs.readFileSync(path.join(root,'src',name+'.js'),'utf8');
    for(const name of ['room-acoustics','room-correction']) await win.webContents.executeJavaScript(load(name));
    const report=await win.webContents.executeJavaScript('('+render.toString()+')()');
    console.log(JSON.stringify(report,null,2));
    for(const r of report) {
      assert.ok(r.maxDbError<.035,'end-state transfer error '+r.rate);
      assert.ok(r.midLeak<1e-6,'a centred signal acquired lateral energy');
      assert.ok(r.maxStep<.025 && r.peak<=.23,'discontinuity or overshoot');
      assert.deepEqual(r.slotCounts.length,1);
      assert.ok(r.cleared<.0001 && r.zero<.0001 && r.bypass<.0001,'retained filter state');
      assert.ok(Math.abs(r.atOne[0]+6)<.03 && Math.abs(r.atTwo[1]+4)<.12);
      assert.ok(r.rawMatched && r.saved && r.afterDispose===0);
    }
    app.exit(0);
  }).catch(err=>{console.error(err);app.exit(1);});
}
async function render(){
  const A=RoomAcoustics,C=RoomCorrection;
  const round=x=>Math.round(x*1e6)/1e6;
  const frequencies=[80,200,1600], amp=.065;
  const modes=[{frequency:80,q:8,db:-6},{frequency:200,q:6,db:-4}];
  const out=[];
  for(const rate of [44100,48000,96000]){
    const flat={pointCount:3,rate,correction:A.frequencies.map(()=>0),trim:[0,0],delay:[0,0]};
    const plan=(n,amount=100,profile={})=>C.plan({...flat,resonances:modes.slice(0,n)},{amount,...profile});
    const one=plan(1),both=plan(2),none=plan(0),off=plan(2,0),half=plan(2,50);
    const moved=C.plan({...flat,resonances:[{frequency:280,db:-5,q:9}]},{amount:100});
    const voice=plan(2,100,A.recipes.voice),cinema=plan(2,100,A.recipes.cinema);
    const cases=[
      ['flat',none], ['one',one], ['both',both], ['clear',none], ['bothAgain',both],
      ['zero',off], ['half',half], ['full',both], ['voice',voice], ['cinema',cinema],
      ['moved',moved], ['only',both], ['reference',both], ['exitReference',both],
      ['raw',null], ['bypass',null], ['restore',both], ['end',none]
    ];
    const step=.6, c=new OfflineAudioContext(2,Math.round(rate*step*cases.length),rate);
    const live=new Proxy(c,{get(target,key){
      if(key==='startRendering')return;
      const value=Reflect.get(target,key,target);
      return typeof value==='function'?value.bind(target):value;
    }});
    const graph=C.create(live), input=c.createBuffer(2,c.length,rate), raw=c.createBuffer(2,c.length,rate);
    const samples=input.getChannelData(0), original=raw.getChannelData(0);
    for(let i=0;i<c.length;i++){
      const p=2*Math.PI*i/rate;
      samples[i]=amp*(Math.cos(p*80)+Math.cos(p*200)+Math.cos(p*1600));
      original[i]=.15*Math.cos(p*800);
    }
    input.copyToChannel(samples,1);raw.copyToChannel(original,1);
    for(const [buffer,node] of [[input,graph.input],[raw,graph.raw]]){
      const source=c.createBufferSource();
      source.buffer=buffer;source.connect(node);source.start();
    }
    graph.output.connect(c.destination);
    const sizes=new Set();
    function apply([id,p]){
      if(id==='reference')graph.reference('original');
      else if(id==='exitReference')graph.reference();
      else graph.configure(p,id==='raw');
      const status=graph.inspect();
      if(status.active)sizes.add(status.nodes);
      return status;
    }
    const statuses=[apply(cases[0])],waits=cases.slice(1).map((_,i)=>c.suspend(step*(i+1)));
    const rendering=c.startRendering();
    for(const [i,wait] of waits.entries()){
      await wait;statuses.push(apply(cases[i+1]));await c.resume();
    }
    const result=await rendering;
    const l=result.getChannelData(0),r=result.getChannelData(1);
    const measure=(sample,f)=>{
      let x=0,y=0;
      const len=rate/4;
      for(let i=0;i<len;i++){
        const phase=2*Math.PI*f*i/rate;
        x+=sample[i]*Math.cos(phase);y+=sample[i]*Math.sin(phase);
      }
      return Math.hypot(x,y)*2/len;
    };
    let midLeak=0,maxStep=0,peak=0,maxDbError=0;
    for(let i=1;i<l.length;i++){
      midLeak=Math.max(midLeak,Math.abs(l[i]-r[i]));
      maxStep=Math.max(maxStep,Math.abs(l[i]-l[i-1]));
      peak=Math.max(peak,Math.abs(l[i]));
    }
    const readings={},residual={};
    let rawMatched=true;
    for(const [i,[id,plan]] of cases.entries()) {
      const from=Math.round((step*i+.32)*rate), x=l.subarray(from,from+rate/4);
      if(id==='raw'||id==='reference') {
        const gain=measure(x,800)/.15;
        rawMatched &&= Math.abs(gain-statuses[i].rawLevel)<.0005 && frequencies.every(f=>measure(x,f)<.00001);
        continue;
      }
      const db=frequencies.map(f=>20*Math.log10(measure(x,f)/amp));
      for(const [k,f] of frequencies.entries()){
        const desired=plan ? plan.filters.reduce((v,b)=>v+A.filterDb(rate,f,b),-plan.reserve) : 0;
        maxDbError=Math.max(maxDbError,Math.abs(db[k]-desired));
      }
      readings[id]=db.map(round);
      residual[id]=round(x.reduce((v,s,k)=>Math.max(v,Math.abs(s-samples[from+k])),0));
    }
    const saved=statuses.at(-1).rawLevel===1 && statuses.at(-1).treatedLevel===1;
    graph.dispose();
    out.push({rate,slotCounts:[...sizes],midLeak:round(midLeak),maxStep:round(maxStep),peak:round(peak),
      maxDbError:round(maxDbError),atOne:readings.one,atTwo:readings.both,atHalf:readings.half,
      cleared:residual.clear,zero:residual.zero,bypass:residual.bypass,restored:readings.restore,
      rawMatched,saved,afterDispose:graph.inspect().nodes});
  }
  return out;
}
