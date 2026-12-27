'use strict';
// Standalone: node src/services/music/test/parallel-collection-library-ui.cjs
// Exercise the actual pages without the main process, account, media, or device APIs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../../..');
if (!process.versions.electron) {
  const parent = path.join(root, 'work', 'parallel-collection-79', 'library');
  fs.mkdirSync(parent, { recursive:true });
  const profile = fs.mkdtempSync(path.join(parent, 'search-'));
  const env = {...process.env, TEMP:profile, TMP:profile, TMPDIR:profile, APPDATA:profile, LOCALAPPDATA:profile};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+profile, '--mute-audio', '--disable-background-networking', __filename],
    {cwd:root, stdio:'inherit', windowsHide:true, timeout:180000, env});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session} = require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData', process.env.TEMP);
  app.setPath('sessionData', process.env.TEMP);
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('collection-library');
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_w,_p,done) => done(false));
    const requests = [], errors = [];
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*','ws://*/*','wss://*/*']},(_info,done)=>{
      requests.push('blocked'); done({cancel:true});
    });
    const preload = path.join(process.env.TEMP, 'library-fixture.js');
    fs.writeFileSync(preload, '(' + mockBridge.toString() + ')();');
    const win = new BrowserWindow({width:1480, height:860, useContentSize:true, show:false,
      webPreferences:{session:isolated, sandbox:true, preload, backgroundThrottling:false}});
    const web = win.webContents;
    web.setAudioMuted(true);
    web.on('console-message', details => {
      if (details.level === 'error' && !details.message.startsWith('Potential permissions policy violation:')) {errors.push(details.message);console.error(details.message);}
    });
    await win.loadFile(path.join(root, 'src', 'index.html'));
    const run = (f, ...args) => web.executeJavaScript('('+f.toString()+')(...'+JSON.stringify(args)+').catch(e=>{throw new Error(e.stack)})',true);
    await run(async () => {
      for (let i=0;i<120 && document.body.classList.contains('app-booting');i++) await new Promise(r=>setTimeout(r,50));
      if (document.body.classList.contains('app-booting')) throw new Error('App startup timed out');
      window.waitFrame = () => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      window.keyOn = (el,key,mod={}) => el.dispatchEvent(new KeyboardEvent('keydown',{key, bubbles:true, cancelable:true, ...mod}));
      window.typeIn = (el,value) => {
        el.focus(); el.value=value; el.dispatchEvent(new InputEvent('input',{bubbles:true}));
      };
      // Already matched fixtures isolate deliberate searches from startup
      // metadata prefetch (warmLocalMatches in the renderer).
      state.tracks=Array.from({length:5000},(_,i)=>({
        id:'t'+i, genre:['夜航'+i%42], lyricSongId:i+1, artist:'星港 '+String(i%320).padStart(3,'0'), album:'观测 '+String(i%400).padStart(3,'0'),
        path:'fixture/folder-'+i%200+'/song-'+i, duration:100+i%170, title:i===4999?'云舟':(i%5?'微光':'云舟')+i+' · '+'很长的虚构标题'.repeat(15)
      }));
      state.recentTracks=state.tracks.slice(0,300).map(t=>t.id);
      localStorage.setItem('ripple-local-playlists',JSON.stringify(Array.from({length:12},(_,i)=>({
        id:'p'+i,name:'云舟手记 '+i, items:state.tracks.slice(i,i+3)
      }))));
      switchView('player',{transition:false});
      await waitFrame();
    });
    const initial = await run(async () => {
      keyOn(document.body,'F',{ctrlKey:true,shiftKey:true});
      await waitFrame();
      const globalFromPlayer=$('#musicFinder').open&&state.activeView==='player'&&document.activeElement===$('#musicFinder input');
      if(globalFromPlayer)$('#musicFinder').close();
      switchView('library',{transition:false});
      await waitFrame();
      const states=[];
      for(const facet of ['tracks','albums','artists','folders','recent']){
        $('[data-library-facet="'+facet+'"]').click();
        const list=$('#trackList'), sort=$('#librarySort');
        states.push({facet,rows:list.dataset.rendered,mode:list.dataset.renderMode,sortDisabled:sort.disabled});
      }
      const list=$('#trackList');
      $('[data-library-facet=albums]').click();
      await waitFrame();
      $('#libraryLoadMore').click();
      await waitFrame();
      const card=list.querySelectorAll('.library-group-card')[175];
      card.focus(); card.scrollIntoView({block:'center',behavior:'instant'});
      await waitFrame();
      const before={top:list.scrollTop,loaded:list.dataset.rendered,group:card.dataset.libraryGroup};
      card.click();
      $('#librarySort').click();
      $('#librarySortMenu [data-order=title]').click();
      $('#libraryGroupBack').click();
      await waitFrame();
      const after={top:list.scrollTop,loaded:list.dataset.rendered,group:document.activeElement.dataset.libraryGroup||document.activeElement.id};
      const sort=[];
      const cards=()=>[...list.querySelectorAll('.library-group-card')].map(c=>c.dataset.libraryGroup);
      for(const facet of ['artists','genres']){
        $('[data-library-facet="'+facet+'"]').click();
        const orderBefore=cards();
        const trigger=$('#librarySort'), title=trigger.querySelector('span').textContent;
        trigger.click(); $('#librarySortMenu [data-order=duration]').click();
        const orderChanged=libraryRows()[0].track.duration===269;
        list.querySelector('.library-group-card').click();
        const rows=libraryRows();
        const descending=rows.length>1&&rows.slice(1).every((row,i)=>row.track.duration<=rows[i].track.duration);
        $('#librarySortReverse').click();
        const reversed=libraryRows();
        const ascending=reversed.length>1&&reversed.slice(1).every((row,i)=>row.track.duration>=reversed[i].track.duration);
        const saved=JSON.parse(localStorage.getItem('ripple-library-order'));
        $('#libraryGroupBack').click();
        const orderStable=JSON.stringify(orderBefore)===JSON.stringify(cards());
        sort.push({facet,orderStable,orderChanged,descending,ascending,title,saved});
        trigger.click(); $('#librarySortMenu [data-order=title]').click();
      }
      $('[data-library-facet=albums]').click();
      const restored={top:list.scrollTop,loaded:list.dataset.rendered};
      return {globalFromPlayer,states,before,after,sort,restored};
    });

    const finder = await run(async () => {
      $('[data-library-facet=tracks]').click();
      const list=$('#trackList');
      list.scrollTop=1900;
      const oldScroll=list.scrollTop;
      switchView('player',{transition:false});
      await waitFrame();
      $('#duetFind').click();
      const field=$('#musicFinder input'),results=$('#musicFinder .finder-results');
      typeIn(field,'云舟');
      keyOn(field,'ArrowDown');
      const preview={first:document.activeElement.dataset.key,groups:[...results.children].map(el=>el.querySelector('small').textContent)};
      if(!$('#musicFinder').open)throw new Error('Finder not opened, modal=' + (SurfaceSystem.activeModal()?.id));
      const expand=results.querySelector('[data-finder-action=expand]');
      expand.click();
      results.querySelector('[data-finder-action=more]').click();
      const inspect=results.querySelectorAll('[data-finder-action=inspect]')[90];
      inspect.scrollIntoView({block:'center',behavior:'instant'});inspect.focus();
      await waitFrame();
      const fullTop=results.scrollTop;
      inspect.click();
      keyOn(document.activeElement,'Escape');
      await waitFrame();
      const detailBack={fullTop,top:results.scrollTop,focus:document.activeElement===inspect,query:field.value};
      const all=results.querySelector('[data-finder-action=library]');
      all.scrollIntoView({block:'end',behavior:'instant'});all.focus();
      await waitFrame();
      const bookmark=results.scrollTop;
      all.click();
      await waitFrame();
      const handoff={view:state.activeView,query:$('#librarySearch').value,top:list.scrollTop,focus:document.activeElement.id};
      $('#pageBack').click();
      await waitFrame();
      const returned={query:field.value,bookmark,top:results.scrollTop,focus:document.activeElement.dataset.finderAction,step:$('#musicFinder').dataset.step};
      keyOn(document.activeElement,'Escape');
      const overview={query:field.value,focus:document.activeElement.dataset.finderAction,step:$('#musicFinder').dataset.step};
      const localCalls=ripple.seen();
      state.onlineSource='mix';
      $('#musicFinder [data-finder-action=online]').click();
      await waitFrame();
      const online={calls:ripple.seen(),providers:SourceCatalog.mixed.length,view:state.activeView};
      $('#pageBack').click();await waitFrame();
      const onlineBack={query:field.value,focus:document.activeElement.dataset.finderAction,calls:ripple.seen().length};
      $('#musicFinder').close();
      return {oldScroll,preview,detailBack,handoff,returned,overview,localCalls,online,onlineBack};
    });

    const privateCheck=await run(async()=>{
      switchView('library',{transition:false});
      await waitFrame();
      const dialog=$('#musicFinder'), input=dialog.querySelector('input'), results=dialog.querySelector('.finder-results');
      const field=$('#librarySearch');
      function handoff(query){
        $('#browseFind').click();
        typeIn(input,query);keyOn(input,'ArrowDown');
        results.querySelector('[data-finder-action=expand]').click();
        const all=results.querySelector('[data-finder-action=library]');
        all.scrollIntoView({block:'end',behavior:'instant'});all.focus();
        const top=results.scrollTop;
        all.click();
        return top;
      }
      const first=handoff('微光');
      await waitFrame();
      const selected=field.value;
      $('#pageBack').focus();$('#pageBack').click();
      await waitFrame();
      const restored={query:input.value,opened:dialog.open,focus:document.activeElement.dataset.finderAction,top:results.scrollTop,first};
      dialog.close();await waitFrame();
      const finalFocus=document.activeElement.id;
      const history=()=>localStorage.getItem('ripple-search-library');
      const historyBefore=history();
      ExperienceTools.setPrivate(true,false);
      ExperienceTools.setPrivate(false,false);
      const untouched=field.value;
      ExperienceTools.setPrivate(true,false);
      handoff('星港 003');
      await waitFrame();
      const during=field.value;
      ExperienceTools.setPrivate(false,false);
      $('#pageBack').focus();$('#pageBack').click();
      await waitFrame();
      const after={opened:dialog.open,query:field.value,focus:document.activeElement.id,history:history()};
      $('#browseFind').click();
      const reopened=input.value;
      dialog.close();await waitFrame();
      ExperienceTools.setPrivate(true,false);
      typeIn(field,'未完成的私密输入');
      ExperienceTools.setPrivate(false,false);
      const direct=field.value;
      switchView('player',{transition:false});
      await waitFrame();
      return {selected,restored,finalFocus,historyBefore,untouched,during,after,reopened,direct,calls:ripple.seen().length};
    });

    const sizes=[];
    win.setContentSize(820,620);
    await run(async()=>{await waitFrame();});
    for(const zoom of [1.5,2]){
      web.setZoomFactor(zoom);
      const layout=await run(async (factor) => {
        for(let i=0;i<20 && Math.abs(innerWidth*factor-820)>4;i++)await waitFrame();
        await waitFrame();
        $('#duetFind').click();
        const dialog=$('#musicFinder'), field=dialog.querySelector('input');
        typeIn(field,'云舟'); keyOn(field,'ArrowDown');
        const results=dialog.querySelector('.finder-results');
        const rect=dialog.getBoundingClientRect();
        const songs=results.querySelectorAll('.finder-row').length;
        const preview={width:innerWidth,height:innerHeight,visible:rect.left>=0&&rect.right<=innerWidth+1&&rect.top>=0&&rect.bottom<=innerHeight+1,
          songs,contentHeight:results.clientHeight,overflow:results.scrollWidth-results.clientWidth,focus:document.activeElement.dataset.key};
        const expand=results.querySelectorAll('[data-finder-action=expand]')[1];
        expand.scrollIntoView({block:'center',behavior:'instant'});expand.focus();
        const before=results.scrollTop;
        expand.click();keyOn(document.activeElement,'Escape');
        const returned={before,top:results.scrollTop,action:document.activeElement.getAttribute('aria-label')};
        typeIn(field,'不可能的空白结果');keyOn(field,'ArrowDown');
        const empty=results.querySelectorAll('.finder-empty').length;
        $('#finderErase').click();
        const cleared=field.value===''&&document.activeElement===field&&dialog.querySelector('footer button').disabled;
        dialog.close();
        return {preview,returned,empty,cleared};
      },zoom);
      sizes.push({zoom,...layout});
    }
    const report={initial,finder,privateCheck,sizes,requests,errors};
    console.log(JSON.stringify(report,null,2));
    fs.writeFileSync(path.join(process.env.TEMP,'results.json'),JSON.stringify(report,null,2));
    const close=(a,b)=>assert.ok(Math.abs(a-b)<2, a+' must return to '+b);
    assert.equal(initial.globalFromPlayer,true);
    assert.deepEqual(initial.states.map(s=>s.mode),['tracks','groups','groups','groups','tracks']);
    assert.ok(initial.states.every(s=>s.rows==='120'&&!s.sortDisabled));
    assert.ok(initial.before.top>0);
    assert.equal(initial.before.loaded,'240');
    assert.equal(initial.after.loaded,initial.before.loaded);
    assert.equal(initial.after.group,initial.before.group);
    close(initial.after.top,initial.before.top);
    close(initial.restored.top,initial.before.top);
    assert.equal(initial.restored.loaded,'240');
    assert.deepEqual(initial.sort,['artists','genres'].map(facet=>({facet,orderStable:true,orderChanged:true,descending:true,ascending:true,title:'曲目排序 · 歌名',saved:{key:'duration',direction:'asc'}})));
    assert.deepEqual(finder.preview,{first:'t4999',groups:['1001','12']});
    assert.equal(finder.detailBack.focus,true);
    assert.equal(finder.detailBack.query,'云舟');
    assert.ok(finder.detailBack.fullTop>0);
    close(finder.detailBack.top,finder.detailBack.fullTop);
    close(finder.oldScroll,1900);
    assert.deepEqual(finder.handoff,{view:'library',query:'云舟',top:0,focus:'librarySearch'});
    assert.ok(finder.returned.bookmark>0);
    close(finder.returned.top,finder.returned.bookmark);
    assert.equal(finder.returned.focus,'library');
    assert.equal(finder.returned.step,'all');
    assert.equal(finder.returned.query,'云舟');
    assert.deepEqual(finder.overview,{query:'云舟',focus:'expand',step:'preview'});
    assert.deepEqual(finder.localCalls,[]);
    assert.equal(finder.online.view,'online');
    assert.ok(finder.online.providers>0);
    assert.equal(finder.online.calls.length,finder.online.providers);
    assert.ok(finder.online.calls.every(call=>call.query==='云舟'));
    assert.deepEqual(finder.onlineBack,{query:'云舟',focus:'online',calls:finder.online.providers});
    assert.equal(privateCheck.selected,'微光');
    assert.equal(privateCheck.restored.query,'微光');
    assert.equal(privateCheck.restored.opened,true);
    assert.equal(privateCheck.restored.focus,'library');
    close(privateCheck.restored.top,privateCheck.restored.first);
    assert.equal(privateCheck.finalFocus,'browseFind');
    assert.equal(privateCheck.untouched,'微光');
    assert.equal(privateCheck.direct,'');
    assert.equal(privateCheck.during,'星港 003');
    assert.equal(privateCheck.after.opened,false);
    assert.equal(privateCheck.after.query,'');
    assert.equal(privateCheck.after.history,privateCheck.historyBefore);
    assert.equal(privateCheck.reopened,'');
    assert.equal(privateCheck.calls,finder.online.providers);
    for (const {zoom,preview,returned,empty,cleared} of sizes) {
      assert.ok(Math.abs(preview.width*zoom-820)<=4);
      assert.ok(preview.visible&&preview.contentHeight>70);
      assert.equal(preview.songs,10);
      assert.equal(preview.overflow,0);
      assert.equal(preview.focus,'t4999');
      assert.equal(returned.action,'查看全部本地歌单');
      assert.ok(returned.before>0);
      close(returned.top,returned.before);
      assert.equal(empty,2);
      assert.equal(cleared,true);
    }
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log('[PASS] library navigation, ordering, local-first unified search, explicit mock providers and narrow windows');
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}

function mockBridge() {
  const {contextBridge} = require('electron');
  const queries = [];
  contextBridge.exposeInMainWorld('ripple', {
    netSearch:async ({source,query})=>{queries.push({source,query});return {[source]:[]};},
    seen:()=>queries.slice(),
    netTaskCancel:async ()=>true,
    catalogStatus:async ()=>({}),
    authStatus:async ()=>({}),
    onLibraryLyricsChanged:()=>{}, onStageOutput:()=>{}, appVersion:async ()=>'8.100.79'
  });
  localStorage.setItem('ripple-comfort-motion','1');
}
