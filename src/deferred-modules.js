(function(root){
  'use strict';
  function createLoader(manifest,loadScript){
    const tasks=new Map(),files=new Map(),loaded=new Set();
    function script(file){
      if(!files.has(file))files.set(file,Promise.resolve().then(()=>loadScript(file)).catch(error=>{files.delete(file);throw error;}));
      return files.get(file);
    }
    function load(name){
      if(!Object.hasOwn(manifest,name))return Promise.reject(Error('Unknown local module'));
      if(!tasks.has(name))tasks.set(name,(async()=>{for(const file of manifest[name])await script(file);loaded.add(name);})().catch(error=>{tasks.delete(name);throw error;}));
      return tasks.get(name);
    }
    return{load,inspect:()=>({loaded:[...loaded],pending:[...tasks.keys()].filter(name=>!loaded.has(name))})};
  }
  if(typeof module==='object'&&module.exports){module.exports={createLoader};return;}
  const loader=createLoader({creative:['creative-core.js','creative-layout.js','creative-studio.js']},file=>new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=file;script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Local module could not load'));};document.head.append(script);
  }));
  let intent=0;
  const facade={
    init(){
      if(document.getElementById('creativeOpen'))return;
      const entry=document.createElement('button');
      entry.id='creativeOpen';entry.type='button';entry.className='creative-sidebar-entry';
      entry.title='氛围工坊';entry.setAttribute('aria-label','打开氛围工坊');
      entry.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m3.5 17 5.5-4 3 2 4-5 5 6"/></svg><span>氛围工坊</span>';
      entry.onclick=()=>void facade.open();
      document.querySelector('.sidebar nav').append(entry);
    },
    async open(){
      const ticket=++intent,entry=document.getElementById('creativeOpen');entry?.setAttribute('aria-busy','true');
      try{await loader.load('creative');if(ticket!==intent)return;root.CreativeStudio.init();await root.CreativeStudio.open();}
      catch{root.toast?.('氛围工坊暂未加载完成，请重试');}
      finally{entry?.removeAttribute('aria-busy');}
    },
    close(){intent++;},keyboard:()=>false,renderPaused:()=>false,sceneRequested:()=>false,
    inspect:()=>({deferred:true,opened:false,desk:false,previewRaf:0,clockTimer:false})
  };
  root.DeferredModules=loader;root.CreativeStudio=facade;
})(typeof window==='object'?window:globalThis);
