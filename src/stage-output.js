window.StageOutput=(()=>{
  'use strict';
  const bridge=window.ripple;
  const by=id=>document.getElementById(id);
  const storageKey='ripple:projection-caption';
  const box=document.createElement('dialog');
  box.id='projectionDialog';
  box.setAttribute('aria-labelledby','projectionTitle');
  box.innerHTML='<form method="dialog" class="projection-editor"><header><h2 id="projectionTitle">副屏演出</h2><button aria-label="关闭" value="close">×</button></header></form>';
  document.body.append(box);

  let preferences=StageViewModel.caption(),session={active:false};
  let timer=0,sig='',request=0,origin,frame,previewStamp,targets=[],lastPreview=0;
  let pageVisible=false,expanded=null,selected='',opening=null;
  try{preferences=StageViewModel.caption(JSON.parse(localStorage.getItem(storageKey)))}catch{}

  function makeEditor(root,prefix){
    const fragment=by('projectionTemplate').content.cloneNode(true);
    const fields={};
    for(const element of fragment.querySelectorAll('[data-projection]')){
      const name=element.dataset.projection;
      fields[name]=element;
      element.id=prefix+name;
    }
    fields.Screen.setAttribute('aria-describedby',fields.Hint.id);
    for(const name of ['Size','Inset']){
      const input=fields[name];
      fields[name+'Value'].setAttribute('for',input.id);
      input.oninput=()=>adjust(name.toLowerCase(),input.valueAsNumber,false);
      input.onchange=()=>adjust(name.toLowerCase(),input.valueAsNumber,true);
      input.onblur=()=>EditSession.finish();
    }
    fields.Reset.onclick=()=>adjust('position','auto');
    fields.Caption.onchange=()=>adjust('mode',fields.Caption.value);
    fields.Position.onchange=()=>adjust('position',fields.Position.value);
    fields.Screen.onchange=()=>{selected=fields.Screen.value;reflectTargets()};
    fields.Start.disabled=true;
    fields.Start.onclick=()=>start(fields);
    fields.Stop.onclick=()=>stop();
    root.append(fragment);
    return fields;
  }
  const inline=makeEditor(by('projectionPage'),'inlineProjection');
  const dialog=makeEditor(box.firstElementChild,'projection');
  const editors=[inline,dialog],reveal=by('projectionReveal');
  function reflect(){
    const {size,inset,position,mode}=preferences;
    for(const view of editors){
      view.Position.value=position;view.Caption.value=mode;
      view.Size.value=size;view.Inset.value=inset;
      for(const input of [view.Size,view.Inset]){
        const progress=100*(input.valueAsNumber-input.min)/(input.max-input.min);
        input.style.setProperty('--project-range',progress+'%');
        input.setAttribute('aria-valuetext',input.value+'%');
      }
      view.SizeValue.value=size+'%';view.InsetValue.value=inset+'%';
      view.Reset.disabled=position==='auto';
    }
  }
  function adjust(key,value,final=true){
    const label={size:'副屏字号',inset:'副屏边距',position:'副屏位置',mode:'副屏字幕'}[key];
    const next=StageViewModel.caption(preferences,key,value);
    EditSession.apply('stage.caption.'+key,()=>JSON.stringify(preferences),serialized=>{
      preferences=JSON.parse(serialized);
      try{
        if(preferences.position==='auto')localStorage.removeItem(storageKey);
        else localStorage.setItem(storageKey,serialized);
      }catch{}
      reflect();
      lastPreview=0;
      transmit();
    },JSON.stringify(next),{label,final});
  }
  function inspect(){return {...session,targets:targets.map(t=>({...t}))};}
  function present(){
    const text=opening?'正在打开演出窗口…':session.active?
      session.health?.error?'画面加载失败，请更换舞台或结束演出。':
      (session.displayId===null?'窗口预演中':'副屏演出中')+' · '+(session.health?.ready?StageCatalog.find(session.health.style)?.label||'已连接':'正在准备画面'):
      session.reason==='unavailable'?'主窗已移到所选屏幕，请重新选择。':
      session.reason==='removed'?'显示器已断开，音乐继续播放。':session.reason==='failed'?'演出窗口已关闭，请重试。':'主屏控制音乐，演出窗口按 Esc 退出。';
    const hideStop=!session.active&&!opening;
    const action=opening?'取消打开':'结束演出';
    for(const view of editors){
      // Only hand focus back when its current control is about to disappear.
      if(hideStop&&document.activeElement===view.Stop){
        const retry=['removed','unavailable'].includes(session.reason)?view.Screen:view.Start;
        retry.focus({preventScroll:true});
      }
      view.Stop.hidden=hideStop;
      if(view.Stop.textContent!==action)view.Stop.textContent=action;
      if(view.Status.textContent!==text)view.Status.textContent=text;
    }
  }
  function snapshot(){
    const data=ListeningStudio.stageSnapshot();
    if(!data)return;
    data.independentCaption=preferences.position!=='auto';
    if(!data.independentCaption)return data;
    if(preferences.mode==='same'){
      const layout=data.prefs.modeLyrics[data.style]?.companions;
      const translate=data.visual.lyricTrans&&data.prefs.translation;
      if(layout==='current-translation-reading'||layout==='triple'){
        // The independent overlay has a single companion block. Keep both
        // requested rows together so its existing safe-area fit measures them.
        data.lines=data.lines.map((line,i,lines)=>({...line,
          trans:LyricPresentation.companionRows(layout,line,lines[i+1],translate)
            .map(row=>row.text).join('\n')
        }));
        data.visual.lyricTrans=true;
      }else data.visual.lyricTrans=translate;
    }else{
      data.visual.lyricTrans=data.prefs.translation=preferences.mode==='translation';
      const value=preferences.mode==='lyrics'?'off':preferences.mode==='romanization'?'reading':'translation';
      for(const mode of Object.values(data.prefs.modeLyrics))mode.companions=value;
      data.lines=data.lines.map(line=>({...line,trans:preferences.mode==='translation'?line.trans:'',romanization:preferences.mode==='romanization'?line.romanization:''}));
    }
    return data;
  }
  function transmit(){
    if(!session.active&&!frame)return;
    const stamp=ListeningStudio.stageStamp()+'|'+preferences.mode+'|'+(preferences.position==='auto');
    const tick=ListeningStudio.stageTick();
    if(pageVisible){
      const stage=StageCatalog.find(document.body.dataset.studioStage);
      const title=stage?.label||'歌词舞台';
      if(by('projectionCurrent').textContent!==title)by('projectionCurrent').textContent=title;
    }
    if(preferences.position!=='auto')tick.surtitles=preferences;
    let data;
    if(session.active){
      if(sig!==stamp)data=snapshot();
      bridge.stageFrame({token:session.token,tick,snapshot:data});
      if(data)sig=stamp;
    }
    if(frame?.dataset.ready==='yes'&&performance.now()-lastPreview>115){
      const view=frame.contentWindow?.StageView;if(!view)return;
      if(previewStamp!==stamp){if(!view.configure(data||snapshot()))return;previewStamp=stamp;}
      view.frame(tick);lastPreview=performance.now();
    }
  }
  function schedule(){
    clearInterval(timer);
    if(session.active||frame){transmit();timer=setInterval(transmit,session.active?55:125);}
  }
  function reflectTargets(){
    const preview=selected==='preview',available=targets.some(d=>!d.current);
    const running=session.active&&selected===String(session.displayId??'preview');
    for(const view of editors){
      view.Screen.value=selected;
      view.Screen.disabled=!!opening;
      view.Start.disabled=!selected||!!opening||running;
      view.Start.textContent=running?(preview?'窗口预演中':'副屏演出中'):preview?'窗口预演':'开始副屏演出';
      view.Hint.textContent=preview?available?'在独立窗口预演，主屏继续选歌。':'未连接副屏，可先在本机窗口预演。':'仅在所选屏幕全屏显示舞台与字幕。';
    }
  }
  async function list(){
    const token=++request;
    try{
      const response=await bridge.stageControl('list');
      if(token!==request||!response)return;
      targets=response.screens;
      for(const view of editors){
        view.Screen.replaceChildren(...targets.map(d=>{
          const option=new Option(d.label+' · '+d.width+' × '+d.height+(d.current?'（主窗）':''),String(d.id));
          option.disabled=d.current;
          return option;
        }),new Option('本机窗口预演','preview'));
      }
      const preferred=session.active?String(session.displayId??'preview'):selected;
      selected=preferred==='preview'||targets.some(d=>!d.current&&String(d.id)===preferred)
        ?preferred:String(targets.find(d=>!d.current)?.id??'preview');
      reflectTargets();present();
    }catch{
      if(token!==request)return;
      for(const view of editors){view.Status.textContent='暂时无法获取显示器。';view.Start.disabled=true}
    }
  }
  // Only one preview renderer lives at a time. Unmount before transferring
  // between the regular settings page and the large standalone editor.
  function showPreview(){
    const narrow=by('effectPanel').dataset.previewPlacement!=='rail'||by('projectionPage').clientWidth<740;
    const showInline=pageVisible&&(!narrow||expanded===true);
    reveal.hidden=!narrow;
    reveal.textContent=showInline?'收起预览':'显示预览';
    reveal.setAttribute('aria-expanded',String(showInline));
    inline.View.hidden=!showInline;
    const slot=box.open?dialog.View:showInline?inline.View:null;
    if((frame?.parentNode||null)===slot)return;
    if(frame){
      frame.onload=null;
      frame.contentWindow?.StageView?.dispose();
      frame.remove();frame=null;previewStamp='';
    }
    if(slot){
      const next=frame=document.createElement('iframe');
      next.title='副屏画面预览';next.tabIndex=-1;next.src='stage-view.html';
      next.onload=()=>{
        if(frame!==next)return;
        next.dataset.ready='yes';previewStamp='';lastPreview=0;schedule();
      };
      slot.append(next);
    }
    schedule();
  }
  function showPage(visible){
    if(pageVisible===visible)return;
    pageVisible=visible;
    expanded=null;
    if(visible){
      by('projectionCurrent').textContent=StageCatalog.find(document.body.dataset.studioStage)?.label||'歌词舞台';
      void list();
    }
    else if(!box.open)++request;
    showPreview();
  }
  const resize=new ResizeObserver(()=>{if(pageVisible&&!box.open)showPreview()});
  resize.observe(by('projectionPage'));
  resize.observe(by('effectPanel'));
  reveal.onclick=()=>{expanded=inline.View.hidden;showPreview()};
  async function open(){
    if(box.open)return;
    origin=document.activeElement;box.showModal();
    showPreview();
    await list();
    if(box.open)dialog.Screen.focus();
  }
  // Native close is queued for a later render step. Cancel on Esc or the
  // form's close button before a pending open can finish and become visible.
  const cancelPending=()=>{if(opening?.view===dialog)void stop();};
  box.addEventListener('cancel',cancelPending);
  box.addEventListener('submit',cancelPending);
  box.onclose=()=>{
    if(box.open)return;
    cancelPending();
    if(!pageVisible)++request;
    showPreview();
    if(origin?.isConnected)origin.focus({preventScroll:true});
    origin=null;
  };
  box.addEventListener('keydown',e=>e.stopPropagation());
  async function start(view){
    if(opening||!selected||view.Start.disabled)return;
    const attempt=opening={view};
    const focusStop=document.activeElement===view.Start;
    reflectTargets();present();
    if(focusStop)view.Stop.focus({preventScroll:true});
    let opened=false,failed=false;
    try{
      const result=await bridge.stageControl('open',selected==='preview'?null:Number(selected));
      opened=!!result?.active;
    }catch{failed=true;}
    // The user may already have cancelled and started a different window.
    if(opening!==attempt)return;
    opening=null;reflectTargets();present();
    if(failed&&session.reason!=='failed'){
      for(const editor of editors)editor.Status.textContent='无法打开所选屏幕，请重新选择后重试。';
    }
    if(opened&&view===dialog&&box.open)box.close();
  }
  function stop(){
    if(opening){opening=null;reflectTargets();present();}
    return bridge.stageControl('close');
  }
  by('stageOutputOpen').onclick=open;
  reflect();present();
  bridge.onStageOutput(next=>{
    if(next.token<session.token)return;
    if(next.reason==='health'&&(!session.active||next.token!==session.token))return;
    session=next;
    if(next.reason!=='health')reflectTargets();
    present();
    if(next.reason==='health')return;
    sig='';schedule();
    if((box.open||pageVisible)&&['screens','removed','unavailable'].includes(next.reason))void list();
  });
  for(const name of ['play','pause','seeked','seeking','ratechange','loadedmetadata','ended']){
    document.querySelector('#audio')?.addEventListener(name,()=>{if(session.active)transmit();});
  }
  addEventListener('pagehide',()=>{clearInterval(timer);if(session.active||opening)stop();},{once:true});
  return {open,stop,inspect,showPage};
})();
