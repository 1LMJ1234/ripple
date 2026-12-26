'use strict';
importScripts('ambient-core.js');
self.onmessage=({data})=>{
  const {id,seed}=data;
  try {
    const result=AmbientCore.render(id,seed);
    self.postMessage({id,...result},result.channels.map(c=>c.buffer));
  } catch {
    self.postMessage({id,error:true});
  }
};
