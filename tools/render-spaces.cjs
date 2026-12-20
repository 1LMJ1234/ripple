'use strict';
// electron tools/render-spaces.cjs <scratch-directory> <ffmpeg.exe>
// Without ffmpeg, save just the levels and pairwise differences. No speaker,
// microphone, network service, private library or user profile participates.
const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),out=path.resolve(process.argv[2]||'artifacts/spaces');
const encoder=process.argv[3]&&path.resolve(process.argv[3]);
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
fs.mkdirSync(out,{recursive:true});
app.setPath('userData',path.join(out,'offline-profile'));
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('mute-audio');
const settings={start:24,seconds:18,rate:48000,lead:2};
async function render(device,name,{start,seconds,rate,lead},save){
  const C=window.SoundLabCore;
  const length=(lead+seconds+.125)*rate,first=lead*rate,n=seconds*rate;
  const ctx=new OfflineAudioContext(2,length,rate),input=ctx.createBufferSource(),graph=C.create(ctx);
  input.buffer=window.reference;
  input.connect(graph.input);graph.output.connect(ctx.destination);
  graph.configure({enabled:name!=='dry',surround:true,device,...C.rooms[name]?.field});
  input.start(0,start-lead);
  const out=await ctx.startRendering();
  const {nodes,trimDb}=graph.inspect();graph.dispose();input.disconnect();
  const guard=new window.RipplePeakGuard.PeakGuard(rate);
  const left=new Float32Array(length),right=new Float32Array(length);
  const gain=guard.render(out.getChannelData(0),out.getChannelData(1),left,right);
  const offset=first+guard.delay;
  const pcm=new Int16Array(n*2);
  let peak=0,energy=0,common=0,side=0,difference=0,previousSide=0;
  const envelope=Array(200).fill(0);
  for(let i=0;i<n;i++){
    const edge=Math.min(1,i/(.012*rate),(n-i-1)/(.012*rate));
    const l=left[offset+i]*edge,r=right[offset+i]*edge;
    const power=l*l+r*r;
    if(!Number.isFinite(power)||Math.max(Math.abs(l),Math.abs(r))>=1)throw Error('Bad sample '+i);
    pcm[i*2]=Math.round(32767*l);pcm[i*2+1]=Math.round(32767*r);
    peak=Math.max(peak,Math.abs(l),Math.abs(r));
    energy+=power;
    common+=(l+r)**2;
    side+=(l-r)**2;
    envelope[Math.floor(i*envelope.length/n)]+=power;
    if(window.previous){
      const dl=l-window.previous[2*i]/32767,dr=r-window.previous[2*i+1]/32767;
      difference+=dl*dl+dr*dr;
      previousSide+=(dl-dr)**2;
    }
  }
  if(!(energy>0)||!(side>0))throw Error('Invalid reference');
  const db=ratio=>+(10*Math.log10(Math.max(1e-15,ratio))).toFixed(5);
  const result={name,device,nodes,trimDb,minimumGain:gain,rmsDb:db(energy/(2*n)),peakDb:db(peak*peak),
    correlation:+C.metrics(left.subarray(offset,offset+n),right.subarray(offset,offset+n)).correlation.toFixed(6),
    sideMidDb:db(side/common),deltaDb:window.previous?db(difference/energy):null,sideDeltaDb:window.previous?db(previousSide/side):null,
    envelope:envelope.map(x=>Math.round(1000*Math.sqrt(x*envelope.length/(n*2))))};
  if(name==='dry')window.direct=pcm;
  window.previous=name==='cinema'?window.direct:pcm;
  if(save)result.pcm=new Uint8Array(pcm.buffer);
  return result;
}
async function main(){
  const read=file=>fs.readFileSync(path.join(root,'src',file));
  const core=read('sound-lab-core.js'),guard=read('peak-guard.js'),source=read('assets/audio/tidal-notes.flac');
  const win=new BrowserWindow({show:false,skipTaskbar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
  win.webContents.session.setPermissionRequestHandler((_a,_b,respond)=>respond(false));
  const execute=code=>win.webContents.executeJavaScript(code);
  await win.loadURL('data:text/html;charset=utf-8,<title>Ripple rooms</title>');
  await execute([core,guard,'void 0'].join('\n;\n'));
  const length=await execute('(async()=>{const ctx=new OfflineAudioContext(2,128,48000);window.reference=await ctx.decodeAudioData(Uint8Array.from(atob("'+source.toString('base64')+'"),c=>c.charCodeAt(0)).buffer);return reference.duration})()');
  if(Math.abs(length-54)>.001)throw Error('Wrong built-in track duration');
  const report={...settings,source:sha(source),core:sha(core),guard:sha(guard),stems:{}};
  const options={windowsHide:true,maxBuffer:16*1024*1024};
  const args=list=>['-nostdin','-hide_banner','-loglevel','error',...list];
  for(const device of ['neutral','headphones','speakers']){
    for(const name of device==='neutral'?['dry']:['natural','stage','cinema']){
      const id=name==='dry'?name:device+'-'+name;
      const call=JSON.stringify([device,name,settings,!!encoder]);
      const {pcm,...result}=await execute('('+render.toString()+')(...'+call+')');
      if(encoder){
        const bytes=Buffer.from(pcm);
        if(bytes.length!==settings.seconds*settings.rate*4)throw Error('Incomplete render');
        const filename=id+'.flac',file=path.join(out,filename);
        execFileSync(encoder,args(['-y','-f','s16le','-ar','48000','-ac','2','-i','pipe:0','-c:a','flac','-compression_level','8','-bitexact',file]),{...options,input:bytes});
        const back=execFileSync(encoder,args(['-i',file,'-acodec','pcm_s16le','-f','s16le','pipe:1']),options);
        if(!back.equals(bytes))throw Error('Lossless roundtrip failed for '+id);
        Object.assign(result,{file:filename,flac:sha(fs.readFileSync(file)),pcm:sha(bytes)});
      }
      report.stems[id]=result;
    }
  }
  win.destroy();
  fs.writeFileSync(path.join(out,'rooms.json'),JSON.stringify(report,null,2)+'\n');
}
app.whenReady().then(main).then(()=>app.exit(0)).catch(e=>{
  fs.writeFileSync(path.join(out,'render-failure.log'),String(e.stack||e));app.exit(1);
});
