/* Independently mounted controls share a scoped setting, never a DOM node. */
(()=>{
  'use strict';
  const studio=window.ListeningStudio;
  const by=id=>document.getElementById(id);
  const controls=new Map();
  let scope,face,weight;
  const weights=[['','随版式'],[400,'常规'],[500,'中等'],[600,'半粗'],[700,'醒目']];
  function field(host,key,value,quick,onChange){
    const id=quick?'':'modeLyric'+key[0].toUpperCase()+key.slice(1);
    const input=RangeEditor.mount(host,{key,id,value,spec:TypeSettings.fields[key],owner:'typography',
      commit(n,final){
        studio.quickWrite(key,n,final);
        onChange?.(final);
      }
    });
    input.dataset.typeKey=key;
    if(id)controls.set(key,input);
    return input;
  }
  function scopeButton(button,profile,group,title,modeVisible=false){
    const local=profile.local[group];
    const perLayout=group==='entrance'&&profile.defaultEntrance;
    const inherited=perLayout?'版式默认':'跟随全局';
    const label=local?(modeVisible?'仅此模式':profile.label+'独立'):inherited;
    if(button.textContent!==label)button.textContent=label;
    button.classList.add('scope-choice');
    button.setAttribute('aria-pressed',String(local));
    button.title=local?(perLayout?'恢复版式默认':'改为跟随全局'):'仅为'+profile.label+'独立设置';
    button.setAttribute('aria-label',title+' · '+label+' · '+button.title);
  }
  function reflect(profile){
    if(!scope)return;
    const local=profile.local.type;
    scopeButton(scope,profile,'type','字体与排布');
    face.options[0].hidden=!local;
    face.value=local?(profile.ownFont||'shared'):profile.font;
    weight.value=profile.weight||'';
    for(const [key,input]of controls)RangeEditor.reflect(input,profile[key]);
    document.dispatchEvent(new CustomEvent('ripple:typography',{detail:profile}));
  }
  // Browsing the native top layer never writes a preference. The committed
  // option remains checked and the original sample returns on light dismiss.
  function audition(select,preview){
    let candidate,watch=0,usingKeys=false;
    function reset(){
      if(watch)cancelAnimationFrame(watch);
      watch=0;
      if(candidate===undefined)return;
      candidate=undefined;
      if(select.isConnected)preview(null);
    }
    function watchPicker(){
      if(select.isConnected&&select.matches(':open'))watch=requestAnimationFrame(watchPicker);
      else reset();
    }
    function inspect(event){
      const option=event.target.closest('option');
      if(!option||option.disabled||option.hidden||!select.matches(':open'))return;
      const next=option.value;
      if(next===candidate)return;
      if(next===select.value){reset();return;}
      candidate=next;
      preview(next);
      if(!watch)watch=requestAnimationFrame(watchPicker);
    }
    // Preserve the live verse and the transport on opposite sides of a
    // picker. Use real positions: a docked tool can move between monitors
    // or switch sides, and its proof can grow by several lines.
    function fit(){
      const r=select.getBoundingClientRect();
      const limit=window.innerHeight-r.bottom-18;
      let space=limit,above=0,up=false,step=41;
      const pane=select.closest('#playerTuning');
      if(pane){
        const proof=pane.querySelector('.qt-proof')?.getBoundingClientRect();
        const player=document.querySelector('#playerView .transport')?.getBoundingClientRect();
        if(player?.height&&player.top>r.bottom&&player.left<r.right&&player.right>r.left)
          space=Math.min(space,player.top-r.bottom-9);
        above=r.top-Math.max(10,proof?.bottom||0)-9;
        // Prefer opening downward. Flip if there is a longer clear run
        // above the field and Chromium can use the upper anchor.
        up=r.top>window.innerHeight-r.bottom&&above>space+26&&above>=125;
        if(up)space=above;
        if(space<137&&space>=125)step=37;
        if(space<125)space=limit;
      }
      const lines=Math.min(6,Math.floor((space-14)/step));
      select.style.setProperty('--picker-order',up?'most-height':'normal');
      select.style.setProperty('--picker-row',step+'px');
      select.style.setProperty('--picker-height',(lines>=3?lines*step+14:260)+'px');
    }
    // Scrolling to End/Home can generate pointerover for an option beneath
    // a stationary pointer. Keep keyboard preview until it actually moves.
    select.addEventListener('pointerdown',()=>{usingKeys=false;if(!select.matches(':open'))fit()});
    select.addEventListener('keydown',()=>{usingKeys=true;if(!select.matches(':open'))fit()});
    select.addEventListener('pointerover',event=>{if(!usingKeys)inspect(event)});
    select.addEventListener('pointermove',event=>{
      if(usingKeys&&(event.movementX||event.movementY)){usingKeys=false;inspect(event)}
    });
    select.addEventListener('focusin',inspect);
    select.addEventListener('input',reset);
  }
  function install(){
    if(scope)return;
    const host=by('modeLyricTypeface');
    face=by('modeLyricFont');weight=by('modeLyricWeight');
    scope=document.createElement('button');scope.type='button';scope.id='modeLyricScope';
    scope.onclick=()=>studio.setScope('type',!studio.quickRead().local.type);
    const heading=document.createElement('header');
    const title=document.createElement('strong');title.textContent='字体与排布';
    heading.append(title,scope);host.prepend(heading);
    for(const select of [face,weight,scope])select.dataset.editOwner='typography';
    face.onchange=()=>studio.quickWrite('font',face.value==='shared'?undefined:face.value);
    weight.onchange=()=>studio.quickWrite('weight',Number(weight.value)||undefined);
    const profile=studio.quickRead();
    for(const key of Object.keys(TypeSettings.fields))field(host,key,profile[key],false);
    reflect(profile);
  }
  window.TypeControls={audition,install,field,reflect,scopeButton,weights};
})();
