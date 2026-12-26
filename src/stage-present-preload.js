'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('stageProjector',{
  subscribe:fn=>{ipcRenderer.on('stage:render',(_event,packet)=>fn(packet));},
  report:metrics=>ipcRenderer.send('stage:health',metrics)
});