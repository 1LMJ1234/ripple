/* Render a pair of independent controls over one live equalizer. */
(()=>{
  'use strict';
  const make=(tag,cls,text)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    if(tag==='button')n.type='button';
    n.dataset.editOwner='eq';
    return n;
  };
  const signed=n=>(n>0?'+':'')+n;
  function pathFor(gains){
    return gains.map((n,i)=>(i?'L':'M')+(25+50*i)+' '+(56-n*4)).join('');
  }
  function stamp(gains){
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('aria-hidden','true');icon.setAttribute('viewBox','0 0 500 112');
    icon.setAttribute('preserveAspectRatio','none');
    icon.innerHTML='<path class="eq-reference" d="M25 56H475" vector-effect="non-scaling-stroke"/><path class="eq-sample" vector-effect="non-scaling-stroke"/>';
    icon.lastElementChild.setAttribute('d',pathFor(gains));return icon;
  }
  function mount(host,{quick=false,onFull,onState,sliding=false}={}){
    const {presets}=EqualizerCore;
    const freqs=SoundLabCore.eqFrequencies;
    const uid=key=>quick?'quick'+key[0].toUpperCase()+key.slice(1):key;
    const part=(cls,id)=>{const n=make('div',cls);n.id=uid(id);return n};
    const plot=part('equalizer-plot','equalizerPlot'),bands=part('eq-bands','eqBands'),choices=part('eq-presets','eqPresets');
    const tools=make('div','curve-tools'),rail=make('div','ps-eq-rail');
    // Hover and live gain occupy the same status slot as the preset.
    // Changing text must not move a control under an approaching pointer.
    const info=quick?make('output'):host.querySelector('#eqPresetValue');
    const toggle=make('button','eq-detail'),switcher=make('button','eq-switch');
    const help=make('small','ps-eq-tip','拖动圆点或推子调节，双击归零。方向键每次调节 0.5 dB。');
    const graph=make('div','curve');
    graph.innerHTML='<svg viewBox="0 0 500 112" preserveAspectRatio="none" aria-hidden="true">'+
      '<path class="eqGrid" d="M25 8H475M25 32H475M25 80H475M25 104H475"/>'+
      '<path class="eq-zero" d="M25 56H475" vector-effect="non-scaling-stroke"/>'+
      '<path class="eqFill"/><path class="eqShape" vector-effect="non-scaling-stroke"/>'+
      '<path class="eq-ghost" vector-effect="non-scaling-stroke"/></svg>';
    const ghost=graph.querySelector('.eq-ghost'),guide=make('div','eq-guide');
    guide.hidden=true;graph.append(guide);
    for(const n of [12,0,-12]){
      const tick=make('span','eq-tick',signed(n));
      tick.style.top=(56-n*4)/1.12+'%';
      tick.setAttribute('aria-hidden','true');graph.append(tick);
    }
    graph.setAttribute('role','group');graph.setAttribute('aria-label','均衡器曲线');
    const links=host.querySelector('.eq-links');
    if(links)rail.append(links);
    if(quick)tools.append(info);
    tools.append(switcher,toggle);rail.append(tools);plot.append(rail,graph,help);
    const anchor=host.querySelector('.eq-custom');
    const nodes=[plot,bands,make('h3','eq-heading','音色预设'),choices];
    if(anchor)anchor.before(...nodes);else host.append(...nodes);
    let fine=Equalizer.fine,small=false,current,active=-1;
    let hovered=null,focused=null;
    function preview(){
      if(!current)return;
      const key=(hovered||focused)?.dataset.eq;
      const gains=key&&key!==current.preset&&presets[key].gains;
      const show=!!gains&&!graph.hidden;
      plot.toggleAttribute('data-preview',show);
      ghost.setAttribute('d',show?pathFor(gains):'');
      if(show)info.textContent='预览 · '+presets[key].label;
      return show;
    }
    const updateInfo=()=>{
      if(!current)return;
      const editing=active>=0;
      guide.hidden=!editing;
      if(editing)guide.style.left=(5+active*10)+'%';
      plot.toggleAttribute('data-editing',editing);
      if(preview())return;
      const text=editing?freqs[active]+' Hz  '+signed(current.gains[active])+' dB':presets[current.preset].label+(quick?' · dB':'');
      if(info.textContent!==text)info.textContent=text;
    };
    function highlight(index){active=index;updateInfo()}
    const buttons=Object.entries(presets).map(([key,{label,gains}])=>{
      const btn=make('button','',label);
      if(!quick)btn.prepend(stamp(gains||Equalizer.snapshot().gains));
      btn.dataset.eq=key;btn.onclick=()=>{Equalizer.select(key);};
      btn.onpointermove=e=>{if(e.pointerType!=='touch'&&hovered!==btn){hovered=btn;updateInfo()}};
      btn.onpointerleave=btn.onpointercancel=()=>{if(hovered===btn){hovered=null;updateInfo()}};
      btn.onfocus=()=>{if(btn.matches(':focus-visible')){focused=btn;updateInfo()}};
      btn.onblur=()=>{if(focused===btn){focused=null;updateInfo()}};
      choices.append(btn);return btn;
    });
    const custom=choices.querySelector('[data-eq=custom] .eq-sample');
    const rows=freqs.map((freq,i)=>{
      const name=freq>=1000?freq/1000+'K':String(freq);
      const label=make('label'),out=make('output'),input=make('input'),dot=make('button','curve-handle');
      const tag=make('span','curve-tag',name);
      Object.assign(input,{type:'range',min:'-12',max:'12',step:'0.5'});
      input.dataset.eqBand=i;out.dataset.eqOut=i;
      dot.setAttribute('role','slider');dot.setAttribute('aria-orientation','vertical');
      dot.setAttribute('aria-valuemin','-12');dot.setAttribute('aria-valuemax','12');
      for(const n of [input,dot]){
        n.setAttribute('aria-label',freq+' Hz 增益');
        n.ondblclick=()=>Equalizer.band(i,0);
        n.onfocus=()=>highlight(i);n.onblur=()=>{highlight(-1);Equalizer.finish()};
        n.onpointerenter=()=>highlight(i);
        n.onpointerleave=()=>{if(!n.matches(':focus,:active'))highlight(-1)};
      }
      input.oninput=()=>{highlight(i);Equalizer.band(i,input.value,false)};
      input.onchange=Equalizer.finish;
      label.append(out,input,make('span','',name));bands.append(label);
      tag.style.left=dot.style.left=(5+10*i)+'%';graph.append(dot,tag);
      let offset=null;
      dot.onpointerdown=e=>{
        if(!fine||e.button!==0)return;
        dot.setPointerCapture(e.pointerId);
        offset={y:e.clientY,value:current.gains[i],height:Math.max(1,graph.getBoundingClientRect().height)};
        highlight(i);
      };
      dot.onpointermove=e=>{
        if(!offset||!dot.hasPointerCapture(e.pointerId))return;
        Equalizer.band(i,offset.value+(offset.y-e.clientY)*28/offset.height,false);
      };
      dot.onlostpointercapture=()=>{offset=null;Equalizer.finish()};
      dot.onkeydown=e=>{
        const n=current.gains[i],v={ArrowLeft:n-.5,ArrowDown:n-.5,ArrowRight:n+.5,ArrowUp:n+.5,Home:-12,End:12,'0':0}[e.key];
        if(v==null)return;
        e.preventDefault();e.stopPropagation();Equalizer.band(i,v);
      };
      return {out,input,dot};
    });
    const selectLayout=()=>{
      const full=quick&&EditSession.preferred==='full';
      toggle.textContent=fine?'收起精调':full?'进入精调':'精调';
      toggle.title=!fine&&full?'前往完整设置精调':'在原处展开或收起推子';
      toggle.setAttribute('aria-expanded',String(fine));
      switcher.hidden=!fine||!small;
      switcher.textContent=sliding?'显示曲线':'显示推子';
      graph.hidden=fine&&small&&sliding;
      help.hidden=!fine;
      bands.classList.toggle('eq-collapsed',!fine||small&&!sliding);
      plot.toggleAttribute('data-fine',fine);
      for(const {dot} of rows)dot.disabled=!fine;
      updateInfo();
    };
    toggle.onclick=()=>{
      const full=!fine&&quick&&EditSession.preferred==='full';
      Equalizer.setFine(!fine);
      if(full)onFull?.();
    };
    switcher.onclick=()=>{sliding=!sliding;selectLayout()};
    const observer=new ResizeObserver(entries=>{
      const width=entries[0].contentRect.width;
      if(width>0&&small!==(width<505)){small=width<505;selectLayout()}
    });
    small=plot.clientWidth<505;
    observer.observe(plot);
    const release=Equalizer.subscribe((snapshot,expanded)=>{
      const first=!current;current=snapshot;
      if(first||fine!==expanded){fine=expanded;selectLayout()}
      updateInfo();
      for(const btn of buttons){
        const selected=btn.dataset.eq===current.preset;
        btn.classList.toggle('active',selected);
        btn.setAttribute('aria-pressed',String(selected));
      }
      const points=pathFor(current.gains);
      rows.forEach(({dot,input,out},i)=>{
        const n=current.gains[i],y=56-n*4;
        input.value=n;syncRange(input);out.textContent=signed(n);
        dot.style.top=y/1.12+'%';
        dot.setAttribute('aria-valuenow',String(n));dot.setAttribute('aria-valuetext',signed(n)+' dB');
        dot.title=freqs[i]+' Hz · '+signed(n)+' dB';
      });
      custom?.setAttribute('d',points);
      graph.querySelector('.eqShape').setAttribute('d',points);
      graph.querySelector('.eqFill').setAttribute('d',points+'L475 56H25Z');
      onState?.(current);
    });
    return {get sliding(){return sliding},dispose(){
      release();observer.disconnect();
      if(links)plot.before(links);
      for(const n of nodes)n.remove();
    }};
  }
  window.EqualizerView={mount};
})();
