'use strict';
// Standalone Electron check. No real accounts, providers, media or shell actions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'../../../..');
if (!process.versions.electron) {
  const home = path.join(root, 'work', 'parallel-online-79', 'browser');
  fs.mkdirSync(home, { recursive:true });
  const profile = fs.mkdtempSync(path.join(home, 'check-'));
  const env = {...process.env, TEMP:profile, TMP:profile, TMPDIR:profile, APPDATA:profile, LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile,'--mute-audio','--disable-background-networking',__filename],
    {cwd:root, stdio:'inherit', windowsHide:true, timeout:120000, env});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session} = require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData',process.env.TEMP);
  app.setPath('sessionData',process.env.TEMP);
  app.whenReady().then(async () => {
    const isolated=session.fromPartition('online-browser');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_w,_p,done)=>done(false));
    const requests=[],errors=[];
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*','ws://*/*','wss://*/*']},(_info,done)=>{
      requests.push('blocked');done({cancel:true});
    });
    const preload=path.join(process.env.TEMP,'source-fixture.cjs');
    fs.writeFileSync(preload,'('+mockBridge.toString()+')();');
    const win=new BrowserWindow({width:820,height:620,useContentSize:true,show:false,
      webPreferences:{session:isolated,sandbox:true,preload,backgroundThrottling:false}});
    const web=win.webContents;
    web.setAudioMuted(true);
    web.on('console-message',details=>{
      if(details.level==='error'&&!details.message.startsWith('Potential permissions policy violation:'))errors.push(details.message);
    });
    await win.loadFile(path.join(root,'src','index.html'));
    const run=(f,...args)=>web.executeJavaScript('('+f.toString()+')(...'+JSON.stringify(args)+').catch(e=>{throw new Error(e.stack)})',true);
    await run(async()=>{
      for(let i=0;i<120&&document.body.classList.contains('app-booting');i++)await new Promise(r=>setTimeout(r,50));
      if(document.body.classList.contains('app-booting'))throw new Error('App startup timed out');
      window.frame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      window.input=(node,value)=>{node.focus();node.value=value;node.dispatchEvent(new InputEvent('input',{bubbles:true}));};
      window.key=(node,key,init={})=>node.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...init}));
      switchView('online',{transition:false});OnlineWorkspace.select('search');
      await frame();
      window.measure=()=>{
        const dialog=$('#sourceDialog'),header=dialog.querySelector('header'),body=$('#sourcePanel'),title=$('#sourceDialogTitle');
        const active=document.activeElement;
        return {width:innerWidth,height:innerHeight,panelHeight:body.clientHeight,
          overflow:Math.max(body.scrollWidth-body.clientWidth,dialog.scrollWidth-dialog.clientWidth,header.scrollWidth-header.clientWidth),
          titleHeight:title.clientHeight,focus:active.id||active.dataset.tile||active.dataset.browseSaved||active.name||active.tagName,
          top:body.scrollTop,message:$('#sourceMessage').textContent};
      };
    });
    const local=await run(async()=>{
      const choices=$('#sourceChoices');
      input($('#onlineSearch'),'未提交的草稿');
      choices.firstElementChild.focus();
      key(document.activeElement,'ArrowRight');
      const rail=document.activeElement.dataset.pick;
      $('#sourceLibrary').click();
      const field=$('#sourceFilter');
      const initial={focus:measure().focus,tiles:document.querySelectorAll('[data-tile]').length,
        portals:document.querySelectorAll('#sourcePortalForm button').length};
      input(field,'不存在的音源');
      const empty={visible:!$('#sourceFilterEmpty').hidden,count:$('#sourceFilterCount').textContent};
      key(field,'Escape',{isComposing:true});
      const composing=field.value;
      $('[data-clear-filter]').click();
      const cleared=measure().focus;
      input(field,'  wEbDaV  ');
      key(field,'ArrowDown');
      const match={focus:measure().focus,visible:document.querySelectorAll('[data-tile]:not([hidden])').length};
      document.activeElement.click();
      const form=$('#sourceSetup');
      input(form.elements.server,'https://example.invalid/music');
      input(form.elements.username,'sample');input(form.elements.password,'sample-only');
      form.requestSubmit();
      await frame();
      const error={message:$('#sourceMessage').textContent,passwordCleared:!form.elements.password.value,
        busy:$('#sourcePanel').inert,focus:measure().focus};
      $('#sourceDialog').dispatchEvent(new Event('cancel',{cancelable:true}));
      await frame();
      const returned={focus:measure().focus,term:$('#sourceFilter').value};
      key(document.activeElement,'Escape');
      const reset={value:$('#sourceFilter').value,hidden:$('#sourceFilterEmpty').hidden,
        forms:document.querySelectorAll('details[name=source-family]').length,focus:measure().focus};
      key(document.activeElement,'ArrowDown');
      key(document.activeElement,'ArrowRight');
      const first=measure().focus;
      key(document.activeElement,'End');
      const last=measure().focus;
      key(document.activeElement,'f',{ctrlKey:true});
      const refocus=measure().focus;
      $('#sourceClose').click();await frame();
      return {rail,initial,empty,composing,cleared,match,error,returned,reset,first,last,refocus,
        draft:$('#onlineSearch').value,source:state.onlineSource,queries:ripple.seen()};
    });
    console.log('filter and keys',local);
    await run(async()=>{
      SourceBrowser.show('','portals');
      const form=$('#sourcePortalForm');
      input($('#sourceFilter'),'Spotify');
      const term=form.elements.term;
      input(term,'模拟测试');
      await frame();
    });
    // A hidden first submit button must never open the wrong provider on Enter.
    web.debugger.attach('1.3');
    for(const type of ['rawKeyDown','char','keyUp']){
      await web.debugger.sendCommand('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',
        windowsVirtualKeyCode:13,text:type==='char'?'\r':''});
    }
    web.debugger.detach();
    const portals=await run(async()=>{
      const form=$('#sourcePortalForm'),term=form.elements.term;
      await frame();
      if(!ripple.visits().length)throw new Error('Portal Enter did not submit');
      await ripple.finishPortal();await frame();
      const current=$('#sourceMessage').textContent;
      input(term,'测试二');
      form.requestSubmit();
      SourceBrowser.show('webdav');
      await ripple.finishPortal();await frame();
      const stale=$('#sourceMessage').textContent;
      $('#sourceClose').click();await frame();
      return {current,stale,visits:ripple.visits()};
    });
    console.log('filtered portal Enter',portals);
    assert.match(portals.current,/Spotify/);
    assert.equal(portals.stale,'');
    assert.deepEqual(portals.visits,['spotify','spotify']);
    const sizes=[];
    for(const [width,height,zoom] of [[820,620,1.5],[820,620,2],[1480,860,1]]){
      win.setContentSize(width,height);
      web.setZoomFactor(zoom);
      const result=await run(async()=>{
        await frame();$('#sourceLibrary').click();await frame();
        const menu=measure();
        input($('#sourceFilter'),'私人曲库');await frame();
        const filtered=measure();
        key($('#sourceFilter'),'Escape');
        $('#sourcePanel details[data-family=spoken]').open=true;
        $('[data-tile=feeds]').click();await frame();
        const saved=measure();
        $('[data-forget]').click();
        const confirm=measure();
        $('#sourceBack').click();await frame();
        const back=measure().focus;
        $('#sourceClose').click();await frame();
        return {menu,filtered,saved,confirm,back};
      });
      sizes.push({zoom,...result});
      for(const state of [result.menu,result.filtered,result.saved,result.confirm]){
        assert.ok(state.overflow<=1&&state.panelHeight>=130,JSON.stringify(state));
      }
      assert.ok(result.menu.titleHeight<46);
      assert.equal(result.menu.focus,'sourceFilter');
      assert.equal(result.saved.focus,'feed-0');
      assert.equal(result.saved.top,0);
      assert.equal(result.back,'feeds');
    }
    const status=await run(async()=>{
      await SourceBrowser.pick('radio','模拟测试');
      const empty=$('#onlineStatus').textContent;
      await SourceBrowser.pick('openverse','模拟测试');
      const credit=$('#onlineStatus').textContent;
      const track={platform:'qq',id:'a',artist:'示例',title:'示例',qualities:['lossless']};
      const row=document.createElement('div');
      row.className='online-row';
      row.innerHTML=SourceBrowser.hint(track)+'<span data-access="pending"></span>';
      $('#onlineList').append(row);
      const hint=row.querySelector('[data-source-hint]');
      const before=getComputedStyle(hint).display;
      row.querySelector('[data-access]').dataset.access='clip';
      return {empty,credit,before,after:getComputedStyle(hint).display,queries:ripple.seen()};
    });
    assert.match(status.empty,/电台/);
    assert.match(status.credit,/Openverse.*认证或背书/);
    assert.notEqual(status.before,'none');
    assert.equal(status.after,'none');
    assert.deepEqual(status.queries,[{source:'radio',query:'模拟测试'},{source:'openverse',query:'模拟测试'}]);
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(local,{
      rail:'netease',initial:{focus:'sourceFilter',tiles:12,portals:4},empty:{visible:true,count:'0 项'},
      composing:'不存在的音源',cleared:'sourceFilter',match:{focus:'webdav',visible:1},
      error:{message:'模拟连接失败',passwordCleared:true,busy:false,focus:'password'},
      returned:{focus:'webdav',term:'  wEbDaV  '},reset:{value:'',hidden:true,forms:4,focus:'sourceFilter'},
      first:'radio',last:'direct',refocus:'sourceFilter',draft:'未提交的草稿',source:'mix',queries:[]
    });

    console.log('layouts',JSON.stringify(sizes));
    console.log('[PASS] source filter, focus, dialog errors, narrow layouts, offline hints and explicit mock lookups');
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}
function mockBridge(){
  const {contextBridge}=require('electron');
  let finish;
  const queries=[],visits=[],saved=Array.from({length:9},(_,i)=>({id:'feed-'+i,platform:'feeds',title:'测试订阅 '+(i+1)+' · '+'海上故事'.repeat(12)}));
  contextBridge.exposeInMainWorld('ripple',{
    netSearch:async({source,query})=>{queries.push({source,query});return {[source]:[]};},
    seen:()=>queries.slice(),netTaskCancel:async()=>true,
    catalogStatus:async()=>({ok:true,connected:{jellyfin:'server.example.invalid'},saved}),
    catalogPortal:id=>new Promise(resolve=>{visits.push(id);finish=resolve;}),
    finishPortal:()=>finish(false),visits:()=>visits.slice(),
    catalogConfigure:async()=>({ok:false,error:'模拟连接失败'}),
    authStatus:async()=>({}),onLibraryLyricsChanged:()=>{},onStageOutput:()=>{},appVersion:async()=>'8.100.79'
  });
  localStorage.setItem('ripple-comfort-motion','1');
  localStorage.setItem('ripple-collection-online-section','search');
}
