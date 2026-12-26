/* The preview may temporarily model a candidate, but only change/input
   events enter the active lyric scope and the shared undo history. */
window.LyricParticleEditor=(()=>{
  'use strict';
  const el=(tag,label,cls)=>{
    const item=document.createElement(tag);
    if(label)item.textContent=label;
    if(cls)item.className=cls;
    return item;
  };
  function mount(host,{quick=false,preview}={}){
    const studio=window.ListeningStudio;
    const wrap=el('div','','lyric-grains');
    wrap.dataset.grainsView=quick?'quick':'desk';
    let profile=studio.quickRead().lyricDust;
    const settings=el('div','','grains-fine');
    const inputs=new Map();
    const field=(target,key,title,items)=>{
      const row=el('label','',quick?'qt-field':'grains-row'),select=el('select');
      select.dataset.editOwner='typography';
      select.dataset.tool='particles-'+key;
      for(const [k,label] of items)select.add(new Option(label,k));
      select.value=profile[key];
      select.onchange=()=>{
        studio.setParticles(key,select.value);
        preview(studio.quickRead().lyricDust,true);
      };
      TypeControls.audition(select,value=>{
        const candidate=value===null?null:LyricParticles.resolve({...profile,[key]:value});
        preview(candidate,value!=null,value&&items.find(a=>a[0]===value)?.[1]);
      });
      row.append(el('span',title),select);
      target.append(row);return select;
    };
    const kind=field(wrap,'kind','歌词粒子',LyricParticles.kinds);
    const direction=field(settings,'direction','方向',LyricParticles.directions);
    for(const [key,spec] of Object.entries(LyricParticles.specs)){
      const fieldKey='particles-'+key;
      const input=RangeEditor.mount(settings,{
        key:fieldKey,spec,value:profile[key],owner:'typography',id:quick?'':fieldKey,
        commit(value,final){
          studio.setParticles(key,value,final);
          if(final)preview(studio.quickRead().lyricDust,true);
        }
      });
      inputs.set(key,input);
    }
    wrap.append(settings);
    function reflect(value){
      profile=value;
      kind.value=value.kind;direction.value=value.direction;
      settings.hidden=!LyricParticles.manual(value);
      for(const [key,input] of inputs)RangeEditor.reflect(input,value[key]);
    }
    wrap.updateParticles=reflect;reflect(profile);
    host.append(wrap);
  }
  document.addEventListener('ripple:lyric-particles',event=>{
    for(const wrap of document.querySelectorAll('.lyric-grains'))wrap.updateParticles?.(event.detail);
  });
  return {mount};
})();
