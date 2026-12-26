(() => {
  'use strict';
  const key='ripple-personal-listening-v1',core=ListeningPrefsCore;
  let prefs;try{prefs=core.normalize(JSON.parse(localStorage.getItem(key)||'null'));}catch{prefs=core.normalize();}
  const controls=new Map();
  const coverSizes=[['compact','小巧'],['normal','适中'],['large','醒目']];
  const captionKeys=Object.keys(core.defaults).filter(k=>!k.startsWith('entry')&&k!=='controlDensity'&&k!=='standardCover');
  const entryKeys=['entryStyle','entryPace','entryDensity','entrySound','controlDensity','standardCover'];
  const byId=id=>document.getElementById(id);
  function node(tag,cls='',label=''){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(label)el.textContent=label;
    if(tag==='button')el.type='button';
    return el;
  }
  function sync(){
    const body=document.body;
    const attrs={
      captionLayout:prefs.captionLayout,captionAlign:prefs.captionAlign,captionInk:prefs.captionInk,
      captionProjection:prefs.captionProjection?'auto':'off',captionReadability:prefs.readability,captionCover:prefs.showCover?'show':'hide',
      captionTranslation:prefs.showTranslation?'show':'hide',captionNext:prefs.showNext?'show':'hide',
      coverSize:prefs.coverSize,coverPlacement:prefs.coverPlacement,controlDensity:prefs.controlDensity,standardCover:prefs.standardCover
    };
    for(const [key,value] of Object.entries(attrs))if(body.dataset[key]!==value)body.dataset[key]=value;
    const vars={
      '--caption-scale':'calc('+prefs.captionSize/100+' * var(--studio-mode-lyric-scale,1))',
      '--caption-leading':prefs.captionSpacing/100,'--caption-edge':prefs.captionMargin+'px','--caption-halo':prefs.haloStrength/100
    };
    for(const [key,value] of Object.entries(vars))body.style.setProperty(key,String(value));
    for(const [name,reflect] of controls)reflect(prefs[name]);
    for(const button of document.querySelectorAll('#playerTuning [data-standard-cover]')){
      button.setAttribute('aria-pressed',String(button.dataset.standardCover===prefs.standardCover));
    }
    byId('captionHaloControl').hidden=prefs.readability!=='halo';
    byId('captionCoverPlacement').hidden=!prefs.showCover||prefs.captionLayout!=='centered';
    byId('captionCoverSizeControl').hidden=!prefs.showCover||prefs.captionLayout==='compact';
  }
  function commit(patch){
    const before=prefs;
    prefs=core.normalize({...prefs,...patch});
    if(before.entrySound&&!prefs.entrySound)window.EntryChime?.stop();
    try{localStorage.setItem(key,JSON.stringify(prefs));}catch{toast('本机设置暂时无法保存，本次调整仍然有效');}
    sync();
    if(captionKeys.some(k=>before[k]!==prefs[k]))document.dispatchEvent(new Event('ripple:player-type'));
    window.AdvancedListening?.saveSnapshot?.();
  }
  function set(name,value){
    if(Object.hasOwn(core.defaults,name))commit({[name]:value});
  }
  function edit(name,value,label,final=true){
    EditSession.apply('listening.'+name,()=>prefs[name],next=>set(name,next),value,{label,final,guard:true});
  }
  function resizeCover(value){edit('standardCover',value,'标准页封面大小')}
  function field(parent,label,note){
    const wrapper=node('div','personal-field');
    wrapper.append(node('label','',label),node('small','',note));
    parent.append(wrapper);
    return wrapper;
  }
  function choices(parent,name,label,items,note){
    const wrap=field(parent,label,note),group=node('div','pref-choices');
    const route=name==='quickDetail';
    group.setAttribute('role','group');
    group.setAttribute('aria-label',label);
    for(const [value,title]of items){
      const b=node('button','',title);
      b.dataset.value=String(value);b.dataset.pref=name;b.dataset.editOwner=route?'navigation':'listening';
      b.onclick=()=>{
        if(route)EditSession.apply(name,()=>EditSession.preferred,EditSession.prefer,value,{label});
        else edit(name,value,label);
      };
      group.append(b);
    }
    const reflect=value=>{
      for(const b of group.children)b.setAttribute('aria-pressed',String(String(value)===b.dataset.value));
    };
    if(route)EditSession.subscribe(()=>reflect(EditSession.preferred));
    else controls.set(name,reflect);
    wrap.lastChild.before(group);
    return wrap;
  }
  function range(parent,name,label,min,max,step,note){
    const wrap=field(parent,label,note),row=node('div','pref-range');
    const input=node('input'),out=node('output');
    Object.assign(input,{type:'range',id:'personal-'+name,min,max,step});
    input.dataset.editOwner='listening';
    input.setAttribute('aria-label',label);
    input.oninput=()=>edit(name,Number(input.value),label,false);
    input.onchange=()=>edit(name,Number(input.value),label);
    input.addEventListener('pointercancel',EditSession.finish);
    input.addEventListener('blur',EditSession.finish);
    out.htmlFor=input.id;wrap.firstElementChild.htmlFor=input.id;
    row.append(input,out);wrap.lastChild.before(row);
    controls.set(name,value=>{
      input.value=value;out.value=value+(name==='captionMargin'?' px':'%');
      input.style.setProperty('--range',(Number(input.value)-min)/(max-min)*100+'%');
      input.setAttribute('aria-valuetext',out.value);
    });
    return wrap;
  }
  function toggle(parent,name,label,note){
    const row=node('label','pref-toggle'),input=node('input'),copy=node('span');
    input.type='checkbox';input.dataset.pref=name;input.dataset.editOwner='listening';
    input.onchange=()=>edit(name,input.checked,label);
    controls.set(name,value=>input.checked=value);
    copy.append(node('strong','',label),node('small','',note));
    row.append(input,copy);parent.append(row);
  }
  function group(parent,title){
    const details=node('details','personal-group');
    details.append(node('summary','',title));parent.append(details);return details;
  }
  // Page reset owns only the keys on that page. A single undo restores
  // their previous values without rewinding unrelated choices or navigation.
  function reset(parent,keys,label){
    const button=node('button','secondary-button personal-reset',label);
    const snapshot=values=>JSON.stringify(Object.fromEntries(keys.map(k=>[k,values[k]])));
    button.dataset.editOwner='listening';
    button.onclick=()=>EditSession.apply('listening.reset.'+parent.id,()=>snapshot(prefs),
      saved=>commit(JSON.parse(saved)),snapshot(core.defaults),{label,guard:true});
    parent.append(button);
  }
  function install(){
    const caption=node('details','studio-inline-settings personal-settings');
    caption.id='captionSettings';caption.open=true;caption.hidden=true;
    caption.append(node('summary','','沉浸字幕'),node('p','setting-note','调整字幕和封面的相对位置。'));
    byId('studioSettings').append(caption);
    choices(caption,'captionLayout','字幕布局',[['balanced','封面并列'],['centered','居中留白'],['compact','轻量紧凑']],'居中时主句在画面下方，可单独调封面位置。紧凑布局会缩小封面。');
    const appearance=group(caption,'文字与可读性');appearance.open=true;
    choices(appearance,'readability','文字衬托',[['shadow','柔和字影'],['none','纯净无衬托'],['halo','局部柔光']],'字影只贴近文字；局部柔光只在字幕范围内轻微衬托，不覆盖整片背景。亮色场景也可切换深色文字。');
    range(appearance,'haloStrength','柔光强度',10,36,2,'只在选择“局部柔光”时生效。强度越低，越接近原始场景。').id='captionHaloControl';
    choices(appearance,'captionInk','字幕颜色',[['auto','跟随空间'],['bright','月白'],['warm','暖纸'],['cool','冰蓝'],['dark','墨色']],'「跟随空间」会让唱到的字接收场景光色。明亮背景可选墨色。');
    toggle(appearance,'captionProjection','景物映字','跟随空间时，在水面、玻璃与金属上投下字影。关闭字影或减少动效时停用。');
    range(appearance,'captionSize','字幕字号',85,135,5,'长句会自动换行，并按可用高度调整。');
    range(appearance,'captionSpacing','字幕行距',90,125,5,'增大行距更舒展；短窗口会限制字幕高度，避免挤到控制栏。');
    choices(appearance,'captionAlign','文字对齐',[['layout','随布局'],['left','左对齐'],['center','居中']],'随布局：并列和紧凑左对齐，居中留白使用居中排版；也可单独指定。');
    const content=group(caption,'封面与辅助信息');
    toggle(content,'showCover','显示歌曲封面','隐藏后，歌词自动使用腾出的空间。');
    choices(content,'coverSize','封面大小',[['compact','小巧'],['normal','适中'],['large','醒目']],'尺寸随可用空间调整。').id='captionCoverSizeControl';
    choices(content,'coverPlacement','封面位置',[['auto','自动避让'],['above','字幕上方'],['corner','左下角']],'自动避让会在播放场景时把封面移到左下角，给景物和居中的歌词留出空间。').id='captionCoverPlacement';
    toggle(content,'showTranslation','显示译文','仅控制沉浸画面；不会删除歌词或影响歌词阅读。');
    toggle(content,'showNext','显示下一句','标准和沉浸模式共用，下一句显示在当前歌词下方。');
    range(content,'captionMargin','两侧留白',24,80,4,'调整字幕与窗口边缘的距离，控制栏和侧栏会自动避让。');
    reset(caption,captionKeys,'恢复字幕默认设置');
    const entry=node('section','setting personal-settings');
    entry.id='entryLayoutSettings';entry.dataset.panelSection='visual';
    entry.classList.toggle('panel-section-hidden',state.panelTab!=='visual');
    entry.append(node('h3','','进场与布局'),node('p','setting-note','预览打开和关闭窗口的动效，音乐会继续播放。'));
    byId('effectPanel').append(entry);
    choices(entry,'quickDetail','精调打开方式',[['inline','原处展开'],['full','直达完整设置']],
      '点快调里精调旁的箭头，可以临时换一种方式。').id='quickDetailPreference';
    choices(entry,'entryStyle','进场方式',[['portal','唱纹辉光'],['assembly','粒子汇聚'],['fade','轻柔浮现'],['off','直接进入']],'点击或按键可立即结束进场；系统减少动态或舒适模式下直接进入。');
    choices(entry,'entryPace','进场节奏',[[900,'利落'],[1400,'自然'],[1900,'舒展']],'只影响打开软件和手动预览的时长，不改变切歌速度与音频。');
    choices(entry,'entryDensity','汇聚粒子',[['light','轻盈'],['rich','丰富'],['full','饱满']],'与全局粒子密度共同决定数量，所有交互仍共享数量上限。');
    toggle(entry,'entrySound','启动音 · 晨光','打开 Ripple 时播放一声轻柔和弦，跟随音量和静音。播放音乐时自动跳过。');
    const actions=document.createElement('div');actions.className='entry-preview-actions';
    const sound=document.createElement('button');sound.type='button';sound.id='previewEntrySound';sound.className='secondary-button';
    sound.title='仅试听一次，保留当前启动音设置';
    const soundLabel=()=>{sound.textContent=window.EntryChime?.inspect().active?'停止试听':'试听启动音';};
    soundLabel();window.addEventListener('ripple:chime',soundLabel);
    sound.onclick=()=>{
      if(window.EntryChime?.inspect().active)return EntryChime.stop();
      if(state.muted||state.volume<=0)return toast('请先取消静音并调高音量');
      if(!audio.paused)return toast('暂停音乐后就可以试听启动音');
      if(!window.EntryChime?.play(true))toast('当前无法播放启动音');
    };
    const preview=document.createElement('button');preview.type='button';preview.id='previewEntryMotion';preview.className='secondary-button';
    preview.textContent='预览进场';preview.title='收起设置并预览进场';
    preview.onclick=()=>{if(prefs.entryStyle==='off'){toast('进场已关闭，选择一种方式后可预览');return;}closePanel();EntryMotion.start({preview:true});};
    const exit=document.createElement('button');exit.type='button';exit.id='previewExitMotion';exit.className='secondary-button';
    exit.textContent='预览消散';exit.title='预览窗口关闭动效，按 Esc 跳过，预览后自动返回';
    exit.onclick=()=>{
      if(!motionAllowed())return toast('当前已减少动态效果，关闭窗口时会跳过动画');
      WindowMotion.previewExit();
    };
    actions.append(sound,preview,exit);entry.append(actions);
    const layout=group(entry,'封面与播放栏');layout.open=true;
    const size=choices(layout,'standardCover','标准页封面大小',coverSizes,'只调整标准播放。沉浸模式的封面大小由沉浸字幕单独控制。');
    size.id='standardCoverPreference';
    choices(layout,'controlDensity','播放栏布局',[['comfortable','舒适'],['compact','紧凑']],'紧凑布局缩短按钮间距，主播放键保持原尺寸。');
    const dock=group(entry,'状态栏与菜单栏');
    dock.append(node('p','setting-note','状态栏控制曲库顶栏和播放页右侧工具，菜单栏控制播放页左侧的音乐空间。两组工具在各自区域对齐，窄窗会为播放模式留位。'));
    const docking=[['left','靠左'],['center','居中'],['right','靠右']];
    for(const [key,label,defaultValue] of [['statusDock','状态栏位置','right'],['menuDock','菜单栏位置','left']]){
      const row=document.createElement('label'),select=document.createElement('select');
      row.textContent=label;
      for(const [value,copy] of docking){const option=new Option(copy,value);select.append(option);}
      const storage='ripple-'+key;
      const apply=value=>{document.body.dataset[key]=value;select.value=value;};
      const saved=localStorage.getItem(storage);apply(docking.some(([value])=>value===saved)?saved:defaultValue);
      select.name=key;select.dataset.editOwner='listening';
      select.onchange=()=>EditSession.apply('listening.'+key,()=>document.body.dataset[key],next=>{
        apply(next);
        try{localStorage.setItem(storage,next)}catch{toast('当前布局仅在本次使用时生效')}
      },select.value,{label,guard:true});
      row.append(select);dock.append(row);
    }
    reset(entry,entryKeys,'恢复进场和播放栏默认设置');
    window.ListeningPersonalization={set,resizeCover,coverSizes,inspect:()=>({...prefs})};sync();UiLayout.tabChanged(state.panelTab);
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
