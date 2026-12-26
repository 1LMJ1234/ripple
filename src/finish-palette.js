/* Global design preferences stay separate from per-mode lyrics and artwork. */
(() => {
  'use strict';
  const body=document.body, by=id=>document.getElementById(id);
  const key='ripple-finish-presets-v1',skinKey='ripple-listening-finish';
  const designs=['glass','album'],textures=['clear','paper','metal','silk'];
  const defaults={
    glass:{skin:'clear',ink:'#265771',tone:'art',combo:'auto',font:'auto'},
    album:{skin:'paper',ink:'#92512c',tone:'fixed',combo:'auto',font:'auto'}
  };
  // The legacy single texture is the initial finish. Keep both style
  // profiles independent and never change the shared material or lyrics.
  let saved,legacy;
  try{saved=JSON.parse(localStorage.getItem(key))}catch{}
  try{legacy=localStorage.getItem(skinKey)}catch{}
  const initial=legacy==='classic'?'silk':textures.includes(legacy)?legacy:'silk';
  let design=designs.includes(saved?.active)?saved.active:
    ['paper','metal'].includes(initial)?'album':'glass';
  function profile(name){
    const p=saved?.[name],base=defaults[name];
    return {
      skin:textures.includes(p?.skin)?p.skin:name===design?initial:base.skin,
      ink:/^#[0-9a-f]{6}$/i.test(p?.ink)?p.ink:base.ink,
      tone:['art','fixed'].includes(p?.tone)?p.tone:base.tone,
      combo:['auto','book','plain','song'].includes(p?.combo)?p.combo:'auto',
      font:typeof p?.font==='string'&&Object.hasOwn(LYRIC_FONTS,p.font)?p.font:'auto'
    };
  }
  const profiles=Object.fromEntries(designs.map(name=>[name,profile(name)]));
  const fields=[
    ['finishTone','tone','界面色彩'],['finishInk','ink','自选固定色'],
    ['finishCombo','combo','字体组合'],['finishFont','font','界面字体']
  ];
  const finishSwitch=by('finishSwitch');
  const root=document.createElement('section');
  root.className='finish-design';
  root.innerHTML='<h3>配色与字体</h3><div id="designSwitch" role="group" aria-label="界面风格"><button type="button" data-design-choice="glass"><strong>通透玻璃</strong><span>清冷色调 · 简洁字形</span></button><button type="button" data-design-choice="album"><strong>温润画册</strong><span>暖色调 · 书卷字形</span></button></div>'+
    '<div class="finish-row"><label for="finishTone">界面色彩</label><select id="finishTone"><option value="art">跟随封面</option><option value="fixed">固定色</option></select><input type="color" id="finishInk" aria-label="自选固定色"></div>'+
    '<div class="finish-row"><label for="finishCombo">字体组合</label><select id="finishCombo"><option value="auto">跟随风格</option><option value="book">宋体标题与无衬线正文</option><option value="plain">统一无衬线</option><option value="song">仅歌名用宋体</option></select></div>'+
    '<div class="finish-row"><label for="finishFont">界面字体</label><select id="finishFont"><option value="auto">系统默认</option></select></div>';
  function paint(){
    const p=profiles[design];
    for(const [attribute,value] of Object.entries({design,finish:p.skin,titleMode:p.combo,accent:p.tone})){
      if(body.dataset[attribute]!==value)body.dataset[attribute]=value;
    }
    const dark=document.documentElement.dataset.theme==='dark';
    body.style.setProperty('--fixed-ink','color-mix(in srgb,'+p.ink+' 56%,'+(dark?'white':'black')+')');
    if(p.font!=='auto')body.style.setProperty('--finish-font',LYRIC_FONTS[p.font].family);
    else body.style.removeProperty('--finish-font');
    for(const b of root.querySelectorAll('[data-design-choice]'))b.setAttribute('aria-pressed',String(b.dataset.designChoice===design));
    for(const b of finishSwitch.querySelectorAll('[data-skin]')){
      const active=b.dataset.skin===p.skin;
      b.setAttribute('aria-pressed',String(active));
      b.classList.toggle('active',active);
    }
    for(const [id,field] of fields){
      const el=root.querySelector('#'+id);
      if(el.value!==p[field])el.value=p[field];
    }
    root.querySelector('#finishInk').hidden=p.tone!=='fixed';
    window.dispatchEvent(new CustomEvent('ripple-design-change',{detail:{design,finish:p.skin}}));
  }
  function apply(){
    paint();
    try{
      localStorage.setItem(key,JSON.stringify({active:design,...profiles}));
      localStorage.setItem(skinKey,profiles[design].skin);
    }catch{toast('无法保存外观，当前选择在本次使用中生效')}
    window.ListeningShell?.sync();
    noteUserActivity();updateAdaptivePlayerLayout();requestVisualPreview();
  }
  function choose(field,value,label,final=true){
    const name=design,p=profiles[name];
    EditSession.apply('finish.'+name+'.'+field,()=>p[field],next=>{
      p[field]=next;apply();
    },value,{label,final,guard:true});
  }
  function install(){
    finishSwitch.closest('.setting').before(root);
    for(const [id,f] of Object.entries(LYRIC_FONTS))by('finishFont').add(new Option(f.label,id));
    for(const b of root.querySelectorAll('[data-design-choice]')){
      b.dataset.editOwner='appearance';
      b.onclick=()=>EditSession.apply('finish.design',()=>design,next=>{
        design=next;apply();
      },b.dataset.designChoice,{label:'界面风格',guard:true});
    }
    for(const b of finishSwitch.querySelectorAll('[data-skin]')){
      b.dataset.editOwner='appearance';
      b.onclick=()=>choose('skin',b.dataset.skin,'界面纹理');
    }
    for(const [id,field,label] of fields){
      const control=by(id);
      control.dataset.editOwner='appearance';
      control.oninput=()=>choose(field,control.value,label,control.type!=='color');
      control.onchange=()=>choose(field,control.value,label);
      if(control.type==='color')control.addEventListener('blur',EditSession.finish);
    }
    new MutationObserver(paint).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
    paint();
  }
  paint();
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();