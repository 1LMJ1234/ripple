/* Non-modal tuning shares the player clock and the existing setting owners.
   It has no audio graph and never mounts more than one stage thumbnail. */
(() => {
  'use strict';
  const pref='ripple-player-tuning';
  const byId=id=>document.getElementById(id);
  const panel=document.createElement('aside');
  panel.id='playerTuning';panel.hidden=true;
  panel.setAttribute('role','dialog');panel.setAttribute('aria-label','播放快调');
  const root=document.body;
  root.append(panel);
  let position={side:'right',pin:false};
  try{
    const value=JSON.parse(localStorage.getItem(pref));
    if(value)position={side:value.side==='left'?'left':'right',pin:value.pin===true};
  }catch{}
  const studio=window.ListeningStudio;
  let tab='lyrics',trigger=null,chosenScene='',audition=null,model,revision='',ticker,idle,entranceFrame;
  let stageSession={};
  let detail=false,base=null,routeMenu=null,releaseGains=null;
  let openedIn='',initial,comparing=false;
  let stagePage=-1,stageGroup='all',lastSample='',sample,renderQueued=false;
  const narrow=matchMedia('(max-width:1050px)');
  // Only animate user-initiated transitions. Clock updates do not replay them.
  const calm=()=>state.motionStyle==='calm';
  const distance=()=>UiMotion.motionProfile(state.motionStyle).travel;
  const towardEdge=(factor=1)=>(position.side==='left'?-1:1)*factor*distance()+'px 0px';
  const travel=(node,frames,ms=UiMotion.timing('page'),id='tune-arrive')=>{
    if(!motionAllowed()||panel.hidden||!node.isConnected)return;
    node.getAnimations().filter(a=>a.id===id).forEach(a=>a.cancel());
    const animation=node.animate(frames,{duration:ms,easing:UiMotion.layoutEasing});
    animation.id=id;
    UiMotion.alignLayout(animation);
    return animation;
  };
  // Keep type, buttons and hit targets at their native scale. Only the
  // dimensions of the sheet change. Reserve the destination immediately so
  // the underlying scene and artwork move once, on the shared layout clock.
  let sizing;
  function stopSizing(){
    if(!sizing)return;
    const active=sizing;
    sizing=null;
    active.cancel();
    delete panel.dataset.tuneResize;
  }
  function beginSizing(){
    const start={width:panel.offsetWidth,height:panel.offsetHeight};
    stopSizing();
    return start;
  }
  function resizeSheet(start){
    if(calm()||!motionAllowed())return;
    const from={},to={},end={width:panel.offsetWidth,height:panel.offsetHeight};
    for(const key of ['width','height']){
      if(!start[key]||!end[key]||start[key]===end[key])continue;
      from[key]=start[key]+'px';to[key]=end[key]+'px';
    }
    if(!from.width&&!from.height)return;
    const active=travel(panel,[from,to],UiMotion.timing('mode'),'tune-size');
    if(!active)return;
    sizing=active;
    panel.dataset.tuneResize=String(end.width);
    // Cancelling an animation on a system preference change can stop
    // rendering before the next cancel event. Release the reservation in
    // the same microtask, and leave a newer animation alone.
    const settled=()=>{
      if(sizing!==active)return;
      sizing=null;
      delete panel.dataset.tuneResize;
    };
    active.finished.then(settled,settled);
  }
  window.addEventListener('resize',stopSizing,{passive:true});
  const enter=dir=>travel(content,[
    {opacity:calm() ? .62 : .24,translate:dir*distance()*1.8+'px 0'},
    {opacity:1,translate:'0 0'}
  ]);
  // The standard layout gives the sheet its own lane. Move its edge at the
  // same rate as the lyrics and jacket instead of fading it over the last word.
  const followPlayer=()=>!calm()&&root.dataset.playerShell==='standard';
  const beyondEdge=()=>position.side==='left'?'-100% 0px':'100% 0px';
  const rest={opacity:1,translate:'0px 0px'};
  function visiblePose(){
    const style=getComputedStyle(panel);
    return {opacity:style.opacity,translate:style.translate};
  }
  function slideIn(previous){
    const follow=followPlayer();
    const start=previous||{opacity:calm() ? .65 : .25,translate:follow?beyondEdge():towardEdge(1.5)};
    travel(panel,[start,rest],UiMotion.timing(follow?'mode':'page'));
  }
  const order=['lyrics','stage','visual'];
  const direction=(to,from)=>Math.sign(order.indexOf(to)-order.indexOf(from));
  const glyphs={
    lyrics:'M4 5h16M4 10h11M4 15h7M4 20h6M16 18V8l5-1v3l-5 1M16 18c0 3-5 3-5 0 0-2 5-3 5 0',
    stage:'M3 4h18v15H3zM8 4c1 5-1 8-5 10M16 4c-1 5 1 8 5 10M7 19v-2m10 2v-2M8 21h8',
    visual:'M3 5h18v14H3zM3 16l6-6 5 5 2-2 5 4M17.7 8.8a1.6 1.6 0 1 1-3.2 0 1.6 1.6 0 1 1 3.2 0',
    other:'m6 9 6 6 6-6',
    undo:'m8 4-5 5 5 5M3 9h11a5.5 5.5 0 1 1 0 11h-4',
    side:'M4 4h16v16H4zM10 4v16M13.5 12H17m-2-2 2 2-2 2',
    pin:'M9 4h6m-5 0-1 7-3 3v1h12v-1l-3-3-1-7M12 15v6',
    close:'M6 6l12 12M6 18 18 6', back:'m14 6-6 6 6 6',next:'m10 6 6 6-6 6',
    replay:'M5 10a7 7 0 1 1 1 7M5 5v5h5',
    full:'M4 12h15m-6-6 6 6-6 6',
    tune:'M4 8h5m5 0h6M4 16h7m5 0h4M9 8a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0M11 16a2.5 2.5 0 1 1 5 0 2.5 2.5 0 1 1-5 0'
  };
  const icon=id=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+glyphs[id]+'"/></svg>';
  const control=(id,text,run,cls='')=>{
    const b=document.createElement('button');
    b.type='button';b.dataset.tool=id;b.className=cls;b.textContent=text;b.onclick=run;
    return b;
  };
  const el=(name,cls,text)=>{
    const node=document.createElement(name);
    if(cls)node.className=cls;
    if(text)node.textContent=text;
    return node;
  };
  const tool=(id,text,run)=>{
    const b=control(id,'',run,'qt-icon');b.innerHTML=icon(id);
    b.title=text;b.setAttribute('aria-label',text);return b;
  };
  const keep=()=>{try{localStorage.setItem(pref,JSON.stringify(position));}catch{}};
  const head=el('div','qt-head'),pages=el('div','qt-tabs'),content=el('div','qt-content'),footer=el('div','qt-foot');
  const badge=tool('tune','展开播放快调',()=>{fold(false);pages.querySelector('[aria-pressed=true]').focus();});
  const pin=tool('pin','展开并固定',()=>{position.pin=!position.pin;keep();place();});
  const side=tool('side','换到左侧',()=>{
    const before=panel.getBoundingClientRect().left;
    stopSizing();
    position.side=position.side==='left'?'right':'left';keep();place();
    panel.getAnimations().filter(a=>a.id==='tune-arrive').forEach(a=>a.cancel());
    const delta=before-panel.getBoundingClientRect().left;
    if(calm()){slideIn();return;}
    travel(panel,[{translate:delta+'px 0px'},{offset:.46,scale:.96,opacity:.83},
      {translate:'0px 0px',scale:1,opacity:1}],UiMotion.timing('mode'));
  });
  for(const [id,title] of [['lyrics','歌词'],['stage','舞台'],['visual','画面']]){
    const button=control(id,title,()=>{
      if(id===tab)return;
      const dir=direction(id,tab);
      const box=beginSizing();
      tab=id;stagePage=-1;detail=false;base=null;place();draw();
      resizeSheet(box);enter(dir);
    });
    button.insertAdjacentHTML('afterbegin',icon(id));
    if(id==='visual')prepareVisual(button);
    pages.append(button);
  }
  const title=el('h2','qt-label','快调'),modeLabel=el('small','qt-mode'),tools=el('div','qt-tools');
  title.append(modeLabel);
  pages.setAttribute('role','group');pages.setAttribute('aria-label','快调内容');
  pages.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey||!['Home','End','ArrowLeft','ArrowRight'].includes(e.key))return;
    const items=[...pages.children],i=items.indexOf(e.target);
    const next=e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowLeft'?-1:1)+items.length)%items.length;
    e.preventDefault();items[next].focus();items[next].click();
  });
  const undo=tool('undo','撤销',()=>{const pos=location();if(EditSession.undo()&&tab==='lyrics'){draw();restore(pos);}});
  EditSession.subscribe(()=>{
    const edit=EditSession.peek();
    undo.disabled=!edit;
    undo.title=edit?.label?'撤销 · '+edit.label:'撤销';
    undo.setAttribute('aria-label',undo.title);
  });
  tools.append(undo,side,pin,tool('close','关闭快调',()=>close(true)));
  head.append(title,pages,tools);
  panel.append(badge,head,content,footer);
  function resetIdle(){
    clearTimeout(idle);
    if(panel.hidden||!narrow.matches||panel.hasAttribute('data-fold')||routeMenu?.hidden===false)return;
    idle=setTimeout(()=>{
      if(panel.matches(':hover')||panel.matches(':focus-within')&&document.activeElement.matches(':focus-visible')||
        panel.querySelector('select:open,input:active,[data-range-drag]')){resetIdle();return;}
      fold(true);
    },3400);
  }
  // The outgoing sheet can stay visible after focus has moved. Its clearance
  // belongs to the same lifetime, including a cancellation or instant return.
  function reserve(active){
    const dock=active&&position.pin&&!narrow.matches;
    const next=dock?'tuneDock':active?'tuneFloat':null;
    for(const key of ['tuneDock','tuneFloat']){
      if(key!==next)delete root.dataset[key];
      else if(root.dataset[key]!==position.side)root.dataset[key]=position.side;
    }
    root.toggleAttribute('data-tune-detail',active&&detail);
  }
  function fold(value){
    UiMotion.stopWorkspace();stopSizing();
    panel.toggleAttribute('data-fold',value);reserve(!value);
    if(value){disposePreview();cancelAnimationFrame(entranceFrame);scheduleFocusVisibilityCheck();
      travel(panel,[{opacity:.35,scale:calm() ? 1 : .76},{opacity:1,scale:1}],UiMotion.timing('menu'));
    }
    else {draw();resetIdle();slideIn();}
  }
  function place(){
    panel.dataset.side=position.side;
    panel.toggleAttribute('data-detail',detail);
    side.title=position.side==='left'?'换到右侧':'换到左侧';side.setAttribute('aria-label',side.title);
    pin.setAttribute('aria-pressed',String(position.pin));
    pin.title=position.pin?'取消固定':'展开并固定';pin.setAttribute('aria-label',pin.title);
    panel.toggleAttribute('data-fixed',position.pin);
    reserve(!panel.hidden&&!panel.hasAttribute('data-fold'));
    if(!narrow.matches&&panel.hasAttribute('data-fold'))fold(false);
    resetIdle();
  }
  function disposePreview(){
    releaseGains?.();releaseGains=null;
    audition?.dispose();audition=null;
  }
  let departure;
  function finishDeparture(){
    if(!departure)return;
    departure.onfinish=departure.oncancel=null;departure.cancel();departure=null;
    panel.removeAttribute('data-leaving');panel.inert=false;
    content.replaceChildren();footer.replaceChildren();
  }
  function close(restore=false,transferring=false){
    if(panel.hidden)return;
    if(!transferring)UiMotion.stopWorkspace();
    stopSizing();EditSession.finish();
    const animate=restore&&motionAllowed()&&!document.hidden&&!panel.hasAttribute('data-fold');
    if(transferring)panel.inert=true;
    else if(animate){
      const follow=followPlayer();
      const start=visiblePose();
      panel.getAnimations().filter(a=>a.id==='tune-arrive').forEach(a=>a.cancel());
      panel.setAttribute('data-leaving','');panel.inert=true;
      departure=panel.animate([start,{opacity:0,translate:follow?beyondEdge():towardEdge(2)}],
        {duration:UiMotion.timing(follow?'page':'exit'),easing:follow?UiMotion.layoutEasing:'ease-in',fill:'both'});
      departure.id='tune-leave';
      UiMotion.alignLayout(departure);
      departure.onfinish=departure.oncancel=finishDeparture;
    }else{content.replaceChildren();footer.replaceChildren();}
    watchProof.disconnect();panel.hidden=true;clearInterval(ticker);clearTimeout(idle);cancelAnimationFrame(entranceFrame);
    disposePreview();
    if(!transferring||root.dataset.settingsLayout==='side')reserve(false);
    panel.removeAttribute('data-fold');
    trigger?.setAttribute('aria-expanded','false');
    if(restore){noteUserActivity();if(trigger?.isConnected)trigger.focus({preventScroll:true});}
    trigger=null;chosenScene='';stagePage=-1;sample=null;routeMenu=null;detail=false;base=null;scheduleFocusVisibilityCheck();
  }
  function open(kind,anchor,scene,saved){
    UiMotion.stopWorkspace();
    const interrupted=departure&&visiblePose();
    finishDeparture();
    if(!studio?.ready)return;
    if(!panel.hidden&&trigger===anchor&&tab===kind&&!panel.hasAttribute('data-fold')&&!scene){close(true);return;}
    const box=panel.hidden||panel.hasAttribute('data-fold')?null:beginSizing();
    const dir=direction(kind,tab);
    trigger?.setAttribute('aria-expanded','false');
    trigger=anchor;trigger?.setAttribute('aria-expanded','true');trigger?.setAttribute('aria-controls',panel.id);
    if(!saved){base=null;detail=false;stageSession={};}
    if(panel.hidden||saved)expandedProof=saved?.position?.expandedProof;
    initial=saved?.initial||studio.quickRead();comparing=false;
    tab=kind;openedIn=root.dataset.playerShell;
    if(scene)chosenScene=scene;
    panel.hidden=false;panel.removeAttribute('data-fold');place();draw(0);
    if(!panel.hasAttribute('data-workspace-flight')){
      if(box){resizeSheet(box);enter(dir);}
      else slideIn(interrupted);
    }
    noteUserActivity();
    clearInterval(ticker);ticker=setInterval(refresh,260);
    pages.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  }
  function refresh(){
    if(panel.hidden||document.hidden)return;
    if(state.activeView!=='player'||state.sceneViewing||root.classList.contains('panel-open')){close();return;}
    if(panel.hasAttribute('data-fold')||root.classList.contains('duet-navigation'))return;
    const key=[root.dataset.playerShell,root.dataset.singleMode,root.dataset.studioStage,state.trackSelectionGeneration,state.scene].join('|');
    if(key!==revision){
      if(!revision||state.scene!==revision.split('|').pop())chosenScene='';
      draw();return;
    }
    if(sample&&lastSample!==sampleKey())showSample(true);
  }
  // Compact proof follows the available scrollport, never the current line.
  // A font audition or a verse change must not move the open picker.
  let expandedProof;
  function syncProof(){
    const figure=sample?.closest('.qt-proof');
    if(!figure||panel.hidden||!content.clientHeight)return;
    const button=figure.querySelector('.qt-disclosure');
    const expanded=expandedProof??content.clientHeight>=334;
    if(button.getAttribute('aria-expanded')!==String(expanded)){
      button.setAttribute('aria-expanded',String(expanded));
      button.setAttribute('aria-label',button.title=expanded?'收起歌词预览':'展开完整歌词预览');
      figure.toggleAttribute('data-compact',!expanded);
    }
    const h=figure.offsetHeight;
    const stay=h>0&&content.clientHeight>=h+(expanded?182:142);
    content.toggleAttribute('data-keep-proof',stay);
    if(stay&&content.style.getPropertyValue('--proof-height')!==h+'px')
      content.style.setProperty('--proof-height',h+'px');
  }
  const watchProof=new ResizeObserver(syncProof);
  content.addEventListener('scroll',()=>content.toggleAttribute('data-scrolled',content.scrollTop>2),{passive:true});
  function draw(y=panel.dataset.page===tab?content.scrollTop:0){
    watchProof.disconnect();content.removeAttribute('data-keep-proof');
    disposePreview();cancelAnimationFrame(entranceFrame);
    model=studio.quickRead();sample=null;prospect=null;
    modeLabel.textContent=model.label;
    if(initial?.id!==model.id)initial=model;
    comparing=false;
    revision=[root.dataset.playerShell,root.dataset.singleMode,root.dataset.studioStage,state.trackSelectionGeneration,state.scene].join('|');
    const old=content.contains(document.activeElement)?document.activeElement.dataset.tool:null;
    routeMenu=null;
    content.replaceChildren();footer.replaceChildren();
    for(const b of pages.children)b.setAttribute('aria-pressed',String(b.dataset.tool===tab));
    panel.dataset.page=tab;
    if(tab==='lyrics')lyrics();
    else if(tab==='stage'){if(detail)stageDetail();else stages();}
    else visuals();
    // Resolve the compact preview only once the rows and footer give the
    // sheet its final height. An isolated preview initially measures 68px,
    // which clamps a saved scroll offset to zero before ResizeObserver runs.
    if(sample)syncProof();
    content.scrollTop=y;
    if(old)Array.from(content.querySelectorAll('[data-tool]')).find(b=>b.dataset.tool===old)?.focus({preventScroll:true});
  }
  function location(){
    const focus=document.activeElement;
    return {scroll:content.scrollTop,tool:focus?.dataset.tool,comparing,expandedProof};
  }
  function restore(saved){
    if(!saved)return;
    content.scrollTop=saved.scroll||0;
    const target=[...panel.querySelectorAll('[data-tool]')].find(n=>n.dataset.tool===saved.tool&&!n.disabled&&n.getClientRects().length);
    (target||pages.querySelector('[aria-pressed=true]'))?.focus({preventScroll:true});
    if(saved.comparing&&sample&&!comparing)toggleCompare();
  }
  function resume(saved){
    if(!saved||!studio.ready)return;
    stagePage=saved.stagePage;stageGroup=saved.stageGroup;
    detail=saved.detail;base=saved.base;stageSession=saved.stageSession||{};
    open(saved.tab,saved.trigger,saved.chosenScene,saved);
    restore(saved.position);
  }
  function leaveTo(section,studioPage,source){
    const origin=trigger;
    const snapshot={tab,stageSession,trigger:origin,chosenScene,initial,detail,base,stagePage,stageGroup,
      position:{...location(),tool:source||document.activeElement?.dataset.tool}};
    EditSession.handoff(snapshot);
    const screen=byId('effectPanel');
    UiMotion.transferWorkspace(panel,screen,true,transfer=>{
      close(false,transfer);
      if(studioPage)studio.openMenu(studioPage,true,origin,studioPage==='歌词字体'?'#modeLyricSize':null);
      else if(!UiLayout.openDestination(section,{origin})){
        resume(EditSession.take());return;
      }
      byId('settingsBack').title=snapshot.detail?'返回原处精调':'返回快调';
      screen.dataset.fromTuning=snapshot.detail?'detail':'quick';
    },()=>{
      panel.inert=false;
      if(panel.hidden){reserve(false);content.replaceChildren();footer.replaceChildren();}
    });
    if(!screen.classList.contains('open'))return;
    if(tab==='stage'&&section==='listening:#stageLibrary'&&source!=='more')requestAnimationFrame(()=>{
      if(screen.classList.contains('open')&&screen.dataset.settingsDestination==='#stageLibrary'){
        StageBrowser.edit(byId('stageLibrary'),snapshot.stageSession);
      }
    });
  }
  function more(title,section,studioPage){
    const next=control('more',title,()=>leaveTo(section,studioPage,'more'),'qt-link');
    next.insertAdjacentHTML('beforeend',icon('full'));footer.append(next);
  }
  function dismissChoice(focus=false){
    if(!routeMenu||routeMenu.hidden)return false;
    routeMenu.hidden=true;
    const b=footer.querySelector('[data-tool=other]');
    b?.setAttribute('aria-expanded','false');
    if(focus)b?.focus({preventScroll:true});
    resetIdle();
    return true;
  }
  function expand(value,tool){
    if(detail===value)return;
    UiMotion.stopWorkspace();
    const box=beginSizing(),compare=comparing;
    if(value)base={...location(),tool:tool||'detail'};
    detail=value;
    place();draw(0);
    if(value){
      const field=content.querySelector('[data-tool=weight], [data-tool=musicGlow], [data-stage-gain]');
      (field||footer.querySelector('[data-tool=return]'))?.focus({preventScroll:true});
      // Keep the first editable field clear of the sticky proof and footer.
      field?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
      if(compare&&sample)toggleCompare();
    }else{restore(base);base=null}
    resizeSheet(box);
    enter((position.side==='left'?1:-1)*(value?1:-1));
  }
  function detailAction(label,section,studioPage){
    if(detail){
      const back=control('return','返回快调',()=>expand(false),'qt-link');
      back.insertAdjacentHTML('afterbegin',icon('back'));
      footer.append(back);
      const full=control('all','全部设置',()=>leaveTo(section,studioPage,'all'),'qt-link qt-primary');
      full.insertAdjacentHTML('beforeend',icon('full'));footer.append(full);return;
    }
    const execute=(route,from)=>route==='full'?leaveTo(section,studioPage,from):expand(true,from);
    const group=el('div','qt-route');
    const primary=control('detail',label,()=>execute(EditSession.preferred,'detail'),'qt-primary');
    function showChoice(last=false){
      change.setAttribute('aria-expanded','true');
      routeMenu.hidden=false;
      (last?pref:once).focus({preventScroll:true});
      travel(routeMenu,[{opacity:0,translate:'0 '+distance()+'px',scale:calm() ? 1 : .96},
        {opacity:1,translate:'0 0',scale:1}],UiMotion.timing('menu'));
    }
    const change=tool('other','精调打开方式',()=>{if(!dismissChoice(true))showChoice()});
    primary.title=EditSession.preferred==='full'?'直达完整设置':'原处展开';
    primary.setAttribute('aria-label',label+' · '+primary.title);
    change.setAttribute('aria-controls','quickDetailOnce');change.setAttribute('aria-expanded','false');
    group.append(primary,change);
    const alt=EditSession.preferred==='inline'?'full':'inline';
    routeMenu=el('div','qt-once');routeMenu.id='quickDetailOnce';routeMenu.hidden=true;
    const once=control('once',alt==='full'?'本次直达完整设置':'本次原处展开',()=>execute(alt,'other'));
    const pref=control('route-pref','更改默认方式',()=>leaveTo('visual:#entryLayoutSettings',null,'other'));
    routeMenu.setAttribute('role','group');
    routeMenu.setAttribute('aria-label','精调打开方式');
    routeMenu.append(once,pref);group.append(routeMenu);footer.prepend(group);
    group.onkeydown=e=>{
      if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      const arrow=e.key==='ArrowUp'||e.key==='ArrowDown';
      if(arrow&&routeMenu.hidden){
        e.preventDefault();showChoice(e.key==='ArrowUp');return;
      }
      if(routeMenu.hidden||(!arrow&&e.key!=='Home'&&e.key!=='End'))return;
      e.preventDefault();
      const last=arrow?e.target===once:e.key==='End';
      (last?pref:once).focus({preventScroll:true});
    };
    // Tab and pointer dismissal keep their natural destination. Escape
    // returns to the arrow via stepBack without also closing the sheet.
    group.onfocusout=()=>queueMicrotask(()=>{
      if(group.isConnected&&routeMenu&&group.contains(routeMenu)&&
        !routeMenu.contains(document.activeElement)&&document.activeElement!==change)dismissChoice();
    });
  }
  function stepBack(){
    if(dismissChoice(true))return;
    if(comparing&&sample){toggleCompare();return;}
    if(detail)expand(false);
    else close(true);
  }
  function toggleCompare(){
    comparing=!comparing;
    const button=content.querySelector('[data-tool=compare]');
    if(button)syncCompare(button);
    showSample(true);
  }
  function syncCompare(button){
    button.textContent=comparing?'返回当前':'查看原样';
    button.setAttribute('aria-pressed',String(comparing));
  }
  function section(title){
    const wrap=el('section','qt-section');
    if(title)wrap.append(el('h3','',title));
    content.append(wrap);return wrap;
  }
  function scope(group,title){
    const wrap=el('div','qt-scope'),b=control('scope-'+group,'',()=>{
      studio.setScope(group,!model.local[group]);draw();
      content.querySelector('[data-tool="scope-'+group+'"]')?.focus({preventScroll:true});
    });
    TypeControls.scopeButton(b,model,group,title);
    const host=section();wrap.append(el('h3','',title),b);host.append(wrap);return host;
  }
  function pair(name,title,items,value,run,host){
    const row=el('div','qt-field'),group=el('div','qt-pair');
    group.setAttribute('role','group');group.setAttribute('aria-label',title);
    for(const [key,text]of items){
      const b=control(name+'-'+key,text,()=>{
        for(const n of group.children)n.setAttribute('aria-pressed',String(n===b));
        run(key);
      });
      b.setAttribute('aria-pressed',String(key===value));
      group.append(b);
    }
    row.append(el('span','',title),group);host.append(row);
  }
  function choices(name,title,items,value,run,host=content){
    const label=el('label','qt-field'),select=el('select');select.dataset.tool=name;
    for(const [key,text] of items){
      const option=new Option(text,key);
      if(name==='font'&&LYRIC_FONTS[key])option.style.fontFamily=LYRIC_FONTS[key].family;
      select.add(option);
    }
    if(name==='font'||name==='appearance')TypeControls.audition(select,id=>{
      if(!sample||panel.hidden||!select.isConnected)return;
      prospect=id==null?null:{key:name,value:id,label:select.querySelector('option[value="'+CSS.escape(id)+'"]')?.textContent};
      showSample(name==='appearance'&&id!=null);
    });
    select.value=String(value);select.onchange=()=>run(select.value);
    label.append(el('span','',title),select);host.append(label);
    return select;
  }
  let prospect=null;
  const sampleKey=()=>state.lyricToken+'|'+state.lyricIndex+'|'+(state.lyrics[state.lyricIndex]?.text||'');
  function showSample(play=false){
    cancelAnimationFrame(entranceFrame);lastSample=sampleKey();
    const view=prospect?{...model,[prospect.key]:prospect.value}:comparing?initial:model;
    const line=studio.previewLine(),now=performance.now(),target=sample;
    const proof=target.closest('.qt-proof');
    proof.toggleAttribute('data-original',comparing);
    proof.dataset.readingLayout=view.readingStyle||'';
    proof.querySelector('small').textContent=prospect?'试看 · '+prospect.label:comparing?'打开时':state.lyrics.length?'当前歌词':'示例歌词';
    const after=proof.querySelector('.qt-next-line');
    after.textContent=state.lyrics[state.lyricIndex+1]?.text||'';
    after.hidden=!after.textContent;
    target.style.fontFamily=LYRIC_FONTS[view.font]?.family||'var(--lyric-font-family)';
    target.style.fontWeight=view.weight||500;
    target.style.letterSpacing=view.letterSpace/100+'em';
    target.style.lineHeight=String(1.35*view.lineSpace/100);
    target.style.webkitTextStrokeWidth=view.stroke+'px';
    target.style.fontSize=20*view.size/100+'px';
    // Keep complete words and punctuation in a compact proof. The full view
    // uses the exact type size and companion line again.
    target.style.setProperty('--proof-size',Math.max(13,Math.min(17,view.size*.145))+'px');
    const leftPage=['panes','turnscale','prose'].includes(view.readingStyle);
    target.style.textAlign=view.id==='lyrics'&&view.alignment!=='layout'?view.alignment:leftPage?'left':'center';
    after.style.textAlign=target.style.textAlign;
    const kind=view.appearance;
    if(target.dataset.hierarchy!==view.hierarchy){
      target.dataset.hierarchy=view.hierarchy;delete target.dataset.effectStamp;
    }
    const paint=at=>{
      if(!target.isConnected||panel.hidden||document.hidden)return;
      const t=play&&motionAllowed()?Math.min(2.8,(at-now)/1000):2.8;
      studio.decorate(target,line,t,{t:2.8},kind,undefined,view.lyricDust);
      if(t<2.8)entranceFrame=requestAnimationFrame(paint);
    };
    paint(now);
  }
  function lyrics(){
    const preview=el('div','qt-proof');
    sample=el('p','qt-verse lyric-proof');
    const title=el('div','qt-proof-tools');
    const compare=control('compare','查看原样',toggleCompare,'qt-compare');
    syncCompare(compare);
    const disclosure=control('proof','',()=>{
      expandedProof=disclosure.getAttribute('aria-expanded')!=='true';
      syncProof();
    },'qt-disclosure');
    disclosure.append(el('small'));
    sample.id='qtProofVerse';
    disclosure.setAttribute('aria-controls',sample.id);
    title.append(disclosure,compare,tool('replay','重播入场',()=>showSample(true)));
    preview.append(title,sample,el('p','qt-next-line'));
    content.append(preview);showSample();
    watchProof.observe(preview);watchProof.observe(content);
    const update=animate=>{comparing=false;syncCompare(compare);model=studio.quickRead();showSample(animate)};
    const apply=(key,value,animate=false)=>{studio.quickWrite(key,value);update(animate);};
    const typography=scope('type','字体与排布');
    if(model.id==='lyrics')choices('reading-layout','阅读版式',ReadingLayout.modes,model.readingStyle,
      value=>{studio.setReadingStyle(value);update(false);},typography);
    choices('font','字体',Object.entries(LYRIC_FONTS).map(([id,f])=>[id,f.label]),model.font,id=>apply('font',id),typography);
    if(detail)choices('weight','字重',TypeControls.weights,model.weight||'',v=>apply('weight',Number(v)||undefined),typography);
    for(const key of detail?Object.keys(TypeSettings.fields):['size']){
      TypeControls.field(typography,key,model[key],true,()=>update(false));
    }
    if(model.id==='lyrics')choices('alignment','对齐',[['layout','随版式'],['left','左对齐'],['center','居中'],['right','右对齐']],model.alignment,v=>apply('alignment',v),typography);
    else pair('hierarchy','主词',[['even','自然大小'],['focus','放大主词']],model.hierarchy,v=>apply('hierarchy',v),typography);
    const entrance=scope('entrance','入场动效');
    choices('appearance','方式',model.entrances,model.appearance,v=>{
      const local=model.local.entrance;
      studio.quickWrite('appearance',v);
      if(studio.quickRead().local.entrance===local){update(true);return;}
      comparing=false;draw();showSample(true);
      content.querySelector('[data-tool=appearance]')?.focus({preventScroll:true});
    },entrance);
    LyricParticleEditor.mount(entrance,{quick:true,preview(value,animate,label){
      if(panel.hidden||!sample||!entrance.isConnected)return;
      if(!label){prospect=null;model=studio.quickRead();if(animate){comparing=false;syncCompare(compare)}}
      else prospect={key:'lyricDust',value,label};
      showSample(animate);
    }});
    detailAction('精调排布','listening:#studioSettings','歌词字体');
    if(!detail){
      const sections=studio.sections();
      const destination=['歌词排布','场景歌词','书页排版','报纸排版','歌词出现'].find(s=>sections.includes(s));
      if(destination)more(destination==='歌词排布'?'更多排布':destination,null,destination);
      else more('舞台库','listening:#stageLibrary');
    }
  }
  function stageDetail(){
    const host=section();
    releaseGains=StageQuick.mount(host,{session:stageSession,
      openFull:()=>leaveTo('listening:#stageLibrary',null,'all'),
      close:()=>{if(!panel.hidden)expand(false);},embedded:true
    });
    detailAction('精调舞台','listening:#stageLibrary');
  }
  function stages(){
    const all=StageCatalog.list(stageGroup);

    // Distribute the final few items among pages instead of a lone thumbnail.
    const count=all.length===5?1:Math.ceil(all.length/4);
    const offset=n=>Math.ceil(n*all.length/count);

    if(stagePage<0){
      const index=all.findIndex(s=>s.id===model.style);
      stagePage=Math.max(0,Math.floor(index*count/all.length));
    }
    stagePage=(stagePage+count)%count;
    const gallery=section();
    choices('category','舞台分类',StageCatalog.groups.map(g=>[g.id,g.label]),stageGroup,value=>{stageGroup=value;stagePage=0;draw();},gallery);
    const grid=el('div','qt-grid'),bar=el('div','qt-pager');
    gallery.append(grid);
    audition=StageBrowser.audition(grid,{quick:true});
    const choose=async item=>{
      disposePreview();stagePage=-1;
      studio.set('stageStyle',item.id,false,model.id!=='stage');
      if(model.id!=='stage')await ListeningDesign.go('stage');
      if(!position.pin)close();
      else if(!panel.hidden)draw();
    };
    for(const item of all.slice(offset(stagePage),offset(stagePage+1))){
      const b=control(item.id,'',()=>choose(item),'qt-stage');
      b.title=item.label+' · '+item.detail;b.setAttribute('aria-pressed',String(item.id===model.style));
      const tile=el('span','qt-art');
      tile.dataset.look=item.group;tile.style.setProperty('--shift',StageCatalog.stages.indexOf(item)*43%360+'deg');
      const art=el('img');art.alt='';art.decoding='async';
      art.onerror=()=>{
        art.remove();const scene=SceneRegistry.byId.get(item.id);
        if(scene)tile.style.backgroundImage='url("'+scene.preview+'")';
        else tile.append(el('i','',item.label.slice(0,2)));
      };
      art.src='assets/stage-previews/'+item.id+'.jpg';tile.append(art);
      b.append(tile,el('span','',item.label));
      audition.attach(b,item);
      grid.append(b);
    }
    const turn=dir=>{
      stagePage=(stagePage+dir+count)%count;draw();
      const tiles=content.querySelector('.qt-grid');
      travel(tiles,[{translate:dir*distance()*(calm() ? 2 : 2.75)+'px 0',opacity:.3},{translate:'0 0',opacity:1}]);
    };
    bar.append(tool('back','上一组舞台',()=>turn(-1)),el('span','',(stagePage+1)+' / '+count),tool('next','下一组舞台',()=>turn(1)));
    gallery.append(bar);
    const note=el('small','qt-caption','悬停试看，点击进入舞台');
    gallery.append(note);
    grid.addEventListener('pointerover',e=>{
      const b=e.target.closest('.qt-stage');
      if(b)note.textContent=StageCatalog.find(b.dataset.tool)?.detail||b.title;
    });
    grid.addEventListener('pointerleave',()=>{note.textContent='悬停试看，点击进入舞台';});
    detailAction('精调舞台','listening:#stageLibrary');
    more('舞台库与对比','listening:#stageLibrary');
  }
  function segmented(host,label,attribute,items,value,select,prefix=''){
    const group=el('div','qt-finish');
    group.setAttribute('role','group');
    group.setAttribute('aria-label',label);
    for(const [id,name] of items){
      const button=control(prefix+id,name,()=>select(id));
      button.dataset[attribute]=id;
      button.setAttribute('aria-pressed',String(id===value));
      group.append(button);
    }
    host.append(group);
  }
  // Prepare one bundled poster on explicit intent, never a scene renderer.
  // Reuse that very image when opening. A track or mode may have changed
  // during decode, so confirm the requested scene again at mount time.
  let readyPoster;
  function visualChoice(){
    return SceneRegistry.byId.get(chosenScene)||SceneRegistry.byId.get(SceneRegistry.currentId())||SceneRegistry.items[0];
  }
  function primePoster(){
    if(document.hidden||!studio?.ready||(!panel.hidden&&tab==='visual'))return;
    const item=visualChoice();
    if(!item||readyPoster?.getAttribute('src')===item.preview)return;
    const poster=readyPoster=new Image();
    poster.alt='';poster.decoding='async';poster.src=item.preview;
    poster.decode().catch(()=>{if(readyPoster===poster)readyPoster=null;});
  }
  function prepareVisual(button){
    button.addEventListener('pointerenter',primePoster,{passive:true});
    button.addEventListener('focus',primePoster);
  }
  function visuals(){
    if(root.dataset.playerShell==='standard'){
      const prefs=ListeningPersonalization;
      const row=section('封面大小');
      row.classList.add('qt-jacket');
      segmented(row,'标准页封面大小','standardCover',prefs.coverSizes,prefs.inspect().standardCover,
        id=>prefs.resizeCover(id),'cover-');
    }
    const items=SceneRegistry.items;
    let chosen=visualChoice();
    const poster=readyPoster?.getAttribute('src')===chosen.preview?readyPoster:el('img');
    readyPoster=null;
    const art=el('div','qt-landscape'),apply=control('enter','',async()=>{
      const requested=chosen;
      await SceneBrowser.activate(requested);
      // The transition may outlive this editor. Leave a newly opened
      // quick setting or a newer selection where the listener put it.
      if(!apply.isConnected||panel.hidden||chosen!==requested)return;
      if(!position.pin)close();else draw();
    },'qt-primary');
    const sceneName=el('strong','qt-scene-name'),caption=el('div','qt-scene-caption');
    poster.alt='';poster.decoding='async';caption.append(sceneName,apply);art.append(poster,caption);content.append(art);
    const update=()=>{
      SceneBrowser.paintPoster(poster,chosen);
      chosenScene=chosen.id;sceneName.textContent=chosen.name;
      SceneBrowser.anticipate(chosen.id,160);
      apply.textContent=SceneBrowser.canApply()?'应用场景':'进入沉浸';
      apply.disabled=chosen.id===SceneRegistry.currentId()&&SceneBrowser.canApply()&&studio.sceneAllowed();
    };
    const scenes=scope('scene','场景记忆');
    const select=choices('scene','切换场景',items.map(item=>[item.id,item.name]),chosen.id,id=>{chosen=SceneRegistry.byId.get(id);update();},scenes);
    function step(dir){
      select.value=items[(items.indexOf(chosen)+dir+items.length)%items.length].id;select.onchange();
    }
    art.append(tool('back','预览上一景',()=>step(-1)),tool('next','预览下一景',()=>step(1)));
    update();
    const materials=section('全局材质');
    segmented(materials,'全局界面材质','material',Object.entries(VisualControls.materials),
      VisualControls.read('material'),id=>VisualControls.set('material',id));
    function slider(key,host){
      const input=RangeEditor.mount(host,{key,spec:VisualControls.spec[key],value:VisualControls.read(key),
        owner:'visual',commit:(value,final)=>VisualControls.set(key,value,final)});
      input.dataset.visualKey=key;
    }
    slider('matStrength',materials);
    const levels=section('光效与动态');
    for(const key of ['intensity','response','glow'])slider(key,levels);
    if(detail)for(const key of ['musicGlow','density','hue'])slider(key,levels);
    detailAction('精调画面','visual:.visual-basics-setting');
    if(!detail)more('浏览全部场景','visual:.scenes');
    else VisualControls.reflect();
  }
  panel.addEventListener('pointerdown',()=>UiMotion.stopWorkspace(),true);
  TypeControls.bindPickers(panel);
  for(const name of ['pointermove','keydown','pointerdown','focusin','pointerleave'])panel.addEventListener(name,resetIdle,{passive:true});
  document.addEventListener('pointerdown',e=>{
    if(panel.hidden)return;
    if(!e.target.closest('#quickDetailOnce,[data-tool=other]'))dismissChoice();
    if(panel.contains(e.target)||e.target.closest('#duetTuning'))return;
    if(!position.pin)close();else resetIdle();
  },true);
  panel.addEventListener('keydown',e=>{
    if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','Enter',' '].includes(e.key))e.stopPropagation();
  });
  document.addEventListener('keydown',e=>{
    const back=e.altKey&&!e.ctrlKey&&!e.metaKey&&e.key==='ArrowLeft';
    if(panel.hidden||e.isComposing||e.defaultPrevented||(!back&&e.key!=='Escape')||root.classList.contains('duet-navigation'))return;
    if((!back&&e.target.matches?.('[data-precision]'))||panel.querySelector('select:open')||
      window.SurfaceSystem?.activeModal()||document.querySelector('[popover]:popover-open:not(#moteLayer)'))return;
    e.preventDefault();e.stopPropagation();stepBack();
  },true);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)stopSizing();
    else if(!panel.hidden){refresh();if(sample)showSample();}
  });
  new MutationObserver(()=>{
    if(panel.hidden)return;
    if(root.dataset.view!=='player'||root.classList.contains('panel-open')){close();return;}
    // Keyboard navigation does not fire pointerdown. Dismiss the same temporary
    // sheet before the next mode paints, without changing a saved pin or side.
    const mode=root.dataset.playerShell;
    const switched=mode&&mode!==openedIn;
    if(switched)openedIn=mode;
    if(!position.pin&&(switched||root.classList.contains('duet-navigation'))){
      const refocus=switched&&panel.contains(document.activeElement)&&document.activeElement.matches(':focus-visible');
      close();
      if(refocus)byId('duetModes').querySelector('[aria-pressed=true]')?.focus({preventScroll:true});
      return;
    }
    if(switched&&position.pin&&narrow.matches)fold(true);
    if(renderQueued)return;
    renderQueued=true;requestAnimationFrame(()=>{renderQueued=false;refresh();});
  }).observe(root,{attributes:true,attributeFilter:['data-view','data-player-shell','data-studio-stage','class']});
  narrow.addEventListener('change',()=>{if(!panel.hidden)place();});
  window.PlayerTuning={open,close,resume,prepareVisual};
})();