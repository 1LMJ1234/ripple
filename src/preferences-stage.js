/* Display helpers only. The studio owns every setting, preview and undo action. */
(()=>{
  'use strict';
  const by=id=>document.getElementById(id);
  const add=(tag,name,text)=>{
    const n=document.createElement(tag);
    n.className=name;
    if(text)n.textContent=text;
    return n;
  };
  function observe(node,fn,opts={childList:true}){
    const watcher=new MutationObserver(fn);watcher.observe(node,opts);return watcher;
  }
  function heading(title,mark){
    const label=add('h3','score-heading');
    if(mark){
      const icon=add('span','score-symbol');
      icon.setAttribute('aria-hidden','true');
      icon.innerHTML='<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6"><path d="'+mark+'"/></svg>';
      label.append(icon);
    }
    label.append(title);return label;
  }
  function songProof(menu){
    const track=state.tracks[state.current];
    const item=StageCatalog.find(ListeningStudio.quickRead().style);
    if(!track||!item)return;
    const info=add('div','score-song'),visual=add('img','score-print');
    visual.src='assets/stage-previews/'+item.id+'.jpg';visual.alt='';
    visual.onerror=()=>{visual.hidden=true;};
    const context=add('div','score-context');
    context.append(add('small','', '当前舞台 · '+item.label),heading(track.title||'正在播放'));
    if(track.artist)context.append(add('span','',track.artist));
    context.append(add('p','','记住后，下次在歌词舞台播放这首歌时会恢复它的舞台和字幕。'));
    info.append(visual,context);menu.querySelector('.studio-menu-list').before(info);
  }
  function studioPages(studio){
    const menu=by('studioMenu');
    function present(){
      if(menu.dataset.kind!=='settings'||menu.hidden||!studio.contains(menu))return;
      const where=menu.dataset.path||'';
      studio.dataset.score=where.split('/')[0];
      const pv=menu.querySelector('.pv-tuning');
      if(pv&&!pv.querySelector('.score-heading')){
        pv.prepend(heading('灯光与微尘','M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10M12 1v2M12 21v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4'));
        pv.querySelector('#pv-control-pvImpact')?.parentElement.before(heading('字幅与镜头','M4 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM17 10l5-3v10l-5-3'));
      }
      const list=menu.querySelector('.studio-menu-list');
      if(!list)return;
      if(where==='本曲演出'&&!menu.querySelector('.score-song'))songProof(menu);
      const stageSet=where==='舞台镜头/舞台构图'||where.startsWith('随机排演/');
      if(stageSet)list.classList.add('score-gallery');
      for(const b of list.querySelectorAll('.studio-option')){
        const label=b.querySelector('strong')?.textContent;
        const hint=b.querySelector('small')?.textContent;
        if(!b.hasAttribute('aria-pressed')||label==='灯光与粒子')b.classList.add('score-next');
        if(hint&&hint.length<=10&&!where.startsWith('歌词出现'))b.classList.add('score-value');
        if(stageSet&&!b.querySelector('.score-print')){
          const item=StageCatalog.stages.find(x=>x.label===label);
          if(item){
            const art=add('img','score-print');
            art.alt='';art.loading='lazy';art.decoding='async';art.src='assets/stage-previews/'+item.id+'.jpg';
            art.onerror=()=>{art.hidden=true;};
            const old=b.querySelector('.direction-preview');
            if(old)old.replaceChildren(art);else b.prepend(art);
          }
        }
      }
    }
    observe(by('trackTitle'),()=>{
      if(menu.dataset.path!=='本曲演出'||menu.hidden)return;
      menu.querySelector('.score-song')?.remove();present();
    });
    observe(menu,present,{childList:true,attributes:true,attributeFilter:['hidden','data-path','data-kind']});
    present();
  }
  function comparisonHeadings(){
    const compare=document.querySelector('#effectPanel .type-compare');
    if(compare)observe(compare,()=>{
      const columns=compare.querySelectorAll('.type-pair section');
      columns.forEach((column,index)=>{
        if(column.querySelector('.score-heading'))return;
        column.prepend(heading(index?'右侧字样':'左侧字样'));
        for(const control of column.querySelectorAll('input[type=range]')){
          const meter=add('output','type-meter');
          const unit=({'字重':'','字距':'％','行距':'％','描边':' px'})[control.parentElement.firstChild.textContent]||'';
          const display=()=>{meter.value=control.value+unit;};
          control.after(meter);control.addEventListener('input',display);display();
        }
      });
    });
  }
  function install(){
    const studio=by('studioSettings');
    if(!studio||!by('studioMenu')||!by('stageLibrary'))return;
    studioPages(studio);
    comparisonHeadings();
    for(const id of ['projectionSize','projectionInset']){
      const control=by(id),out=by(id+'Value');
      if(!control||!out)continue;
      observe(out,()=>syncRange(control));syncRange(control);
    }
    const desktop=by('desktopTrialControls');
    if(desktop)desktop.before(heading('浮窗与操作'));
    const labels=document.querySelector('.desktop-lyric-options');
    if(labels)labels.before(heading('字体与附行'));
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
