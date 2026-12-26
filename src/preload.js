const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  const listener = (_event, data) => callback(data);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

let libraryLyricsChanged;
async function lyricMutation(promise, id) {
  const result = await promise;
  if (id !== undefined && result?.ok !== false && !result?.error) {
    // A closing renderer must not turn a committed save into a failed save.
    try { libraryLyricsChanged?.(id); } catch {}
  }
  return result;
}

function lyricRecordId(scope, key) {
  if (scope === 'offline') return /^(?:manual-lyric|local-match):(.+)$/.exec(key)?.[1];
}

function networkOptions(value) {
  return typeof value === 'string' ? { operationId: value }
    : value && typeof value === 'object' ? { operationId: value.operationId, force: Boolean(value.force) } : {};
}

// A general user activation lasts for several seconds. Keep a narrower,
// single-use token in the isolated world only for the two wizard buttons.
let roomPress;
globalThis.addEventListener?.('click', event => {
  roomPress = null;
  if (!event.isTrusted || document.hidden) return;
  const action = event.target?.closest?.('#roomDiscover,#roomAction');
  const dialog = action?.closest('#roomCalibration');
  if (!dialog?.open || !dialog.isConnected || action.disabled || action.classList.contains('rc-stop') ||
      dialog.querySelector('#roomSetup')?.hidden !== false) return;
  if (action.id === 'roomAction' && !dialog.querySelector('#roomConsent')?.checked) return;
  const token = roomPress = {dialog};
  setTimeout(() => {if (roomPress === token) roomPress = null;}, 0);
}, true);

function roomMic(active) {
  const dialog = roomPress?.dialog;
  roomPress = null;
  if (active === true && (!dialog?.open || !dialog.isConnected || document.hidden ||
      !navigator.userActivation?.isActive)) return Promise.resolve(false);
  return ipcRenderer.invoke('room:mic', active === true);
}

contextBridge.exposeInMainWorld('ripple', {
  stageControl: (action,id=null) => ipcRenderer.invoke('stage:control',action,id),
  stageFrame: packet => ipcRenderer.send('stage:frame',packet),
  onStageOutput: callback => subscribe('stage:state',callback),
  launchContext: () => ipcRenderer.invoke('app:launchContext'),
  roomMic,
  appearanceSave: (preference) => ipcRenderer.invoke('appearance:save', preference),
  interfaceRendering: () => ipcRenderer.invoke('interfaceRendering:read'),
  interfaceRenderingSave: (enabled) => ipcRenderer.invoke('interfaceRendering:save', enabled),
  chooseAudio: (options) => ipcRenderer.invoke('dialog:audio', networkOptions(options)),
  chooseFolder: (options) => ipcRenderer.invoke('dialog:folder', networkOptions(options)),
  pathForFile: (file) => webUtils.getPathForFile(file),
  importAudioPaths: (paths, options) => ipcRenderer.invoke('library:importPaths', paths, networkOptions(options)),
  libraryImportCancel: (operationId) => ipcRenderer.invoke('library:importCancel', operationId),
  libraryLyrics: requests => ipcRenderer.invoke('library:lyrics', requests),
  onLibraryLyricsChanged: callback => { libraryLyricsChanged = callback; },
  libraryRead: (source) => ipcRenderer.invoke('library:read', source),
  libraryWrite: (payload) => ipcRenderer.invoke('library:write', payload),
  exportSettings: (payload) => ipcRenderer.invoke('settings:export', payload),
  creativeCapture: () => ipcRenderer.invoke('creative:capture'),
  creativeSave: (payload) => ipcRenderer.invoke('creative:save', payload),
  creativeOpen: () => ipcRenderer.invoke('creative:open'),
  creativeLibrary: (request) => ipcRenderer.invoke('creative:library', request),
  importSettings: () => ipcRenderer.invoke('settings:import'),
  workshopActive: active => ipcRenderer.invoke('workshop:active', active === true),
  windowAction: (action) => ipcRenderer.invoke('window:action', action),
  onWindowFirstShow: (callback) => subscribe('window:firstShow', callback),
  openExternal: (url) => ipcRenderer.invoke('external:open', url),
  netSearch: (query, options) => ipcRenderer.invoke('net:search', query, networkOptions(options)),
  catalogPlayers: (action,id) => ipcRenderer.invoke('catalog:players',action,id),
  catalogStatus: () => ipcRenderer.invoke('catalog:status'),
  catalogConfigure: (input) => ipcRenderer.invoke('catalog:configure', input),
  catalogDisconnect: (platform,id) => ipcRenderer.invoke('catalog:disconnect', platform,id),
  catalogPin: (platform,id) => ipcRenderer.invoke('catalog:pin', platform,id),
  catalogPortal: (name,term) => ipcRenderer.invoke('catalog:portal',name,term),
  catalogOrigin: (platform,id) => ipcRenderer.invoke('catalog:origin',platform,id),
  navidromeStatus: () => ipcRenderer.invoke('navidrome:status'),
  navidromeConnect: (profile) => ipcRenderer.invoke('navidrome:connect', profile),
  navidromeCancel: () => ipcRenderer.invoke('navidrome:cancel'),
  navidromeDisconnect: () => ipcRenderer.invoke('navidrome:disconnect'),
  netStreamAlternates: (track, options) => ipcRenderer.invoke('net:streamAlternates', track, networkOptions(options)),
  netTaskCancel: (operationId) => ipcRenderer.invoke('net:taskCancel', operationId),
  netStream: (payload, operationId) => ipcRenderer.invoke('net:stream', { payload, operationId }),
  netStreamCancel: (operationId, reason) => ipcRenderer.invoke('net:streamCancel', operationId, reason),
  netLyric: (payload, options) => lyricMutation(ipcRenderer.invoke('net:lyric', payload, networkOptions(options)), payload?.platform + ':' + payload?.id),
  netDetail: (payload) => ipcRenderer.invoke('net:detail', payload),
  netCover: (url) => ipcRenderer.invoke('net:cover', url),
  cacheGet: (scope, key) => ipcRenderer.invoke('cache:get', scope, key),
  cacheSet: (scope, key, value) => lyricMutation(ipcRenderer.invoke('cache:set', scope, key, value), lyricRecordId(scope, key)),
  cacheStats: () => ipcRenderer.invoke('cache:stats'),
  cacheClear: (scope) => lyricMutation(ipcRenderer.invoke('cache:clear', scope), null),
  cacheOfflineCover: (url, key) => ipcRenderer.invoke('cache:offlineCover', url, key),
  cacheProtect: (payload) => ipcRenderer.invoke('cache:protect', payload),
  cacheDelete: (scope, key) => lyricMutation(ipcRenderer.invoke('cache:delete', scope, key), lyricRecordId(scope, key)),
  cacheManageStats: () => ipcRenderer.invoke('cache:manageStats'),
  cacheManageClean: (options) => lyricMutation(ipcRenderer.invoke('cache:manageClean', options), null),
  cacheUndo: (token) => lyricMutation(ipcRenderer.invoke('cache:undo', token), null),
  cacheAudioGet: (id) => ipcRenderer.invoke('cache:audioGet', id),
  cacheAudioSave: (payload) => ipcRenderer.invoke('cache:audioSave', payload),
  cacheAudioCancel: (id) => ipcRenderer.invoke('cache:audioCancel', id),
  localAudioRead: (payload) => ipcRenderer.invoke('audio:localRead', payload),
  loudnessGet: (id, fingerprint) => ipcRenderer.invoke('audio:loudnessGet', id, fingerprint),
  loudnessSet: (id, fingerprint, record) => ipcRenderer.invoke('audio:loudnessSet', id, fingerprint, record),
  matchGet: (id) => ipcRenderer.invoke('match:get', id),
  matchCandidates: (payload) => ipcRenderer.invoke('match:candidates', payload),
  matchSelect: (payload) => lyricMutation(ipcRenderer.invoke('match:select', payload), payload?.trackId),
  matchCancel: (id) => ipcRenderer.invoke('match:cancel', id),
  matchReset: (id) => lyricMutation(ipcRenderer.invoke('match:reset', id), id),
  settingsSnapshotRead: () => ipcRenderer.invoke('settings:snapshotRead'),
  settingsSnapshotWrite: (settings) => ipcRenderer.invoke('settings:snapshotWrite', settings),
  runtimeDiagnostics: () => ipcRenderer.invoke('runtime:diagnostics'),
  recommendExternal: (payload) => ipcRenderer.invoke('recommend:external', payload),
  recommendExternalCancel: () => ipcRenderer.invoke('recommend:externalCancel'),
  mediaArtwork: (url) => ipcRenderer.invoke('media:artwork', url),
  openPage: (url) => ipcRenderer.invoke('open:page', url),
  openPlatform: (platform) => ipcRenderer.invoke('platform:open', platform),
  authStart: (platform) => ipcRenderer.invoke('auth:start', platform),
  qqQrStart: () => ipcRenderer.invoke('qq:qrStart'),
  qqQrCheck: () => ipcRenderer.invoke('qq:qrCheck'),
  qqQrCancel: () => ipcRenderer.invoke('qq:qrCancel'),
  authStatus: () => ipcRenderer.invoke('auth:status'),
  authCheck: (platform) => ipcRenderer.invoke('auth:check', platform),
  authRepair: (platform) => ipcRenderer.invoke('auth:repair', platform),
  authClose: (platform) => ipcRenderer.invoke('auth:close', platform),
  authLogout: (platform) => ipcRenderer.invoke('auth:logout', platform),
  onAuthChanged: (callback) => subscribe('auth:changed', callback),
  chooseWallpaper: () => ipcRenderer.invoke('dialog:wallpaper'),
  wallpaperEngineStatus: () => ipcRenderer.invoke('wallpaperEngine:status'),
  chooseWallpaperEngine: () => ipcRenderer.invoke('wallpaperEngine:choose'),
  wallpaperEngineCommand: (action) => ipcRenderer.invoke('wallpaperEngine:command', action),
  wallpaperEngineCurrent: () => ipcRenderer.invoke('wallpaperEngine:current'),
  wallpaperEngineBrowseProject: () => ipcRenderer.invoke('wallpaperEngine:browseProject'),
  wallpaperEngineLibrary: () => ipcRenderer.invoke('wallpaperEngine:library'),
  wallpaperEngineActivate: (projectPath) => ipcRenderer.invoke('wallpaperEngine:activate', projectPath),
  wallpaperEngineInteraction: (enabled) => ipcRenderer.invoke('wallpaperEngine:interaction', enabled),
  onWallpaperEngineInteraction: (callback) => subscribe('wallpaperEngine:interactionState', callback),
  myPlaylists: () => ipcRenderer.invoke('net:myPlaylists'),
  playlistTracks: (payload, options) => ipcRenderer.invoke('net:playlistTracks', payload, networkOptions(options)),
  onStreamProgress: (callback) => subscribe('net:streamProgress', callback),
  desktopLyricsOptions: options=>ipcRenderer.invoke('desktopLyrics:options', options),
  desktopLyricsToggle: (force) => ipcRenderer.invoke('desktopLyrics:toggle', force),
  desktopLyricsUpdate: (payload) => ipcRenderer.invoke('desktopLyrics:update', payload),
  desktopLyricsLock: (force) => ipcRenderer.invoke('desktopLyrics:lock', force),
  desktopLyricsStatus: () => ipcRenderer.invoke('desktopLyrics:status'),
  desktopLyricsControl: (action) => ipcRenderer.invoke('desktopLyrics:control', action),
  onDesktopLyrics: (callback) => subscribe('desktopLyrics:update', callback),
  onDesktopLyricsLock: (callback) => subscribe('desktopLyrics:lockState', callback),
  onDesktopLyricsStatus: (callback) => subscribe('desktopLyrics:status', callback),
  onDesktopLyricsCommand: (callback) => subscribe('desktopLyrics:command', callback),
  notifyPlayState: (playing) => ipcRenderer.send('playback:state', playing === true),
  onPlaybackCommand: (callback) => subscribe('playback:command', callback),
  onRemotePick: callback=>subscribe('remoteControl:pick',callback),
  remoteControlStatus: () => ipcRenderer.invoke('remoteControl:status'),
  remoteControlEnable: () => ipcRenderer.invoke('remoteControl:enable'),
  remoteControlDisable: () => ipcRenderer.invoke('remoteControl:disable'),
  remoteControlPush: (snapshot) => ipcRenderer.send('remoteControl:state', snapshot),
  integrationStatus: () => ipcRenderer.invoke('integration:status'),
  setCloseToTray: (enabled) => ipcRenderer.invoke('integration:setCloseToTray', enabled),
  miniPlayerToggle: () => ipcRenderer.invoke('miniPlayer:toggle'),
  miniPlayerStatus: () => ipcRenderer.invoke('miniPlayer:status'),
  onMiniPlayerStatus:callback=>subscribe('miniPlayer:status',callback),
  exportM3u: (payload) => ipcRenderer.invoke('export:m3u', payload),
  appVersion: () => ipcRenderer.invoke('app:version')
});
