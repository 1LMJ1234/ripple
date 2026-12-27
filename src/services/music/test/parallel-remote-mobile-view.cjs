'use strict';
// Run with node. Use the real handset document in a hidden Chromium viewport.
// All snapshots, touch gestures and lifecycle events are generated offline.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const src = path.resolve(__dirname, '../../..');
const root = path.dirname(src);
if (!process.versions.electron) {
  const parent = path.join(root, 'work', 'parallel-remote-79', 'mobile');
  fs.mkdirSync(parent, { recursive: true });
  const out = fs.mkdtempSync(path.join(parent, 'view-'));
  const profile = path.join(out, 'profile');
  fs.mkdirSync(profile);
  console.log(out);
  const env = { ...process.env, TEMP:profile, TMP:profile, TMPDIR:profile, APPDATA:profile, LOCALAPPDATA:profile };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'), [
    '--user-data-dir='+profile, '--mute-audio', '--disable-background-networking',
    '--force-device-scale-factor=1', __filename
  ], { env, cwd:root, stdio:'inherit', windowsHide:true, timeout:120000 });
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const { app } = require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData', process.env.TEMP);
  app.setPath('sessionData', process.env.TEMP);
  app.whenReady().then(testPage).then(()=>app.exit(0)).catch(err=>{console.error(err);app.exit(1);});
}

function mock() {
  const sample = {
    title:'星河以西', artist:'蓝湾电台', album:'灯塔', selection:'first', position:75,
    duration:240, rate:1, volume:32, clockRunning:false, playing:false, muted:true,
    palette:{resolvedTheme:'light', material:'liquid', design:'glass'}
  };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 100;
  const ctx = canvas.getContext('2d');
  const sky = ctx.createLinearGradient(0,0,0,100);
  sky.addColorStop(0,'#063962');sky.addColorStop(1,'#f7b072');
  ctx.fillStyle=sky;ctx.fillRect(0,0,100,100);
  ctx.fillStyle='#fff1a3';ctx.beginPath();ctx.arc(60,45,16,0,2*Math.PI);ctx.fill();
  ctx.fillStyle='#0b525d';ctx.fillRect(0,59,100,41);
  const shared = {
    cover:canvas.toDataURL('image/jpeg'), lyric:'潮汐在脚下升起，灯塔还亮着',
    queue:Array.from({length:16}, (_,index)=>({key:'2-'+index,title:'远航 · '+(index+1),artist:'蓝湾电台'}))
  };
  const api = window.api = { sample, shared, state:{...sample}, reads:0, calls:[], status:200 };
  window.EventSource = class {
    constructor(url){api.events=this;this.url=url;}
    close(){if(api.events===this)api.events=null;}
  };
  api.send = data=>api.events?.onmessage({data});
  window.fetch = async (url,options={})=>{
    if (url.startsWith('/api/state?')) {
      api.reads++;api.stateURL=url;
      if(api.stalled)return new Promise(()=>{});
      const body = JSON.stringify(api.state);
      if(api.hold)await new Promise(resolve=>{api.release=resolve;api.hold=false;});
      return new Response(body,{status:api.status});
    }
    if (!url.startsWith('/api/cmd?')) throw Error('Unexpected request');
    api.commandURL=url;
    const cmd=JSON.parse(options.body);
    api.calls.push(cmd);
    if(api.holdCommand){
      await new Promise(resolve=>{api.releaseCommand=resolve;api.holdCommand=false;});
      return new Response('{}',{status:503});
    }
    if(cmd.action==='volume')api.state.volume=cmd.value;
    if(cmd.action==='seek')api.state.position=cmd.value;
    if(cmd.action==='pick')return new Response('{}',{status:403});
    return new Response('{}',{status:200});
  };
}

async function testPage() {
  const { BrowserWindow, session } = require('electron');
  const out = path.dirname(process.env.TEMP);
  const isolated = session.fromPartition('parallel-remote-mobile-view');
  isolated.setPermissionCheckHandler(()=>false);
  isolated.setPermissionRequestHandler((_wc,_p,cb)=>cb(false));
  isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_d,cb)=>cb({cancel:true}));
  const win = new BrowserWindow({show:false,frame:false,width:390,height:844,
    webPreferences:{session:isolated,backgroundThrottling:false,sandbox:true,nodeIntegration:false,contextIsolation:true}});
  const wc = win.webContents;
  const failures=[], log=[];
  console.log('Creating viewport');
  await win.loadURL('about:blank');
  wc.debugger.attach('1.3');
  const run=(method,params)=>wc.debugger.sendCommand(method,params);
  const js=code=>wc.executeJavaScript(code).catch(err=>{console.error('Execution failed:',code);throw err;});
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const change=async code=>{await js(code+';void 0');await wait(100);};
  const view=async (width,height)=>{
    win.setContentSize(width,height);
    await run('Emulation.setDeviceMetricsOverride',{width,height,mobile:true,deviceScaleFactor:1});
    await wait(100);
  };
  const snap=async name=>{
    await wc.capturePage();
    await wait(100);
    const shot=await wc.capturePage();
    assert(!shot.isEmpty());
    fs.writeFileSync(path.join(out,name+'.png'),shot.toPNG());
  };
  const check=(name,ok,detail)=>{
    if(!ok)failures.push(name);
    log.push({name,ok,detail});
    console.log(ok?'PASS':'FAIL',name,detail===undefined?'':JSON.stringify(detail));
  };
  const measures=async (width,height)=>{
    await view(width,height);
    const m=await js(`(()=>{
      const box=id=>document.getElementById(id).getBoundingClientRect();
      return {width:innerWidth,height:innerHeight,pageWidth:document.documentElement.scrollWidth,
        pageHeight:document.documentElement.scrollHeight,toggleY:Math.round(box('toggle').top),
        bottom:Math.round(box('queue').bottom),seek:box('seek').height,volume:box('volume').height};
    })()`);
    check('controls in view '+width+'x'+height, m.width===width && m.height===height &&
      m.pageWidth===width && m.pageHeight===height && m.bottom<=height && m.bottom>0 && m.seek>=44 && m.volume>=44,m);
    await snap('shared-'+width+'x'+height);
  };
  const touch=async (type,id,ratio)=>{
    const points=id?[await js(`(()=>{
      const b=document.getElementById("${id}").getBoundingClientRect();
      return {x:b.left+b.width*${ratio},y:b.top+b.height/2};
    })()`)]:[];
    await run('Input.dispatchTouchEvent',{type,touchPoints:points});
    await wait(80);
  };
  await run('Page.enable');
  await run('Runtime.enable');
  wc.debugger.on('message',(_event,method,params)=>{
    if(method==='Runtime.exceptionThrown'){failures.push(params.exceptionDetails.text);console.error(params.exceptionDetails.exception?.description);}
  });
  await run('Page.addScriptToEvaluateOnNewDocument',{source:'('+mock.toString()+')()'});
  await run('Emulation.setTouchEmulationEnabled',{enabled:true});
  const load=async ()=>{
    await win.loadFile(path.join(src,'remote-page.html'),{hash:'tk=abcdef0123456789'});
    await wait(180);
  };
  console.log('Loading page');
  await load();
  console.log('Measuring controls');
  await view(390,844);
  check('no sharing initially',await js('art.hidden && line.hidden && queue.hidden && !tracks.childElementCount'));
  await snap('initial');
  await change("Object.assign(api.state,api.shared);api.send('refresh')");
  await snap('shared');
  await change(`Object.assign(api.state,{title:'窗外是海岸线与远方的灯塔'.repeat(12),artist:'海湾音乐工作室'.repeat(16),
    album:'时光里的航线'.repeat(20),lyric:'浪花一层层漫过沙滩，长风吹过山谷。'.repeat(32).slice(0,500)});api.send('refresh')`);
  await measures(320,568);
  await change("line.scrollTop=28;api.send('refresh')");
  check('same lyric preserves scroll',await js("line.scrollTop>0"));
  await change("api.state.lyric='远处亮起了灯火';api.send('refresh')");
  check('new lyric starts at top',await js("line.scrollTop===0 && line.textContent===api.state.lyric"));
  await change("api.state.lyric='浪花一层层漫过沙滩，长风吹过山谷。'.repeat(32).slice(0,500);api.send('refresh')");
  await change("queue.querySelector('summary').click()");
  await wait(350);
  check('bounded queue with all entries',await js("queue.open && tracks.childElementCount===16 && tracks.scrollHeight>tracks.clientHeight && document.documentElement.scrollWidth===320"));
  await snap('queue-320x568');
  await change("queue.open=false;scrollTo(0,0)");
  await measures(360,740);
  await measures(430,760);
  await measures(390,844);
  await measures(667,375);
  await view(390,844);
  await change("api.state={...api.sample,...api.shared};api.send('refresh')");
  await touch('touchStart','seek',.31);
  await touch('touchMove','seek',.8);
  const seek=await js('seek.value');
  await change("api.state.position=8;api.send('refresh')");
  check('seek preview survives refresh',Number(seek)>700 && await js('seek.value==='+JSON.stringify(seek)+' && !api.calls.length'),seek);
  await touch('touchEnd');
  check('one seek on release',await js("api.calls.length===1 && api.calls[0].action==='seek' && api.calls[0].selection==='first' && api.calls[0].value>175"),await js('api.calls'));
  await touch('touchStart','volume',.32);
  await touch('touchMove','volume',.72);
  const volume=await js('volume.value');
  await change("api.state.volume=15;api.send('refresh')");
  check('volume preview survives refresh',Number(volume)>64 && await js('volume.value==='+JSON.stringify(volume)+' && api.calls.length===1'),volume);
  await touch('touchEnd');
  check('one volume on release',await js("api.calls.length===2 && api.calls[1].action==='volume' && api.calls[1].value>64"),await js('api.calls'));
  await change("api.calls=[];api.state.volume=38;api.send('refresh')");
  await touch('touchStart','volume',.4);
  await touch('touchMove','volume',.8);
  await touch('touchCancel');
  await change("volume.dispatchEvent(new Event('change'))");
  check('cancel rejects late volume commit',await js("volume.value==='38' && !api.calls.length"),await js('api.calls'));
  await touch('touchStart','seek',.35);
  await touch('touchMove','seek',.72);
  await change("api.calls=[];api.state.selection='second';api.state.position=10;api.send('clear')");
  await touch('touchEnd');
  check('gesture cannot seek next song',await js("!api.calls.length && cur.textContent==='00:10'"));
  await change("api.hold=true;api.send('refresh');api.initialReads=api.reads;api.state.artist='新状态';for(let i=0;i<12;i++)api.send('refresh')");
  check('refresh burst does not abort a slow response',await js("api.reads===api.initialReads"));
  const merged=await js(`(async()=>{
    api.release();
    const end=performance.now()+450;
    while(performance.now()<end&&!artist.textContent.includes('新状态'))await new Promise(resolve=>setTimeout(resolve,8));
    return {reads:api.reads-api.initialReads,updated:artist.textContent.includes('新状态')};
  })()`);
  check('one queued read after burst',merged.reads===1 && merged.updated,merged);
  await change("api.hold=true;api.send('refresh')");
  await change("delete api.state.cover;api.send('revoke')");
  await change("api.release()");
  check('stale response cannot restore withdrawn cover',await js("!art.hasAttribute('src') && art.hidden && !line.hidden && !queue.hidden"));
  await change("api.state.cover=api.shared.cover;delete api.state.lyric;api.send('revoke')");
  check('lyrics withdrawn independently',await js("!art.hidden && line.hidden && !line.textContent && !queue.hidden"));
  await run('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await change("queue.open=true");
  await wait(400);
  await snap('queue');
  await change("api.hold=true;delete api.state.cover;api.send('revoke')");
  check('shares scrubbed before reauthorization',await js("!tracks.childElementCount && queue.hidden && !queue.open && !art.hasAttribute('src')"));
  await change("api.release()");
  check('unrelated withdrawal preserves queue disclosure only after fresh grant',await js("queue.open && !queue.hidden && tracks.childElementCount===16"));
  await change("tracks.firstElementChild.click()");
  check('stale pick retains playback control',await js("!next.disabled && !msg.hidden && !msg.textContent.includes('扫码')"));
  await change("api.state={private:true,playing:true,muted:true,volume:38};api.send('clear')");
  const scrubbed="!art.hasAttribute('src') && !line.textContent && !tracks.childElementCount && queue.hidden && !queue.open && seek.disabled && seek.value==='0' && !artist.textContent";
  check('private: scrubbed with basic control',await js(scrubbed+" && !next.disabled && document.getElementById('title').textContent==='私密听歌'"));
  await snap('private');
  await change("api.state={...api.sample,...api.shared};api.send('clear')");
  await change("api.hold=true;api.send('refresh');dispatchEvent(new PageTransitionEvent('pagehide'));api.release()");
  check('pagehide discards stale snapshots',await js(scrubbed+" && next.disabled && !api.events"));
  await change("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))");
  check('restored page reauthorizes',await js("api.events && !next.disabled && !art.hidden && !line.hidden"));
  await change("api.stalled=true;dispatchEvent(new Event('offline'));volume.value='78';volume.dispatchEvent(new Event('change'))");
  check('offline blocks stray commands',await js(scrubbed+" && next.disabled && !api.calls.some(c=>c.action==='volume')"));
  await snap('offline');
  await change("api.stalled=false;dispatchEvent(new Event('online'))");
  check('immediate online recovery',await js("!next.disabled && !art.hidden && !line.hidden"));
  await change("api.holdCommand=true;next.click();api.hold=true;api.send('refresh');api.send('closed');api.releaseCommand();api.release()");
  check('late failures do not replace disconnect notice',await js("msg.textContent.includes('扫码') && retry.hidden"));
  check('terminal disconnect resets all controls',await js(scrubbed+" && volume.value==='0' && mute.getAttribute('aria-pressed')==='false' && next.disabled && !api.events"));
  await snap('closed');
  await win.loadURL('about:blank');
  await load();
  await change("api.status=403;api.send('refresh')");
  const reads=await js('api.reads');
  await wait(1300);
  check('expired link stops events and polling',await js(scrubbed+' && next.disabled && !api.events && api.reads==='+reads),await js('[api.reads,!!api.events]'));
  await change("api.status=200;api.state={...api.sample,...api.shared};location.hash='tk=1400000000000001'");
  check('new fragment revives expired page',await js("!next.disabled && !queue.hidden && api.stateURL.endsWith(location.hash.slice(1)) && api.events.url.endsWith(location.hash.slice(1))"));
  await change("api.old=api.events;location.hash=location.hash;dispatchEvent(new HashChangeEvent('hashchange'))");
  check('identical fragment keeps session',await js("api.old===api.events && !next.disabled"));
  await change("api.hold=true;api.send('refresh');api.state={...api.sample,title:'新连接'};api.stalled=true;location.hash='tk=1400000000000002'");
  await change("api.release();api.old.onmessage({data:'closed'})");
  check('changing active grant clears content and rejects old responses',await js(scrubbed+" && next.disabled && api.events && api.events!==api.old"));
  await change("api.stalled=false;dispatchEvent(new Event('online'))");
  await change("next.click()");
  check('fresh commands use new fragment only',await js("document.getElementById('title').textContent==='新连接' && queue.hidden && api.commandURL.endsWith(location.hash.slice(1))"));
  await change("location.hash=''");
  check('missing fragment removes access',await js(scrubbed+" && next.disabled && !api.events && msg.textContent.includes('不完整')"));
  await change("location.hash='tk=1400000000000003'");
  check('fresh grant works after empty fragment',await js("!next.disabled && api.events.url.endsWith(location.hash.slice(1))"));
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({log,failures},null,2));
  assert.deepEqual(failures,[]);
  win.destroy();
}
