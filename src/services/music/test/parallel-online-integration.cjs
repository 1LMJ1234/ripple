'use strict';
// node src/services/music/test/parallel-online-integration.cjs [wide|large|compact|dpi2] [before]
// Use the real Ripple renderer and preload. No desktop service or account is loaded.
const fs = require('node:fs');
const path = require('node:path');
const {fileURLToPath} = require('node:url');
const assert = require('node:assert/strict');
const {execFileSync, spawnSync} = require('node:child_process');
const root = path.resolve(__dirname, '../../../..');
const scratch = path.join(root, 'work/parallel-online-79/integration');
const modes = {wide:[1480,860,1],large:[2560,1368,1],compact:[820,620,1.5],dpi2:[820,620,2]};
const electron = !!process.versions.electron;
const mode = electron ? process.env.ONLINE_MODE : process.argv[2] || 'wide';
const before = (electron ? process.env.ONLINE_VARIANT : process.argv[3]) === 'before';
const variant = before ? 'before' : 'after';
const [width,height,scale] = modes[mode];
const base = '9d9b956b5c5e81fb78c5bdd45ab25dc27d885818';
const modules = ['online-workspace.js','online-workspace.css','source-browser.js','source-browser.css','source-catalog.js','source-light.js'];
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
if (!electron) {
  fs.mkdirSync(scratch,{recursive:true});
  const dir = fs.mkdtempSync(path.join(scratch,variant+'-'+mode+'-'));
  const env = {...process.env, ONLINE_MODE:mode, ONLINE_VARIANT:variant,
    TMP:dir, TEMP:dir, TMPDIR:dir, APPDATA:dir, LOCALAPPDATA:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log(dir);
  const child = spawnSync(require('electron'),['--mute-audio','--disable-background-networking',
    '--user-data-dir='+dir,'--force-device-scale-factor='+scale,__filename],
    {cwd:root,env,stdio:'inherit',timeout:230000,windowsHide:true});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app,BrowserWindow,session,ipcMain,net} = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir),scratch);
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);
  app.disableHardwareAcceleration();
  const report = {mode,variant,base,modules:[],queries:[],charts:[],forbidden:[],network:[],errors:[],checks:[]};
  const held = [];
  let win;
  function check(label,pass,value,regression=false) {
    report.checks.push({label,pass:!!pass,value,regression});
    console.log(pass?'PASS':before&&regression?'BASELINE':'FAIL',label,JSON.stringify(value??''));
    if (!pass && !(before&&regression)) throw Error(label);
  }
  function track(platform,i,query) {
    return {platform,id:'take-'+i,title:query+' · '+String(i+1).padStart(2,'0'),artist:'青屿试音组',
      album:'沿岸记录',duration:185+i,qualities:['lossless'],preview:i%4===0};
  }
  function mock(channel,data) {
    if (channel==='library:read') return {found:false};
    if (channel==='library:lyrics') return [];
    if (channel==='cache:get'||channel==='match:get') return null;
    if (channel==='app:version') return '8.100.79';
    if (channel==='catalog:status') return {ok:true,connected:{webdav:'示例音乐库'},saved:
      Array.from({length:6},(_,i)=>({platform:'feeds',id:'feed'+i,title:'海岛来信 · 第 '+(i+1)+' 辑'}))};
    if (channel==='net:playlistTracks') {
      report.charts.push(data.id);
      return {tracks:Array.from({length:12},(_,i)=>track('netease',i,'样例榜单'))};
    }
    if (channel==='net:search') {
      const {source,query} = data;
      report.queries.push({source,query});
      const result = query==='断线' ? {errors:{[source]:'模拟连接中断'}} :
        {[source]:Array.from({length:query==='无匹配'?0:28},(_,i)=>track(source,i,query||'本地'))};
      if (query==='迟到' || query==='拼写前' || query==='慢一拍')
        return new Promise(resolve=>held.push(()=>resolve(result)));
      return result;
    }
    if (/^(net:|room:mic|catalog:(?!status)|external:|auth:(connect|login))/.test(channel) && channel!=='net:taskCancel')
      report.forbidden.push(channel);
    return {};
  }
  const snap = async name => {
    const wc=win.webContents;
    await wc.executeJavaScript('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))');
    await sleep(490);
    const shot=await wc.debugger.sendCommand('Page.captureScreenshot',{format:'png',fromSurface:true});
    fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(shot.data,'base64'));
  };
  async function run() {
    const isolated = session.fromPartition('online-'+mode);
    isolated.setPermissionRequestHandler((_wc,_p,done)=>done(false));
    isolated.setPermissionCheckHandler(()=>false);
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(req,done)=>{
      report.network.push(req.resourceType);
      done({cancel:true});
    });
    // Only these six resources differ in the comparison. Keep the same HTML, shell and CSS order.
    const sources = new Map(modules.map(file=>[path.join(root,'src',file),
      before ? execFileSync('git',['show',base+':src/'+file],{cwd:root,windowsHide:true}) :
        fs.readFileSync(path.join(root,'src',file))]));
    isolated.protocol.handle('file',req=>{
      const filename = fileURLToPath(req.url);
      if (!sources.has(filename)) return net.fetch(req.url,{bypassCustomProtocolHandlers:true});
      if (!report.modules.includes(path.basename(filename))) report.modules.push(path.basename(filename));
      return new Response(sources.get(filename),{headers:{'Content-Type':
        (filename.endsWith('.css')?'text/css':'text/javascript')+'; charset=UTF-8'}});
    });
    const preload = path.join(root,'src/preload.js');
    const methods = fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g);
    for(const channel of new Set([...methods].map(m=>m[1]))) ipcMain.handle(channel,(_e,data)=>mock(channel,data));
    win = new BrowserWindow({show:false,width,height,frame:false,useContentSize:true,
      webPreferences:{session:isolated,preload,sandbox:true,backgroundThrottling:false}});
    const wc = win.webContents;
    wc.setAudioMuted(true);
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    wc.on('console-message',({message,lineNumber,sourceId})=>{
      if (/Uncaught|SyntaxError|ReferenceError|TypeError|Failed to load resource/.test(message))
        report.errors.push([message,lineNumber,path.basename(sourceId)]);
    });
    wc.debugger.attach('1.3');
    const send = (name,args) => wc.debugger.sendCommand(name,args);
    const view = (fn,...args)=>wc.executeJavaScript(typeof fn==='string'?fn:'('+fn.toString()+')(...'+JSON.stringify(args)+')');
    const until = async (test,ms=8500)=>{
      const end = Date.now()+ms;
      while(Date.now()<end) {
        if (await view(test)) return;
        await sleep(60);
      }
      throw Error('Timed out '+test);
    };
    const click = async (selector,delay=220)=>{
      const point = await view(s=>{
        const el=document.querySelector(s);
        if(!el)return {error:'missing'};
        el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
        const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
        const hit=document.elementFromPoint(x,y);
        return {ok:el.contains(hit)&&!el.disabled,x,y,hit:hit?.id||hit?.className};
      },selector);
      assert.ok(point.ok,selector+' unreachable '+JSON.stringify(point));
      const {x,y}=point;
      await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
      await sleep(50);
      for(const type of ['mousePressed','mouseReleased'])
        await send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
      await sleep(delay);
    };
    const key = async (name,code,modifiers=0)=>{
      for(const type of ['keyDown','keyUp'])
        await send('Input.dispatchKeyEvent',{type,code:name,key:name,modifiers,
          text:type==='keyDown'&&name==='Enter'?'\r':'',windowsVirtualKeyCode:code});
      await sleep(150);
    };
    const type = async text=>{await send('Input.insertText',{text});await sleep(150);};
    const draft = async text=>{
      await click('#onlineSearch');
      await view("$('#onlineSearch').select()");
      await type(text);
    };
    const go = async text=>{await draft(text);await key('Enter',13);};
    const release = () => held.splice(0).forEach(done=>done());
    const ready = async () => {
      await win.loadFile(path.join(root,'src/index.html'));
      wc.send('window:firstShow');
      await until("!document.body.classList.contains('app-booting')",16000);
      await view('EntryMotion.finished.then(()=>true)');
      await sleep(400);
      await view("state.comfortMotion=true;state.autoHide=false;syncComfortMotion();true");
    };
    await ready();
    report.viewport=await view('[innerWidth,innerHeight,devicePixelRatio]');
    check('six renderer resources',report.modules.length===6,report.modules);
    check('device scale',report.viewport[2]===scale,report.viewport);
    check('no requests on player',!report.queries.length&&!report.charts.length);
    await view("localStorage.setItem('ripple-comfort-motion','1');localStorage.setItem('ripple-active-view','online');localStorage.setItem('ripple-collection-online-section','discover')");
    await ready();
    await until("state.activeView==='online'&&OnlineWorkspace.section()==='discover'&&!!$('#sourceHome .feature-scene')");
    await until("getComputedStyle($('#startupLoader')).visibility==='hidden'");
    await view('document.fonts.ready.then(()=>true)');
    await sleep(700);
    if (!before && mode==='compact') {
      const samples=await view(async()=>{
        const results=[];
        for (const design of ['glass','album']) {
          document.querySelector('[data-design-choice="'+design+'"]').click();
          for (const theme of ['light','dark']) {
            Appearance.set(theme);
            for (const material of ['default','frosted','liquid']) {
              VisualControls.set('material',material);
              await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
              const check=el=>el.getBoundingClientRect().width>0&&el.scrollWidth<=el.clientWidth+1;
              const {dataset}=document.body;
              results.push([dataset.design,Appearance.resolved,dataset.material,
                design===dataset.design&&theme===Appearance.resolved&&material===dataset.material&&
                check($('#sourceHome'))&&check($('#sourceHome .source-welcome'))&&check($('#sourceHome [data-open-chart]'))]);
            }
          }
        }
        return results;
      });
      check('two designs, two themes, three materials fit',samples.length===12&&samples.every(s=>s.at(-1)),samples);
      await snap('dark');
      await view("document.querySelector('[data-design-choice=glass]').click();Appearance.set('light');VisualControls.set('material','default');true");
    }
    await snap('restore');
    check('restore empty discovery without fetching charts',!report.charts.length,report.charts.slice(),true);
    if (!before) {
      await click('#sourceHome [data-open-chart]',300);
      await until("DailyPicks.inspect().tab==='hot' && DailyPicks.inspect().shown>0");
      check('empty library opts into exactly one chart',report.charts.join(',')==='3778678',report.charts.slice());
    }
    await click('#onlinePersonalTab');
    await click('#onlineDiscoverTab');
    check('restore chart without resending',report.charts.length===1&&await view("!!$('#sourceHome [data-listen]')&&DailyPicks.inspect().tab==='hot'"));
    // The mock has no library on boot. Once local candidates appear, the normal shelf must still work.
    await click('#onlinePersonalTab');
    await view(()=>{
      state.tracks=Array.from({length:18},(_,i)=>({id:'local'+i,title:'风从海边来 '+(i+1),artist:'蓝帆 '+i,
        duration:164+i,album:'沿岸记录',lyricSongId:'offline',path:'fixture/'+i+'.flac'}));
      return true;
    });
    await click('#onlineDiscoverTab',420);
    await until("DailyPicks.inspect().shown>0 && !!$('#sourceHome [data-listen]')");
    await click('#sourceHome [data-shelf=picks]');
    check('local recommendations need no online request',report.charts.length===1&&await view("DailyPicks.inspect().tab==='picks'&&DailyPicks.inspect().count===18"));
    const count=report.charts.length;
    await click('#sourceHome [data-shelf=fresh]',430);
    check('explicit chart only',report.charts.length===count+1&&report.charts.at(-1)==='3779629',report.charts.slice(count));
    await click('#onlineSearchTab');
    await click('[data-family-link=private]');
    await snap('sources');
    await click('#sourcePanel [data-tile=webdav]');
    await snap('manage');
    const savedFocus=await view("document.activeElement.hasAttribute('data-browse-saved')");
    check('focus on connected library',savedFocus,savedFocus,true);
    await key('Escape',27);
    await until("$('#sourceDialog').open&&!!$('#sourcePanel [data-tile=webdav]')");
    check('focus after returning to picker',await view("document.activeElement.dataset.tile==='webdav'"));
    if (!before) {
      await click('#sourceFilter');
      await type('找不到的来源');
      await snap('filter-empty');
      check('no results in local filter',await view("!Array.from(document.querySelectorAll('#sourcePanel [data-tile]')).some(n=>n.getClientRects().length)"));
      await click('[data-clear-filter]');
      await click('#sourceFilter');
      await type('webdav');
      await snap('filter');
      await click('#sourcePanel [data-tile=webdav]');
      await key('Escape',27);
      check('picker retains filter and focus',await view("$('#sourceFilter').value.toLowerCase()==='webdav'&&document.activeElement.dataset.tile==='webdav'"));
    }
    await click('#sourceClose');
    await draft('南岸');
    check('tabs, filters and draft stay local',!report.queries.length,report.queries.slice());
    await key('Enter',13);
    await until("!state.onlineLoading&&state.onlineRows.length===84");
    check('one explicit search on each selected platform',report.queries.length===3&&report.queries.every(q=>q.query==='南岸')&&
      new Set(report.queries.map(q=>q.source)).size===3,report.queries.slice());
    await click('#sourceChoices [data-pick=qq]');
    await click('[data-result-filter=clip]');
    await until("state.onlineRows.length===7");
    await snap('preview');
    check('preview filter has no full-quality promise',await view("state.onlineRows.every(r=>r.platform==='qq'&&r.preview)&&!$('#onlineList').innerText.includes('最高无损')"),
      await view("$('#onlineList .track-name small').textContent"),true);
    await click('[data-result-filter=any]');
    await click('#sourceChoices [data-pick=mix]');
    check('filtering issues no new query',report.queries.length===3);
    await view("$('#onlineList').scrollTop=428");
    await click('#onlinePersonalTab');
    await click('.nav-item[data-view=library]');
    await click('#pageBack',350);
    check('restore last section',await view("state.activeView==='online'&&OnlineWorkspace.section()==='mine'"));
    await click('#onlineSearchTab');
    const top=await view("$('#onlineList').scrollTop");
    check('restore search text and position',await view("$('#onlineSearch').value==='南岸'")&&Math.abs(top-428)<2,top);
    await click('#onlineSearch');
    await key('ArrowDown',40);
    const location=await view("({top:$('#onlineList').scrollTop,row:document.activeElement.dataset.online})");
    check('arrow enters visible result',location.top>300&&+location.row>0,location,true);
    await click('#onlineClear');
    await click('#sourceChoices [data-pick=netease]');
    await go('迟到');
    assert.equal(held.length,1);
    await click('#onlinePersonalTab');
    release();
    await until("!state.onlineLoading");
    check('late results cannot navigate',await view("OnlineWorkspace.section()==='mine'&&state.onlineRows.length===28"));
    await click('#onlineSearchTab');
    await go('拼写前');
    assert.equal(held.length,1);
    await view(()=>{
      const input=$('#onlineSearch');
      input.focus();
      input.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      input.value='湾口';
      input.dispatchEvent(new InputEvent('input',{data:'湾口',bubbles:true,isComposing:true,inputType:'insertCompositionText'}));
      input.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'湾口'}));
      return true;
    });
    await sleep(90);
    release();
    await sleep(220);
    await snap('ime');
    check('IME commit invalidates old request',await view("!OnlineWorkspace.hasResults()&&!state.onlineRows.length&&$('#onlineSearch').value==='湾口'"),
      await view("({query:$('#onlineSearch').value,rows:state.onlineRows.length})"),true);
    await go('无匹配');
    await until("!state.onlineLoading");
    await snap('no-result');
    await go('断线');
    await until("!state.onlineLoading");
    check('error message and no automatic redirect',await view("$('#onlineStatus').textContent.includes('模拟连接中断')&&!state.onlineRows.length"));
    await snap('error');
    await go('山涧');
    await until("state.onlineRows.length===28");
    await click('#onlineGalleryTools summary');
    await click('#onlineGalleryTools [data-browse-choice=grid]',410);
    await until("!!$('#onlineView .browse-world article')");
    // A new explicit query can be triggered without an input event (source shortcuts).
    await view("void SourceBrowser.pick('netease','慢一拍')");
    await until('state.onlineLoading');
    await snap('pending-grid');
    const stale=await view("document.querySelectorAll('#onlineResults .browse-world article').length");
    check('no stale covers while pending',stale===0,stale,true);
    assert.equal(held.length,1);
    await go('潮汐');
    await until("!state.onlineLoading&&state.onlineRows.length===28");
    release();
    await sleep(250);
    check('only newest rows and covers',await view("state.onlineRows.every(t=>t.title.startsWith('潮汐'))&&$('#onlineResults .browse-world h3').textContent.startsWith('潮汐')"));
    await view('ExperienceTools.setPrivate(true,false)');
    const history=await view("localStorage.getItem('ripple-search-online')");
    await go('隐私样本');
    await until("!state.onlineLoading");
    check('private query not saved',history===await view("localStorage.getItem('ripple-search-online')"));
    await view('ExperienceTools.setPrivate(false,false)');
    check('leaving private mode clears draft and results',await view("!OnlineWorkspace.hasResults()&&!$('#onlineSearch').value&&!state.onlineRows.length"));
    check('no external requests or playback',!report.forbidden.length&&!report.network.length,[report.forbidden,report.network]);
    check('renderer stable',!report.errors.length,report.errors);
  }
  app.whenReady().then(run).catch(async error=>{
    report.failure=error.message;
    console.error(error,report.errors.slice(0,5));
    if (win) await snap('failure').catch(()=>{});
  }).finally(()=>{
    fs.writeFileSync(path.join(dir,'report.json'),JSON.stringify(report,null,2));
    app.exit(report.failure?1:0);
  });
}
