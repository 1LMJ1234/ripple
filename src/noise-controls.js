/* The transport and full settings edit the same layer model. Power remains a
   live action, while changes to levels, layers and named mixes can be undone. */
window.NoiseControls=(()=>{
  'use strict';
  const A=AmbientCore,M=AmbientMixer,views=new Map(),by=id=>document.getElementById(id);
  const paths={
      white:'M4 12h2m3-7v14m4-10v6m4-11v16m4-10v4',
      pink:'M2 8q5-5 10 0t10 0M2 14q5-5 10 0t10 0M2 20q5-5 10 0t10 0',
      brown:'M2 17l6-9 4 6 4-8 6 11',
      rain:'M4 12q-3-7 5-7Q17-1 19 8q5 1 2 5M8 14l-2 5m8-5-2 5m8-5-2 5',
      ocean:'M2 14c3-10 16-11 16-4-5-3-9 3-5 6m-11 3q5-4 10 0t10 0',
      fire:'M11 3q1 7-4 9l-2-3q-5 15 8 12c11-1 5-14-2-18z',
      thunder:'M3 14Q-2 6 8 7q5-8 10 0 8 0 3 7M14 9l-6 7h5l-2 6',
      forest:'M8 3 2 14h4l-4 5h12l-4-5h4Zm8 5 6 12h-6',
      night:'M18 17A9 9 0 0 1 8 3a9 9 0 1 0 10 14M17 3v6m-3-3h6',
      fan:'M12 12C0 2 17-3 12 12c10-12 16 4 0 0 12 10-5 16 0 0-10 12-16-4 0 0',
      train:'M5 3h14v14H5zM5 11h14M8 17l-4 5m12-5 4 5M8 14h1m6 0h1',
      cafe:'M3 8h14v5q0 7-7 7t-7-7zM18 9q7 2 0 5M8 2v3m5-3v3',
    brook:'M8 3c9 4-8 5 0 8s0 6-5 7m13-15c4 3-4 5 0 7s7 6-3 11',
    bamboo:'M7 22 9 2M5 8l6 1M5 15l5 1M9 11Q14 5 21 9 16 14 9 11ZM8 17q6-4 10 1-5 3-10-1',
    glass:'M3 3h18v18H3zM5 16l8-10M11 18l5-6M17 6l-1 1',
    eaves:'M2 9l10-6 10 6M4 9h16m-8 2c-10 12 10 12 0 0ZM5 12v3m14-3v3',
    pages:'M12 7Q8 4 3 5v13q5-1 9 2 4-3 9-2V5q-5-1-9 2v13M6 9l3 1m-3 3 3 1',
    clock:'M4 6q8-6 16 0M12 4l4 10m1 0a3.5 3.5 0 1 0 .1 0zM3 15q3 6 10 6',
    cabin:'m3 12 7-2 1-7q1-2 2 0l1 7 7 2v2l-7-1-1 5 3 2-4-1-4 1 3-2-1-5-7 1z',
    port:'M2 19q2-2 5 0t5 0 5 0 5 0M4 12l2 4h12l2-4-8-3zM8 10V6h8v4M12 6V3',
    snow:'M12 3v18M4 7l16 10M4 17 20 7M9 5l3 2 3-2M9 19l3-2 3 2M4 11l3-2-1-3M18 18l-1-3 3-2',
    bells:'M12 2v2M4 11c1-10 15-10 16 0zM12 11v4m0 0l3 1-2 6-3-1zm-5-4v4m10-4v2'
  };
  const icon=id=>'<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[id]+'"/></svg>';
  function el(tag,cls,text){
    const n=document.createElement(tag);n.className=cls;
    if(text)n.textContent=text;
    return n;
  }
  function button(text,label,click){
    const n=el('button','',text);n.type='button';n.dataset.editOwner='noise';
    if(label)n.setAttribute('aria-label',label);
    n.onclick=click;return n;
  }
  function setPressed(b,on) {
    b.classList.toggle('active',on);
    if(b.getAttribute('aria-pressed')!==String(on))b.setAttribute('aria-pressed',String(on));
  }
  const text=(n,value)=>{if(n.textContent!==value)n.textContent=value;};
  const serialize=()=>JSON.stringify(M.snapshot());
  function commit(value,label,id='layers',final=true) {
    EditSession.apply('noise.'+id,serialize,str=>M.apply(JSON.parse(str)),JSON.stringify(value),{label,final});
  }
  function bookmarks(value,label) {
    EditSession.apply('noise.library',()=>JSON.stringify(M.saved()),str=>M.store(JSON.parse(str)),JSON.stringify(value),{label});
  }
  function mode(value){
    EditSession.apply('noise.mode',()=>state.noiseMode,setNoiseMode,value,{label:'环境声播放方式'});
  }
  function setMulti(value){for(const view of views.values())view.multi=value;}
  function pick(view,id,multiple) {
    const copy=M.snapshot(),layers=copy.layers;
    if(!multiple)copy.layers=[A.item(id)];
    else {
      const at=layers.findIndex(l=>l.id===id);
      if(at!==-1) {
        if(layers.length===1){toast('仅剩一层，可选另一声景或停止播放');return;}
        layers.splice(at,1);
      } else {
        if(layers.length>=A.limit){toast('可同时叠加四层，先取消一个选中的声景');return;}
        layers.push(A.item(id,52,32));
      }
    }
    setMulti(multiple);commit(copy,'环境声组合');refresh();
  }
  function change(id,field,value,final=true) {
    const copy=M.snapshot(),layer=copy.layers.find(l=>l.id===id);
    if(!layer)return;
    layer[field]=value;
    commit(copy,A.names[id]+({muted:'静音',volume:'音量',swell:'起伏'})[field],id+'.'+field,final);
  }
  function layerRow(view,id) {
    const row=el('div','amb-layer');
    row.dataset.layer=id;
    const title=el('strong','',A.names[id]);
    title.insertAdjacentHTML('afterbegin',icon(id));
    const mute=button('静音',A.names[id]+'静音',()=>change(id,'muted',mute.getAttribute('aria-pressed')!=='true'));
    const remove=button('×','移除'+A.names[id],()=>{
      const focused=remove===document.activeElement;
      pick(view,id,true);
      if(focused)view.layers.querySelector('button')?.focus({preventScroll:true});
    });
    mute.className='amb-mute';remove.className='amb-remove';
    const bar=el('div','amb-layer-title');
    bar.append(title,mute,remove);row.append(bar);
    for(const field of ['volume','swell']){
      const label=field==='volume'?'音量':'起伏';
      const track=el('label','amb-scale');
      const input=el('input','');
      Object.assign(input,{type:'range',min:0,max:100,step:1});
      input.setAttribute('aria-label',A.names[id]+label);
      input.dataset.editOwner='noise';input.dataset.attr=field;
      input.oninput=()=>change(id,field,input.valueAsNumber,false);
      input.onchange=()=>change(id,field,input.valueAsNumber);
      input.addEventListener('blur',EditSession.finish);
      track.append(el('span','',label),input,el('output',''));row.append(track);
    }
    return row;
  }
  function level(input,output,value){
    if(input.valueAsNumber!==value)input.value=String(value);
    const label=value+'%';text(output,label);input.setAttribute('aria-valuetext',label);input.style.setProperty('--amb-level',label);syncRange(input);
  }
  function refreshMix(view,saved,copy) {
    const key=copy.layers.map(l=>l.id).join(':');
    if(view.key!==key) {
      view.key=key;
      view.layers.replaceChildren(...copy.layers.map(l=>layerRow(view,l.id)));
    }
    copy.layers.forEach((data,i)=>{
      const row=view.layers.children[i];
      row.toggleAttribute('data-muted',data.muted);
      const muted=row.querySelector('.amb-mute');
      setPressed(muted,data.muted);text(muted,data.muted?'恢复':'静音');
      row.querySelector('.amb-remove').disabled=copy.layers.length===1;
      for(const input of row.querySelectorAll('input'))level(input,input.nextElementSibling,data[input.dataset.attr]);
    });
    const stamp=JSON.stringify(saved);
    if(stamp===view.lastSaved)return;
    view.lastSaved=stamp;view.shelf.replaceChildren();
    for(const {name,layers,levels} of saved){
      const line=el('div','amb-recall');
      const use=button(name,'载入组合 '+name,()=>{
        setMulti(layers.length>1);
        commit({layers,levels},'载入环境声组合');
        view.name.value=name;view.name.dispatchEvent(new Event('input'));refresh();
      });
      const remove=button('×','删除组合 '+name,()=>{
        bookmarks(M.saved().filter(item=>item.name!==name),'移除环境声组合');
        view.name.focus({preventScroll:true});view.name.dispatchEvent(new Event('input'));
      });
      use.append(el('small','',layers.map(l=>A.names[l.id]).join(' · ')));
      line.append(use,remove);view.shelf.append(line);
    }
  }
  function createMix(view) {
    const section=el('div','amb-mixer');
    view.layers=el('div','amb-layers');
    const form=el('form','amb-save');
    const name=view.name=el('input','');
    name.placeholder='组合名称';name.maxLength=28;name.autocomplete='off';
    name.dataset.editOwner='noise';name.setAttribute('aria-label','组合名称');
    const save=button('保存组合');
    save.type='submit';
    name.oninput=()=>{save.textContent=M.saved().some(s=>s.name===name.value.trim())?'更新组合':'保存组合';};
    form.onsubmit=e=>{
      e.preventDefault();
      const title=name.value.trim();
      if(!title){name.focus();toast('先给这套组合起个名字');return;}
      const previous=M.saved().filter(s=>s.name!==title);
      if(previous.length>=24){toast('已保存 24 套组合，请先移除一套');return;}
      bookmarks([{name:title,...M.snapshot()},...previous],'保存环境声组合');
      if(M.saved()[0]?.name===title){toast('已保存「'+title+'」');name.value='';name.oninput();view.shelf.firstElementChild?.scrollIntoView({block:'nearest'});}
    };
    form.append(name,save);
    view.shelf=el('div','amb-shelf');
    section.append(view.layers,form,view.shelf);
    return section;
  }
  function bind(view){
    if(views.has(view.root))return;
    const {root,quick,toggle,volume}=view;
    const initial=M.snapshot();
    view.multi=views.values().next().value?.multi??initial.layers.length>1;
    view.tab=A.order.indexOf(initial.layers[0].id)<12?'original':'extra';
    if(!quick){
      for(const [id,name] of [['mix','叠加音乐'],['solo','独立放松']]) {
        const b=button(name);b.dataset.noiseMode=id;toggle.before(b);
      }
    }
    view.modes=[...root.querySelectorAll('[data-noise-mode]')];
    for(const b of view.modes){b.dataset.editOwner='noise';b.onclick=()=>mode(b.dataset.noiseMode);}
    toggle.dataset.editOwner='noise';
    toggle.onclick=()=>state.noiseEnabled?stopNoise(true):void startNoise();
    volume.dataset.editOwner='noise';
    const setLevel=final=>{
      const mode=state.noiseMode;
      EditSession.apply('noise.volume.'+mode,()=>M.snapshot().levels[mode],
        v=>M.volume(v,mode),volume.valueAsNumber,{final,label:'环境音量'});
    };
    volume.oninput=()=>setLevel(false);volume.onchange=()=>setLevel(true);
    volume.addEventListener('blur',EditSession.finish);
    const sections=view.sections=el('div','amb-pages');
    const tools=el('div','amb-picker');
    const grid=view.grid=quick?root.querySelector('.noise-preset-grid'):el('div','noise-preset-grid');
    view.panels=createMix(view);
    view.tabs=[];
    if(quick){
      for(const [id,label] of [['original','经典'],['extra','新声'],['adjust','调配']]){
        const tab=button(label,null,()=>{
          if(view.tab===id)return;
          view.tab=id;refresh();
          sections.scrollTop=0;window.UiMotion?.content(sections);
        });
        tab.dataset.ambTab=id;
        view.tabs.push(tab);tools.append(tab);
      }
    } else tools.append(el('strong','',A.order.length+' 种环境声'));
    const multi=view.multiButton=button('多选','多选叠加声景，最多四层',()=>{setMulti(!view.multi);refresh();});
    multi.title='多选叠加，最多四层。也可以按住 Shift 点击声景。';
    multi.className='amb-multi';tools.append(multi);
    view.choices=A.order.map(id=>{
      let b=grid.querySelector('[data-noise-preset="'+id+'"]');
      if(!b){b=button(A.names[id]);b.dataset.noisePreset=id;grid.append(b);}
      b.type='button';b.dataset.editOwner='noise';
      b.insertAdjacentHTML('afterbegin',icon(id));
      b.onclick=event=>pick(view,id,view.multi||event.shiftKey);
      return b;
    });
    sections.append(grid,view.panels);
    if(quick)root.querySelector('.noise-volume').before(tools,sections);
    else root.append(tools,sections);
    views.set(root,view);refresh();
  }
  function refresh() {
    const copy=M.snapshot(), items=copy.layers,saved=M.saved();
    const {noiseEnabled:enabled,noiseMode,noiseVolume}=state;
    const title=items.length===1?A.names[items[0].id]:items.length+' 层';
    const pending=M.inspect().loading;
    const stateLabel=pending?'准备声音…':enabled?title+' · '+(noiseMode==='mix'?'混音中':'独立播放'):'未开启';
    by('noiseQuick').classList.toggle('active',enabled);
    text(by('noiseQuickLabel'),enabled?title:'白噪');
    for(const view of views.values()){
      const {toggle,quick,status,volume,out}=view;
      text(status,stateLabel);text(toggle,enabled?(pending?'取消':'停止白噪音'):'开始放松');setPressed(toggle,enabled);
      for(const mode of view.modes)setPressed(mode,mode.dataset.noiseMode===noiseMode);
      const adjust=quick&&view.tab==='adjust';
      view.grid.hidden=adjust;view.panels.hidden=quick&&!adjust;
      for(const tab of view.tabs){
        setPressed(tab,view.tab===tab.dataset.ambTab);
        if(tab.dataset.ambTab==='adjust')text(tab,'调配 '+items.length);
      }
      view.multiButton.hidden=adjust;
      setPressed(view.multiButton,view.multi);text(view.multiButton,view.multi?'多选 '+items.length+'/4':'多选');
      for(const [index,b] of view.choices.entries()){
        b.hidden=quick&&(view.tab==='original'?index>=12:index<12);
        setPressed(b,items.some(i=>i.id===b.dataset.noisePreset));
      }
      level(volume,out,noiseVolume);
      text(volume.parentElement.querySelector('span'),noiseMode==='solo'?'独立音量':'叠加音量');
      refreshMix(view,saved,copy);
    }
  }
  function mountQuick() {
    bind({root:by('noiseMenu'),quick:true,status:by('noiseStatus'),toggle:by('noiseToggle'),
      volume:by('noiseVolume'),out:by('noiseVolumeValue')});
  }
  function mountFull(){
    const root=by('noisePreferences');
    if(root)bind({root,status:by('noisePreferenceStatus'),toggle:by('noisePower'),
      volume:by('noisePreferenceVolume'),out:by('noisePreferenceValue')});
  }
  return {mountFull,mountQuick,refresh};
})();
