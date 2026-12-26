/* Light follows the sleeve, not the viewport. Run only during contact,
   alongside the existing swipe, cover details and keyboard handlers. */
(()=>{
  'use strict';
  function fitModes(){
    const tabs=document.getElementById('duetModes');
    const start=document.querySelector('#playerView .room-toolbar');
    const end=document.querySelector('#playerView .mode-header .header-actions');
    if(!start||!end||!tabs)return;
    const header=end.closest('.mode-header'),body=document.body;
    function offset(node,property,value) {
      const px=Math.round(value)+'px';
      if(node.style.getPropertyValue(property)!==px)node.style.setProperty(property,px);
    }
    // The room chooser and sound controls both change width by mode. Keep
    // equal space for them on each side so the current mode stays centred.
    const measure=()=>{
      if(document.body.dataset.view!=='player'||!end.offsetWidth)return;
      // Use unshifted positions. Measuring the already docked groups would
      // feed their own alignment into the next calculation and shrink the tabs.
      const left=start.offsetLeft+start.offsetWidth;
      const right=innerWidth-header.offsetLeft-end.offsetLeft;
      // Reserve a 6 px buffer on compact headers. At the minimum native
      // width this still leaves all six 40 px targets beside the scene arrows.
      const available=Math.floor(innerWidth-2*Math.max(left,right)-(innerWidth<900?12:22));
      const count=Math.max(1,tabs.childElementCount);
      const icon=available>=count*78+3*(count-1)+6;
      const slot=Math.floor((available-6-(icon?3:2)*(count-1))/count);
      tabs.toggleAttribute('data-icons',icon);
      tabs.toggleAttribute('data-tight',slot<40);
      if(slot>0&&tabs.style.getPropertyValue('--mode-slot')!==slot+'px')
        tabs.style.setProperty('--mode-slot',slot+'px');
      const edge=(innerWidth-tabs.offsetWidth)/2-(innerWidth<900?7:12);
      const menu=body.dataset.menuDock,tools=body.dataset.statusDock;
      offset(start,'--menu-x',Math.max(0,edge-left)*(menu==='right'?1:menu==='center'?.5:0));
      offset(header,'--tools-x',Math.min(0,right-edge)*(tools==='left'?1:tools==='center'?.5:0));
    };
    new MutationObserver(measure).observe(body,{attributes:true,attributeFilter:['data-menu-dock','data-status-dock']});
    const watch=new ResizeObserver(measure);
    for(const node of [start,end,document.documentElement])watch.observe(node);
    // ResizeObserver runs after layout and before the next paint. A second
    // measurement on each mode mutation forced the same work twice.
    measure();
  }
  function install(){
    fitModes();
    const cover=document.getElementById('coverWrap'),body=document.body;
    if(!cover)return;
    const light=document.createElement('span');
    light.className='sleeve-light';
    light.setAttribute('aria-hidden','true');
    cover.append(light);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let frame=0,x=0,y=0;
    const available=()=>!document.hidden&&body.dataset.playerShell==='standard'&&
      body.dataset.view==='player'&&!body.matches('.comfort-motion,.reduced-motion,.panel-open,[data-motion-style=calm]')&&
      !reduced.matches;
    function off(){
      cancelAnimationFrame(frame);frame=0;
      light.removeAttribute('data-lit');
    }
    function draw(){
      frame=0;
      if(!available())return off();
      const box=cover.getBoundingClientRect();
      if(!box.width||!box.height)return off();
      const value=v=>Math.round(100*Math.min(1,Math.max(0,v)))+'%';
      light.style.setProperty('--touch-u',value((x-box.left)/box.width));
      light.style.setProperty('--touch-v',value((y-box.top)/box.height));
      light.toggleAttribute('data-lit',true);
    }
    cover.addEventListener('pointermove',event=>{
      if(event.buttons||!available())return off();
      x=event.clientX;y=event.clientY;
      if(!frame)frame=requestAnimationFrame(draw);
    },{passive:true});
    for(const event of ['pointerdown','pointerleave','pointercancel','lostpointercapture'])cover.addEventListener(event,off,{passive:true});
    window.addEventListener('blur',off);
    document.addEventListener('visibilitychange',off);
    reduced.addEventListener('change',off);
    new MutationObserver(()=>{if(!available())off()}).observe(body,{attributes:true,attributeFilter:['data-view','data-player-shell','class']});
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
