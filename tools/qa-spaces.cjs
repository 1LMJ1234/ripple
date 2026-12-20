'use strict';
// electron tools/qa-spaces.cjs <local-listening-page> <output>
// Use the same Chromium decoder as the app. Monitor the mixed output before
// the muted system sink, and reject any request that leaves this local file.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const page=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
fs.mkdirSync(out,{recursive:true});
app.setPath('userData',path.join(out,'listener-profile'));
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('force-device-scale-factor','1');
const report={checks:[],errors:[],external:[],layout:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function assert(ok,msg){if(!ok)throw Error(msg);report.checks.push(msg);}
async function run(){
  const win=new BrowserWindow({width:1100,height:760,useContentSize:true,show:false,skipTaskbar:true,webPreferences:{
    contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
  const c=win.webContents;
  c.session.setPermissionRequestHandler((_w,_p,respond)=>respond(false));
  c.session.webRequest.onBeforeRequest((request,cb)=>{
    const allowed=request.url===pathToFileURL(page).href||request.url.startsWith('data:');
    if(!allowed)report.external.push(request.url.slice(0,80));
    cb({cancel:!allowed});
  });
  c.on('console-message',(_,details)=>{if(details.level==='error')report.errors.push(details.message.slice(0,150));});
  const ev=expr=>c.executeJavaScript(expr,true);
  async function shot(width,height,name){
    win.setContentSize(width,height);await wait(320);
    const info=await ev(`(()=>{
      const r=s=>document.querySelector(s).getBoundingClientRect();
      return {w:innerWidth,h:innerHeight,overflow:document.body.scrollWidth-innerWidth,
        panel:r('.pane').height,art:r('#artwork').width,buttons:[...document.querySelectorAll('.mixes button')].map(el=>el.getBoundingClientRect().width)};
    })()`);
    report.layout.push(info);
    assert(info.overflow<=1&&info.art>120&&Math.min(...info.buttons)>44,'fits viewport '+width);
    const image=await c.capturePage();fs.writeFileSync(path.join(out,name+'.png'),image.toPNG());
  }
  await win.loadFile(page);
  await ev(`(()=>{
    window.testLog={starts:[],gains:[],meters:[],sources:[],ctx:null};
    const original=AudioContext;
    window.AudioContext=class extends original{
      constructor(...args){super(...args);testLog.ctx=this;}
      createGain(){const g=super.createGain();
        if(!testLog.gains.length){const a=this.createAnalyser();a.fftSize=2048;g.connect(a);testLog.meters.push(a);}
        testLog.gains.push(g);return g;}
      createBufferSource(){
        const s=super.createBufferSource(),start=s.start.bind(s);testLog.sources.push(s);
        s.start=(...a)=>{testLog.starts.push(a);return start(...a);};return s;
      }
    };
  })()`);
  await shot(1100,760,'start');
  const click=s=>ev('document.querySelector('+JSON.stringify(s)+').click()');
  await click('#play');
  for(let i=0;i<100&&!await ev('document.body.classList.contains("moving")');i++)await wait(60);
  const read=()=>ev(`(()=>{
    const live=testLog.gains.slice(-7).map(g=>g.gain.value);
    const a=testLog.meters[0],fft=new Uint8Array(1024);a?.getByteFrequencyData(fft);
    const running=document.body.classList.contains('moving'),[start=0,offset=0]=testLog.starts.at(-1)||[];
    const displayed=Number(document.getElementById('seek').value);
    return {loud:Math.max(...fft),gains:live,index:live.findIndex(v=>v>.5),selected:document.querySelector('.mixes [aria-pressed=true]').innerText,
      displayed,t:running?(testLog.ctx.currentTime-start+offset)%18:displayed,sources:testLog.starts.length,running};
  })()`);
  await wait(440);
  report.first=await read();
  assert(report.first.running&&report.first.loud>10,'decodes non-silent music offline');
  assert(await ev('testLog.starts.length===7&&testLog.starts.every(a=>a[0]===testLog.starts[0][0]&&a[1]===0)&&testLog.sources.every(s=>s.buffer.numberOfChannels===2&&s.buffer.duration===18&&s.loop)'),'seven aligned stereo sources start on one clock');
  let last=report.first.t;
  for(const device of ['headphones','speakers']){
    await click('[data-device='+device+']');
    for(let i=0;i<4;i++){
      await click('[data-mix="'+i+'"]');await wait(115);
      const current=await read();
      (report.changes??=[]).push(current);
      assert(current.index===(i&&device==='speakers'?i+3:i)&&current.gains.every(v=>v>=0&&v<=1)&&current.gains.filter(v=>v>.0001).length===1&&current.sources===7&&current.t>last&&current.loud>8,device+' '+i+' changes without restarting or raising gain');
      last=current.t;
    }
  }
  await shot(920,700,'speaker');
  await click('#blind');
  await click('[data-mix="2"]');await wait(150);
  const secret=await read();
  assert(secret.selected==='B'&&secret.index>=4,'blind B is a real room');
  await shot(390,824,'blind');
  await click('#blind');await wait(130);
  const revealed=await read();
  assert(revealed.index===secret.index&&revealed.selected!=='B'&&revealed.t>secret.t,'reveal preserves both sound and position');
  await ev("const scrub=document.getElementById('seek');scrub.value=17.65;scrub.dispatchEvent(new Event('input'));true");
  await wait(620);
  const loop=await read();
  assert(loop.sources===14&&loop.loud>5&&loop.t<1,'seek and repeat stay aligned');
  await click('#play');await wait(185);
  const stopped=await read();await wait(180);
  assert(!stopped.running&&stopped.t===(await read()).t,'pause holds exact time');
  await click('#equal');await click('#play');await wait(240);
  const resumed=await read();
  assert(resumed.running&&resumed.gains[resumed.index]===1&&resumed.t>stopped.t,'resume at unadjusted mix');
  await click('#play');
  assert(!report.errors.length&&!report.external.length,'no page errors or off-device requests');
  win.destroy();
}
app.whenReady().then(run).then(()=>{report.ok=true;}).catch(e=>{report.error=String(e.stack||e);}).finally(()=>{
  fs.writeFileSync(path.join(out,'listen-check.json'),JSON.stringify(report,null,2)+'\n');app.exit(report.ok?0:1);
});
