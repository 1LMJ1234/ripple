(() => {
  'use strict';
  const key='ripple-personal-listening-v1',core=ListeningPrefsCore;
  let prefs;try{prefs=core.normalize(JSON.parse(localStorage.getItem(key)||'null'));}catch{prefs=core.normalize();}
  const controls=new Map(),sections=[];
  function sync(){
    const b=document.body;b.dataset.captionLayout=prefs.captionLayout;b.dataset.captionAlign=prefs.captionAlign;b.dataset.captionInk=prefs.captionInk;b.dataset.captionReadability=prefs.readability;b.dataset.captionCover=prefs.showCover?'show':'hide';b.dataset.captionTranslation=prefs.showTranslation?'show':'hide';b.dataset.captionNext=prefs.showNext?'show':'hide';b.dataset.coverSize=prefs.coverSize;b.dataset.controlDensity=prefs.controlDensity;
    for(const[name,value]of Object.entries({'--caption-scale':prefs.captionSize/100,'--caption-leading':prefs.captionSpacing/100,'--caption-edge':prefs.captionMargin+'px','--caption-halo':prefs.haloStrength/100}))b.style.setProperty(name,String(value));
    for(const[name,nodes]of controls)for(const node of nodes){if(node.tagName==='BUTTON')node.setAttribute('aria-pressed',String(String(prefs[name])===node.dataset.value));else if(node.type==='checkbox')node.checked=prefs[name];else{node.value=prefs[name];node.nextElementSibling.textContent=prefs[name]+(name==='captionMargin'?' px':'%');}}
    document.getElementById('captionHaloControl').hidden=prefs.readability!=='halo';
    document.getElementById('captionCoverSizeControl').hidden=!prefs.showCover||prefs.captionLayout==='compact';
  }
  function set(name,value){
    if(!Object.hasOwn(core.defaults,name))return;
    prefs=core.normalize({...prefs,[name]:value});
    if(name==='entrySound'&&!prefs.entrySound)window.EntryChime?.stop();
    try{localStorage.setItem(key,JSON.stringify(prefs));}catch{toast('本机设置暂时无法保存，本次调整仍然有效');}
    sync();window.AdvancedListening?.saveSnapshot?.();
  }
  function track(name,node){if(!controls.has(name))controls.set(name,[]);controls.get(name).push(node);}
  function choices(parent,name,label,items,note){const field=document.createElement('div');field.className='personal-field';const text=document.createElement('label');text.textContent=label;const group=document.createElement('div');group.className='pref-choices';group.setAttribute('role','group');group.setAttribute('aria-label',label);for(const[value,title]of items){const b=document.createElement('button');b.type='button';b.dataset.value=String(value);b.dataset.pref=name;b.textContent=title;b.onclick=()=>set(name,value);group.append(b);track(name,b);}const hint=document.createElement('small');hint.textContent=note;field.append(text,group,hint);parent.append(field);return field;}
  function range(parent,name,label,min,max,step,note){const field=document.createElement('div');field.className='personal-field';const id='personal-'+name;const text=document.createElement('label');text.htmlFor=id;text.textContent=label;const row=document.createElement('div');row.className='pref-range';const n=document.createElement('input');n.type='range';n.id=id;n.min=min;n.max=max;n.step=step;n.setAttribute('aria-label',label);const out=document.createElement('output');out.htmlFor=id;n.oninput=()=>set(name,Number(n.value));row.append(n,out);track(name,n);const hint=document.createElement('small');hint.textContent=note;field.append(text,row,hint);parent.append(field);return field;}
  function toggle(parent,name,label,note){const row=document.createElement('label');row.className='pref-toggle';const n=document.createElement('input');n.type='checkbox';n.dataset.pref=name;n.onchange=()=>set(name,n.checked);track(name,n);const span=document.createElement('span'),strong=document.createElement('strong'),small=document.createElement('small');strong.textContent=label;small.textContent=note;span.append(strong,small);row.append(n,span);parent.append(row);}
  function section(id,category,title,copy){const s=document.createElement('section');s.id=id;s.className='setting personal-settings';s.dataset.panelSection=category;s.classList.toggle('panel-section-hidden',state.panelTab!==category);const h=document.createElement('h3');h.textContent=title;const p=document.createElement('p');p.className='setting-note';p.textContent=copy;s.append(h,p);document.getElementById('effectPanel').append(s);sections.push(s);return s;}
  function group(s,title){const d=document.createElement('details');d.className='personal-group';const h=document.createElement('summary');h.textContent=title;d.append(h);s.append(d);return d;}
  function reset(parent,keys){const b=document.createElement('button');b.type='button';b.className='secondary-button personal-reset';b.textContent='恢复本页默认';b.onclick=()=>{for(const k of keys)prefs[k]=core.defaults[k];set(keys[0],prefs[keys[0]]);};parent.append(b);}
  function install(){
    const caption=section('captionSettings','listening','沉浸字幕','这里的调整只影响沉浸模式。默认直接显示在原场景上，不再添加整片黑色暗部。');
    choices(caption,'captionLayout','字幕布局',[['balanced','封面并列'],['centered','居中留白'],['compact','轻量紧凑']],'并列用于日常聆听；居中布局把封面放到文字上方；紧凑布局为动态场景让出更多空间。');
    const appearance=group(caption,'文字与可读性');appearance.open=true;
    choices(appearance,'readability','文字衬托',[['shadow','柔和字影'],['none','纯净无衬托'],['halo','局部柔光']],'字影只贴近文字；局部柔光只在字幕范围内轻微衬托，不覆盖整片背景。亮色场景也可切换深色文字。');
    range(appearance,'haloStrength','柔光强度',10,36,2,'只在选择“局部柔光”时生效。强度越低，越接近原始场景。').id='captionHaloControl';
    choices(appearance,'captionInk','字幕颜色',[['auto','跟随空间'],['bright','月白'],['warm','暖纸'],['cool','冰蓝'],['dark','墨色']],'跟随空间：动态场景用浅色字幕，关闭场景后跟随明暗外观；墨色适合高亮壁纸。');
    range(appearance,'captionSize','字幕字号',85,135,5,'在现有歌词字号上微调；长句自动换行，过长内容可以滚动。');
    range(appearance,'captionSpacing','字幕行距',90,125,5,'增大行距更舒展；短窗口会限制字幕高度，避免挤到控制栏。');
    choices(appearance,'captionAlign','文字对齐',[['layout','随布局'],['left','左对齐'],['center','居中']],'随布局：并列和紧凑左对齐，居中留白使用居中排版；也可单独指定。');
    const content=group(caption,'封面与辅助信息');
    toggle(content,'showCover','显示歌曲封面','隐藏后，歌词自动使用腾出的空间。');
    choices(content,'coverSize','封面大小',[['compact','小巧'],['normal','适中'],['large','醒目']],'尺寸会按窗口高度收敛；居中布局下封面放在字幕上方。').id='captionCoverSizeControl';
    toggle(content,'showTranslation','显示译文','仅控制沉浸画面；不会删除歌词或影响歌词阅读。');
    toggle(content,'showNext','显示下一句','关闭可让画面更简洁；短窗口也会自动收起下一句。');
    range(content,'captionMargin','两侧留白',24,80,4,'调整字幕与窗口边缘的距离，控制栏和侧栏会自动避让。');
    reset(caption,Object.keys(core.defaults).filter(k=>!k.startsWith('entry')&&k!=='controlDensity'));
    const captionOptions=document.createElement('details');
    captionOptions.id=caption.id;captionOptions.className='studio-inline-settings personal-settings';
    const captionSummary=document.createElement('summary');captionSummary.textContent='沉浸字幕';
    captionOptions.append(captionSummary,...Array.from(caption.children).slice(1));
    captionOptions.open=true;captionOptions.hidden=true;document.getElementById('studioSettings').append(captionOptions);
    caption.remove();
    const entry=section('entryLayoutSettings','visual','进场与布局','打开时光粒聚成界面，关闭时从右上角逐渐飘散。可在这里预览退场，音乐照常播放。');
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
    const layout=group(entry,'控制栏与界面留白');layout.open=true;
    choices(layout,'controlDensity','播放栏布局',[['comfortable','舒适'],['compact','紧凑']],'紧凑布局缩短按钮间距，不缩小主要播放键；唱片室仍保留集成在唱机上的控制。');
    const dock=group(entry,'状态栏与菜单栏');
    const docking=[['left','靠左'],['center','居中'],['right','靠右']];
    for(const [key,label,defaultValue] of [['statusDock','状态栏位置','right'],['menuDock','菜单栏位置','left']]){
      const row=document.createElement('label'),select=document.createElement('select');
      row.textContent=label;
      for(const [value,copy] of docking){const option=new Option(copy,value);select.append(option);}
      const storage='ripple-'+key;
      const apply=value=>{document.body.dataset[key]=value;select.value=value;};
      const saved=localStorage.getItem(storage);apply(docking.some(([value])=>value===saved)?saved:defaultValue);
      select.name=key;select.onchange=()=>{apply(select.value);localStorage.setItem(storage,select.value);};
      row.append(select);dock.append(row);
    }
    reset(entry,['entryStyle','entryPace','entryDensity','entrySound','controlDensity']);
    const focus=document.getElementById('focusLyric'),cover=document.getElementById('coverWrap');
    new ResizeObserver(([entry])=>{
      const height=entry.borderBoxSize?.[0]?.blockSize??focus.getBoundingClientRect().height;
      cover.style.setProperty('--caption-height',Math.ceil(height)+'px');
    }).observe(focus,{box:'border-box'});
    window.ListeningPersonalization={set,inspect:()=>({...prefs})};sync();UiLayout.tabChanged(state.panelTab);
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
