/* A change belongs to a setting and scope, not to an input element. */
((root,factory)=>{
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.EditSession=api.create(root.localStorage);
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const routeKey='ripple-quick-detail';
  const route=value=>value==='full'?'full':'inline';
  function create(storage){
    const listeners=new Set(),undoStack=[];
    let last=null,restoring=false,preferred='inline',journey=null;
    try{preferred=route(storage.getItem(routeKey))}catch{}
    const notify=()=>{for(const fn of listeners)fn()};
    function subscribe(fn){listeners.add(fn);fn();return ()=>listeners.delete(fn)}
    function prefer(value){
      preferred=route(value);
      try{storage.setItem(routeKey,preferred)}catch{}
      notify();
    }
    function push(entry){
      if(undoStack.length>=24)undoStack.shift();
      undoStack.push(entry);
    }
    function finish(){
      if(!last)return;
      if(last.changed)push(last);
      last=null;
      notify();
    }
    // read/write may capture a fixed device or lyric scope, never the mounted input.
    // A drag can produce many previews but commits at most one undo record.
    function apply(key,read,write,value,{final=true,label='',valid,guard=false}={}){
      if(restoring)return write(value);
      if(last&&key!==last.key)finish();
      const before=read();
      if(!last){
        const entry={key,label,before,restore:()=>write(before),valid,changed:false};
        if(guard)entry.valid=()=> (!valid||valid())&&Object.is(entry.after,read());
        last=entry;
      }
      if(!Object.is(before,value))write(value);
      last.after=read();
      last.changed=!Object.is(last.before,last.after);
      if(final)finish();else notify();
    }
    function record(key,label,restore,valid){
      if(restoring)return;
      finish();
      push({key,label,restore,valid});notify();
    }
    function peek(){
      if(last?.changed)return last;
      while(undoStack.length&&undoStack.at(-1).valid&&!undoStack.at(-1).valid())undoStack.pop();
      return undoStack.at(-1);
    }
    function undo(){
      finish();
      if(!peek()||restoring)return false;
      const entry=undoStack.pop();
      restoring=true;
      try{entry.restore()}finally{restoring=false;notify()}
      return true;
    }
    // Values are remembered independently of the chosen layout and dock side.
    // A temporary route selection never changes the persisted preference.
    function handoff(snapshot){finish();journey=snapshot}
    function take(){const previous=journey;journey=null;return previous}
    function clear(){last=null;journey=null;undoStack.length=0;notify()}
    return {prefer,get preferred(){return preferred},subscribe,apply,record,finish,undo,peek,
      get restoring(){return restoring},recheck:notify,handoff,take,get pending(){return !!journey},clear};
  }
  return {create,routeKey};
});
