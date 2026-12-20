'use strict';

// Usage: electron tools/render-sound-comparison.cjs <8.100.56 sound-lab-core.js> <output> <ffmpeg.exe>
// No speaker / microphone access. All stems come from the same lossless local source.
// Only the exact, previously released core is accepted as the baseline.
const {app,BrowserWindow}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const root=path.join(__dirname,'..');
const [baseline,output,encoder]=process.argv.slice(2);
const out=path.resolve(output||'artifacts/sound-comparison');
const rate=48000,start=24,seconds=18,pre=2;
fs.mkdirSync(out,{recursive:true});
app.setPath('userData',path.join(out,'comparison-profile'));
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-background-networking');

async function render(edition,device,cue,duration,before,sr){
  const C=edition==='old'?window.previousCore:window.SoundLabCore;
  const length=(duration+before+.25)*sr;
  const ctx=new OfflineAudioContext(2,length,sr);
  const src=ctx.createBufferSource();
  const graph=edition==='dry'?null:C.create(ctx);
  src.buffer=window.reference;
  if(graph){
    src.connect(graph.input);graph.output.connect(ctx.destination);
    graph.configure({enabled:true,...C.preset('cinema'),device});
  }else src.connect(ctx.destination);
  src.start(0,cue-before);
  const rendered=await ctx.startRendering();
  const input=[rendered.getChannelData(0),rendered.getChannelData(1)];
  let channels=input,offset=before*sr,minimumGain=1;
  if(edition==='new'){
    const guard=new window.RipplePeakGuard.PeakGuard(sr);
    channels=[new Float32Array(length),new Float32Array(length)];
    minimumGain=guard.render(input[0],input[1],channels[0],channels[1]);
    offset+=guard.delay;
  }
  graph?.dispose();
  const n=duration*sr;
  const pcm=new Int16Array(2*n);
  const envelope=new Array(180).fill(0);
  let power=0,peak=0;
  for(let i=0;i<n;i++){
    const edge=Math.min(1,i/(.012*sr),(n-i-1)/(.012*sr));
    const at=Math.floor(envelope.length*i/n);
    for(let channel=0;channel<2;channel++){
      const x=channels[channel][i+offset]*edge;
      if(!Number.isFinite(x)||Math.abs(x)>=1)throw Error('Invalid output at '+i);
      power+=x*x;
      peak=Math.max(peak,Math.abs(x));
      envelope[at]+=x*x;
      pcm[i*2+channel]=Math.round(x*32767);
    }
  }
  if(peak<.01)throw Error('Empty stem');
  const rms=Math.sqrt(power/(2*n));
  const db=x=>Number((20*Math.log10(x)).toFixed(3));
  return {edition,device,seconds:duration,peakDb:db(peak),rmsDb:db(rms),minimumGain,
    envelope:envelope.map(v=>Math.round(1000*Math.sqrt(v*envelope.length/(2*n)))),
    pcm:new Uint8Array(pcm.buffer)};
}

// The same input feeds both settings. This is a digital centre-signal
// measurement across seven tones, not a headphone or room measurement.
async function measure(edition,device,sr){
  const C=edition==='old'?window.previousCore:window.SoundLabCore;
  const ctx=new OfflineAudioContext(2,sr*2,sr),src=ctx.createBufferSource(),graph=C.create(ctx);
  const hz=[63,250,500,1000,2000,4000,8000],input=ctx.createBuffer(2,sr*2,sr);
  const left=input.getChannelData(0),right=input.getChannelData(1);
  const tone=(i,f)=>.2*Math.sin(2*Math.PI*f*i/sr);
  for(let i=0;i<sr;i++){
    left[i]=right[i]=i<sr*.8?tone(i,hz[Math.min(6,Math.floor(i/5400))])
      :tone(i,370)+tone(i,740)+tone(i,1480);
  }
  src.buffer=input;src.connect(graph.input);graph.output.connect(ctx.destination);
  const preset=C.preset('cinema');
  graph.configure({enabled:true,...preset,device});
  src.start();
  const out=await ctx.startRendering();
  const a=out.getChannelData(0),b=out.getChannelData(1);
  function diff(start,end){
    let before=0,after=0;
    for(let i=start;i<end;i++){
      before+=left[i]*left[i]+right[i]*right[i];
      after+=a[i]*a[i]+b[i]*b[i];
    }
    if(!(after>0))throw Error('Silent reference');
    return Number((10*Math.log10(after/before)).toFixed(2));
  }
  const info={hz,db:hz.map((_,i)=>diff(i*5400+2600,i*5400+5370)),harmonic:diff(41200,47800)};
  graph.dispose();
  return info;
}

async function main(){
  if(!baseline||!encoder)throw Error('Expected baseline and ffmpeg arguments');
  const previous=fs.readFileSync(path.resolve(baseline));
  if(hash(previous)!=='a747755d9e85c0ae98be8438662e2d7cf0099a29439d03fd9e2ad7baa793f996')throw Error('Unverified baseline');
  const core=fs.readFileSync(path.join(root,'src/sound-lab-core.js'));
  const limiter=fs.readFileSync(path.join(root,'src/peak-guard.js'));
  const source=fs.readFileSync(path.join(root,'src/assets/audio/tidal-notes.flac'));
  const win=new BrowserWindow({show:false,skipTaskbar:true,webPreferences:{backgroundThrottling:false,contextIsolation:true,sandbox:true,nodeIntegration:false}});
  win.webContents.session.setPermissionRequestHandler((_a,_b,respond)=>respond(false));
  const execute=code=>win.webContents.executeJavaScript(code);
  await win.loadURL('data:text/html;charset=utf-8,<title>Offline audio comparison</title>');
  await execute([previous,'window.previousCore=window.SoundLabCore',core,limiter,'void 0'].join('\n;\n'));
  const duration=await execute('(async()=>{const context=new OfflineAudioContext(2,128,48000);window.reference=await context.decodeAudioData(Uint8Array.from(atob("'+source.toString('base64')+'"),x=>x.charCodeAt(0)).buffer);return window.reference.duration})()');
  if(Math.abs(duration-54)>.001)throw Error('Source duration changed');
  const settings={start,seconds,rate,pre,source:hash(source),previous:hash(previous),core:hash(core),limiter:hash(limiter),stems:{}};
  const run=args=>['-nostdin','-hide_banner','-loglevel','error',...args];
  const opts={windowsHide:true,maxBuffer:16*1024*1024};
  for(const edition of ['dry','old','new']){
    for(const device of edition==='dry'?['none']:['headphones','speakers']){
      const args=JSON.stringify([edition,device,start,seconds,pre,rate]);
      const {pcm,...info}=await execute('('+render.toString()+')(...'+args+')');
      const audio=Buffer.from(pcm);
      if(audio.length!==seconds*rate*4)throw Error('Missing samples');
      const key=edition==='dry'?'dry':edition+'-'+device;
      const file=path.join(out,key+'.flac');
      execFileSync(encoder,run(['-y','-f','s16le','-ar',String(rate),'-ac','2','-i','pipe:0','-c:a','flac','-compression_level','8','-bitexact',file]),{...opts,input:audio});
      const check=execFileSync(encoder,run(['-i',file,'-acodec','pcm_s16le','-f','s16le','pipe:1']),opts);
      if(!check.equals(audio))throw Error('PCM round trip mismatch');
      if(edition!=='dry'){
        const pair=JSON.stringify([edition,device,rate]);
        info.measurement=await execute('('+measure.toString()+')(...'+pair+')');
      }
      settings.stems[key]={...info,file:key+'.flac',sha:hash(fs.readFileSync(file)),pcm:hash(audio)};
    }
  }
  win.destroy();
  fs.writeFileSync(path.join(out,'comparison.json'),JSON.stringify(settings,null,2)+'\n');
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{
  fs.writeFileSync(path.join(out,'error.txt'),e.stack||String(e));
  app.exit(1);
});
