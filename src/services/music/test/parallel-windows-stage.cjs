'use strict';
// Run with Node. Only a synthetic score and the production window preview run.
// No app boot, live display, microphone, network, or shared profile.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
const source = path.join(root, 'src');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

if (!process.versions.electron) {
  const base = path.join(root, 'work', 'parallel-windows-79', 'stage');
  fs.mkdirSync(base, {recursive:true});
  const run = fs.mkdtempSync(path.join(base, 'run-'));
  const dir = path.join(run, 'profile');
  fs.mkdirSync(dir);
  console.log('Stage evidence', run);
  const env = {...process.env, APPDATA:dir, LOCALAPPDATA:dir, TEMP:dir, TMP:dir, TMPDIR:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const result = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+dir, '--mute-audio', '--disable-background-networking', '--force-device-scale-factor=1', __filename],
    {cwd:root, windowsHide:true, stdio:'inherit', timeout:125000, env});
  if(result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const {app} = require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData', process.env.TEMP);
  app.setPath('sessionData', process.env.TEMP);
  app.whenReady().then(test).then(ok => app.exit(ok?0:1)).catch(error => {console.error(error);app.exit(1)});
}

function fixture(){
  const lines = [
    {t:0, text:'北岸的风把枫叶送上渡船', trans:'A leaf sails toward the north shore', romanization:'Bei an de feng'},
    {t:5, text:'穿过灯塔旁边的石阶，我们停下来听海面的一阵细雨，一直等到最后一盏灯亮起来。', trans:'We waited on the lighthouse steps until the last light came on. '+ 'SilentHarbor'.repeat(12)},
  ];
  const transport=window.transport={lines, time:1, style:'folio_still', companions:'current-translation-reading',
    revision:1, generation:1, seek:0, seq:0, theme:'dark', translate:true};
  window.ListeningStudio={
    stageStamp:()=>JSON.stringify([transport.style,transport.revision,transport.generation,transport.theme,transport.companions,transport.translate]),
    stageSnapshot:()=>StageViewModel.capture({
      style:transport.style, generation:transport.generation, revision:transport.revision, lines:transport.lines,
      track:{title:'北岸',artist:'测试'}, duration:35, offset:0, emptyText:'暂无歌词',
      theme:{resolved:transport.theme, accent:'#62bdac', accent2:'#2299aa', rgb:'98,189,172'},
      fonts:{modern:{family:'Microsoft YaHei UI, sans-serif'}},
      prefs:{translation:transport.translate}, typography:{companions:transport.companions,backdrop:'off'},
      fontSize:140, appearance:'words', visual:{lyricFont:'modern',subtitleFont:'modern',lyricTrans:true,
        qualityLevel:0, density:1,reduced:true,brightness:1,intensity:.4,glow:.4,hue:0,musicGlow:1,spatialDepth:1,response:.5},
      tuning:{camera:1,light:1,particles:1,motion:1}
    }),
    stageTick:()=>({time:transport.time+(transport.start?(performance.timeOrigin+performance.now()-transport.start)*.00125:0), at:performance.timeOrigin+performance.now(), generation:transport.generation,
      revision:transport.revision, seek:transport.seek, seq:++transport.seq, rate:1.25, paused:!transport.start, seeking:false,
      score:StageViewModel.score({energy:.18,bass:.1,air:.2,voice:.1,groove:{},story:{}})})
  };
  window.modify=(name,value)=>{
    const el=document.getElementById('inlineProjection'+name);
    el.value=value;
    el.dispatchEvent(new Event('change',{bubbles:true}));
  };
}
function caption(){
  const el=document.getElementById('projectionSubtitles'), r=el.getBoundingClientRect();
  const parts=[...el.children].flatMap(node=>{
    const range=new Range();
    range.selectNodeContents(node);
    return [...range.getClientRects()];
  });
  return {visible:!el.hidden, position:document.body.dataset.surtitles, text:el.firstChild.textContent, second:el.lastChild.textContent,
    px:parseFloat(getComputedStyle(el).fontSize), bounds:[r.left,r.top,r.right,r.bottom], viewport:[innerWidth,innerHeight],
    margin:Math.min(r.left/innerWidth,r.top/innerHeight,1-r.right/innerWidth,1-r.bottom/innerHeight),
    inside:parts.every(p=>p.left>=r.left-2&&p.top>=r.top-2&&p.right<=r.right+2&&p.bottom<=r.bottom+2),
    sublines:new Set(parts.slice(1).map(p=>p.top)).size,
    theme:document.documentElement.dataset.theme, stats:StageView.inspect(),media:document.querySelectorAll('audio,video').length};
}

async function test(){
  const {app,BrowserWindow,session,net,screen} = require('electron');
  const dir = path.dirname(process.env.TEMP);
  const hostSession = session.fromPartition('windows-stage-test');
  const report={checks:[], errors:[], samples:{}};
  const check=(label,ok)=>{
    report.checks.push({label,ok:!!ok});
    console.log(ok?'pass':'FAIL',label);
  };
  const protect=s=>{
    s.setPermissionRequestHandler((_wc,_name,done)=>done(false));
    s.setPermissionCheckHandler(()=>false);
    s.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_d,done)=>done({cancel:true}));
  };
  protect(hostSession);
  const index=fs.readFileSync(path.join(source,'index.html'),'utf8');
  const links=index.match(/<link rel="stylesheet"[^>]+>/g).join('\n');
  const template=index.slice(index.indexOf('<section class="setting" id="stageOutputSettings"'),index.indexOf('</template>',index.indexOf('<template id="projectionTemplate"'))+11);
  const html='<!doctype html><html lang="zh-CN" data-theme="dark"><head><meta charset="UTF-8">'+links+
    '</head><body data-studio-stage="folio_still" data-design="glass" data-material="liquid" data-finish="glass">'+
    '<div id="effectPanel" data-settings-layout="page" data-preview-placement="rail" style="width:610px">'+template+'</section></div>'+
    ['stage-catalog','stage-view-model','lyric-presentation','edit-session','stage-output'].map(id=>'<script src="'+id+'.js"></script>').join('')+'</body></html>';
  // The real IPC owner check requires an exact index.html URL. Serve only this
  // editor fixture under that URL in the test session, keeping stage-view intact.
  const entry=path.join(source,'index.html');
  const url=require('node:url').pathToFileURL(entry).href;
  hostSession.protocol.handle('file',req=>req.url===url
    ?new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}})
    :net.fetch(req.url,{bypassCustomProtocolHandlers:true}));
  const display={id:1,label:'测试屏幕',size:{width:1280,height:720},bounds:{x:0,y:0,width:1280,height:720},scaleFactor:1};
  const extra={...display,id:2,label:'虚拟副屏',bounds:{...display.bounds,x:1280}};
  let current=display,displays=[display];
  screen.getDisplayMatching=()=>current;
  screen.getAllDisplays=()=>displays;
  const host=new BrowserWindow({show:false,width:1280,height:780,frame:false,
    webPreferences:{session:hostSession,preload:path.join(source,'preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
  host.webContents.setAudioMuted(true);
  let child,loadGate;
  app.on('browser-window-created',(_e,win)=>{
    child=win;
    protect(win.webContents.session);
    const gate=loadGate;
    if(gate){
      // A held load makes each cancellation deterministic. Never show a window
      // or change full screen, even if the application fails a safety check.
      gate.win=win;
      win.setBounds=bounds=>{gate.bounds=bounds};
      if(!gate.realLoad)win.loadFile=()=>new Promise((resolve,reject)=>{
        gate.release=resolve;
        gate.fail=()=>reject(Error('Simulated load failure'));
      });
    }
    win.showInactive=()=>{if(gate)gate.shown=true};
    win.setFullScreen=()=>{if(gate)gate.fullscreen=true;else throw Error('Window preview only')};
  });
  const api=require('../../../stage-output-main')(()=>host,false);
  const run=js=>host.webContents.executeJavaScript(js);
  const out=js=>child.webContents.executeJavaScript(js);
  async function until(probe){
    for(let i=0;i<300;i++){
      if(await probe())return;
      await wait(70);
    }
    throw Error('Timeout: '+probe+' '+JSON.stringify(await run('StageOutput.inspect()')));
  }
  async function sample(name){
    await wait(240);
    const result=report.samples[name]=await out('('+caption+')()');
    const bmp=await child.webContents.capturePage();
    if(bmp.isEmpty())throw Error('Missing pixels: '+name);
    fs.writeFileSync(path.join(dir,name+'.png'),bmp.toPNG());
    check(name+' renders silently',result.stats.ready&&!result.stats.error&&!result.media);
    return result;
  }
  async function preview(id){
    await until(()=>run('!!'+id+'.querySelector("iframe")?.contentWindow?.StageView?.inspect()?.ready'));
    return run('(() => {const win='+id+'.querySelector("iframe").contentWindow, el=win.document.getElementById("projectionSubtitles");'+
      'return {visible:!el.hidden,second:el.lastChild.textContent,whiteSpace:win.getComputedStyle(el.lastChild).whiteSpace,frames:document.querySelectorAll("[data-projection=View] iframe").length}})()');
  }
  const key=(wc,keyCode)=>{
    wc.sendInputEvent({type:'keyDown',keyCode});
    if(keyCode==='Enter'&&!wc.isDestroyed())wc.sendInputEvent({type:'char',keyCode:'\r'});
    if(!wc.isDestroyed())wc.sendInputEvent({type:'keyUp',keyCode});
  };
  async function lifecycle(){
    const observe=async name=>{
      const value=report[name]=await run(`({
        active:StageOutput.inspect().active, cancel:!inlineProjectionStop.hidden, start:!inlineProjectionStart.disabled,
        status:inlineProjectionStatus.textContent, dialogStatus:projectionStatus.textContent,
        label:projectionStop.textContent, selected:inlineProjectionScreen.value,focus:document.activeElement.id||document.activeElement.tagName
      })`);
      return value;
    };
    const press=async id=>{
      if(id)await run(id+'.focus()');
      key(host.webContents,'Enter');
    };
    const painted=async()=>{
      await host.webContents.capturePage(undefined,{stayHidden:true});
      await wait(160);
    };
    const hold=async (id,keyboard=false)=>{
      const gate=loadGate={shown:false,fullscreen:false};
      if(keyboard)await press(id);else await run(id+'.click()');
      await until(()=>!!gate.release);
      loadGate=null;
      return gate;
    };
    const reset=async()=>{
      await run('StageOutput.stop()');
      await until(()=>run('!StageOutput.inspect().active&&!inlineProjectionStart.disabled'));
    };
    await run('stageOutputOpen.focus();StageOutput.open()');
    await preview('projectionView');
    const pending=await hold('projectionStart',true);
    const loading=await observe('opening');
    check('pending open has a visible cancellation control',loading.cancel&&!loading.start&&loading.label.includes('取消'));
    await host.webContents.capturePage(undefined,{stayHidden:true});
    await wait(220);
    fs.writeFileSync(path.join(dir,'opening.png'),(await host.webContents.capturePage(undefined,{stayHidden:true})).toPNG());
    key(host.webContents,'Escape');
    await until(()=>run('!projectionDialog.open'));
    await painted();
    pending.release();
    await wait(250);
    const dismissed=await observe('dismissed');
    check('Escape from pending dialog returns to its opener',dismissed.focus==='stageOutputOpen');
    check('editor Escape cancels pending projection',pending.win.isDestroyed()&&!pending.shown&&!dismissed.active&&dismissed.start);
    await reset();
    const first=await hold('inlineProjectionStart',true);
    check('Enter on start transfers focus to cancel',await run('document.activeElement===inlineProjectionStop'));
    await press();
    await until(()=>first.win.isDestroyed());
    await painted();
    const cancelled=await observe('cancelled');
    check('keyboard cancellation returns to start',cancelled.focus==='inlineProjectionStart');
    check('cancel permits immediate restart before old load resolves',cancelled.start&&!cancelled.active&&!cancelled.cancel);
    if(cancelled.start){
      if(cancelled.focus==='inlineProjectionStart')await press();
      else await run('inlineProjectionStart.click()');
    }
    first.release();
    await wait(180);
    if(!cancelled.start)await run('inlineProjectionStart.click()');
    await until(()=>run('StageOutput.inspect().health?.ready'));
    check('retry is healthy after previous cancelled load',await run('StageOutput.inspect().active&&!inlineProjectionStatus.textContent.includes("失败")'));
    await press('inlineProjectionStop');
    await until(()=>run('!StageOutput.inspect().active'));
    await painted();
    const stopped=await observe('stopped');
    check('keyboard stop returns to start',stopped.focus==='inlineProjectionStart');
    const failed=await hold('inlineProjectionStart',true);
    failed.fail();
    await until(()=>run('!inlineProjectionStart.disabled'));
    await painted();
    const retry=await observe('failed');
    check('keyboard launch failure leaves retry focused',retry.focus==='inlineProjectionStart');
    check('failed launch shows consistent retry state',!retry.active&&retry.start&&retry.status===retry.dialogStatus&&retry.status.includes('重试'));
    displays=[display,extra];
    screen.emit('display-added',{},extra);
    await until(()=>run('inlineProjectionScreen.options.length===3'));
    await run('modify("Screen","2")');
    const migrated=await hold('inlineProjectionStart',true);
    await run('inlineProjectionInset.focus()');
    current=extra;
    migrated.release();
    await wait(300);
    const moved=await observe('moved');
    check('display change respects user focus on inset slider',moved.focus==='inlineProjectionInset');
    report.fullscreenAttempt=migrated.fullscreen;
    check('no fullscreen when host moved to selected output during load',!migrated.shown&&!migrated.fullscreen&&!moved.active&&migrated.win.isDestroyed());
    await reset();
    current=display;
    screen.emit('display-metrics-changed',{},display);
    await until(()=>run('!inlineProjectionScreen.querySelector("option[value=\'2\']").disabled'));
    await run('modify("Screen","2")');
    const removed=await hold('inlineProjectionStart');
    displays=[display];
    screen.emit('display-removed',{},extra);
    await until(()=>removed.win.isDestroyed());
    await wait(200);
    removed.release();
    await wait(220);
    const unplugged=await observe('unplugged');
    check('disconnect reason survives old load completion',!unplugged.active&&unplugged.status.includes('断开')&&unplugged.selected==='preview'&&unplugged.start);
    displays=[display,extra];
    screen.emit('display-added',{},extra);
    await until(()=>run('inlineProjectionScreen.options.length===3'));
    const live=loadGate={realLoad:true};
    await run('modify("Screen","2");inlineProjectionStart.click()');
    await until(()=>run('StageOutput.inspect().health?.ready'));
    loadGate=null;
    check('virtual target loads the real renderer in a hidden window',live.fullscreen&&live.shown&&
      live.bounds?.x===extra.bounds.x&&!live.win.isVisible()&&await run('StageOutput.inspect().displayId===2'));
    await sample('virtual-target');
    displays=[display];
    screen.emit('display-removed',{},extra);
    await until(()=>run('!StageOutput.inspect().active&&inlineProjectionScreen.value==="preview"'));
    check('simulated disconnect closes output without changing the host',live.win.isDestroyed()&&await run('transport.time===1&&transport.generation===1'));
    await run('StageOutput.showPage(false);StageOutput.showPage(true)');
    await until(()=>run('inlineProjectionScreen.value==="preview"'));
  }
  try{
    host.webContents.setBackgroundThrottling(false);
    await host.loadFile(entry);
    await run('('+fixture+')();StageOutput.showPage(true)');
    await until(()=>run('inlineProjectionScreen.value==="preview"'));
    await lifecycle();
    await run('projectionReveal.click()');
    await until(()=>run('!!inlineProjectionView.querySelector("iframe")?.contentWindow?.StageView?.inspect()?.ready'));
    await run('projectionReveal.click();effectPanel.style.width="1030px"');
    await host.webContents.capturePage(undefined,{stayHidden:true});
    await wait(300);
    report.wide=await run('({width:projectionPage.clientWidth,shown:!inlineProjectionView.hidden,reveal:!projectionReveal.hidden})');
    console.log('wide',report.wide);
    check('wide layout recovers after folding narrow preview',await run('!!inlineProjectionView.querySelector("iframe")&&!inlineProjectionView.hidden'));
    host.webContents.setBackgroundThrottling(true);
    const sourceLines=await run('JSON.stringify(transport.lines)');
    await run('modify("Position","top");modify("Inset",12);inlineProjectionStart.click()');
    await until(()=>run('StageOutput.inspect().health?.ready'));
    check('target running, host throttle suspended',!host.webContents.getBackgroundThrottling()&&await run('StageOutput.inspect().active'));
    const initial=await sample('same');
    check('unchanged companion layout preserves romanization',initial.second.includes('Bei an')&&initial.second.includes('A leaf')&&initial.sublines>=2);
    check('active preview cannot be restarted by accident',await run('inlineProjectionStart.disabled'));
    if(report.wide.shown){
      report.inline=await preview('inlineProjectionView');
      check('inline companion matches detached window',report.inline.visible&&report.inline.second===initial.second&&report.inline.whiteSpace==='pre-line');
    }
    await run('stageOutputOpen.focus();StageOutput.open()');
    report.dialog=await preview('projectionView');
    check('one live preview in enlarged editor',report.dialog.visible&&report.dialog.frames===1);
    check('enlarged preview preserves companion rows',report.dialog.second===initial.second&&report.dialog.whiteSpace==='pre-line');
    key(host.webContents,'Escape');
    await until(()=>run('!projectionDialog.open'));
    check('editor Escape leaves performance running',await run('StageOutput.inspect().active'));
    await run('transport.start=performance.timeOrigin+performance.now()');
    await until(()=>run('StageOutput.inspect().health.time>1.5'));
    report.clockDriftMs=await run('(()=>{const h=StageOutput.inspect().health;return Math.abs((h.time-1)*1000-1.25*(h.at-transport.start))})()');
    check('live synthetic clock matches at 1.25x',report.clockDriftMs<80);
    const anchor=await run('window.liveTick=ListeningStudio.stageTick;window.stuck=liveTick();ListeningStudio.stageTick=()=>stuck;stuck.time');
    await wait(780);
    const held=await out('StageView.inspect().time');
    await wait(270);
    const later=await out('StageView.inspect().time');
    report.freeze={anchor,held,later};
    check('stale packets stop extrapolating after 400ms',held>=anchor&&held<=anchor+.501&&held===later);
    await run('ListeningStudio.stageTick=liveTick;transport.start=0;transport.seek++;transport.companions="triple"');
    const triple=await sample('next');
    check('fresh seek resets the frozen clock',triple.stats.time===1);
    check('next line retained on custom placement',triple.second.includes('穿过灯塔'));
    await run('transport.translate=false');
    const off=await sample('hidden-translation');
    check('no translation when stage translation is off',!off.second.includes('A leaf')&&off.second.includes('穿过灯塔'));
    await run('transport.time=6;transport.seek++;modify("Caption","romanization")');
    const missing=await sample('no-romanization');
    check('missing companion clears previous cue',!missing.second&&missing.text.includes('穿过灯塔'));
    await run('modify("Caption","translation");modify("Inset",18);modify("Size",180);transport.time=6;transport.seek++');
    for(const [name,w,h,zoom,position,theme] of [
      ['top',1480,860,1,'top','dark'],['middle',820,620,1.5,'middle','light'],['bottom',820,620,2,'bottom','dark']
    ]){
      child.setContentSize(w,h);
      child.webContents.setZoomFactor(zoom);
      await run('transport.theme="'+theme+'";modify("Position","'+position+'")');
      await until(async()=>await out('StageView.inspect().index===1&&document.body.dataset.surtitles==="'+position+'"'));
      const s=await sample(name);
      check(name+' long bilingual caption inside 18% safe area',s.visible&&s.theme===theme&&s.second.includes('SilentHarbor')&&s.margin>.176&&s.inside&&s.position===position);
    }
    await run('transport.time=1;transport.seek++;modify("Caption","romanization");modify("Size",60)');
    const small=await sample('small');
    await run('modify("Size",140)');
    const large=await sample('large');
    check('size and romanization update on paused seek',small.second==='Bei an de feng'&&large.px>small.px&&large.stats.time===1);
    await run('inlineProjectionReset.click()');
    const restored=await sample('restored');
    check('restore auto returns caption ownership to stage',!restored.visible&&await run('inlineProjectionSize.value==="100"&&projectionInset.value==="6"&&!localStorage.getItem("ripple:projection-caption")'));
    check('host lyrics intact',sourceLines===await run('JSON.stringify(transport.lines)'));
    if(report.wide.shown)check('reset also clears inline overlay',!(await preview('inlineProjectionView')).visible);
    await run('EditSession.undo();transport.style="chat";transport.lines=[];transport.generation++;transport.revision++');
    await until(()=>out('StageView.inspect().style==="chat"'));
    const empty=await sample('empty');
    check('switch to empty track removes previous caption',!empty.visible&&empty.stats.index===-1&&await run('inlineProjectionPosition.value==="bottom"'));
    const token=await run('StageOutput.inspect().token');
    const last=await run('StageOutput.inspect()');
    key(child.webContents,'Escape');
    await until(()=>run('!StageOutput.inspect().active'));
    check('Escape restores original host throttle and start',host.webContents.getBackgroundThrottling()&&await run('!inlineProjectionStart.disabled&&inlineProjectionStop.hidden'));
    host.webContents.send('stage:state',{...last,reason:'health'});
    await wait(120);
    check('late health packet cannot reopen closed session',await run('!StageOutput.inspect().active'));
    // Synchronize the fixture before exercising the separate restart path.
    host.webContents.send('stage:state',{...last,reason:'closed',active:false,health:null});
    await until(()=>run('!StageOutput.inspect().active'));
    host.webContents.setBackgroundThrottling(false);
    await run('inlineProjectionStart.click()');
    await until(()=>run('StageOutput.inspect().health?.ready&&StageOutput.inspect().token>'+token));
    check('re-open starts a clean target',await run('StageOutput.inspect().token>'+token+'&&StageOutput.inspect().health.generation===2'));
    host.webContents.send('stage:state',{...last,reason:'closed',active:false});
    await wait(120);
    check('old close cannot stop a new target',await run('StageOutput.inspect().active'));
    await run('inlineProjectionStop.click()');
    await until(()=>run('!StageOutput.inspect().active'));
    check('stop button restores host without changing transport',!host.webContents.getBackgroundThrottling()&&await run('transport.time===1&&transport.generation===2'));
  }catch(error){
    console.error(error);report.errors.push(String(error));
  }finally{
    api.close();
    fs.writeFileSync(path.join(dir,'stage.json'),JSON.stringify(report,null,2));
  }
  return !report.errors.length&&report.checks.every(c=>c.ok);
}
