/* Attach behaviour to the transport popovers. The static panels have one
   semantic structure from first paint, including their keyboard close targets. */
(()=>{
  'use strict';
  const by=id=>document.getElementById(id);
  const make=(tag,cls,text)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    return n;
  };
  const icon=d=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';
  const paths={
    close:'M6 6l12 12M18 6 6 18',
    time:'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18 M12 7v5l3 2',
    moon:'M20.3 14.5A9 9 0 0 1 9.5 3.7 9 9 0 1 0 20.3 14.5ZM17 3v5M14.5 5.5h5',
    noise:'M3 11v2m3-6v10m3-13v16m3-10v4m3-8v12m3-10v8m3-5v2',
    rate:'M3 17a10 10 0 1 1 18 0M12 14l4-5M7 10l.5.5M12 7v.5M5 15h.5M18.5 15h.5',
    arrow:'M4 12h16m-6-6 6 6-6 6'
  };
  function heading(root,title,close){
    const header=make('header','console-head');
    const name=make('h2','',title);
    header.append(name,close);
    root.prepend(header);
    return header;
  }
  function status(root,kind,node){
    const row=make('div','console-status');
    row.innerHTML=icon(paths[kind]);row.append(node);
    root.querySelector('header').after(row);return row;
  }
  function sleep(root){
    root.querySelector('.console-status').insertAdjacentHTML('afterbegin',icon(paths.time));
    const form=root.querySelector('.sleep-dial'),minutes=form.querySelector('input');
    form.onsubmit=event=>{
      event.preventDefault();
      if(!form.reportValidity()||!minutes.value)return;
      setSleepTimer(minutes.value);root.hidden=true;by('sleepTimer').focus({preventScroll:true});
    };
  }
  function loop(root){
    const [a,b]=root.querySelectorAll('.loop-legend > span');
    const line=root.querySelector('.loop-plot > div'),point=root.querySelector('.loop-plot > i');
    function render(){
      if(root.hidden)return;
      const info=ListeningTools.status(),time=MusicSpace.clock(),duration=MusicSpace.duration()||1;
      const percent=t=>Math.max(0,Math.min(100,(t/duration)*100))+'%';
      const cue=Number.isFinite(info.a),end=Number.isFinite(info.b);
      a.textContent=cue?'A　'+ListeningTools.precise(info.a):'A　起点';
      b.textContent=end?'B　'+ListeningTools.precise(info.b):'B　终点';
      if(cue){
        line.style.left=percent(info.a);
        line.style.right='calc(100% - '+percent(end?info.b:Math.max(time,info.a))+')';
      }
      line.hidden=!cue;point.style.left=percent(time);
    }
    root.addEventListener('toggle',render);
    root.addEventListener('click',render);
    audio.addEventListener('timeupdate',render);
  }
  function noise(root){
    root.querySelector('.console-sound').insertAdjacentHTML('afterbegin',icon(paths.noise));
  }
  function night(root){
    root.querySelector('header').classList.add('console-head');
    const choice=root.querySelector('.night-choice');
    const line=make('div','console-status');line.innerHTML=icon(paths.moon);line.append(choice.querySelector('p'));
    choice.prepend(line);
    const more=by('nightMore');
    more.querySelector('span').innerHTML=icon(paths.arrow);
    const sync=()=>root.toggleAttribute('data-night-active',by('nightQuick').classList.contains('active'));
    new MutationObserver(sync).observe(by('nightQuick'),{attributes:true,attributeFilter:['class']});sync();
  }
  function rate(root){
    const old=root.querySelector('header'),buttons=make('div','console-rates');
    heading(root,'播放速度',old.querySelector('button'));old.remove();
    const value=make('output','console-speed');
    status(root,'rate',value);
    root.addEventListener('beforetoggle',e=>{
      if(e.newState==='open')value.textContent=by('playbackRate').textContent;
    });
    buttons.append(...root.querySelectorAll('[data-rate]'));root.querySelector('small').before(buttons);
  }
  function transport(){
    // The overflow slots move with window width. Never clone a playback control.
    const palette=by('transportPalette'),editor=by('transportOrder');
    if(!palette||!editor)return;
    const close=(text,run)=>{
      const b=make('button','console-x');
      b.type='button';b.setAttribute('aria-label',text);b.innerHTML=icon(paths.close);
      b.onclick=run;return b;
    };
    heading(palette,'更多播放工具',close('关闭播放工具',()=>{
      palette.hidePopover();by('transportMore').focus({preventScroll:true});
    }));
    const head=editor.querySelector('header'),title=make('div','console-head');
    title.append(head.querySelector('h2'),close('取消自定义',()=>editor.close()));head.prepend(title);
    head.querySelector('p').textContent='拖动或用 Alt + ↑ ↓ 排序，选择位置可换区。播放键固定居中。';
    editor.querySelector('footer').classList.add('console-foot');
    const list=editor.querySelector('.tool-columns');
    let into=null;
    const mark=section=>{
      if(section===into)return;
      into?.removeAttribute('data-drop');into=section;into?.setAttribute('data-drop','');
    };
    list.addEventListener('dragover',ev=>mark(ev.target.closest('section')));
    list.addEventListener('dragleave',ev=>{if(!list.contains(ev.relatedTarget))mark(null);});
    for(const event of ['dragend','drop','close'])editor.addEventListener(event,()=>mark(null));
  }
  function install(){
    for(const [id,build] of [['sleepMenu',sleep],['noiseMenu',noise],['abMenu',loop],['playbackTimelineMenu',null],['nightMenu',night],['speedChoices',rate],['quickSettings',null]]){
      const root=by(id);
      if(!root||root.dataset.console)continue;
      root.dataset.console=id;build?.(root);
      const close=root.querySelector('header [data-popover-close], header button[aria-label]:last-child');
      if(close){
        close.classList.add('console-x');close.innerHTML=icon(paths.close);
      }
    }
  }
  if(document.readyState==='loading'){
    document.addEventListener('DOMContentLoaded',install,{once:true});
    window.addEventListener('DOMContentLoaded',transport,{once:true});
  }else{install();transport();}
})();
