'use strict';
// 迷你悬浮播放器只获得状态订阅、播放命令、版式尺寸调整和关闭自身。
const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('mini', Object.freeze({
  onState: (callback) => subscribe('miniPlayer:state', callback),
  command: (action, value, selection) => ipcRenderer.send('playback:command',
    value === undefined ? action : action==='seek' ? {action,value,selection} : {action,value}),
  frame(data) {
    if(!data?.restore)return ipcRenderer.send('miniPlayer:frame',data);
    return new Promise(resolve=>{
      ipcRenderer.once('miniPlayer:frame',(_event,layout)=>resolve(layout));
      ipcRenderer.send('miniPlayer:frame',data);
    });
  },
  close: () => ipcRenderer.send('miniPlayer:close'),
}));
