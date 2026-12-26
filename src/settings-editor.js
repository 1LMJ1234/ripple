/* Task editors operate on the existing controls so entry points share state. */
(()=>{
  'use strict';
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text)n.textContent=text;return n};
  const by=id=>document.getElementById(id);
  const button=(label,fn,cls)=>{const b=el('button',cls,label);b.type='button';b.onclick=fn;return b};
  const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
  const save=(key,v)=>{try{localStorage.setItem(key,JSON.stringify(v))}catch{}};
  const setPressed=(b,v)=>b.setAttribute('aria-pressed',String(v));
  const effect=by('effectPanel');
  function fonts(){
    const grid=by('lyricFontSwitch'),ids=Object.keys(LYRIC_FONTS);
    const pins=new Set(read('ripple-favorite-types',[]));
    const search=el('input');search.type='search';search.placeholder='搜索字体';search.setAttribute('aria-label','搜索歌词字体');
    const tools=el('div','type-tools');grid.before(tools);
    let saved,mode='all';
    const family=el('select');family.setAttribute('aria-label','字体范围');
    for(const [k,n] of [['all','全部字体'],['favorites','已收藏'],['bundled','内置字体'],['system','系统字体']])family.add(new Option(n,k));
    family.dataset.editOwner='type-filter';
    const compare=button('对比',open);
    const restore=button('撤销',()=>{if(saved){ListeningStudio.setSharedFont(saved);restore.hidden=true;saved=null}});
    restore.hidden=true;tools.append(search,family,compare,restore);
    const empty=el('p','type-empty');
    empty.setAttribute('role','status');
    grid.after(empty);
    let revealFrame;
    function filter(event){
      const q=search.value.trim().toLowerCase();
      let first=null;
      mode=family.value;
      for(const row of grid.querySelectorAll('.type-choice')){
        const id=row.dataset.face,def=LYRIC_FONTS[id];
        const match=mode==='all'||(mode==='favorites'?pins.has(id):mode==='bundled'?def.bundled:!def.bundled);
        row.hidden=!match||!(def.label+def.detail+def.family).toLowerCase().includes(q);
        row.style.order=pins.has(id)?'-2':ids.indexOf(id)<5?'-1':'0';
        if(!row.hidden&&(!first||+row.style.order<+first.style.order))first=row;
      }
      empty.hidden=!!first;
      empty.textContent=first?'':mode==='favorites'&&!pins.size?'点字体旁的星号，把常用字体收藏到这里。':'没有匹配的字体，试试其他名称或范围。';
      cancelAnimationFrame(revealFrame);
      if(event&&!event.isComposing){
        // Typing at the bottom of the pane should still reveal the first
        // match. Keep keyboard focus and the insertion point in the search.
        revealFrame=requestAnimationFrame(()=>{
          if(tools.getClientRects().length)(first||empty).scrollIntoView({block:'nearest',inline:'nearest'});
        });
      }
    }
    function prepare(choice){
      const id=choice.dataset.lyricFont;
      const row=el('div','type-choice');row.dataset.face=id;
      const star=button('',()=>{
        if(pins.has(id))pins.delete(id);else pins.add(id);
        save('ripple-favorite-types',[...pins]);sync();filter();
      },'type-star');
      function sync(){
        star.textContent=pins.has(id)?'★':'☆';star.setAttribute('aria-label','收藏 '+LYRIC_FONTS[id].label);setPressed(star,pins.has(id));
      }
      sync();choice.before(row);row.append(choice,star);
      choice.addEventListener('click',()=>{if(id!==state.lyricFont){saved=state.lyricFont;restore.hidden=false}},true);
    }
    for(const choice of grid.querySelectorAll('[data-lyric-font]'))prepare(choice);
    grid.addEventListener('ripple:font-choice',({detail:choice})=>{
      ids.push(choice.dataset.lyricFont);
      prepare(choice);filter();
    });
    LocalLyricFonts.mount(tools);
    search.oninput=search.oncompositionend=family.onchange=filter;filter();
    const dlg=el('dialog','type-compare');dlg.setAttribute('aria-label','同句试字');effect.append(dlg);
    dlg.onkeydown=e=>e.stopPropagation();
    function open(){
      const line=state.lyrics[state.lyricIndex]?.text||state.tracks[state.current]?.title||'风把日落写进河流';
      const old=ListeningStudio.quickRead(),apply=ListeningStudio.beginTypeComparison();
      const head=el('header');head.append(el('strong','','同句试字'),button('取消',()=>dlg.close()));dlg.replaceChildren(head);
      const duo=el('div','type-pair');dlg.append(duo);
      for(const id of [old.font,ids.find(x=>x!==old.font&&pins.has(x))||ids.find(x=>x!==old.font)]){
        const card=el('section'),select=el('select'),sample=el('p','',line+'\n'+(state.lyrics[state.lyricIndex+1]?.text||line));
        select.setAttribute('aria-label','比较字体');
        for(const k of ids){
          const opt=new Option(LYRIC_FONTS[k].label,k);
          opt.style.fontFamily=LYRIC_FONTS[k].family;select.add(opt);
        }
        select.value=id;
        TypeControls.audition(select,trial=>{sample.style.fontFamily=LYRIC_FONTS[trial||select.value].family;});
        card.append(select,sample);duo.append(card);
        const sliders=[['字重',400,700,100,old.weight||500],['字距',0,12,1,old.letterSpace],['行距',80,150,1,old.lineSpace],['描边',0,1.5,.1,old.stroke]].map(([label,min,max,step,value])=>{
          const row=el('label','',label),i=el('input');Object.assign(i,{type:'range',min,max,step,value});row.append(i);card.append(row);i.oninput=draw;return i;
        });
        function draw(){
          const [w,ls,lh,st]=sliders.map(i=>+i.value);
          Object.assign(sample.style,{fontFamily:LYRIC_FONTS[select.value].family,fontWeight:w,letterSpacing:ls/100+'em',lineHeight:lh*.015,webkitTextStrokeWidth:st+'px'});
          sliders.forEach(i=>syncRange(i));
        }
        select.onchange=draw;draw();
        card.append(button('使用这一款',()=>{
          const [w,ls,lh,st]=sliders.map(i=>+i.value);
          const next={font:select.value,weight:w,letterSpace:ls,lineSpace:lh,stroke:st};
          const original={...old,weight:old.weight||500};
          apply(Object.fromEntries(Object.entries(next).filter(([k,v])=>v!==original[k])));
          dlg.close();
        }));
      }
      dlg.showModal();
    }
  }
  function install(){
    const eq=effect.querySelector('.eq-setting');
    eq.classList.add('ps-page');
    EqualizerView.mount(eq);
    fonts();
    const intro=el('label','entry-amount','入场强度'),input=el('input'),out=el('output');
    Object.assign(input,{type:'range',min:0,max:140,step:5,value:read('ripple-entrance-power',100)});
    intro.append(input,out);
    input.oninput=()=>{StageEntrance.intensity(+input.value/100);save('ripple-entrance-power',+input.value);sync();requestVisualPreview()};
    function sync(){out.value=input.value+'%';syncRange(input)}
    const studio=by('studioSettings');
    studio.prepend(intro);
    intro.hidden=window.SettingsPage?.studioSection!=='歌词出现';
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
