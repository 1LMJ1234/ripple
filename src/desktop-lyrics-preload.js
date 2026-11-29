'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

// The floating lyric window receives only its presentation and input controls.
// Library, account, cache, network and Wallpaper IPC never enter this world.
contextBridge.exposeInMainWorld('ripple', Object.freeze({
  desktopLyricsStatus: () => ipcRenderer.invoke('desktopLyrics:status'),
  desktopLyricsControl: (action) => ipcRenderer.invoke('desktopLyrics:control', action),
  desktopLyricsHotspotBounds: (bounds) => ipcRenderer.send('desktopLyrics:hotspotBounds', bounds),
  onDesktopLyrics: (callback) => subscribe('desktopLyrics:update', callback),
  onDesktopLyricsLock: (callback) => subscribe('desktopLyrics:lockState', callback),
  onDesktopLyricsHotspot: (callback) => subscribe('desktopLyrics:hotspotState', callback)
}));
