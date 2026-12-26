/* One range and one numeric entry edit the same value. Incomplete keyboard
   input is local to the field until committed, never part of the preset. */
(()=>{
  'use strict';
  const mounted=new WeakMap();
  function reflect(input,value){
    const view=mounted.get(input);
    if(!view)return;
    const {number,unit}=view;
    const changed=input.valueAsNumber!==value;
    if(changed)input.value=value;
    if(changed||number!==document.activeElement)number.value=input.value;
    input.setAttribute('aria-valuetext',input.value+unit);
    const fill=100*(input.valueAsNumber-input.min)/(input.max-input.min)+'%';
    input.style.setProperty('--fill',fill);
    input.style.setProperty('--range-progress',fill);
    if(input.id&&typeof syncRange==='function')syncRange(input);
  }
  function mount(host,{key,spec,value,owner,id,commit}){
    const {label,min,max,step=1,unit='%'}=spec;
    const row=document.createElement('div');
    row.className=id?'type-range':'qt-range';
    const tag=document.createElement('span');
    tag.textContent=label;
    const input=document.createElement('input');
    Object.assign(input,{type:'range',min,max,step});
    if(id)input.id=id;
    else input.dataset.tool=key;
    input.setAttribute('aria-label',label);
    input.dataset.editOwner=owner;
    const group=document.createElement('span');
    group.className='range-entry';
    const number=document.createElement('input');
    Object.assign(number,{type:'number',min,max,step,inputMode:step<1?'decimal':'numeric'});
    number.setAttribute('aria-label',label+'数值（'+unit.trim()+'）');
    number.dataset.editOwner=owner;
    number.dataset.precision=key;
    if(!id)number.dataset.tool=key+'-number';
    group.title=label+' · '+min+' – '+max+unit+'，回车确认';
    const suffix=document.createElement('span');
    suffix.textContent=unit.trim();
    suffix.setAttribute('aria-hidden','true');
    group.append(number,suffix);
    row.append(tag,input,group);host.append(row);
    mounted.set(input,{number,unit});
    function change(final){
      const n=input.valueAsNumber;
      reflect(input,n);
      commit(n,final);
    }
    input.oninput=()=>change(false);
    input.onchange=()=>change(true);
    input.addEventListener('blur',EditSession.finish);
    function submit(){
      const n=number.valueAsNumber,before=input.valueAsNumber;
      // Let the native range apply precisely the same clamping and step as a drag.
      if(Number.isFinite(n))input.value=n;
      number.value=input.value;
      if(input.valueAsNumber!==before)change(true);
    }
    number.onfocus=()=>number.select();
    number.onchange=submit;
    number.onblur=()=>{number.value=input.value};
    number.onkeydown=event=>{
      if(event.isComposing||!['Enter','Escape'].includes(event.key))return;
      event.preventDefault();event.stopPropagation();
      if(event.key==='Enter')submit();
      else number.value=input.value;
      input.focus({preventScroll:true});
    };
    reflect(input,value);
    return input;
  }
  window.RangeEditor={mount,reflect};
})();
