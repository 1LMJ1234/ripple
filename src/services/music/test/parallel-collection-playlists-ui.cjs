'use strict';
// node src/services/music/test/parallel-collection-playlists-ui.cjs
// Exercise the real playlist controllers in a private Chromium session with
// the production HTML/CSS. Never run the app's main process or IPC bridge.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const out = path.join(root, 'work/parallel-collection-79/playlists');
if (!process.versions.electron) {
  fs.mkdirSync(out,{recursive:true});
  const tmp = fs.mkdtempSync(path.join(out,'run-'));
  const env = {...process.env, TEMP:tmp,TMP:tmp,TMPDIR:tmp,APPDATA:tmp,LOCALAPPDATA:tmp};
  delete env.ELECTRON_RUN_AS_NODE;
  console.log(tmp);
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir='+tmp,'--mute-audio','--disable-background-networking',__filename],
    {env,cwd:root,stdio:'inherit',windowsHide:true,timeout:90000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app,BrowserWindow,session} = require('electron');
  const tmp = process.env.TEMP;
  assert.equal(path.dirname(tmp),out);
  app.disableHardwareAcceleration();
  app.setPath('userData',tmp);
  app.setPath('sessionData',tmp);
  app.whenReady().then(async()=>{
    const isolated=session.fromPartition('collection-playlists');
    isolated.setPermissionCheckHandler(()=>false);
    isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    const network=[];
    isolated.webRequest.onBeforeRequest((request,cb)=>{
      const external=/^https?:/.test(request.url);
      if(external)network.push(request.resourceType);
      cb({cancel:external||request.resourceType==='script'});
    });
    const win=new BrowserWindow({show:false,useContentSize:true,width:1480,height:860,
      webPreferences:{session:isolated,backgroundThrottling:false,sandbox:true}});
    const wc=win.webContents;
    wc.setAudioMuted(true);
    await win.loadFile(path.join(root,'src/index.html'));
    const run=fn=>wc.executeJavaScript('('+fn.toString()+')()');
    await run(setup);
    for(const name of ['library-search','browse-menu','local-playlists-core','console-collection','playlist-workspace','local-playlists-ui']){
      await wc.executeJavaScript(fs.readFileSync(path.join(root,'src',name+'.js'),'utf8'));
    }
    const result=await run(checkCards);
    const frame=()=>run(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
    const sample=async (w,h,zoom,tag)=>{
      wc.setZoomFactor(zoom);
      await frame();
      win.setContentSize(w,h);
      for(let i=0;i<20;i++){
        await frame();
        if(Math.abs(await run(()=>innerWidth)-w/zoom)<2)break;
      }
      await frame();
      const data=await run(checkLayout);
      fs.writeFileSync(path.join(tmp,tag+'.png'),(await wc.capturePage()).toPNG());
      return data;
    };
    result.wide=await sample(1480,860,1,'wide');
    result.large=await sample(2560,1368,1,'large');
    result.narrow=await sample(1260,900,1.5,'narrow');
    result.compact=await sample(1320,900,2,'compact');
    result.slots=await run(checkSlots);
    result.picker=await run(checkPicker);
    await frame();
    fs.writeFileSync(path.join(tmp,'picker.png'),(await wc.capturePage()).toPNG());
    result.add=await run(checkAdded);
    result.cloud=await run(checkCloud);
    result.privacy=await run(checkPrivacy);
    result.network=network;
    result.errors=await run(()=>errors);
    console.log(JSON.stringify(result,null,2));
    fs.writeFileSync(path.join(tmp,'results.json'),JSON.stringify(result,null,2));
    assert.deepEqual(network,[]);
    assert.deepEqual(result.errors,[]);
    assert.equal(result.renamed,'p6');
    assert.equal(result.deleted,'p6');
    assert.equal(result.undo,'p2');
    assert.equal(result.first,'p0');
    assert.equal(result.opened,'localPlaylistBack');
    assert.ok(result.list.count>0 && result.list.count<60 && result.list.scrollHeight>250000);
    assert.equal(result.returned.focus,'p48');
    assert.equal(result.returned.query,'清晨');
    assert.ok(result.returned.before>0 && Math.abs(result.returned.after-result.returned.before)<1);
    assert.ok(result.detail.top>1500 && Math.abs(result.detail.top-result.detail.restored)<1);
    for(const [name,width] of Object.entries({wide:1480,large:2560,narrow:840,compact:660})){
      const data=result[name];
      assert.ok(Math.abs(data.width-width)<2,name+' zoom');
      assert.equal(data.firstSlot,27);
      assert.ok(data.rowsHeight>50 && data.input>35 && !data.headerOverflow && !data.actionsOverflow);
    }
    assert.equal(result.wide.layout,'split');
    assert.equal(result.compact.layout,'page');
    assert.equal(result.compact.focus,'localPlaylistBack');
    const {middle,middleCount,...slots}=result.slots;
    assert.ok(middle>3000 && middleCount<60);
    assert.deepEqual(slots,{nextTab:1,previousTab:0,tabOnRemove:true,end:5000,skipMissing:4997,removed:5000,next:4997,duplicate:'s2',
      missing:'missing',restored:4997,sequence:['s2','missing','s4999','s5000'],home:0,wrapped:5000,first:0});
    assert.ok(result.picker.focus && result.picker.input>35 && result.picker.height>45);
    assert.deepEqual(result.add,{empty:'没有匹配的歌曲',selected:'s4800',added:'s4800',fallback:'playlistSearch',
      status:'没有匹配的歌单，换个名称试试',restored:'p48',query:'清晨48'});
    const {top,restored,...cloud}=result.cloud;
    assert.ok(top>960 && Math.abs(top-restored)<1);
    assert.deepEqual(cloud,{status:'找到 2 个歌单',query:'清晨48',focus:'mineBack',first:0,back:true,rendered:240});
    assert.deepEqual(result.privacy,{unchanged:['清晨','测试歌手6'],onEntry:'清晨',query:'',picker:'',focus:'privateQuick',all:50,
      clear:true,status:true,selection:'加入 1 首',detail:'p8',intact:true});
    app.exit(0);
  }).catch(error=>{console.error(error);app.exit(1);});
}

function setup() {
  window.errors=[];
  window.addEventListener('error',e=>errors.push(e.message));
  window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
  window.$=selector=>document.querySelector(selector);
  document.documentElement.dataset.theme='light';
  document.body.className='reduced-motion';
  Object.assign(document.body.dataset,{design:'glass',material:'default',finish:'clear',view:'browse'});
  for(const section of document.querySelectorAll('.view.active'))section.classList.remove('active');
  const view=$('#mineView');
  view.inert=false;
  view.classList.add('active');
  view.setAttribute('aria-hidden','false');
  view.dataset.browse='list';
  for(const selector of ['#libraryView .library-explorer','#mineView .library-tools']){
    $(selector).insertAdjacentHTML('beforeend','<div class="browse-switch"><details class="room-submenu"><summary>视图</summary></details></div>');
  }
  const tracks=Array.from({length:5011},(_,i)=>({id:'s'+i,title:'山海来信 '+i+' '+'很长的歌名'.repeat(12),artist:'测试歌手'+i,album:'测试专辑'}));
  const lists=Array.from({length:50},(_,i)=>({id:'p'+i,name:(i%2?'远行':'清晨')+i+' 喜爱的旋律'.repeat(7),items:i===48?tracks.slice(0,5001):[]}));
  lists[48].items[4997]=tracks[2];
  lists[48].items[4998]={id:'missing',title:'已失效的曲目'};
  localStorage.setItem('ripple-local-playlists',JSON.stringify(lists));
  const lookup=new Map(tracks.map(t=>[t.id,t]));
  window.state={tracks,mine:{loaded:true},mineDetailOperation:0,activeView:'mine'};
  window.queueTrackLookup=()=>lookup;
  window.indexedLibraryText=t=>LibrarySearch.text([t.title,t.artist,t.album]);
  window.toast=(_message,options)=>{window.undo=options?.action};
  window.motionAllowed=()=>false;
  window.UiMotion={content(){}};
  window.MusicFinder={bindMotion(){}};
  window.idOfFocus=()=>document.activeElement.dataset.id||document.activeElement.id||document.activeElement.tagName;
  window.key=(key,modifiers={})=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...modifiers}));
  window.search=(field,value)=>{
    field.focus();
    field.value=value;
    field.dispatchEvent(new InputEvent('input',{bubbles:true}));
  };
  window.nextFrame=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
}

async function checkCards() {
  document.dispatchEvent(new Event('DOMContentLoaded',{bubbles:true}));
  await nextFrame();
  const result={};
  const home=$('#mineHome'),field=$('#playlistSearch');
  $('[data-scope=local]').click();
  search(field,'清晨');
  key('ArrowDown');
  result.first=idOfFocus();
  $('[data-rename=p4]').click();
  document.activeElement.value='新名称';
  key('Enter');
  await nextFrame();
  result.renamed=idOfFocus();
  $('[data-delete=p2]').click();
  await nextFrame();
  result.deleted=idOfFocus();
  undo();
  await nextFrame();
  result.undo=idOfFocus();
  $('[data-layout=page]').click();
  search(field,'清晨');
  key('ArrowDown');
  key('End');
  const before=home.scrollTop;
  const start=performance.now();
  key('Enter');
  const rows=$('.local-playlist-rows');
  result.list={count:rows.children.length,scrollHeight:rows.scrollHeight,openMs:Math.round(performance.now()-start)};
  result.opened=idOfFocus();
  rows.scrollTop=1687;
  const top=rows.scrollTop;
  PlaylistWorkspace.back();
  result.returned={focus:idOfFocus(),query:field.value,before,after:home.scrollTop};
  $('[data-layout=split]').click();
  key('Enter');
  result.detail={top,restored:$('.local-playlist-rows')?.scrollTop};
  return result;
}

function checkLayout(){
  const view=$('#mineView'),detail=$('#localPlaylistDetail'),field=$('#playlistSearch');
  const rows=$('.local-playlist-rows'),actions=$('.local-detail-actions'),header=$('#mineView .library-header');
  const overflow=(node)=>Math.max(0,Math.ceil(node.getBoundingClientRect().right-view.getBoundingClientRect().right));
  return {width:innerWidth,height:innerHeight,viewWidth:view.clientWidth,paneWidth:detail.clientWidth,
    layout:view.dataset.playlistLayout,focus:idOfFocus(),top:rows.scrollTop,rowsHeight:rows.clientHeight,
    firstSlot:Number([...rows.children].find(r=>r.getBoundingClientRect().bottom>rows.getBoundingClientRect().top)?.dataset.slot),
    input:field.clientWidth,headerOverflow:overflow(header.querySelector('summary')),actionsOverflow:overflow(actions)};
}

function checkPicker(){
  PlaylistWorkspace.close();
  LocalPlaylistsUI.showDetail('p6');
  $('#playlistFirstSong').click();
  const field=$('.playlist-picker input');
  return {focus:document.activeElement===field,input:field.clientWidth,height:$('.playlist-candidates').clientHeight};
}

async function checkSlots(){
  const slot=()=>Number(document.activeElement.closest('.local-playlist-row')?.dataset.slot);
  const items=()=>LocalPlaylistsUI.read().find(p=>p.id==='p48').items;
  const rows=$('.local-playlist-rows');
  rows.scrollTop=203600;
  await nextFrame();
  const first=[...rows.children].find(r=>r.getBoundingClientRect().bottom>rows.getBoundingClientRect().top);
  const result={middle:Number(first.dataset.slot),middleCount:rows.children.length};
  first.querySelector('button').focus();
  key('ArrowRight');
  rows.scrollTop=100;
  await nextFrame();
  key('Tab');
  result.nextTab=slot()-result.middle;
  rows.scrollTop=100;
  await nextFrame();
  key('Tab',{shiftKey:true});
  result.previousTab=slot()-result.middle;
  result.tabOnRemove=document.activeElement.matches('[data-remove-item]');
  key('ArrowLeft');
  key('End');
  result.end=slot();
  key('ArrowUp');key('ArrowUp');
  result.skipMissing=slot();
  key('ArrowRight');
  document.activeElement.click();
  result.removed=items().length;
  result.next=slot();
  result.duplicate=items()[2].id;
  result.missing=items()[4997].id;
  undo();
  result.restored=slot();
  result.sequence=items().slice(-4).map(item=>item.id);
  key('Home');
  result.home=slot();
  key('ArrowLeft');key('ArrowUp');
  result.wrapped=slot();
  key('ArrowDown');
  result.first=slot();
  return result;
}
async function checkAdded(){
  const field=$('.playlist-picker input');
  search(field,'不存在的虚构歌曲');
  const empty=$('.playlist-candidates').textContent;
  search(field,'测试歌手4800');
  key('ArrowDown');
  const selected=document.activeElement.dataset.songId;
  document.activeElement.click();
  key('Enter',{ctrlKey:true});
  const added=document.activeElement.dataset.playIndex;
  PlaylistWorkspace.back();
  const filter=$('#playlistSearch');
  search(filter,'清晨48');
  $('[data-delete=p48]').click();
  await nextFrame();
  const fallback=idOfFocus();
  const status=$('.playlist-search-status').textContent;
  undo();
  await nextFrame();
  return {empty,selected,added,fallback,status,restored:idOfFocus(),query:filter.value};
}

// Simulate the provider hand-off only. No network, provider or user account.
async function checkCloud(){
  const grid=$('#mineQqGrid'),field=$('#playlistSearch'),rows=$('#mineDetailList');
  grid.innerHTML='<button class="playlist-card" data-platform="qq" data-playlist-id="p48"><strong>清晨48 云端</strong></button>';
  $('[data-scope=all]').click();
  await nextFrame();
  const card=grid.firstElementChild;
  function open(){
    PlaylistWorkspace.openCloud('qq',{id:'p48'});
    rows.dataset.rendered='240';
    rows.innerHTML='<div class="online-row">虚构曲目</div>'.repeat(240);
    PlaylistWorkspace.cloudReady();
  }
  const status=$('.playlist-search-status').textContent;
  open();
  const focus=idOfFocus(),first=rows.scrollTop;
  rows.scrollTop=967;
  const top=rows.scrollTop;
  PlaylistWorkspace.back();
  const back=document.activeElement===card;
  open();
  const restored=rows.scrollTop,rendered=PlaylistWorkspace.preferredCount();
  PlaylistWorkspace.back();
  return {status,query:field.value,focus,first,top,back,restored,rendered};
}

function checkPrivacy(){
  const change=enabled=>document.dispatchEvent(new CustomEvent('ripple:privacy-changed',{detail:{enabled}}));
  const field=$('#playlistSearch');
  search(field,'清晨');
  LocalPlaylistsUI.showDetail('p8');
  $('#playlistFirstSong').click();
  const ordinary=$('.playlist-picker input');
  search(ordinary,'测试歌手6');
  change(true);
  change(false);
  const unchanged=[field.value,ordinary.value];
  PlaylistWorkspace.back();
  PlaylistWorkspace.back();
  change(true);
  const onEntry=field.value;
  search(field,'清晨8');
  LocalPlaylistsUI.showDetail('p8');
  $('#playlistFirstSong').click();
  const picker=$('.playlist-picker input');
  search(picker,'测试歌手7');
  $('.playlist-candidates button').click();
  $('#privateQuick').focus();
  const saved=localStorage.getItem('ripple-local-playlists');
  const layout=localStorage.getItem('ripple-collection-layout');
  change(false);
  const result={unchanged,onEntry,query:field.value,picker:picker.value,focus:idOfFocus(),
    all:document.querySelectorAll('.local-playlist-card:not([hidden])').length,
    clear:$('#playlistSearchClear').hidden,status:$('.playlist-search-status').hidden,
    selection:$('.playlist-picker [data-add]').textContent,detail:$('#localPlaylistDetail').dataset.playlist,
    intact:saved===localStorage.getItem('ripple-local-playlists')&&layout===localStorage.getItem('ripple-collection-layout')};
  PlaylistWorkspace.back();
  PlaylistWorkspace.back();
  return result;
}
