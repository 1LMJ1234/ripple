const { app, BrowserWindow, dialog, ipcMain, shell, protocol, session, screen, globalShortcut, net, nativeImage, nativeTheme, safeStorage, Menu, Tray } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { pathToFileURL, fileURLToPath } = require('url');
const { execFile } = require('node:child_process');
const { createMusicService } = require('./services/music');
const { createSourceHub } = require('./services/music/source-hub');
const SourceCatalog = require('./source-catalog');
const { createNavidromeSource } = require('./services/music/navidrome');
const { createQQNative } = require('./services/qq-native');
let qqNativeInstance;
function qqNative(){return qqNativeInstance||(qqNativeInstance=createQQNative({directory:path.join(app.getPath('userData'),'auth'),safeStorage}));}
const { DiskJsonCache, CoverStore, CacheManifest, atomicWriteFile, protectCacheFiles } = require('./services/music/cache');
const { LibraryStore } = require('./library-store');
const { LibraryImportTasks } = require('./library-import-tasks');
const { MatchStore, CacheManager, VersionedStore, inside, safeId } = require('./advanced-store');
const { createSniffer } = require('./services/music/sniff');
const { redactSecrets } = require('./services/music/http');
const { throwIfAborted, httpError } = require('./services/music/errors');
const { createAuthSessionManager } = require('./services/auth-session');
const { createNetworkTaskManager } = require('./services/network-tasks');
const { requestRecommendations } = require('./external-recommendation');
const { clampOverlayBounds } = require('./desktop-window-state');
const CreativeFiles = require('./creative-files');
const PlaybackCommandCore = require('./playback-command-core');
const { createLibrary: createCreativeLibrary } = require('./creative-library');

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.ogg', '.m4a', '.aac', '.flac', '.opus', '.webm']);
const LIBRARY_IMPORT_LIMIT = 5000;
const SETTINGS_BACKUP_SCHEMA = 'ripple.settings.backup';
const SETTINGS_BACKUP_VERSION = 1;
const SETTINGS_BACKUP_MAX_BYTES = 2 * 1024 * 1024;
const startupStartedAt = Date.now();
let mainWindow;
let roomPermission;
let desktopLyricsWindow;
let metadataModulePromise;
let mainWindowReady = false;
let closingApp = false;
let pendingActivation = false;
let desktopLyricsLocked = true;
let desktopLyricsHotspotTimer = null;
let desktopLyricsHotspotBounds = null;
let desktopLyricsPayload = {};
let desktopLyricsSurface = 'clear',desktopLyricsTools=true;
let wallpaperInteractionEnabled = false;
let libraryStore = null;
let advancedMatchStore = null;
let cacheManager = null;
let settingsSnapshot = null;
let audioCacheIndex = null;
let desktopLyricsGeometryStore = null;
let desktopLyricsGeometryTimer = null;

// ---- Windows 任务栏缩略图控制按钮 ----
const thumbarIcons = {};
function thumbarIcon(name) {
  if (thumbarIcons[name]) return thumbarIcons[name];
  try {
    const image = nativeImage.createFromPath(path.join(__dirname, 'assets', 'thumbar', `${name}.png`));
    thumbarIcons[name] = image.isEmpty() ? undefined : image;
  } catch {}
  return thumbarIcons[name];
}
function sendPlaybackCommand(command) {
  const normalized=PlaybackCommandCore.normalize(command);
  if(!normalized||!mainWindow||mainWindow.isDestroyed())return false;
  if(normalized.action==='seek'&&!PlaybackCommandCore.canSeek(normalized,playbackSnapshot))return false;
  mainWindow.webContents.send('playback:command',normalized);return true;
}
function updateThumbarButtons(playing) {
  if (process.platform !== 'win32' || !mainWindow || mainWindow.isDestroyed()) return;
  const prev = thumbarIcon('prev'), next = thumbarIcon('next');
  const toggle = thumbarIcon(playing ? 'pause' : 'play');
  if (!prev || !next || !toggle) return;
  try {
    mainWindow.setThumbarButtons([
      { tooltip: '上一首', icon: prev, click: () => sendPlaybackCommand('prev') },
      { tooltip: playing ? '暂停' : '播放', icon: toggle, click: () => sendPlaybackCommand('toggle') },
      { tooltip: '下一首', icon: next, click: () => sendPlaybackCommand('next') },
    ]);
  } catch {}
}
ipcMain.on('playback:state', (_event, playing) => {
  if (typeof playing !== 'boolean') return;
  updateThumbarButtons(playing);
  if (playing !== trayPlaying) {
    trayPlaying = playing;
    rebuildTrayMenu();
    if (tray) tray.setToolTip(`Ripple · ${playing ? '正在播放' : '已暂停'}`);
  }
});

// ---- 手机遥控（局域网） ----
const { createRemoteControlServer } = require('./remote-control-server');
let remoteControl = null;
let remotePublisherReady=false;
function clearRemoteState(){
  remotePublisherReady=false;
  remoteControl?.setSnapshot(null);
  playbackSnapshot={playing:false,clockRunning:false,title:'',duration:0,position:0,updatedAt:Date.now()};
  pushMiniSnapshot();
}
function ensureRemoteControl() {
  if (!remoteControl) {
    remoteControl = createRemoteControlServer({
      configPath: path.join(app.getPath('userData'), 'remote-control.json'),
      loopbackOnly:renderCheck,
      pagePath: path.join(__dirname, 'remote-page.html'),
      onCommand: (command) => sendPlaybackCommand(command),
      onPick:key=>{
        const view=mainWindow?.webContents;
        if(!view||view.isDestroyed())return false;
        view.send('remoteControl:pick',key);
        return true;
      },
    });
    if (remoteControl.shouldRestore) void remoteControl.start();
  }
  return remoteControl;
}
ipcMain.handle('remoteControl:status', async () => {const control=ensureRemoteControl();await control.ready();return control.status();});
ipcMain.handle('remoteControl:enable', async () => { await ensureRemoteControl().start(); return remoteControl.status(); });
ipcMain.handle('remoteControl:disable', async () => { await ensureRemoteControl().stop(); return remoteControl.status(); });
ipcMain.on('remoteControl:state', (event, snapshot) => {
  if(!remotePublisherReady||event.sender!==mainWindow?.webContents||event.senderFrame!==event.sender.mainFrame)return;
  if (snapshot && typeof snapshot === 'object') {
    const {share,...local}=snapshot;
    playbackSnapshot = { ...local, updatedAt: Date.now() };
  }
  if (remoteControl?.enabled) remoteControl.setSnapshot(snapshot);
  pushMiniSnapshot();
});

// ---- 系统集成：托盘 / Jump List / 迷你悬浮播放器 / M3U 导出 ----
let integration = { closeToTray: false };
let integrationLoaded = false;
let tray = null;
let trayPlaying = false;
let miniPlayerWindow = null;
let playbackSnapshot = null;
const integrationConfigPath = () => path.join(app.getPath('userData'), 'integration.json');
const miniBoundsPath = () => path.join(app.getPath('userData'), 'mini-player.json');
const miniFrame=require('./mini-player-frame');
let adjustMini;
ipcMain.on('miniPlayer:frame',(event,data)=>{
  if(event.sender===miniPlayerWindow?.webContents&&data)adjustMini?.(data);
});
function readJsonFile(file, fallback) {
  try { return { ...fallback, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { return { ...fallback }; }
}
function writeJsonFile(file, value) { try { fs.writeFileSync(file, JSON.stringify(value)); } catch {} }
function integrationConfig() {
  if (!integrationLoaded) {
    integrationLoaded = true;
    const saved = readJsonFile(integrationConfigPath(), integration);
    if (typeof saved.closeToTray === 'boolean') integration.closeToTray = saved.closeToTray;
  }
  return integration;
}
function trayIcon() {
  try { const image = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png')); return image.isEmpty() ? null : image; } catch { return null; }
}
function showMainWindow() {
  if (closingApp || !mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}
function rebuildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: trayPlaying ? '正在播放' : '已暂停', enabled: false },
    { label: trayPlaying ? '暂停' : '播放', click: () => sendPlaybackCommand('toggle') },
    { label: '下一首', click: () => sendPlaybackCommand('next') },
    { label: '上一首', click: () => sendPlaybackCommand('prev') },
    { type: 'separator' },
    { label: '显示主窗口', click: showMainWindow },
    { label: '退出 Ripple', click: () => app.quit() },
  ]));
}
function syncTray() {
  const want = integrationConfig().closeToTray && !diagnosticRun && !process.env.RIPPLE_CAPTURE_PATH;
  if (want && !tray) {
    const icon = trayIcon();
    if (!icon) return;
    tray = new Tray(icon);
    tray.setToolTip('Ripple');
    tray.on('click', showMainWindow);
    rebuildTrayMenu();
  } else if (!want && tray) {
    tray.destroy();
    tray = null;
  }
}
ipcMain.handle('integration:status', () => ({ closeToTray: integrationConfig().closeToTray, tray: Boolean(tray) }));
ipcMain.handle('app:version', () => app.getVersion());
ipcMain.handle('integration:setCloseToTray', (_event, enabled) => {
  integrationConfig().closeToTray = enabled === true;
  writeJsonFile(integrationConfigPath(), integration);
  syncTray();
  return { closeToTray: integration.closeToTray, tray: Boolean(tray) };
});

function rippleProgramPath() {
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (portableDir) {
    try {
      const exe = fs.readdirSync(portableDir).find((name) => /^Ripple.*\.exe$/i.test(name));
      if (exe) return path.join(portableDir, exe);
    } catch {}
  }
  return process.execPath;
}
function installJumpList() {
  if (process.platform !== 'win32' || diagnosticRun) return;
  const program = rippleProgramPath();
  try {
    app.setJumpList([{
      type: 'custom',
      name: '任务',
      items: [{
        type: 'task',
        title: '继续播放',
        description: '唤醒 Ripple 并继续上次的播放',
        program,
        args: '--ripple-resume',
        iconPath: program,
        iconIndex: 0,
      }],
    }]);
  } catch {}
}

function pushMiniSnapshot() {
  if (playbackSnapshot && miniPlayerWindow && !miniPlayerWindow.isDestroyed()) {
    miniPlayerWindow.webContents.send('miniPlayer:state', playbackSnapshot);
  }
}
function miniStatus(){return{open:Boolean(miniPlayerWindow&&!miniPlayerWindow.isDestroyed())};}
function emitMiniStatus(){mainWindow?.webContents.send('miniPlayer:status',miniStatus());}
ipcMain.handle('miniPlayer:status',()=>miniStatus());
ipcMain.on('playback:command',(event,command)=>{if(event.sender===miniPlayerWindow?.webContents)sendPlaybackCommand(command);});
const companionExits=new WeakMap();
const closingWindows=new WeakSet();
async function animateWindowExit(win,kind='close') {
  if(!win||win.isDestroyed()||!win.isVisible()||win.isMinimized())return;
  if(companionExits.has(win))return companionExits.get(win);
  let deadline;
  const task=Promise.race([win.webContents.executeJavaScript('window.WindowMotion?.exit('+JSON.stringify(kind)+')').catch(()=>{}),new Promise(resolve=>{deadline=setTimeout(resolve,850);})]);
  companionExits.set(win,task);
  try{await task;}finally{clearTimeout(deadline);companionExits.delete(win);}
}
function resetWindowMotion(win){
  if(!win||win.isDestroyed()||companionExits.has(win))return;
  void win.webContents.executeJavaScript('window.WindowMotion?.reset(true)').catch(()=>{});
}
function installAnimatedClose(win){let allowed=false;win.on('close',event=>{if(closingApp||allowed||!win.isVisible())return;event.preventDefault();if(companionExits.has(win))return;void animateWindowExit(win).then(()=>{if(!win.isDestroyed()){allowed=true;win.close();}});});}
async function closeMiniPlayer() {
  const closing=miniPlayerWindow;await animateWindowExit(closing);
  if(closing&&!closing.isDestroyed())closing.destroy();
  if(miniPlayerWindow===closing)miniPlayerWindow=null;
  emitMiniStatus();
}
function openMiniPlayer() {
  if (miniPlayerWindow) return;
  const saved = readJsonFile(miniBoundsPath(), {});
  const {x,y,width,height}=miniFrame.place(miniFrame.initialForm(saved),saved,screen);
  miniPlayerWindow = new BrowserWindow({
    x, y, width, height, frame: false, transparent: true, backgroundColor: '#00000000',
    resizable: false, movable: true, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, show: false,
    title: 'Ripple 迷你播放器',
    webPreferences: { preload: path.join(__dirname, 'mini-player-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  installAnimatedClose(miniPlayerWindow);
  if(renderCheck){miniPlayerWindow.setOpacity(0);miniPlayerWindow.setIgnoreMouseEvents(true);}
  else miniPlayerWindow.setAlwaysOnTop(true, 'screen-saver');
  adjustMini=miniFrame.attach(miniPlayerWindow,screen,saved,data=>writeJsonFile(miniBoundsPath(),data));
  miniPlayerWindow.on('closed', () => { miniPlayerWindow = null;adjustMini=null;emitMiniStatus(); });
  miniPlayerWindow.webContents.once('did-finish-load',pushMiniSnapshot);
  miniPlayerWindow.loadFile(path.join(__dirname, 'mini-player.html'));
  miniPlayerWindow.once('ready-to-show', () => miniPlayerWindow?.showInactive());
}
ipcMain.handle('miniPlayer:toggle', async () => {
  if (miniPlayerWindow) await closeMiniPlayer();
  else openMiniPlayer();
  emitMiniStatus();
  return miniStatus();
});
ipcMain.on('miniPlayer:close',event=>{if(event.sender===miniPlayerWindow?.webContents)closeMiniPlayer();});

ipcMain.handle('export:m3u', async (_event, payload) => {
  const items = Array.isArray(payload?.items) ? payload.items.filter((it) => it && typeof it === 'object').slice(0, 500) : [];
  if (!items.length) return { saved: false, reason: 'empty' };
  const name = String(payload?.name || 'Ripple 播放列表').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || 'Ripple 播放列表';
  const result = await dialog.showSaveDialog(mainWindow, { defaultPath: `${name}.m3u8`, filters: [{ name: '播放列表', extensions: ['m3u8'] }] });
  if (result.canceled || !result.filePath) return { saved: false, reason: 'canceled' };
  const lines = ['#EXTM3U'];
  for (const item of items) {
    const uri = typeof item.path === 'string' && item.path ? pathToFileURL(item.path).href
      : (typeof item.pageUrl === 'string' && item.pageUrl ? item.pageUrl : '');
    if (!uri) continue;
    const duration = Number.isFinite(Number(item.duration)) ? Math.round(Number(item.duration)) : -1;
    const clean = (value) => String(value ?? '').replace(/[\n\r]/g, ' ').slice(0, 160);
    lines.push(`#EXTINF:${duration},${clean(item.artist)} - ${clean(item.title || '未知曲目')}`);
    lines.push(uri);
  }
  const body = `${lines.join('\n')}\n`;
  if (Buffer.byteLength(body, 'utf8') > 512 * 1024) return { saved: false, reason: 'too large' };
  try {
    fs.writeFileSync(result.filePath, body, 'utf8');
    return { saved: true, path: result.filePath, count: (lines.length - 1) / 2 };
  } catch { return { saved: false, reason: 'write failed' }; }
});
let desktopLyricsUnlockShortcut = false;
const localAudioPaths = new Map();
const libraryImports = new LibraryImportTasks();
const audioDownloadJobs = new Map();
const matchGenerations = new Map();
const matchCandidateSets = new Map();
const matchTasks = createNetworkTaskManager({ maxTasks: 24 });
let externalRecommendationJob = null;
let externalRecommendationGeneration = 0;
const networkTasks = createNetworkTaskManager();

// Rasterization has to be chosen before Chromium starts. Keep the single
// opt-in local to this machine and profile, independent of listening presets.
const interfaceRenderingPath = path.join(app.getPath('userData'), 'interface-rendering.json');
let savedCpuPainting = false, graphicsInfoReady = false;
try {
  savedCpuPainting = JSON.parse(fs.readFileSync(interfaceRenderingPath, 'utf8')).cpuPainting === true;
} catch { /* missing or unreadable preference uses Chromium defaults */ }
const startupCpuPainting = savedCpuPainting;
const externalPainting = ['disable-gpu-rasterization','enable-gpu-rasterization','disable-gpu']
  .some(name => app.commandLine.hasSwitch(name));
if (startupCpuPainting && !externalPainting) app.commandLine.appendSwitch('disable-gpu-rasterization');
app.on('gpu-info-update', () => { graphicsInfoReady = true; });
function interfaceRendering() {
  const features = graphicsInfoReady ? app.getGPUFeatureStatus() : {};
  return { cpuPainting:savedCpuPainting, startup:startupCpuPainting, external:externalPainting,
    rasterization:features.rasterization || '', compositing:features.gpu_compositing || '',
    webgl:features.webgl || '', webgl2:features.webgl2 || '' };
}

// Network smoke tests do not create a renderer. Disabling GPU only for this
// mode avoids Windows/ANGLE startup failures on machines missing a GPU runtime.
if (process.argv.includes('--smoke')
  || process.argv.includes('--wallpaper-test')
  || (process.env.RIPPLE_CAPTURE_PATH && process.env.RIPPLE_CAPTURE_GPU !== '1')) {
  app.disableHardwareAcceleration();
}
// Isolated local render checks should neither raise a window over the user's
// work nor register a temporary copy with the Windows taskbar.
const renderCheck = process.env.RIPPLE_NATIVE_QA === 'background'
  && Boolean(app.commandLine.getSwitchValue('user-data-dir'))
  && Boolean(app.commandLine.getSwitchValue('remote-debugging-port'))
  && app.commandLine.hasSwitch('mute-audio');
const stageOutput = require('./stage-output-main')(()=>mainWindow,renderCheck);
const diagnosticRun = renderCheck || process.argv.includes('--smoke')
  || process.argv.includes('--wallpaper-test')
  || Boolean(process.env.RIPPLE_CAPTURE_PATH)
  || Boolean(process.env.RIPPLE_TUNE_CHECK);
const ownsSingleInstance = diagnosticRun || app.requestSingleInstanceLock({ startedAt: Date.now() });
if (!ownsSingleInstance) app.quit();
if (!diagnosticRun) {
  app.on('second-instance', (_event, argv = []) => {
    // A duplicate launch is a one-shot activation request. Keep at most one
    // while the first window is loading and drop it as soon as it is consumed.
    if (closingApp) return;
    if (argv.some((arg) => String(arg).includes('--ripple-resume'))) {
      showMainWindow();
      mainWindow?.webContents.send('playback:command', 'resume');
      return;
    }
    if (!mainWindowReady || !mainWindow || mainWindow.isDestroyed()) {
      pendingActivation = true;
      return;
    }
    focusMainWindow();
    pendingActivation = false;
  });
}

// Keep text and timestamps inside the renderer. A real exit, including a
// tray quit, waits for the same decision as a song change before teardown.
let workshopActive = false, workshopExit = null;
function guardWorkshopExit(event, quit) {
  const win = mainWindow;
  if (closingApp || !workshopActive || !win || win.isDestroyed() || win.webContents.isCrashed()) return false;
  event.preventDefault();
  if (!renderCheck) focusMainWindow();
  if (workshopExit) return true;
  const request = win.webContents.executeJavaScript('window.LyricWorkshop.approveQuit()');
  workshopExit = request;
  void request.then(approved => {
    if (workshopExit !== request || win !== mainWindow || win.isDestroyed()) return;
    workshopExit = null;
    if (approved !== true) return;
    workshopActive = false;
    if (quit) app.quit();
    else win.close();
  }, () => { if (workshopExit === request) workshopExit = null; });
  return true;
}

let shutdownMotionPending=false,shutdownMotionDone=false;
app.on('before-quit', (event) => {
  if (guardWorkshopExit(event, true)) return;
  // Explicit quit (including the tray command) owns one bounded exit phase.
  if(!shutdownMotionDone){
    const visible=BrowserWindow.getAllWindows().filter(win=>!win.isDestroyed()&&win.isVisible());
    if(visible.length){
      event.preventDefault();
      if(!shutdownMotionPending){shutdownMotionPending=true;void Promise.allSettled(visible.map(win=>animateWindowExit(win))).finally(()=>{shutdownMotionDone=true;app.quit();});}
      return;
    }
  }
  closingApp = true;
  pendingActivation = false;
  if (tray) { tray.destroy(); tray = null; }
  cancelAllStreamOperations('shutdown');
  sourceHub?.dispose();
  networkTasks.cancelAll('shutdown');
  cancelAllMatchTasks('shutdown');
  libraryImports.cancelAll();
  globalShortcut.unregister('CommandOrControl+Shift+W');
  globalShortcut.unregister('CommandOrControl+Shift+L');
  for (const job of audioDownloadJobs.values()) job.controller.abort();
  externalRecommendationJob?.abort();
});

const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36';
const internalCredentialWrites = new Map();
const PLATFORM_CONFIGS = {
  netease: {
    name: '网易云音乐',
    url: 'https://music.163.com/',
    loginUrl: 'https://music.163.com/#/login',
    partition: 'persist:netease',
    hosts: ['music.163.com', '163.com', '126.net'],
    loginHosts: ['music.163.com', '163.com', '126.net'],
    authCookies: ['MUSIC_U', 'MUSIC_A', '__csrf', 'NMTID']
  },
  qq: {
    name: 'QQ 音乐',
    url: 'https://y.qq.com/',
    loginUrl: 'https://y.qq.com/n/ryqq/profile',
    partition: 'persist:qq',
    hosts: ['y.qq.com', 'qq.com', 'qqmusic.qq.com', 'tc.qq.com'],
    loginHosts: ['y.qq.com', 'qq.com', 'qqmusic.qq.com', 'gtimg.cn'],
    authCookies: ['uin', 'euin', 'p_uin', 'qqmusic_uin', 'wxuin', 'qm_keyst', 'qqmusic_key', 'p_skey', 'skey', 'p_lskey']
  },
  kugou: {
    name: '酷狗音乐',
    url: 'https://www.kugou.com/',
    loginUrl: 'https://www.kugou.com/',
    partition: 'persist:kugou',
    hosts: ['kugou.com', 'www.kugou.com', 'login-user.kugou.com'],
    loginHosts: ['kugou.com', 'qq.com', 'weixin.qq.com'],
    authCookies: ['KuGoo', 'KugooID', 'KugooPwd', 'KUGOU_API_VIP_KEY', 'token', 'userid']
  }
};
const PLATFORM_PARTITIONS = Object.fromEntries(
  Object.entries(PLATFORM_CONFIGS).map(([key, config]) => [key, config.partition])
);
const WALLPAPER_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp']);
const WALLPAPER_VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.m4v', '.mov']);
const allowedWallpaperRoots = new Set();
const wallpaperRuntimeProperties = new Map();

// Media elements need a CORS-clean, stream-capable scheme so the Web Audio
// analyser can read remote audio. All remote traffic is proxied by the main
// process and stamped with Access-Control-Allow-Origin.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'stream',
    privileges: { standard: false, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  },
  {
    scheme: 'ripple-wallpaper',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
]);

function logSafe(message) {
  console.log(redactSecrets(message));
}

/* ---------- 在线音乐服务（统一 Provider 架构，见 src/services/music/） ---------- */

let musicServiceInstance = null;
let navidromeSource, sourceHub;
function getSourceHub(){
  return sourceHub ||= createSourceHub({
    file: path.join(app.getPath('userData'), 'auth', 'sources-v1.bin'), safeStorage
  });
}
let snifferInstance = null;
let authSessionManager = null;
const STREAM_OPERATION_TIMEOUT_MS = 25000;
const activeStreamOperations = new Map();

function normalizeStreamOperationId(value) {
  const id = String(value || '').trim();
  return /^[a-zA-Z0-9:_-]{1,96}$/.test(id) ? id : '';
}

function streamAbortError(reason) {
  const message = reason === 'timeout' ? '获取音源超时' : '获取音源已取消';
  const error = new Error(message);
  error.name = 'AbortError';
  error.streamAbortReason = reason;
  return error;
}

function abortStreamOperation(operationId, reason = 'canceled', sender = null) {
  const record = activeStreamOperations.get(operationId);
  if (!record || (sender && record.sender !== sender)) return false;
  if (!record.controller.signal.aborted) {
    record.reason = reason;
    record.controller.abort(streamAbortError(reason));
  }
  return true;
}

function cancelAllStreamOperations(reason = 'canceled') {
  for (const operationId of activeStreamOperations.keys()) abortStreamOperation(operationId, reason);
}

function advanceMatchTask(id, sender, { clearCandidates = true, reason = 'superseded' } = {}) {
  const operationId = `match:${safeId(id)}`;
  matchTasks.cancel(operationId, sender, reason);
  const generation = (matchGenerations.get(id) || 0) + 1;
  matchGenerations.set(id, generation);
  if (clearCandidates) matchCandidateSets.delete(id);
  return { operationId, generation };
}

function cancelAllMatchTasks(reason = 'shutdown') {
  matchTasks.cancelAll(reason);
  for (const [id, generation] of matchGenerations) matchGenerations.set(id, generation + 1);
  matchCandidateSets.clear();
}

function matchTaskIsCurrent(id, generation, sender, signal) {
  return !signal?.aborted && !sender.isDestroyed?.() && generation === matchGenerations.get(id);
}

function getNavidromeSource() {
  navidromeSource ||= createNavidromeSource({
    file: path.join(app.getPath('userData'), 'auth', 'navidrome.bin'),
    safeStorage
  });
  return navidromeSource;
}

function buildMusicService() {
  if (musicServiceInstance) return musicServiceInstance;
  snifferInstance = createSniffer({
    session,
    BrowserWindow,
    partitions: PLATFORM_PARTITIONS,
    getUserAgent: currentDesktopUserAgent,
    log: logSafe
  });
  musicServiceInstance = createMusicService({
    qqNative: qqNative(),
    navidrome: getNavidromeSource(),
    catalog: getSourceHub(),
    // 各平台独立 persistent partition 的登录 Cookie（用户本人官方页面登录态）
    getCookies: (platform) => {
      const partition = PLATFORM_PARTITIONS[platform];
      return partition ? session.fromPartition(partition).cookies.get({}) : [];
    },
    cookieHeaderFor,
    setCookies: async (platform, pairs) => {
      const config = PLATFORM_CONFIGS[platform];
      if (!config) return;
      const ses = session.fromPartition(config.partition);
      const topDomain = platform === 'qq' ? '.qq.com' : new URL(config.url).hostname;
      await Promise.all(pairs.map(async ([name, value]) => {
        const existing = await ses.cookies.get({ url:config.url, name });
        if (existing.some(c=>c.domain===topDomain&&c.path==='/'&&c.value===value)) return;
        const key=platform+':'+name, record={values:new Set([...existing.map(c=>c.value),value])};
        internalCredentialWrites.set(key,record);
        const cleanup=setTimeout(()=>{if(internalCredentialWrites.get(key)===record)internalCredentialWrites.delete(key);},2000);
        cleanup.unref?.();
        return ses.cookies.set({
        url: config.url,
        domain: topDomain,
        path: '/',
        secure: true,
        sameSite: 'no_restriction',
        name,
        value
        }).catch(() => {});
      }));
    },
    getSessionFetch: (platform) => {
      const partition = PLATFORM_PARTITIONS[platform];
      if (!partition) return null;
      const ses = session.fromPartition(partition);
      return ses.fetch.bind(ses);
    },
    sniff: (platform, id, pageUrl, options) => snifferInstance.sniff(platform, id, pageUrl, options),
    scrapeQQPlaylists,
    scrapeQQPlaylistTracks,
    // Online lyrics/covers are isolated from embedded local artwork so users
    // can clear network data without damaging the offline library.
    cacheDir: path.join(app.getPath('userData'), 'online-media-cache'),
    fileUrlFor: (file) => pathToFileURL(file).href,
    log: logSafe
  });
  const fixtureBase = diagnosticFixtureBase();
  if (fixtureBase) {
    // Acceptance-only local provider fixture. It is enabled exclusively by a
    // main-process environment variable in an isolated diagnostic launch;
    // renderer IPC cannot enable it or alter the destination.
    for (const [platform, provider] of Object.entries(musicServiceInstance.providers)) {
      provider.search = async (query, { signal } = {}) => platform === 'netease'
        ? (await (await global.fetch(`${fixtureBase}candidates?q=${encodeURIComponent(query)}`, { signal })).json()).candidates : [];
      if (platform === 'netease') provider.lyric = async (payload, { signal } = {}) => {
        const response = await global.fetch(`${fixtureBase}lyric?id=${encodeURIComponent(payload.id)}`, { signal });
        if (!response.ok) throw httpError(response.status, `${fixtureBase}lyric`);
        return response.json();
      };
    }
    const originalCover = musicServiceInstance.cover;
    const fixtureCovers = new CoverStore(path.join(app.getPath('userData'), 'online-media-cache', 'cover-cache'));
    musicServiceInstance.cover = async (url, options = {}) => {
      if (!String(url).startsWith(fixtureBase)) return originalCover(url, options);
      throwIfAborted(options.signal, '封面获取已取消');
      const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000);
      const response = await global.fetch(url, { signal });
      if (!response.ok) return { error: 'Fixture cover unavailable' };
      const data = Buffer.from(await response.arrayBuffer());
      throwIfAborted(options.signal, '封面获取已取消');
      if (data.length > 5 * 1024 * 1024) return { error: 'Fixture cover too large' };
      const file = await fixtureCovers.save(fixtureCovers.keyFor(url), data, response.headers.get('content-type'));
      throwIfAborted(options.signal, '封面获取已取消');
      return { url: pathToFileURL(file).href };
    };
    const originalDispose = musicServiceInstance.disposeCaches;
    musicServiceInstance.disposeCaches = () => { fixtureCovers.dispose(); originalDispose(); };
  }
  return musicServiceInstance;
}

function diagnosticFixtureBase() {
  if (!diagnosticRun || !process.env.RIPPLE_CAPTURE_PATH) return '';
  try {
    const url = new URL(process.env.RIPPLE_QA_FIXTURE_SERVER || '');
    return url.protocol === 'http:' && url.hostname === '127.0.0.1' && url.port && !url.username && !url.password
      ? `${url.origin}/` : '';
  } catch { return ''; }
}

function buildAuthSessionManager() {
  if (authSessionManager) return authSessionManager;
  const generations = new Map();
  authSessionManager = createAuthSessionManager({
    session,
    BrowserWindow,
    configs: PLATFORM_CONFIGS,
    getUserAgent: currentDesktopUserAgent,
    getAuthStatus: (platform) => buildMusicService().authStatus(platform),
    isInternalCookieChange: (platform,cookie,removed) => {
      const key=platform+':'+cookie.name, write=internalCredentialWrites.get(key);
      if (!write?.values.has(cookie.value)) return false;
      if (!removed) internalCredentialWrites.delete(key);
      return true;
    },
    emit: (payload) => {
      // Invalidate only this platform on a session change, not every successful
      // poll and not the other platforms' in-flight requests.
      if (generations.get(payload.platform) !== payload.generation) {
        generations.set(payload.platform, payload.generation);
        musicServiceInstance?.invalidatePlatform?.(payload.platform);
      }
      mainWindow?.webContents.send('auth:changed', payload);
    },
    log: logSafe
  });
  return authSessionManager;
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed() || closingApp) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
}

const APP_CACHE_SCOPES = {
  online: 'online-cache',
  offline: 'offline-library-cache'
};
const appRecordCaches = new Map();
let offlineCoverCache = null;
const offlineCoverWrites = new Map();
const cacheMutationJobs = {
  online: new Set(),
  offline: new Set()
};
const cacheClearingScopes = new Set();

async function runCacheMutation(scope, producer) {
  const jobs = cacheMutationJobs[scope];
  if (!jobs) throw new Error('Unsupported cache scope');
  if (cacheClearingScopes.has(scope)) return null;
  const job = Promise.resolve().then(producer);
  jobs.add(job);
  try {
    return await job;
  } finally {
    jobs.delete(job);
  }
}

function cacheScopeDirectory(scope) {
  const folder = APP_CACHE_SCOPES[scope];
  if (!folder) throw new Error('Unsupported cache scope');
  return path.join(app.getPath('userData'), folder);
}

function appLibraryStore() {
  if (!libraryStore) {
    libraryStore = new LibraryStore(path.join(app.getPath('userData'), 'library-store'), {
      maxTracks: LIBRARY_IMPORT_LIMIT
    });
  }
  return libraryStore;
}

function appMatchStore() {
  advancedMatchStore ||= new MatchStore(path.join(app.getPath('userData'), 'confirmed-local-matches'));
  return advancedMatchStore;
}

function appCacheManager() {
  cacheManager ||= new CacheManager(app.getPath('userData'));
  return cacheManager;
}

function appSettingsSnapshot() {
  settingsSnapshot ||= new VersionedStore(path.join(app.getPath('userData'), 'settings-store'), 'settings-v2', { version: 2 });
  return settingsSnapshot;
}

function registerMainCapability(channel, callback) {
  ipcMain.handle(channel, (event, ...args) => {
    const expected = pathToFileURL(path.join(__dirname, 'index.html')).href;
    const url = String(event.senderFrame?.url || '').split(/[?#]/)[0];
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents
      || event.senderFrame !== mainWindow.webContents.mainFrame || url !== expected) {
      throw new Error('此操作只允许播放器主页面使用');
    }
    return callback(event, ...args);
  });
}

function rememberLocalTracks(tracks) {
  for (const track of tracks.slice(0, LIBRARY_IMPORT_LIMIT)) {
    if (typeof track.id === 'string' && typeof track.path === 'string' && path.isAbsolute(track.path)
      && AUDIO_EXTENSIONS.has(path.extname(track.path).toLowerCase())) localAudioPaths.set(track.id, path.resolve(track.path));
  }
}

function appAudioCacheIndex() {
  audioCacheIndex ||= new CacheManifest(path.join(app.getPath('userData'), 'online-audio-cache'), {
    maxBytes: 1024 * 1024 * 1024, maxEntries: 500,
    isManagedFile: (name) => /^[a-f0-9]{64}\.audio$/.test(name)
  });
  return audioCacheIndex;
}

async function cacheOnlineAudio(request) {
  const id = String(request?.id || '');
  const key = safeId(id);
  const url = String(request?.url || '');
  const privateMedia = id.startsWith('navidrome:') && url === `stream://navidrome/audio/${id.slice('navidrome:'.length)}`;
  if ((!privateMedia && !url.startsWith('stream://audio/')) || url.length > 32768) return { ok: false, error: '只有已验证的平台音源可以保存为离线缓存' };
  if (audioDownloadJobs.has(id)) return { ok: false, error: '该歌曲正在保存' };
  const directory = path.join(app.getPath('userData'), 'online-audio-cache');
  const target = path.join(directory, `${key}.audio`);
  const partial = `${target}.partial`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  audioDownloadJobs.set(id, { controller });
  let handle;
  try {
    const response = await net.fetch(url, { signal: controller.signal });
    if (!response.ok || !response.body) throw new Error(`音源暂时不能缓存（HTTP ${response.status}）`);
    const declared = Number(response.headers.get('content-length'));
    if (declared > 256 * 1024 * 1024) throw new Error('单曲超过 256 MiB 缓存限制');
    await fs.promises.mkdir(directory, { recursive: true });
    handle = await fs.promises.open(partial, 'w');
    const reader = response.body.getReader();
    let bytes = 0;
    try {
      for (;;) {
        if (controller.signal.aborted) throw new Error('保存已取消或超时');
        const chunk = await reader.read(); if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 256 * 1024 * 1024) { controller.abort(); throw new Error('单曲超过 256 MiB 缓存限制'); }
        await handle.write(chunk.value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    if (!bytes) throw new Error('音源返回空文件');
    if (controller.signal.aborted) throw new Error('保存已取消或超时');
    await handle.sync(); await handle.close(); handle = null;
    await fs.promises.rename(partial, target);
    await appAudioCacheIndex().record(target, bytes);
    const record = { url: pathToFileURL(target).href, bytes, cachedAt: Date.now(), offline: true };
    await writeAppCache('online', `audio:${id}`, record);
    return { ok: true, ...record };
  } catch (error) { return { ok: false, error: controller.signal.aborted ? '保存已取消或超时' : error.message }; }
  finally { clearTimeout(timeout); audioDownloadJobs.delete(id); await handle?.close().catch(() => {}); await fs.promises.unlink(partial).catch(() => {}); }
}

async function cacheAudioGet(id) {
  const key = safeId(id);
  const record = await readAppCache('online', `audio:${id}`);
  try {
    const target = record?.url?.startsWith('file:') ? fileURLToPath(record.url) : path.join(app.getPath('userData'), 'online-audio-cache', `${key}.audio`);
    if (!inside(path.join(app.getPath('userData'), 'online-audio-cache'), target)) return null;
    const stat = await fs.promises.stat(target);
    if (!stat.isFile() || stat.size <= 0) return null;
    void appAudioCacheIndex().touch(target).catch(() => {});
    return { ...record, url: pathToFileURL(target).href, offline: true, bytes: stat.size, cachedAt: record?.cachedAt || stat.mtimeMs };
  } catch { return null; }
}

async function protectPlayingCache(payload = {}) {
  const files = [];
  const userDirectory = app.getPath('userData');
  for (const url of [payload.url, payload.coverUrl]) {
    if (typeof url !== 'string' || !url.startsWith('file:')) continue;
    try { const target = fileURLToPath(url); if (inside(userDirectory, target)) files.push(target); } catch {}
  }
  if (typeof payload.trackId === 'string' && payload.trackId && payload.trackId.length <= 512) {
    files.push(appRecordCache('offline').fileFor(cacheRecordDigest(`local-match:${payload.trackId}`)));
    files.push(appRecordCache('online').fileFor(cacheRecordDigest(`audio:${payload.trackId}`)));
    files.push(path.join(userDirectory, 'online-audio-cache', `${safeId(payload.trackId)}.audio`));
  }
  if (['netease', 'qq', 'kugou'].includes(payload.platform) && /^[a-zA-Z0-9_-]{1,192}$/.test(String(payload.songId || ''))) {
    files.push(path.join(userDirectory, 'online-media-cache', 'lyric-cache', `${payload.platform}-${payload.songId}.json`));
  }
  protectCacheFiles(files);
  return { ok: true, files: files.length };
}

async function cleanManagedCache(options) {
  const scopes = options.scope === 'online' || options.scope === 'offline' ? [options.scope] : ['online', 'offline'];
  for (const scope of scopes) cacheClearingScopes.add(scope);
  try {
    if (scopes.includes('online')) for (const job of audioDownloadJobs.values()) job.controller.abort();
    await Promise.allSettled(scopes.flatMap((scope) => [...cacheMutationJobs[scope]]));
    const result = await appCacheManager().clean(options);
    for (const scope of scopes) disposeAppCacheIndexes(scope);
    if (scopes.includes('online')) { musicServiceInstance?.disposeCaches?.(); musicServiceInstance = null; audioCacheIndex?.dispose(); audioCacheIndex = null; }
    return { ...result, stats: await appCacheManager().stats() };
  } finally { for (const scope of scopes) cacheClearingScopes.delete(scope); }
}

function cacheRecordDigest(key) {
  return crypto.createHash('sha256').update(String(key || '')).digest('hex');
}

function appRecordCache(scope) {
  if (!APP_CACHE_SCOPES[scope]) throw new Error('Unsupported cache scope');
  if (!appRecordCaches.has(scope)) {
    appRecordCaches.set(scope, new DiskJsonCache(path.join(cacheScopeDirectory(scope), 'records'), {
      maxBytes: scope === 'online' ? 192 * 1024 * 1024 : 256 * 1024 * 1024,
      maxEntries: scope === 'online' ? 2500 : 5000
    }));
  }
  return appRecordCaches.get(scope);
}

function appOfflineCoverCache() {
  if (!offlineCoverCache) {
    offlineCoverCache = new CoverStore(path.join(cacheScopeDirectory('offline'), 'covers'), {
      filePrefix: '',
      extensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'],
      keyPattern: /^[a-f0-9]{64}$/,
      maxBytes: 768 * 1024 * 1024,
      maxEntries: 5000
    });
  }
  return offlineCoverCache;
}

async function readAppCache(scope, key) {
  try {
    const value = await appRecordCache(scope).get(cacheRecordDigest(key));
    return value === undefined ? null : value;
  } catch {
    return null;
  }
}

async function writeAppCache(scope, key, value) {
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized) > 1024 * 1024) throw new Error('Cache record is too large');
  return runCacheMutation(scope, async () => {
    await appRecordCache(scope).set(cacheRecordDigest(key), value);
    return true;
  });
}

async function appCacheStats() {
  const [onlineRecords, onlineMedia, offlineRecords, offlineCovers, onlineAudio] = await Promise.all([
    appRecordCache('online').stats(),
    buildMusicService().cacheStats(),
    appRecordCache('offline').stats(),
    appOfflineCoverCache().stats(),
    appAudioCacheIndex().stats()
  ]);
  return {
    online: {
      bytes: onlineRecords.bytes + onlineMedia.bytes + onlineAudio.bytes,
      files: onlineRecords.files + onlineMedia.files + onlineAudio.files,
      audio: onlineAudio,
      lyrics: { bytes: onlineRecords.bytes + onlineMedia.lyrics.bytes, files: onlineRecords.files + onlineMedia.lyrics.files },
      covers: onlineMedia.covers
    },
    offline: {
      bytes: offlineRecords.bytes + offlineCovers.bytes,
      files: offlineRecords.files + offlineCovers.files,
      lyrics: offlineRecords,
      covers: offlineCovers
    }
  };
}

function disposeAppCacheIndexes(scope) {
  appRecordCaches.get(scope)?.dispose?.();
  appRecordCaches.delete(scope);
  if (scope === 'offline') {
    offlineCoverCache?.dispose?.();
    offlineCoverCache = null;
  }
}

async function clearAppCache(scope) {
  const targets = scope === 'online'
    ? [cacheScopeDirectory('online'), path.join(app.getPath('userData'), 'online-media-cache')]
    : scope === 'offline'
      ? [cacheScopeDirectory('offline')]
      : [];
  if (!targets.length) throw new Error('Unsupported cache scope');
  cacheClearingScopes.add(scope);
  try {
    if (scope === 'online') for (const job of audioDownloadJobs.values()) job.controller.abort();
    await Promise.allSettled([...cacheMutationJobs[scope]]);
    if (scope === 'offline' && offlineCoverWrites.size) {
      await Promise.allSettled([...offlineCoverWrites.values()]);
    }
    disposeAppCacheIndexes(scope);
    if (scope === 'online') {
      musicServiceInstance?.disposeCaches?.();
      musicServiceInstance = null;
    }
    const cleared = await appCacheManager().clean({ scope });
    if (scope === 'online') { audioCacheIndex?.dispose(); audioCacheIndex = null; }
    return { ...await appCacheStats(), undo: cleared };
  } finally {
    cacheClearingScopes.delete(scope);
  }
}

async function cacheOfflineCover(rawUrl, key, options = {}) {
  const signal = options.signal;
  throwIfAborted(signal, '封面获取已取消');
  return runCacheMutation('offline', () => runCacheMutation('online', async () => {
    throwIfAborted(signal, '封面获取已取消');
    const digest = crypto.createHash('sha256').update(String(key || rawUrl)).digest('hex');
    const offlineStore = appOfflineCoverCache();
    const cachedFile = offlineStore.findExisting(digest);
    if (cachedFile) return { url: pathToFileURL(cachedFile).href, offline: true };
    const result = await buildMusicService().cover(rawUrl, { signal });
    throwIfAborted(signal, '封面获取已取消');
    if (!result?.url?.startsWith('file:')) return result;
    try {
      const source = fileURLToPath(result.url);
      const extension = path.extname(source).toLowerCase();
      const safeExtension = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'].includes(extension) ? extension : '.jpg';
      const directory = path.join(cacheScopeDirectory('offline'), 'covers');
      const destination = path.join(directory, `${digest}${safeExtension}`);
      await fs.promises.mkdir(directory, { recursive: true });
      throwIfAborted(signal, '封面获取已取消');
      // Finish the cache-file copy and manifest write as one storage phase.
      if (!fs.existsSync(destination)) {
        const bytes = await fs.promises.readFile(source);
        throwIfAborted(signal, '封面获取已取消');
        await atomicWriteFile(destination, bytes);
      }
      const stat = await fs.promises.stat(destination);
      await offlineStore.index.record(destination, stat.size);
      throwIfAborted(signal, '封面获取已取消');
      return { ...result, url: pathToFileURL(destination).href, offline: true };
    } catch (error) {
      if (signal?.aborted) throw error;
      return result;
    }
  }));
}

async function mediaArtworkDataUrl(rawUrl) {
  const value = String(rawUrl || '');
  if (!value.startsWith('file:')) return '';
  try {
    const target = path.resolve(fileURLToPath(value));
    const userDataRoot = path.resolve(app.getPath('userData'));
    const relative = path.relative(userDataRoot, target);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return '';
    const extension = path.extname(target).toLowerCase();
    const mime = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.avif': 'image/avif'
    }[extension];
    if (!mime) return '';
    const stat = await fs.promises.stat(target);
    if (!stat.isFile() || stat.size <= 0 || stat.size > 5 * 1024 * 1024) return '';
    const data = await fs.promises.readFile(target);
    return `data:${mime};base64,${data.toString('base64')}`;
  } catch {
    return '';
  }
}

function desktopLyricsStatus() {
  return {
    visible: Boolean(desktopLyricsWindow && !desktopLyricsWindow.isDestroyed() && desktopLyricsWindow.isVisible()),
    locked: desktopLyricsLocked,
    surface: desktopLyricsSurface,tools:desktopLyricsTools,
    unlockShortcut: desktopLyricsUnlockShortcut ? 'Ctrl+Shift+L' : '',
    bounds: desktopLyricsWindow && !desktopLyricsWindow.isDestroyed() ? desktopLyricsWindow.getBounds() : null
  };
}

function emitDesktopLyricsStatus() {
  mainWindow?.webContents.send('desktopLyrics:status', desktopLyricsStatus());
}

function applyDesktopLyricsLock(locked) {
  desktopLyricsLocked = Boolean(locked);
  syncDesktopLyricsHotspot();
  if (desktopLyricsWindow && !desktopLyricsWindow.isDestroyed()) {
    desktopLyricsWindow.webContents.send('desktopLyrics:lockState', desktopLyricsLocked);
  }
  emitDesktopLyricsStatus();
}

function syncDesktopLyricsHotspot() {
  clearInterval(desktopLyricsHotspotTimer);
  desktopLyricsHotspotTimer=null;
  const win=desktopLyricsWindow;
  if(!win||win.isDestroyed())return;
  let active=false;
  const apply=()=>{
    win.setIgnoreMouseEvents(renderCheck||desktopLyricsLocked&&!active,{forward:true});
    win.webContents.send('desktopLyrics:hotspotState',active);
  };
  apply();
  if(!desktopLyricsLocked||!desktopLyricsTools||!win.isVisible())return;
  // Windows can suppress renderer enter events on a mouse-transparent window.
  // Sample the native pointer only while this locked overlay is visible.
  const poll=()=>{
    if(win.isDestroyed()||!win.isVisible())return;
    const cursor=screen.getCursorScreenPoint(),bounds=win.getContentBounds();
    const x=cursor.x-bounds.x,y=cursor.y-bounds.y;
    const hit=desktopLyricsHotspotBounds||{right:8,top:4,width:44,height:44};
    const zoom=win.webContents.getZoomFactor();
    const right=bounds.width-hit.right*zoom,top=hit.top*zoom;
    const inside=x>=right-hit.width*zoom&&x<right&&y>=top&&y<top+hit.height*zoom;
    if(inside!==active){active=inside;apply();}
  };
  poll();
  desktopLyricsHotspotTimer=setInterval(poll,40);
  desktopLyricsHotspotTimer.unref();
}

function desktopLyricsGeometry() {
  desktopLyricsGeometryStore ||= new VersionedStore(path.join(app.getPath('userData'), 'settings-store'), 'desktop-lyrics-geometry');
  return desktopLyricsGeometryStore;
}

function recoverDesktopLyricsBounds(saved) {
  return clampOverlayBounds(saved, screen.getAllDisplays(), screen.getPrimaryDisplay());
}

function saveDesktopLyricsBounds() {
  clearTimeout(desktopLyricsGeometryTimer);
  desktopLyricsGeometryTimer = setTimeout(() => {
    desktopLyricsGeometryTimer = null;
    if (!desktopLyricsWindow || desktopLyricsWindow.isDestroyed()) return;
    desktopLyricsGeometry().write({ bounds: desktopLyricsWindow.getBounds(), locked: desktopLyricsLocked, surface:desktopLyricsSurface,tools:desktopLyricsTools }).catch(() => {});
  }, 180);
}

async function createDesktopLyricsWindow() {
  if (desktopLyricsWindow && !desktopLyricsWindow.isDestroyed()) return desktopLyricsWindow;
  const saved = (await desktopLyricsGeometry().read()).data;
  // A repeated click while the snapshot loads must not create two overlays.
  if (desktopLyricsWindow && !desktopLyricsWindow.isDestroyed()) return desktopLyricsWindow;
  const bounds = recoverDesktopLyricsBounds(saved.bounds);
  if (typeof saved.locked === 'boolean') desktopLyricsLocked = saved.locked;
  desktopLyricsSurface=saved.surface==='panel'?'panel':'clear';
  desktopLyricsTools=saved.tools!==false;
  desktopLyricsWindow = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(520, bounds.width),
    minHeight: Math.min(118, bounds.height),
    maxHeight: 520,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    resizable: true,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    title: 'Ripple 桌面歌词',
    webPreferences: {
      preload: path.join(__dirname, 'desktop-lyrics-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  installAnimatedClose(desktopLyricsWindow);
  if(renderCheck){desktopLyricsWindow.setOpacity(0);desktopLyricsWindow.setIgnoreMouseEvents(true);}
  else desktopLyricsWindow.setAlwaysOnTop(true, 'screen-saver');
  desktopLyricsWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  desktopLyricsWindow.loadFile(path.join(__dirname, 'desktop-lyrics.html'));
  desktopLyricsWindow.webContents.once('did-finish-load', () => {
    desktopLyricsWindow?.webContents.send('desktopLyrics:update', {...desktopLyricsPayload,surface:desktopLyricsSurface,tools:desktopLyricsTools});
    applyDesktopLyricsLock(desktopLyricsLocked);
  });
  desktopLyricsWindow.on('show',()=>{resetWindowMotion(desktopLyricsWindow);syncDesktopLyricsHotspot();emitDesktopLyricsStatus();});
  desktopLyricsWindow.on('hide',()=>{syncDesktopLyricsHotspot();emitDesktopLyricsStatus();});
  desktopLyricsWindow.on('move', saveDesktopLyricsBounds);
  desktopLyricsWindow.on('resize', saveDesktopLyricsBounds);
  desktopLyricsWindow.on('close', () => {
    clearTimeout(desktopLyricsGeometryTimer);
    if (desktopLyricsWindow && !desktopLyricsWindow.isDestroyed()) desktopLyricsGeometry().write({ bounds: desktopLyricsWindow.getBounds(), locked: desktopLyricsLocked, surface: desktopLyricsSurface,tools:desktopLyricsTools }).catch(() => {});
  });
  desktopLyricsWindow.on('closed', () => {
    clearInterval(desktopLyricsHotspotTimer);
    desktopLyricsHotspotTimer=null;
    desktopLyricsHotspotBounds=null;
    desktopLyricsWindow = null;
    emitDesktopLyricsStatus();
  });
  return desktopLyricsWindow;
}

function createWindow() {
  const rendererErrors = [];
  closingApp = false;
  mainWindowReady = false;
  const captureWidth = Math.max(820, Math.min(3840, Number(process.env.RIPPLE_CAPTURE_WIDTH) || 1180));
  const captureHeight = Math.max(620, Math.min(2160, Number(process.env.RIPPLE_CAPTURE_HEIGHT) || 780));
  mainWindow = new BrowserWindow({
    width: captureWidth,
    height: captureHeight,
    minWidth: 820,
    minHeight: 620,
    backgroundColor: initialAppearanceBackground(),
    transparent: false,
    frame: false,
    show: false,
    skipTaskbar: renderCheck,
    title: 'Ripple',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      backgroundThrottling: !renderCheck,
      // Respect compatibility switches even when ANGLE can offer a software WebGL context.
      webgl: !app.commandLine.hasSwitch('disable-webgl') && !app.commandLine.hasSwitch('disable-3d-apis'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  if (process.env.RIPPLE_CAPTURE_DEBUG === '1') {
    mainWindow.webContents.on('console-message', (_event, ...args) => {
      const details = args.length === 1 && args[0] && typeof args[0] === 'object'
        ? args[0]
        : { level: args[0], message: args[1], lineNumber: args[2], sourceId: args[3] };
      console.log(`FRAME_CONSOLE level=${details.level ?? ''} ${details.message || ''} ${details.sourceId || ''}:${details.lineNumber || ''}`);
      if (/Uncaught|\[Ripple:error\]/.test(details.message || '')) rendererErrors.push(details.message);
    });
    mainWindow.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      console.log(`FRAME_LOAD_FAIL code=${code} main=${Boolean(isMainFrame)} ${description || ''} ${url || ''}`);
    });
  }

  // A preview iframe loading must not revoke the active document. Reject
  // outgoing renderer updates until a new top-level document commits.
  for (const event of ['hide','blur','closed']) mainWindow.on(event, () => roomPermission?.revoke());
  mainWindow.webContents.on('did-start-navigation',({isMainFrame,isSameDocument})=>{
    if(isMainFrame&&!isSameDocument){
      roomPermission?.revoke();
      workshopActive = false;
      workshopExit = null;
      clearRemoteState();
      stageOutput.close();
    }
  });
  mainWindow.webContents.on('did-navigate',()=>{remotePublisherReady=true;});
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  mainWindow.once('ready-to-show', async () => {
    const window = mainWindow;
    const readyMs = Date.now() - startupStartedAt;
    if (process.env.RIPPLE_STARTUP_METRICS === '1') {
      console.log(`STARTUP_READY_MS=${Date.now() - startupStartedAt}`);
    }

    if (window.isDestroyed()) return;
    if (renderCheck) {
      // A never-shown Chromium widget can be capped at 5 Hz even with
      // backgroundThrottling disabled. Keep it outside all active displays.
      const edge = Math.max(...screen.getAllDisplays().map(({bounds})=>bounds.x+bounds.width));
      window.setPosition(edge + 64, 0);
      window.showInactive();
    } else if (!window.isVisible()) window.show();
    window.webContents.send('window:firstShow');
    mainWindowReady = true;
    updateThumbarButtons(false);
    installJumpList();
    syncTray();
    if (process.argv.includes('--ripple-resume')) mainWindow.webContents.send('playback:command', 'resume');
    if (pendingActivation) focusMainWindow();
    pendingActivation = false;
    if (process.env.RIPPLE_CAPTURE_PATH) {
      setTimeout(async () => {
        const captureAudio = process.env.RIPPLE_CAPTURE_AUDIO_PATH;
        if (captureAudio && fs.existsSync(captureAudio)) {
          const captureAudioUrl = pathToFileURL(captureAudio).href;
          await mainWindow.webContents.executeJavaScript(`
            audio.src = ${JSON.stringify(captureAudioUrl)};
            ensureAudioAnalysis();
            audio.play();
          `);
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
const captureScene = ['aurora', 'silk', 'echo', 'cyber', 'nebula', 'galaxy', 'shockwave', 'noir', 'lightsea', 'lunar', 'sanctum', 'museum', 'orrery', 'singularity', 'argent', 'iridescence', 'magnetar'].includes(process.env.RIPPLE_CAPTURE_SCENE)
          ? process.env.RIPPLE_CAPTURE_SCENE
          : null;
        if (captureScene) {
          await mainWindow.webContents.executeJavaScript(`document.querySelector('[data-scene="${captureScene}"]')?.click()`);
          await new Promise((resolve) => setTimeout(resolve, 450));
        }
        const captureAtmosphere = ['stars', 'snow', 'storm', 'wind', 'glass', 'firefly', 'sakura', 'embers', 'bubbles', 'comets', 'mist', 'prisms', 'moondust', 'haze', 'dust', 'none', 'bio', 'ions', 'lens'].includes(process.env.RIPPLE_CAPTURE_ATMOSPHERE)
          ? process.env.RIPPLE_CAPTURE_ATMOSPHERE
          : null;
        if (captureAtmosphere) {
          await mainWindow.webContents.executeJavaScript(`document.querySelector('[data-atmosphere="${captureAtmosphere}"]')?.click()`);
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
        // 截图前注入微调参数：RIPPLE_CAPTURE_TUNE='{"cyber":{"bloom":200}}'
        if (process.env.RIPPLE_CAPTURE_TUNE) {
          try {
            const tunePatch = JSON.parse(process.env.RIPPLE_CAPTURE_TUNE);
            await mainWindow.webContents.executeJavaScript(`
              state.tune = Object.assign({}, state.tune, ${JSON.stringify(tunePatch).replace(/`/g, '')});
              localStorage.setItem('ripple-tune', JSON.stringify(state.tune));
              renderTunePanel();
            `);
            await new Promise((resolve) => setTimeout(resolve, 350));
          } catch {
            // 微调注入失败不阻塞截图
          }
        }
        const captureMaterial = ['default', 'frosted', 'liquid'].includes(process.env.RIPPLE_CAPTURE_MATERIAL)
          ? process.env.RIPPLE_CAPTURE_MATERIAL
          : null;
        if (captureMaterial) {
          await mainWindow.webContents.executeJavaScript(`document.querySelector('#materialSwitch [data-material="${captureMaterial}"]')?.click()`);
          await new Promise((resolve) => setTimeout(resolve, 400));
        }
        const captureView = ['player', 'library', 'online', 'mine'].includes(process.env.RIPPLE_CAPTURE_VIEW)
          ? process.env.RIPPLE_CAPTURE_VIEW
          : null;
        if (captureView) {
          await mainWindow.webContents.executeJavaScript(`document.querySelector('[data-view="${captureView}"]')?.click()`);
          await new Promise((resolve) => setTimeout(resolve, 900));
        }
        if (process.env.RIPPLE_CAPTURE_PANEL === '1') {
          await mainWindow.webContents.executeJavaScript("document.querySelector('#openPanel')?.click()");
          await new Promise((resolve) => setTimeout(resolve, 650));
        }
        // 截图前的自定义脚本（截图自查的逃生舱，例如切换音效预设）
        if (process.env.RIPPLE_CAPTURE_EVAL) {
          try {
            const captureEvalResult = await mainWindow.webContents.executeJavaScript(process.env.RIPPLE_CAPTURE_EVAL);
            await fs.promises.mkdir(path.dirname(process.env.RIPPLE_CAPTURE_PATH), { recursive: true });
            if (typeof captureEvalResult?.videoBase64 === 'string') {
              if (captureEvalResult.videoBase64.length > 14 * 1024 * 1024) throw new Error('Diagnostic recording exceeds size limit');
              const videoPath = path.join(path.dirname(process.env.RIPPLE_CAPTURE_PATH), 'scene-motion.webm');
              await fs.promises.writeFile(videoPath, Buffer.from(captureEvalResult.videoBase64, 'base64'));
              delete captureEvalResult.videoBase64; captureEvalResult.videoPath = videoPath;
            }
            await fs.promises.writeFile(`${process.env.RIPPLE_CAPTURE_PATH}.json`, JSON.stringify({ ...captureEvalResult,
              ok: Boolean(captureEvalResult?.ok) && rendererErrors.length === 0, rendererErrors, startupReadyMs: readyMs }, null, 2));
            if (process.env.RIPPLE_CAPTURE_DEBUG === '1') {
              console.log(`CAPTURE_EVAL ${JSON.stringify(captureEvalResult)}`);
            }
            await new Promise((resolve) => setTimeout(resolve, 500));
          } catch (error) {
            await fs.promises.mkdir(path.dirname(process.env.RIPPLE_CAPTURE_PATH), { recursive: true });
            await fs.promises.writeFile(`${process.env.RIPPLE_CAPTURE_PATH}.json`, JSON.stringify({ ok: false, error: error?.stack || String(error), startupReadyMs: readyMs }, null, 2));
          }
        }
        const image = await mainWindow.webContents.capturePage();
        try {
          await fs.promises.mkdir(path.dirname(process.env.RIPPLE_CAPTURE_PATH), { recursive: true });
          await fs.promises.writeFile(process.env.RIPPLE_CAPTURE_PATH, image.toPNG());
        } catch (error) {
          console.error(`CAPTURE_WRITE_ERROR ${error?.message || error}`);
        } finally {
          app.quit();
        }
      }, 2200);
    }
    // 微调系统自检：遍历全部 TUNE_DEFS 滑杆做写入/读回断言 + 渲染层像素差分
    if (process.env.RIPPLE_TUNE_CHECK) {
      setTimeout(async () => {
        try {
          const report = await mainWindow.webContents.executeJavaScript('runTuneSelfCheck()');
          const out = process.env.RIPPLE_TUNE_CHECK_OUT
            || path.join(app.getPath('userData'), 'tune-check.json');
          fs.writeFileSync(out, JSON.stringify(report, null, 2));
          console.log(`TUNE_CHECK ${report?.ok ? 'OK' : 'FAIL'} sliders=${report?.sliders?.length} usage=${report?.usage?.seen}/${report?.usage?.expected} render=${report?.render?.length} -> ${out}`);
        } catch (error) {
          console.error(`TUNE_CHECK_ERROR ${error?.message || error}`);
        }
        app.quit();
      }, 2800);
    }
  });
  const animatedClose=new WeakSet();
  mainWindow.on('show',()=>resetWindowMotion(mainWindow));
  mainWindow.on('restore',()=>resetWindowMotion(mainWindow));
  mainWindow.on('close', (event) => {
    const win=mainWindow;
    const hideOnly = integrationConfig().closeToTray && tray && !closingApp;
    if (!hideOnly && guardWorkshopExit(event, false)) return;
    if(!closingApp&&!animatedClose.has(win)){
      event.preventDefault();
      if(closingWindows.has(win))return;
      closingWindows.add(win);
      const windows=integrationConfig().closeToTray&&tray?[win]:BrowserWindow.getAllWindows().filter(w=>!w.isDestroyed()&&w.isVisible());
      void Promise.allSettled(windows.map(w=>animateWindowExit(w))).then(()=>{
        closingWindows.delete(win);
        if(!win.isDestroyed()){animatedClose.add(win);win.close();}
      });
      return;
    }
    animatedClose.delete(win);
    // “关闭到托盘”开启时，点关闭只隐藏窗口；真正的退出（app.quit / 托盘菜单）不受影响。
    if (hideOnly) {
      event.preventDefault();
      mainWindow.hide();
      return;
    }
    closingApp = true;
    pendingActivation = false;
    networkTasks.cancelAll('shutdown');
    cancelAllMatchTasks('shutdown');
  });
  mainWindow.webContents.on('render-process-gone',()=>{
    workshopActive = false;
    workshopExit = null;
    clearRemoteState();
    stageOutput.close();
  });
  mainWindow.on('closed', () => {
    clearRemoteState();
    stageOutput.close();
    mainWindowReady = false;
    pendingActivation = false;
    mainWindow = null;
    if (desktopLyricsWindow && !desktopLyricsWindow.isDestroyed()) desktopLyricsWindow.close();
  });
}

function platformFromUrl(rawUrl) {
  try {
    const host = new URL(String(rawUrl || '')).hostname.toLowerCase();
    return Object.entries(PLATFORM_CONFIGS)
      .find(([, config]) => config.hosts.some((allowed) => host === allowed || host.endsWith(`.${allowed}`)))?.[0] || '';
  } catch {
    return '';
  }
}

function currentDesktopUserAgent() {
  try {
    return session.defaultSession.getUserAgent()
      .replace(/\sElectron\/[\d.]+/i, '')
      .replace(/\sRipple\/[\d.]+/i, '');
  } catch {
    return DESKTOP_UA;
  }
}

function openPlatformWindow(platform, requestedUrl) {
  const target = String(requestedUrl || '');
  if (target && platformFromUrl(target) !== platform) return false;
  return buildAuthSessionManager().start(platform, target);
}

function wallpaperEngineConfigPath() {
  return path.join(app.getPath('userData'), 'wallpaper-engine.json');
}

function readWallpaperEngineConfig() {
  try {
    return JSON.parse(fs.readFileSync(wallpaperEngineConfigPath(), 'utf8'));
  } catch {
    return {};
  }
}

function writeWallpaperEngineConfig(executable) {
  try {
    fs.writeFileSync(wallpaperEngineConfigPath(), JSON.stringify({ executable }, null, 2));
  } catch {
    // 配置写入失败时仍允许当前会话使用。
  }
}

let steamPathLookup;
function registeredSteamPath() {
  if(process.platform!=='win32')return Promise.resolve('');
  return steamPathLookup??=new Promise(resolve=>{
    execFile('reg.exe',['query','HKCU\\Software\\Valve\\Steam','/v','SteamPath'],{windowsHide:true,timeout:1800},(error,stdout)=>{
      resolve(error?'':stdout.match(/SteamPath\s+REG_SZ\s+([^\r\n]+)/i)?.[1]?.trim()||'');
    });
  });
}

async function steamAppsFolders() {
  const configured=await registeredSteamPath();
  const candidates=[configured,...[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).map(root=>path.join(root,'Steam'))];
  if(process.platform==='win32'){
    for(const drive of 'CDEFGHIJKLMNOPQRSTUVWXYZ')candidates.push(`${drive}:\\Steam`,`${drive}:\\SteamLibrary`);
  }
  const folders=new Map();
  const add=root=>{const folder=path.resolve(root,'steamapps');folders.set(comparablePath(folder),folder);};
  for(const candidate of candidates.filter(Boolean))add(candidate);
  for(const folder of [...folders.values()]){
    try{
      const file=path.join(folder,'libraryfolders.vdf');
      if(!existingFile(file))continue;
      const manifest=await fs.promises.readFile(file,'utf8');
      for(const [,value]of manifest.matchAll(/^\s*"path"\s*"([^"\r\n]+)"/gmi)){
        const root=value.replaceAll('\\\\','\\');
        if(/^[a-z]:[/\\]/i.test(root))add(root);
      }
    }catch{/* A Steam library may be offline. */}
  }
  return [...folders.values()];
}

function detectWallpaperEngineExecutable(folders) {
  const configured = readWallpaperEngineConfig().executable;
  const candidates = [
    configured,
    ...folders.flatMap(root=>['wallpaper64.exe','wallpaper32.exe'].map(file=>path.join(root,'common','wallpaper_engine',file)))
  ].filter(Boolean);
  return candidates.find(existingFile)||'';
}

function wallpaperWorkshopRoots(folders,executable) {
  const roots = new Set();
  if (executable) {
    roots.add(path.resolve(path.dirname(executable), '..', '..', 'workshop', 'content', '431960'));
    roots.add(path.join(path.dirname(executable), 'projects', 'myprojects'));
    roots.add(path.join(path.dirname(executable), 'projects', 'defaultprojects'));
  }
  for(const folder of folders)roots.add(path.join(folder,'workshop','content','431960'));
  return [...roots];
}

async function discoverWallpaperEngineProjects(folders,executable,limit=400) {
  const projects = [];
  const seen = new Set();
  for (const root of wallpaperWorkshopRoots(folders,executable)) {
    let entries = [];
    try { entries = await fs.promises.readdir(root, { withFileTypes: true }); } catch { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const projectFile = path.join(root, entry.name, 'project.json');
      if (!existingFile(projectFile)) continue;
      const key = path.resolve(projectFile).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      const descriptor = resolveWallpaperProject(projectFile);
      if (!descriptor) continue;
      let modifiedAt = 0;
      try { modifiedAt = (await fs.promises.stat(projectFile)).mtimeMs; } catch { /* keep zero */ }
      projects.push({ ...descriptor, nativePath: projectFile, workshopId: entry.name, modifiedAt });
    }
  }
  return projects.sort((a, b) => b.modifiedAt - a.modifiedAt).slice(0, limit);
}

function setWallpaperInteraction(enabled) {
  const requested = Boolean(enabled && mainWindow && !mainWindow.isDestroyed());
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  globalShortcut.unregister('CommandOrControl+Shift+W');
  wallpaperInteractionEnabled = requested;
  if (requested) {
    globalShortcut.register('CommandOrControl+Shift+W', () => {
      wallpaperInteractionEnabled = false;
      focusMainWindow();
      mainWindow?.webContents.send('wallpaperEngine:interactionState', false);
    });
  }
  mainWindow.webContents.send('wallpaperEngine:interactionState', wallpaperInteractionEnabled);
  return wallpaperInteractionEnabled;
}

function wallpaperRootKey(root) {
  return Buffer.from(path.resolve(root), 'utf8').toString('base64url');
}

function comparablePath(candidate) {
  const resolved = path.resolve(candidate);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function pathIsContained(root, candidate) {
  const relative = path.relative(comparablePath(root), comparablePath(candidate));
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith(`..${path.sep}`));
}

function canonicalExistingPath(candidate) {
  try {
    return fs.realpathSync.native(path.resolve(candidate));
  } catch {
    return '';
  }
}

function canonicalContainedFile(root, candidate) {
  if (!root || !candidate) return '';
  const resolvedRoot = path.resolve(root);
  const resolvedCandidate = path.resolve(candidate);
  // Reject lexical traversal before resolving links. The second containment
  // check below prevents a junction or symlink inside the project from
  // redirecting a request to a file outside the canonical project root.
  if (!pathIsContained(resolvedRoot, resolvedCandidate) || !existingFile(resolvedCandidate)) return '';
  const canonicalRoot = canonicalExistingPath(resolvedRoot);
  const canonicalCandidate = canonicalExistingPath(resolvedCandidate);
  if (!canonicalRoot || !canonicalCandidate || !pathIsContained(canonicalRoot, canonicalCandidate)) return '';
  return canonicalCandidate;
}

function wallpaperResourceUrl(filePath, root = path.dirname(filePath)) {
  const resolvedRoot = path.resolve(root);
  const canonicalRoot = canonicalExistingPath(resolvedRoot);
  const canonicalFile = canonicalContainedFile(resolvedRoot, filePath);
  if (!canonicalRoot || !canonicalFile) return '';
  const relative = path.relative(canonicalRoot, canonicalFile);
  allowedWallpaperRoots.add(comparablePath(canonicalRoot));
  const encodedPath = relative.split(path.sep).map(encodeURIComponent).join('/');
  return `ripple-wallpaper://local/${wallpaperRootKey(canonicalRoot)}/${encodedPath}`;
}

function normalizeWallpaperProperties(descriptor = {}) {
  const values = descriptor.userProperties || {};
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }]));
}

function wallpaperBridge(properties = {}) {
  const serialized = JSON.stringify(properties).replace(/</g, '\\u003c');
  return `<script data-ripple-wallpaper-bridge>
    (() => {
      let rippleAudioListener = null;
      const mediaListeners = {};
      const mediaState = {};
      const initialProperties = ${serialized};
      window.wallpaperRegisterAudioListener = (listener) => {
        rippleAudioListener = typeof listener === 'function' ? listener : null;
      };
      for(const [kind,name]of Object.entries({
        status:'wallpaperRegisterMediaStatusListener',properties:'wallpaperRegisterMediaPropertiesListener',
        thumbnail:'wallpaperRegisterMediaThumbnailListener',playback:'wallpaperRegisterMediaPlaybackListener',timeline:'wallpaperRegisterMediaTimelineListener'
      })){
        window[name]=listener=>{
          mediaListeners[kind]=typeof listener==='function'?listener:null;
          if(mediaState[kind])try{mediaListeners[kind]?.(mediaState[kind]);}catch{}
        };
      }
      window.wallpaperMediaIntegration = window.wallpaperMediaIntegration || { PLAYBACK_PLAYING: 1, PLAYBACK_PAUSED: 2, PLAYBACK_STOPPED: 3 };
      window.wallpaperPropertyListener = window.wallpaperPropertyListener || {};
      window.addEventListener('message', (event) => {
        if(event.source!==parent)return;
        if (event.data?.type === 'ripple-wallpaper-audio' && rippleAudioListener) {
          try { rippleAudioListener(event.data.samples || []); } catch {}
        }
        if (event.data?.type === 'ripple-wallpaper-media') {
          const {kind,payload}=event.data;
          try{
            if(kind==='general')window.wallpaperPropertyListener?.applyGeneralProperties?.(payload);
            else if(kind==='paused')window.wallpaperPropertyListener?.setPaused?.(Boolean(payload?.paused));
            else if(['status','properties','thumbnail','playback','timeline'].includes(kind)){
              mediaState[kind]=payload||{};
              mediaListeners[kind]?.(mediaState[kind]);
            }
          }catch{}
        }
      });
      window.addEventListener('DOMContentLoaded', () => {
        try { window.wallpaperPropertyListener?.applyUserProperties?.(initialProperties); } catch {}
        parent.postMessage({ type: 'ripple-wallpaper-ready' }, '*');
      }, { once: true });
      let activityAt = 0;
      window.addEventListener('pointermove', () => {
        const now = performance.now();
        if (now - activityAt < 80) return;
        activityAt = now;
        parent.postMessage({ type: 'ripple-wallpaper-activity' }, '*');
      }, { passive: true });
      window.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') parent.postMessage({ type: 'ripple-wallpaper-exit' }, '*');
      }, true);
    })();
  <\/script>`;
}

async function handleWallpaperResource(request) {
  try {
    const parsed = new URL(request.url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (parsed.hostname !== 'local' || segments.length < 2) return new Response('Not found', { status: 404 });
    const requestedRoot = path.resolve(Buffer.from(segments.shift(), 'base64url').toString('utf8'));
    const root = canonicalExistingPath(requestedRoot);
    if (!root || !allowedWallpaperRoots.has(comparablePath(root))) return new Response('Forbidden', { status: 403 });
    const relative = segments.map(decodeURIComponent).join(path.sep);
    const resolvedTarget = path.resolve(root, relative);
    if (!pathIsContained(root, resolvedTarget)) return new Response('Forbidden', { status: 403 });
    if (!existingFile(resolvedTarget)) return new Response('Not found', { status: 404 });
    const target = canonicalContainedFile(root, resolvedTarget);
    if (!target) return new Response('Forbidden', { status: 403 });
    if (/\.html?$/i.test(target)) {
      const source = await fs.promises.readFile(target, 'utf8');
      const bridge = wallpaperBridge(wallpaperRuntimeProperties.get(comparablePath(root)) || {});
      const html = /<head(?:\s[^>]*)?>/i.test(source)
        ? source.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${bridge}`)
        : `${bridge}${source}`;
      return new Response(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache'
        }
      });
    }
    return net.fetch(pathToFileURL(target).href, { method: request.method, headers: request.headers });
  } catch {
    return new Response('Wallpaper resource error', { status: 500 });
  }
}

function prepareEmbeddedWallpaper(descriptor) {
  if (!descriptor?.ok || descriptor.type !== 'web' || !existingFile(descriptor.path)) return descriptor;
  try {
    const requestedRoot = descriptor.resourceRoot || path.dirname(descriptor.path);
    const root = canonicalExistingPath(requestedRoot);
    const entry = canonicalContainedFile(requestedRoot, descriptor.path);
    if (!root || !entry) {
      return { ...descriptor, ok: false, url: '', error: 'Wallpaper 项目入口超出工程目录，已拒绝加载' };
    }
    const url = wallpaperResourceUrl(entry, root);
    if (!url) return descriptor;
    wallpaperRuntimeProperties.set(comparablePath(root), normalizeWallpaperProperties(descriptor));
    return { ...descriptor, path: entry, resourceRoot: root, url, embedded: true, runtime: 'ripple-wallpaper' };
  } catch {
    return descriptor;
  }
}

function existingFile(candidate) {
  try { return Boolean(candidate) && fs.statSync(candidate).isFile(); } catch { return false; }
}

function findWallpaperProject(startPath) {
  if (!startPath) return '';
  let current = startPath;
  try {
    if (fs.statSync(current).isFile()) {
      if (path.basename(current).toLowerCase() === 'project.json') return current;
      current = path.dirname(current);
    }
  } catch {
    return '';
  }
  for (let depth = 0; depth < 7; depth += 1) {
    const projectFile = path.join(current, 'project.json');
    if (existingFile(projectFile)) return projectFile;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return '';
}

function readProjectJson(projectFile) {
  try {
    const project=JSON.parse(fs.readFileSync(projectFile,'utf8').replace(/^\uFEFF/,''));
    return project&&typeof project==='object'&&!Array.isArray(project)?project:null;
  } catch { return null; }
}

function resolveWallpaperProject(projectFile, visited = new Set()) {
  const resolvedProject = canonicalExistingPath(projectFile);
  if (!resolvedProject) return null;
  if (visited.has(resolvedProject)) return null;
  visited.add(resolvedProject);
  const project = readProjectJson(resolvedProject);
  if (!project) return null;
  const root = path.dirname(resolvedProject);
  let base = { project, root, projectFile: resolvedProject };
  for (let depth = 0; depth < 7 && base.project.dependency; depth += 1) {
    const dependencyRoot = path.dirname(base.root);
    const dependencyCandidate = path.resolve(dependencyRoot, String(base.project.dependency), 'project.json');
    const dependencyFile = canonicalContainedFile(dependencyRoot, dependencyCandidate);
    const dependencyKey = dependencyFile;
    if (!dependencyFile || visited.has(dependencyKey)) break;
    const dependencyProject = readProjectJson(dependencyFile);
    if (!dependencyProject) break;
    visited.add(dependencyKey);
    base = { project: dependencyProject, root: path.dirname(dependencyFile), projectFile: dependencyFile };
  }
  const effective = base.project;
  const kind = String(effective.type || '').toLowerCase();
  const entryCandidates = [
    typeof effective.file==='string'&&effective.file&&path.resolve(base.root,effective.file),
    kind === 'web' && path.join(base.root, 'index.html'),
    kind === 'web' && path.join(base.root, 'wallpaper.html'),
    kind === 'video' && path.join(base.root, 'wallpaper.mp4'),
    kind === 'video' && path.join(base.root, 'video.mp4'),
    kind === 'image' && path.join(base.root, 'wallpaper.png'),
    kind === 'image' && path.join(base.root, 'wallpaper.jpg')
  ].filter(Boolean);
  const entry = entryCandidates
    .map((candidate) => canonicalContainedFile(base.root, candidate))
    .find(Boolean) || '';
  const previewCandidates = [
    typeof project.preview==='string'&&project.preview&&canonicalContainedFile(root,path.resolve(root,project.preview)),
    typeof effective.preview==='string'&&effective.preview&&canonicalContainedFile(base.root,path.resolve(base.root,effective.preview)),
    canonicalContainedFile(root, path.join(root, 'preview.gif')),
    canonicalContainedFile(root, path.join(root, 'preview.jpg')),
    canonicalContainedFile(base.root, path.join(base.root, 'preview.gif')),
    canonicalContainedFile(base.root, path.join(base.root, 'preview.jpg'))
  ].filter(Boolean);
  const previewPath = previewCandidates[0] || '';
  const title = project.title || effective.title || path.basename(root);
  const defaultProperties = Object.fromEntries(Object.entries(effective.general?.properties || {})
    .filter(([, definition]) => definition && Object.prototype.hasOwnProperty.call(definition, 'value'))
    .map(([key, definition]) => [key, definition.value]));
  const userProperties = { ...defaultProperties, ...(project.preset || {}) };
  const common = {
    ok: true,
    project: true,
    projectType: effective.type || '',
    projectPath: resolvedProject,
    path: entry || resolvedProject,
    resourceRoot: base.root,
    name: title,
    previewUrl: previewPath ? pathToFileURL(previewPath).href : '',
    audioReactive: Boolean(effective.general?.supportsaudioprocessing || project.preset?.audioprocessing),
    userProperties
  };
  if ((kind === 'web' || ['.html', '.htm'].includes(path.extname(entry).toLowerCase())) && existingFile(entry)) {
    return { ...common, url: pathToFileURL(entry).href, type: 'web' };
  }
  if ((kind === 'video' || WALLPAPER_VIDEO_EXTENSIONS.has(path.extname(entry).toLowerCase())) && existingFile(entry)) {
    return { ...common, url: pathToFileURL(entry).href, type: 'video' };
  }
  if ((kind === 'image' || WALLPAPER_IMAGE_EXTENSIONS.has(path.extname(entry).toLowerCase())) && existingFile(entry)) {
    return { ...common, url: pathToFileURL(entry).href, type: 'image' };
  }
  if (previewPath) {
    return {
      ...common,
      url: pathToFileURL(previewPath).href,
      type: 'image',
      fallback: true,
      warning: ({scene:'专有 Scene 项目使用预览',video:'本地视频缺失，已显示项目预览',web:'网页入口缺失，已显示项目预览'})[kind]||'项目入口不可用，已显示预览'
    };
  }
  return { ...common, ok: false, url: '', type: 'project', error: '该 Wallpaper Engine 项目没有可读取的入口或预览图' };
}

function wallpaperDescriptor(filePath) {
  const projectFile = findWallpaperProject(filePath);
  if (projectFile) {
    const project = resolveWallpaperProject(projectFile);
    if (project) return project;
  }
  const extension = path.extname(filePath).toLowerCase();
  if (WALLPAPER_IMAGE_EXTENSIONS.has(extension)) {
    return { ok: true, url: pathToFileURL(filePath).href, type: 'image', path: filePath, name: path.basename(filePath) };
  }
  if (WALLPAPER_VIDEO_EXTENSIONS.has(extension)) {
    return { ok: true, url: pathToFileURL(filePath).href, type: 'video', path: filePath, name: path.basename(filePath) };
  }
  if (['.html', '.htm'].includes(extension)) {
    return { ok: true, url: pathToFileURL(filePath).href, type: 'web', path: filePath, name: path.basename(filePath) };
  }
  return { ok: false, url: '', type: 'project', path: filePath, name: path.basename(filePath), error: '不支持该 Wallpaper Engine 项目格式' };
}

function settingsTransferError(code, message) {
  const error = new Error(message);
  error.settingsTransferCode = code;
  return error;
}

function settingsTransferFailure(error, fallback) {
  const known = error?.settingsTransferCode;
  if (known && typeof error.message === 'string') {
    return { ok: false, error: error.message, canceled: false };
  }
  return { ok: false, error: fallback, canceled: false };
}

function serializeSettingsBackup(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw settingsTransferError('INVALID_SETTINGS', '设置数据格式不正确');
  }
  let settingsJson;
  try {
    settingsJson = JSON.stringify(payload);
  } catch {
    throw settingsTransferError('UNSERIALIZABLE_SETTINGS', '设置数据无法序列化');
  }
  if (typeof settingsJson !== 'string') {
    throw settingsTransferError('UNSERIALIZABLE_SETTINGS', '设置数据无法序列化');
  }
  if (Buffer.byteLength(settingsJson, 'utf8') > SETTINGS_BACKUP_MAX_BYTES) {
    throw settingsTransferError('SETTINGS_TOO_LARGE', '设置数据超过 2 MB，无法导出');
  }

  // Reparse the JSON before it crosses the trust boundary. This strips custom
  // prototypes/toJSON behavior and guarantees that `settings` is plain JSON.
  const settings = JSON.parse(settingsJson);
  const backup = {
    schema: SETTINGS_BACKUP_SCHEMA,
    version: SETTINGS_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    settings
  };
  const serialized = JSON.stringify(backup, null, 2);
  if (Buffer.byteLength(serialized, 'utf8') > SETTINGS_BACKUP_MAX_BYTES) {
    throw settingsTransferError('BACKUP_TOO_LARGE', '设置备份超过 2 MB，无法导出');
  }
  return serialized;
}

async function readSettingsBackupFile(filePath) {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile()) {
      throw settingsTransferError('NOT_A_FILE', '选择的项目不是有效的设置备份文件');
    }
    if (stat.size > SETTINGS_BACKUP_MAX_BYTES) {
      throw settingsTransferError('BACKUP_TOO_LARGE', '设置备份超过 2 MB，无法导入');
    }

    // Read at most limit + 1 bytes so a file that grows after stat cannot make
    // the main process allocate or consume an unbounded amount of data.
    const buffer = Buffer.allocUnsafe(SETTINGS_BACKUP_MAX_BYTES + 1);
    let bytesRead = 0;
    while (bytesRead < buffer.length) {
      const chunk = await handle.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead);
      if (!chunk.bytesRead) break;
      bytesRead += chunk.bytesRead;
    }
    if (bytesRead > SETTINGS_BACKUP_MAX_BYTES) {
      throw settingsTransferError('BACKUP_TOO_LARGE', '设置备份超过 2 MB，无法导入');
    }
    return buffer.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, '');
  } finally {
    await handle.close().catch(() => {});
  }
}

function parseSettingsBackup(raw) {
  let backup;
  try {
    backup = JSON.parse(raw);
  } catch {
    throw settingsTransferError('INVALID_JSON', '设置备份不是有效的 JSON 文件');
  }
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
    throw settingsTransferError('INVALID_BACKUP', '设置备份格式不正确');
  }
  if (backup.schema !== SETTINGS_BACKUP_SCHEMA) {
    throw settingsTransferError('INVALID_SCHEMA', '该文件不是 Ripple 设置备份');
  }
  if (backup.version !== SETTINGS_BACKUP_VERSION) {
    throw settingsTransferError('UNSUPPORTED_VERSION', '设置备份版本不受支持');
  }
  if (typeof backup.exportedAt !== 'string' || !Number.isFinite(Date.parse(backup.exportedAt))) {
    throw settingsTransferError('INVALID_DATE', '设置备份的导出时间无效');
  }
  if (!backup.settings || typeof backup.settings !== 'object' || Array.isArray(backup.settings)) {
    throw settingsTransferError('INVALID_SETTINGS', '设置备份中缺少有效的设置数据');
  }
  return {
    schema: SETTINGS_BACKUP_SCHEMA,
    version: SETTINGS_BACKUP_VERSION,
    exportedAt: backup.exportedAt,
    settings: backup.settings
  };
}

function dialogOwner() {
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

async function showSettingsSaveDialog(options) {
  const owner = dialogOwner();
  return owner ? dialog.showSaveDialog(owner, options) : dialog.showSaveDialog(options);
}

async function showSettingsOpenDialog(options) {
  const owner = dialogOwner();
  return owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options);
}

function initialAppearanceBackground() {
  try {
    const preference = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'appearance.json'),'utf8')).themePreference;
    return (preference === 'dark' || preference === 'system' && nativeTheme.shouldUseDarkColors) ? '#171A18' : '#F4F1E9';
  } catch { return '#F4F1E9'; }
}

async function migrateRemovedPlatformSession() {
  const marker = path.join(app.getPath('userData'),'removed-platform-session-v1.json');
  if (fs.existsSync(marker)) return;
  const removedSession = session.fromPartition('persist:qishui');
  await removedSession.clearStorageData({ storages:['cookies','localstorage','indexdb','serviceworkers','cachestorage'] });
  await Promise.resolve(removedSession.flushStorageData());
  await fs.promises.writeFile(marker, JSON.stringify({version:1, platform:'qishui'}));
}

app.whenReady().then(async () => {
  if (!ownsSingleInstance) return;
  await migrateRemovedPlatformSession().catch(error => logSafe('[migration] Removed source session cleanup could not finish'));
  if (process.argv.includes('--wallpaper-test')) {
    const index = process.argv.indexOf('--wallpaper-test');
    const target = process.argv[index + 1] || '';
    const descriptor = wallpaperDescriptor(target);
    console.log(`[WALLPAPER-TEST] ${JSON.stringify(descriptor)}`);
    app.exit(descriptor.ok ? 0 : 1);
    return;
  }
  if (process.argv.includes('--smoke')) {
    runSmokeTests();
    return;
  }
  protocol.handle('stream', handleStreamProxy);
  protocol.handle('ripple-wallpaper', handleWallpaperResource);
  desktopLyricsUnlockShortcut = globalShortcut.register('CommandOrControl+Shift+L', () => {
    if (!desktopLyricsWindow || desktopLyricsWindow.isDestroyed()) return;
    desktopLyricsWindow.setBounds(recoverDesktopLyricsBounds(desktopLyricsWindow.getBounds()));
    desktopLyricsWindow.show(); applyDesktopLyricsLock(false); desktopLyricsWindow.focus();
  });
  for (const event of ['display-removed', 'display-metrics-changed']) screen.on(event, () => {
    if (!desktopLyricsWindow || desktopLyricsWindow.isDestroyed()) return;
    desktopLyricsWindow.setBounds(recoverDesktopLyricsBounds(desktopLyricsWindow.getBounds())); saveDesktopLyricsBounds();
  });

  registerMainCapability('workshop:active', (_event, active) => {
    if (active === true) workshopExit = null;
    workshopActive = active === true;
  });
  registerMainCapability('settings:snapshotRead', () => appSettingsSnapshot().read());
  registerMainCapability('recommend:externalCancel', () => {
    externalRecommendationGeneration += 1; externalRecommendationJob?.abort(); externalRecommendationJob = null;
    return { ok: true };
  });
  registerMainCapability('recommend:external', async (_event, request) => {
    externalRecommendationJob?.abort();
    const generation = ++externalRecommendationGeneration;
    const controller = new AbortController(); externalRecommendationJob = controller;
    try {
      const result = await requestRecommendations(request, { signal: controller.signal });
      return generation === externalRecommendationGeneration ? { ok: true, ...result } : { ok: false, canceled: true };
    } catch (error) {
      return { ok: false, canceled: controller.signal.aborted || generation !== externalRecommendationGeneration, error: controller.signal.aborted ? '外部推荐请求已取消' : error.message };
    } finally { if (externalRecommendationJob === controller) externalRecommendationJob = null; }
  });
  registerMainCapability('settings:snapshotWrite', (_event, data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('设置快照无效');
    return appSettingsSnapshot().write(data);
  });
  registerMainCapability('runtime:diagnostics', async () => {
    const metrics = app.getAppMetrics().map((entry) => ({ pid: entry.pid, type: entry.type, cpuPercent: entry.cpu?.percentCPUUsage || 0, workingSetKiB: entry.memory?.workingSetSize || 0, peakWorkingSetKiB: entry.memory?.peakWorkingSetSize || 0, idleWakeupsPerSecond: entry.cpu?.idleWakeupsPerSecond || 0 }));
    return { measuredAt: Date.now(), main: await process.getProcessMemoryInfo(), processes: metrics, memoryUnits: 'KiB', pendingStreams: activeStreamOperations.size, pendingNetworkTasks: networkTasks.pending, pendingMatchTasks: matchTasks.pending, pendingLibraryImports: libraryImports.pending, pendingCacheWrites: cacheMutationJobs.online.size + cacheMutationJobs.offline.size, pendingAudioDownloads: audioDownloadJobs.size, pendingRecommendations: externalRecommendationJob ? 1 : 0 };
  });
  roomPermission = require('./room-permission')(session.defaultSession, () => mainWindow, pathToFileURL(path.join(__dirname, 'index.html')).href);
  registerMainCapability('room:mic', (event, active) => roomPermission.arm(event.sender, active === true));
  registerMainCapability('app:launchContext', () => ({ showWelcome: !diagnosticRun && process.env.RIPPLE_SKIP_GUIDE !== '1' }));
  registerMainCapability('audio:localRead', async (_event, request) => {
    const id = String(request?.id || '');
    const allowed = localAudioPaths.get(id);
    if (!allowed || typeof request?.path !== 'string' || path.resolve(request.path).toLowerCase() !== allowed.toLowerCase()) return { ok: false, error: '该文件尚未由曲库授权导入' };
    const handle = await fs.promises.open(allowed, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size <= 0 || stat.size > 40 * 1024 * 1024) return { ok: false, error: '本地预取限制为 40 MiB；此曲使用普通播放' };
      const bytes = Buffer.allocUnsafe(stat.size + 1);
      let at = 0;
      while (at < bytes.length) { const result = await handle.read(bytes, at, bytes.length - at, at); if (!result.bytesRead) break; at += result.bytesRead; }
      if (at !== stat.size) return { ok: false, error: '文件在读取时发生变化，请重新导入' };
      return { ok: true, bytes: new Uint8Array(bytes.subarray(0, at)) };
    } finally { await handle.close(); }
  });
  registerMainCapability('audio:loudnessGet', async (_event, id, fingerprint) => {
    safeId(id);
    const record = await readAppCache('offline', `loudness:${id}`);
    return record?.fingerprint === String(fingerprint || '') && record?.algorithm === 'k-weighted-gated-sample-peak-v1' ? record : null;
  });
  registerMainCapability('audio:loudnessSet', (_event, id, fingerprint, record) => {
    safeId(id);
    if (!localAudioPaths.has(id) || !record || record.algorithm !== 'k-weighted-gated-sample-peak-v1'
      || !['integratedLufs', 'peak', 'gainDb', 'duration', 'sampleRate'].every((key) => Number.isFinite(record[key]))
      || record.integratedLufs < -120 || record.integratedLufs > 20 || record.peak < 0 || record.peak > 16
      || record.gainDb < -24 || record.gainDb > 12 || record.duration <= 0 || record.duration > 900 || record.sampleRate < 8000 || record.sampleRate > 192000) throw new Error('响度测量结果无效');
    return writeAppCache('offline', `loudness:${id}`, { algorithm: record.algorithm, integratedLufs: record.integratedLufs, peak: record.peak, gainDb: record.gainDb, duration: record.duration, sampleRate: record.sampleRate, measuredAt: Date.now(), fingerprint: String(fingerprint || '').slice(0, 64) });
  });
  registerMainCapability('cache:protect', (_event, payload) => protectPlayingCache(payload));
  registerMainCapability('cache:delete', (_event, scope, key) => {
    if (!APP_CACHE_SCOPES[scope] || typeof key !== 'string' || key.length > 512) throw new Error('缓存键无效');
    return runCacheMutation(scope, () => appRecordCache(scope).delete(cacheRecordDigest(key)));
  });
  registerMainCapability('cache:manageStats', () => appCacheManager().stats());
  registerMainCapability('cache:manageClean', (_event, options) => cleanManagedCache(options && typeof options === 'object' ? options : {}));
  registerMainCapability('cache:undo', async (_event, token) => {
    const result = await appCacheManager().undo(token);
    for (const scope of ['online', 'offline']) disposeAppCacheIndexes(scope);
    musicServiceInstance?.disposeCaches?.(); musicServiceInstance = null; audioCacheIndex?.dispose(); audioCacheIndex = null;
    return { ...result, stats: await appCacheManager().stats() };
  });
  registerMainCapability('cache:audioGet', (_event, id) => cacheAudioGet(id));
  registerMainCapability('cache:audioSave', (_event, request) => runCacheMutation('online', () => cacheOnlineAudio(request)));
  registerMainCapability('cache:audioCancel', (_event, id) => { const job = audioDownloadJobs.get(String(id)); job?.controller.abort(); return { ok: Boolean(job) }; });
  registerMainCapability('library:lyrics', (_event, requests) => require('./lyric-library-core').readBatch(requests, {
    offline: key => appRecordCache('offline').get(cacheRecordDigest(key), { touch: false }),
    confirmed: id => appMatchStore().get(id),
    cached: key => buildMusicService().peekLyric(key)
  }));
  registerMainCapability('match:get', (_event, id) => appMatchStore().get(id));
  registerMainCapability('match:reset', async (event, id) => { safeId(id); advanceMatchTask(id, event.sender, { reason: 'reset' }); await appRecordCache('offline').delete(cacheRecordDigest(`local-match:${id}`)); return appMatchStore().reset(id); });
  registerMainCapability('match:cancel', (event, id) => { safeId(id); advanceMatchTask(id, event.sender, { reason: 'canceled' }); return { ok: true }; });
  registerMainCapability('match:candidates', async (event, request) => {
    const id = String(request?.id || ''); safeId(id);
    if (!localAudioPaths.has(id)) return { candidates: [], error: '请选择已导入的本地歌曲' };
    const { operationId, generation } = advanceMatchTask(id, event.sender);
    const query = String(request?.query || `${request?.title || ''} ${request?.artist || ''}`).slice(0, 240).trim();
    if (!query) return { candidates: [], error: '请输入歌名或歌手' };
    const reply = await matchTasks.run({ sender: event.sender, operationId, timeoutMs: 12000 }, async (signal) => {
      const result = await buildMusicService().search({ query, source: 'all' }, { signal });
      if (!matchTaskIsCurrent(id, generation, event.sender, signal)) return { candidates: [], canceled: true };
      const candidates = ['netease', 'qq', 'kugou'].flatMap((platform) => (result?.[platform] || []).slice(0, 8).map((item) => ({ ...item, platform, version: /live|现场/i.test(`${item.title} ${item.album}`) ? '现场版' : /remix|mix|伴奏|instrumental/i.test(`${item.title} ${item.album}`) ? '改编 / 伴奏' : '原始平台版本' }))).slice(0, 30);
      matchCandidateSets.set(id, new Map(candidates.map((item) => [`${item.platform}:${item.id}`, item])));
      return { candidates, errors: result?.errors || {}, checkedAt: Date.now() };
    });
    return { candidates: [], ...reply };
  });
  registerMainCapability('match:select', async (event, request) => {
    const id = String(request?.trackId || ''); safeId(id);
    if (!localAudioPaths.has(id)) return { ok: false, error: '请选择已导入的本地歌曲' };
    if (request?.pure === true) {
      const { operationId, generation } = advanceMatchTask(id, event.sender);
      const reply = await matchTasks.run({ sender: event.sender, operationId }, async (signal) => {
        const isCurrent = () => matchTaskIsCurrent(id, generation, event.sender, signal);
        const match = await appMatchStore().set(id, { pure: true }, { isCurrent });
        return isCurrent() ? { ok: true, match } : { ok: false, canceled: true };
      });
      return { ok: false, ...reply };
    }
    const candidate = matchCandidateSets.get(id)?.get(`${request?.platform}:${request?.songId}`);
    if (!candidate) return { ok: false, error: '候选已经过期，请重新查询' };
    const { operationId, generation } = advanceMatchTask(id, event.sender, { clearCandidates: false });
    const reply = await matchTasks.run({ sender: event.sender, operationId, timeoutMs: 22000 }, async (signal) => {
      const isCurrent = () => matchTaskIsCurrent(id, generation, event.sender, signal);
      const lyric = await buildMusicService().lyric(candidate, { signal });
      if (!isCurrent()) return { ok: false, canceled: true };
      let coverUrl = '';
      if (candidate.coverUrl) { const cover = await cacheOfflineCover(candidate.coverUrl, `confirmed:${id}:${candidate.platform}:${candidate.id}`, { signal }); coverUrl = cover?.url || ''; }
      if (!isCurrent()) return { ok: false, canceled: true };
      const match = await appMatchStore().set(id, { ...candidate, songId:candidate.id, lrc:lyric?.lrc, tlrc:lyric?.tlrc,
        ylrc:lyric?.ylrc, rlrc:lyric?.rlrc, coverUrl, coverSourceUrl:candidate.coverUrl, pure:Boolean(request?.pure) }, { isCurrent });
      return isCurrent() ? { ok: true, match, lyricError: lyric?.error || '' } : { ok: false, canceled: true };
    });
    return { ok: false, ...reply };
  });

  ipcMain.handle('settings:export', async (_event, payload) => {
    let serialized;
    try {
      serialized = serializeSettingsBackup(payload);
    } catch (error) {
      return settingsTransferFailure(error, '设置数据无法导出');
    }

    try {
      const date = new Date().toISOString().slice(0, 10);
      const result = await showSettingsSaveDialog({
        title: '导出 Ripple 设置',
        defaultPath: path.join(app.getPath('documents'), `Ripple-settings-${date}.json`),
        filters: [{ name: 'JSON 设置备份', extensions: ['json'] }],
        properties: ['createDirectory', 'showOverwriteConfirmation']
      });
      if (result.canceled || !result.filePath) return { ok: false, canceled: true };

      let target = path.resolve(result.filePath);
      if (path.extname(target).toLowerCase() !== '.json') target += '.json';
      await atomicWriteFile(target, serialized);
      return { ok: true, data: { fileName: path.basename(target) }, canceled: false };
    } catch (error) {
      return settingsTransferFailure(error, '设置备份写入失败，请检查目标位置权限或磁盘空间');
    }
  });

  ipcMain.handle('settings:import', async () => {
    try {
      const result = await showSettingsOpenDialog({
        title: '导入 Ripple 设置',
        properties: ['openFile'],
        filters: [{ name: 'JSON 设置备份', extensions: ['json'] }]
      });
      if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };

      const selected = result.filePaths[0];
      if (typeof selected !== 'string' || !path.isAbsolute(selected) || path.extname(selected).toLowerCase() !== '.json') {
        return { ok: false, error: '请选择有效的 JSON 设置备份', canceled: false };
      }
      const raw = await readSettingsBackupFile(path.resolve(selected));
      const data = parseSettingsBackup(raw);
      return { ok: true, data, canceled: false };
    } catch (error) {
      return settingsTransferFailure(error, '设置备份读取失败，请检查文件权限或内容');
    }
  });

  registerMainCapability('dialog:audio', (event, options = {}) => libraryImports.run(event.sender, options, async (signal) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '导入本地音乐',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '音频文件', extensions: [...AUDIO_EXTENSIONS].map((ext) => ext.slice(1)) },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled || signal.aborted) return [];
    const files = result.filePaths
      .filter((filePath) => AUDIO_EXTENSIONS.has(path.extname(filePath).toLowerCase()));
    return enrichTracks(files, signal);
  }));

  registerMainCapability('dialog:folder', (event, options = {}) => libraryImports.run(event.sender, options, async (signal) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '扫描音乐文件夹',
      properties: ['openDirectory']
    });
    if (result.canceled || !result.filePaths[0] || signal.aborted) return [];
    const files = await walkAudioFiles(result.filePaths[0], LIBRARY_IMPORT_LIMIT, signal);
    return enrichTracks(files, signal);
  }));

  // File.path was removed from the renderer-facing File object in modern
  // Electron. Resolve dropped files in preload with webUtils, then validate
  // every path again in the main process before reading metadata.
  registerMainCapability('library:importPaths', (event, inputPaths, options = {}) => libraryImports.run(event.sender, options, async (signal) => {
    const candidates = Array.isArray(inputPaths) ? inputPaths.slice(0, LIBRARY_IMPORT_LIMIT) : [];
    const files = [];
    const seen = new Set();
    for (const candidate of candidates) {
      signal.throwIfAborted();
      if (typeof candidate !== 'string' || !path.isAbsolute(candidate)) continue;
      const resolved = path.resolve(candidate);
      let stats;
      try {
        stats = await fs.promises.stat(resolved);
      } catch {
        continue;
      }
      if (stats.isDirectory()) {
        const nested = await walkAudioFiles(resolved, Math.max(0, LIBRARY_IMPORT_LIMIT - files.length), signal);
        for (const filePath of nested) {
          if (!seen.has(filePath)) {
            seen.add(filePath);
            files.push(filePath);
          }
        }
      } else if (stats.isFile() && AUDIO_EXTENSIONS.has(path.extname(resolved).toLowerCase()) && !seen.has(resolved)) {
        seen.add(resolved);
        files.push(resolved);
      }
      if (files.length >= LIBRARY_IMPORT_LIMIT) break;
    }
    return enrichTracks(files, signal);
  }));
  registerMainCapability('library:importCancel', (event, operationId) => libraryImports.cancel(event.sender, operationId));

  ipcMain.handle('library:read', async (_event, source) => {
    const result = await appLibraryStore().read(source);
    if (result.found) { try { const parsed = JSON.parse(result.raw); rememberLocalTracks(Array.isArray(parsed) ? parsed : parsed.tracks || []); } catch {} }
    return result;
  });

  ipcMain.handle('library:write', (_event, payload) => appLibraryStore().write(payload));

  ipcMain.handle('dialog:wallpaper', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择自定义壁纸',
      properties: ['openFile'],
      filters: [
        { name: '图片与视频', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp', 'mp4', 'webm', 'm4v', 'mov'] },
        { name: '图片', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'] },
        { name: '视频', extensions: ['mp4', 'webm', 'm4v', 'mov'] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) return null;
    try {
      const source = result.filePaths[0];
      const extension = path.extname(source).toLowerCase();
      if (!WALLPAPER_IMAGE_EXTENSIONS.has(extension) && !WALLPAPER_VIDEO_EXTENSIONS.has(extension)) return null;
      const destination = path.join(app.getPath('userData'), `custom-wallpaper${extension}`);
      fs.copyFileSync(source, destination);
      const descriptor = wallpaperDescriptor(destination);
      descriptor.url += `?v=${Date.now()}`;
      return descriptor;
    } catch {
      return null;
    }
  });

  ipcMain.handle('window:action', async (_event, action) => {
    if (!mainWindow) return;
    if (action === 'minimize') {
      const win=mainWindow;
      if(companionExits.has(win)||win.isMinimized()||!win.isVisible())return;
      await animateWindowExit(win,'minimize');
      if(!closingWindows.has(win)&&!win.isDestroyed()&&win.isVisible())win.minimize();
    }
    if (action === 'maximize') {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    }
    if (action === 'close') mainWindow.close();
    if (action === 'focus') focusMainWindow();
  });

  ipcMain.handle('desktopLyrics:toggle', async (_event, force) => {
    const lyricWindow = await createDesktopLyricsWindow();
    const shouldShow = typeof force === 'boolean' ? force : !lyricWindow.isVisible();
    if (shouldShow) lyricWindow.showInactive();
    else {await animateWindowExit(lyricWindow);if(!lyricWindow.isDestroyed())lyricWindow.hide();}
    emitDesktopLyricsStatus();
    return desktopLyricsStatus();
  });

  ipcMain.handle('desktopLyrics:update', (_event, payload) => {
    desktopLyricsPayload = payload && typeof payload === 'object' ? payload : {};
    desktopLyricsWindow?.webContents.send('desktopLyrics:update', {...desktopLyricsPayload,surface:desktopLyricsSurface,tools:desktopLyricsTools});
    return desktopLyricsStatus();
  });

  ipcMain.handle('desktopLyrics:lock', (_event, force) => {
    applyDesktopLyricsLock(typeof force === 'boolean' ? force : !desktopLyricsLocked);
    saveDesktopLyricsBounds();
    return desktopLyricsStatus();
  });

  ipcMain.handle('desktopLyrics:options',async(event,options)=>{
    if(event.sender!==mainWindow?.webContents)return null;
    const store=desktopLyricsGeometry();
    const prior=(await store.read()).data;
    const active=desktopLyricsWindow&&!desktopLyricsWindow.isDestroyed();
    if(!active){
      desktopLyricsSurface=prior.surface==='panel'?'panel':'clear';
      desktopLyricsTools=prior.tools!==false;
    }
    if(options){
      if(['clear','panel'].includes(options.surface))desktopLyricsSurface=options.surface;
      if(typeof options.tools==='boolean')desktopLyricsTools=options.tools;
      if(active){
        desktopLyricsWindow.webContents.send('desktopLyrics:update',{...desktopLyricsPayload,surface:desktopLyricsSurface,tools:desktopLyricsTools});
        syncDesktopLyricsHotspot();
        emitDesktopLyricsStatus();
        saveDesktopLyricsBounds();
      }else await store.write({...prior,surface:desktopLyricsSurface,tools:desktopLyricsTools});
    }
    return desktopLyricsStatus();
  });
  ipcMain.handle('desktopLyrics:status', () => desktopLyricsStatus());

  ipcMain.on('desktopLyrics:hotspotBounds',(event,box)=>{
    if(!desktopLyricsWindow||desktopLyricsWindow.isDestroyed()||event.sender!==desktopLyricsWindow.webContents||!box)return;
    const {right,top,width,height}=box;
    if(![right,top,width,height].every(Number.isFinite)||right<0||right>64||top<0||top>36
      ||width<32||width>240||height<30||height>64)return;
    desktopLyricsHotspotBounds={right,top,width,height};
  });

  ipcMain.handle('desktopLyrics:control', async (event, action) => {
    if (!desktopLyricsWindow || desktopLyricsWindow.isDestroyed()
      || event.sender !== desktopLyricsWindow.webContents) {
      return { ...desktopLyricsStatus(), error: '桌面歌词控制来源无效' };
    }
    if(action==='surface'){desktopLyricsSurface=desktopLyricsSurface==='clear'?'panel':'clear';saveDesktopLyricsBounds();desktopLyricsWindow.webContents.send('desktopLyrics:update',{...desktopLyricsPayload,surface:desktopLyricsSurface,tools:desktopLyricsTools});emitDesktopLyricsStatus();return desktopLyricsStatus();}
    if (action === 'close') {
      const win=desktopLyricsWindow;await animateWindowExit(win);if(win&&!win.isDestroyed())win.hide();
      emitDesktopLyricsStatus();
      return desktopLyricsStatus();
    }
    if (action === 'lock' || action === 'unlock') {
      applyDesktopLyricsLock(action==='lock');
      saveDesktopLyricsBounds();
      return desktopLyricsStatus();
    }
    if (action === 'resize' && desktopLyricsWindow && !desktopLyricsWindow.isDestroyed()) {
      const workArea = screen.getDisplayMatching(desktopLyricsWindow.getBounds()).workArea;
      const bounds = desktopLyricsWindow.getBounds();
      const presets = [
        { width: Math.min(720, workArea.width - 60), height: 150 },
        { width: Math.min(980, workArea.width - 50), height: 190 },
        { width: Math.min(1240, workArea.width - 40), height: 250 }
      ];
      const currentIndex = presets.findIndex((preset) =>
        Math.abs(preset.width - bounds.width) < 32 && Math.abs(preset.height - bounds.height) < 28);
      const next = presets[(currentIndex + 1 + presets.length) % presets.length];
      desktopLyricsWindow.setBounds({
        width: next.width,
        height: next.height,
        x: Math.max(workArea.x, Math.min(bounds.x, workArea.x + workArea.width - next.width)),
        y: Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - next.height))
      }, true);
      return desktopLyricsStatus();
    }
    if (['play', 'previous', 'next', 'fontUp', 'fontDown'].includes(action)) {
      mainWindow?.webContents.send('desktopLyrics:command', action);
    }
    return desktopLyricsStatus();
  });

  ipcMain.handle('external:open', async (_event, url) => {
    const allowed = Object.values(PLATFORM_CONFIGS).map((config) => config.url);
    if (allowed.some((prefix) => url.startsWith(prefix))) await shell.openExternal(url);
  });

  registerMainCapability('net:search', (event, query, options = {}) => networkTasks.run({
    sender: event.sender, operationId: options?.operationId || query?.operationId || '', kind: 'search', timeoutMs: 12000
  }, (signal) => buildMusicService().search(query, { signal })));
  const mediaControls = require('./services/music/windows-media').createWindowsMedia();
  registerMainCapability('catalog:players', (_event,action,id) => mediaControls.request(action,id));
  registerMainCapability('catalog:status', () => getSourceHub().status());
  registerMainCapability('catalog:configure', async (_event, input) => {
    try { return await getSourceHub().configure(input); }
    catch(error){ return { ok:false, error:error?.name==='MusicError' ? error.message : '音源连接失败，请重试' }; }
  });
  registerMainCapability('catalog:disconnect', async (_event, platform, id) => {
    try { return await getSourceHub().disconnect(platform,id); }
    catch(error){ return { ok:false, error:error?.name==='MusicError' ? error.message : '无法更新音源连接' }; }
  });
  registerMainCapability('catalog:pin', (_event, platform, id) => getSourceHub().pin(platform,id));
  registerMainCapability('catalog:portal', async (_event, name, term) => {
    const url=SourceCatalog.destination(name,term);
    if(!url)return false;
    await shell.openExternal(url);
    return true;
  });
  registerMainCapability('catalog:origin', async (_event, platform, id) => {
    const url=getSourceHub().origin(platform,id);
    if(!url)return false;
    await shell.openExternal(url);
    return true;
  });
  registerMainCapability('navidrome:status', () => getNavidromeSource().status());
  registerMainCapability('navidrome:connect', (_event, profile) => getNavidromeSource().connect(profile));
  registerMainCapability('navidrome:cancel', () => getNavidromeSource().cancelPending());
  registerMainCapability('navidrome:disconnect', () => getNavidromeSource().disconnect());
  registerMainCapability('net:streamAlternates', (event, track, options = {}) => networkTasks.run({
    sender: event.sender, operationId: options?.operationId, timeoutMs: 12000
  }, (signal) => buildMusicService().findStreamAlternates(track, { signal })));
  registerMainCapability('net:taskCancel', (event, operationId) => ({
    ok: networkTasks.cancel(operationId, event.sender, 'canceled')
  }));

  ipcMain.handle('net:stream', async (event, request) => {
    const envelope = request && typeof request === 'object' && request.payload
      ? request
      : { payload: request, operationId: '' };
    const operationId = normalizeStreamOperationId(envelope.operationId) || `legacy-${crypto.randomUUID()}`;
    const preflight = operationId.startsWith('warm-stream:');
    const checkingDuration = operationId.startsWith('duration:');
    const owner = activeStreamOperations.get(operationId);
    if (owner && owner.sender !== event.sender) {
      return { operationId, error: '取流任务属于另一个窗口', code: 'PERMISSION_DENIED', retryable: false };
    }
    if (preflight) {
      for (const [id, pending] of activeStreamOperations) {
        if (pending.sender === event.sender && id.startsWith('warm-stream:')) abortStreamOperation(id, 'superseded', event.sender);
      }
    }
    // Reusing an id must never leave the older task alive behind the new one.
    abortStreamOperation(operationId, 'superseded');
    const controller = new AbortController();
    const record = {
      controller,
      sender: event.sender,
      reason: '',
      timer: 0,
      onSenderDestroyed: null
    };
    activeStreamOperations.set(operationId, record);
    record.onSenderDestroyed = () => abortStreamOperation(operationId, 'shutdown', event.sender);
    event.sender.once('destroyed', record.onSenderDestroyed);
    record.timer = setTimeout(() => abortStreamOperation(operationId, 'timeout', event.sender), preflight ? 4500 : checkingDuration ? 8500 : STREAM_OPERATION_TIMEOUT_MS);
    const onStage = (stage) => {
      if (preflight || checkingDuration || activeStreamOperations.get(operationId) !== record || controller.signal.aborted || event.sender.isDestroyed()) return;
      event.sender.send('net:streamProgress', { operationId, stage });
    };
    try {
      const result = await buildMusicService().stream(envelope.payload, {
        operationId,
        preflight:preflight||checkingDuration,
        signal: controller.signal,
        onStage
      });
      if (record.reason || controller.signal.aborted) {
        return {
          operationId,
          error: record.reason === 'timeout' ? '获取音源超时，请检查网络后重试' : '获取音源已取消',
          timedOut: record.reason === 'timeout',
          canceled: record.reason !== 'timeout',
          code: 'NETWORK_ERROR',
          retryable: true
        };
      }
      return { ...result, operationId };
    } catch (error) {
      if (record.reason || controller.signal.aborted || error?.name === 'AbortError') {
        return {
          operationId,
          error: record.reason === 'timeout' ? '获取音源超时，请检查网络后重试' : '获取音源已取消',
          timedOut: record.reason === 'timeout',
          canceled: record.reason !== 'timeout',
          code: 'NETWORK_ERROR',
          retryable: true
        };
      }
      return {
        operationId,
        error: redactSecrets(error?.message || '未能获取播放地址'),
        code: 'NETWORK_ERROR',
        retryable: true
      };
    } finally {
      clearTimeout(record.timer);
      if (!event.sender.isDestroyed()) event.sender.removeListener('destroyed', record.onSenderDestroyed);
      if (activeStreamOperations.get(operationId) === record) activeStreamOperations.delete(operationId);
    }
  });

  ipcMain.handle('net:streamCancel', (event, operationId, reason = 'canceled') => ({
    ok: abortStreamOperation(
      normalizeStreamOperationId(operationId),
      ['timeout', 'superseded', 'shutdown'].includes(reason) ? reason : 'canceled',
      event.sender
    )
  }));

  registerMainCapability('net:lyric', (event, payload, options = {}) => networkTasks.run({
    sender: event.sender, operationId: options?.operationId || payload?.operationId || '', kind: 'lyric', timeoutMs: 12000
  }, (signal) => buildMusicService().lyric(payload, { signal, force: Boolean(options?.force || payload?.force) })));

  ipcMain.handle('net:detail', (_event, payload) => buildMusicService().detail(payload));

  ipcMain.handle('net:cover', (_event, url) => runCacheMutation('online', () => buildMusicService().cover(url)));

  ipcMain.handle('cache:get', (_event, scope, key) => readAppCache(scope, key));

  ipcMain.handle('cache:set', (_event, scope, key, value) => writeAppCache(scope, key, value));

  ipcMain.handle('cache:stats', () => appCacheStats());

  ipcMain.handle('cache:clear', (_event, scope) => clearAppCache(scope));

  ipcMain.handle('cache:offlineCover', (_event, url, key) => cacheOfflineCover(url, key));

  ipcMain.handle('media:artwork', (_event, url) => mediaArtworkDataUrl(url));

  ipcMain.handle('net:myPlaylists', () => buildMusicService().myPlaylists());

  registerMainCapability('net:playlistTracks', (event, payload, options = {}) => networkTasks.run({
    sender: event.sender, operationId: options?.operationId || payload?.operationId || '', kind: 'playlist', timeoutMs: 12000
  }, (signal) => buildMusicService().playlistTracks(payload, { signal })));

  ipcMain.handle('open:page', (_event, url) => {
    const platform = platformFromUrl(url);
    return platform ? openPlatformWindow(platform, url) : false;
  });

  ipcMain.handle('platform:open', (_event, platform) => openPlatformWindow(platform));

  ipcMain.handle('auth:start', (_event, platform) => buildAuthSessionManager().start(platform));
  ipcMain.handle('qq:qrStart',()=>qqNative().start().catch(error=>({error:error.message})));
  ipcMain.handle('qq:qrCheck',async()=>{const result=await qqNative().check().catch(error=>({code:800,message:error.message}));if(result.code===803)await buildAuthSessionManager().verify('qq','native-qr');return result;});
  ipcMain.handle('qq:qrCancel',()=>qqNative().cancel());

  ipcMain.handle('auth:status', () => buildAuthSessionManager().status());

  ipcMain.handle('auth:check', (_event, platform) => buildAuthSessionManager().verify(platform, 'user-check'));

  ipcMain.handle('auth:repair', (_event, platform) => buildAuthSessionManager().repair(platform));

  ipcMain.handle('auth:close', (_event, platform) => buildAuthSessionManager().close(platform));

  ipcMain.handle('auth:logout', async (_event, platform) => {
    if(platform==='qq')await qqNative().logout();
    const result = await buildAuthSessionManager().logout(platform);
    // QQ musickey 等短期凭证保存在 Provider 实例内；退出后必须销毁实例，
    // 防止重新登录时错误沿用上一个账号的内存凭证。
    musicServiceInstance?.invalidatePlatform?.(platform);
    return result;
  });

  ipcMain.handle('interfaceRendering:read', event => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame) return null;
    return interfaceRendering();
  });
  ipcMain.handle('interfaceRendering:save', async (event, value) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame || typeof value !== 'boolean') return null;
    await atomicWriteFile(interfaceRenderingPath, JSON.stringify({cpuPainting:value}));
    savedCpuPainting = value;
    return interfaceRendering();
  });
  ipcMain.handle('appearance:save', async (_event, preference) => {
    if (!['light','dark','system'].includes(preference)) return false;
    await atomicWriteFile(path.join(app.getPath('userData'),'appearance.json'),JSON.stringify({themePreference:preference}));
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setBackgroundColor(initialAppearanceBackground());
    return true;
  });

  ipcMain.handle('wallpaperEngine:status', async () => {
    const executable = detectWallpaperEngineExecutable(await steamAppsFolders());
    return { installed: Boolean(executable), executable, name: executable ? path.basename(executable) : '' };
  });

  ipcMain.handle('wallpaperEngine:choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '选择 Wallpaper Engine 程序',
      properties: ['openFile'],
      filters: [{ name: 'Wallpaper Engine', extensions: ['exe'] }]
    });
    if (result.canceled || !result.filePaths[0]) return { installed: false };
    const executable = result.filePaths[0];
    if (!/^wallpaper(32|64)\.exe$/i.test(path.basename(executable))) {
      return { installed: false, error: '请选择 wallpaper32.exe 或 wallpaper64.exe' };
    }
    writeWallpaperEngineConfig(executable);
    return { installed: true, executable, name: path.basename(executable) };
  });

  ipcMain.handle('wallpaperEngine:command', async (_event, action) => {
    return { ok: false, action, error: 'Ripple 内嵌模式不会启动或控制 Wallpaper Engine' };
  });

  ipcMain.handle('wallpaperEngine:current', async () => {
    return { ok: false, error: '内嵌模式请直接从 Ripple 壁纸库选择，不读取或启动 Wallpaper Engine' };
  });

  ipcMain.handle('wallpaperEngine:library', async () => {
    const folders=await steamAppsFolders();
    const executable = detectWallpaperEngineExecutable(folders);
    const projects = await discoverWallpaperEngineProjects(folders,executable);
    return { installed: Boolean(executable), available: projects.length > 0, executable, projects };
  });

  ipcMain.handle('wallpaperEngine:activate', async (_event, projectPath) => {
    const resolved = path.resolve(String(projectPath || ''));
    if (path.basename(resolved).toLowerCase() !== 'project.json' || !existingFile(resolved)) {
      return { ok: false, error: 'Wallpaper 项目已经移动或不可用' };
    }
    const descriptor = prepareEmbeddedWallpaper(resolveWallpaperProject(resolved));
    if (!descriptor?.ok || !descriptor?.url) return { ok: false, error: descriptor?.error || '这个项目无法在 Ripple 内嵌运行' };
    return { ok: true, embedded: true, descriptor };
  });

  ipcMain.handle('wallpaperEngine:interaction', (_event, enabled) => {
    const requested = Boolean(enabled);
    const active = setWallpaperInteraction(requested);
    return {
      ok: !requested || active,
      enabled: active,
      shortcut: 'Ctrl+Shift+W',
      error: requested && !active ? '无法注册返回快捷键，请关闭占用 Ctrl+Shift+W 的程序后重试' : ''
    };
  });

  ipcMain.handle('wallpaperEngine:browseProject', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: '读取 Wallpaper Engine 壁纸项目',
      properties: ['openFile'],
      filters: [
        { name: 'Wallpaper Engine 项目', extensions: ['json', 'html', 'htm', 'mp4', 'webm', 'jpg', 'jpeg', 'png', 'gif'] },
        { name: '所有文件', extensions: ['*'] }
      ]
    });
    if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
    const selected = result.filePaths[0];
    const descriptor = wallpaperDescriptor(selected);
    return prepareEmbeddedWallpaper(descriptor);
  });

  registerMainCapability('creative:capture', async event => {
    try {
      const area = await event.sender.executeJavaScript(`(()=>{if(!document.body.classList.contains('creative-capture'))return null;const y=Math.ceil(document.querySelector('.titlebar').getBoundingClientRect().bottom);return{x:0,y,width:innerWidth,height:innerHeight-y}})()`);
      if(!area||area.width<1||area.height<1||area.width>8192||area.height>8192)return {ok:false,error:'取景窗口暂不可用'};
      let image = await event.sender.capturePage(area);
      const source=image.getSize();if(source.width>1920||source.height>1920)image=image.resize({width:Math.round(source.width*Math.min(1920/source.width,1920/source.height)),height:Math.round(source.height*Math.min(1920/source.width,1920/source.height)),quality:'best'});
      if(image.isEmpty())return {ok:false,error:'未能取得场景画面，请重试'};
      return {ok:true,image:image.toDataURL(),...image.getSize(),sourceWidth:source.width,sourceHeight:source.height};
    } catch { return {ok:false,error:'场景取景失败，请重试'}; }
  });
  const creativeTransfers=CreativeFiles.createTransfers({chooseSave:showSettingsSaveDialog,chooseOpen:showSettingsOpenDialog,documents:()=>app.getPath('documents')});
  registerMainCapability('creative:save', (_event,request)=>creativeTransfers.save(request));
  registerMainCapability('creative:open', ()=>creativeTransfers.open());
  const creativeLibrary=createCreativeLibrary(path.join(app.getPath('userData'),'creative-works'));
  registerMainCapability('creative:library', (_event,request)=>creativeLibrary.request(request));

  createWindow();
  app.on('activate', () => {
    if (!closingApp && BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.argv.includes('--smoke')) return;
  if (process.platform !== 'darwin') app.quit();
});

async function walkAudioFiles(root, limit, signal) {
  const found = [];
  const pending = [root];
  let directoryCursor = 0;
  let scannedDirectories = 0;
  while (directoryCursor < pending.length && found.length < limit) {
    signal?.throwIfAborted();
    const current = pending[directoryCursor];
    directoryCursor += 1;
    let entries = [];
    try {
      entries = await fs.promises.readdir(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      signal?.throwIfAborted();
      const fullPath = path.join(current, entry.name);
      if (entry.isDirectory()) pending.push(fullPath);
      else if (AUDIO_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) found.push(fullPath);
      if (found.length >= limit) break;
    }
    scannedDirectories += 1;
    if (scannedDirectories % 24 === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
  return found;
}

function toBasicTrack(filePath) {
  const ext = path.extname(filePath);
  const base = path.basename(filePath, ext).replace(/^\d{1,3}[.、_\-\s]+/, '').trim();
  const pieces = base.split(/\s+(?:-|–|—)\s+/).map((part) => part.trim()).filter(Boolean);
  const looksLikeArtistFirst = pieces.length > 1 && pieces[0].length <= 48;
  const title = looksLikeArtistFirst ? pieces.slice(1).join(' — ') : base;
  const artist = looksLikeArtistFirst ? pieces[0] : '本地音乐';
  return {
    id: Buffer.from(filePath).toString('base64url'),
    title,
    artist,
    album: path.basename(path.dirname(filePath)),
    path: filePath,
    url: pathToFileURL(filePath).href,
    recognition: { source: looksLikeArtistFirst ? 'filename' : 'fallback', confidence: looksLikeArtistFirst ? .58 : .24 }
  };
}

async function enrichTracks(filePaths, signal) {
  signal?.throwIfAborted();
  const results = new Array(filePaths.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(6, filePaths.length) }, async () => {
    while (cursor < filePaths.length) {
      signal?.throwIfAborted();
      const index = cursor;
      cursor += 1;
      results[index] = await toTrackWithMetadata(filePaths[index], signal);
    }
  });
  await Promise.all(workers);
  signal?.throwIfAborted();
  rememberLocalTracks(results.filter(Boolean));
  await appLibraryStore().flushIdentities().catch(() => {});
  return results;
}

async function toTrackWithMetadata(filePath, signal) {
  const track = toBasicTrack(filePath);
  try { Object.assign(track, await appLibraryStore().identify(filePath)); } catch {}
  try {
    metadataModulePromise ||= import('music-metadata');
    signal?.throwIfAborted();
    const { parseFile, parseFromTokenizer } = await metadataModulePromise;
    let metadata;
    if (signal) {
      // Keep random file access, while closing its tokenizer on cancellation.
      // strtok3 is the existing music-metadata dependency, not a new package.
      const tokenizer = await (await import('strtok3')).fromFile(filePath);
      const abort = () => { void tokenizer.close().catch(() => {}); };
      signal.addEventListener('abort', abort, { once: true });
      try { signal.throwIfAborted(); metadata = await parseFromTokenizer(tokenizer, { duration: true, skipCovers: false }); }
      finally { signal.removeEventListener('abort', abort); await tokenizer.close().catch(() => {}); }
    } else metadata = await parseFile(filePath, { duration: true, skipCovers: false });
    signal?.throwIfAborted();
    const common = metadata.common || {};
    const rg = common.replaygain_track_gain;
    const gainDb = Number(rg?.dB ?? (Number(common.replaygain_track_gain_ratio) > 0 ? 20 * Math.log10(common.replaygain_track_gain_ratio) : NaN));
    const peak = Number(common.replaygain_track_peak?.ratio ?? common.replaygain_track_peak_ratio);
    if (Number.isFinite(gainDb) && gainDb >= -24 && gainDb <= 12) track.replayGain = { gainDb, peak: Number.isFinite(peak) && peak >= 0 && peak <= 16 ? peak : 0, source: 'ReplayGain', albumGainDb: Number.isFinite(common.replaygain_album_gain?.dB) ? common.replaygain_album_gain.dB : undefined };
    track.title = common.title?.trim() || track.title;
    track.artist = common.artist?.trim() || common.albumartist?.trim() || track.artist;
    track.album = common.album?.trim() || track.album;
    track.duration = Number.isFinite(metadata.format?.duration) ? metadata.format.duration : undefined;
    track.year = common.year || undefined;
    track.genre = Array.isArray(common.genre) ? common.genre.slice(0, 3) : [];
    track.bpm = Number.isFinite(Number(common.bpm)) ? Math.round(Number(common.bpm)) : undefined;
    track.musicalKey = String(common.key || '').trim() || undefined;
    track.composers = Array.isArray(common.composer) ? common.composer.slice(0, 4) : [];
    track.codec = String(metadata.format?.codec || metadata.format?.container || '').trim() || undefined;
    track.sampleRate = Number.isFinite(metadata.format?.sampleRate) ? metadata.format.sampleRate : undefined;
    const tagSignals = [common.title, common.artist || common.albumartist, common.album].filter((value) => String(value || '').trim()).length;
    track.recognition = {
      source: 'embedded-tags',
      confidence: Math.min(.99, .62 + tagSignals * .1 + (track.genre.length ? .04 : 0) + (track.duration ? .03 : 0))
    };
    if (common.picture?.[0]?.data?.length && common.picture[0].data.length <= 5 * 1024 * 1024) {
      track.coverUrl = await cacheCover(track.id, common.picture[0]);
    }
  } catch {
    // Unsupported or malformed tags fall back to the filename-derived metadata.
  }
  return track;
}

async function cacheCover(trackId, picture) {
  return runCacheMutation('offline', async () => {
    try {
      const key = cacheRecordDigest(trackId);
      const store = appOfflineCoverCache();
      const existing = store.findExisting(key);
      if (existing) return pathToFileURL(existing).href;
      if (!offlineCoverWrites.has(key)) {
        const write = store.save(key, picture.data, String(picture.format || 'image/jpeg'));
        offlineCoverWrites.set(key, write);
        const release = () => {
          if (offlineCoverWrites.get(key) === write) offlineCoverWrites.delete(key);
        };
        void write.then(release, release);
      }
      const coverPath = await offlineCoverWrites.get(key);
      return pathToFileURL(coverPath).href;
    } catch {
      return undefined;
    }
  });
}

/* ---------- stream:// 流媒体代理 ---------- */

// 渲染层 audio 元素通过 stream:// 加载远程音源。代理透传 Range、平台所需
// Referer/User-Agent 与本人账号 Cookie，跟随重定向并按流式转发（不整首入内存）。
// 远程 401/403 过期时由渲染层 audio error 监听只触发一次音源刷新，防止无限重试。
async function handleStreamProxy(request) {
  if (request.url.startsWith('stream://catalog/')) return getSourceHub().proxy(request);
  if (request.url.startsWith('stream://navidrome/')) return getNavidromeSource().proxy(request);
  const prefix = 'stream://audio/';
  const encodedPrefix = 'stream://audio/v2/';
  if (!request.url.startsWith(prefix)) return new Response('bad request', { status: 400 });
  let target;
  try {
    target = request.url.startsWith(encodedPrefix)
      ? Buffer.from(request.url.slice(encodedPrefix.length), 'base64url').toString('utf8')
      : decodeURIComponent(request.url.slice(prefix.length));
    if (!/^https?:\/\//.test(target)) throw new Error('invalid target');
  } catch {
    return new Response('bad target', { status: 400 });
  }
  const music = buildMusicService();
  const fixtureBase = diagnosticFixtureBase();
  if (!music.helpers.allowedMediaHost(target) && !(fixtureBase && target.startsWith(fixtureBase))) {
    return new Response('host not allowed', { status: 403 });
  }
  const headers = { 'User-Agent': DESKTOP_UA, Referer: music.helpers.refererFor(target) };
  const range = request.headers.get('range');
  if (range) headers.Range = range;
  try {
    const platform = platformFromUrl(target);
    // Provider 在返回前已经用 Node/Undici + Range 验证过签名媒体 URL。
    // 这里必须先使用同一种裸媒体请求；给 QQ/网易云 CDN 地址强行附加
    // 登录 Cookie 会使有效签名被 CDN 判为 403，Electron 默认 net 会话也
    // 不是各平台的 persist: 分区。只有裸请求被拒绝时才回退平台会话。
    const fetchOptions = {
      headers,
      redirect: 'follow',
      signal: AbortSignal.timeout(15000)
    };
    let upstream = await global.fetch(target, fetchOptions);
    if (process.env.RIPPLE_PROXY_DEBUG === '1') {
      logSafe(`[stream-proxy] ${platform || 'unknown'} host=${new URL(target).hostname} direct=${upstream.status} finalHost=${new URL(upstream.url || target).hostname}`);
    }
    const accessRejected = [401, 403].includes(upstream.status);
    if (accessRejected) musicServiceInstance?.invalidateStreamUrl(target);
    if (accessRejected && platform) {
      try { await upstream.body?.cancel(); } catch { /* 响应已结束 */ }
      const partition = PLATFORM_PARTITIONS[platform];
      const platformSession = partition ? session.fromPartition(partition) : null;
      if (platformSession) {
        upstream = await platformSession.fetch(target, {
          ...fetchOptions,
          credentials: 'include',
          signal: AbortSignal.timeout(15000)
        });
        if (process.env.RIPPLE_PROXY_DEBUG === '1') {
          logSafe(`[stream-proxy] ${platform} session=${upstream.status} finalHost=${new URL(upstream.url || target).hostname}`);
        }
      }
    }
    const responseHeaders = { 'Access-Control-Allow-Origin': '*' };
    for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control']) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders[name] = value;
    }
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  } catch (error) {
    // 错误文本先脱敏，避免 Cookie / token / 完整媒体 URL 进入日志与渲染层
    return new Response(redactSecrets(String(error?.message || error)), { status: 502 });
  }
}

async function cookieHeaderFor(platform, url) {
  const partition = PLATFORM_PARTITIONS[platform];
  if (!partition) return '';
  const cookies = await session.fromPartition(partition).cookies.get({});
  const host = new URL(url).hostname;
  return cookies
    .filter((cookie) => {
      const domain = String(cookie.domain || '').replace(/^\./, '');
      return domain && (host === domain || host.endsWith(`.${domain}`));
    })
    .map((cookie) => `${cookie.name}=${cookie.value}`)
    .join('; ');
}

/* ---------- QQ 官方网页抓取兜底（注入服务层使用） ---------- */

async function scrapeQQPlaylists(uin) {
  const scrapeWindow = new BrowserWindow({
    show: false,
    width: 1180,
    height: 820,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      partition: PLATFORM_PARTITIONS.qq
    }
  });
  try {
    scrapeWindow.webContents.setUserAgent(currentDesktopUserAgent());
    await scrapeWindow.loadURL(`https://y.qq.com/n/ryqq_v2/profile/create?uin=${encodeURIComponent(uin)}`);
    await new Promise((resolve) => setTimeout(resolve, 3600));
    if (process.env.RIPPLE_SMOKE_DEBUG === '1') {
      const debug = await scrapeWindow.webContents.executeJavaScript(`({
        url: location.href,
        title: document.title,
        text: (document.body?.innerText || '').slice(0, 800),
        playlistLinks: document.querySelectorAll('a[href*="/playlist/"]').length
      })`, true);
      logSafe(`[SMOKE-DEBUG] qq-profile ${JSON.stringify(debug)}`);
    }
    return await scrapeWindow.webContents.executeJavaScript(`(() => {
      const rows = [];
      const seen = new Set();
      const links = [...document.querySelectorAll('a[href*="/playlist/"], a[href*="/profile/like"], [data-dirid], [data-dir-id], [data-tid]')];
      for (const link of links) {
        const match = String(link.href || '').match(/\\/playlist\\/(\\d+)/);
        const dirId = String(link.dataset?.dirid || link.dataset?.dirId || link.getAttribute?.('data-dir-id') || '').replace(/\\D/g, '');
        const tid = String(link.dataset?.tid || link.getAttribute?.('data-tid') || '').replace(/\\D/g, '');
        const isLikedLink = /\\/profile\\/like/i.test(String(link.href || ''));
        const id = match?.[1] || tid || dirId || (isLikedLink ? '201' : '');
        if (!id) continue;
        const card = link.closest('li, .playlist__item, .mod_playlist, .playlist_list__item') || link.parentElement;
        const titleNode = card?.querySelector('.playlist__title, .playlist_list__title, h4, h3') || link;
        const image = card?.querySelector('img');
        const meta = card?.querySelector('.playlist__other, .playlist_list__other, .playlist__number');
        const name = String(titleNode?.textContent || image?.alt || link.title || (isLikedLink ? '我喜欢' : '')).trim();
        if (!name) continue;
        const liked = isLikedLink || /喜欢|我喜欢/.test(name) || dirId === '201';
        const seenKey = liked ? 'liked' : id;
        if (seen.has(seenKey)) continue;
        const countMatch = String(meta?.textContent || '').match(/([\\d.]+)\\s*万?\\s*首/);
        rows.push({
          id,
          tid,
          dirId: dirId || (liked ? '201' : ''),
          name,
          count: countMatch ? Math.round(Number(countMatch[1]) * (/万/.test(countMatch[0]) ? 10000 : 1)) : 0,
          cover: image?.currentSrc || image?.src || image?.dataset?.src || '',
          special: liked ? 'liked' : '',
          pageUrl: link.href || (liked ? 'https://y.qq.com/n/ryqq_v2/profile/like?uin=${encodeURIComponent(uin)}' : '')
        });
        seen.add(seenKey);
      }
      return rows;
    })()`, true);
  } finally {
    if (!scrapeWindow.isDestroyed()) scrapeWindow.destroy();
  }
}

async function scrapeQQPlaylistTracks(payload) {
  const id = String(payload?.id || payload?.tid || payload?.dirId || '');
  const targetUrl = /^https:\/\/y\.qq\.com\//i.test(String(payload?.pageUrl || ''))
    ? String(payload.pageUrl)
    : payload?.special === 'liked'
      ? `https://y.qq.com/n/ryqq_v2/profile/like?uin=${encodeURIComponent(payload?.uin || '')}`
      : `https://y.qq.com/n/ryqq_v2/playlist/${encodeURIComponent(id)}`;
  const scrapeWindow = new BrowserWindow({
    show: false,
    width: 1220,
    height: 860,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
      partition: PLATFORM_PARTITIONS.qq
    }
  });
  try {
    scrapeWindow.webContents.setUserAgent(currentDesktopUserAgent());
    await scrapeWindow.loadURL(targetUrl);
    await new Promise((resolve) => setTimeout(resolve, 4200));
    if (process.env.RIPPLE_SMOKE_DEBUG === '1') {
      const debug = await scrapeWindow.webContents.executeJavaScript(`({
        url: location.href,
        title: document.title,
        text: (document.body?.innerText || '').replace(/\\s+/g, ' ').slice(0, 700),
        songLinks: document.querySelectorAll('a[href*="/songDetail/"]').length,
        scripts: document.scripts.length
      })`, true);
      logSafe(`[SMOKE-DEBUG] qq-playlist-page ${JSON.stringify(debug)}`);
    }
    return await scrapeWindow.webContents.executeJavaScript(`(() => {
      const seen = new Set();
      const links = [...document.querySelectorAll('a[href*="/songDetail/"]')];
      return links.map((link) => {
        const match = String(link.href || '').match(/\\/songDetail\\/([\\w-]+)/);
        if (!match || seen.has(match[1])) return null;
        seen.add(match[1]);
        const row = link.closest('li, tr, [class*="songlist__item"], [class*="songlist-item"]') || link.parentElement;
        const textOf = (selector) => {
          const node = row?.querySelector(selector);
          return (node?.getAttribute('title') || node?.textContent || '').trim();
        };
        const artists = [...(row?.querySelectorAll('[class*="singer"] a, [class*="artist"] a') || [])]
          .map((node) => (node.getAttribute('title') || node.textContent || '').trim()).filter(Boolean);
        const album = textOf('[class*="album"] a, [class*="album"]');
        return {
          platform: 'qq',
          id: match[1],
          title: link.getAttribute('title') || link.textContent.trim() || '未知歌曲',
          artist: artists.join('/') || textOf('[class*="singer"], [class*="artist"]') || '未知歌手',
          album,
          pageUrl: link.href
        };
      }).filter(Boolean).slice(0, 200);
    })()`, true);
  } finally {
    if (!scrapeWindow.isDestroyed()) scrapeWindow.destroy();
  }
}

/* ---------- 在线音乐 smoke 测试（npm start -- --smoke） ---------- */

async function runSmokeTests() {
  try {
    if (process.env.RIPPLE_SMOKE_FAST === '1') {
      const report = await require('./smoke-check').run();
      if (process.env.RIPPLE_SMOKE_REPORT) {
        await fs.promises.mkdir(path.dirname(process.env.RIPPLE_SMOKE_REPORT), { recursive: true });
        await fs.promises.writeFile(process.env.RIPPLE_SMOKE_REPORT, JSON.stringify(report, null, 2));
      }
      console.log(`[SMOKE] runtime ${report.ok ? 'PASS' : 'FAIL'}`);
      app.exit(report.ok ? 0 : 1); return;
    }
    const { runSmokeSuite } = require('./services/music/smoke-suite');
    const { createHttp } = require('./services/music/http');
    const service = buildMusicService();
    const http = createHttp({});
    const result = await runSmokeSuite(service, {
      http,
      query: process.env.RIPPLE_SMOKE_QUERY || '周杰伦',
    });
    app.exit(result.failed ? 1 : 0);
  } catch (error) {
    console.error(`[SMOKE] fatal ${redactSecrets(error?.stack || error)}`);
    app.exit(1);
  }
}
