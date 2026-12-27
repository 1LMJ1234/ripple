'use strict';
// node src/services/music/test/parallel-online-workspace-regression.cjs
// Exercise the production online UI in a fresh, offline Electron profile. The
// fixture only releases each synthetic response when its scenario asks for it.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const output = path.join(root, 'work', 'parallel-online-79', 'workspace');
if (!process.versions.electron) {
  fs.mkdirSync(output,{recursive:true});
  const dir = fs.mkdtempSync(path.join(output,'run-'));
  const env = {...process.env, APPDATA:dir, LOCALAPPDATA:dir, TEMP:dir, TMP:dir, TMPDIR:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log(dir);
  const child = require('node:child_process').spawnSync(require('electron'),[
    '--disable-background-networking','--mute-audio','--force-device-scale-factor=1.5',
    '--user-data-dir='+dir,__filename
  ], {cwd:root,env,windowsHide:true,stdio:'inherit',timeout:235000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app,BrowserWindow,ipcMain,session} = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir),output);
  app.setPath('userData',dir);
  app.setPath('sessionData',dir);
  app.disableHardwareAcceleration();
  const report = {queries:[],external:[],errors:[],checks:[]};
  const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
  const requests = new Map();
  const check = (name,pass,details) => {
    report.checks.push({name,pass,details});
    console.log(pass?'PASS':'FAIL',name,JSON.stringify(details));
  };
  const until = async test => {
    const deadline = Date.now()+30000;
    while (!await test()) {
      if (Date.now()>deadline) throw Error('Timeout '+test);
      await delay(45);
    }
  };
  async function run(){
    const sandbox = session.fromPartition('online-workspace');
    sandbox.setPermissionCheckHandler(()=>false);
    sandbox.setPermissionRequestHandler((_wc,_permission,done)=>done(false));
    sandbox.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*','ws://*/*','wss://*/*']},(r,done)=>{
      report.external.push(r.resourceType); done({cancel:true});
    });
    const preload = path.join(root,'src','preload.js');
    const handlers = fs.readFileSync(preload,'utf8').matchAll(/ipcRenderer\.invoke\('([^']+)'/g);
    for (const key of new Set(Array.from(handlers,m=>m[1]))) ipcMain.handle(key,(_event,data)=>{
      if (key==='app:version') return 'local fixture';
      if (key==='library:read') return {found:false};
      if (key==='library:lyrics') return [];
      if (key==='cache:get'||key==='match:get') return null;
      if (key==='net:search') {
        const {query,source} = data;
        report.queries.push([source,query]);
        return new Promise(resolve=>requests.set(query,count=>{
          requests.delete(query);
          resolve({[source]:Array.from({length:count},(_,i)=>({
            platform:source,id:query+'-'+i,title:query+' '+i,artist:'模拟来源',duration:156
          }))});
        }));
      }
      if (key==='net:playlistTracks') report.queries.push(['chart',data.id]);
      return {};
    });
    const win = new BrowserWindow({width:820,height:620,frame:false,show:false,useContentSize:true,
      webPreferences:{preload,session:sandbox,sandbox:true,backgroundThrottling:false}});
    const wc = win.webContents;
    wc.setAudioMuted(true);
    wc.on('console-message',({message})=>{
      if (/Uncaught|SyntaxError|ReferenceError|TypeError/.test(message))report.errors.push(message);
    });
    const ev = (fn,...args)=>wc.executeJavaScript('('+fn.toString()+')(...'+JSON.stringify(args)+')');
    const frame = ()=>ev(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
    const shot = async name=>{
      // Hidden windows can retain the previous compositor frame after layout.
      await wc.capturePage();await frame();await delay(700);
      fs.writeFileSync(path.join(dir,name+'.png'),(await wc.capturePage()).toPNG());
    };
    const snapshot = ()=>ev(()=>{
      const node=OnlineWorkspace.scroller();
      const cards = [...document.querySelectorAll('#onlineResults .browse-poster')].filter(n=>n.getClientRects().length);
      const row=document.activeElement?.closest('[data-online]');
      const exposed = [...document.querySelectorAll('#onlineResults .browse-empty,#onlineResults .list-skeleton')].filter(n=>n.getClientRects().length);
      return {section:OnlineWorkspace.section(),place:OnlineWorkspace.location(),query:$('#onlineSearch').value,
        active:document.activeElement.id,index:row?.dataset.online,top:node?.scrollTop,busy:state.onlineLoading,
        results:OnlineWorkspace.hasResults(),count:state.onlineRows.length,first:state.onlineRows[0]?.title,
        cards:cards.length,card:cards[0]?.dataset.key,empty:exposed.map(n=>n.innerText),
        status:$('#onlineStatus').innerText,disabled:$('#searchSubmit').disabled};
    });
    async function pick(q){
      await ev(q=>{void SourceBrowser.pick('radio',q);},q);
      await until(()=>requests.has(q));
      await frame();
    }
    async function finish(q,count=64){
      requests.get(q)(count);
      await frame();
      await delay(75);
    }
    const tab=async name=>{
      await ev(name=>document.querySelector('#onlineSections [data-section="'+name+'"]').click(),name);
      await frame();
    };
    const layout=async mode=>{
      await ev(mode=>RoomExperience.browse('online',mode),mode);
      await frame();
    };
    const scroll=async y=>{
      await ev(y=>{OnlineWorkspace.scroller().scrollTop=y;},y);
      await frame();
      return (await snapshot()).top;
    };
    await win.loadFile(path.join(root,'src','index.html'));
    wc.send('window:firstShow');
    await until(()=>ev(()=>!document.body.classList.contains('app-booting')));
    await ev(()=>EntryMotion.finished.then(()=>true));
    await ev(()=>{
      state.comfortMotion=true;syncComfortMotion();
      selectOnlineSource('radio',{empty:true});
      switchView('online',{transition:false});
    });
    await tab('search');
    await tab('discover');
    await tab('mine');
    check('tab switches have no queries',report.queries.length===0,report.queries.slice());
    await tab('search');
    const compose=async text=>{
      await ev(text=>{
        const field=$('#onlineSearch');
        field.focus();
        field.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
        field.value=text;
        field.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,data:text}));
        $('#onlineQuery').requestSubmit();
        field.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:text}));
      },text);
      await frame();
    };
    await compose('输入法');
    let v=await snapshot();
    check('committed composition enables search without submitting',!v.disabled&&!report.queries.length,v);
    await pick('待取消');
    await compose('新草稿');
    await finish('待取消');
    v=await snapshot();
    check('late response ignored after IME draft',v.query==='新草稿'&&!v.results&&!v.count&&!v.busy,v);
    await pick('较早');
    await pick('较新');
    await tab('mine');
    await finish('较新');
    await finish('较早');
    v=await snapshot();
    check('latest search wins without taking focus from mine',v.section==='mine'&&v.first==='较新 0',v);
    await tab('search');
    const listTop=await scroll(426);
    await tab('discover');
    await tab('search');
    v=await snapshot();
    check('list restored after tab switch',listTop>300&&v.top===listTop,v);
    await ev(()=>$('#onlineSearch').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true})));
    await frame();
    v=await snapshot();
    check('down arrow enters the restored viewport',Number(v.index)>0&&Math.abs(v.top-listTop)<2,v);
    await scroll(426);
    await layout('grid');
    const gridTop=await scroll(664);
    await layout('list');
    v=await snapshot();
    check('grid to list restores list offset',v.top===listTop,v);
    await layout('grid');
    v=await snapshot();
    check('list to grid restores grid offset',gridTop>500&&v.top===gridTop,v);
    await ev(()=>{switchView('library',{transition:false});UiNavigation.move(-1);});
    await frame();
    v=await snapshot();
    check('page back restores grid offset',v.place==='online:grid'&&v.top===gridTop,v);
    const posterKey=await ev(()=>{
      const input=$('#onlineSearch');input.focus({preventScroll:true});
      input.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true}));
      return document.activeElement.dataset.key;
    });
    check('down arrow enters visible poster without rewinding',!!posterKey&&(await snapshot()).top===gridTop,posterKey);
    await shot('restored');
    await pick('慢网格');
    v=await snapshot();
    check('new search removes clickable posters and shows pending state',v.cards===0&&v.top===0&&v.busy&&v.empty.length===1&&!v.empty.join('').includes('搜索一首歌'),v);
    await shot('pending');
    await finish('慢网格',0);
    v=await snapshot();
    check('no results frame has no conflicting gallery prompt',!v.cards&&!v.busy&&v.status.includes('电台')&&!v.empty.join('').includes('搜索一首歌'),v);
    await shot('empty');
    const editing=await ev(()=>{
      const field=$('#onlineSearch'),edit=$('#onlineEditQuery');
      if(!edit?.getClientRects().length)return false;
      edit.click();
      return document.activeElement===field&&field.selectionStart===0&&field.selectionEnd===field.value.length;
    });
    check('edit selects old query without firing a new search',editing&&report.queries.length===4,editing);
    await pick('最后一页');
    await tab('discover');
    await ev(()=>$('#onlineQuery').requestSubmit());
    await finish('最后一页');
    v=await snapshot();
    check('late response does not jump out of discovery',v.section==='discover'&&v.first==='最后一页 0',v);
    await tab('search');
    v=await snapshot();
    check('fresh posters shown after return',v.top===0&&v.cards>0&&v.card.startsWith('radio:最后一页-'),v);
    await layout('list');
    v=await snapshot();
    check('fresh query resets the hidden list too',v.top===0&&v.first==='最后一页 0'&&v.place==='online',v);
    const saved=await ev(()=>{
      $('#onlinePersonalTab').click();
      const selected=$('#onlinePersonalTab').getAttribute('aria-selected');
      const saved=localStorage.getItem('ripple-collection-online-section');
      return {selected,saved};
    });
    check('section remembered',saved.selected==='true'&&saved.saved==='mine',saved);
    check('isolated services',!report.external.length&&!report.errors.length&&report.queries.length===5,report.queries);
    assert.ok(report.checks.every(c=>c.pass),'failed checks '+report.checks.filter(c=>!c.pass).map(c=>c.name).join(', '));
  }
  app.whenReady().then(run).catch(error=>{
    report.errors.push(error.message);console.error(error);
  }).finally(()=>{
    fs.writeFileSync(path.join(dir,'checks.json'),JSON.stringify(report,null,2));
    app.exit(report.errors.length?1:0);
  });
}
