'use strict';
// 迷你悬浮播放器只获得四项能力：状态订阅、播放命令、关闭自身。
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
  frame: data=>ipcRenderer.send('miniPlayer:frame',data),
  close: () => ipcRenderer.send('miniPlayer:close'),
}));
