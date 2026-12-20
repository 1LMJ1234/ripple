'use strict';
// electron tools/qa-experience.cjs <local-guide-page> <output>
// Verify all guide views, keys and local references in an isolated renderer.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const page=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
fs.mkdirSync(out,{recursive:true});
app.setPath('userData',path.join(out,'guide-profile'));
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('force-device-scale-factor','1');
const report={checks:[],errors:[],external:[],layout:[]};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
function assert(ok,msg){if(!ok)throw Error(msg);report.checks.push(msg);}
async function checkScenes({win,c,ev}){
  const key=async code=>{
    c.sendInputEvent({type:'keyDown',keyCode:code});c.sendInputEvent({type:'keyUp',keyCode:code});
    await wait(170);
  };
  const frame=async name=>fs.writeFileSync(path.join(out,name+'.png'),(await c.capturePage()).toPNG());
  win.setContentSize(1366,768);
  await ev("go(8);$('browse').click()");await wait(240);
  report.collection=await ev(`(async()=>{
    const tiles=Array.from($('tiles').children);
    if(!collection.open)return null;
    const images=tiles.map(b=>b.querySelector('img'));
    for(const img of images)img.loading='eager';
    await Promise.all(images.map(img=>img.decode()));
    if(images.some(img=>img.naturalWidth!==1180||img.naturalHeight!==780))return null;
    return {count:tiles.length,groups:$('filters').children.length,stages:scenes.filter(s=>s.stage).length};
  })()`);
  assert(report.collection?.count===31&&report.collection.groups===7&&report.collection.stages===4,'all 31 scenery captures decode at original size');
  await frame('collection');
  assert(await ev(`(()=>{
    const found=new Set();
    for(const b of [...$('filters').children].slice(1)){
      b.click();
      if(!subset.length||b.getAttribute('aria-pressed')!=='true'||subset.length!==$('tiles').children.length||subset.some(s=>s.group!==b.textContent))return false;
      for(const s of subset)found.add(s.name);
    }
    return found.size===31;
  })()`),'the six categories cover every scene once');
  await ev("$('filters').children[2].click();$('tiles').firstElementChild.click();$('landscape').decode()");
  await wait(350);
  assert(await ev("study.open&&subset.length===4&&$('sceneName').textContent===subset[0].name&&$('detail').textContent.includes('歌词舞台')"),'city stages open inside the filtered collection');
  await frame('study');
  await key('Left');
  assert(await ev("page===8&&position===3&&$('landscape').src===subset[3].src"),'navigation wraps only inside the selected category');
  await key('Right');
  assert(await ev("position===0&&page===8"),'next image does not navigate the guide behind the dialog');
  // Use a fake clipboard only in the isolated guide viewer.
  await ev(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.testCopy=text;}}});$('copyName').click()`);
  assert(await ev("window.testCopy===subset[0].name&&$('copyName').textContent==='已复制'"),'copies the exact scene name without touching the system clipboard');
  await ev("navigator.clipboard.writeText=async()=>{throw Error('Offline')};$('copyName').click()");
  assert(await ev("getSelection().toString()===subset[0].name"),'offline viewers without clipboard access select the name instead');
  await key('Escape');
  assert(await ev("!study.open&&collection.open&&document.activeElement===$('tiles').firstElementChild"),'closing the scene restores the selected tile');
  await ev("$('filters').children[3].click();$('tiles').firstElementChild.click()");
  assert(await ev("subset.length===1&&$('previousScene').hidden&&$('followingScene').hidden"),'a single scene hides redundant arrows');
  assert(await ev("$('backToGrid').click();document.activeElement===$('tiles').firstElementChild"),'focus is restored synchronously even if the close event is delayed');
  await ev("$('filters').firstElementChild.click()");
  for(const [w,h] of [[320,660],[390,844],[740,370],[768,670],[1280,660],[1920,1080]]){
    win.setContentSize(w,h);await wait(140);
    if(w===390)await frame('collection-narrow');
    const area=await ev(`(async()=>{
      const extra=el=>el.scrollWidth-el.clientWidth;
      const grid=extra(collection),left=$('tiles').firstElementChild.getBoundingClientRect();
      const shelf=collection.querySelector('.shelf').getBoundingClientRect();
      $('tiles').children[0].click();await $('landscape').decode();
      const img=$('landscape').getBoundingClientRect();
      return {grid,left:left.left,visible:shelf.bottom<innerHeight-46,extra:extra(study),height:study.scrollHeight-innerHeight,ratio:img.width/img.height};
    })()`);
    assert(area.grid<=1&&area.extra<=1&&area.left>0&&area.visible&&area.height<=1&&Math.abs(area.ratio-118/78)<.01,
      'scene grid and full image fit '+w+' x '+h+' '+JSON.stringify(area));
    if(w===390){
      await wait(365);await frame('study-narrow');
      const pt=await ev("(()=>{const b=$('landscape').getBoundingClientRect();return {x:Math.round(b.x+b.width*.72),y:Math.round(b.y+b.height*.5)}})()");
      c.sendInputEvent({type:'mouseDown',...pt,button:'left',clickCount:1});
      c.sendInputEvent({type:'mouseMove',x:pt.x-110,y:pt.y,modifiers:['leftButton']});
      c.sendInputEvent({type:'mouseUp',x:pt.x-110,y:pt.y,button:'left',clickCount:1});
      await wait(185);
      assert(await ev("study.open&&position===1&&$('sceneName').textContent===subset[1].name"),'dragging the image moves one scene');
    }
    await ev("$('backToGrid').click()");await wait(70);
    if(w===390)assert(await ev("document.activeElement===$('tiles').children[1]"),'returning from a swipe focuses the new scene');
  }
  await key('Escape');
  assert(await ev("!collection.open&&!study.open&&page===8&&document.activeElement===$('browse')"),'Esc returns to the previous chapter with focus on the entry');
}
async function run(){
  const win=new BrowserWindow({width:1100,height:760,useContentSize:true,show:false,skipTaskbar:true,webPreferences:{
    contextIsolation:true,sandbox:true,nodeIntegration:false,backgroundThrottling:false}});
  const c=win.webContents;
  c.session.setPermissionRequestHandler((_w,_p,respond)=>respond(false));
  c.session.webRequest.onBeforeRequest((request,cb)=>{
    const allowed=request.url===pathToFileURL(page).href||request.url.startsWith('data:');
    if(!allowed)report.external.push(request.url.slice(0,80));
    cb({cancel:!allowed});
  });
  c.on('console-message',(_,details)=>{if(details.level==='error')report.errors.push(details.message.slice(0,150));});
  const ev=expr=>c.executeJavaScript(expr,true);

  await win.loadFile(page);
  async function shot(w,h,id,label){
    win.setContentSize(w,h);
    await ev('go('+id+')');await wait(510);
    await ev("document.getElementById('photo').decode()");
    await ev("Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations===1).map(a=>a.finished.catch(()=>{}))).then(()=>true)");
    const area=await ev(`(()=>{
      const sheet=document.getElementById('screen').getBoundingClientRect();
      const vw=document.documentElement.clientWidth,vh=innerHeight;
      const overflow=Array.from(document.querySelectorAll('button,h1,header a,nav')).filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2).map(n=>n.textContent.slice(0,50));
      return {vw,vh,height:document.documentElement.scrollHeight,extra:document.documentElement.scrollWidth-vw,
        width:sheet.width,ratio:sheet.width/sheet.height,overflow};
    })()`);
    report.layout.push(area);
    assert(area.extra<=1&&Math.abs(area.ratio-1180/780)<.01&&area.width>=Math.min(420,area.vw*.89)&&!area.overflow.length,'unclipped guide at '+w+' px');
    if(area.vw>1000)assert(area.height<=area.vh+1,'desktop thumbnails stay visible at '+w+' px');
    fs.writeFileSync(path.join(out,label+'.png'),(await c.capturePage()).toPNG());
  }
  await shot(1366,768,0,'start');await shot(1180,780,5,'search');
  report.duet=await ev("!!slides[5].other");
  if(report.duet){
    await ev("$('folk').click();$('photo').decode()");await wait(500);
    assert(await ev(`active===slides[5].other&&!$('cases').hidden&&$('folk').getAttribute('aria-pressed')==='true'&&
      $('body').textContent.includes('茉莉花')&&$('photo').naturalWidth===1180&&$('photo').naturalHeight===780`),
      'the same search chapter switches to two recordings played through');
    assert(await ev(`(async()=>{
      const shot=$('photo'),list=active.src;
      $('steps').children[1].click();await shot.decode();
      const first=shot.naturalWidth===1180&&shot.src===active.pins[1][3].src&&shot.alt.includes('儿歌大全');
      $('steps').children[1].click();await shot.decode();
      const back=shot.src===list&&$('mark').hidden;
      $('steps').children[2].click();await shot.decode();
      return first&&back&&shot.naturalHeight===780&&shot.src===active.pins[2][3].src&&shot.alt.includes('儿歌多多');
    })()`),'two real player views switch to their own covers with a return to the results');
    await wait(530);
    await ev("Promise.all($('photo').getAnimations().map(a=>a.finished.catch(()=>{}))).then(()=>true)");
    assert(await ev("$('tip').textContent.includes('儿歌多多')&&!$('mark').hidden"),'QQ song and artist correspond to the second version');
    fs.writeFileSync(path.join(out,'duet.png'),(await c.capturePage()).toPNG());
    assert(await ev(`(async()=>{
      $('screen').click();await $('large').decode();
      const ok=$('large').src===active.pins[2][3].src&&$('zoomMark').style.inset===$('mark').style.inset;
      closeViewer();$('pop').click();await $('photo').decode();
      return ok&&$('photo').src===slides[5].src&&$('body').textContent.includes('晴天')&&$('pop').getAttribute('aria-pressed')==='true';
    })()`),'both examples keep the right highlights when enlarged and restore the first case');
  }
  await shot(1180,780,11,'browse-player');
  assert(await ev(`(async()=>{
    if(active.tab!=='播放栏'||selected!==0)return false;
    $('steps').children[1].click();await $('photo').decode();
    const open=$('photo').alt.includes('歌曲时间轴')&&$('photo').naturalWidth===1180&&$('photo').naturalHeight===780&&$('tip').textContent.includes('返回跳转前');
    $('steps').children[1].click();await $('photo').decode();
    return open&&$('photo').src===active.src&&$('mark').hidden&&$('tip').textContent.includes('查歌词');
  })()`),'the lyric search hotspot opens and closes the real timeline capture');
  assert(await ev(`(async()=>{
    const buttons=[...document.getElementById('chapters').children];
    for(const [index,b] of buttons.entries()){
      b.click();
      const photo=document.getElementById('photo');await photo.decode();
      if(document.getElementById('reel').hidden!==(index!==buttons.length-1))return false;
      if(photo.naturalWidth!==1180||photo.naturalHeight!==780||b.getAttribute('aria-current')!=='true')return false;
      const items=document.getElementById('steps').children;
      for(const pin of items){
        if(pin.getAttribute('aria-pressed')!=='true')pin.click();
        if(document.getElementById('mark').hidden||!document.getElementById('tip').textContent)return false;
      }
    }
    return buttons.length===13;
  })()`),'all thirteen captures decode with position guides');
  await ev("document.getElementById('screen').click()");
  assert(await ev("document.querySelector('dialog:modal')!==null"),'full size screenshot opens');
  assert(await ev(`(()=>{
    const {width,height}=$('large').getBoundingClientRect();
    return width>960&&height<=innerHeight-82&&Math.abs(width/height-1180/780)<.01&&
      !$('zoomMark').hidden&&$('zoomMark').style.inset===$('mark').style.inset;
  })()`),'selected control remains marked at full size');
  c.sendInputEvent({type:'keyDown',keyCode:'Right'});c.sendInputEvent({type:'keyUp',keyCode:'Right'});await wait(110);
  assert(await ev('page===0&&$("large").src===$("photo").src'),'arrow keys traverse screenshots and wrap');
  c.sendInputEvent({type:'keyDown',keyCode:'Escape'});c.sendInputEvent({type:'keyUp',keyCode:'Escape'});await wait(170);
  report.afterEscape=await ev('({open:$("viewer").open,focus:document.activeElement.id})');
  assert(!report.afterEscape.open&&report.afterEscape.focus==='screen','Esc restores viewer focus');
  await shot(920,690,2,'quick');await shot(390,844,3,'phone');await shot(350,805,6,'narrow');
  await shot(350,805,11,'narrow-player');
  await shot(350,805,12,'narrow-close');
  assert(await ev("document.getElementById('reel').getBoundingClientRect().height<26"),'closing comparison link fits in the narrow caption');
  const chapter=report.duet?5:11,entry=report.duet?2:1;
  await ev(`go(${chapter},true);$('steps').children[${entry}].click();$('screen').click();$('large').decode()`);
  await wait(180);
  report.zoom=await ev(`(()=>{
    const img=$('large').getBoundingClientRect(),pane=$('pan'),area=pane.getBoundingClientRect();
    const [x,y,w,h]=active.pins[${entry}][3].rect;
    return {native:pane.classList.contains('original'),width:img.width,height:img.height,scroll:pane.scrollLeft,
      centerError:Math.abs(img.left+x+w/2-(area.left+pane.clientWidth/2)),page};
  })()`);
  const z=report.zoom;
  assert(z.native&&z.width===1180&&z.height===780&&z.centerError<2&&z.scroll>70,'narrow screen opens the selected player at its original size and position');
  const panAt=await ev(`(()=>{const b=$('pan').getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};})()`);
  c.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...panAt});
  c.sendInputEvent({type:'mouseMove',x:panAt.x+63,y:panAt.y,modifiers:['leftButtonDown']});
  c.sendInputEvent({type:'mouseUp',x:panAt.x+63,y:panAt.y,button:'left',clickCount:1});await wait(180);
  assert(await ev(`$('viewer').open&&$('pan').scrollLeft<${z.scroll}-45&&page===${chapter}`),'a pointer drag pans the screenshot without closing or changing chapters');
  const startX=await ev("$('pan').scrollLeft");
  c.sendInputEvent({type:'keyDown',keyCode:'Right'});c.sendInputEvent({type:'keyUp',keyCode:'Right'});await wait(180);
  assert(await ev(`$('pan').scrollLeft>${startX}+60&&page===${chapter}`),'arrows pan the original frame');
  await ev("$('pan').scrollTop=180");
  await wait(250);
  fs.writeFileSync(path.join(out,'zoom-narrow.png'),(await c.capturePage()).toPNG());
  assert(await ev(`(()=>{
    $('scale').click();const p=$('pan'),width=$('large').getBoundingClientRect().width;
    const ok=!p.classList.contains('original')&&width<=innerWidth&&p.scrollLeft===0&&p.scrollTop===0;
    $('scale').click();$('return').click();
    return ok&&!$('viewer').open&&document.activeElement===$('screen');
  })()`),'fit returns to a whole frame and close restores the selected page');
  for(const [width,height] of [[320,660],[481,760],[768,670],[1024,768],[1280,660],[1280,720],[1536,864],[1920,1080]]){
    win.setContentSize(width,height);await wait(165);
    const overflow=await ev(`(()=>{
      const out=[];
      for(const [index,slide] of slides.entries()){
        for(const second of slide.other?[false,true]:[false]){
          go(index,second);
          for(let n=0;n<active.pins.length;n++){
            hint(n);
            const root=document.documentElement;
            if(root.scrollWidth>root.clientWidth+1||(innerWidth>1000&&root.scrollHeight>innerHeight+1)||
               [...document.querySelectorAll('header a,h1,button,nav,figcaption')].some(el=>el.clientWidth>0&&el.scrollWidth>el.clientWidth+2))out.push([index,n,second,root.scrollWidth,root.scrollHeight]);
          }
        }
      }
      return out;
    })()`);
    assert(!overflow.length,'all chapters and hints fit at '+width+' x '+height+(overflow.length?' '+JSON.stringify(overflow):''));
  }
  await checkScenes({win,c,ev});
  const links=await ev('[...document.links].map(e=>e.getAttribute("href"))');
  assert(links.length===3&&links.every(s=>path.basename(s)===s&&fs.existsSync(path.join(path.dirname(page),s))),'all three companion files are present');
  assert(!report.external.length&&!report.errors.length,'only embedded images and local code');
  report.ok=true;
}
app.whenReady().then(run).catch(e=>{report.error=String(e.stack||e)}).finally(()=>{
  fs.writeFileSync(path.join(out,'guide-check.json'),JSON.stringify(report,null,2));
  app.exit(report.ok?0:1);
});
