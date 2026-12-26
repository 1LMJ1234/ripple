/* Names only. Enumerate after a click, keep the transient list in the
   editor, and remember just the families the listener confirms. */
window.LocalLyricFonts=(()=>{
  'use strict';
  const key='ripple-added-lyric-families';
  const approved=new Map();
  const safe=name=>typeof name==='string'&&name===name.trim()&&name.length>0&&name.length<=96&&
    /^[\p{L}\p{M}\p{N} ._+&()'·‐–-]+$/u.test(name);
  const idFor=name=>'local_'+Array.from(new TextEncoder().encode(name),n=>n.toString(16).padStart(2,'0')).join('');
  const face=name=>({label:name,detail:'本机安装',local:true,family:LyricPresentation.fontStack('"'+name+'", "Microsoft YaHei UI", sans-serif')});
  function restore(catalog){
    let names;
    try{names=JSON.parse(localStorage.getItem(key))}catch{}
    if(!Array.isArray(names))return;
    for(const name of names.filter(safe).slice(0,256)){
      const id=idFor(name);
      approved.set(id,name);
      catalog[id]=face(name);
    }
  }
  function add(name){
    if(!safe(name))return;
    const id=idFor(name);
    if(!approved.has(id)){
      if(approved.size>=256)return;
      try{localStorage.setItem(key,JSON.stringify([...approved.values(),name]))}catch{return}
      approved.set(id,name);
      LYRIC_FONTS[id]=face(name);
      document.dispatchEvent(new CustomEvent('ripple:font-added',{detail:id}));
    }
    return id;
  }
  function mount(tools){
    const make=(tag,text)=>{const el=document.createElement(tag);if(text)el.textContent=text;return el};
    const trigger=make('button','本机字体'),host=make('section');
    trigger.type='button';trigger.id='localFontsButton';
    host.id='localFonts';host.hidden=true;
    host.setAttribute('aria-label','试用本机字体');
    trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',host.id);
    tools.append(trigger);tools.after(host);
    const search=make('input'),choice=make('select'),apply=make('button','使用此字体');
    search.type='search';search.maxLength=96;search.placeholder='输入字体名称';
    search.setAttribute('aria-label','查找本机字体');choice.setAttribute('aria-label','已安装的字体');
    search.dataset.editOwner=choice.dataset.editOwner='type-filter';
    const message=make('small'),sample=make('p'),controls=make('div');
    message.setAttribute('role','status');apply.type='button';
    controls.append(search,choice,apply);host.append(controls,sample,message);
    let names=[],revision=0,listing=0,valid='';
    const panel=tools.closest('#effectPanel');
    const visible=()=>!host.hidden&&host.isConnected&&(!panel||panel.classList.contains('open'))&&host.getClientRects().length;
    function preview(name){
      sample.style.fontFamily=name?face(name).family:'';
      sample.textContent=(state.lyrics[state.lyricIndex]?.text||'风把日落写进河流')+'  ·  Aa 09';
    }
    function select(name){
      valid=name;
      apply.disabled=!valid;
      preview(name);
    }
    async function update(){
      const rev=++revision,q=search.value.trim().toLocaleLowerCase();
      const list=names.filter(n=>n.toLocaleLowerCase().includes(q));
      choice.replaceChildren();
      for(const name of list){
        const option=new Option(name,name);
        option.style.fontFamily='"'+name+'", sans-serif';
        choice.add(option);
      }
      choice.hidden=!list.length;
      select(choice.value);
      if(list.length){message.textContent='只保留你选用的字体名称。字体文件留在本机。';return}
      const typed=search.value.trim();
      message.textContent=typed?'未找到这个字体，请检查名称。':'可输入已安装字体的完整名称。';
      if(!safe(typed))return;
      try{
        // Also works on systems that disallow enumerating local families.
        const probe=new FontFace('RippleLocalProbe','local("'+typed+'")');
        await probe.load();
        if(rev!==revision||!visible())return;
        select(typed);message.textContent='已找到 '+typed;
      }catch{}
    }
    function close(restore=true){
      host.hidden=true;
      trigger.setAttribute('aria-expanded','false');
      revision++;listing++;names=[];search.value='';choice.replaceChildren();valid='';message.textContent='';
      sample.textContent='';sample.style.fontFamily='';
      if(restore)trigger.focus({preventScroll:true});
    }
    function conceal(){
      if(!host.hidden&&!visible())close(false);
    }
    new ResizeObserver(conceal).observe(host);
    if(panel)new MutationObserver(conceal).observe(panel,{attributes:true,attributeFilter:['class','hidden']});
    trigger.onclick=async()=>{
      if(!host.hidden)return close();
      host.hidden=false;trigger.setAttribute('aria-expanded','true');
      choice.hidden=true;apply.disabled=true;preview('');
      search.focus({preventScroll:true});
      host.scrollIntoView({block:'nearest'});
      message.textContent='正在读取本机字体名称…';
      // Filtering and permission completion have independent lifetimes.
      // Typing before the OS responds must not discard the user's list.
      const epoch=++listing;
      let faces=[];
      try{faces=await window.queryLocalFonts?.()||[]}catch{}
      if(epoch!==listing||!visible())return;
      names=[...new Set(faces.map(item=>item.family).filter(safe))].sort(new Intl.Collator('zh-CN',{numeric:true}).compare);
      update();
    };
    search.addEventListener('input',update);
    choice.onchange=()=>select(choice.value);
    TypeControls.audition(choice,name=>preview(name||valid));
    host.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&!choice.matches(':open')){
        event.stopPropagation();event.preventDefault();close();
      }
    });
    apply.onclick=()=>{
      if(!valid)return;
      const id=add(valid);
      if(!id){message.textContent='未能保存字体，请检查本机存储空间。';return}
      ListeningStudio.quickWrite('font',id);
      close();
    };
  }
  return {mount,restore};
})();
