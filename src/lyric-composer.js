/* A persistent typesetting workspace. Do not rebuild any numeric field
   during a drag, or remount the lyric proof just because a line changed. */
window.LyricComposer=(()=>{
  'use strict';
  const studio=window.ListeningStudio;
  const el=(tag,cls,label)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(label)node.textContent=label;
    return node;
  };
  function button(label,fn,cls){
    const b=el('button',cls,label);
    b.type='button';b.dataset.editOwner='typography';b.onclick=fn;return b;
  }
  const put=(node,value)=>{if(node.textContent!==value)node.textContent=value};
  function pressed(button,on){
    if(button.getAttribute('aria-pressed')!==String(on))button.setAttribute('aria-pressed',String(on));
  }
  function proof(){
    const host=el('figure','composition-proof'),head=el('figcaption');
    const caption=el('span'),lines=el('div','proof-lines');
    const main=el('p','proof-now'),next=el('p','proof-next');
    let original,profile,comparing=false,trial;
    const compare=button('查看原样',()=>{comparing=!comparing;render()},'proof-compare');
    compare.title='按打开时的排布试读当前句';
    head.append(caption,compare);lines.append(main,next);
    host.append(head,lines);host.hidden=true;
    function render(){
      if(host.hidden||!profile)return;
      const view=trial?{...profile,font:trial}:comparing?original:profile;
      const idx=state.lyricIndex;
      const text=state.lyrics[idx]?.text||studio.previewLine().text;
      const following=state.lyrics[idx+1]?.text||state.lyrics[idx]?.trans||'';
      const font=LYRIC_FONTS[view.font];
      put(caption,(trial?'试看':comparing?'打开时':'当前')+' · '+(font?.label||'默认字体'));
      put(compare,comparing?'返回调整':'查看原样');pressed(compare,comparing);
      if(main.textContent!==text)lines.scrollTop=0;
      put(main,text);put(next,following);next.hidden=!following;
      lines.style.fontFamily=font?.family||'var(--lyric-font-family)';
      lines.style.textAlign=view.id==='lyrics'&&view.alignment!=='layout'?view.alignment:'center';
      lines.style.letterSpacing=view.letterSpace/100+'em';
      lines.style.lineHeight=String(1.38*view.lineSpace/100);
      lines.style.setProperty('--preview-size',String(view.size/100));
      main.style.fontWeight=view.weight||580;
      main.style.webkitTextStrokeWidth=view.stroke+'px';
      lines.dataset.hierarchy=view.hierarchy;
    }
    function update(value){
      if(!value){original=profile=trial=null;comparing=false;return;}
      if(!original||original.id!==value.id||original.style!==value.style){
        original=value;comparing=false;
      }
      profile=value;render();
    }
    return {host,update,render,tryFont(id){trial=id;render()}};
  }
  let layout,monitor,fields,heading,scope,weight,contrast,active,backdrop,light,alignment,translation,guard,font;
  function segments(parent,key,label,choices,set){
    const row=el('div','composition-row');
    const group=el('div','composition-options');
    group.setAttribute('role','group');group.setAttribute('aria-label',label);
    row.dataset.layoutKey=key;row.append(el('span','',label),group);parent.append(row);
    for(const [value,text] of choices){
      const b=button(text,()=>set(value));
      b.dataset.value=value;group.append(b);
    }
    return (v,show=true)=>{
      row.hidden=!show;
      if(show)for(const b of group.children)pressed(b,b.dataset.value===String(v));
    };
  }
  function toggle(parent,key,label,set,detail){
    const row=button('',set,'composition-toggle');
    const text=el('span','',label);
    if(detail)text.append(el('small','',detail));
    row.dataset.layoutKey=key;row.setAttribute('role','switch');
    row.append(text,el('i'));parent.append(row);
    return (value,show)=>{
      row.hidden=!show;
      if(show)row.setAttribute('aria-checked',String(value));
    };
  }
  function install(container,{setBackdrop,setLight,preventOverlap}){
    layout=el('section','lyric-composer');layout.hidden=true;container.prepend(layout);
    const top=el('header');
    heading=el('h3');scope=button('',()=>studio.setScope('type',!studio.quickRead().local.type),'layout-scope');
    top.append(heading,scope);
    const lead=el('div','composition-lead');
    monitor=proof();font=proof();
    TypeControls.audition(document.getElementById('modeLyricFont'),id=>{
      const name=id==='shared'?state.lyricFont:id;
      monitor.tryFont(name);font.tryFont(name);
    });
    document.getElementById('modeLyricTypeface').before(font.host);
    const controls=el('div','composition-controls');
    lead.append(monitor.host,controls);layout.append(top,lead);
    fields={};
    for(const key of ['size','lineSpace']){
      fields[key]=RangeEditor.mount(controls,{
        key,spec:TypeSettings.fields[key],value:studio.quickRead()[key],owner:'typography',
        id:'layout-'+key,commit:(value,final)=>studio.quickWrite(key,value,final)
      });
    }
    const label=el('label','composition-row');weight=el('select');
    weight.id='layout-weight';weight.dataset.editOwner='typography';
    for(const [n,name] of TypeControls.weights)weight.add(new Option(name,n));
    weight.onchange=()=>studio.quickWrite('weight',Number(weight.value)||undefined);
    label.append(el('span','','字重'),weight);controls.append(label);
    contrast=segments(controls,'hierarchy','主词',[['even','自然大小'],['focus','放大主词']],v=>studio.quickWrite('hierarchy',v));
    const rest=el('div','composition-settings');layout.append(rest);
    alignment=segments(rest,'alignment','对齐',[['layout','随版式'],['left','左侧'],['center','居中'],['right','右侧']],v=>studio.quickWrite('alignment',v));
    backdrop=segments(rest,'backdrop','歌词背景',[['cover','封面晕染'],['theme','主题微光'],['off','关闭晕染']],setBackdrop);
    light=segments(rest,'light','光潮',[['full','随音乐流动'],['still','静止'],['off','关闭']],setLight);
    const note=el('p','composition-note','开启歌词背景后可见，场景与壁纸优先。');
    note.id='layoutLightHint';rest.append(note);
    const lightButtons=rest.querySelector('[data-layout-key=light] .composition-options');
    lightButtons.setAttribute('aria-describedby',note.id);
    ['低音带动起伏，轻点激起光粒，按住拖出双色光痕','保留封面色彩，停止波动','只保留歌词背景'].forEach((hint,i)=>lightButtons.children[i].title=hint);
    translation=toggle(rest,'translation','显示译文',()=>PlaybackPreferences.set('lyricTrans',!state.lyricTrans),'所有模式共用');
    guard=toggle(rest,'pvFitLyrics','防止文字重叠',preventOverlap,'为合唱和换句分别留白。关闭后镜头自由跟随，长句仍在画面内。');
    document.addEventListener('ripple:typography',e=>updateType(e.detail));
  }
  function updateType(profile){
    if(active==='歌词字体'){font.update(profile);return;}
    if(active!=='歌词排布')return;
    put(heading,profile.label);
    TypeControls.scopeButton(scope,profile,'type','字体与排布',true);
    weight.value=profile.weight||'';
    for(const [key,input]of Object.entries(fields))RangeEditor.reflect(input,profile[key]);
    fields.lineSpace.parentElement.hidden=profile.id!=='lyrics';
    contrast(profile.hierarchy);
    alignment(profile.alignment,profile.id==='lyrics');
    monitor.update(profile);
  }
  function show(menu,path,options){
    const on=path==='歌词排布';
    if(active!==path){monitor.update(null);font.update(null);}
    active=path;layout.hidden=!on;
    if(on){
      if(menu.previousElementSibling!==layout)menu.before(layout);
      const {id,lightStyle,background,fit}=options;
      backdrop(background,background!=null);
      light(lightStyle,id==='standard');
      document.getElementById('layoutLightHint').hidden=id!=='standard';
      translation(state.lyricTrans,['standard','lyrics','stage'].includes(id));
      guard(fit,fit!=null);
    }
    if(on||path==='歌词字体')updateType(studio.quickRead());
  }
  function preview(path,visible){
    if(!layout)return;
    for(const [name,view] of [['歌词排布',monitor],['歌词字体',font]]){
      view.host.hidden=!(visible&&path===name);
      if(!view.host.hidden)view.render();
    }
  }
  function sync(){
    if(!layout)return;
    monitor.render();font.render();
  }
  function close(){
    if(!layout)return;
    monitor.update(null);font.update(null);active=null;
  }
  return {install,show,preview,sync,close};
})();
