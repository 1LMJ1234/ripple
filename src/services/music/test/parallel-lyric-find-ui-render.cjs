'use strict';
// node src/services/music/test/parallel-lyric-find-ui-render.cjs
// Full renderer, isolated storage, no media, real music library or service access.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const root = process.cwd();
if (!process.versions.electron) {
  const base = path.join(root, 'work/parallel-lyric-find-79/ui');
  fs.mkdirSync(base, {recursive:true});
  const profile = fs.mkdtempSync(path.join(base, 'render-'));
  const env = {...process.env,TEMP:profile,TMP:profile,TMPDIR:profile,APPDATA:profile,LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile,'--mute-audio','--disable-background-networking',__filename],
    {cwd:root,windowsHide:true,stdio:'inherit',timeout:120000,env});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app,BrowserWindow,session} = require('electron');
  const profile = process.env.TEMP;
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('lyric-fixture');
    isolated.setPermissionRequestHandler((_w,_p,done)=>done(false));
    isolated.setPermissionCheckHandler(()=>false);
    let requests = 0;
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']},(_info,done)=>{
      requests++; done({cancel:true});
    });
    const preload = path.join(profile,'mock-bridge.js');
    fs.writeFileSync(preload,'('+bridge.toString()+')()');
    const win = new BrowserWindow({width:1480,height:860,useContentSize:true,show:false,
      webPreferences:{preload,session:isolated,sandbox:true,backgroundThrottling:false}});
    const web = win.webContents, errors = [];
    web.on('console-message', d=>{
      if (d.level==='error' && !d.message.startsWith('Potential permissions policy violation:')) {
        errors.push(d.message); console.error(d.message);
      }
    });
    web.setAudioMuted(true);
    await win.loadFile(path.join(root,'src/index.html'));
    const run = (f,...args)=>web.executeJavaScript('('+f.toString()+')(...'+JSON.stringify(args)+').catch(e=>{ throw new Error(e.stack) })',true);
    await run(async ()=>{
      window.frame = ()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      window.until = async condition=>{
        for(let i=0;i<200;i++){
          if(condition())return;
          await new Promise(r=>setTimeout(r,30));
        }
        throw new Error('Timeout awaiting '+condition+'\n'+$('#libraryLyricStatus')?.textContent);
      };
      await until(()=>!document.body.classList.contains('app-booting'));
      state.tracks = Array.from({length:15},(_,i)=>({id:'mock-'+i,lyricSongId:i+1,title:'远岸观测记录'+i,
        artist:'第'+i+'组',album:'本地测试',duration:140+i,path:'mock/folder-'+i+'/recording-'+i+'.wav'}));
      state.current=0;state.libraryRevision++;
      switchView('library',{transition:false});
      await frame();
      $('#libraryLyricScope').click();
      window.field = $('#libraryLyricSearch');
      window.list = $('#libraryLyricResults');
      window.statusText = ()=>$('#libraryLyricStatus').textContent;
      window.query = async value=>{
        field.focus(); field.value=value;
        field.dispatchEvent(new InputEvent('input',{bubbles:true}));
        await until(()=>!list.hasAttribute('aria-busy') && !statusText().includes('正在查找'));
        await frame();
      };
      window.keyOn = (node,key)=>node.dispatchEvent(new KeyboardEvent('keydown',{key,code:key,cancelable:true,bubbles:true}));
      await query('café蓝');
    });
    const sizes=[];
    for (const [w,h,scale] of [[1480,860,1],[2560,1368,1],[820,620,1.5],[820,620,2]]) {
      win.setContentSize(w,h);
      web.setZoomFactor(scale);
      const metrics=await run(async (w,scale)=>{
        await until(()=>Math.abs(innerWidth*scale-w)<5);
        await frame();
        const toggle=$('#libraryLyricScope'), host=$('#libraryView');
        toggle.click();
        await frame();
        const r=toggle.getBoundingClientRect();
        const entry=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('#libraryLyricScope')===toggle;
        toggle.click();
        await frame();
        const row=list.querySelector('[data-hit="0"]'), mark=row.querySelector('mark');
        const overflow = host.scrollWidth - host.clientWidth;
        const searchWidth = field.clientWidth;
        keyOn(field,'ArrowDown');
        await frame();
        const hitBox=mark.getBoundingClientRect(), transport=$('#miniPlayer').getBoundingClientRect();
        const visible=hitBox.top>=host.getBoundingClientRect().top-1 && hitBox.bottom<=transport.top+1 &&
          hitBox.right<=host.getBoundingClientRect().right+1 && hitBox.left>=host.getBoundingClientRect().left-1;
        return {scale,width:innerWidth,entry,overflow,searchWidth,listHeight:list.clientHeight,hostHeight:host.clientHeight,
          hit:document.activeElement.dataset.hit, marks:[...row.querySelectorAll('mark')].map(n=>n.textContent),
          markBottom:Math.round(hitBox.bottom),barTop:Math.round(transport.top),visible};
      }, w,scale);
      sizes.push(metrics);
      console.log(JSON.stringify(metrics));
      fs.writeFileSync(path.join(profile,'layout-'+w+'-'+scale+'.png'),(await web.capturePage()).toPNG());
    }
    console.log(profile);
    fs.writeFileSync(path.join(profile,'sizes.json'),JSON.stringify(sizes,null,2));
    const flow=await run(async ()=>{
      const host=$('#libraryView'), active=()=>document.activeElement;
      const check=(ok,what)=>{if(!ok)throw new Error(what+'\n'+statusText())};
      const scroll=()=>[host.scrollTop,list.scrollTop];
      const restored=before=>scroll().every((v,i)=>Math.abs(before[i]-v)<2);
      const first=list.querySelector('[data-hit="0"]');
      keyOn(first,'ArrowRight');
      check(active().dataset.lyricContext==='0','arrow to full text');
      const initial=scroll();
      active().click();
      check(list.classList.contains('is-reading') && active().dataset.lyricPlay==='0','timed reader');
      check(['远岸观测记录0','第0组','本地测试'].every(value=>statusText().includes(value)),'reader metadata');
      check(['首行起点','行后注释'].every(value=>list.textContent.includes(value)),'reader context');
      keyOn(active(),'Escape');
      check(active().dataset.lyricContext==='0'&&restored(initial),'back to context trigger');
      keyOn(active(),'ArrowLeft');
      keyOn(active(),'ArrowDown');
      check(active().dataset.hit==='1','adjacent untimed result');
      const beforePlain=scroll();
      active().click();
      await until(()=>list.classList.contains('is-reading'));
      let leaked=false;
      const capture=event=>{if(event.code==='Space')leaked=true};
      window.addEventListener('keydown',capture);
      active().dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true,cancelable:true}));
      window.removeEventListener('keydown',capture);
      check(!leaked && !list.querySelector('button') && statusText().includes('无时间信息'),'untimed text only');
      check(list.textContent.includes('文字下句') && list.querySelector('mark').textContent==='Cafe\u0301，蓝','plain context');
      $('#libraryLyricBack').click();
      await frame();
      check(active().dataset.hit==='1'&&restored(beforePlain),'back to plain trigger');
      keyOn(active(),'Escape');
      check(active()===field,'Escape focuses search');
      await query('没有匹配到的测试句');
      check(statusText().includes('没有找到') && list.querySelector('.lyric-library-empty'),'empty');
      await query('，。！？');
      check(statusText().includes('请输入歌词文字') && !list.childElementCount,'no punctuation search');
      await query('文字下句');
      check(statusText().includes('无时间信息') && !statusText().includes('播放'),'untimed result summary');
      field.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      field.value='蓝图标记';
      field.dispatchEvent(new InputEvent('input',{isComposing:true,bubbles:true}));
      keyOn(field,'Enter');
      check(active()===field && !list.childElementCount,'IME');
      field.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
      keyOn(field,'ArrowDown');
      await until(()=>list.querySelector('[data-lyric-more]')&&!list.hasAttribute('aria-busy'));
      check(active().dataset.hit==='0','deferred focus on first result');
      keyOn(active(),'End'); check(active().hasAttribute('data-lyric-more'),'more');
      keyOn(active(),'ArrowUp'); check(active().dataset.hit==='63','return to last loaded result');
      keyOn(active(),'ArrowDown'); active().click();
      check(active().dataset.hit==='64','next page');
      keyOn(active(),'ArrowRight');
      const before=scroll();
      active().click();
      await frame();
      keyOn(active(),'Escape');
      check(active().dataset.lyricContext==='64'&&restored(before),'second page context restore');
      const original=LyricLibraryPlay.open;
      let played;
      LyricLibraryPlay.open=async (hit,cb)=>{
        played=[hit.track.id,hit.index,hit.doc.lines[hit.index].t];
        cb.selecting();
        switchView('player',{transition:false});
      };
      active().click(); active().click();
      await frame();
      switchView('library',{history:false,transition:false});
      await frame();
      LyricLibraryPlay.open=original;
      check(active().dataset.lyricContext==='64'&&restored(before),'return from player to context');
      check(played[0]==='mock-12'&&played[1]===4&&played[2]===4.5,'selected recording and line');
      ripple.failNext(); LyricLibrary.invalidate('mock-14');
      await until(()=>list.querySelector('[data-lyric-retry]'));
      check(statusText().includes('1 首读取失败') && statusText().includes('72 处命中'),'partial failure');
      list.querySelector('[data-lyric-retry]').click();
      await until(()=>statusText().includes('78 处命中')&&!list.hasAttribute('aria-busy'));
      check(!list.querySelector('[data-lyric-retry]'),'retry');
      return {played,before,untimedSpaceLeaked:leaked,afterRetry:statusText()};
    });
    console.log(JSON.stringify(flow));
    for (const size of sizes) {
      assert.ok(size.entry);
      assert.ok(size.overflow<2);
      assert.ok(size.searchWidth>=100);
      assert.equal(size.hit,'0');
      assert.deepEqual(size.marks,['Cafe\u0301，蓝','Ｃａｆé 蓝']);
      assert.ok(size.visible);
    }
    assert.deepEqual(errors,[]);
    assert.equal(requests,0);
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}

function bridge() {
  const {contextBridge} = require('electron');
  const records = [
    '[00:00.10]首行起点\n[00:02.20]'+'潮水经过石墙'.repeat(15)+'Cafe\u0301，蓝＋Ｃａｆé 蓝！\n[00:03.30]行后注释',
    '文字上句\nCafe\u0301，蓝\n文字下句',
    ...Array.from({length:13},(_,i)=>Array.from({length:6},(_,j)=>'[00:0'+j+'.50]蓝图标记 '+i+'-'+j).join('\n'))
  ];
  let fail = false;
  contextBridge.exposeInMainWorld('ripple',{
    failNext:()=>{fail=true;},
    libraryLyrics:async batch=>batch.map(({id})=>{
      if (id==='mock-14' && fail) {fail=false;return {error:true};}
      return {origin:'manual',lrc:records[Number(id.split('-')[1])]};
    }),
    onLibraryLyricsChanged:()=>{},onStageOutput:()=>{},appVersion:async()=> '8.100.79',
    authStatus:async()=>({}),catalogStatus:async()=>({})
  });
  localStorage.setItem('ripple-comfort-motion','1');
}