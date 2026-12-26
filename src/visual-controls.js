/* View bindings are optional. The same commands work in a quick sheet without
   the preferences pane, and in a preferences pane with no quick sheet open. */
window.VisualControls=(()=>{
  'use strict';
  const {materials,levels,spec}=VisualSettings;
  const byId=id=>document.getElementById(id);
  let model;
  function select(query,attr,active){
    for(const node of document.querySelectorAll(query)){
      const on=node.dataset[attr]===String(active);
      node.classList.toggle('active',on);
      node.setAttribute('aria-pressed',String(on));
    }
  }
  function paint(key,value,viewOnly=false){
    const root=document.body;
    if(key==='material'){
      root.dataset.material=value;
      root.classList.toggle('mat-frosted',value==='frosted');
      root.classList.toggle('mat-liquid',value==='liquid');
      const output=byId('materialDescription');
      if(output)output.textContent='全局 · '+materials[value];
      select('#materialSwitch [data-material], #playerTuning [data-material], .daily-material [data-material]','material',value);
      if(!viewOnly)applyMaterialVars();
      return;
    }
    const {unit='%'}=spec[key];
    const output=byId(key+'Value');
    if(output)output.textContent=value+unit;
    for(const input of document.querySelectorAll('input[data-visual-key="'+key+'"]')){
      if(input.closest('#playerTuning')){
        RangeEditor.reflect(input,value);
        continue;
      }
      if(input.valueAsNumber!==value)input.value=value;
      input.setAttribute('aria-valuetext',value+unit);
      syncRange(input);
    }
    if(key==='matStrength'){
      select('#materialLevelSwitch [data-material-level]','materialLevel',state.materialLevel);
      const label=byId('materialLevelValue');
      if(label)label.textContent=levels[state.materialLevel].label;
      if(!viewOnly)applyMaterialVars();
      return;
    }
    if(!viewOnly&&key==='intensity'){
      root.classList.toggle('reduced-motion',value===0);
      if(!value){SceneTransitions.cancel();window.ParticleMotes?.clear()}
      if(state.atmosphere==='glass')ensureRainRenderer()?.setVisible(rainEffectAllowed());
    }
    if(!viewOnly&&key==='hue')applyHue();
    if(key==='musicGlow')select('#musicGlowChoices [data-glow]','glow',value);
  }
  function init(){
    if(model)return;
    model=VisualSettings.create(state,localStorage,EditSession,(key,value)=>{
      paint(key,value);
      if(!initializing)requestVisualPreview();
    });
    let initializing=true;
    for(const [key,opt] of Object.entries(spec)){
      const input=byId(key);
      if(!input)continue;
      input.dataset.visualKey=key;
      input.min=opt.min;input.max=opt.max;input.step=opt.step||1;
      input.addEventListener('input',()=>model.set(key,input.valueAsNumber,false));
      input.addEventListener('change',()=>model.set(key,input.valueAsNumber));
      input.addEventListener('blur',EditSession.finish);
    }
    for(const b of document.querySelectorAll('#materialSwitch [data-material]'))
      b.addEventListener('click',()=>model.set('material',b.dataset.material));
    for(const b of document.querySelectorAll('#materialLevelSwitch [data-material-level]'))
      b.addEventListener('click',()=>setMaterialLevel(b.dataset.materialLevel));
    for(const b of document.querySelectorAll('#musicGlowChoices [data-glow]'))
      b.addEventListener('click',()=>model.set('musicGlow',Number(b.dataset.glow)));
    model.refresh();
    initializing=false;
  }
  function setMaterialLevel(key,announce=true){
    const entry=levels[key]||levels.balanced;
    model.set('matStrength',entry.strength);
    if(announce)toast('材质档位 · '+entry.label);
  }
  function reflect(){
    if(!model)return;
    for(const key of Object.keys(spec))paint(key,model.read(key),true);
    paint('material',model.read('material'),true);
  }
  return {init,reflect,materials,spec,setMaterialLevel,read:key=>model.read(key),set:(...args)=>model.set(...args)};
})();
