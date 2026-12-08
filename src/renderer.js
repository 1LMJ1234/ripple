const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const audio = $('#audio');
const canvas = $('#visualizer');
let ctx = canvas.getContext('2d');
const monolithCanvas = $('#monolithVisualizer');
const cyberCanvas = $('#cyberVisualizer');
const rainCanvas = $('#rainVisualizer');
const cyberFrameCanvas = document.createElement('canvas');
const cyberFrameCtx = cyberFrameCanvas.getContext('2d', { alpha: true });
const cyberFrameClock = { next: 0, fps: 0, last: 0 };
const cyberRippleUniforms = new Float32Array(24);
const cyberBandUniforms = new Float32Array(8);
let cyberRenderer = null;
let rainRenderer = null;
let monolithRenderer = null;
let statusPulseAnimation = null;

function cyberRenderScale() {
  const scale = Math.min(window.devicePixelRatio || 1, currentProfile().dpr);
  return state.qualityLevel === 0 ? .72 : state.qualityLevel === 1 ? 1 : Math.min(scale * 1.08, 1.22);
}

function monolithRenderScale() {
  const scale = Math.min(window.devicePixelRatio || 1, currentProfile().dpr);
  return state.qualityLevel === 0 ? .72 : state.qualityLevel === 1 ? .96 : Math.min(scale, 1.18);
}

function ensureMonolithRenderer() {
  if (!monolithRenderer && monolithCanvas && window.MonolithAtriumRenderer) {
    monolithRenderer = new window.MonolithAtriumRenderer(monolithCanvas, { interactive: false });
    monolithRenderer.resize(state.viewportWidth, state.viewportHeight, monolithRenderScale());
  }
  return monolithRenderer;
}

function ensureCyberRenderer() {
  if (!cyberRenderer && cyberCanvas && window.CyberVoxelRenderer) {
    cyberRenderer = new window.CyberVoxelRenderer(cyberCanvas);
    cyberRenderer.resize(state.viewportWidth, state.viewportHeight, cyberRenderScale());
  }
  return cyberRenderer;
}

function ensureRainRenderer() {
  if (!rainRenderer && rainCanvas && window.RainGlassRenderer) {
    rainRenderer = new window.RainGlassRenderer(rainCanvas);
    const scale = Math.min(window.devicePixelRatio || 1, currentProfile().dpr, 1.15);
    rainRenderer.resize(state.viewportWidth, state.viewportHeight, scale);
  }
  return rainRenderer;
}

function makeStreamProxyUrl(rawUrl) {
  if (rawUrl?.startsWith('stream://navidrome/audio/')) return rawUrl;
  const bytes = new TextEncoder().encode(String(rawUrl || ''));
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `stream://audio/v2/${encoded}`;
}

function readJson(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function readNumber(key, fallback, min, max) {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

const MAX_LIBRARY_TRACKS = 5000;
const MAX_PLAY_QUEUE_TRACKS = MAX_LIBRARY_TRACKS;
const QUEUE_DRAWER_RENDER_LIMIT = 200;
const SETTINGS_BACKUP_EXCLUDED = /^(ripple-library|ripple-mine-cache|ripple-search-|ripple-current-track|ripple-recent-tracks|ripple-resume-positions|ripple-listening-habits|ripple-radio-(?:avoid|blocked)|ripple-private-listening|ripple-view-scroll|ripple-wallpaper(?:$|-)|ripple-last-startup-ms)/;

const storedLiked = readJson('ripple-liked', []);
const storedMine = readJson('ripple-mine-cache', null);
const storedSceneFavorites = readJson('ripple-scene-favorites', []);
const storedPlayQueue = readJson('ripple-play-queue', []);
const storedRadioBlocked = readJson('ripple-radio-blocked', []);
const systemReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false;
const state = {
  tracks: [],
  current: -1,
  playing: false,
  liked: new Set(Array.isArray(storedLiked) ? storedLiked : []),
  theme: localStorage.getItem('ripple-theme') || 'aurora',
  scene: localStorage.getItem('ripple-scene') || 'aurora',
  atmosphere: localStorage.getItem('ripple-atmosphere') || 'stars',
  quality: localStorage.getItem('ripple-quality') || 'auto',
  qualityLevel: 1,
  effectsQuality: 1,
  intensity: readNumber('ripple-intensity', 78, 0, 100),
  response: readNumber('ripple-response', 68, 10, 100),
  mode: localStorage.getItem('ripple-mode') || 'immersive',
  audioContext: null,
  analyser: null,
  spectrum: null,
  low: 0,
  mid: 0,
  high: 0,
  smoothedLow: 0,
  smoothedMid: 0,
  smoothedHigh: 0,
  bands: new Float32Array(8),
  smoothedBands: new Float32Array(8),
  idlePhase: 0,
  lastFrame: performance.now(),
  lastDraw: 0,
  renderFrame: 0,
  renderWakeTimer: 0,
  nextRenderAt: 0,
  focusVisibilityTimer: 0,
  focusVisibilityDueAt: 0,
  lastUiUpdate: 0,
  lastMediaPositionAt: 0,
  mediaMetadataGeneration: 0,
  frameCount: 0,
  qualityLateFrames: 0,
  qualityLastFrame: 0,
  fps: 60,
  frameRateLimit: readNumber('ripple-frame-limit', 60, 25, 60),
  fpsWindowStart: performance.now(),
  viewportWidth: innerWidth,
  viewportHeight: innerHeight,
  coverScale: 1,
  draggingSeek: false,
  dt: 0,
  lyricStage: false,
  lyrics: [],
  lyricIndex: -1,
  lyricToken: 0,
  lyricOperationId: '',
  searchOperationId: '',
  sheetOperationId: '',
  mineNetworkId: '',
  onlineSeq: 0,
  onlineLoading: false,
  libraryRenderLimit: 120,
  libraryRevision: 0,
  libraryRenderKey: '',
  libraryRowsKey: '',
  libraryRowsCache: [],
  libraryGroupEntries: [],
  libraryRestoreMode: 'pending',
  libraryStorageSource: 'pending',
  libraryImporting: false,
  libraryImportId: '',
  libraryImportCanceled: false,
  resumeRevision: 0,
  localMatchJobs: new Map(),
  coverRepairJobs: new Map(),
  cacheEpochs: { online: 0, offline: 0 },
  cacheClearingScopes: new Set(),
  cacheMutationJobs: { online: new Set(), offline: new Set() },
  activeView: ['player', 'library', 'online', 'mine'].includes(localStorage.getItem('ripple-active-view'))
    ? localStorage.getItem('ripple-active-view') : 'player',
  online: navigator.onLine,
  beat: { avg: 0, last: 0 },
  beatFlash: 0,
  lastBeatVar: 0,
  shockwaves: [],
  sceneBursts: [],
  interactionHintTimer: 0,
  interactionHintLeaveTimer: 0,
  interactionHintGeneration: 0,
  lastAmbientWave: 0,
  playErrorUrl: '',
  lyricTrans: localStorage.getItem('ripple-lyric-trans') !== '0',
  autoHide: localStorage.getItem('ripple-auto-hide') !== '0',
  alwaysLyric: localStorage.getItem('ripple-always-lyric') !== '0',
  glow: readNumber('ripple-glow', 60, 0, 100),
  density: readNumber('ripple-density', 100, 30, 160),
  hue: readNumber('ripple-hue', 0, 0, 360),
  autoRotate: localStorage.getItem('ripple-rotate') === '1',
  comfortMotion: localStorage.getItem('ripple-comfort-motion') === null
    ? systemReducedMotion
    : localStorage.getItem('ripple-comfort-motion') === '1',
  sceneFavorites: new Set(Array.isArray(storedSceneFavorites) ? storedSceneFavorites : []),
  sceneFavoritesOnly: localStorage.getItem('ripple-scene-favorites-only') === '1',
  playQueue: QueueView.normalizeSlots(Array.isArray(storedPlayQueue) ? storedPlayQueue : [], MAX_PLAY_QUEUE_TRACKS),
  queueTab: localStorage.getItem('ripple-queue-tab') === 'history' ? 'history' : 'upnext',
  queueQuery: '',
  queueRenderLimit: QUEUE_DRAWER_RENDER_LIMIT,
  queueDragId: '',
  viewScroll: readJson('ripple-view-scroll', {}),
  panelScroll: readJson('ripple-panel-scroll', {}),
  resumePositions: readJson('ripple-resume-positions', {}),
  lastResumePersistAt: 0,
  pendingResumeTrack: '',
  pendingTrackEnrichment: '',
  material: localStorage.getItem('ripple-material') || 'default',
  wallpaper: localStorage.getItem('ripple-wallpaper') || '',
  wallpaperType: localStorage.getItem('ripple-wallpaper-type') || 'image',
  wallpaperPreview: localStorage.getItem('ripple-wallpaper-preview') || '',
  wallpaperFit: localStorage.getItem('ripple-wallpaper-fit') || 'cover',
  wallpaperDim: readNumber('ripple-wallpaper-dim', 46, 0, 80),
  wallpaperBlur: readNumber('ripple-wallpaper-blur', 16, 0, 36),
  wallpaperLayerMode: localStorage.getItem('ripple-wallpaper-layer') === 'wallpaper' ? 'wallpaper' : 'hybrid',
  wallpaperNative: false,
  wallpaperActiveProject: localStorage.getItem('ripple-wallpaper-active-project') || '',
  wallpaperInteraction: false,
  wallpaperProjects: [],
  wallpaperVideoResumeOnVisible: false,
  focusHidden: false,
  lastMouseMove: performance.now(),
  galaxyAngle: 0,
  galaxySpeed: .4,
  ringSmooth: new Float32Array(96),
  lastEchoAmbient: 0,
  camZ: 0,
  parallaxX: 0,
  parallaxY: 0,
  parallaxTargetX: 0,
  parallaxTargetY: 0,
  parallaxAppliedX: 0,
  parallaxAppliedY: 0,
  tunnelShift: 0,
  stormSplashes: [],
  rainTrails: [],
  lastTrailSpawn: 0,
  energy: { n: 0, low: 0, mid: 0, high: 0, done: true, trackId: '' },
  suggestTimer: 0,
  tune: readJson('ripple-tune', {}),
  lyricScaleImmersive: readNumber('ripple-lyric-scale-im', 118, 90, 180),
  lyricScaleLite: readNumber('ripple-lyric-scale-lite', 125, 90, 180),
  desktopLyricScale: readNumber('ripple-desktop-lyric-scale', 100, 70, 180),
  lyricFont: localStorage.getItem('ripple-lyric-font') || 'modern',
  lyricEmptyReason: 'searching',
  streamToken: 0,
  streamStageTimer: 0,
  streamExitTimer: 0,
  streamRefreshes: new Map(),
  streamCancelGeneration: 0,
  trackSelectionGeneration: 0,
  currentQueueEntryId: '',
  streamReturnFocus: null,
  streamOperationSequence: 0,
  activeStreamOperationId: '',
  onlinePlayOperation: 0,
  streamRetryTrack: '',
  streamRetryGeneration: 0,
  playbackStallTimer: 0,
  playbackRecoveryAt: 0,
  playbackRecoveryPending: '',
  playbackRecoveryTimer: 0,
  playbackRecoveryAttempts: 0,
  playbackRecoveryInFlight: false,
  playbackWanted: false,
  playbackIntentGeneration: 0,
  autoAdvanceToken: 0,
  autoAdvanceSession: null,
  haloAngle: 0,
  haloDots: [],
  cyberAngle: 0,
  cyberRipples: [],
  cyberRippleAnchor: { x: 0, z: 0, hits: 0, changedAt: 0 },
  cyberMeteors: [],
  cyberGpuMeteors: [],
  lastMeteor: 0,
  lastCyberRender: 0,
  cyberLastEnergyAt: 0,
  cyberIdleMix: 1,
  cyberBandOnsets: [
    { avg: 0, last: 0 },
    { avg: 0, last: 0 },
    { avg: 0, last: 0 }
  ],
  cyberCam: localStorage.getItem('ripple-cyber-cam') || 'orbit',
  cyberYaw: .6,
  cyberPitch: .86,
  cyberDist: 780,
  cyberTargetDist: 780,
  cyberInertiaYaw: 0,
  cyberInertiaPitch: 0,
  cyberDrag: null,
  cyberPalette: localStorage.getItem('ripple-cyber-palette') || 'nocturne',
  cyberColors: readJson('ripple-cyber-colors', ['#4a236e', '#ca69b4', '#f5eaff']),
  glassDrops: [],
  glassTrails: [],
  glassBlurAt: 0,
  glassBlurReady: false,
  glassBlurRevision: 0,
  glassSceneAt: 0,
  glassSceneRevision: 0,
  glassSceneNextAt: 0,
  glassSceneUpdateFps: 0,
  glassStatic: [],
  glassStaticAt: 0,
  glassStaticDirty: true,
  nebulaSpin: 0,
  sakuraPetals: [],
  playMode: ['sequence', 'loop', 'one', 'shuffle'].includes(localStorage.getItem('ripple-playmode'))
    ? localStorage.getItem('ripple-playmode') : 'sequence',
  audioFx: localStorage.getItem('ripple-audiofx') || 'off',
  volume: readNumber('ripple-volume', 82, 0, 100),
  muted: localStorage.getItem('ripple-muted') === '1',
  eqPreset: localStorage.getItem('ripple-eq-preset') || 'flat',
  eqGains: readJson('ripple-eq-gains', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  fxBusIn: null,
  fxBusOut: null,
  fxNodes: [],
  eqNodes: [],
  safetyCompressor: null,
  masterGain: null,
  matStrength: readNumber('ripple-material-strength', 100, 30, 150),
  spatialDepth: readNumber('ripple-spatial-depth', 65, 0, 100),
  materialLevel: localStorage.getItem('ripple-material-level') || 'balanced',
  motionStyle: ['calm', 'fluid', 'vivid'].includes(localStorage.getItem('ripple-motion-style'))
    ? localStorage.getItem('ripple-motion-style') : 'fluid',
  onlineChart: '',
  onlineRows: [],
  mine: {
    loaded: false,
    loading: false,
    netease: storedMine?.netease || null,
    qq: storedMine?.qq || null,
    kugou: storedMine?.kugou || null
  },
  mineDetailRows: [],
  searchHistory: {
    online: readJson('ripple-search-online', []),
    library: readJson('ripple-search-library', [])
  },
  onlineSource: localStorage.getItem('ripple-online-source') || 'all',
  audioQuality: localStorage.getItem('ripple-audio-quality') || 'auto',
  streamPreflightEnabled: localStorage.getItem('ripple-stream-preflight') !== '0',
  sleep: readJson('ripple-sleep-timer', { mode: 'off', endAt: 0 }),
  sleepTick: 0,
  panelTab: localStorage.getItem('ripple-panel-tab') || 'visual',
  noisePreset: localStorage.getItem('ripple-noise-preset') || 'pink',
  noiseMode: localStorage.getItem('ripple-noise-mode') || 'mix',
  noiseVolume: readNumber('ripple-noise-volume', 28, 0, 100),
  noiseEnabled: false,
  noiseSource: null,
  noiseGain: null,
  noiseFilter: null,
  noiseBuffers: new Map(),
  noiseResumeTrack: false,
  libraryFacet: localStorage.getItem('ripple-library-facet') || 'tracks',
  libraryOrder: LibraryOrder.normalize(readJson('ripple-library-order', null)),
  librarySource: localStorage.getItem('ripple-library-source') || 'all',
  libraryGroup: '',
  recentTracks: readJson('ripple-recent-tracks', []),
  radioStyle: localStorage.getItem('ripple-radio-style') || 'personal',
  radioRows: [],
  radioToken: 0,
  radioLoading: false,
  preferenceTrackId: '',
  radioBlocked: new Set(Array.isArray(storedRadioBlocked) ? storedRadioBlocked : []),
  radioSessionPlayed: new Set(),
  radioActive: false,
  desktopLyrics: {
    visible: false,
    locked: true,
    lastSync: 0,
    lastLineKey: '',
    cueTimer: 0
  },
  authFlow: {
    platform: '',
    statuses: {},
    announced: ''
  },
  mineDetailOperation: 0,
  lyricStageReturnFocus: null
};
if (state.atmosphere === 'rain') state.atmosphere = 'glass';
if (!Array.isArray(state.cyberColors) || state.cyberColors.length < 3) {
  state.cyberColors = ['#4a236e', '#ca69b4', '#f5eaff'];
}
if (state.cyberPalette === 'aurora') state.cyberPalette = 'nocturne';
const SETTINGS_SCHEMA_VERSION = 1;
const LEGACY_CYBER_MIGRATION_KEYS = [
  'ripple-cyber-density-v2',
  'ripple-cyber-grid-v3',
  'ripple-cyber-art-v4',
  'ripple-cyber-reference-v5',
  'ripple-cyber-preset-v6',
  'ripple-cyber-trigger-v7',
  'ripple-cyber-terrain-v8',
  'ripple-cyber-columns-v9',
  'ripple-cyber-height-v10',
  'ripple-cyber-bands-v11'
];
const CYBER_TUNE_SCHEMA = {
  grid: [80, 220, 160],
  relief: [45, 160, 118],
  column: [70, 98, 91],
  swirl: [45, 150, 110],
  rippleSpeed: [30, 250, 100],
  meteor: [0, 100, 50],
  bloom: [0, 100, 50],
  cam: [0, 250, 0]
};

function migrateSettingsSchema() {
  const storedVersion = Number.parseInt(localStorage.getItem('ripple-settings-schema') || '0', 10);
  if (storedVersion >= SETTINGS_SCHEMA_VERSION) return;

  if (!state.tune || typeof state.tune !== 'object' || Array.isArray(state.tune)) state.tune = {};
  const previousCyber = state.tune.cyber && typeof state.tune.cyber === 'object' && !Array.isArray(state.tune.cyber)
    ? state.tune.cyber
    : {};
  const normalizedCyber = { ...previousCyber };
  Object.entries(CYBER_TUNE_SCHEMA).forEach(([key, [min, max, fallback]]) => {
    const value = Number(previousCyber[key]);
    normalizedCyber[key] = Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
  });
  state.tune.cyber = normalizedCyber;

  // Older builds advanced the cyber renderer through ten independent marker
  // keys and could write ripple-tune ten times during one startup. Collapse
  // those migrations into one normalized snapshot, then retire the keys.
  localStorage.setItem('ripple-tune', JSON.stringify(state.tune));
  LEGACY_CYBER_MIGRATION_KEYS.forEach((key) => localStorage.removeItem(key));
  localStorage.setItem('ripple-settings-schema', String(SETTINGS_SCHEMA_VERSION));
}

migrateSettingsSchema();
if (!['all', 'netease', 'qq', 'kugou', 'navidrome'].includes(state.onlineSource)) state.onlineSource = 'all';
if (!['auto', 'standard', 'high', 'lossless'].includes(state.audioQuality)) state.audioQuality = 'auto';
if (Array.isArray(state.eqGains) && state.eqGains.length === 6) {
  const [low, bass, lowMid, mid, presence, air] = state.eqGains;
  state.eqGains = [low, (low + bass) / 2, bass, (bass + lowMid) / 2, lowMid, mid, (mid + presence) / 2, presence, (presence + air) / 2, air];
  localStorage.setItem('ripple-eq-gains', JSON.stringify(state.eqGains));
}
if (!Array.isArray(state.eqGains) || state.eqGains.length !== 10) {
  state.eqGains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}
if (!['tracks', 'liked', 'artists', 'genres', 'recent', 'resume', 'added'].includes(state.libraryFacet)) state.libraryFacet = 'tracks';
if (!['all', 'local', 'netease', 'qq', 'kugou', 'navidrome'].includes(state.librarySource)) state.librarySource = 'all';
// 雨打玻璃离屏缓存：清晰场景、景深底图、静态水珠法线层与折射层相互独立。
const glassSceneCanvas = document.createElement('canvas');
const glassSceneCtx = glassSceneCanvas.getContext('2d');
const glassBlurCanvas = document.createElement('canvas');
const glassBlurCtx = glassBlurCanvas.getContext('2d');
const glassStaticCanvas = document.createElement('canvas');
const glassStaticCtx = glassStaticCanvas.getContext('2d');
const glassMaskCanvas = document.createElement('canvas');
const glassMaskCtx = glassMaskCanvas.getContext('2d');
const glassRefractionCanvas = document.createElement('canvas');
const glassRefractionCtx = glassRefractionCanvas.getContext('2d');
const glassWallpaperImage = new Image();
let glassWallpaperUrl = '';
const onlineQueryCache = new Map();

glassWallpaperImage.decoding = 'async';
glassWallpaperImage.addEventListener('load', () => {
  state.glassBlurReady = false;
});

const THEMES = {
  ...window.ExpansionCatalog.themes,
  titanium: {
    accent: '#9db9ca', accent2: '#b59b70', highlight: '#eff6fa', rgb: '157, 185, 202',
    bg: 'radial-gradient(circle at 60% 25%, #152333 0, #080d15 42%, #03060a 82%)', glowScale: .72
  },
  aurora: {
    accent: '#7ea4ff', accent2: '#b078ff', highlight: '#eef5ff', rgb: '126, 164, 255',
    bg: 'radial-gradient(circle at 18% -12%, #17233b 0, #080a11 36%, #040509 72%)', glowScale: 1.04
  },
  vinyl: {
    accent: '#efb35f', accent2: '#9d5f38', highlight: '#fff0cf', rgb: '239, 179, 95',
    bg: 'radial-gradient(circle at 20% -10%, #352414 0, #100c09 38%, #070605 76%)', glowScale: .82
  },
  ocean: {
    accent: '#45d2dc', accent2: '#3569c8', highlight: '#d8fbff', rgb: '69, 210, 220',
    bg: 'radial-gradient(circle at 24% -18%, #123a4a 0, #061019 42%, #02070b 78%)', glowScale: .94
  },
  neon: {
    accent: '#48ecff', accent2: '#ff52d1', highlight: '#f4fbff', rgb: '72, 236, 255',
    bg: 'radial-gradient(circle at 20% -16%, #22205b 0, #0b0717 40%, #050309 78%)', glowScale: 1.28
  },
  cyberpunk: {
    accent: '#18f4ff', accent2: '#ff2b9f', highlight: '#f4ffff', rgb: '24, 244, 255',
    bg: 'radial-gradient(circle at 14% -10%, #102d43 0, #080819 34%, #020307 74%), linear-gradient(120deg, rgba(255,43,159,.08), transparent 46%)',
    glowScale: 1.36
  },
  ember: {
    accent: '#ffb347', accent2: '#ff5f55', highlight: '#fff0d3', rgb: '255, 179, 71',
    bg: 'radial-gradient(circle at 18% -16%, #4a2112 0, #160a07 40%, #080403 78%)', glowScale: 1.08
  },
  sakura: {
    accent: '#ff9bc4', accent2: '#a986ff', highlight: '#fff2f8', rgb: '255, 155, 196',
    bg: 'radial-gradient(circle at 22% -14%, #422142 0, #130b1b 42%, #07050a 78%)', glowScale: 1.05
  },
  platinum: {
    accent: '#c7dcff', accent2: '#8299c4', highlight: '#ffffff', rgb: '199, 220, 255',
    bg: 'radial-gradient(circle at 22% -16%, #293347 0, #0d1119 40%, #05070a 78%)', glowScale: .88
  },
  obsidian: {
    accent: '#9aa8bd', accent2: '#4f6079', highlight: '#f7fbff', rgb: '154, 168, 189',
    bg: 'radial-gradient(circle at 22% -18%, #1b222d 0, #080b10 42%, #020305 80%)', glowScale: .72
  },
  jade: {
    accent: '#72e0bd', accent2: '#296e68', highlight: '#e9fff8', rgb: '114, 224, 189',
    bg: 'radial-gradient(circle at 20% -16%, #12342f 0, #071311 42%, #020706 80%)', glowScale: .88
  },
  dawn: {
    accent: '#ffbd93', accent2: '#9277d8', highlight: '#fff7ef', rgb: '255, 189, 147',
    bg: 'radial-gradient(circle at 24% -18%, #3d2637 0, #15101d 42%, #07060a 80%)', glowScale: .96
  },
  midnight: {
    accent: '#6c8dff', accent2: '#4a3f9b', highlight: '#e8eeff', rgb: '108, 141, 255',
    bg: 'radial-gradient(circle at 16% -8%, #16244a 0, #090b1d 42%, #03040a 82%)', glowScale: 1.08
  },
  dream: {
    accent: '#8ff4dc', accent2: '#dd82ff', highlight: '#f4fffb', rgb: '143, 244, 220',
    bg: 'radial-gradient(circle at 18% -12%, #173b45 0, #151027 44%, #06060c 82%)', glowScale: 1.16
  },
  ultraviolet: {
    accent: '#b95cff', accent2: '#ff4fd8', highlight: '#fff3ff', rgb: '185, 92, 255',
    bg: 'radial-gradient(circle at 18% -8%, #32105b 0, #120521 43%, #050208 82%)', glowScale: 1.42
  },
  velvet: {
    accent: '#d6949e', accent2: '#b8864d', highlight: '#fff2ec', rgb: '214, 148, 158',
    bg: 'radial-gradient(circle at 20% -12%, #421b2b 0, #180b13 44%, #070406 82%)', glowScale: .92
  },
  cosmos: {
    accent: '#7796e8', accent2: '#7356b6', highlight: '#eef3ff', rgb: '119, 150, 232',
    bg: 'radial-gradient(circle at 15% -15%, #18284d 0, #080c1b 44%, #020308 84%)', glowScale: 1.02
  },
  acid: {
    accent: '#b8ff52', accent2: '#48dfff', highlight: '#f8ffe9', rgb: '184, 255, 82',
    bg: 'radial-gradient(circle at 18% -10%, #213b19 0, #071414 42%, #020606 82%)', glowScale: 1.3
  },
  atelier: {
    accent: '#b9c8df', accent2: '#6f809f', highlight: '#f7f9fc', rgb: '185, 200, 223',
    bg: 'radial-gradient(circle at 20% -14%, #242d3b 0, #0b0f16 43%, #030406 82%)', glowScale: .76
  },
  eclipse: {
    accent: '#a69acb', accent2: '#8f647f', highlight: '#f5edf6', rgb: '166, 154, 203',
    bg: 'radial-gradient(circle at 17% -12%, #29233d 0, #110d1b 43%, #040306 82%)', glowScale: .84
  },
  ivory: {
    accent: '#d9c7a5', accent2: '#8293a7', highlight: '#fff9eb', rgb: '217, 199, 165',
    bg: 'radial-gradient(circle at 20% -14%, #3b382f 0, #14151a 42%, #050608 82%)', glowScale: .72
  },
  abyss: {
    accent: '#62b9ad', accent2: '#315f78', highlight: '#defcf5', rgb: '98, 185, 173',
    bg: 'radial-gradient(circle at 18% -14%, #15363a 0, #07151b 43%, #020609 84%)', glowScale: .82
  },
  opal: {
    accent: '#9fc6d8', accent2: '#c6a77d', highlight: '#f5fbff', rgb: '159, 198, 216',
    bg: 'radial-gradient(circle at 19% -13%, #25343d 0, #11161c 42%, #040609 84%)', glowScale: .76
  }
};

const QUALITY_PROFILES = [
  { label: 'ECO', dpr: 1, particles: 28, segments: 32, ribbons: 2, blur: 0 },
  { label: 'BALANCED', dpr: 1.18, particles: 52, segments: 48, ribbons: 3, blur: 20 },
  { label: 'ULTRA', dpr: 1.5, particles: 84, segments: 66, ribbons: 4, blur: 38 }
];
const SCENE_QUALITY_STORAGE = 'ripple-scene-quality-v1';
const adaptiveSceneQuality = window.RenderQuality.create({
  saved: readJson(SCENE_QUALITY_STORAGE, []),
  write(records) {
    try { localStorage.setItem(SCENE_QUALITY_STORAGE, JSON.stringify(records)); }
    catch { /* Scene quality still works in memory. */ }
  }
});
let sceneQualityScope = '';

const SCENE_LABELS = window.SceneRegistry.labels;
const PLATFORM_LABELS = { netease: '网易云', qq: 'QQ音乐', kugou: '酷狗音乐', navidrome: 'Navidrome', qishui: '来源已移除' };
const LIBRARY_SOURCE_GLYPH = { netease: '云', qq: 'Q', kugou: 'K', navidrome: 'N' };
const MINE_IDS = { netease: 'Netease', qq: 'Qq', kugou: 'Kugou' };
let mineRequestGeneration = 0;

const SOURCE_LABELS = {
  netease: 'NETEASE CLOUD · STREAM',
  qq: 'QQ MUSIC · STREAM',
  kugou: 'KUGOU MUSIC · STREAM',
  navidrome: 'NAVIDROME · PRIVATE LIBRARY'
};
const CYBER_PALETTES = {
  nocturne: { label: '紫曜夜域', colors: ['#241533', '#5c2b78', '#bb5aaa', '#f1dff5'] },
  oceanDeep: { label: '沧蓝深海', colors: ['#020a24', '#0048c8', '#3d8cff', '#ffd21a'] },
  arctic: { label: '冰蓝极光', colors: ['#031821', '#0094aa', '#45e8ca', '#ff465c'] },
  forest: { label: '碧翠矩阵', colors: ['#031c0b', '#00a844', '#69ef50', '#ff3b91'] },
  golden: { label: '流金地形', colors: ['#211706', '#b07a08', '#ffe05a', '#3b7fff'] },
  emberFire: { label: '余烬火域', colors: ['#260a02', '#d14c00', '#ffbd26', '#286cff'] },
  crimson: { label: '赤焰落日', colors: ['#290308', '#df1221', '#ff6642', '#1ee3b5'] },
  coral: { label: '霞粉幻境', colors: ['#250711', '#e13b59', '#ff8f91', '#20b9ff'] },
  neonTokyo: { label: '幻紫东京', colors: ['#12032d', '#e11692', '#ff58d1', '#ecff28'] },
  tealDepth: { label: '幽青深潜', colors: ['#021c20', '#008c8c', '#42d8be', '#ff7d25'] },
  lavender: { label: '薰衣草梦', colors: ['#18102b', '#7451be', '#c998ff', '#ffd452'] },
  cherry: { label: '樱色花火', colors: ['#260814', '#d84d71', '#ffb1c3', '#43dc8f'] },
  copper: { label: '锻铜余温', colors: ['#241006', '#a85a28', '#ffa64d', '#55a65c'] },
  mint: { label: '薄荷新生', colors: ['#03251a', '#38b982', '#82f0bd', '#ff4e91'] },
  pearl: { label: '月白紫晶', colors: ['#151725', '#53617e', '#b7bdd5', '#fff8ff'] },
  ember: { label: '暮金暗焰', colors: ['#261611', '#70372d', '#be7965', '#f4d8b8'] },
  ice: { label: '深海冰川', colors: ['#101b25', '#28526a', '#5aa2b0', '#dff7f5'] },
  mono: { label: '单色主题', colors: null },
  custom: { label: '自定义三色', colors: null }
};

const ATMOSPHERE_LABELS = {
  ...window.ExpansionCatalog.atmospheres,
  stars: '跟随高频闪烁',
  snow: '舒缓空间漂移',
  storm: '暴雨 · 水花四溅',
  wind: '风吹 · 风场流动',
  glass: '雨打玻璃 · 水痕折射',
  firefly: '萤火 · 中频明灭',
  sakura: '落樱 · 随风飘散',
  embers: '赤金余辉 · 低频升腾',
  bubbles: '浮光气泡 · 水下漂移',
  comets: '流星 · 高频掠影',
  mist: '低空雾幕 · 低频漫流',
  prisms: '光谱晶尘 · 高频折射',
  moondust: '月辉银砂 · 幽微漂浮',
  haze: '层云 · 体积光雾',
  dust: '微尘 · 空间浮尘',
  bio: '幽蓝孢光 · 柔和生物荧光',
  ions: '离子流萤 · 定向短尾光点',
  lens: '镜光散景 · 远近失焦光斑',
  constellation: '星座连线 · 中频织网，微光漫游',
  sonic: '音波涟漪 · 低频光弧，高频细芒',
  chromatic: '棱彩漂流 · 六色折光，缓慢旋游',
  titanium: '钛光微屑 · 定向金属薄片',
  none: '关闭环境粒子'
};

const AMBIENT_PRESETS = {
  ...window.ExpansionCatalog.presets,
  melancholy: { label: '蓝调雨幕', theme: 'midnight', scene: 'lunar', atmosphere: 'haze' },
  dreamscape: { label: '月汐幻境', theme: 'dream', scene: 'lightsea', atmosphere: 'moondust' },
  overdrive: { label: '量子夜域', theme: 'ultraviolet', scene: 'cyber', atmosphere: 'prisms' },
  velvet: { label: '黑曜序厅', theme: 'velvet', scene: 'gallery', atmosphere: 'dust' },
  solitude: { label: '寂星远境', theme: 'cosmos', scene: 'galaxy', atmosphere: 'comets' },
  sanctuary: { label: '穹顶圣光', theme: 'ivory', scene: 'sanctum', atmosphere: 'haze' },
  afterdark: { label: '绒夜月蚀', theme: 'eclipse', scene: 'eclipse', atmosphere: 'moondust' },
  instrument: { label: '铂环天仪', theme: 'opal', scene: 'orrery', atmosphere: 'dust' },
  gravity: { label: '引力光井', theme: 'ember', scene: 'singularity', atmosphere: 'stars' },
  silverflow: { label: '流银织幕', theme: 'platinum', scene: 'argent', atmosphere: 'moondust' },
  polarfield: { label: '极夜磁穹', theme: 'ocean', scene: 'magnetar', atmosphere: 'ions' },
  biolight: { label: '幽蓝秘境', theme: 'abyss', scene: 'lunar', atmosphere: 'bio' }
};

/* ---------- 效果微调：每个场景 / 环境的独立参数定义 ---------- */
// { key, label, min, max, def, unit } —— 数值除以 100 后作为倍率或按原值使用
const TUNE_DEFS = {
  ...window.ExpansionCatalog.tunes,
  'atm:titanium': [
    { key: 'speed', label: '微屑漂移', min: 0, max: 180, def: 65, unit: '%' },
    { key: 'density', label: '微屑数量', min: 0, max: 180, def: 100, unit: '%' },
    { key: 'size', label: '金属薄片大小', min: 50, max: 180, def: 100, unit: '%' }
  ],
  halo: [
    { key: 'ringSpeed', label: '双环旋转速度', min: 0, max: 300, def: 100, unit: '%' },
    { key: 'dots', label: '光点抛射密度', min: 20, max: 200, def: 100, unit: '%' },
    { key: 'core', label: '中心光核强度', min: 0, max: 200, def: 100, unit: '%' },
    { key: 'eject', label: '节拍抛射力度', min: 0, max: 250, def: 100, unit: '%' }
  ],
  cyber: [
    { key: 'grid', label: '实例化网格', min: 80, max: 220, def: 160, unit: '' },
    { key: 'relief', label: '音域起伏', min: 45, max: 160, def: 118, unit: '%' },
    { key: 'column', label: '体素填充', min: 70, max: 98, def: 91, unit: '%' },
    { key: 'swirl', label: '响应范围', min: 45, max: 150, def: 110, unit: '%' },
    { key: 'rippleSpeed', label: '涟漪扩散速度', min: 30, max: 250, def: 100, unit: '%' },
    { key: 'meteor', label: '高频波纹灵敏度', min: 0, max: 100, def: 50, unit: '%' },
    { key: 'bloom', label: '体素柔光', min: 0, max: 100, def: 50, unit: '%' },
    { key: 'cam', label: '镜头环绕速度', min: 0, max: 250, def: 0, unit: '%' }
  ],
  nebula: [
    { key: 'points', label: '尘埃数量', min: 30, max: 200, def: 100, unit: '%' },
    { key: 'breath', label: '呼吸幅度', min: 20, max: 250, def: 100, unit: '%' },
    { key: 'drift', label: '整体漂移速度', min: 0, max: 250, def: 100, unit: '%' }
  ],
  tunnel: [
    { key: 'speed', label: '隧道推进速度', min: 20, max: 300, def: 100, unit: '%' },
    { key: 'rings', label: '光环数量', min: 40, max: 160, def: 100, unit: '%' }
  ],
  galaxy: [
    { key: 'spin', label: '旋臂转速', min: 0, max: 300, def: 100, unit: '%' },
    { key: 'dust', label: '星尘亮度', min: 20, max: 220, def: 100, unit: '%' }
  ],
  spectrum: [
    { key: 'spin', label: '环体旋转速度', min: 0, max: 300, def: 100, unit: '%' },
    { key: 'height', label: '频谱柱高度', min: 40, max: 220, def: 100, unit: '%' }
  ],
  shockwave: [
    { key: 'life', label: '冲击波寿命', min: 40, max: 220, def: 100, unit: '%' },
    { key: 'core', label: '核心光晕大小', min: 40, max: 220, def: 100, unit: '%' }
  ],
  prism: [
    { key: 'spin', label: '棱镜旋转速度', min: 0, max: 260, def: 100, unit: '%' },
    { key: 'beams', label: '折射光束数量', min: 50, max: 180, def: 100, unit: '%' },
    { key: 'depth', label: '空间纵深', min: 40, max: 200, def: 100, unit: '%' }
  ],
  ripple: [
    { key: 'flow', label: '涟漪扩散速度', min: 20, max: 260, def: 100, unit: '%' },
    { key: 'rings', label: '水纹数量', min: 40, max: 180, def: 100, unit: '%' },
    { key: 'depth', label: '液面景深', min: 30, max: 200, def: 100, unit: '%' }
  ],
  aurora: [
    { key: 'flow', label: '帷幕流动速度', min: 20, max: 300, def: 100, unit: '%' },
    { key: 'amp', label: '摆动幅度', min: 30, max: 220, def: 100, unit: '%' }
  ],
  silk: [
    { key: 'flow', label: '丝绸流动速度', min: 20, max: 300, def: 100, unit: '%' },
    { key: 'amp', label: '波纹幅度', min: 30, max: 220, def: 100, unit: '%' }
  ],
  lightsea: [
    { key: 'layers', label: '光海层数', min: 40, max: 180, def: 100, unit: '%' },
    { key: 'flow', label: '液面流速', min: 10, max: 260, def: 100, unit: '%' },
    { key: 'depth', label: '波场纵深', min: 30, max: 220, def: 110, unit: '%' }
  ],
  lunar: [
    { key: 'tide', label: '月潮起伏', min: 20, max: 180, def: 88, unit: '%' },
    { key: 'cloud', label: '远云层次', min: 20, max: 180, def: 100, unit: '%' },
    { key: 'moon', label: '月面明度', min: 30, max: 170, def: 92, unit: '%' }
  ],
  gallery: [
    { key: 'depth', label: '光廊纵深', min: 40, max: 180, def: 105, unit: '%' },
    { key: 'pace', label: '镜头推进', min: 0, max: 180, def: 58, unit: '%' },
    { key: 'light', label: '建筑轮廓光', min: 20, max: 160, def: 82, unit: '%' }
  ],
  sanctum: [
    { key: 'vault', label: '穹顶纵深', min: 55, max: 165, def: 112, unit: '%' },
    { key: 'drift', label: '镜头礼行', min: 0, max: 160, def: 46, unit: '%' },
    { key: 'light', label: '圣光明度', min: 25, max: 165, def: 108, unit: '%' },
    { key: 'ornament', label: '石材纹理', min: 20, max: 170, def: 118, unit: '%' }
  ],
  eclipse: [
    { key: 'drift', label: '天体漂移', min: 0, max: 170, def: 54, unit: '%' },
    { key: 'corona', label: '日冕强度', min: 25, max: 170, def: 88, unit: '%' },
    { key: 'veil', label: '暮色层次', min: 35, max: 175, def: 104, unit: '%' }
  ],
  orrery: [
    { key: 'pace', label: '天仪转速', min: 0, max: 160, def: 65, unit: '%' },
    { key: 'detail', label: '环体精度', min: 60, max: 140, def: 100, unit: '%' },
    { key: 'glow', label: '金属反光', min: 30, max: 160, def: 105, unit: '%' }
  ],
  singularity: [
    { key: 'pace', label: '盘面流速', min: 0, max: 160, def: 70, unit: '%' },
    { key: 'detail', label: '光轨精度', min: 60, max: 140, def: 100, unit: '%' },
    { key: 'glow', label: '吸积盘亮度', min: 30, max: 160, def: 110, unit: '%' }
  ],
  argent: [
    { key: 'pace', label: '织幕流速', min: 0, max: 160, def: 65, unit: '%' },
    { key: 'detail', label: '曲面精度', min: 60, max: 140, def: 100, unit: '%' },
    { key: 'glow', label: '银面反射', min: 30, max: 160, def: 100, unit: '%' }
  ],
  'magnetar': [
    { key: 'pace', label: '光丝流速', min: 0, max: 160, def: 80, unit: '%' },
    { key: 'detail', label: '磁力线密度', min: 60, max: 140, def: 100, unit: '%' },
    { key: 'glow', label: '光丝亮度', min: 30, max: 160, def: 115, unit: '%' }
  ],
  'atm:bio': [
    { key: 'speed', label: '孢光漂移', min: 0, max: 180, def: 70, unit: '%' },
    { key: 'density', label: '孢光密度', min: 30, max: 180, def: 100, unit: '%' },
    { key: 'size', label: '荧光大小', min: 50, max: 180, def: 100, unit: '%' }
  ],
  'atm:ions': [
    { key: 'speed', label: '离子流速', min: 0, max: 180, def: 95, unit: '%' },
    { key: 'density', label: '离子密度', min: 30, max: 180, def: 100, unit: '%' },
    { key: 'size', label: '短尾长度', min: 50, max: 180, def: 100, unit: '%' }
  ],
  'atm:lens': [
    { key: 'speed', label: '散景漂移', min: 0, max: 180, def: 45, unit: '%' },
    { key: 'density', label: '光斑密度', min: 30, max: 180, def: 70, unit: '%' },
    { key: 'size', label: '散景大小', min: 50, max: 180, def: 100, unit: '%' }
  ],
  ...Object.fromEntries(['constellation','sonic','chromatic'].map(id=>[`atm:${id}`, [
    {key:'speed',label:'光场流速',min:0,max:180,def:70,unit:'%'},
    {key:'density',label:'粒子密度',min:0,max:180,def:100,unit:'%'},
    {key:'size',label:'光点与光弧尺寸',min:40,max:180,def:100,unit:'%'},
    {key:'response',label:'音乐响应',min:0,max:180,def:85,unit:'%'}
  ]])),
  'atm:stars': [{ key: 'twinkle', label: '闪烁强度', min: 20, max: 250, def: 100, unit: '%' }],
  'atm:snow': [{ key: 'drift', label: '浮雪漂移速度', min: 30, max: 250, def: 100, unit: '%' }],
  'atm:storm': [
    { key: 'power', label: '暴雨强度', min: 30, max: 220, def: 100, unit: '%' },
    { key: 'trails', label: '屏幕雨痕数量', min: 0, max: 200, def: 100, unit: '%' }
  ],
  'atm:wind': [{ key: 'gust', label: '阵风强度', min: 30, max: 250, def: 100, unit: '%' }],
  'atm:glass': [
    { key: 'rate', label: '雨滴凝结速度', min: 20, max: 300, def: 100, unit: '%' },
    { key: 'amount', label: '玻璃水珠数量', min: 40, max: 180, def: 100, unit: '%' },
    { key: 'size', label: '雨滴大小', min: 50, max: 200, def: 100, unit: '%' },
    { key: 'blur', label: '玻璃景深', min: 20, max: 200, def: 100, unit: '%' },
    { key: 'trail', label: '滑落水痕', min: 20, max: 220, def: 115, unit: '%' },
    { key: 'clarity', label: '雨滴折射', min: 30, max: 200, def: 120, unit: '%' }
  ],
  'atm:firefly': [{ key: 'glow', label: '萤火亮度', min: 30, max: 250, def: 100, unit: '%' }],
  'atm:embers': [{ key: 'lift', label: '余烬升腾速度', min: 30, max: 250, def: 100, unit: '%' }],
  'atm:bubbles': [{ key: 'float', label: '气泡漂浮速度', min: 30, max: 250, def: 100, unit: '%' }],
  'atm:comets': [{ key: 'speed', label: '流星掠过速度', min: 30, max: 250, def: 100, unit: '%' }],
  'atm:mist': [{ key: 'flow', label: '薄雾流动速度', min: 20, max: 240, def: 100, unit: '%' }],
  'atm:prisms': [{ key: 'spark', label: '棱光闪烁强度', min: 20, max: 250, def: 110, unit: '%' }],
  'atm:moondust': [{ key: 'drift', label: '月尘漂浮速度', min: 20, max: 220, def: 80, unit: '%' }],
  'atm:haze': [{ key: 'depth', label: '层云景深', min: 30, max: 180, def: 100, unit: '%' }],
  'atm:dust': [{ key: 'visibility', label: '微尘可见度', min: 20, max: 180, def: 82, unit: '%' }],
  'atm:sakura': [
    { key: 'count', label: '花瓣数量', min: 30, max: 200, def: 100, unit: '%' },
    { key: 'size', label: '花瓣大小', min: 60, max: 180, def: 115, unit: '%' },
    { key: 'wind', label: '风力强度', min: 0, max: 250, def: 100, unit: '%' },
    { key: 'depth', label: '景深层次', min: 20, max: 200, def: 120, unit: '%' }
  ]
};

const TUNE_DEF_INDEX = Object.fromEntries(
  Object.entries(TUNE_DEFS).map(([scope, defs]) => [scope, Object.fromEntries(defs.map((def) => [def.key, def]))])
);
const tuneRenderUsageSeen = new Set();
let trackTuneUsage = false;
function getTune(scope, key) {
  if (trackTuneUsage) tuneRenderUsageSeen.add(`${scope}:${key}`);
  const def = TUNE_DEF_INDEX[scope]?.[key];
  const stored = state.tune?.[`${scope}`]?.[key];
  const value = Number.isFinite(stored) ? stored : (def ? def.def : 100);
  return def ? Math.max(def.min, Math.min(def.max, value)) : value;
}

const bootStartedAt = performance.now();
let runtimeFaultNoticeAt = 0;

function reportRecoverableRuntimeFault(kind, rawError) {
  const error = rawError instanceof Error ? rawError : new Error(String(rawError || 'Unknown renderer error'));
  if (/ResizeObserver loop/i.test(error.message)) return;
  console.error(`[Ripple:${kind}]`, error);
  const now = performance.now();
  if (document.body.classList.contains('app-booting') || now - runtimeFaultNoticeAt < 15000) return;
  runtimeFaultNoticeAt = now;
  toast('界面遇到临时异常，播放未中断；请重试刚才的操作');
}

function requestVisualPreview() {
  state.nextRenderAt = 0;
  scheduleRenderTick();
}

const FRAME_DELIVERY_TIMEOUT = 230;
let renderCheckTimer = 0;
let renderRequestedAt = 0;

function checkPendingRender() {
  renderCheckTimer = 0;
  if (!state.renderFrame || document.hidden || window.CreativeStudio?.renderPaused()) return;
  const now = performance.now();
  const remaining = FRAME_DELIVERY_TIMEOUT - (now - renderRequestedAt);
  if (remaining > 0) {
    renderCheckTimer = window.setTimeout(checkPendingRender, remaining);
    return;
  }
  // Recover a visible scene when a compositor callback stops arriving.
  cancelAnimationFrame(state.renderFrame);
  state.renderFrame = 0;
  try {
    draw(now, true);
  } finally {
    state.nextRenderAt = 0;
    scheduleRenderTick();
  }
}

function scheduleRenderTick(delay = 0) {
  if(window.CreativeStudio?.renderPaused())return;
  if(document.body.classList.contains('app-booting'))return;
  if (document.hidden || state.renderFrame) return;
  if (state.renderWakeTimer) {
    if (delay > 0) return;
    clearTimeout(state.renderWakeTimer);
    state.renderWakeTimer = 0;
  }
  const requestFrame = () => {
    state.renderWakeTimer = 0;
    if (document.hidden || state.renderFrame) return;
    renderRequestedAt = performance.now();
    state.renderFrame = requestAnimationFrame(draw);
    if (!renderCheckTimer) renderCheckTimer = window.setTimeout(checkPendingRender, FRAME_DELIVERY_TIMEOUT);
  };
  // Wake shortly before the absolute deadline, then let rAF align the actual
  // draw with the display. This avoids polling every 120/144/240 Hz vsync when
  // Ripple is capped at 25-60 FPS.
  if (delay > 5) {
    state.renderWakeTimer = window.setTimeout(requestFrame, Math.max(0, delay - 2));
  } else {
    requestFrame();
  }
}

function startRenderLoop() {
  if(window.CreativeStudio?.renderPaused())return;
  if (document.hidden || state.renderFrame || state.renderWakeTimer) return;
  state.lastFrame = 0;
  state.lastDraw = 0;
  state.nextRenderAt = 0;
  scheduleRenderTick();
}

function stopRenderLoop() {
  if (state.renderFrame) cancelAnimationFrame(state.renderFrame);
  if (state.renderWakeTimer) clearTimeout(state.renderWakeTimer);
  if (renderCheckTimer) clearTimeout(renderCheckTimer);
  state.renderFrame = 0;
  state.renderWakeTimer = 0;
  renderCheckTimer = 0;
  state.nextRenderAt = 0;
  resetRenderWindow();
  adaptiveSceneQuality.reset();
  window.SceneGpuTiming.suspend();
  window.SceneCinema?.suspend();window.ReedMeadow?.suspend();
  window.NarrativeScenes?.suspend();window.NextScenes?.suspend();window.AudioVisualFeatures?.suspend();window.SceneRegistry?.stopPreview();
  window.OpticalParticles?.suspend();window.ParticleMotion?.suspend();window.ResonanceField?.suspend();
}

function syncVisualRendererVisibility() {
  const visible = !document.hidden && !window.CreativeStudio?.renderPaused() && state.wallpaperLayerMode !== 'wallpaper';
  cyberRenderer?.setVisible(visible && state.scene === 'cyber');
  monolithRenderer?.setVisible(visible && isArchitectureScene());
  rainRenderer?.setVisible(visible && state.atmosphere === 'glass' && rainEffectAllowed());
}

const FOCUS_HIDE_DELAY_MS = 3200;

function scheduleFocusVisibilityCheck() {
  if (document.hidden) {
    clearTimeout(state.focusVisibilityTimer);
    state.focusVisibilityTimer = 0;
    state.focusVisibilityDueAt = 0;
    return;
  }

  const now = performance.now();
  let dueAt = Number.POSITIVE_INFINITY;
  if (!state.focusHidden && immersiveControlsCanAutoHide()) {
    dueAt = Math.min(dueAt, state.lastMouseMove + FOCUS_HIDE_DELAY_MS);
  }
  if (!Number.isFinite(dueAt)) {
    clearTimeout(state.focusVisibilityTimer);
    state.focusVisibilityTimer = 0;
    state.focusVisibilityDueAt = 0;
    return;
  }
  // Pointer movement can arrive at display refresh rate. Keep an already
  // earlier wake-up instead of churning one timeout for every pointer event.
  if (state.focusVisibilityTimer && state.focusVisibilityDueAt <= dueAt + 24) return;
  clearTimeout(state.focusVisibilityTimer);
  const delay = Math.max(40, dueAt - now);
  state.focusVisibilityDueAt = now + delay;
  state.focusVisibilityTimer = window.setTimeout(() => {
    state.focusVisibilityTimer = 0;
    state.focusVisibilityDueAt = 0;
    updateFocusVisibility();
    scheduleFocusVisibilityCheck();
  }, delay);
}

function setStartupStage(text, progress) {
  const label = $('#startupLoaderText');
  if (label) label.textContent = text;
  document.documentElement.style.setProperty('--startup-progress', `${Math.max(8, Math.min(100, Number(progress) || 8))}%`);
}

function syncConnectivityStatus(announce = false) {
  const online = navigator.onLine;
  const changed = online !== state.online;
  state.online = online;
  document.body.classList.toggle('is-offline', !online);
  const status = $('#connectivityStatus');
  if (status) {
    status.classList.toggle('offline', !online);
    status.querySelector('span').textContent = online ? '在线' : '离线模式';
    status.title = online ? '网络已连接，在线音乐和账号同步可用' : '网络不可用，继续使用本地曲库与已有缓存';
  }
  if (!online && $('#onlineView')?.classList.contains('active') && !state.onlineLoading) {
    $('#onlineStatus').textContent = '当前处于离线模式，可搜索本机保存过的结果';
  }
  if (!online) cancelStreamPreflight();
  if (online && changed && $('#onlineView')?.classList.contains('active') && !state.onlineChart) {
    loadOnlineChart('19723756', false);
  }
  if (online && changed) {
    state.mine.loaded = false;
    if ($('#mineView')?.classList.contains('active')) loadMyPlaylists(true);
    void recoverPendingOnlinePlayback();
  }
  if (announce && changed) toast(online ? '网络已恢复，在线功能可以继续使用' : '已切换到离线模式，本地播放不受影响');
}

function boot() {
  window.addEventListener('ripple:appearance', () => syncDesktopLyrics(true));
  setStartupStage('正在准备界面', 22);
  window.ExpansionCatalog.mount();
  window.SceneRegistry.mount(THEMES, ATMOSPHERE_LABELS, AMBIENT_PRESETS, TUNE_DEFS);
  window.SoundLab.init();
  setupPanelSections();
  UiNavigation.install();
  bindEvents();
  window.ListeningTools.init();
  window.SegmentBookmarks.init();
  window.ExperienceTools.init();
  window.AdvancedListening.init();
  window.MusicSpace.init();
  UiMotion.install();
  window.CreativeStudio.init();
  window.ExternalRecommendations.init();
  syncConnectivityStatus(false);
  Object.assign(state, window.ExpansionCatalog.migrate(state));
  applyTheme(state.theme);
  setMode(state.mode);
  setScene(state.scene, false);
  setAtmosphere(state.atmosphere, false);
  setQuality(state.quality, false);
  setFrameRateLimit(state.frameRateLimit, false);
  syncToggleButtons();
  syncSceneCuration();
  syncComfortMotion();
  window.matchMedia?.('(prefers-reduced-motion: reduce)').addEventListener?.('change', (event) => {
    if (event.matches) {
      resetParallax();
      window.SceneTransitions.cancel();
    }
    if (localStorage.getItem('ripple-comfort-motion') !== null) return;
    state.comfortMotion = event.matches;
    syncComfortMotion();
    syncToggleButtons();
  });
  window.ripple.onAuthChanged?.((payload) => handleAuthChanged(payload));
  window.ripple.onWallpaperEngineInteraction?.((enabled) => syncWallpaperInteraction(Boolean(enabled)));
  window.ripple.onDesktopLyricsCommand?.((action) => {
    if (action === 'play') togglePlay();
    if (action === 'previous') changeTrack(-1, true);
    if (action === 'next') changeTrack(1, true);
    if (action === 'fontUp') setDesktopLyricScale(state.desktopLyricScale + 10);
    if (action === 'fontDown') setDesktopLyricScale(state.desktopLyricScale - 10);
  });
  window.ripple.onDesktopLyricsStatus?.(syncDesktopLyricsStatus);
  window.ripple.desktopLyricsStatus?.().then(syncDesktopLyricsStatus).catch(() => {});
  window.ripple.onPlaybackCommand?.(command => { void handlePlaybackCommand(command).catch(()=>toast('播放控制暂时未能完成')); });
  window.ripple.appVersion?.().then((version) => {
    const badge = $('#appVersionBadge');
    if (badge) badge.textContent = `· v${version}`;
    const brand = $('.brand');
    if (brand) brand.title = `Ripple ${version}`;
  }).catch(() => {});
  document.body.classList.toggle('always-lyric', state.alwaysLyric);
  scheduleFocusVisibilityCheck();
  $('#intensity').value = state.intensity;
  $('#response').value = state.response;
  $('#glow').value = state.glow;
  $('#density').value = state.density;
  $('#hue').value = state.hue;
  syncRange($('#intensity'));
  syncRange($('#response'));
  syncRange($('#glow'));
  syncRange($('#density'));
  syncRange($('#hue'));
  $('#intensityValue').textContent = `${state.intensity}%`;
  $('#responseValue').textContent = `${state.response}%`;
  $('#glowValue').textContent = `${state.glow}%`;
  $('#densityValue').textContent = `${state.density}%`;
  $('#hueValue').textContent = `${state.hue}°`;
  applyMaterial(state.material);
  syncMaterialLevelButtons();
  applyMotionStyle(state.motionStyle, false);
  $('#matStrength').value = state.matStrength;
  syncRange($('#matStrength'));
  $('#matStrengthValue').textContent = `${state.matStrength}%`;
  applySpatialDepth(state.spatialDepth, false);
  applyHue();
  applyWallpaperOptions();
  window.SceneLibrary.init();
  window.ExperienceTools.sync();
  setWallpaperLayerMode(state.wallpaperLayerMode, false);
  if (state.wallpaper) applyWallpaper({ url: state.wallpaper, type: state.wallpaperType, previewUrl: state.wallpaperPreview });
  $('#lyricScaleImmersive').value = state.lyricScaleImmersive;
  $('#lyricScaleLite').value = state.lyricScaleLite;
  $('#desktopLyricScale').value = state.desktopLyricScale;
  syncRange($('#lyricScaleImmersive'));
  syncRange($('#lyricScaleLite'));
  syncRange($('#desktopLyricScale'));
  $('#lyricScaleImmersiveValue').textContent = `${state.lyricScaleImmersive}%`;
  $('#lyricScaleLiteValue').textContent = `${state.lyricScaleLite}%`;
  $('#desktopLyricScaleValue').textContent = `${state.desktopLyricScale}%`;
  applyLyricScale();
  initLyricFontControls();
  applyLyricFont(state.lyricFont, false);
  syncPlayModeButton();
  syncAudioFxButtons();
  syncVolumeUi();
  syncEqUi();
  syncNoiseUi();
  syncOnlineControls();
  restoreSleepTimer();
  renderSearchHistory();
  window.ripple.onStreamProgress?.((data) => setStreamStage(data?.stage, data?.operationId));
  resizeCanvas();
  updateAdaptivePlayerLayout();
  // Commit the shell first, then restore the potentially large library behind
  // the startup veil. This avoids exposing a frozen half-rendered window.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    setStartupStage('正在读取本地曲库', 52);
    setTimeout(async () => {
      try { await restoreLibrary(); }
      catch (error) {
        reportRecoverableRuntimeFault('library-restore',error);
        syncTransportAvailability();
      }
      updatePersonalDock();
      setStartupStage('正在恢复上次空间', 78);
      switchView(state.activeView, { persist: false, transition: false });
      // The usable shell is ready as soon as the restored view has painted.
      // Hidden panel rendering and cache accounting are not allowed to keep
      // the startup veil on screen.
      setStartupStage('声音空间已就绪', 100);
      requestAnimationFrame(() => {
        document.body.classList.remove('app-booting');
        startRenderLoop();
        window.EntryMotion.start();
        $('#startupLoader')?.setAttribute('aria-hidden', 'true');
        localStorage.setItem('ripple-last-startup-ms', String(Math.round(performance.now() - bootStartedAt)));
        const finishBoot = () => {
          renderTunePanel();
        };
        const warmBoot = () => {
          finishBoot();
          // 光尘层在首次切换时才创建会有一次整屏画布分配，放到空闲时预热掉。
          window.ParticleMotes?.warm?.();
        };
        if ('requestIdleCallback' in window) requestIdleCallback(warmBoot, { timeout: 1200 });
        else setTimeout(warmBoot, 0);
        const warm = () => warmLocalMatches();
        if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 8000 });
        else setTimeout(warm, 6000);
        // Account and Workshop probes yield to the first interactive view.
        setTimeout(() => {
          const deferred = () => {
            refreshAuthStatus();
            restoreActiveWallpaperProject();
          };
          if ('requestIdleCallback' in window) requestIdleCallback(deferred, {timeout:2600});
          else deferred();
        },350);
      });
    }, 0);
  }));
}

function bindEvents() {
  $$('[data-window]').forEach((button) => button.addEventListener('click', () => {
    window.ripple.windowAction(button.dataset.window);
  }));
  $('#addFiles').addEventListener('click', importFiles);
  $('#libraryAdd').addEventListener('click', importFiles);
  $('#libraryPlayAll').addEventListener('click', playCurrentLibraryFilter);
  $('#emptyAdd').addEventListener('click', importFiles);
  $('#addFolder').addEventListener('click', importFolder);
  $('#cancelLibraryImport').addEventListener('click', () => {
    if (!state.libraryImportId) return;
    state.libraryImportCanceled = true;
    $('#cancelLibraryImport').disabled = true;
    void window.ripple.libraryImportCancel(state.libraryImportId).catch(() => {});
    toast('正在取消导入，现有曲库保留');
  });
  $('#play').addEventListener('click', togglePlay);
  $('#previous').addEventListener('click', () => changeTrack(-1, true));
  $('#next').addEventListener('click', () => changeTrack(1, true));
  $('#miniPlay').addEventListener('click', togglePlay);
  $('#miniPrevious').addEventListener('click', () => changeTrack(-1, true));
  $('#miniNext').addEventListener('click', () => changeTrack(1, true));
  $('#miniQueue').addEventListener('click', () => openPlayQueue({ returnFocus: '#miniQueue' }));
  $('#miniPlayerOpen').addEventListener('click', () => switchView('player'));
  $('#likeButton').addEventListener('click', toggleLike);
  $('#queueButton').addEventListener('click', openPlayQueue);
  $('#recommendPlay').addEventListener('click', () => startRecommendedPlayback());
  $('#queueClose').addEventListener('click', closePlayQueue);
  $('#queueBackdrop').addEventListener('click', closePlayQueue);
  $('#queueClear').addEventListener('click', clearActiveQueueTab);
  $('#queueUndo').addEventListener('click', () => restoreQueueEdit('undo'));
  $('#queueRedo').addEventListener('click', () => restoreQueueEdit('redo'));
  $$('#queueTabs [data-queue-tab]').forEach((button) => {
    button.addEventListener('click', () => setQueueTab(button.dataset.queueTab));
  });
  $('#queueTabs').addEventListener('keydown', (event) => handleRovingTabs(event, '#queueTabs [data-queue-tab]'));
  $('#queueSearch').addEventListener('input', (event) => {
    $('#queueSearchClear').hidden = !$('#queueSearch').value;
    if (event.isComposing || queueSearchComposing) return;
    scheduleQueueSearch();
  });
  $('#queueSearch').addEventListener('compositionstart', () => {
    queueSearchComposing = true;
    cancelQueueSearch();
  });
  $('#queueSearch').addEventListener('compositionend', () => {
    queueSearchComposing = false;
    scheduleQueueSearch();
  });
  $('#queueSearch').addEventListener('keydown', (event) => {
    if (event.isComposing || queueSearchComposing || event.keyCode === 229) { event.stopPropagation(); return; }
    if (event.key === 'Escape' && ($('#queueSearch').value || state.queueQuery)) {
      event.preventDefault();
      event.stopPropagation();
      filterPlayQueue('');
    }
  });
  $('#queueSearchClear').addEventListener('click', () => {
    filterPlayQueue('');
    $('#queueSearch').focus({ preventScroll: true });
  });
  $('#queueDrawer').addEventListener('keydown', (event) => {
    if (event.isComposing || queueSearchComposing || event.keyCode === 229) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      event.stopPropagation();
      $('#queueSearch').focus({ preventScroll: true });
      $('#queueSearch').select();
    }
  });
  $('#streamLoadingCancel').addEventListener('click', cancelStreamLoading);
  $('#openPanel').addEventListener('click', openPanel);
  $('#closePanel').addEventListener('click', closePanel);
  $('#panelBackdrop').addEventListener('click', closePanel);
  $('#shortcutGuideButton').addEventListener('click', toggleShortcutGuide);
  $('#shortcutGuideClose').addEventListener('click', closeShortcutGuide);
  $('#shortcutOverlay').addEventListener('click', (event) => {
    if (event.target === $('#shortcutOverlay')) closeShortcutGuide();
  });
  $('#commandCenterButton').addEventListener('click', openCommandCenter);
  $('#commandClose').addEventListener('click', () => closeCommandCenter());
  $('#commandCenter').addEventListener('click', (event) => {
    if (event.target === $('#commandCenter')) closeCommandCenter();
    const command = event.target.closest?.('[data-command]');
    if (command) executeCommand(command.dataset.command);
  });
  $('#commandSearch').addEventListener('input', filterCommands);
  $('#commandSearch').addEventListener('keydown', handleCommandKey);
  $$('#panelTabs [data-panel-tab]').forEach((button) => {
    button.addEventListener('click', () => setPanelTab(button.dataset.panelTab));
  });
  $('#panelTabs').addEventListener('keydown', (event) => handleRovingTabs(event, '#panelTabs [data-panel-tab]'));

  $$('.nav-item').forEach((button) => button.addEventListener('click', () => switchView(button.dataset.view)));
  $$('.theme').forEach((button) => button.addEventListener('click', () => applyTheme(button.dataset.theme)));
  $$('.scene').forEach((button) => {
    button.addEventListener('click',()=>applySceneFromBrowser(button.dataset.scene));
  });
  $('#sceneFavoriteToggle').addEventListener('click', toggleCurrentSceneFavorite);
  $('#sceneFavoritesFilter').addEventListener('click', toggleSceneFavoritesFilter);
  $$('button[data-atmosphere]').forEach((button) => button.addEventListener('click', () => setAtmosphere(button.dataset.atmosphere)));
  $('#atmosphereTune').addEventListener('click',()=>{
    if(state.atmosphere==='none'){toast('先选择一种环境粒子，再调整参数');return;}
    UiLayout.openDestination('visual:.tune-setting');
  });
  $$('[data-ambient-preset]').forEach((button) => button.addEventListener('click', () => applyAmbientPreset(button.dataset.ambientPreset)));
  $$('[data-quality]').forEach((button) => button.addEventListener('click', () => setQuality(button.dataset.quality)));
  $$('[data-frame-limit]').forEach((button) => button.addEventListener('click', () => setFrameRateLimit(Number(button.dataset.frameLimit))));
  $$('[data-external]').forEach((button) => button.addEventListener('click', () => window.ripple.openExternal(button.dataset.external)));

  $('#intensity').addEventListener('input', (event) => {
    state.intensity = Number(event.target.value);
    $('#intensityValue').textContent = `${state.intensity}%`;
    document.body.classList.toggle('reduced-motion', state.intensity === 0);
    if (state.intensity === 0) { window.SceneTransitions.cancel(); window.ParticleMotes?.clear(); }
    localStorage.setItem('ripple-intensity', state.intensity);
    if (state.atmosphere === 'glass') {
      ensureRainRenderer()?.setVisible(rainEffectAllowed());
    }
    syncRange(event.target);
    requestVisualPreview();
  });
  $('#response').addEventListener('input', (event) => {
    state.response = Number(event.target.value);
    $('#responseValue').textContent = `${state.response}%`;
    localStorage.setItem('ripple-response', state.response);
    syncRange(event.target);
    requestVisualPreview();
  });
  $('#glow').addEventListener('input', (event) => {
    state.glow = Number(event.target.value);
    $('#glowValue').textContent = `${state.glow}%`;
    localStorage.setItem('ripple-glow', state.glow);
    syncRange(event.target);
    requestVisualPreview();
  });
  $('#density').addEventListener('input', (event) => {
    state.density = Number(event.target.value);
    $('#densityValue').textContent = `${state.density}%`;
    localStorage.setItem('ripple-density', state.density);
    syncRange(event.target);
    requestVisualPreview();
  });
  $('#hue').addEventListener('input', (event) => {
    state.hue = Number(event.target.value);
    $('#hueValue').textContent = `${state.hue}°`;
    localStorage.setItem('ripple-hue', state.hue);
    syncRange(event.target);
    applyHue();
    requestVisualPreview();
  });
  $$('#materialSwitch button').forEach((button) => button.addEventListener('click', () => applyMaterial(button.dataset.material)));
  $$('#materialLevelSwitch button').forEach((button) => button.addEventListener('click', () => setMaterialLevel(button.dataset.materialLevel)));
  $$('#motionStyleSwitch button').forEach((button) => button.addEventListener('click', () => applyMotionStyle(button.dataset.motionStyle)));
  $('#spatialDepth').addEventListener('input', (event) => applySpatialDepth(event.target.valueAsNumber));
  $('#chooseWallpaper').addEventListener('click', async () => {
    const result = await window.ripple.chooseWallpaper?.();
    const descriptor = typeof result === 'string' ? { url: result, type: 'image' } : result;
    if (!descriptor?.url) return;
    leaveNativeWallpaper();
    storeWallpaperDescriptor(descriptor);
    toast(state.wallpaperType === 'video' ? '动态视频壁纸已更新' : '壁纸已更新');
  });
  $('#clearWallpaper').addEventListener('click', () => {
    disableWallpaper('已清除自定义壁纸并恢复默认背景');
  });
  $$('#wallpaperFit button').forEach((button) => button.addEventListener('click', () => {
    state.wallpaperFit = button.dataset.wallpaperFit;
    localStorage.setItem('ripple-wallpaper-fit', state.wallpaperFit);
    applyWallpaperOptions();
  }));
  $('#wallpaperDim').addEventListener('input', (event) => {
    state.wallpaperDim = Number(event.target.value);
    localStorage.setItem('ripple-wallpaper-dim', state.wallpaperDim);
    applyWallpaperOptions();
  });
  $('#wallpaperBlur').addEventListener('input', (event) => {
    state.wallpaperBlur = Number(event.target.value);
    localStorage.setItem('ripple-wallpaper-blur', state.wallpaperBlur);
    applyWallpaperOptions();
  });
  $$('[data-wallpaper-layer]').forEach((button) => button.addEventListener('click', () => {
    setWallpaperLayerMode(button.dataset.wallpaperLayer);
  }));
  $('#weConnect').addEventListener('click', async () => {
    const result = await loadWallpaperEngineLibrary();
    updateWallpaperEngineStatus(result);
    toast(state.wallpaperProjects.length ? `已刷新 ${state.wallpaperProjects.length} 个壁纸项目` : '没有找到可读取的 Wallpaper 项目');
  });
  $('#weSearch').addEventListener('input',renderWallpaperEngineLibrary);
  $('#weKind').addEventListener('change',renderWallpaperEngineLibrary);
  $('#weInteraction').addEventListener('click', async () => {
    if (state.wallpaperType !== 'web' || !state.wallpaper) {
      toast('只有内嵌 Web 互动壁纸支持画面互动');
      return;
    }
    await setWallpaperInteractionMode(!state.wallpaperInteraction);
  });
  $('#weDisableWallpaper').addEventListener('click', () => {
    disableWallpaper('已关闭 Wallpaper 壁纸，恢复 Ripple 自带背景与动效');
  });
  $('#wallpaperInteractionExit').addEventListener('click', () => setWallpaperInteractionMode(false));
  $('#weReadProject').addEventListener('click', async () => {
    const result = await window.ripple.wallpaperEngineBrowseProject?.();
    if (!result?.ok) {
      if (!result?.canceled) toast(result?.error || '无法读取 Wallpaper Engine 项目');
      return;
    }
    if (result.projectPath) {
      const activated = await requestWallpaperEngineActivation(result.projectPath);
      if (activated?.stale) return;
      if (activated?.ok) {
        const applied = await activateEmbeddedWallpaper(activated.descriptor, result.projectPath);
        if (!applied?.ok) return;
        toast(`${activated.descriptor?.fallback ? '该项目使用预览：' : '已在 Ripple 内运行：'}${result.name || '壁纸'}`);
        await loadWallpaperEngineLibrary();
        return;
      }
    }
    leaveNativeWallpaper();
    storeWallpaperDescriptor(result);
    toast(`${result.warning || '已读取 Wallpaper Engine 项目'}：${result.name || '壁纸'}`);
  });
  bindSceneDirector();
  $('#toggleComfort').addEventListener('click', () => {
    state.comfortMotion = !state.comfortMotion;
    localStorage.setItem('ripple-comfort-motion', state.comfortMotion ? '1' : '0');
    syncComfortMotion();
    syncToggleButtons();
    scheduleFocusVisibilityCheck();
    toast(state.comfortMotion ? '舒适动效已开启：已限制强闪和突发缩放' : '舒适动效已关闭');
  });
  $('#lyricScaleImmersive').addEventListener('input', (event) => {
    state.lyricScaleImmersive = Number(event.target.value);
    $('#lyricScaleImmersiveValue').textContent = `${state.lyricScaleImmersive}%`;
    localStorage.setItem('ripple-lyric-scale-im', state.lyricScaleImmersive);
    syncRange(event.target);
    applyLyricScale();
  });
  $('#lyricScaleLite').addEventListener('input', (event) => {
    state.lyricScaleLite = Number(event.target.value);
    $('#lyricScaleLiteValue').textContent = `${state.lyricScaleLite}%`;
    localStorage.setItem('ripple-lyric-scale-lite', state.lyricScaleLite);
    syncRange(event.target);
    applyLyricScale();
  });
  $('#desktopLyricScale').addEventListener('input', (event) => {
    setDesktopLyricScale(Number(event.target.value), false);
  });
  const desktopEntrance=$('#desktopLyricEntrance');
  desktopEntrance.value=localStorage.getItem('ripple-desktop-lyric-entrance')||'shared';
  if(!desktopEntrance.value)desktopEntrance.value='fade';
  desktopEntrance.addEventListener('change',()=>{
    localStorage.setItem('ripple-desktop-lyric-entrance',desktopEntrance.value);
    syncDesktopLyrics(true);
  });
  const desktopLayout=$('#desktopLyricLayout');
  desktopLayout.value=localStorage.getItem('ripple-desktop-lyric-layout')||'auto';
  if(!desktopLayout.value)desktopLayout.value='auto';
  const desktopGroupPanel=$('#desktopLyricGroups');
  const desktopGroupFields=[...desktopGroupPanel.querySelectorAll('select[data-group-key]')];
  const desktopGroupKey='ripple-desktop-lyric-groups';
  let savedDesktopGroups;
  try{savedDesktopGroups=JSON.parse(localStorage.getItem(desktopGroupKey)||'{}');}catch{}
  state.desktopLyrics.groups=LyricPresentation.desktopGroupProfile(savedDesktopGroups);
  const showDesktopGroups=()=>{
    desktopGroupPanel.hidden=desktopLayout.value!=='groups';
    for(const field of desktopGroupPanel.querySelectorAll('[data-next-group]'))field.hidden=state.desktopLyrics.groups.count!==2;
  };
  for(const field of desktopGroupFields){
    const key=field.dataset.groupKey;
    if(key!=='count'){
      const choices=key.toLowerCase().endsWith('small')?LyricPresentation.desktopSmallChoices:LyricPresentation.desktopLargeChoices;
      for(const [value,label] of choices)field.add(new Option(label,value));
    }
    field.value=state.desktopLyrics.groups[key];
  }
  desktopGroupPanel.addEventListener('change',()=>{
    const values=Object.fromEntries(desktopGroupFields.map(field=>[field.dataset.groupKey,field.value]));
    state.desktopLyrics.groups=LyricPresentation.desktopGroupProfile(values);
    localStorage.setItem(desktopGroupKey,JSON.stringify(state.desktopLyrics.groups));
    showDesktopGroups();
    syncDesktopLyrics(true);
  });
  showDesktopGroups();
  desktopLayout.addEventListener('change',()=>{
    localStorage.setItem('ripple-desktop-lyric-layout',desktopLayout.value);
    showDesktopGroups();
    syncDesktopLyrics(true);
  });
  const desktopSubtitlePreview=$('#desktopSubtitlePreview');
  desktopSubtitlePreview.checked=localStorage.getItem('ripple-desktop-subtitle-preview')==='1';
  desktopSubtitlePreview.addEventListener('change',()=>{
    localStorage.setItem('ripple-desktop-subtitle-preview',desktopSubtitlePreview.checked?'1':'0');
    syncDesktopLyrics(true);
  });
  $('#clearOnlineCache').addEventListener('click', () => clearCacheScope('online'));
  $('#clearOfflineCache').addEventListener('click', () => clearCacheScope('offline'));
  $('#settingsExport').addEventListener('click', exportPortableSettings);
  $('#settingsImport').addEventListener('click', importPortableSettings);
  $('#mineRefresh').addEventListener('click', () => loadMyPlaylists(true));
  $('#mineBack').addEventListener('click', () => {
    if (state.mineNetworkId) void window.ripple.netTaskCancel?.(state.mineNetworkId).catch(() => {});
    state.mineDetailOperation += 1;
    saveViewScroll('mine');
    $('#mineDetail').hidden = true;
    $('#mineHome').hidden = false;
    requestAnimationFrame(() => restoreViewScroll('mine'));
  });
  $('#minePlayAll').addEventListener('click', () => playAllMineTracks());
  $('#mineNeteaseLoginBtn').addEventListener('click', () => {
    if (state.mine.netease?.logged) loadMyPlaylists(true);
    else connectPlatform('netease');
  });
  $('#mineQqLoginBtn').addEventListener('click', () => {
    if (state.mine.qq?.credentialPresent && state.mine.qq?.verificationUnavailable) checkPlatformLogin('qq');
    else if (state.mine.qq?.logged) loadMyPlaylists(true);
    else connectPlatform('qq');
  });
  $('#mineKugouLoginBtn').addEventListener('click', () => {
    if (state.mine.kugou?.credentialPresent && state.mine.kugou?.verificationUnavailable) checkPlatformLogin('kugou');
    else if (state.mine.kugou?.logged) loadMyPlaylists(true);
    else connectPlatform('kugou');
  });
  // 材质精调：拖动时自动匹配最接近的轻盈 / 平衡 / 浓郁档位。
  $('#matStrength').addEventListener('input', (event) => {
    state.matStrength = Number(event.target.value);
    $('#matStrengthValue').textContent = `${state.matStrength}%`;
    localStorage.setItem('ripple-material-strength', state.matStrength);
    state.materialLevel = state.matStrength < 84 ? 'soft' : state.matStrength > 117 ? 'deep' : 'balanced';
    localStorage.setItem('ripple-material-level', state.materialLevel);
    syncMaterialLevelButtons();
    syncRange(event.target);
    applyMaterialVars();
  });
  // 播放模式：顺序 → 循环 → 单曲 → 随机
  $('#playMode').addEventListener('click', cyclePlayMode);
  $('#volume').addEventListener('input', (event) => setVolume(Number(event.target.value)));
  $('#volumeMute').addEventListener('click', toggleMute);
  $('#transportFx').addEventListener('click', () => {
    openPanel('audio');
    setTimeout(() => $('.eq-setting')?.scrollIntoView({ behavior: motionAllowed() ? 'smooth' : 'auto', block: 'center' }), 120);
  });
  $('#openNoiseFromPanel').addEventListener('click', (event) => {
    event.stopPropagation();
    switchView('player');
    closePanel();
    $('#noiseMenu').hidden = false;
  });
  $('#noiseQuick').addEventListener('click', (event) => {
    event.stopPropagation();
    $('#sleepMenu').hidden = true;
    $('#noiseMenu').hidden = !$('#noiseMenu').hidden;
  });
  $('#noiseToggle').addEventListener('click', () => {
    if (state.noiseEnabled) stopNoise(true);
    else startNoise();
  });
  $$('[data-noise-preset]').forEach((button) => {
    button.addEventListener('click', () => setNoisePreset(button.dataset.noisePreset));
  });
  $$('[data-noise-mode]').forEach((button) => {
    button.addEventListener('click', () => setNoiseMode(button.dataset.noiseMode));
  });
  $('#noiseVolume').addEventListener('input', (event) => setNoiseVolume(event.target.value));
  $('#sleepTimer').addEventListener('click', (event) => {
    event.stopPropagation();
    $('#noiseMenu').hidden = true;
    $('#sleepMenu').hidden = !$('#sleepMenu').hidden;
  });
  $$('#sleepMenu [data-sleep]').forEach((button) => button.addEventListener('click', () => {
    setSleepTimer(button.dataset.sleep);
    $('#sleepMenu').hidden = true;
  }));
  document.addEventListener('click', (event) => {
    if (!event.target.closest('#sleepMenu, #sleepTimer')) $('#sleepMenu').hidden = true;
    if (!event.target.closest('#noiseMenu, #noiseQuick')) $('#noiseMenu').hidden = true;
  });
  // 音效预设
  $$('#audioFxSwitch button').forEach((button) => button.addEventListener('click', () => setAudioFx(button.dataset.fx)));
  $$('#eqPresets button').forEach((button) => button.addEventListener('click', () => setEqPreset(button.dataset.eq)));
  $$('#eqBands input').forEach((input) => input.addEventListener('input', () => {
    const index = Number(input.dataset.eqBand);
    state.eqGains[index] = Number(input.value);
    state.eqPreset = 'custom';
    localStorage.setItem('ripple-eq-preset', state.eqPreset);
    localStorage.setItem('ripple-eq-gains', JSON.stringify(state.eqGains));
    applyEqGains();
    syncEqUi();
  }));
  // 个人音乐坞：我的歌单 / 每日 30 首 / 我喜欢。
  $('#quickLiked').addEventListener('click', openLikedSheet);
  $('#quickDaily').addEventListener('click', openDailySheet);
  $('#quickMine').addEventListener('click', () => switchView('mine'));
  $('#quickAiRadio').addEventListener('click', openAiRadio);
  $('#aiRadioBack').addEventListener('click', closeAiRadio);
  $('#aiRadioPlay').addEventListener('click', playAiRadio);
  $$('#aiRadioStyles [data-radio-style]').forEach((button) => button.addEventListener('click', () => buildAiRadio(button.dataset.radioStyle)));
  $('#sheetBack').addEventListener('click', closeLibrarySheet);
  $$('#libraryFacet [data-library-facet]').forEach((button) => button.addEventListener('click', () => {
    state.libraryFacet = button.dataset.libraryFacet;
    state.libraryGroup = '';
    state.libraryRenderLimit = 120;
    localStorage.setItem('ripple-library-facet', state.libraryFacet);
    renderTrackList();
  }));
  $$('#librarySource [data-library-source]').forEach((button) => button.addEventListener('click', () => {
    state.librarySource = button.dataset.librarySource;
    state.libraryGroup = '';
    state.libraryRenderLimit = 120;
    localStorage.setItem('ripple-library-source', state.librarySource);
    renderTrackList();
  }));
  $('#trackTitle').addEventListener('click', () => searchRelatedTrack('title'));
  $('#trackArtist').addEventListener('click', () => searchRelatedTrack('artist'));
  $('#interactionHint').addEventListener('click', () => triggerSceneInteraction());
  $('#desktopLyricsToggle').addEventListener('click', async () => {
    const status = await window.ripple.desktopLyricsToggle?.(!state.desktopLyrics.visible);
    syncDesktopLyricsStatus(status);
    syncDesktopLyrics(true);
  });
  $('#desktopLyricsLock').addEventListener('click', async () => {
    const status = await window.ripple.desktopLyricsLock?.(!state.desktopLyrics.locked);
    syncDesktopLyricsStatus(status);
  });
  $('#trackDetailClose').addEventListener('click', closeTrackDetail);
  $('#trackDetailOverlay').addEventListener('click', (event) => {
    if (event.target === $('#trackDetailOverlay')) closeTrackDetail();
  });
  $('#trackDetailSearchTitle').addEventListener('click', () => {
    closeTrackDetail();
    searchRelatedTrack('title');
  });
  $('#trackDetailSearchArtist').addEventListener('click', () => {
    closeTrackDetail();
    searchRelatedTrack('artist');
  });
  $('#trackDetailArtist').addEventListener('click', () => {
    closeTrackDetail();
    searchRelatedTrack('artist');
  });
  $('#trackDetailLike').addEventListener('click', () => {
    toggleLike();
    renderTrackDetail();
  });
  $('#trackDetailOfficial').addEventListener('click', () => {
    const track = state.tracks[state.current];
    if (track?.pageUrl) window.ripple.openPage(track.pageUrl);
  });
  // 热门发现榜单切换
  $$('#chartChips button').forEach((button) => button.addEventListener('click', () => loadOnlineChart(button.dataset.chart, true)));
  // 赛博像素柱自由视角：拖拽旋转 + 滚轮缩放（仅在 free 模式且未点中交互控件时）
  const stage = $('#playerView');
  const avoidsSceneInput = target => target.closest('button, input, select, textarea, a, [contenteditable], .cover-wrap, .transport, .mode-header, .suggest-chip, .track-copy, .lyric-container, .lyric-area, #lyrics, #lyricStage, #focusLyric, .room-toolbar, #collageViewport, #vinylRoom');
  const dragScenes = ['reeds','ink_wash','bamboo_dawn'];
  let sceneDrag = null, sceneDragAt = 0, suppressBambooClickUntil = 0;
  stage.addEventListener('pointerdown', (event) => {
    if (avoidsSceneInput(event.target)) return;
    if (dragScenes.includes(state.scene) && event.button === 0) {
      if(state.scene==='bamboo_dawn'&&!document.body.classList.contains('bamboo-visible'))return;
      sceneDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, scene: state.scene, stirred: false };
      if (event.isTrusted) stage.setPointerCapture(event.pointerId);
      return;
    }
    if (state.scene !== 'cyber' || state.cyberCam !== 'free') return;
    if (event.target.closest('button, input, .cover-wrap, .transport, .mode-header, .suggest-chip')) return;
    state.cyberDrag = {
      x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY,
      yaw: state.cyberYaw, pitch: state.cyberPitch
    };
    state.cyberInertiaYaw = 0;
    state.cyberInertiaPitch = 0;
    if (event.isTrusted) stage.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove', (event) => {
    if (sceneDrag && event.pointerId === sceneDrag.id && sceneDrag.scene === state.scene) {
      if (!sceneDrag.stirred && performance.now()-sceneDragAt>=120 && Math.hypot(event.clientX-sceneDrag.x,event.clientY-sceneDrag.y)>=6) {
        const side = Math.sign(event.clientX-sceneDrag.x) || 1;
        sceneDragAt=performance.now();sceneDrag.x=event.clientX;sceneDrag.y=event.clientY;
        const stirred=triggerSceneInteraction(event,side);
        if(state.scene==='bamboo_dawn'&&stirred)sceneDrag.stirred=true;
      }
      return;
    }
    if (!state.cyberDrag) return;
    state.cyberInertiaYaw = (event.clientX - state.cyberDrag.lastX) * .0018;
    state.cyberInertiaPitch = (event.clientY - state.cyberDrag.lastY) * .0012;
    state.cyberDrag.lastX = event.clientX;
    state.cyberDrag.lastY = event.clientY;
    state.cyberYaw = state.cyberDrag.yaw + (event.clientX - state.cyberDrag.x) * .006;
    state.cyberPitch = Math.max(.12, Math.min(1.35, state.cyberDrag.pitch + (event.clientY - state.cyberDrag.y) * .004));
  });
  stage.addEventListener('pointerup', () => {
    if(sceneDrag?.scene==='bamboo_dawn'&&sceneDrag.stirred)suppressBambooClickUntil=performance.now()+100;
    state.cyberDrag=null;sceneDrag=null;
  });
  stage.addEventListener('pointercancel', () => { state.cyberDrag = null; sceneDrag = null; });
  stage.addEventListener('wheel', (event) => {
    if (state.scene !== 'cyber' || state.cyberCam !== 'free') return;
    if (avoidsSceneInput(event.target)) return;
    state.cyberTargetDist = Math.max(420, Math.min(1400, state.cyberTargetDist + event.deltaY * .62));
  }, { passive: true });
  stage.addEventListener('dblclick', (event) => {
    if (state.scene !== 'cyber' || state.cyberCam !== 'free') return;
    if (avoidsSceneInput(event.target)) return;
    if (event.target.closest('button, input, .cover-wrap, .transport, .mode-header')) return;
    resetCyberCamera();
    toast('自由镜头已复位');
  });
  stage.addEventListener('click', (event) => {
    if (!INTERACTIVE_SCENES[state.scene] || window.ListeningStudio?.scenicStage()) return;
    if (avoidsSceneInput(event.target)) return;
    if(state.scene==='bamboo_dawn'&&event.detail&&performance.now()<suppressBambooClickUntil)return;
    if (event.target.closest('button, input, .cover-wrap, .transport, .mode-header, .track-copy')) return;
    triggerSceneInteraction(event);
  });

  PlaybackTimeline.init();

  audio.addEventListener('loadedmetadata', () => {
    $('#duration').textContent = formatTime(audio.duration);
    updateTrackDuration(state.current, audio.duration);
    restorePlaybackPosition();
    syncMediaPositionState(true);
    syncMiniPlayer();
  });
  audio.addEventListener('timeupdate', () => {
    clearPlaybackStallWatchdog();
    updateProgress();
  });
  audio.addEventListener('seeking', () => {
    lyricSeekRevision++;
    clearPlayerLyricHandoff();
    syncDesktopLyrics(true);
  });
  audio.addEventListener('seeked', () => {
    updateLyricsDisplay();
    window.ListeningStudio?.frame();
    window.ListeningStudio?.stageFrame();
    scheduleRenderTick();
    syncDesktopLyrics(true);
  });
  audio.addEventListener('seeked', () => window.AudioVisualFeatures.reset(state.tracks[state.current]?.id || '',state.trackSelectionGeneration));
  audio.addEventListener('play', () => setPlaying(true));
  audio.addEventListener('playing', () => {
    clearPlaybackStallWatchdog();
    finishStreamPlayback();
    syncDesktopLyrics(true);
    // Reaching `playing` proves the automatically selected candidate is good;
    // later network stalls should not keep skipping an otherwise valid song.
    state.autoAdvanceSession = null;
  });
  audio.addEventListener('canplay', clearPlaybackStallWatchdog);
  audio.addEventListener('waiting', () => {
    schedulePlaybackStallRecovery();
    syncDesktopLyrics(true);
  });
  audio.addEventListener('ratechange', () => syncDesktopLyrics(true));
  audio.addEventListener('stalled', schedulePlaybackStallRecovery);
  audio.addEventListener('pause', () => {
    clearPlaybackStallWatchdog();
    persistPlaybackPosition(true);
    setPlaying(false);
  });
  audio.addEventListener('ended', () => {
    clearPlaybackStallWatchdog();
    clearPlaybackPosition(state.tracks[state.current]?.id);
    handleTrackEnded();
  });
  audio.addEventListener('error', async () => {
    clearPlaybackStallWatchdog();
    const track = state.tracks[state.current];
    const trackId = track?.id || '';
    const intentGeneration = state.playbackIntentGeneration;
    if (!state.playbackWanted && !state.autoAdvanceSession) return;
    if (track?.source && !navigator.onLine) {
      state.playbackRecoveryPending = trackId;
      if (!await handleAutoAdvanceFailure(track)) toast('网络已断开，在线播放正在等待连接恢复');
      return;
    }
    if (track?.source && state.streamRetryTrack !== track.id) {
      state.streamRetryTrack = track.id;
      const retryGeneration = ++state.streamRetryGeneration;
      track.streamResolvedAt = 0;
      delete track.lastStreamFailure;
      const refreshed = await refreshOnlineTrackStream(track, { quiet: true });
      if (state.tracks[state.current]?.id !== trackId
        || !state.playbackWanted || state.playbackIntentGeneration !== intentGeneration) return;
      if (refreshed && state.tracks[state.current]?.id === trackId
        && state.playbackWanted && state.playbackIntentGeneration === intentGeneration) {
        await playAudio({ expectedGeneration: intentGeneration, expectedTrackId: trackId });
        setTimeout(() => {
          if (state.streamRetryGeneration === retryGeneration && state.streamRetryTrack === trackId) {
            state.streamRetryTrack = '';
          }
        }, 12000);
        return;
      }
      if (!refreshed && !track.lastStreamFailure) return;
    }
    if (track && state.tracks[state.current]?.id === trackId
      && await handleAutoAdvanceFailure(track)) return;
    setPlaybackIntent(false);
    if (track?.source || track?.pageUrl) {
      showPlayError(`「${track.title}」在线播放失败：可能无版权、需要会员或网络受限`, track.pageUrl, null, { track });
    } else {
      toast('无法播放这个文件，请确认格式受系统支持');
    }
  });

  window.addEventListener('resize', scheduleViewportUpdate, { passive: true });
  window.addEventListener('online', () => syncConnectivityStatus(true));
  window.addEventListener('offline', () => syncConnectivityStatus(true));
  window.addEventListener('error', (event) => reportRecoverableRuntimeFault('error', event.error || event.message));
  window.addEventListener('unhandledrejection', (event) => reportRecoverableRuntimeFault('promise', event.reason));
  window.addEventListener('keydown', keyboardShortcuts);
  window.addEventListener('message', (event) => {
    handleWallpaperFrameMessage(event);
  });
  document.addEventListener('visibilitychange', () => {
    // Reset to 0 instead of performance.now(): the next rAF timestamp may be
    // on a different (earlier) clock, and the dt clamp already absorbs the
    // hidden-period gap.
    state.lastFrame = 0;
    state.lastDraw = 0;
    document.body.classList.toggle('runtime-suspended', document.hidden);
    postWallpaperMedia('paused',{paused:document.hidden});
    if (document.hidden) {
      window.SceneTransitions.cancel();
      const wallpaperVideo = $('#wallpaperVideo');
      state.wallpaperVideoResumeOnVisible = Boolean(wallpaperVideo && !wallpaperVideo.paused && state.wallpaperType === 'video');
      if (state.wallpaperVideoResumeOnVisible) wallpaperVideo.pause();
      stopRenderLoop();
      clearTimeout(state.focusVisibilityTimer);
      state.focusVisibilityTimer = 0;
      state.focusVisibilityDueAt = 0;
      flushLibraryPersistence();
    } else {
      if (state.wallpaperVideoResumeOnVisible && state.wallpaperType === 'video') {
        $('#wallpaperVideo')?.play().catch(() => {});
      }
      state.wallpaperVideoResumeOnVisible = false;
      syncVisualRendererVisibility();
      startRenderLoop();
      scheduleFocusVisibilityCheck();
      scheduleViewportUpdate();
    }
  });
  window.addEventListener('beforeunload', () => {
    saveViewScroll(state.activeView);
    persistPlaybackPosition(true);
    flushLibraryPersistence({ force: true, emergencyRecovery: true });
    stopRenderLoop();
    window.SceneTransitions.cancel();
    cyberRenderer?.destroy();
    monolithRenderer?.destroy();
    rainRenderer?.destroy();
    window.LandscapeScenes?.destroy();
    window.DeepScenes?.destroy();
    window.TitaniumScene?.destroy();
    window.SceneMaterials?.clear();
    window.SceneCinema?.destroy();window.ReedMeadow?.destroy();
    window.NextScenes?.destroy();
    state.playbackEngine?.destroy();
  });
  $('#playerView').addEventListener('pointermove', updateParallax);
  $('#playerView').addEventListener('pointerleave', resetParallax);
  $('#trackList').addEventListener('click', handleLibraryListAction);
  $('#trackList').addEventListener('keydown', handleLibraryListKeydown);
  $('#onlineList').addEventListener('click', handleOnlineListAction);
  $('#onlineList').addEventListener('keydown', handleOnlineListKeydown);
  $('#onlineList').addEventListener('scroll',()=>{const list=$('#onlineList'),more=list.querySelector('#onlineMore');if(state.activeView==='online'&&!document.hidden&&more&&more!==document.activeElement&&!more.matches(':hover')&&list.scrollHeight-list.scrollTop-list.clientHeight<180)appendOnlineResults();},{passive:true});
  $('#mineDetailList').addEventListener('click', handleMineDetailListAction);
  $('#mineDetailList').addEventListener('keydown', handleMineDetailListKeydown);
  $('#sheetList').addEventListener('click', handleSheetListAction);
  $('#sheetList').addEventListener('keydown', handleSheetListKeydown);
  $('#librarySearch').addEventListener('input', (event) => {
    syncLibrarySearch();
    if (event.isComposing || librarySearchComposing) return;
    state.libraryRenderLimit = 120;
    scheduleLibraryRender();
  });
  $('#librarySearch').addEventListener('compositionstart', () => {
    librarySearchComposing = true;
    clearTimeout(librarySearchDebounce);
    $('#trackList').removeAttribute('aria-busy');
  });
  $('#librarySearch').addEventListener('compositionend', () => {
    librarySearchComposing = false;
    state.libraryRenderLimit = 120;
    syncLibrarySearch(); scheduleLibraryRender();
  });
  $('#librarySearchClear').addEventListener('click', clearLibrarySearch);
  $('#librarySearch').addEventListener('change', () => rememberSearch('library', $('#librarySearch').value));
  $('#librarySearch').addEventListener('keydown', (event) => {
    if ((event.key !== 'ArrowDown' && event.key !== 'Enter') || event.isComposing || librarySearchComposing
      || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (librarySearchDebounce) renderTrackList();
    const first = $('#trackList').querySelector('.track-row,.library-group-card');
    if (!first) return;
    event.preventDefault();
    focusListItem(first);
  });
  $('#onlineSearch').addEventListener('input', handleOnlineInput);
  $('#onlineSearch').addEventListener('change', () => rememberSearch('online', $('#onlineSearch').value));
  $('#onlineSearch').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') rememberSearch('online', $('#onlineSearch').value);
  });
  $$('#onlineSourceSwitch [data-online-source]').forEach((button) => button.addEventListener('click', () => {
    const source = button.dataset.onlineSource;
    if (source === 'navidrome' && !navidromeConnection.connected) openNavidromeDialog();
    else selectOnlineSource(source);
  }));
  bindNavidromeControls();
  $$('#audioQualitySwitch [data-audio-quality]').forEach((button) => button.addEventListener('click', () => {
    cancelStreamPreflight();
    state.audioQuality = button.dataset.audioQuality;
    localStorage.setItem('ripple-audio-quality', state.audioQuality);
    syncOnlineControls();
    toast(`在线播放音质：${button.textContent}`);
  }));
  $('#onlinePreflight').addEventListener('change', (event) => {
    state.streamPreflightEnabled = event.target.checked;
    localStorage.setItem('ripple-stream-preflight', state.streamPreflightEnabled ? '1' : '0');
    if (!state.streamPreflightEnabled) cancelStreamPreflight();
  });
  $('#clearOnlineHistory').addEventListener('click', () => {
    state.searchHistory.online = [];
    localStorage.removeItem('ripple-search-online');
    renderSearchHistory();
  });
  $('#onlineSearchHistory').addEventListener('click', (event) => {
    const button = event.target.closest('[data-history-query]');
    if (!button) return;
    $('#onlineSearch').value = button.dataset.historyQuery;
    runOnlineSearch(button.dataset.historyQuery);
  });
  $('#lyricToggle').addEventListener('click', () => toggleLyricStage());
  $('#closeLyricStage').addEventListener('click', closeLyricReading);
  $('#playErrorOpen').addEventListener('click', () => {
    if (state.playErrorUrl) window.ripple.openPage(state.playErrorUrl);
    hidePlayError();
  });
  $('#playErrorClose').addEventListener('click', hidePlayError);
  $('#playErrorRetry').addEventListener('click', () => {
    const retry = playErrorRetry;
    hidePlayError();
    retry?.();
  });
  $('#playErrorAlternates').addEventListener('click', () => void findPlayErrorAlternates());
  $('#toggleTrans').addEventListener('click', () => {
    state.lyricTrans = !state.lyricTrans;
    localStorage.setItem('ripple-lyric-trans', state.lyricTrans ? '1' : '0');
    syncToggleButtons();
    state.lyricIndex = -2;
    setLyrics(state.lyrics);
    toast(state.lyricTrans ? '歌词翻译已开启' : '歌词翻译已关闭');
  });
  $('#toggleAutoHide').addEventListener('click', () => {
    state.autoHide = !state.autoHide;
    localStorage.setItem('ripple-auto-hide', state.autoHide ? '1' : '0');
    syncToggleButtons();
    if (!state.autoHide) setFocusHidden(false);
    scheduleFocusVisibilityCheck();
    toast(state.autoHide ? '沉浸时将自动隐藏控件' : '沉浸控件保持显示');
  });
  $('#toggleAlwaysLyric').addEventListener('click', () => {
    state.alwaysLyric = !state.alwaysLyric;
    localStorage.setItem('ripple-always-lyric', state.alwaysLyric ? '1' : '0');
    syncToggleButtons();
    document.body.classList.toggle('always-lyric', state.alwaysLyric);
    toast(state.alwaysLyric ? '专注歌词将显示译文' : '专注歌词仅显示原文');
  });
  $$('[data-platform-open]').forEach((button) => button.addEventListener('click', () => connectPlatform(button.dataset.platformOpen)));
  $('#neteaseLogin').addEventListener('click', () => connectPlatform('netease'));
  $('#qqLogin').addEventListener('click', () => connectPlatform('qq'));
  $('#kugouLogin').addEventListener('click', () => connectPlatform('kugou'));
  $('#authCheckBtn').addEventListener('click', () => checkPlatformLogin());
  $('#authRepairBtn').addEventListener('click', () => repairPlatformLogin());
  $('#authCloseBtn').addEventListener('click', () => closePlatformLogin());
  $('#neteaseLogout').addEventListener('click', () => logoutPlatform('netease'));
  $('#qqLogout').addEventListener('click', () => logoutPlatform('qq'));
  $('#kugouLogout').addEventListener('click', () => logoutPlatform('kugou'));
  $('#sceneSuggest').addEventListener('click', () => {
    const scene = $('#sceneSuggest').dataset.scene;
    if (scene) setScene(scene);
    hideSceneSuggest();
  });
  let activityPointer = null;
  window.addEventListener('pointermove', (event) => {
    // Chromium can emit a stationary pointer update after controls change
    // their layout. That update must not immediately reveal them again.
    const moved = !activityPointer || activityPointer.id !== event.pointerId
      || Math.hypot(event.screenX - activityPointer.x, event.screenY - activityPointer.y) >= .5;
    if (moved) {
      activityPointer = { id: event.pointerId, x: event.screenX, y: event.screenY };
      noteUserActivity();
    }
  }, { passive: true });
  window.addEventListener('focusin', noteUserActivity);
  window.addEventListener('pointerdown', noteUserActivity, { capture: true });
  bindCoverGestures();
  bindDrop();
  bindMediaSession();
}

async function importFiles() {
  await runLibraryImport(operationId => window.ripple.chooseAudio({ operationId }), '正在读取音乐信息…');
}

async function importFolder() {
  await runLibraryImport(operationId => window.ripple.chooseFolder({ operationId }), '正在扫描文件夹与音乐标签…');
}

function syncLibraryImportState(message = '') {
  document.body.classList.toggle('library-importing', state.libraryImporting);
  $('#cancelLibraryImport').hidden = !state.libraryImporting;
  $('#cancelLibraryImport').disabled = state.libraryImportCanceled;
  ['#addFiles', '#addFolder', '#libraryAdd', '#emptyAdd'].forEach((selector) => {
    const button = $(selector);
    if (!button) return;
    button.disabled = state.libraryImporting;
    button.setAttribute('aria-busy', String(state.libraryImporting));
  });
  if (state.libraryImporting && message) toast(message);
}

async function runLibraryImport(loader, message) {
  if (state.libraryImporting) return;
  state.libraryImporting = true;
  const operationId = `library:${Date.now()}:${Math.random().toString(36).slice(2)}`;
  state.libraryImportId = operationId;
  state.libraryImportCanceled = false;
  syncLibraryImportState(message);
  try {
    const tracks = await loader(operationId);
    if (state.libraryImportCanceled) toast('导入已取消，现有曲库保留');
    else if (Array.isArray(tracks) && tracks.length) addTracks(tracks);
  } catch (error) {
    toast(`导入失败：${error?.message || '无法读取选择的音乐'}`);
  } finally {
    state.libraryImporting = false;
    state.libraryImportId = '';
    state.libraryImportCanceled = false;
    syncLibraryImportState();
  }
}

function addTracks(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return;
  const known = new Map(state.tracks.map((track) => [track.id, track]));
  const fresh = [];
  let duplicates = 0;
  let moved = 0;
  for (const candidate of tracks) {
    if (!candidate?.id || known.has(candidate.id)) {
      const existing = known.get(candidate?.id);
      if (existing && candidate.path && candidate.path !== existing.path) {
        existing.path = candidate.path;
        existing.url = candidate.url;
        existing.contentFingerprint = candidate.contentFingerprint;
        if (candidate.replayGain) existing.replayGain = candidate.replayGain;
        moved += 1;
      }
      duplicates += 1;
      continue;
    }
    known.set(candidate.id, candidate);
    fresh.push({
      ...candidate,
      coverCacheScope: candidate.coverCacheScope
        || (candidate.path && String(candidate.coverUrl || '').startsWith('file:') ? 'offline' : undefined),
      addedAt: Number(candidate.addedAt) || Date.now()
    });
  }
  const capacity = Math.max(0, MAX_LIBRARY_TRACKS - state.tracks.length);
  const accepted = fresh.slice(0, capacity);
  const truncated = fresh.length - accepted.length;
  if (!accepted.length) {
    if (moved) {
      persistLibrary(); renderTrackList();
      if (state.current >= 0 && audio.paused) selectTrack(state.current, false);
      switchView('library'); toast(`已找回 ${moved} 首歌曲的新位置，原收藏、歌词校准与听歌记录保留`);
      return;
    }
    switchView('library');
    if (truncated) toast(`曲库已达到 ${MAX_LIBRARY_TRACKS} 首上限；本次没有写入，原有歌曲不会丢失`);
    else toast(duplicates ? '这些歌曲已经在曲库中' : '没有找到可导入的音乐');
    return;
  }
  state.tracks.push(...accepted);
  persistLibrary();
  renderTrackList();
  $('#libraryCount').textContent = state.tracks.length;
  $('#emptyState').classList.toggle('hidden', state.tracks.length > 0);
  if (state.current < 0 && state.tracks.length) selectTrack(0, true);
  switchView('library');
  const notes = [];
  if (moved) notes.push(`${moved} 首已找回新位置`);
  if (duplicates) notes.push(`${duplicates} 首已存在`);
  if (truncated) notes.push(`${truncated} 首因 ${MAX_LIBRARY_TRACKS} 首上限未写入`);
  toast(`已导入 ${accepted.length} 首音乐${notes.length ? ` · ${notes.join(' · ')}` : ''}`);
}

function appendTrackRecord(track) {
  if (!track?.id) return -1;
  const existing = state.tracks.findIndex((entry) => entry.id === track.id);
  if (existing >= 0) return existing;
  if (state.tracks.length >= MAX_LIBRARY_TRACKS) {
    toast(`曲库已达到 ${MAX_LIBRARY_TRACKS} 首上限，请先整理曲库再添加在线歌曲`);
    return -1;
  }
  state.tracks.push({ ...track, addedAt: Number(track.addedAt) || Date.now() });
  $('#libraryCount').textContent = state.tracks.length;
  $('#emptyState').classList.add('hidden');
  return state.tracks.length - 1;
}

function trackSourceKey(track) {
  return track?.source || 'local';
}

function trackGenres(track) {
  const raw = Array.isArray(track?.genre) ? track.genre : String(track?.genre || '').split(/[;,/、|]/);
  const genres = raw.map((item) => String(item || '').trim()).filter(Boolean);
  return genres.length ? [...new Set(genres)] : ['未分类'];
}

const RADIO_STYLES = {
  personal: { label: '为你精选', reason: '根据喜欢、歌手、类型与最近播放生成', energy: .5 },
  night: { label: '夜行蓝调', reason: '深夜氛围、克制节奏与柔和声线', energy: .32 },
  focus: { label: '专注流域', reason: '选择平稳、低干扰且连续性更好的歌曲', energy: .28 },
  energy: { label: '能量脉冲', reason: '强化节奏、低频与高能量曲目', energy: .82 },
  melancholy: { label: '雨夜情绪', reason: '偏向细腻、忧郁与沉浸感歌曲', energy: .38 },
  discovery: { label: '未知引力', reason: '沿着喜欢的歌手与类型探索相似新歌', energy: .54 }
};

function stableTrackNoise(track, salt = '') {
  const text = `${track?.id || track?.title || ''}|${salt}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return ((hash >>> 0) % 10000) / 10000;
}

function radioPreferenceProfile() {
  const recentOrder = new Map(state.recentTracks.map((id, index) => [id, index]));
  const artists = new Map();
  const genres = new Map();
  const liked = state.tracks.filter((track) => state.liked.has(track.id));
  const seeds = state.tracks.filter((track) => state.liked.has(track.id) || recentOrder.has(track.id));
  for (const track of seeds) {
    const recentIndex = recentOrder.get(track.id);
    const weight = (state.liked.has(track.id) ? 4 : 0) + (Number.isInteger(recentIndex) ? Math.max(.4, 2.6 - recentIndex * .08) : 0);
    const artist = String(track.artist || '未知歌手').trim();
    artists.set(artist, (artists.get(artist) || 0) + weight);
    trackGenres(track).forEach((genre) => genres.set(genre, (genres.get(genre) || 0) + weight));
  }
  const top = (map, limit = 4) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  return { recentOrder, artists, genres, topArtists: top(artists), topGenres: top(genres), likedCount: liked.length };
}

function radioKeywordScore(track, words) {
  const haystack = [track.title, track.artist, track.album, ...trackGenres(track)].join(' ').toLocaleLowerCase();
  return words.reduce((score, word) => score + (haystack.includes(word) ? 10 : 0), 0);
}

function scoreRadioTrack(track, style, profile) {
  const recentIndex = profile.recentOrder.get(track.id);
  const artistAffinity = profile.artists.get(String(track.artist || '').trim()) || 0;
  const genreAffinity = Math.max(0, ...trackGenres(track).map((genre) => profile.genres.get(genre) || 0));
  const audioEnergy = Number(track.audioProfile?.energy);
  const target = RADIO_STYLES[style]?.energy ?? .5;
  let score = stableTrackNoise(track, style) * 8 + artistAffinity * 4.2 + genreAffinity * 3.2 - window.ExperienceTools.feedbackPenalty(track);
  const reasons = [];
  const learned = window.ExperienceTools.habit(track.id);
  if (learned?.completed) reasons.push('听完反馈');
  if (learned?.skipped) reasons.push('跳过反馈已降权');
  if (state.liked.has(track.id)) { score += style === 'discovery' ? -8 : 34; reasons.push('来自我喜欢'); }
  const playCount = Math.max(0, Number(track.playCount) || 0);
  if (playCount) {
    score += style === 'discovery' ? Math.min(4, playCount) : Math.min(18, Math.log2(playCount + 1) * 6);
    if (playCount >= 3) reasons.push('常听歌曲');
  }
  if (Number.isInteger(recentIndex)) {
    score += style === 'discovery' ? Math.max(-10, 3 - recentIndex) : Math.max(1, 20 - recentIndex * .7);
    if (recentIndex < 12) reasons.push('近期常听');
  }
  if (artistAffinity > 0 && !state.liked.has(track.id)) reasons.push('偏好歌手');
  if (genreAffinity > 0) reasons.push(`偏好类型 · ${trackGenres(track)[0]}`);
  if (Number.isFinite(audioEnergy)) {
    score += Math.max(-16, 18 - Math.abs(audioEnergy - target) * 42);
    reasons.push(audioEnergy > .68 ? '高能节奏' : audioEnergy < .36 ? '平稳氛围' : '能量匹配');
  }
  if (style === 'night') score += radioKeywordScore(track, ['jazz', 'blues', 'r&b', 'soul', 'ambient', 'lo-fi', '爵士', '蓝调', '氛围', '夜']);
  if (style === 'focus') score += radioKeywordScore(track, ['instrumental', 'classical', 'ambient', 'piano', '纯音乐', '古典', '钢琴', '轻音乐']);
  if (style === 'energy') score += radioKeywordScore(track, ['rock', 'edm', 'dance', 'hip-hop', 'metal', '摇滚', '电子', '舞曲', '说唱']);
  if (style === 'melancholy') score += radioKeywordScore(track, ['ballad', 'folk', 'indie', 'blues', '民谣', '抒情', '独立', '忧郁', '雨']);
  if (style === 'discovery') {
    if (!Number.isInteger(recentIndex) && !state.liked.has(track.id)) score += 24;
    reasons.push('探索推荐');
  }
  if (!reasons.length) reasons.push('曲库相似度');
  return { score, reason: [...new Set(reasons)].slice(0, 2).join(' · '), confidence: Math.max(56, Math.min(98, Math.round(58 + score * .42))) };
}

function localRadioRows(style) {
  const profile = radioPreferenceProfile();
  const rows = state.tracks.map((track, index) => ({ track, index, ...scoreRadioTrack(track, style, profile) }))
    .filter((row) => row.track?.id && !state.radioBlocked.has(row.track.id))
    .sort((a, b) => b.score - a.score);
  return window.ExperienceTools.diversify(rows);
}

function radioProfileText(profile = radioPreferenceProfile()) {
  const artist = profile.topArtists[0]?.[0];
  const genre = profile.topGenres[0]?.[0];
  if (!state.tracks.length) return '导入或播放歌曲后，电台会逐渐理解你的偏好';
  const parts = [`已分析 ${state.tracks.length} 首`];
  if (profile.likedCount) parts.push(`${profile.likedCount} 首喜欢`);
  if (artist) parts.push(`偏好 ${artist}`);
  if (genre && genre !== '未分类') parts.push(genre);
  return parts.join(' · ');
}

function openAiRadio() {
  saveViewScroll('library');
  $('.personal-dock').hidden = true;
  $('#libraryList').hidden = true;
  $('#librarySheet').hidden = true;
  $('#aiRadioStudio').hidden = false;
  $('#aiRadioProfile').textContent = radioProfileText();
  buildAiRadio(state.radioStyle);
  requestAnimationFrame(() => restoreViewScroll('library'));
}

function closeAiRadio() {
  saveViewScroll('library');
  state.radioToken += 1;
  $('#aiRadioStudio').hidden = true;
  $('#libraryList').hidden = false;
  $('.personal-dock').hidden = false;
  requestAnimationFrame(() => restoreViewScroll('library'));
}

async function buildAiRadio(style = 'personal') {
  style = RADIO_STYLES[style] ? style : 'personal';
  state.radioStyle = style;
  localStorage.setItem('ripple-radio-style', style);
  const token = ++state.radioToken;
  $$('#aiRadioStyles [data-radio-style]').forEach((button) => button.classList.toggle('active', button.dataset.radioStyle === style));
  state.radioRows = localRadioRows(style);
  renderAiRadio();
  if (!navigator.onLine || (!['discovery', 'personal'].includes(style) && state.radioRows.length >= 12)) return;
  const profile = radioPreferenceProfile();
  const seed = profile.topArtists[0]?.[0] || (profile.topGenres[0]?.[0] !== '未分类' ? profile.topGenres[0]?.[0] : '') || state.tracks[state.current]?.artist;
  if (!seed) return;
  state.radioLoading = true;
  $('#aiRadioReason').textContent = `${RADIO_STYLES[style].reason} · 正在探索在线相似歌曲…`;
  try {
    const result = await window.ripple.netSearch({ query: seed, source: 'all' });
    if (token !== state.radioToken) return;
    const existing = new Set(state.tracks.map((track) => `${normalizeMatchText(track.title)}|${normalizeMatchText(track.artist)}`));
    const online = interleaveResults([result?.netease || [], result?.qq || [], result?.kugou || []])
      .filter((item) => !existing.has(`${normalizeMatchText(item.title)}|${normalizeMatchText(item.artist)}`))
      .filter((item) => !state.radioBlocked.has(`${item.platform}:${item.id}`))
      .slice(0, 10)
      .map((item, index) => ({
        track: { ...queuedTrackFromOnline(item), recommendationItem: item },
        index: -1,
        score: 46 - index,
        reason: `相似于 ${seed} · 在线发现`,
        confidence: Math.max(68, 90 - index * 2),
        online: true
      }));
    state.radioRows = [...state.radioRows.slice(0, 20), ...online].slice(0, 30);
  } catch {
    // Offline and partial-provider failures keep the immediately rendered local station usable.
  } finally {
    if (token === state.radioToken) {
      state.radioLoading = false;
      renderAiRadio();
    }
  }
}

function renderAiRadio() {
  const definition = RADIO_STYLES[state.radioStyle];
  $('#aiRadioTitle').textContent = definition.label;
  $('#aiRadioReason').textContent = definition.reason;
  $('#aiRadioCount').textContent = `${state.radioRows.length} 首`;
  $('#aiRadioPlay').disabled = state.radioRows.length === 0;
  $('#quickAiRadioMeta').textContent = state.radioRows.length ? `${definition.label} · ${state.radioRows.length} 首候选` : '懂你此刻想听什么';
  $('#aiRadioList').innerHTML = state.radioRows.length ? state.radioRows.map((row, position) => `
    <div class="track-row" data-radio-index="${position}" role="button" tabindex="0">
      <span class="track-main">
        <span class="ai-radio-rank">${String(position + 1).padStart(2, '0')}</span>
        <span class="mini-cover" style="--row-color:${colorForText(row.track.title)}">${row.track.coverUrl ? '' : 'R'}</span>
        <span class="track-name"><strong>${escapeHtml(row.track.title)}</strong><small>${escapeHtml(row.track.artist || '未知歌手')}</small></span>
      </span>
      <span class="ai-radio-reason">${escapeHtml(row.reason)}</span>
      <span class="ai-radio-actions">
        <button data-radio-action="like" type="button" title="${state.liked.has(row.track.id) ? '取消喜欢' : '喜欢这首歌'}">${state.liked.has(row.track.id) ? '♥' : '♡'}</button>
        <button data-radio-action="less" type="button" title="减少此类推荐">−</button>
        <span class="ai-radio-confidence">匹配 ${row.confidence}%</span>
      </span>
    </div>`).join('') : `
    <div class="ai-radio-empty"><i>✦</i><strong>还没有足够的音乐偏好</strong><small>先导入歌曲、播放几首音乐或标记“我喜欢”，Ripple 就能生成属于你的智能电台。</small></div>`;
  $$('#aiRadioList [data-radio-index]').forEach((node) => {
    const row = state.radioRows[Number(node.dataset.radioIndex)];
    if (row.track.coverUrl) node.querySelector('.mini-cover').style.backgroundImage = `url(${JSON.stringify(row.track.coverUrl)})`;
    const activate = () => playRadioRow(row);
    node.addEventListener('click', (event) => {
      const action = event.target.closest('[data-radio-action]')?.dataset.radioAction;
      if (action) return handleRadioFeedback(row, action);
      activate();
    });
    node.addEventListener('keydown', (event) => {
      if (event.target.closest('[data-radio-action]')) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      activate();
    });
  });
}

function handleRadioFeedback(row, action) {
  if (!row?.track?.id) return;
  if (action === 'like') {
    if (state.liked.has(row.track.id)) state.liked.delete(row.track.id);
    else state.liked.add(row.track.id);
    localStorage.setItem('ripple-liked', JSON.stringify([...state.liked]));
    updateLike();
    updatePersonalDock();
    toast(state.liked.has(row.track.id) ? `已记住你喜欢「${row.track.title}」` : `已取消喜欢「${row.track.title}」`);
    buildAiRadio(state.radioStyle);
    return;
  }
  if (action === 'less') {
    state.radioBlocked.add(row.track.id);
    while (state.radioBlocked.size > 300) state.radioBlocked.delete(state.radioBlocked.values().next().value);
    if (window.ExperienceTools.canRecord()) localStorage.setItem('ripple-radio-blocked', JSON.stringify([...state.radioBlocked]));
    window.ExperienceTools.less(row.track);
    state.radioRows = state.radioRows.filter((candidate) => candidate.track.id !== row.track.id);
    renderAiRadio();
    toast(`将减少「${row.track.title}」及相似内容的推荐`);
  }
}

function ensureRadioTrack(row) {
  if (!row?.track) return -1;
  let index = state.tracks.findIndex((track) => track.id === row.track.id);
  if (index < 0) {
    index = appendTrackRecord(row.track);
    if (index < 0) return -1;
    persistLibrary();
  }
  return index;
}

function playRadioRow(row) {
  const index = ensureRadioTrack(row);
  if (index < 0) return;
  const following = state.radioRows.filter((candidate) => candidate !== row).map((candidate) => {
    const candidateIndex = ensureRadioTrack(candidate);
    return candidateIndex >= 0 ? state.tracks[candidateIndex].id : '';
  }).filter(Boolean);
  replacePlayQueue(following);
  state.radioActive = true;
  state.radioSessionPlayed.add(row.track.id);
  switchView('player');
  selectTrack(index, true, { radio: true });
  toast(`${RADIO_STYLES[state.radioStyle].label}：已生成 ${following.length + 1} 首推荐队列`);
}

function nextRadioTrackIndex() {
  if (!state.radioActive) return -1;
  const candidates = localRadioRows(state.radioStyle)
    .filter((row) => row.track.id !== state.tracks[state.current]?.id && !state.radioSessionPlayed.has(row.track.id));
  const row = candidates[0] || localRadioRows(state.radioStyle).find((candidate) => candidate.track.id !== state.tracks[state.current]?.id);
  if (!row) return -1;
  state.radioSessionPlayed.add(row.track.id);
  return ensureRadioTrack(row);
}

function playAiRadio() {
  if (!state.radioRows.length) return toast('先导入或播放一些歌曲，让电台了解你的偏好');
  playRadioRow(state.radioRows[0]);
}

async function startRecommendedPlayback() {
  const rows = localRadioRows('personal');
  if (!rows.length) return toast('先导入或播放一些歌曲，才能生成推荐队列');
  state.radioStyle = 'personal';
  state.radioRows = rows;
  playAiRadio();
}

const librarySearchIndex = new WeakMap();
let libraryScopeKey = '';
let libraryScopeRows = [];
let librarySearchDebounce = 0;
let librarySearchComposing = false;
let libraryCoverObserver = null;
let observedLibraryCovers = new WeakSet();

function syncLibrarySearch() {
  $('#librarySearchClear').hidden = !$('#librarySearch').value;
}

function clearLibrarySearch() {
  clearTimeout(librarySearchDebounce); librarySearchDebounce = 0;
  $('#librarySearch').value = '';
  state.libraryRenderLimit = 120;
  renderTrackList();
  $('#trackList').scrollTop = 0;
  $('#librarySearch').focus({ preventScroll: true });
}

function indexedLibraryText(track) {
  const { title, artist, album, genre } = track;
  const genreKey = Array.isArray(genre) ? genre.join('\u0001') : genre;
  const cached = librarySearchIndex.get(track);
  if (cached && cached.title === title && cached.artist === artist && cached.album === album && cached.genreKey === genreKey) {
    return cached.text;
  }
  const text = LibrarySearch.text([title, artist, album, ...trackGenres(track)]);
  librarySearchIndex.set(track, { title, artist, album, genreKey, text });
  return text;
}

function scheduleLibraryRender(delay = 85) {
  clearTimeout(librarySearchDebounce);
  $('#trackList')?.setAttribute('aria-busy', 'true');
  librarySearchDebounce = window.setTimeout(() => {
    renderTrackList();
    $('#trackList').scrollTop = 0;
  }, delay);
}

function renderListSkeleton(target, count = 6) {
  const container = typeof target === 'string' ? $(target) : target;
  if (!container) return;
  const rows = Math.max(3, Math.min(8, Number(count) || 6));
  container.setAttribute('aria-busy', 'true');
  container.innerHTML = `<div class="list-skeleton" aria-hidden="true">${Array.from({ length: rows }, (_, index) => `
    <div class="list-skeleton-row" style="--skeleton-order:${index}">
      <i class="list-skeleton-cover"></i>
      <span><i></i><i></i></span>
      <i class="list-skeleton-meta"></i>
      <i class="list-skeleton-time"></i>
    </div>`).join('')}</div>`;
}

function clearListBusy(target) {
  const container = typeof target === 'string' ? $(target) : target;
  container?.removeAttribute('aria-busy');
}

function hydrateLibraryCovers(reset = false) {
  if (reset) {
    libraryCoverObserver?.disconnect();
    observedLibraryCovers = new WeakSet();
  }
  const covers = $$('#trackList [data-cover]');
  const load = (node) => {
    if (!node?.dataset.cover) return;
    node.style.backgroundImage = `url(${JSON.stringify(node.dataset.cover)})`;
    node.removeAttribute('data-cover');
  };
  if (!('IntersectionObserver' in window)) {
    covers.forEach(load);
    return;
  }
  if (!libraryCoverObserver) {
    libraryCoverObserver = new IntersectionObserver((entries,observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target.isConnected) load(entry.target);
        observer.unobserve(entry.target);
      }
    }, { root: $('#trackList'), rootMargin: '180px 0px' });
  }
  for (const cover of covers) {
    if (observedLibraryCovers.has(cover)) continue;
    observedLibraryCovers.add(cover);
    libraryCoverObserver.observe(cover);
  }
}

function handleLibraryListAction(event) {
  if (event.target.closest('#libraryGroupBack')) {
    state.libraryGroup = '';
    state.libraryRenderLimit = 120;
    state.libraryRenderKey = '';
    renderTrackList();
    return;
  }
  if (event.target.closest('#libraryLoadMore')) {
    const list = $('#trackList');
    const selector = list.dataset.renderMode === 'groups' ? '.library-group-card' : '.track-row';
    const previousCount = list.querySelectorAll(selector).length;
    if (list.dataset.renderMode === 'groups') appendLibraryGroupRows(120);
    else appendLibraryTrackRows(120);
    state.libraryRenderLimit = Number(list.dataset.rendered) || state.libraryRenderLimit;
    state.libraryRenderKey = [state.libraryRowsKey, state.libraryRenderLimit, libraryRows().length].join('|');
    const firstNew = list.querySelectorAll(selector)[previousCount];
    if (firstNew) focusListItem(firstNew);
    return;
  }
  const group = event.target.closest('.library-group-card');
  if (group) {
    state.libraryGroup = group.dataset.libraryGroup;
    state.libraryRenderLimit = 120;
    state.libraryRenderKey = '';
    renderTrackList();
    return;
  }
  const row = event.target.closest('.track-row');
  if (!row) return;
  const index = Number(row.dataset.index);
  if (event.target.closest('.row-queue-next')) {
    queueLibraryNext(index);
    return;
  }
  selectTrack(index, true);
  switchView('player');
}

function handleLibraryListKeydown(event) {
  if (event.isComposing || moveListFocus(event, '#trackList .track-row,#trackList .library-group-card')) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (event.target.closest('button')) return;
  const row = event.target.closest('.track-row');
  if (!row) return;
  event.preventDefault();
  selectTrack(Number(row.dataset.index), true);
  switchView('player');
}

function focusListItem(item) {
  item.focus({ preventScroll: true });
  item.scrollIntoView({ block: 'nearest' });
}

function moveListFocus(event, selector) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return false;
  const current = event.target.closest(selector);
  if (!current) return false;
  const nestedButton = event.target.closest('button');
  if (nestedButton && nestedButton !== current) return false;
  const items = $$(selector).filter((item) => !item.hidden && item.getClientRects().length);
  const index = items.indexOf(current);
  if (index < 0 || !items.length) return false;
  let nextIndex = index;
  if (event.key === 'ArrowUp') nextIndex = Math.max(0, index - 1);
  if (event.key === 'ArrowDown') nextIndex = Math.min(items.length - 1, index + 1);
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = items.length - 1;
  event.preventDefault();
  event.stopPropagation();
  focusListItem(items[nextIndex]);
  return true;
}

function handleRovingTabs(event, selector) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const tabs = $$(selector).filter((tab) => !tab.disabled && !tab.hidden);
  const index = tabs.indexOf(event.target.closest('[role="tab"], [data-panel-tab], [data-queue-tab]'));
  if (index < 0 || !tabs.length) return;
  let nextIndex = index;
  if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
  if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
  if (event.key === 'Home') nextIndex = 0;
  if (event.key === 'End') nextIndex = tabs.length - 1;
  event.preventDefault();
  event.stopPropagation();
  tabs[nextIndex].focus();
  tabs[nextIndex].click();
}

function libraryRows() {
  const queryTerms = LibrarySearch.terms($('#librarySearch')?.value || '');
  const dynamicFacetKey = state.libraryFacet === 'recent'
    ? state.recentTracks.join('\u0001')
    : state.libraryFacet === 'resume' ? String(state.resumeRevision) : '';
  const scopeKey = JSON.stringify([
    state.libraryRevision,
    state.libraryFacet,
    state.librarySource,
    state.libraryGroup,
    state.libraryOrder,
    dynamicFacetKey
  ]);
  const rowsKey = JSON.stringify([scopeKey, queryTerms]);
  if (rowsKey === state.libraryRowsKey) return state.libraryRowsCache;
  if (scopeKey !== libraryScopeKey) {
    libraryScopeRows = orderedLibraryRows();
    libraryScopeKey = scopeKey;
  }
  state.libraryRowsKey = rowsKey;
  state.libraryRowsCache = queryTerms.length
    ? libraryScopeRows.filter(({ track }) => LibrarySearch.matches(indexedLibraryText(track), queryTerms))
    : libraryScopeRows;
  return state.libraryRowsCache;
}

function orderedLibraryRows() {
  let rows = state.tracks.map((track, index) => ({ track, index }));
  if (state.librarySource !== 'all') {
    rows = rows.filter(({ track }) => trackSourceKey(track) === state.librarySource);
  }
  if (state.libraryFacet === 'liked') {
    rows = rows.filter(({ track }) => state.liked.has(track.id));
  }
  if (state.libraryFacet === 'recent') {
    const order = new Map(state.recentTracks.map((id, index) => [id, index]));
    rows = rows.filter(({ track }) => order.has(track.id)).sort((a, b) => order.get(a.track.id) - order.get(b.track.id));
  }
  if (state.libraryFacet === 'resume') {
    rows = rows
      .filter(({ track }) => normalizeResumeRecord(state.resumePositions?.[track.id]).position >= 8)
      .sort((a, b) => normalizeResumeRecord(state.resumePositions?.[b.track.id]).updatedAt
        - normalizeResumeRecord(state.resumePositions?.[a.track.id]).updatedAt);
  }
  if (state.libraryFacet === 'added') {
    rows.sort((a, b) => (Number(b.track.addedAt) || 0) - (Number(a.track.addedAt) || 0));
  }
  if (state.libraryGroup && state.libraryFacet === 'artists') {
    rows = rows.filter(({ track }) => String(track.artist || '未知歌手') === state.libraryGroup);
  }
  if (state.libraryGroup && state.libraryFacet === 'genres') {
    rows = rows.filter(({ track }) => trackGenres(track).includes(state.libraryGroup));
  }
  return LibraryOrder.sort(rows, state.libraryOrder);
}

function syncLibraryActiveRow() {
  const list = $('#trackList');
  if (!list) return;
  const activeRow = list.querySelector(`.track-row[data-index="${state.current}"]`);
  for (const row of list.querySelectorAll('.track-row.active')) {
    if (row === activeRow) continue;
    row.classList.remove('active');
    row.removeAttribute('aria-current');
    const position = row.querySelector('.track-index');
    position.classList.remove('is-current');
    position.textContent = position.dataset.position;
  }
  if (!activeRow || activeRow.classList.contains('active')) return;
  activeRow.classList.add('active');
  activeRow.setAttribute('aria-current', 'true');
  const position = activeRow.querySelector('.track-index');
  position.classList.add('is-current');
  position.innerHTML = '<span class="playing-bars" aria-hidden="true"><i></i><i></i><i></i></span>';
}

function renderLibraryFilterUi(count) {
  const sourceLabels = { all: '全部来源', local: '本地收藏', netease: '网易云', qq: 'QQ音乐', kugou: '酷狗', navidrome: 'Navidrome' };
  $$('#libraryFacet [data-library-facet]').forEach((button) => {
    const active = button.dataset.libraryFacet === state.libraryFacet;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $$('#librarySource [data-library-source]').forEach((button) => {
    const active = button.dataset.librarySource === state.librarySource;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const facetLabels = { tracks: '全部歌曲', liked: '我喜欢', artists: '歌手', genres: '歌曲类型', recent: '最近播放', resume: '继续播放', added: '最近添加' };
  const group = state.libraryGroup ? ` · ${state.libraryGroup}` : '';
  const duration = LibraryOrder.durationLabel(state.libraryRowsCache);
  const summary = `${facetLabels[state.libraryFacet]} · ${sourceLabels[state.librarySource]}${group} · ${count} 首${duration ? ` · ${duration}` : ''}`;
  $('#libraryFilterSummary').textContent = summary;
  $('#libraryFilterSummary').title = summary;
  LibraryOrder.sync();
  $('#libraryPlayAll').disabled = count === 0;
  const filtered = LibrarySearch.terms($('#librarySearch').value).length > 0;
  $('#libraryPlayAll').textContent = filtered ? '▶ 播放搜索结果' : '▶ 播放当前分类';
  $('#libraryPlayAll').setAttribute('aria-label', count ? `播放${filtered ? '搜索结果' : '当前分类'}的 ${count} 首歌曲` : '当前列表没有可播放歌曲');
}

function libraryGroupMarkup(entry, kind) {
  const [name, items] = entry;
  const sample = items.find(({ track }) => track.coverUrl)?.track;
  const subtitle = kind === 'artists'
    ? `${items.length} 首 · ${[...new Set(items.flatMap(({ track }) => trackGenres(track)))].slice(0, 2).join(' / ')}`
    : `${items.length} 首 · ${[...new Set(items.map(({ track }) => track.artist))].slice(0, 2).join(' / ')}`;
  return `
    <button class="library-group-card" type="button" data-library-group="${escapeHtml(name)}" aria-label="打开${kind === 'artists' ? '歌手' : '类型'} ${escapeHtml(name)}，${items.length} 首歌曲">
      <span class="library-group-cover" style="--group-color:${colorForText(name)}"${sample?.coverUrl ? ` data-cover="${escapeHtml(sample.coverUrl)}"` : ''}>${sample?.coverUrl ? '' : (kind === 'artists' ? '人' : '♫')}</span>
      <span><strong>${escapeHtml(name)}</strong><small>${escapeHtml(subtitle)}</small></span>
      <i>›</i>
    </button>`;
}

function appendLibraryGroupRows(batchSize = 120, reset = false) {
  const list = $('#trackList');
  const kind = list.dataset.groupKind || state.libraryFacet;
  if (reset) {
    list.innerHTML = '';
    list.dataset.rendered = '0';
    list.dataset.renderMode = 'groups';
  }
  const start = Math.max(0, Number(list.dataset.rendered) || 0);
  const end = Math.min(state.libraryGroupEntries.length, start + Math.max(1, batchSize));
  list.querySelector('#libraryLoadMore')?.remove();
  const markup = state.libraryGroupEntries.slice(start, end)
    .map((entry) => libraryGroupMarkup(entry, kind)).join('');
  const remaining = state.libraryGroupEntries.length - end;
  list.insertAdjacentHTML('beforeend', markup + (remaining > 0
    ? `<button class="library-load-more" id="libraryLoadMore">再显示 ${Math.min(120, remaining)} 个分类<small>还有 ${remaining} 个</small></button>`
    : ''));
  list.dataset.rendered = String(end);
  hydrateLibraryCovers(reset);
}

function renderLibraryGroups(rows, kind) {
  const groups = new Map();
  for (const row of rows) {
    const keys = kind === 'artists' ? [String(row.track.artist || '未知歌手')] : trackGenres(row.track);
    for (const key of keys) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
  }
  state.libraryGroupEntries = [...groups.entries()]
    .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh-CN'));
  const list = $('#trackList');
  list.dataset.groupKind = kind;
  appendLibraryGroupRows(state.libraryRenderLimit, true);
  if (!state.libraryGroupEntries.length) {
    list.innerHTML = '<div class="search-empty"><span>⌕</span><strong>还没有可用分类</strong><small>本地歌曲类型来自音频元数据，未写入类型的歌曲会归入“未分类”</small></div>';
  }
}


function libraryTrackRowMarkup(row, visibleIndex) {
  const { track, index } = row;
  const color = colorForText(track.title);
  const position = String(visibleIndex + 1).padStart(2, '0');
  const tag = track.source
    ? `<span class="source-tag ${track.source}">${LIBRARY_SOURCE_GLYPH[track.source] || '网'}</span>`
    : '<span class="source-tag local">本地</span>';
  const liked = state.liked.has(track.id) ? '<i class="row-liked">♥</i>' : '';
  const resume = normalizeResumeRecord(state.resumePositions?.[track.id]);
  const resumeChip = resume.position >= 8 ? `<span class="resume-chip">继续 ${formatTime(resume.position)}</span>` : '';
  return `
    <div class="track-row" data-index="${index}" role="button" tabindex="0" aria-label="播放 ${escapeHtml(track.title)}，${escapeHtml(track.artist || '未知歌手')}">
      <span class="track-main">
        <span class="track-index" data-position="${position}">${position}</span>
        <span class="mini-cover" style="--row-color:${color}"${track.coverUrl ? ` data-cover="${escapeHtml(track.coverUrl)}"` : ''}>${track.coverUrl ? '' : 'R'}</span>
        <span class="track-name"><strong>${escapeHtml(track.title)}${liked}</strong><small>${tag}${escapeHtml(track.artist)}${resumeChip}</small></span>
      </span>
      <span class="track-album">${escapeHtml(track.album || trackGenres(track)[0])}</span>
      <span class="track-duration">${track.duration ? formatTime(track.duration) : '—:—'}</span>
      <span class="track-row-actions"><button class="row-queue-next" type="button" title="下一首播放">下一首</button><button class="row-more" type="button" aria-label="${escapeHtml(track.title)}的更多操作" aria-haspopup="menu" aria-controls="songActionMenu">⋯</button></span>
    </div>`;
}

function appendLibraryTrackRows(batchSize = 120, reset = false, prefix = '') {
  const list = $('#trackList');
  const rows = libraryRows();
  if (reset) {
    list.innerHTML = prefix;
    list.dataset.rendered = '0';
    list.dataset.renderMode = 'tracks';
  }
  const start = Math.max(0, Number(list.dataset.rendered) || 0);
  const end = Math.min(rows.length, start + Math.max(1, batchSize));
  list.querySelector('#libraryLoadMore')?.remove();
  const markup = rows.slice(start, end)
    .map((row, offset) => libraryTrackRowMarkup(row, start + offset)).join('');
  const remaining = rows.length - end;
  list.insertAdjacentHTML('beforeend', markup + (remaining > 0
    ? `<button class="library-load-more" id="libraryLoadMore">再显示 ${Math.min(120, remaining)} 首<small>还有 ${remaining} 首</small></button>`
    : ''));
  list.dataset.rendered = String(end);
  if (!rows.length && state.tracks.length) {
    const searching = LibrarySearch.terms($('#librarySearch').value).length > 0;
    list.insertAdjacentHTML('beforeend', `<div class="search-empty"><span>⌕</span><strong>${searching ? '没有找到匹配的歌曲' : '此分类暂时没有音乐'}</strong><small>${searching ? '试试用空格分开歌名与歌手，或清空搜索' : '可切换来源或分类'}</small></div>`);
  }
  syncLibraryActiveRow();
  hydrateLibraryCovers(reset);
  if(reset&&!$('#librarySearch').value.trim())UiMotion.rows(list);
}

function renderTrackList() {
  // All entry paths (import, restored library, history and tools) share this state.
  $('#emptyState').classList.toggle('hidden', state.tracks.length > 0);
  $('#libraryCount').textContent = state.tracks.length;
  clearTimeout(librarySearchDebounce); librarySearchDebounce = 0;
  $('#trackList')?.removeAttribute('aria-busy');
  syncLibrarySearch();
  const rows = libraryRows();
  const renderKey = [
    state.libraryRowsKey,
    state.libraryRenderLimit,
    rows.length
  ].join('|');
  if (renderKey === state.libraryRenderKey) {
    syncLibraryActiveRow();
    return;
  }
  state.libraryRenderKey = renderKey;
  renderLibraryFilterUi(rows.length);
  if ((state.libraryFacet === 'artists' || state.libraryFacet === 'genres') && !state.libraryGroup) {
    renderLibraryGroups(rows, state.libraryFacet);
    return;
  }
  const back = state.libraryGroup
    ? `<button class="library-group-back" id="libraryGroupBack">‹ 返回全部${state.libraryFacet === 'artists' ? '歌手' : '类型'}<strong>${escapeHtml(state.libraryGroup)}</strong></button>`
    : '';
  appendLibraryTrackRows(state.libraryRenderLimit, true, back);
}

function playCurrentLibraryFilter() {
  const rows = libraryRows();
  if (!rows.length) return toast('当前分类没有可播放的歌曲');
  const ids = rows.map(({ track }) => track.id);
  replacePlayQueue(ids.slice(1));
  switchView('player');
  selectTrack(rows[0].index, true);
  toast(`开始播放当前分类 · 共 ${rows.length} 首`);
}

const queueEdits = QueueHistory.create(state.playQueue);
function restoreQueueEdit(direction) {
  const ids = queueEdits.step(direction);
  if (!ids) return;
  state.playQueue = ids;
  persistPlayQueue();
  toast(direction === 'redo' ? '已重做队列调整' : '已撤销队列调整');
}
function persistPlayQueue(resetHistory = false, consumedId = '') {
  state.playQueue = QueueView.normalizeSlots(state.playQueue, MAX_PLAY_QUEUE_TRACKS);
  if (resetHistory) queueEdits.reset(state.playQueue);
  else queueEdits.record(state.playQueue);
  localStorage.setItem('ripple-play-queue', JSON.stringify(state.playQueue));
  renderPlayQueue();
  state.playbackEngine?.prepareNext();
  if (streamPreflight && streamPreflight.trackId !== consumedId && upcomingStream()?.id !== streamPreflight.trackId) cancelStreamPreflight();
}

function enqueueTrackNext(track) {
  if (!track?.id) return false;
  if (state.playQueue.length >= MAX_PLAY_QUEUE_TRACKS) {
    toast('待播队列已满');
    return false;
  }
  state.playQueue = [{ trackId: track.id }, ...state.playQueue];
  persistPlayQueue();
  return true;
}

function replacePlayQueue(trackIds) {
  state.playQueue = QueueView.normalizeSlots(trackIds, MAX_PLAY_QUEUE_TRACKS);
  persistPlayQueue();
}

function dequeueNextSlot() {
  while (state.playQueue.length) {
    const slot = state.playQueue.shift();
    const id = QueueView.slotTrackId(slot);
    const index = state.tracks.findIndex((track) => track.id === id);
    if (index >= 0 && !state.tracks[index].sourceUnavailable) {
      persistPlayQueue(true, id);
      return { index, queueEntryId: slot?.queueEntryId || '' };
    }
  }
  persistPlayQueue(true);
  return null;
}

let queueSearchDebounce = 0;
let queueSearchComposing = false;
let queueLibrarySource, queueLibraryLength, queueLibraryRevision, queueLibraryLookup;

function queueTrackLookup() {
  const tracks = state.tracks;
  if (queueLibrarySource !== tracks || queueLibraryLength !== tracks.length || queueLibraryRevision !== state.libraryRevision) {
    queueLibrarySource = tracks;
    queueLibraryLength = tracks.length;
    queueLibraryRevision = state.libraryRevision;
    queueLibraryLookup = QueueView.indexTracks(tracks);
  }
  return queueLibraryLookup;
}

function queueSlotLookup() {
  const tracks = queueTrackLookup();
  const lookup = new Map();
  for (const slot of state.playQueue) {
    const entryId = slot?.queueEntryId;
    const track = tracks.get(QueueView.slotTrackId(slot));
    if (entryId && track && !lookup.has(entryId)) lookup.set(entryId, track);
  }
  return lookup;
}

function syncQueueBadge(count) {
  const value = count ? String(count) : '';
  const label = count ? `打开播放队列，${count} 首等待播放` : '打开播放队列';
  for (const button of [$('#queueButton'),$('#miniQueue')]) {
    if (button.dataset.count !== value) button.dataset.count = value;
    if (button.getAttribute('aria-label') !== label) button.setAttribute('aria-label',label);
  }
}

function cancelQueueSearch() {
  clearTimeout(queueSearchDebounce); queueSearchDebounce = 0;
  $('#queueList').removeAttribute('aria-busy');
}

function scheduleQueueSearch() {
  cancelQueueSearch();
  $('#queueList').setAttribute('aria-busy', 'true');
  queueSearchDebounce = window.setTimeout(() => filterPlayQueue($('#queueSearch').value), 85);
}

function filterPlayQueue(query) {
  cancelQueueSearch();
  state.queueQuery = String(query || '').slice(0, 120);
  state.queueRenderLimit = QUEUE_DRAWER_RENDER_LIMIT;
  state.queueDragId = '';
  $('#queueSearch').value = state.queueQuery;
  renderPlayQueue();
  $('#queueList').scrollTop = 0;
}

function syncQueueNow(track = state.tracks[state.current]) {
  const now = $('#queueNow');
  now.children[0].textContent = state.playing && track ? '正在播放' : '当前歌曲';
  now.children[1].textContent = track?.title || '尚未选择歌曲';
  now.children[2].textContent = track ? track.artist || '未知歌手' : '从曲库或在线音乐开始播放';
}

function renderPlayQueue({opening = false} = {}) {
  const drawer = $('#queueDrawer');
  if (!drawer) return;
  if (!opening && !drawer.classList.contains('open')) {
    syncQueueBadge(QueueView.count(state.playQueue.map((slot) => slot.queueEntryId), queueSlotLookup()));
    return;
  }
  syncQueueNow();
  const history = state.queueTab === 'history';
  const queueList=$('#queueList'),queueMotion=UiMotion.prepareQueue(queueList,history);
  $('#queueEditActions').hidden = history;
  $('#queueUndo').disabled = !queueEdits.inspect().undo;
  $('#queueRedo').disabled = !queueEdits.inspect().redo;
  const lookup = history ? queueTrackLookup() : queueSlotLookup();
  const recent = state.recentTracks.slice(0,80);
  const projection = QueueView.project(history ? recent : state.playQueue.map((slot) => slot.queueEntryId),lookup,state.queueQuery,history ? 80 : state.queueRenderLimit);
  const queuedTotal = history ? QueueView.count(state.playQueue.map((slot) => slot.queueEntryId), queueSlotLookup()) : projection.total;
  const recentTotal = history ? projection.total : QueueView.count(recent, queueTrackLookup());
  const { rows, filtered } = projection;
  const reorder = !history && !filtered;
  $$('#queueTabs [data-queue-tab]').forEach((button) => {
    const active = button.dataset.queueTab === state.queueTab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  $('#queueTabCount').textContent = queuedTotal;
  $('#queueHistoryCount').textContent = recentTotal;
  $('#queueDrawerTitle').textContent = history ? '最近播放' : '接下来播放';
  $('#queueSearch').placeholder = history ? '搜索最近播放的歌曲' : '搜索歌名、歌手或专辑';
  $('#queueSearch').setAttribute('aria-label', history ? '搜索最近播放中的歌名、歌手或专辑' : '搜索队列中的歌名、歌手或专辑');
  $('#queueSearchClear').hidden = !$('#queueSearch').value;
  $('#queueList').setAttribute('aria-labelledby', history ? 'queueTabHistory' : 'queueTabUpNext');
  $('#queueList').classList.toggle('history-mode', history);
  $('#queueList').innerHTML = rows.length
    ? (filtered && !history ? '<p class="queue-filter-hint">序号为实际播放顺序，清除搜索后可拖拽排序</p>' : '') + rows.map(({ track, position, id }) => `
      <article class="queue-row${history ? ' history-row' : ''}" data-queue-id="${escapeHtml(id)}" data-track-id="${escapeHtml(track.id)}" ${filtered ? 'data-filtered' : ''} ${reorder ? `draggable="true" tabindex="0" role="group" aria-label="调整 ${escapeHtml(track.title)} 的播放顺序" title="拖拽排序，或按 Alt + ↑ / ↓ 移动"` : ''}>
        ${reorder ? '<span class="queue-row-drag" aria-hidden="true">⋮⋮</span>' : ''}
        <button class="queue-row-play" type="button" title="立即播放">
          <span>${String(position).padStart(2, '0')}</span>
          <b>${escapeHtml(track.title)}</b>
          <small>${escapeHtml(track.artist || '未知歌手')}</small>
        </button>
        ${history ? '' : `<button class="queue-row-remove" type="button" aria-label="从队列移除 ${escapeHtml(track.title)}">×</button>`}
      </article>`).join('') + (projection.matches > rows.length
        ? `<button class="queue-load-more" id="queueLoadMore" type="button">再显示 ${Math.min(QUEUE_DRAWER_RENDER_LIMIT, projection.matches - rows.length)} 首 · 还有 ${projection.matches - rows.length} 首</button>` : '')
    : filtered
      ? '<div class="queue-empty"><span>⌕</span><strong>没有找到匹配歌曲</strong><small>试试歌名、歌手或专辑，或清除搜索</small></div>'
      : history
      ? '<div class="queue-empty"><span>◷</span><strong>还没有播放记录</strong><small>播放过的歌曲会按时间出现在这里</small></div>'
      : '<div class="queue-empty"><span>≋</span><strong>队列为空</strong><small>在歌曲右侧选择“下一首”即可加入</small></div>';
  const summary = filtered ? `找到 ${projection.matches} / ${projection.total} 首`
    : history ? `最近 ${recentTotal} 首` : `${queuedTotal} 首等待播放`;
  const duration = QueueView.durationLabel(projection);
  $('#queueSummary').textContent = summary + (duration ? ` · ${duration}` : '');
  $('#queueClear').textContent = filtered ? (history ? '清空全部历史' : '清空全部队列') : (history ? '清空历史' : '清空队列');
  $('#queueClear').disabled = projection.total === 0;
  syncQueueBadge(queuedTotal);
  $('#queueLoadMore')?.addEventListener('click', () => {
    const previous = rows.length;
    const scroll = $('#queueList').scrollTop;
    state.queueRenderLimit += QUEUE_DRAWER_RENDER_LIMIT;
    renderPlayQueue();
    $('#queueList').scrollTop = scroll;
    const firstNew = $$('#queueList .queue-row-play')[previous];
    firstNew?.focus({ preventScroll: true });
    firstNew?.closest('.queue-row')?.scrollIntoView({ block: 'nearest' });
  });
  $$('#queueList .queue-row').forEach((row) => {
    const entryId = row.dataset.queueId;
    const trackId = row.dataset.trackId || entryId;
    row.querySelector('.queue-row-play').addEventListener('click', () => {
      const index = state.tracks.findIndex((track) => track.id === trackId);
      if (index < 0) return;
      const playingHead = state.currentQueueEntryId;
      if (!history && entryId === playingHead && trackId === state.tracks[state.current]?.id) {
        const playing = audio.paused;
        setPlaybackIntent(playing);
        if (playing) void playAudio();
        else audio.pause();
        closePlayQueue();
        return;
      }
      if (!history && !state.tracks[index].sourceUnavailable) {
        state.playQueue = state.playQueue.filter((slot) => slot.queueEntryId !== entryId);
        persistPlayQueue(false, trackId);
      }
      goToTrack(index, true, 1, { startFromBeginning: !history && index === state.current, queueEntryId: history ? '' : entryId });
      closePlayQueue();
    });
    row.querySelector('.queue-row-remove')?.addEventListener('click', () => {
      const snapshot = state.playQueue.map((slot) => ({ queueEntryId: slot.queueEntryId, trackId: slot.trackId }));
      const removed = state.tracks.find((track) => track.id === trackId);
      const visibleIndex = $$('#queueList .queue-row').indexOf(row);
      state.playQueue = state.playQueue.filter((slot) => slot.queueEntryId !== entryId);
      persistPlayQueue();
      const remainingRows = $$('#queueList .queue-row-remove');
      (remainingRows[Math.min(visibleIndex, remainingRows.length - 1)] || $('#queueSearch')).focus({ preventScroll: true });
      toast(`已从队列移除「${removed?.title || '歌曲'}」`, {
        actionLabel: '撤销',
        action: () => {
          const eligible = state.tracks.some(track => track.id === trackId);
          state.playQueue = QueueView.restoreRemoved(state.playQueue, snapshot, eligible ? [entryId] : []);
          persistPlayQueue();
        }
      });
    });
    if (reorder) bindQueueReorderRow(row, entryId);
  });
  UiMotion.queueRows(queueList,queueMotion);
}

function setQueueTab(tab) {
  const next = tab === 'history' ? 'history' : 'upnext';
  if (state.queueTab === next) return;
  cancelQueueSearch();
  if (!queueSearchComposing) state.queueQuery = $('#queueSearch').value;
  state.queueTab = next;
  state.queueRenderLimit = QUEUE_DRAWER_RENDER_LIMIT;
  localStorage.setItem('ripple-queue-tab', state.queueTab);
  renderPlayQueue();
  $('#queueList').scrollTop = 0;
  if ($('#queueDrawer').classList.contains('open')) UiMotion.content($('#queueList'));
}

function moveQueueItem(entryId, deltaOrTarget) {
  const from = state.playQueue.findIndex((slot) => slot.queueEntryId === entryId);
  if (from < 0) return;
  const next = [...state.playQueue];
  const [slot] = next.splice(from, 1);
  let target = typeof deltaOrTarget === 'number' ? from + deltaOrTarget : next.findIndex((item) => item.queueEntryId === deltaOrTarget);
  if (typeof deltaOrTarget === 'string' && state.playQueue.findIndex((item) => item.queueEntryId === deltaOrTarget) > from) target += 1;
  target = Math.max(0, Math.min(next.length, target));
  next.splice(target, 0, slot);
  state.playQueue = next;
  // A keyboard move across the last rendered row must keep its target visible.
  state.queueRenderLimit = Math.max(state.queueRenderLimit,
    Math.ceil((target + 1) / QUEUE_DRAWER_RENDER_LIMIT) * QUEUE_DRAWER_RENDER_LIMIT);
  persistPlayQueue();
  requestAnimationFrame(() => $(`#queueList [data-queue-id="${CSS.escape(entryId)}"]`)?.focus());
}

function bindQueueReorderRow(row, id) {
  row.addEventListener('dragstart', (event) => {
    state.queueDragId = id;
    row.classList.add('dragging');
    event.dataTransfer?.setData('text/plain', id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  });
  row.addEventListener('dragover', (event) => {
    if (!state.queueDragId || state.queueDragId === id) return;
    event.preventDefault();
    row.classList.add('drag-target');
  });
  row.addEventListener('dragleave', () => row.classList.remove('drag-target'));
  row.addEventListener('drop', (event) => {
    event.preventDefault();
    const dragged = state.queueDragId || event.dataTransfer?.getData('text/plain');
    row.classList.remove('drag-target');
    if (dragged && dragged !== id) moveQueueItem(dragged, id);
    state.queueDragId = '';
  });
  row.addEventListener('dragend', () => {
    state.queueDragId = '';
    row.classList.remove('dragging');
    $$('#queueList .drag-target').forEach((node) => node.classList.remove('drag-target'));
  });
  row.addEventListener('keydown', (event) => {
    if (!event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    moveQueueItem(id, event.key === 'ArrowUp' ? -1 : 1);
  });
}

function openPlayQueue(options = {}) {
  closePanel();
  resetParallax();
  window.SurfaceSystem?.dismissPopovers();
  const returnFocus = options.returnFocus || '#queueButton';
  const drawer = $('#queueDrawer');
  const opening = !drawer.classList.contains('open');
  drawer.dataset.returnFocus = returnFocus;
  renderPlayQueue({opening:true});
  drawer.inert = false;
  drawer.classList.add('open');
  drawer.setAttribute('aria-hidden', 'false');
  $('#queueBackdrop').classList.add('open');
  $('#queueBackdrop').setAttribute('aria-hidden', 'false');
  document.body.classList.add('queue-open');
  requestAnimationFrame(() => {
    if (window.SurfaceSystem?.activeModal() !== drawer) return;
    $('#queueClose').focus({ preventScroll: true });
    if (opening) ParticleMotes.openSurface(drawer);
  });
}

function closePlayQueue() {
  if (!$('#queueDrawer')?.classList.contains('open')) return;
  cancelQueueSearch();
  if (!queueSearchComposing) state.queueQuery = $('#queueSearch').value;
  $('#queueDrawer').classList.remove('open');
  $('#queueDrawer').setAttribute('aria-hidden', 'true');
  $('#queueDrawer').inert = true;
  $('#queueBackdrop').classList.remove('open');
  $('#queueBackdrop').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('queue-open');
  const returnTarget = $($('#queueDrawer').dataset.returnFocus || '#queueButton');
  returnTarget?.focus({ preventScroll: true });
  // A focused control near the stage edge used to let Chromium preserve a
  // transient scroll/transform offset after the fixed drawer was removed.
  // Reset pointer parallax and measure the player twice across layout frames
  // so cover, canvas and transport always return to their authoritative slots.
  resetParallax();
  requestAnimationFrame(() => {
    updateAdaptivePlayerLayout();
    resizeCanvas();
    requestAnimationFrame(updateAdaptivePlayerLayout);
  });
}

function clearPlayQueue() {
  if (!state.playQueue.length) return;
  const snapshot = [...state.playQueue];
  state.playQueue = [];
  persistPlayQueue();
  toast('播放队列已清空', {
    actionLabel: '撤销',
    action: () => {
      const available = new Set(state.tracks.map(track => track.id));
      state.playQueue = QueueView.restoreRemoved(state.playQueue, snapshot, snapshot.filter((slot) => available.has(QueueView.slotTrackId(slot))).map((slot) => slot.queueEntryId));
      persistPlayQueue();
    }
  });
}

function clearActiveQueueTab() {
  if (state.queueTab === 'upnext') return clearPlayQueue();
  if (!state.recentTracks.length) return;
  const snapshot = [...state.recentTracks];
  state.recentTracks = [];
  localStorage.setItem('ripple-recent-tracks', '[]');
  state.libraryRevision += 1;
  state.libraryRenderKey = '';
  if ($('#libraryView').classList.contains('active')) renderTrackList();
  renderPlayQueue();
  toast('最近播放记录已清空', {
    actionLabel: '撤销',
    action: () => {
      state.recentTracks = QueueView.restoreHistory(state.recentTracks, snapshot, new Set(state.tracks.map(track => track.id)));
      localStorage.setItem('ripple-recent-tracks', JSON.stringify(state.recentTracks));
      state.libraryRevision += 1;
      state.libraryRenderKey = '';
      if ($('#libraryView').classList.contains('active')) renderTrackList();
      renderPlayQueue();
    }
  });
}

function queueLibraryNext(index) {
  const track = state.tracks[index];
  if (enqueueTrackNext(track)) toast(`下一首播放：${track.title}`);
}

function selectTrack(index, autoplay, options = {}) {
  if (state.lyricOperationId) void window.ripple.netTaskCancel?.(state.lyricOperationId).catch(() => {});
  state.lyricOperationId = '';
  if (!state.tracks[index]) return;
  if (state.tracks[index].sourceUnavailable) {
    toast('来源已移除：此历史记录保留，但在线音源不可用');
    return;
  }
  if (!autoplay || streamPreflight?.trackId !== state.tracks[index].id) cancelStreamPreflight();
  hidePlayError();
  const trackMotion=UiMotion.captureTrack(state.tracks[index].id);
  window.ExperienceTools.selectionBefore(state.tracks[index].id, Boolean(options.playbackTransition));
  state.trackSelectionGeneration += 1;
  PlaybackTimeline.selectionChanged();
  // Invalidate even when enrichment is deferred. Pending cache/IPC replies
  // from the previous selection must never commit lyrics or artwork.
  state.lyricToken += 1;
  clearPlaybackStallWatchdog();
  persistPlaybackPosition(true);
  if (!options.radio && !options.preserveRadio) state.radioActive = false;
  state.onlinePlayOperation += 1;
  cancelActiveStreamOperation('superseded');
  const loading = options.streamLoading;
  if (!loading || loading.token !== state.streamToken) hideStreamLoading();
  queueEdits.reset(state.playQueue);
  state.current = index;
  state.currentQueueEntryId = options.queueEntryId || '';
  const track = state.tracks[index];
  if (loading?.token === state.streamToken) startStreamPlayback(loading, track);
  window.SoundMemoryUI?.selected();
  window.ListeningTools.selected();
  window.SegmentBookmarks.selected();
  window.AudioVisualFeatures.reset(track.id, state.trackSelectionGeneration);
  setLyrics([], navigator.onLine ? 'searching' : 'offline');
  state.autoAdvanceSession = options.autoAdvanceSession || null;
  setPlaybackIntent(Boolean(autoplay), { clearRecovery: true, forceGeneration: true });
  syncTransportAvailability();
  state.pendingTrackEnrichment = '';
  state.pendingResumeTrack = options.startFromBeginning ? '' : track.id;
  state.streamRetryTrack = '';
  state.playbackRecoveryPending = '';
  if (String(track.url).startsWith('stream://')) audio.crossOrigin = 'anonymous';
  else audio.removeAttribute('crossorigin');
  audio.autoplay = Boolean(autoplay);
  const deferOnlineMedia = Boolean(options.deferEnrichment && track.source && !autoplay);
  const canUseTrackUrl = track.url && (!track.source || track.offlineAudio || streamIsFresh(track));
  if (canUseTrackUrl && !deferOnlineMedia) audio.src = track.url;
  else audio.removeAttribute('src');
  if (!deferOnlineMedia) audio.load();
  window.AdvancedListening.selected(options);
  $('#trackTitle').textContent = track.title;
  $('#trackArtist').textContent = track.artist;
  $('#trackAlbum').textContent = track.album || '未知专辑';
  const sourceText = track.sourceNotice || SOURCE_LABELS[track.source] || 'LOCAL · ON DEVICE';
  $('#sourceLabel').textContent = track.streamQuality ? `${sourceText} · ${track.streamQuality}` : sourceText;
  syncWindowTitle(track);
  $('#currentTime').textContent = '00:00';
  $('#duration').textContent = track.duration ? formatTime(track.duration) : '00:00';
  $('#seek').value = 0;
  syncRange($('#seek'));
  $('#play').style.setProperty('--play-progress', '0deg');
  applyCover(track);
  syncMiniPlayer();
  // Follow the artwork when it is visible. Scenic stages use the transport as the source.
  if(!loading&&state.activeView==='player'&&(autoplay||options.recordRecent)){
    const cover=$('#coverWrap');
    const origin=getComputedStyle(cover).visibility==='visible'&&cover.getClientRects().length?cover:$('#play');
    window.ParticleMotes?.traceAt(origin,'cover');
  }
  updateAccentForTrack(track);
  updateLike();
  updateMediaMetadata(track);
  window.TrackNotifier?.onTrackChanged(track, Boolean(autoplay));
  // Restoring the last track during startup is not a real listening event.
  // Only user-initiated/autoplay selection changes the recent-play order.
  if ((autoplay || options.recordRecent) && window.ExperienceTools.canRecord()) {
    state.recentTracks = [track.id, ...state.recentTracks.filter((id) => id !== track.id)].slice(0, 80);
    localStorage.setItem('ripple-recent-tracks', JSON.stringify(state.recentTracks));
    window.ListeningStatsUI?.record(track);
  }
  if ($('#libraryView').classList.contains('active')) renderTrackList();
  if (window.ExperienceTools.canRecord()) localStorage.setItem('ripple-current-track', track.id);
  window.ExperienceTools.selected();
  state.energy = { n: 0, low: 0, mid: 0, high: 0, done: false, trackId: track.id };
  hideSceneSuggest();
  setTimeout(() => {
    if (state.tracks[state.current]?.id === track.id) suggestSceneFromTrackProfile(track, false);
  }, 900);
  if (options.deferEnrichment) {
    if (track.source) {
      state.pendingTrackEnrichment = track.id;
      setLyrics([], navigator.onLine ? 'deferred' : 'offline');
    } else {
      const enrich = () => {
        if (state.tracks[state.current]?.id === track.id) loadTrackLyrics(track);
      };
      if ('requestIdleCallback' in window) requestIdleCallback(enrich, { timeout: 3500 });
      else setTimeout(enrich, 1800);
    }
  } else {
    loadTrackLyrics(track);
  }
  syncLyricStageMeta();
  syncDesktopLyrics(true);
  updateAdaptivePlayerLayout();
  UiMotion.finishTrack(trackMotion,options.trackDirection);
  if ($('#trackDetailOverlay').classList.contains('show')) renderTrackDetail();
  window.RemoteControlUI?.push();
  if (autoplay) void playAudio();
}

function applyCover(track) {
  const coverArt = $('.cover-art');
  if (track.coverUrl) {
    coverArt.classList.add('has-art');
    coverArt.style.backgroundImage = `url(${JSON.stringify(track.coverUrl)})`;
  } else {
    coverArt.classList.remove('has-art');
    coverArt.style.removeProperty('background-image');
  }
  syncMiniPlayer();
  if (state.tracks[state.current]?.id === track.id) {
    pushWallpaperThumbnail(track); window.AdvancedListening.protect(track);
  }
  if (String(track.coverUrl || '').startsWith('file:')) void ensureTrackCover(track);
}

const coverProbeMemo = new Map();

function normalizeCacheScope(scope) {
  return scope === 'offline' ? 'offline' : 'online';
}

function cacheScopeForTrack(track) {
  return track?.path || track?.coverCacheScope === 'offline' ? 'offline' : 'online';
}

function cacheEpoch(scope) {
  return state.cacheEpochs[normalizeCacheScope(scope)];
}

function isCacheEpochCurrent(scope, epoch) {
  const normalized = normalizeCacheScope(scope);
  return !state.cacheClearingScopes.has(normalized) && state.cacheEpochs[normalized] === epoch;
}

async function runScopedCacheMutation(scope, expectedEpoch, producer) {
  const normalized = normalizeCacheScope(scope);
  if (!isCacheEpochCurrent(normalized, expectedEpoch)) return null;
  const jobs = state.cacheMutationJobs[normalized];
  const job = Promise.resolve().then(producer);
  jobs.add(job);
  try {
    const value = await job;
    return isCacheEpochCurrent(normalized, expectedEpoch) ? value : null;
  } finally {
    jobs.delete(job);
  }
}

function probeCoverUrl(url) {
  const key = String(url || '');
  if (!key.startsWith('file:')) return Promise.resolve(Boolean(key));
  const cached = coverProbeMemo.get(key);
  if (cached && Date.now() - cached.at < 30000) return Promise.resolve(cached.ok);
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      coverProbeMemo.set(key, { ok, at: Date.now() });
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 2500);
    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    image.src = key;
  });
}

async function ensureTrackCover(track, options = {}) {
  if (!track?.id) return false;
  const scope = cacheScopeForTrack(track);
  const epoch = cacheEpoch(scope);
  if (!isCacheEpochCurrent(scope, epoch)) return false;
  const existingJob = state.coverRepairJobs.get(track.id);
  if (existingJob?.scope === scope && existingJob?.epoch === epoch) return existingJob.promise;
  const record = { scope, epoch, promise: null };
  const job = (async () => {
    const originalUrl = String(track.coverUrl || '');
    if (!options.force && originalUrl && await probeCoverUrl(originalUrl)) return true;
    if (originalUrl.startsWith('file:')) delete track.coverUrl;
    let repairedUrl = '';
    if (track.path && window.ripple.importAudioPaths) {
      const records = await runScopedCacheMutation('offline', epoch,
        () => window.ripple.importAudioPaths([track.path]).catch(() => [])) || [];
      repairedUrl = records.find((record) => record?.path === track.path)?.coverUrl || '';
      if (repairedUrl) track.coverCacheScope = 'offline';
    }
    if (!repairedUrl && track.coverSourceUrl && navigator.onLine) {
      const cover = await runScopedCacheMutation(scope, epoch, () => (scope === 'offline'
        ? window.ripple.cacheOfflineCover?.(track.coverSourceUrl, `${track.id}:repair`).catch(() => null)
        : window.ripple.netCover?.(track.coverSourceUrl).catch(() => null)));
      repairedUrl = cover?.url || '';
    }
    if (!isCacheEpochCurrent(scope, epoch)) return false;
    if (repairedUrl) {
      track.coverUrl = repairedUrl;
      coverProbeMemo.set(repairedUrl, { ok: true, at: Date.now() });
    }
    persistLibrary();
    renderTrackList();
    if (state.tracks[state.current]?.id === track.id) applyCover(track);
    return Boolean(repairedUrl);
  })().finally(() => {
    if (state.coverRepairJobs.get(track.id) === record) state.coverRepairJobs.delete(track.id);
  });
  record.promise = job;
  state.coverRepairJobs.set(track.id, record);
  return job;
}

/* ---------- 播放模式：顺序 / 列表循环 / 单曲循环 / 随机 ---------- */

const PLAY_MODE_DEFS = {
  sequence: { glyph: '→', label: '顺序播放' },
  loop: { glyph: '⟳', label: '列表循环' },
  one: { glyph: '①', label: '单曲循环' },
  shuffle: { glyph: '⤨', label: '随机播放' }
};

function cyclePlayMode() {
  const order = ['sequence', 'loop', 'one', 'shuffle'];
  state.playMode = order[(order.indexOf(state.playMode) + 1) % order.length];
  cancelStreamPreflight();
  localStorage.setItem('ripple-playmode', state.playMode);
  state.playbackEngine?.prepareNext();
  syncPlayModeButton();
  toast(`播放模式：${PLAY_MODE_DEFS[state.playMode].label}`);
}

function syncPlayModeButton() {
  const def = PLAY_MODE_DEFS[state.playMode];
  const button = $('#playMode');
  button.textContent = def.glyph;
  button.dataset.modeLabel = def.label;
  button.title = `播放模式：${def.label}（点击切换）`;
  button.setAttribute('aria-label', `播放模式：${def.label}`);
  button.classList.toggle('active', state.playMode !== 'sequence');
}

// 随机模式下「下一首 / 播完」跳到未在播的随机曲目
function nextTrackIndex() {
  if (state.playMode === 'shuffle' && state.tracks.length > 1) {
    let index = state.current;
    while (index === state.current) index = Math.floor(Math.random() * state.tracks.length);
    return index;
  }
  return (state.current + 1 + state.tracks.length) % state.tracks.length;
}

function setPlaybackIntent(wanted, options = {}) {
  const next = Boolean(wanted);
  if (state.playbackWanted !== next || options.forceGeneration) {
    state.playbackIntentGeneration += 1;
  }
  state.playbackWanted = next;
  if (options.clearRecovery || !next) {
    state.playbackRecoveryPending = '';
    state.playbackRecoveryAttempts = 0;
    clearTimeout(state.playbackRecoveryTimer);
    state.playbackRecoveryTimer = 0;
  }
  if (!next) state.autoAdvanceSession = null;
  if (!next) {
    cancelActiveStreamOperation('paused');
    cancelStreamPreflight();
    hideStreamLoading();
  }
}

function createAutoAdvanceSession(previousTrackId = '') {
  return {
    token: ++state.autoAdvanceToken,
    attempted: new Set(previousTrackId ? [previousTrackId] : []),
    failures: 0,
    busy: false
  };
}

function nextAutoAdvanceSelection(session) {
  for (let pass = 0; pass < state.tracks.length; pass += 1) {
    const queued = dequeueNextSlot();
    if (!queued) break;
    if (!session.attempted.has(state.tracks[queued.index]?.id)) return queued;
  }
  for (let pass = 0; pass < state.tracks.length; pass += 1) {
    const radio = nextRadioTrackIndex();
    if (radio < 0) break;
    if (!session.attempted.has(state.tracks[radio]?.id)) return { index: radio };
  }
  const candidates = [];
  for (let step = 1; step <= state.tracks.length; step += 1) {
    const raw = state.current + step;
    if (state.playMode === 'sequence' && raw >= state.tracks.length) break;
    const index = raw % state.tracks.length;
    const id = state.tracks[index]?.id;
    if (id && !session.attempted.has(id)) candidates.push(index);
  }
  if (!candidates.length) return null;
  const index = state.playMode === 'shuffle' ? candidates[Math.floor(Math.random() * candidates.length)] : candidates[0];
  return { index };
}

async function handleAutoAdvanceFailure(track) {
  const session = state.autoAdvanceSession;
  if (!session || session.busy || state.tracks[state.current]?.id !== track?.id) return false;
  if (track.source && !navigator.onLine) {
    state.playbackRecoveryPending = track.id;
    toast('网络已断开，已保留当前队列，恢复连接后继续播放');
    return true;
  }
  session.busy = true;
  session.attempted.add(track.id);
  session.failures += 1;
  if (session.failures >= 3) {
    state.autoAdvanceSession = null;
    setPlaybackIntent(false);
    audio.pause();
    setPlaying(false);
    toast('连续 3 首歌曲无法播放，已停止自动跳过，请检查文件或网络');
    return true;
  }
  const next = nextAutoAdvanceSelection(session);
  if (!next) {
    state.autoAdvanceSession = null;
    setPlaybackIntent(false);
    audio.pause();
    setPlaying(false);
    toast('队列中没有其他可播放歌曲');
    return true;
  }
  const failedTitle = track.title || '当前歌曲';
  session.busy = false;
  toast(`「${failedTitle}」无法播放，正在尝试下一首（${session.failures}/3）`);
  goToTrack(next.index, true, 1, { autoAdvanceSession: session, queueEntryId: next.queueEntryId });
  return true;
}

function handleTrackEnded() {
  if (!state.tracks.length) return;
  if (state.sleep?.mode === 'end') {
    finishSleepTimer();
    return;
  }
  if (window.ListeningTools.loopEnded()) return;
  window.ExperienceTools.ended();
  if (state.playbackEngine?.handlesEnd()) return;
  const session = createAutoAdvanceSession(state.tracks[state.current]?.id);
  const queued = dequeueNextSlot();
  if (queued) {
    goToTrack(queued.index, true, 1, { autoAdvanceSession: session, startFromBeginning: queued.index === state.current, queueEntryId: queued.queueEntryId });
    return;
  }
  const radioIndex = nextRadioTrackIndex();
  if (radioIndex >= 0) {
    goToTrack(radioIndex, true, 1, { autoAdvanceSession: session });
    return;
  }
  if (state.playMode === 'one') {
    state.autoAdvanceSession = session;
    audio.currentTime = 0;
    playAudio();
    return;
  }
  if (state.playMode === 'sequence' && state.current >= state.tracks.length - 1) {
    setPlaybackIntent(false);
    setPlaying(false);
    toast('列表播放完毕');
    return;
  }
  goToTrack(nextTrackIndex(), true, 1, { autoAdvanceSession: session });
}

function changeTrack(delta, autoplay = true) {
  if (!state.tracks.length) return toast('请先导入本地音乐');
  state.autoAdvanceSession = null;
  if (delta > 0) {
    const queued = dequeueNextSlot();
    if (queued) {
      goToTrack(queued.index, autoplay, 1, { startFromBeginning: queued.index === state.current, queueEntryId: queued.queueEntryId });
      return;
    }
    const radioIndex = nextRadioTrackIndex();
    if (radioIndex >= 0) {
      goToTrack(radioIndex, autoplay, 1);
      return;
    }
  }
  const next = delta > 0 && state.playMode === 'shuffle'
    ? nextTrackIndex()
    : state.current < 0 ? 0 : (state.current + delta + state.tracks.length) % state.tracks.length;
  goToTrack(next, autoplay, delta);
}

function goToTrack(next, autoplay, delta, options = {}) {
  selectTrack(next, autoplay, { preserveRadio: state.radioActive, trackDirection:delta<0?-1:1, ...options });
}

async function handlePlaybackCommand(raw) {
  const command=PlaybackCommandCore.normalize(raw);if(!command)return false;
  const {action,value}=command;
  if(action==='toggle'){if(state.current>=0)await togglePlay();}
  else if(action==='next'||action==='prev')changeTrack(action==='next'?1:-1,true);
  else if(action==='pause'){setPlaybackIntent(false);audio.pause();}
  else if(action==='play'||action==='resume'){if(audio.paused&&state.tracks[state.current]&&!state.tracks[state.current].sourceUnavailable){setPlaybackIntent(true,{clearRecovery:true});await playAudio();}}
  else if(action==='volume')setVolume(value);
  else if(action==='seek')MusicSpace.seek(value);
  else if(action==='mute'){state.muted=value;localStorage.setItem('ripple-muted',value?'1':'0');applyMasterGain();syncVolumeUi();}
  window.RemoteControlUI?.push(true);syncDesktopLyrics(true);return true;
}

async function togglePlay() {
  if (state.current < 0) return importFiles();
  state.autoAdvanceSession = null;
  if (!state.playbackWanted) {
    setPlaybackIntent(true, { clearRecovery: true });
    await playAudio();
  } else {
    setPlaybackIntent(false);
    audio.pause();
  }
}

async function playAudio(options = {}) {
  if (!state.playbackWanted) return false;
  if (state.noiseEnabled && state.noiseMode === 'solo') {
    state.noiseMode = 'mix';
    state.noiseResumeTrack = false;
    localStorage.setItem('ripple-noise-mode', state.noiseMode);
    syncNoiseUi();
  }
  const track = state.tracks[state.current];
  const trackId = options.expectedTrackId || track?.id || '';
  const intentGeneration = Number.isFinite(options.expectedGeneration)
    ? options.expectedGeneration
    : state.playbackIntentGeneration;
  const intentIsCurrent = () => state.playbackWanted
    && state.playbackIntentGeneration === intentGeneration
    && state.tracks[state.current]?.id === trackId;
  if (!intentIsCurrent()) return false;
  if (track?.source && !track.sourceRemoved) {
    const cachedAudio = await window.ripple.cacheAudioGet?.(track.id).catch(() => null);
    if (!intentIsCurrent()) return false;
    if (!cachedAudio && track.offlineAudio) {
      delete track.offlineAudio; delete track.url; delete track.streamResolvedAt;
      audio.removeAttribute('src'); audio.load();
    }
    if (cachedAudio?.url) {
      track.offlineAudio = true;
      if (track.url !== cachedAudio.url || audio.getAttribute('src') !== cachedAudio.url) {
        track.url = cachedAudio.url; audio.removeAttribute('crossorigin'); audio.src = track.url; audio.load();
      }
      window.AdvancedListening.protect(track);
    }
  }
  if (track?.id && state.pendingTrackEnrichment === track.id) {
    state.pendingTrackEnrichment = '';
    loadTrackLyrics(track);
  }
  if (track?.source && !track.sourceRemoved && !track.offlineAudio && !streamIsFresh(track)) {
    if (!navigator.onLine) {
      state.playbackRecoveryPending = track.id;
      toast('网络已断开，在线播放正在等待连接恢复');
      return;
    }
    delete track.lastStreamFailure;
    const refreshed = await refreshOnlineTrackStream(track, { quiet: Boolean(state.autoAdvanceSession) });
    if (!refreshed) {
      if (!intentIsCurrent()) return false;
      if (!track.lastStreamFailure) return false;
      if (!await handleAutoAdvanceFailure(track)) setPlaybackIntent(false);
      return false;
    }
  } else if (track?.source && !track.sourceRemoved && track.url && !audio.getAttribute('src')) {
    audio.crossOrigin = 'anonymous';
    audio.src = track.url;
    audio.load();
  }
  if (!intentIsCurrent()) return false;
  ensureAudioAnalysis();
  if (state.audioContext?.state === 'suspended') await state.audioContext.resume();
  if (!intentIsCurrent()) return false;
  try {
    await audio.play();
    return true;
  } catch (error) {
    if (!intentIsCurrent()) return false;
    if (error?.name === 'NotAllowedError') {
      setPlaybackIntent(false);
      toast('播放被系统阻止，请再点击一次播放');
    } else if (!await handleAutoAdvanceFailure(track)) {
      setPlaybackIntent(false);
      toast('无法开始播放，请检查音频文件或网络连接');
    }
    return false;
  }
}

function clearPlaybackStallWatchdog() {
  clearTimeout(state.playbackStallTimer);
  state.playbackStallTimer = 0;
}

function schedulePlaybackStallRecovery() {
  if (audio.paused || state.current < 0 || !state.playbackWanted) return;
  clearPlaybackStallWatchdog();
  const track = state.tracks[state.current];
  const trackId = track?.id || '';
  if (!trackId) return;
  state.playbackStallTimer = window.setTimeout(async () => {
    state.playbackStallTimer = 0;
    if (audio.paused || !state.playbackWanted || state.tracks[state.current]?.id !== trackId
      || audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
    const now = Date.now();
    if (!track.source) {
      if (now - state.playbackRecoveryAt < 15000) return;
      state.playbackRecoveryAt = now;
      toast('本地音频读取较慢，正在等待磁盘恢复');
      return;
    }
    if (!navigator.onLine) {
      state.playbackRecoveryPending = trackId;
      toast('网络已断开，在线播放正在等待连接恢复');
      return;
    }
    if (now - state.playbackRecoveryAt < 15000) return;
    state.playbackRecoveryAt = now;
    toast(`「${track.title}」缓冲超时，正在自动切换可用音源`);
    track.streamResolvedAt = 0;
    delete track.lastStreamFailure;
    const intentGeneration = state.playbackIntentGeneration;
    const refreshed = await refreshOnlineTrackStream(track);
    if (refreshed && state.playbackWanted && state.playbackIntentGeneration === intentGeneration
      && state.tracks[state.current]?.id === trackId) {
      await playAudio({ expectedGeneration: intentGeneration, expectedTrackId: trackId });
    }
    else if (!refreshed && track.lastStreamFailure && state.playbackWanted && state.tracks[state.current]?.id === trackId) {
      state.playbackRecoveryPending = trackId;
      schedulePendingPlaybackRecovery();
    }
  }, 8000);
}

function schedulePendingPlaybackRecovery() {
  if (state.playbackRecoveryTimer || !state.playbackRecoveryPending || !state.playbackWanted) return;
  if (!navigator.onLine || state.playbackRecoveryAttempts >= 2) return;
  const delay = state.playbackRecoveryAttempts === 0 ? 3000 : 10000;
  state.playbackRecoveryTimer = window.setTimeout(() => {
    state.playbackRecoveryTimer = 0;
    void recoverPendingOnlinePlayback();
  }, delay);
}

async function recoverPendingOnlinePlayback() {
  const trackId = state.playbackRecoveryPending;
  if (!trackId || !navigator.onLine || state.playbackRecoveryInFlight) return;
  const track = state.tracks[state.current];
  if (!track || track.id !== trackId || !track.source || !state.playbackWanted
    || audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
    state.playbackRecoveryPending = '';
    state.playbackRecoveryAttempts = 0;
    return;
  }
  const intentGeneration = state.playbackIntentGeneration;
  state.playbackRecoveryInFlight = true;
  state.playbackRecoveryAt = Date.now();
  toast(`网络已恢复，正在续播「${track.title}」`);
  track.streamResolvedAt = 0;
  delete track.lastStreamFailure;
  try {
    const refreshed = await refreshOnlineTrackStream(track, { quiet: true });
    const stillCurrent = state.tracks[state.current]?.id === trackId;
    const intentUnchanged = state.playbackWanted && state.playbackIntentGeneration === intentGeneration;
    if (refreshed && stillCurrent && intentUnchanged) {
      state.playbackRecoveryPending = '';
      state.playbackRecoveryAttempts = 0;
      clearTimeout(state.playbackRecoveryTimer);
      state.playbackRecoveryTimer = 0;
      if (!state.playbackWanted || state.playbackIntentGeneration !== intentGeneration
        || state.tracks[state.current]?.id !== trackId) return;
      await playAudio({ expectedGeneration: intentGeneration, expectedTrackId: trackId });
      return;
    }
    if (!refreshed && track.lastStreamFailure && stillCurrent && intentUnchanged) {
      state.playbackRecoveryAttempts += 1;
      state.playbackRecoveryPending = trackId;
      schedulePendingPlaybackRecovery();
    }
  } finally {
    state.playbackRecoveryInFlight = false;
  }
}

async function restoreStreamPosition(trackId, position, selectionGeneration = state.trackSelectionGeneration) {
  if (!Number.isFinite(position) || position < 1) return;
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeEventListener('loadedmetadata', onReady);
      audio.removeEventListener('error', finish);
      resolve();
    };
    const onReady = () => {
      if (state.tracks[state.current]?.id === trackId
        && state.trackSelectionGeneration === selectionGeneration) {
        const duration = Number(audio.duration) || Number(state.tracks[state.current]?.duration) || 0;
        audio.currentTime = duration > 0 ? Math.min(position, Math.max(0, duration - .25)) : position;
        updateProgress();
      }
      finish();
    };
    const timer = setTimeout(finish, 2400);
    audio.addEventListener('loadedmetadata', onReady, { once: true });
    audio.addEventListener('error', finish, { once: true });
    if (audio.readyState >= 1) onReady();
  });
}

async function refreshOnlineTrackStream(track, options = {}) {
  const key = track?.id || '';
  if (!key) return false;
  const existing = state.streamRefreshes.get(key);
  if (existing?.cancelGeneration === state.streamCancelGeneration) return existing.promise;
  hidePlayError();
  const restoreAt = state.tracks[state.current]?.id === key ? Number(audio.currentTime) || 0 : 0;
  const selectionGeneration = state.trackSelectionGeneration;
  const loading = showStreamLoading(`${track.title} · 刷新音源`, track);
  const cancelGeneration = state.streamCancelGeneration;
  const refreshPromise = (async () => {
    let result;
    try {
      result = await requestOnlineStream({
        ...track,
        platform: track.source,
        id: track.onlineId || track.id.split(':')[1],
        quality: state.audioQuality,
        refresh: Boolean(options.force || state.streamRetryTrack === track.id)
      }, loading.operationId, loading.preflight);
      if (result?.url) {
        loading.sourceReadyAt = performance.now();
        loading.cacheHit = result.cacheHit;
      }
    } catch (error) {
      result = { error: error?.message || '音源刷新失败', retryable: true };
    } finally {
      if (result?.timedOut && !options.quiet) showStreamFailure(result.error, loading.token);
      else if ((!result?.url || !state.playbackWanted) && loading.token === state.streamToken) hideStreamLoading(loading.operationId);
    }
    if (cancelGeneration !== state.streamCancelGeneration) return false;
    if (!result?.url) {
      track.lastStreamFailure = {
        code: result?.code || (result?.timedOut ? 'TIMEOUT' : 'UNAVAILABLE'),
        retryable: result?.retryable !== false,
        at: Date.now()
      };
      if (!options.quiet) {
        const retry = track.lastStreamFailure.retryable && !result?.canceled ? () => {
          if (state.tracks[state.current]?.id !== key || state.trackSelectionGeneration !== selectionGeneration) return;
          setPlaybackIntent(true, { clearRecovery: true });
          void playAudio();
        } : null;
        showPlayError(result?.error || '音源刷新失败', result?.pageUrl || track.pageUrl, retry,
          result?.canceled ? null : { track });
      }
      return false;
    }
    if (state.tracks[state.current]?.id !== key || state.trackSelectionGeneration !== selectionGeneration) return false;
    if (state.playbackWanted) startStreamPlayback(loading, track);
    track.url = makeStreamProxyUrl(result.url);
    track.streamResolvedAt = Date.now();
    track.streamExpiresAt = result.expiresAt || 0;
    delete track.lastStreamFailure;
    track.streamQuality = result.qualityLabel || '';
    audio.crossOrigin = 'anonymous';
    audio.src = track.url;
    audio.load();
    await restoreStreamPosition(key, restoreAt, selectionGeneration);
    persistLibrary();
    if (cancelGeneration !== state.streamCancelGeneration
      || state.tracks[state.current]?.id !== key
      || state.trackSelectionGeneration !== selectionGeneration) return false;
    $('#sourceLabel').textContent = `${SOURCE_LABELS[track.source] || 'ONLINE'}${track.streamQuality ? ` · ${track.streamQuality}` : ''}`;
    return true;
  })();
  const refreshRecord = { cancelGeneration, promise: refreshPromise };
  state.streamRefreshes.set(key, refreshRecord);
  try {
    return await refreshPromise;
  } finally {
    if (state.streamRefreshes.get(key) === refreshRecord) state.streamRefreshes.delete(key);
  }
}

function setPlaying(playing) {
  const changed=state.playing!==playing;
  state.playing = playing;
  if (!playing) clearPlayerLyricHandoff();
  document.body.classList.toggle('is-playing', playing);
  resetRenderWindow();
  adaptiveSceneQuality.reset();
  state.lastDraw = 0;
  state.nextRenderAt = 0;
  $('#playIcon').textContent = playing ? 'Ⅱ' : '▶';
  $('#play').setAttribute('aria-label', playing ? '暂停' : '播放');
  $('#play').setAttribute('aria-pressed', String(playing));
  $('#miniPlayIcon').textContent = playing ? 'Ⅱ' : '▶';
  if(changed){
    UiMotion.playbackIcon($('#playIcon'));
    UiMotion.playbackIcon($('#miniPlayIcon'));
  }
  $('#miniPlay').setAttribute('aria-label', playing ? '暂停' : '播放');
  $('#miniPlay').setAttribute('aria-pressed', String(playing));
  $('#miniPlayer').classList.toggle('is-playing', playing);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  window.ripple?.notifyPlayState?.(playing === true);
  const track = state.tracks[state.current];
  syncWindowTitle(track);
  if (playing && track && state.preferenceTrackId !== track.id && window.ExperienceTools.canRecord()) {
    state.preferenceTrackId = track.id;
    track.playCount = Math.max(0, Number(track.playCount) || 0) + 1;
    track.lastPlayedAt = Date.now();
    persistLibrary();
  }
  syncDesktopLyrics(true);
  pushWallpaperPlayback();
  scheduleFocusVisibilityCheck();
}

function syncTransportAvailability() {
  const available = Boolean(state.tracks[state.current]);
  ['#play', '#previous', '#next', '#likeButton'].forEach((selector) => {
    const control = $(selector);
    if (control) control.disabled = !available;
  });
  const seek = $('#seek');
  if (seek) seek.disabled = !available;
  const miniSeek = $('#miniSeek');
  if (miniSeek) miniSeek.disabled = !available;
  if (!available) {
    $('#play')?.setAttribute('aria-label', '请先选择歌曲');
    $('#likeButton')?.setAttribute('aria-label', '请先选择歌曲');
  }
}

function syncWindowTitle(track = state.tracks[state.current]) {
  const live = $('#nowPlayingStatus');
  const status = track
    ? `${state.playing ? '正在播放' : '已暂停'}：${track.title || '未知歌曲'}，${track.artist || '未知歌手'}`
    : '尚未选择歌曲';
  if (live && live.textContent !== status) live.textContent = status;
  if ($('#queueDrawer')?.classList.contains('open')) syncQueueNow(track);
  if (!track) {
    document.title = 'Ripple';
    return;
  }
  const identity = [track.title || '未知歌曲', track.artist || '未知歌手'].join(' — ');
  document.title = `${state.playing ? '▶ ' : ''}${identity} · Ripple`;
}

function updateProgress() {
  const duration = audio.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const position = audio.currentTime;
  const step = String(Math.round(position / duration * 1000));
  const elapsed = formatTime(position);
  for (const id of ['#seek', '#miniSeek']) {
    const input = $(id);
    if (PlaybackTimeline.isPreviewing(input)) continue;
    if (input.value !== step) {
      input.value = step;
      syncRange(input);
    }
    if (input.getAttribute('aria-valuetext') !== elapsed) input.setAttribute('aria-valuetext', elapsed);
  }
  const play = $('#play');
  const angle = `${Math.round(position / duration * 3600) / 10}deg`;
  if (play.style.getPropertyValue('--play-progress') !== angle) play.style.setProperty('--play-progress', angle);
  const total = formatTime(duration);
  for (const [id, copy] of [['#currentTime', elapsed], ['#miniCurrentTime', elapsed], ['#duration', total], ['#miniDuration', total]]) {
    const node = $(id);
    if (id === '#currentTime' && PlaybackTimeline.isPreviewing($('#seek'))
      || id === '#miniCurrentTime' && PlaybackTimeline.isPreviewing($('#miniSeek'))) continue;
    if (node.textContent !== copy) node.textContent = copy;
  }
  persistPlaybackPosition(false);
  updateLyricsDisplay();
  PlaybackTimeline.positionChanged();
  syncDesktopLyrics(false);
  syncMediaPositionState(false);
  pushWallpaperTimeline();
  maybePreflightNextStream(duration - position);
}

function normalizeResumeRecord(value) {
  const position = typeof value === 'number' ? value : Number(value?.position);
  const updatedAt = typeof value === 'object' ? Number(value?.updatedAt) || 0 : 0;
  return { position, updatedAt };
}

function persistResumePositions() {
  if (!window.ExperienceTools.canRecord()) return;
  const positions = state.resumePositions && typeof state.resumePositions === 'object'
    ? state.resumePositions
    : {};
  state.resumePositions = Object.fromEntries(Object.entries(positions)
    .map(([id, value]) => [id, normalizeResumeRecord(value)])
    .filter(([id, value]) => id && Number.isFinite(value.position) && value.position >= 8)
    .sort((left, right) => right[1].updatedAt - left[1].updatedAt)
    .slice(0, 120));
  state.resumeRevision += 1;
  localStorage.setItem('ripple-resume-positions', JSON.stringify(state.resumePositions));
}

function persistPlaybackPosition(force = false) {
  if (!window.ExperienceTools.canRecord()) return;
  const now = performance.now();
  if (!force && now - state.lastResumePersistAt < 4000) return;
  const track = state.tracks[state.current];
  if (!track?.id) return;
  if (!state.resumePositions || typeof state.resumePositions !== 'object') state.resumePositions = {};
  const position = Number(audio.currentTime) || 0;
  const duration = Number.isFinite(audio.duration) ? audio.duration : Number(track.duration) || 0;
  state.lastResumePersistAt = now;
  if (position < 8 || (duration > 0 && position >= duration - 12)) {
    delete state.resumePositions[track.id];
  } else {
    state.resumePositions[track.id] = {
      position: Math.round(position * 10) / 10,
      updatedAt: Date.now()
    };
  }
  persistResumePositions();
}

function restorePlaybackPosition() {
  const track = state.tracks[state.current];
  if (!track?.id || state.pendingResumeTrack !== track.id) return;
  state.pendingResumeTrack = '';
  const record = normalizeResumeRecord(state.resumePositions?.[track.id]);
  const duration = Number(audio.duration) || Number(track.duration) || 0;
  if (!Number.isFinite(record.position) || record.position < 8 || (duration > 0 && record.position >= duration - 12)) {
    if (state.resumePositions?.[track.id]) clearPlaybackPosition(track.id);
    return;
  }
  audio.currentTime = record.position;
  updateProgress();
  toast(`继续播放 · ${formatTime(record.position)}`);
}

function clearPlaybackPosition(trackId) {
  if (!window.ExperienceTools.canRecord()) return;
  if (!trackId || !state.resumePositions?.[trackId]) return;
  delete state.resumePositions[trackId];
  persistResumePositions();
}

function prunePlaybackPositions() {
  const validIds = new Set(state.tracks.map((track) => track.id));
  const before = Object.keys(state.resumePositions || {}).length;
  state.resumePositions = Object.fromEntries(Object.entries(state.resumePositions || {})
    .filter(([id]) => validIds.has(id)));
  if (Object.keys(state.resumePositions).length !== before) persistResumePositions();
}

function updateTrackDuration(index, duration) {
  const track = state.tracks[index];
  if (!track || !Number.isFinite(duration) || track.duration === duration) return;
  track.duration = duration;
  persistLibrary();
  if ($('#libraryView').classList.contains('active')) renderTrackList();
}

function toggleLike() {
  if (state.current < 0) return toast('先选择一首音乐');
  toggleTrackLike(state.tracks[state.current]);
}

function toggleTrackLike(track) {
  if (!track?.id) return;
  const id = track.id;
  if (state.liked.has(id)) state.liked.delete(id);
  else {
    state.liked.add(id);
    const burst = id === state.tracks[state.current]?.id ? $('#likeBurst') : null;
    if (burst) {
      burst.classList.remove('show');
      void burst.offsetWidth;
      burst.classList.add('show');
    }
  }
  localStorage.setItem('ripple-liked', JSON.stringify([...state.liked]));
  state.libraryRevision += 1;
  state.libraryRenderKey = '';
  updateLike();
  updatePersonalDock();
  if ($('#libraryView').classList.contains('active')) renderTrackList();
  if ($('#trackDetailOverlay').classList.contains('show')) renderTrackDetail();
}

function updateLike() {
  const liked = state.current >= 0 && state.liked.has(state.tracks[state.current].id);
  $('#likeButton').classList.toggle('liked', liked);
  $('#likeButton').setAttribute('aria-pressed', String(liked));
  $('#likeButton').setAttribute('aria-label', liked ? '取消喜欢' : '加入喜欢');
}

function viewScrollNode(view) {
  if (view === 'library') {
    if (!$('#aiRadioStudio')?.hidden) return $('#aiRadioList');
    if (!$('#librarySheet')?.hidden) return $('#sheetList');
    return $('#trackList');
  }
  if (view === 'online') return $('#onlineList');
  if (view === 'mine') return !$('#mineDetail')?.hidden ? $('#mineDetailList') : $('#mineHome');
  return null;
}

function viewScrollContext(view) {
  if (view === 'library') {
    if (!$('#aiRadioStudio')?.hidden) return 'library:radio';
    if (!$('#librarySheet')?.hidden) return 'library:sheet';
    return 'library:home';
  }
  if (view === 'mine') return !$('#mineDetail')?.hidden ? 'mine:detail' : 'mine:home';
  return view;
}

function saveViewScroll(view) {
  const node = viewScrollNode(view);
  if (!node || !view) return;
  state.viewScroll[viewScrollContext(view)] = Math.max(0, Math.round(node.scrollTop));
  localStorage.setItem('ripple-view-scroll', JSON.stringify(state.viewScroll));
}

function restoreViewScroll(view) {
  const node = viewScrollNode(view);
  if (!node) return;
  node.scrollTop = Math.max(0, Number(state.viewScroll[viewScrollContext(view)]) || 0);
}

function beginViewTransition(activeView, snapshot) {
  if (activeView) UiMotion.page(activeView, snapshot);
}

function beginModeTransition(previousMode, nextMode, snapshot) {
  if (previousMode !== nextMode) UiMotion.moveArtwork(snapshot, '#cover', UiMotion.timing('mode'));
}

function switchView(view, options = {}) {
  if (!['player', 'library', 'online', 'mine'].includes(view)) view = 'player';
  if(view!=='player')window.ListeningDesign?.cancelNavigation(options.transition!==false);
  const previousView = $('.view.active')?.id;
  const previousKey = previousView?.replace(/View$/, '');
  const motionSnapshot = previousKey !== view && options.transition !== false
    ? UiMotion.preparePage(previousKey, view) : null;
  if (previousKey && previousKey !== view) {
    saveViewScroll(previousKey);
    resetRenderWindow();
    adaptiveSceneQuality.reset();
  }
  state.activeView = view;
  state.nextRenderAt = 0;
  document.body.dataset.view = view;
  if (options.persist !== false) localStorage.setItem('ripple-active-view', view);
  if (view !== 'player' && state.wallpaperInteraction) setWallpaperInteractionMode(false);
  // Clear transient transforms left by player pointer effects before a view swap.
  // This prevents the player from appearing shifted after returning from a playlist.
  resetParallax();
  setFocusHidden(false);
  closePlayQueue();
  closePanel();
  $('#playerView').classList.toggle('active', view === 'player');
  $('#libraryView').classList.toggle('active', view === 'library');
  $('#onlineView').classList.toggle('active', view === 'online');
  $('#mineView').classList.toggle('active', view === 'mine');
  syncMiniPlayer();
  ['player', 'library', 'online', 'mine'].forEach((key) => {
    const node = $(`#${key}View`);
    const active = key === view;
    node.setAttribute('aria-hidden', String(!active));
    node.inert = !active;
  });
  $$('.nav-item').forEach((button) => {
    const active = button.dataset.view === view;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (view === 'mine' && !state.mine.loaded) loadMyPlaylists();
  if (view === 'online' && state.onlineSource !== 'navidrome' && !state.onlineChart) {
    if (navigator.onLine) loadOnlineChart('19723756', false);
    else $('#onlineStatus').textContent = '当前处于离线模式，可搜索本机保存过的结果';
  }
  if (view === 'library') renderTrackList();
  const activeView = $(`#${view}View`);
  if (options.transition !== false && previousView !== activeView?.id && activeView && motionAllowed()) {
    beginViewTransition(activeView, motionSnapshot);
    // 光尘从导航里被点中的那一项发出，切换像是"这一下推开了一页"。
    const origin = document.querySelector('.nav-item.active') || activeView;
    window.ParticleMotes?.burstAt(origin, 'view');
  } else {
    if (previousKey !== view&&!options.spatial) UiMotion.cancel();
  }
  if (options.history !== false) UiNavigation.visit(view);
  UiMotion.updateIndicator();
  activeView?.querySelectorAll('.track-list, .mine-scroll, .online-results').forEach((node) => { node.scrollLeft = 0; });
  requestAnimationFrame(() => {
    updateAdaptivePlayerLayout();
    restoreViewScroll(view);
    if (view === 'player') {
      const scale = Math.min(window.devicePixelRatio || 1, currentProfile().dpr);
      if (state.viewportWidth !== innerWidth || state.viewportHeight !== innerHeight
        || canvas.width !== Math.floor(innerWidth * scale)
        || canvas.height !== Math.floor(innerHeight * scale)) resizeCanvas();
    }
  });
  scheduleFocusVisibilityCheck();
}

function syncMiniPlayer() {
  const player = $('#miniPlayer');
  if (!player) return;
  const track = state.tracks[state.current];
  const visible = Boolean(track) && state.activeView !== 'player';
  player.hidden = !visible;
  document.body.classList.toggle('show-mini-player', visible);
  if (!track) return;
  $('#miniPlayerTitle').textContent = track.title || '未知歌曲';
  $('#miniPlayerArtist').textContent = [track.artist || '未知歌手', track.album || '未知专辑'].join(' · ');
  $('#miniDuration').textContent = formatTime(Number.isFinite(audio.duration) ? audio.duration : track.duration || 0);
  $('#miniCurrentTime').textContent = formatTime(audio.currentTime || 0);
  const cover = $('#miniPlayerCover');
  cover.classList.toggle('has-art', Boolean(track.coverUrl));
  if (track.coverUrl) cover.style.backgroundImage = `url(${JSON.stringify(track.coverUrl)})`;
  else cover.style.removeProperty('background-image');
}

function setMode(mode) {
  const previousMode = state.mode;
  const nextMode = mode === 'lite' ? 'lite' : 'immersive';
  // 已经有一次 View Transition 在跑时，封面与布局由它的快照接管，不再叠一层 WAAPI。
  const solo = !UiMotion.transitioning();
  const artwork = solo && previousMode !== nextMode && state.activeView === 'player' ? UiMotion.captureArtwork('#cover') : null;
  const layoutMotion = solo && previousMode !== nextMode && state.activeView === 'player' ? UiMotion.prepareMode() : null;
  state.mode = mode === 'lite' ? 'lite' : 'immersive';
  document.body.classList.toggle('lite', state.mode === 'lite');
  if (state.mode === 'lite' && state.focusHidden) setFocusHidden(false);
  if (state.mode === 'immersive') noteUserActivity();
  localStorage.setItem('ripple-mode', state.mode);
  applyLyricScale();
  updateAdaptivePlayerLayout();
  beginModeTransition(previousMode, state.mode, artwork);
  if(layoutMotion) UiMotion.mode(layoutMotion);
}

// 沉浸 / 轻量两种模式独立记忆歌词缩放
function applyLyricScale() {
  const scale = (state.mode === 'lite' ? state.lyricScaleLite : state.lyricScaleImmersive) / 100;
  document.body.style.setProperty('--lyric-scale', scale.toFixed(3));
}

const LYRIC_FONTS = {
  modern: {
    label: '现代清晰',
    detail: '日常无衬线',
    family: '"HarmonyOS Sans SC", "Segoe UI Variable Text", "Microsoft YaHei UI", sans-serif'
  },
  serif: {
    label: '夜读宋体',
    detail: '清晰衬线',
    family: '"Source Han Serif SC", "Noto Serif CJK SC", "SimSun", serif'
  },
  kai: {
    label: '手写楷韵',
    detail: '楷书笔意',
    family: '"STKaiti", "KaiTi", "FangSong", serif'
  },
  mono: {
    label: '冷峻等宽',
    detail: '等宽拉丁字形',
    family: '"Cascadia Mono", "JetBrains Mono", "Microsoft YaHei UI", monospace'
  },
  cinema: {
    label: '电影字幕',
    detail: '宽字距',
    family: '"Segoe UI Variable Display", "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif'
  },
  fangsong: {
    label: '书页仿宋',
    detail: '轻细笔画',
    family: '"FangSong", "STFangsong", "Cambria", serif'
  },
  heiti: {
    label: '海报黑体',
    detail: '清楚硬朗',
    family: '"SimHei", "Arial", "Microsoft YaHei UI", sans-serif'
  },
  dengxian: {
    label: '新式等线',
    detail: '平直匀称',
    family: '"DengXian", "Segoe UI", "Microsoft YaHei UI", sans-serif'
  },
  pineInk: {
    label: '松烟笔墨',
    detail: '毛笔飞白',
    family: '"Ripple Pine Ink", "KaiTi", "FangSong", serif'
  },
  paperSerif: {
    label: '旧报小薇',
    detail: '暖纸衬线',
    family: '"Ripple Paper Serif", Georgia, "SimSun", serif'
  },
  script: {
    label: '行楷手札',
    detail: '流动笔势',
    family: '"STXingkai", "Segoe Print", "KaiTi", cursive'
  },
  runningInk: {
    label: '龙藏行草',
    detail: '连笔飞动',
    family: '"Ripple Running Ink", "Ripple WenKai", "KaiTi", cursive',
    bundled: true
  },
  wenkai: {
    label: '霞鹜文楷',
    detail: '细笔手札',
    family: '"Ripple WenKai", "KaiTi", serif',
    bundled: true
  },
  paintedRound: {
    label: '手绘圆体',
    detail: '圆润童趣',
    family: '"Ripple Painted Round", "Microsoft YaHei UI", sans-serif',
    bundled: true
  },
  screenSerif: {
    label: '幕间衬线',
    detail: '英文片头 · 中文小薇',
    family: '"Ripple Screen Serif", "Ripple Paper Serif", Georgia, "SimSun", serif',
    bundled: true
  },
  nightMono: {
    label: '夜航等宽',
    detail: '复古终端 · 中文等线',
    family: '"Ripple Night Mono", "DengXian", "Microsoft YaHei UI", monospace',
    bundled: true
  },
  cinemaCondensed: {
    label: '银幕窄字',
    detail: 'Barlow Condensed · 中文庆科黄油',
    family: '"Ripple Cinema Condensed", "Ripple Letterpress", "DengXian", sans-serif',
    bundled: true
  },
  letterpress: {
    label: '铅字街牌',
    detail: '庆科黄油 · 瘦长海报字',
    family: '"Ripple Letterpress", "Ripple Cinema Condensed", "DengXian", sans-serif',
    bundled: true
  },
  nocturneSerif: {
    label: '暮色诗集',
    detail: 'Cormorant Garamond · 中文小薇',
    family: '"Ripple Nocturne Serif", "Ripple Paper Serif", "Noto Serif CJK SC", serif',
    bundled: true
  }
};

for(const font of Object.values(LYRIC_FONTS))font.family=LyricPresentation.fontStack(font.family);

function sharedLyricTypeface(choice = 'shared') {
  const requested=String(choice).startsWith('font:')?String(choice).slice(5):state.lyricFont;
  const id=Object.hasOwn(LYRIC_FONTS,requested)?requested:'modern';
  return {id,...LYRIC_FONTS[id]};
}

function initLyricFontControls() {
  const grid=$('#lyricFontSwitch');
  const selects=[[$('#subtitleFont'),'ripple-subtitle-font'],[$('#desktopLyricFont'),'ripple-desktop-lyric-font'],[$('#desktopSubtitleFont'),'ripple-desktop-subtitle-font']];
  for(const [id,font] of Object.entries(LYRIC_FONTS)){
    const button=document.createElement('button');
    button.type='button';button.dataset.lyricFont=id;
    const label=document.createElement('span'),sample=document.createElement('span'),detail=document.createElement('small');
    label.textContent=font.label;
    sample.className='lyric-font-sample';
    sample.textContent='雨落 Dusk';
    sample.style.fontFamily=font.family;
    sample.setAttribute('aria-hidden','true');
    detail.textContent=font.detail;
    button.append(label,sample,detail);
    button.addEventListener('click',()=>applyLyricFont(id));
    grid.append(button);
    for(const [select] of selects){
      const option=new Option(font.label,id);
      option.style.fontFamily=font.family;
      select.add(option);
    }
    const override=new Option(font.label,id);
    override.style.fontFamily=font.family;
    $('#modeLyricFont').add(override);
  }
  for(const [select,key] of selects){
    const saved=localStorage.getItem(key);
    select.value=Object.hasOwn(LYRIC_FONTS,saved)?saved:'shared';
    select.addEventListener('change',()=>{
      localStorage.setItem(key,select.value);
      applySubtitleFont();
      syncDesktopLyrics(true);
    });
  }
  window.addEventListener('lyricfontready',()=>{
    state.lastDraw=0;
    state.nextRenderAt=0;
    scheduleRenderTick();
  });
  applySubtitleFont();
}

function applySubtitleFont(){
  const family=LYRIC_FONTS[$('#subtitleFont')?.value]?.family;
  document.documentElement.style.setProperty('--subtitle-font-family',family||'');
  if(family)LyricPresentation.fontVersion(family);
  state.nextRenderAt=0;
  scheduleRenderTick();
}

function applyLyricFont(font, announce = true) {
  state.lyricFont = Object.hasOwn(LYRIC_FONTS,font) ? font : 'modern';
  const definition = LYRIC_FONTS[state.lyricFont];
  document.documentElement.style.setProperty('--lyric-font-family', definition.family);
  document.body.dataset.lyricFont = state.lyricFont;
  document.body.toggleAttribute('data-bundled-lyric-font', !!definition.bundled);
  $('#lyricFontValue').textContent = definition.label;
  $$('#lyricFontSwitch [data-lyric-font]').forEach((button) => {
    const active=button.dataset.lyricFont===state.lyricFont;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  });
  localStorage.setItem('ripple-lyric-font', state.lyricFont);
  if(announce){
    LyricPresentation.fontVersion(definition.family);
    state.lastDraw=0;state.nextRenderAt=0;
    scheduleRenderTick();
  }
  syncDesktopLyrics(true);
  if (announce) toast(`歌词字体：${definition.label}`);
}

function setDesktopLyricScale(value, announce = true) {
  state.desktopLyricScale = Math.max(70, Math.min(180, Number(value) || 100));
  $('#desktopLyricScale').value = state.desktopLyricScale;
  $('#desktopLyricScaleValue').textContent = `${state.desktopLyricScale}%`;
  syncRange($('#desktopLyricScale'));
  localStorage.setItem('ripple-desktop-lyric-scale', state.desktopLyricScale);
  syncDesktopLyrics(true);
  if (announce) toast(`桌面歌词字号：${state.desktopLyricScale}%`);
}

function formatCacheBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value < 1024) return `${value} B`;
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`;
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`;
  return `${(value / 1024 ** 3).toFixed(2)} GB`;
}

let cacheStatsInFlight = null;
let cacheStatsLastRun = 0;
let cacheStatsTimer = 0;
let cacheStatsHydrated = false;
let wallpaperLibraryHydrated = false;

async function refreshCacheStats(force = false) {
  if (cacheStatsInFlight) return cacheStatsInFlight;
  const remaining = 1400 - (performance.now() - cacheStatsLastRun);
  if (!force && remaining > 0) {
    if (!cacheStatsTimer) {
      cacheStatsTimer = setTimeout(() => {
        cacheStatsTimer = 0;
        refreshCacheStats(true);
      }, remaining);
    }
    return null;
  }
  cacheStatsLastRun = performance.now();
  cacheStatsInFlight = window.ripple.cacheStats?.().catch(() => null) || Promise.resolve(null);
  const stats = await cacheStatsInFlight;
  cacheStatsInFlight = null;
  if (!stats) {
    $('#cacheTotal').textContent = '统计不可用';
    return;
  }
  $('#onlineCacheSize').textContent = `搜索、封面和歌词 · ${formatCacheBytes(stats.online?.bytes)}`;
  $('#offlineCacheSize').textContent = `本地歌词和封面 · ${formatCacheBytes(stats.offline?.bytes)}`;
  $('#cacheTotal').textContent = formatCacheBytes((stats.online?.bytes || 0) + (stats.offline?.bytes || 0));
  return stats;
}

function invalidateCacheStats() {
  cacheStatsHydrated = false;
  if ($('#effectPanel')?.classList.contains('open') && state.panelTab === 'interface') {
    cacheStatsHydrated = true;
    refreshCacheStats().catch(() => {});
  }
}

function collectPortableSettings() {
  const settings = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith('ripple-') || SETTINGS_BACKUP_EXCLUDED.test(key)) continue;
    const value = localStorage.getItem(key);
    if (typeof value === 'string' && value.length <= 128 * 1024) settings[key] = value;
  }
  return settings;
}

function setSettingsBackupBusy(busy, status) {
  $('#settingsExport').disabled = busy;
  $('#settingsImport').disabled = busy;
  if (status) $('#settingsBackupStatus').textContent = status;
}

async function exportPortableSettings() {
  setSettingsBackupBusy(true, '正在整理…');
  try {
    const settings = collectPortableSettings();
    const result = await window.ripple.exportSettings?.(settings);
    if (result?.canceled) {
      $('#settingsBackupStatus').textContent = '已取消';
      return;
    }
    if (!result?.ok) throw new Error(result?.error || '导出失败');
    $('#settingsBackupStatus').textContent = '备份完成';
    toast(`设置已导出 · ${result.data?.fileName || 'Ripple 设置备份'}`);
  } catch (error) {
    $('#settingsBackupStatus').textContent = '导出失败';
    toast(`设置导出失败：${error?.message || '请稍后重试'}`);
  } finally {
    setSettingsBackupBusy(false);
  }
}

async function importPortableSettings() {
  setSettingsBackupBusy(true, '正在校验…');
  try {
    const result = await window.ripple.importSettings?.();
    if (result?.canceled) {
      $('#settingsBackupStatus').textContent = '已取消';
      return;
    }
    if (!result?.ok) throw new Error(result?.error || '导入失败');
    const backup = result.data;
    const settings = backup?.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('备份中没有有效设置');
    let applied = 0;
    for (const [key, value] of Object.entries(settings).slice(0, 180)) {
      if (!key.startsWith('ripple-') || SETTINGS_BACKUP_EXCLUDED.test(key) || typeof value !== 'string' || value.length > 128 * 1024) continue;
      localStorage.setItem(key, value);
      applied += 1;
    }
    if (!applied) throw new Error('备份中没有可恢复的 Ripple 偏好');
    $('#settingsBackupStatus').textContent = `已恢复 ${applied} 项`;
    toast('设置恢复完成，正在重新载入界面…');
    setTimeout(() => location.reload(), 650);
  } catch (error) {
    $('#settingsBackupStatus').textContent = '恢复失败';
    toast(`设置恢复失败：${error?.message || '文件可能已损坏'}`);
  } finally {
    setSettingsBackupBusy(false);
  }
}

async function clearCacheScope(scope) {
  const button = scope === 'online' ? $('#clearOnlineCache') : $('#clearOfflineCache');
  button.disabled = true;
  const original = button.textContent;
  button.textContent = '正在清理…';
  try {
    const normalizedScope = normalizeCacheScope(scope);
    state.cacheClearingScopes.add(normalizedScope);
    state.cacheEpochs[normalizedScope] += 1;
    coverProbeMemo.clear();
    await Promise.allSettled([...state.coverRepairJobs.values()]
      .filter((record) => record?.scope === normalizedScope)
      .map((record) => record.promise));
    await Promise.allSettled([...state.cacheMutationJobs[normalizedScope]]);
    await window.AdvancedListening.cleanManaged({ scope, order: 'time' });
    if (scope === 'online') onlineQueryCache.clear();
    coverProbeMemo.clear();
  } catch (error) {
    toast(`清理失败：${error?.message || '请稍后重试'}`);
  } finally {
    state.cacheClearingScopes.delete(normalizeCacheScope(scope));
    button.disabled = false;
    button.textContent = original;
    refreshCacheStats();
  }
}

let panelReturnFocus = null;
function setupPanelSections() {
  const panel = $('#effectPanel');
  const sections = {
    visual: ['.tune-setting', '#intensity', '#response', '#glow', '#density', '#hue', '.personal-atmospheres-setting', '.themes', '.scenes'],
    audio: ['.sound-lab-setting', '#audioFxSwitch', '.eq-setting', '.noise-setting'],
    environment: ['#chooseWallpaper', '.wallpaper-engine-setting', '.atmosphere-setting'],
    interface: ['#materialSwitch', '#materialLevelSwitch', '#motionStyleSwitch', '#matStrength', '.toggles-setting', '#lyricScaleImmersive', '#lyricScaleLite', '.listening-tools-setting', '.lyric-font-setting', '.desktop-lyrics-setting', '.cache-setting', '.backup-setting', '.performance-card'],
    account: ['.account-card', '.autosave']
  };
  for (const [section, selectors] of Object.entries(sections)) {
    for (const selector of selectors) {
      panel.querySelectorAll(selector).forEach((node) => {
        const directChild = node.parentElement === panel ? node : node.closest('.setting, .performance-card, .network-card, .autosave');
        if (directChild?.parentElement === panel) directChild.dataset.panelSection = section;
      });
    }
  }
  UiLayout.install(panel);
  LibraryOrder.install();
  state.panelTab = NavCore.tab(state.panelTab);
  setPanelTab(state.panelTab, false);
}

function setPanelTab(tab, persist = true) {
  const validTabs = NavCore.tabs;
  const panel = $('#effectPanel');
  const previousTab = state.panelTab;
  const nextTab = NavCore.tab(tab);
  // Reopening the same category keeps its DOM, focus and measured header.
  // Avoid rebuilding section links or rewriting scroll preferences on every
  // repeated open/close gesture.
  if (previousTab === nextTab && panel?.dataset.settingsCategory === nextTab) {
    if (panel.classList.contains('open')) hydratePanelTab(nextTab);
    return;
  }
  if (previousTab && previousTab !== nextTab && panel) {
    state.panelScroll[previousTab] = Math.max(0, Math.round(panel.scrollTop));
    localStorage.setItem('ripple-panel-scroll', JSON.stringify(state.panelScroll));
  }
  const motionSnapshot = UiMotion.prepareCategory();
  state.panelTab = nextTab;
  $$('#panelTabs [data-panel-tab]').forEach((button) => {
    const active = button.dataset.panelTab === state.panelTab;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
    button.tabIndex = active ? 0 : -1;
  });
  $$('#effectPanel > [data-panel-section]').forEach((section) => {
    section.classList.toggle('panel-section-hidden', section.dataset.panelSection !== state.panelTab);
  });
  const titles = {audio:'声音',visual:'画面',listening:'歌词与舞台',tools:'工具与集成',account:'账号'};
  $('#panelSectionTitle').textContent = titles[state.panelTab];
  UiLayout.tabChanged(state.panelTab);
  if (persist) localStorage.setItem('ripple-panel-tab', state.panelTab);
  requestAnimationFrame(() => {
    if (panel) panel.scrollTop = Math.max(0, Number(state.panelScroll[state.panelTab]) || 0);
  });
  if (panel?.classList.contains('open')) hydratePanelTab(state.panelTab);
  UiMotion.category(previousTab, nextTab, motionSnapshot);
}

function hydratePanelTab(tab) {
  if (tab === 'tools' && !cacheStatsHydrated) {
    cacheStatsHydrated = true;
    const hydrate = () => refreshCacheStats(true);
    if ('requestIdleCallback' in window) requestIdleCallback(hydrate, { timeout: 900 });
    else setTimeout(hydrate, 0);
  }
  if (tab === 'visual' && !wallpaperLibraryHydrated) {
    wallpaperLibraryHydrated = true;
    const hydrate = () => refreshWallpaperEngineStatus();
    if ('requestIdleCallback' in window) requestIdleCallback(hydrate, { timeout: 900 });
    else setTimeout(hydrate, 0);
  }
}

function openPanel(tab = state.panelTab) {
  closePlayQueue();
  const panel = $('#effectPanel');
  const opening = !panel.classList.contains('open');
  if (opening) resetParallax();
  if(opening)panelReturnFocus=document.activeElement;
  if(opening)window.SurfaceSystem?.dismissPopovers();
  noteUserActivity();
  if (opening && tab === 'visual') renderTunePanel();
  setPanelTab(tab);
  panel.inert = false;
  panel.classList.add('open');
  $('#panelBackdrop').classList.add('open');
  panel.setAttribute('aria-hidden', 'false');
  document.body.classList.add('panel-open');
  requestAnimationFrame(() => {
    if (window.SurfaceSystem?.activeModal() !== panel) return;
    $('#closePanel')?.focus({ preventScroll: true });
    if (opening) ParticleMotes.openSurface(panel);
  });
  hydratePanelTab(state.panelTab);
  window.NavUI?.ensureStudio();
}

function closePanel() {
  window.SceneRegistry?.stopPreview();
  UiMotion.category(state.panelTab, state.panelTab);
  window.UiLayout?.cancelNavigation();
  window.UiWorkflow?.dismiss(false);
  const panel = $('#effectPanel');
  const wasOpen = panel.classList.contains('open');
  if (!wasOpen) return;
  state.panelScroll[state.panelTab] = Math.max(0, Math.round(panel.scrollTop));
  localStorage.setItem('ripple-panel-scroll', JSON.stringify(state.panelScroll));
  $('#effectPanel').classList.remove('open');
  $('#panelBackdrop').classList.remove('open');
  $('#effectPanel').setAttribute('aria-hidden', 'true');
  $('#effectPanel').inert = true;
  document.body.classList.remove('panel-open');
  if (wasOpen) [panelReturnFocus,$('#sidebarSettings'),$('#globalSettings'),$('#openPanel')].find(node=>node?.isConnected&&node.getClientRects().length&&getComputedStyle(node).visibility==='visible'&&!node.closest('[inert]'))?.focus({preventScroll:true});
}

function openShortcutGuide() {
  window.SurfaceSystem?.dismissPopovers();
  const overlay = $('#shortcutOverlay');
  overlay.inert = false;
  closePanel();
  overlay.classList.add('show');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('shortcut-open');
  requestAnimationFrame(() => {
    if(window.SurfaceSystem?.activeModal()===overlay)$('#shortcutGuideClose').focus({preventScroll:true});
  });
}

function closeShortcutGuide() {
  $('#shortcutOverlay').inert = true;
  const overlay = $('#shortcutOverlay');
  if (!overlay.classList.contains('show')) return;
  overlay.classList.remove('show');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('shortcut-open');
  $('#shortcutGuideButton').focus();
}

function toggleShortcutGuide() {
  if ($('#shortcutOverlay').classList.contains('show')) closeShortcutGuide();
  else openShortcutGuide();
}

function commandButtons() {
  return $$('#commandList [data-command]').filter((button) => !button.hidden);
}

function selectCommand(row) {
  $$('#commandList [data-command]').forEach(button => { const selected = button === row; button.classList.toggle('selected', selected); button.setAttribute('aria-selected', String(selected)); });
  const input = $('#commandSearch');
  if (row) input.setAttribute('aria-activedescendant', row.id); else input.removeAttribute('aria-activedescendant');
}

/* 操作中心原本只认识"页面 / 操作 / 设置"。这里让它同一个输入框也能直接搜曲库：
   命中即列出前 6 首，回车就播放，不必先跳到曲库再搜索。索引按 state.tracks
   的引用缓存，输入每个字符只做一次 includes 扫描，5000 首也不会卡住输入法。 */
const COMMAND_TRACK_LIMIT = 6;
let commandTrackSource = null, commandTrackRevision = -1, commandTrackIndex = null;
function commandTrackHost() {
  const existing = document.getElementById('commandTracks');
  if (existing) return existing;
  const list = document.getElementById('commandList');
  if (!list) return null;
  const heading = document.createElement('p');
  heading.className = 'command-group'; heading.id = 'commandTracksHeading'; heading.dataset.commandGroup = '曲库'; heading.textContent = '曲库';
  heading.hidden = true;
  const host = document.createElement('div'); host.id = 'commandTracks'; host.hidden = true;
  list.append(heading, host);
  return host;
}
function commandTrackEntries() {
  const tracks = state.tracks;
  if (commandTrackSource === tracks && commandTrackRevision === state.libraryRevision) return commandTrackIndex;
  commandTrackSource = tracks;
  commandTrackRevision = state.libraryRevision;
  commandTrackIndex = (tracks || []).map((track, index) => ({
    index, track,
    title: String(track.title || '').normalize('NFKC').toLowerCase(),
    text: `${track.title || ''} ${track.artist || ''} ${track.album || ''}`.normalize('NFKC').toLowerCase()
  }));
  return commandTrackIndex;
}
function renderTrackCommands(query) {
  const host = commandTrackHost();
  if (!host) return;
  const heading = document.getElementById('commandTracksHeading');
  const needle = String(query || '').trim().normalize('NFKC').toLowerCase();
  const clear = () => { host.replaceChildren(); host.hidden = true; if (heading) heading.hidden = true; };
  if (!needle) { clear(); return; }
  const prefixes=[], titles=[], credits=[];
  for (const entry of commandTrackEntries()) {
    if (!entry.text.includes(needle)) continue;
    const matches=entry.title.startsWith(needle)?prefixes:entry.title.includes(needle)?titles:credits;
    if (matches.length<COMMAND_TRACK_LIMIT) matches.push(entry);
    if (prefixes.length===COMMAND_TRACK_LIMIT) break;
  }
  host.replaceChildren();
  const top = [...prefixes,...titles,...credits].slice(0, COMMAND_TRACK_LIMIT);
  host.hidden = !top.length;
  if (heading) heading.hidden = !top.length;
  for (const { index, track } of top) {
    const row = document.createElement('button');
    row.type = 'button'; row.id = `command-track-${index}`;
    row.dataset.command = `track:${index}`; row.dataset.commandGroup = '曲库';
    row.dataset.keywords = `${track.title || ''} ${track.artist || ''} ${track.album || ''}`;
    row.setAttribute('role', 'option'); row.setAttribute('aria-selected', 'false'); row.tabIndex = -1;
    const icon = document.createElement('i'); icon.textContent = '♪'; icon.setAttribute('aria-hidden', 'true');
    const copy = document.createElement('span'), title = document.createElement('strong'), subtitle = document.createElement('small');
    title.textContent = track.title || '未命名歌曲';
    subtitle.textContent = [track.artist, track.album].filter(Boolean).join(' · ') || '本地音乐';
    copy.append(title, subtitle); row.append(icon, copy); host.append(row);
  }
}

function filterCommands() {
  const query = $('#commandSearch').value.trim().toLowerCase();
  const normalized = query.normalize('NFKC');
  renderTrackCommands(query);
  $$('#commandList [data-command]').forEach((button) => {
    const haystack = `${button.dataset.keywords || ''} ${button.textContent}`.normalize('NFKC').toLowerCase();
    button.hidden = Boolean(normalized && !haystack.includes(normalized));
  });
  const rows = commandButtons();
  const score = button => query ? (button.querySelector('strong')?.textContent.toLowerCase().includes(query) ? 4 : 0) + (button.dataset.command.startsWith('destination:') ? 2 : 0) : 0;
  const selected = [...rows].sort((a,b) => score(b)-score(a))[0]; selectCommand(selected);
  $$('#commandList .command-group').forEach(heading => { heading.hidden = !rows.some(row => row.dataset.commandGroup === heading.dataset.commandGroup); });
  $('#commandEmpty').hidden = rows.length > 0;
  $('#commandResultCount').textContent = `${rows.length} 项${query ? '匹配' : '操作'}`;
  if (!query) $('#commandList').scrollTop = 0;
  else selected?.scrollIntoView({ block: 'nearest' });
}

function openCommandCenter() {
  window.SurfaceSystem?.dismissPopovers();
  if ($('#shortcutOverlay').classList.contains('show')) closeShortcutGuide();
  closePanel();
  const overlay = $('#commandCenter');
  overlay.inert = false;
  overlay.classList.add('show');
  overlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('command-open');
  $('#commandSearch').setAttribute('aria-expanded','true');
  $('#commandSearch').value = '';
  filterCommands();
  requestAnimationFrame(() => {
    if(window.SurfaceSystem?.activeModal()===overlay)$('#commandSearch').focus({preventScroll:true});
  });
}

function closeCommandCenter({ restoreFocus = true } = {}) {
  $('#commandCenter').inert = true;
  const overlay = $('#commandCenter');
  if (!overlay.classList.contains('show')) return;
  overlay.classList.remove('show');
  overlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('command-open');
  $('#commandSearch').setAttribute('aria-expanded','false');
  if (restoreFocus) $('#commandCenterButton').focus();
}

function handleCommandKey(event) {
  if (event.isComposing) return;
  const rows = commandButtons();
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    closeCommandCenter();
    return;
  }
  if (!rows.length) return;
  const selected = rows.findIndex((button) => button.classList.contains('selected'));
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const next = (Math.max(0, selected) + direction + rows.length) % rows.length;
    selectCommand(rows[next]);
    rows[next].scrollIntoView({ block: 'nearest' });
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    executeCommand(rows[Math.max(0, selected)].dataset.command);
  }
}

function executeCommand(command) {
  closeCommandCenter({ restoreFocus: false });
  if (command.startsWith('track:')) {
    const index = Number(command.slice('track:'.length));
    if (Number.isInteger(index) && state.tracks[index]) { selectTrack(index, true); switchView('player'); }
    return;
  }
  if (command.startsWith('destination:')) { UiLayout.openDestination(command.slice('destination:'.length)); return; }
  if (['player', 'library', 'online', 'mine'].includes(command)) switchView(command);
  else if (command === 'page-back') UiNavigation.move(-1);
  else if (command === 'page-forward') UiNavigation.move(1);
  else if (command === 'toggle-play') togglePlay();
  else if (command === 'continue') continueLastListeningSession();
  else if (command === 'queue') openPlayQueue();
  else if (command === 'lyrics') toggleLyricStage();
  else if (command === 'desktop-lyrics') $('#desktopLyricsToggle').click();
  else if (command === 'creative-studio') CreativeStudio.open();
  else if (command === 'sound-lab') SoundLab.open();
  else if (window.NavUI?.command(command)) return;
  else if (command === 'mini-player') void window.IntegrationUI?.toggleMini();
  else if (command === 'sleep-mode') SleepMode?.toggle();
  else if (command === 'settings') openPanel();
  else if (command === 'personal-atmospheres') {
    openPanel('visual');
    requestAnimationFrame(() => {
      UiLayout.reveal('.personal-atmospheres-setting');
      $('#personalAtmosphereName').focus({ preventScroll: true });
    });
  }
  else if (command === 'backup-settings') {
    openPanel('interface');
    setTimeout(() => UiLayout.reveal('.backup-setting'), 120);
  }
  else if (command === 'import') importFiles();
  else if (command === 'radio') { switchView('library'); openAiRadio(); }
}

function continueLastListeningSession() {
  const candidate = Object.entries(state.resumePositions || {})
    .map(([id, value]) => ({ id, ...normalizeResumeRecord(value) }))
    .filter((record) => record.position >= 8)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .find((record) => state.tracks.some((track) => track.id === record.id));
  if (!candidate) {
    switchView('library');
    state.libraryFacet = 'resume';
    localStorage.setItem('ripple-library-facet', state.libraryFacet);
    renderTrackList();
    toast('还没有可继续的播放进度');
    return;
  }
  const index = state.tracks.findIndex((track) => track.id === candidate.id);
  switchView('player');
  selectTrack(index, true);
}

function applyTheme(theme, persist = true) {
  window.ExperienceTools.manualVisual();
  state.theme = THEMES[theme] ? theme : 'aurora';
  const palette = THEMES[state.theme];
  document.documentElement.style.setProperty('--scene-accent', palette.accent);
  document.documentElement.style.setProperty('--scene-accent-2', palette.accent2);
  document.documentElement.style.setProperty('--scene-accent-rgb', palette.rgb);
  if(state.theme==='aurora'&&state.tracks[state.current])updateAccentForTrack(state.tracks[state.current]);
  document.body.style.removeProperty('background');
  document.body.dataset.theme = state.theme;
  $$('.theme').forEach((button) => {
    const active = button.dataset.theme === state.theme;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  if (persist) localStorage.setItem('ripple-theme', state.theme);
  applyMaterialVars();
  state.lastDraw=0;
  state.nextRenderAt=0;
  scheduleRenderTick();
  syncDesktopLyrics(true);
}

function isArchitectureScene(scene = state.scene) {
  return scene === 'sanctum';
}

function beginVisualTransition(kind = 'scene') {
  const targets = [canvas];
  if (kind === 'scene' && state.scene === 'cyber') targets.push(cyberCanvas);
  if (kind === 'scene' && isArchitectureScene()) targets.push(monolithCanvas);
  if (kind === 'atmosphere' && state.atmosphere === 'glass') targets.push(rainCanvas);
  const enabled = motionAllowed() && !document.hidden
    && !document.body.classList.contains('app-booting') && state.wallpaperLayerMode !== 'wallpaper';
  if (kind !== 'scene' || !enabled || !SceneTransitions.status().snapshot) {
    window.SceneTransitions.start(targets, kind, enabled);
  }
  // The destination renderer releases the retained scene once it has a frame.
  state.nextRenderAt = 0;
  scheduleRenderTick();
}

function applySceneFromBrowser(id) {
  const item=window.SceneRegistry.byId.get(id);
  if(!item)return;
  window.SceneRegistry.stopPreview();
  if(item.modeOnly){
    closePanel();
    void ListeningStudio.chooseScenicStage(id);
    return;
  }
  const narrative=ListeningStudio.scenicStage();
  setScene(id);
  if(narrative)void ListeningDesign.go('immersive');
}

function setScene(scene, updatePanel = true, persist = true) {
  scene = window.ExpansionCatalog.retiredScenes[scene] || scene;
  if (updatePanel) window.ExperienceTools.manualVisual();
  window.ExperienceTools.pauseSampling(1500, '场景切换后等待稳定采样');
  const nextScene = SCENE_LABELS[scene] ? scene : 'halo';
  const changed = nextScene !== state.scene;
  if(changed)window.SceneTransitions.prepare([canvas,...(state.scene==='cyber'?[cyberCanvas]:isArchitectureScene()?[monolithCanvas]:[])],motionAllowed()&&!document.hidden&&state.wallpaperLayerMode!=='wallpaper');
  if(changed)window.NarrativeScenes?.deactivate();
  state.scene = nextScene;
  document.body.dataset.scene = state.scene;
  if (changed) {
    window.TitaniumScene.suspend();
    window.LandscapeScenes.suspend();
    window.SceneCinema?.suspend();
    window.ReedMeadow?.suspend();
    window.NextScenes?.suspend();
    cyberRenderer?.suspend();
    state.lastCyberRender = 0;
    cyberFrameClock.next = 0;
    state.sceneBursts.length = 0;
  }
  const cyber = state.scene === 'cyber' ? ensureCyberRenderer() : cyberRenderer;
  cyber?.setVisible(state.scene === 'cyber' && state.wallpaperLayerMode !== 'wallpaper');
  const monolith = isArchitectureScene() ? ensureMonolithRenderer() : monolithRenderer;
  monolith?.setVisible(isArchitectureScene() && state.wallpaperLayerMode !== 'wallpaper');
  window.SceneRegistry.sync();
  if (persist) localStorage.setItem('ripple-scene', state.scene);
  document.body.dataset.inkPaper = getTune('ink_wash','paper') > 50 ? 'night' : 'light';
  if (['alpine_frost','basalt_ember','bamboo_dawn'].includes(state.scene)) window.NextScenes.prepare(state.scene);
  if (changed) beginVisualTransition('scene');
  if (changed&&updatePanel) window.ParticleMotes?.traceAt(document.querySelector('.scene.active'));
  if (updatePanel) renderTunePanel();
  syncSceneCuration();
  if (changed || document.body.classList.contains('app-booting')) syncInteractionHint();
  if (changed) pulseInterface();
}

function syncSceneCuration() {
  window.SceneRegistry.sync();
  syncSceneDirectorControls();
  state.sceneFavorites = new Set([...state.sceneFavorites].filter((scene) => SCENE_LABELS[scene]));
  $$('.scene').forEach((button) => button.classList.toggle('favorite', state.sceneFavorites.has(button.dataset.scene)));
  const favorite = state.sceneFavorites.has(window.SceneRegistry.currentId());
  const toggle = $('#sceneFavoriteToggle');
  toggle?.setAttribute('aria-pressed', favorite ? 'true' : 'false');
  if (toggle) toggle.innerHTML = `<span aria-hidden="true">${favorite ? '★' : '☆'}</span> ${favorite ? '已收藏当前' : '收藏当前'}`;
  const filter = $('#sceneFavoritesFilter');
  filter?.setAttribute('aria-pressed', state.sceneFavoritesOnly ? 'true' : 'false');
  if (filter) filter.textContent = state.sceneFavoritesOnly ? '显示全部' : '只看收藏';
  const grid = $('.scene-grid');
  grid?.classList.toggle('only-favorites', state.sceneFavoritesOnly);
  grid?.classList.toggle('no-favorites', state.sceneFavoritesOnly && state.sceneFavorites.size === 0);
  const hint = $('#sceneCurationHint');
  if (hint) {
    hint.textContent = state.sceneFavoritesOnly && !state.sceneFavorites.size
      ? '还没有收藏场景，先切换回全部并收藏喜欢的效果'
      : state.sceneFavorites.size
        ? `已收藏 ${state.sceneFavorites.size} 个场景，收藏项会优先显示`
        : '收藏的场景会优先显示';
  }
  localStorage.setItem('ripple-scene-favorites', JSON.stringify([...state.sceneFavorites]));
  localStorage.setItem('ripple-scene-favorites-only', state.sceneFavoritesOnly ? '1' : '0');
  window.SceneLibrary?.filterScenes();
  window.SceneLibrary?.sync();
}

function toggleCurrentSceneFavorite() {
  const id=window.SceneRegistry.currentId();
  if (!SCENE_LABELS[id]) return;
  if (state.sceneFavorites.has(id)) state.sceneFavorites.delete(id);
  else state.sceneFavorites.add(id);
  syncSceneCuration();
  toast(state.sceneFavorites.has(id) ? `已收藏场景：${SCENE_LABELS[id]}` : '已取消场景收藏');
}

function toggleSceneFavoritesFilter() {
  state.sceneFavoritesOnly = !state.sceneFavoritesOnly;
  syncSceneCuration();
}

function setAtmosphere(atmosphere, updatePanel = true, persist = true) {
  atmosphere = window.ExpansionCatalog.retiredAtmospheres[atmosphere] || atmosphere;
  if (updatePanel) window.ExperienceTools.manualVisual();
  window.ExperienceTools.pauseSampling(1200, '粒子切换后等待稳定采样');
  if (atmosphere === 'rain') atmosphere = 'glass';
  const nextAtmosphere = ATMOSPHERE_LABELS[atmosphere] ? atmosphere : 'stars';
  const changed = nextAtmosphere !== state.atmosphere;
  if (changed) {
    window.SceneTransitions.prepareAtmosphere?.($('#roomAtmosphere'),motionAllowed()&&!document.hidden&&state.wallpaperLayerMode!=='wallpaper');
    window.OpticalParticles?.suspend();window.ParticleMotion?.suspend();window.ResonanceField?.suspend();
  }
  state.atmosphere = nextAtmosphere;
  $$('button[data-atmosphere]').forEach((button) => {
    const active = button.dataset.atmosphere === state.atmosphere;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('#atmosphereHint').textContent = ATMOSPHERE_LABELS[state.atmosphere];
  if (persist) localStorage.setItem('ripple-atmosphere', state.atmosphere);
  document.body.classList.toggle('rain-atmosphere', state.atmosphere === 'glass');
  const rain = state.atmosphere === 'glass' ? ensureRainRenderer() : rainRenderer;
  rain?.setVisible(state.atmosphere === 'glass'
    && rainEffectAllowed());
  if (changed) { state.nextRenderAt=0; scheduleRenderTick(); }
  if (updatePanel && state.atmosphere === 'glass' && state.wallpaperLayerMode === 'wallpaper') {
    toast('当前为“仅 Wallpaper”模式；切换到“壁纸 + Ripple 动效”即可显示雨滴');
  } else if (updatePanel && state.atmosphere === 'glass' && state.intensity <= 0) {
    toast('雨打玻璃已选择；请将动效强度调高以显示雨滴');
  }
  if (updatePanel) renderTunePanel();
}

function semanticMusicSignals(track = state.tracks[state.current]) {
  const text = [track?.title, track?.artist, track?.album, ...trackGenres(track)].join(' ').toLocaleLowerCase();
  return {
    energetic: /rock|edm|dance|metal|hip.?hop|摇滚|電子|电子|舞曲|说唱|朋克/.test(text),
    calm: /ambient|classical|piano|instrumental|lo.?fi|古典|钢琴|纯音乐|轻音乐|氛围/.test(text),
    melancholy: /ballad|blues|folk|indie|民谣|抒情|忧郁|悲伤|雨|夜/.test(text),
    cinematic: /soundtrack|score|ost|电影|原声|史诗/.test(text),
    bpm: Number(track?.bpm) || 0
  };
}

function currentMusicEnergy() {
  const track = state.tracks[state.current];
  const profile = track?.audioProfile;
  const low = state.energy.n ? state.energy.low / state.energy.n : Number(profile?.low) || state.smoothedLow;
  const mid = state.energy.n ? state.energy.mid / state.energy.n : Number(profile?.mid) || state.smoothedMid;
  const high = state.energy.n ? state.energy.high / state.energy.n : Number(profile?.high) || state.smoothedHigh;
  return { low, mid, high };
}

function recommendedAmbientPresetName() {
  const { low, mid, high } = currentMusicEnergy();
  const semantic = semanticMusicSignals();
  const words = [state.tracks[state.current]?.title, state.tracks[state.current]?.artist, ...trackGenres(state.tracks[state.current])].join(' ');
  if (/火山|熔岩|玄武岩|volcanic|lava|basalt/i.test(words)) return 'basalt_ember';
  if (/竹林|竹庭|竹叶|bamboo/i.test(words)) return 'bamboo_dawn';
  if (/雨|夜行|旅途|rain|travel|chill/i.test(words)) return 'tidal';
  if (/深潜|洞|underwater|deep.?sea|drone/i.test(words)) return 'tidal';
  if (/海|潮|ocean|sea|tidal/i.test(words)) return 'tidal';
  if (/自然|黄昏|苇|folk|acoustic|sunset/i.test(words)) return 'reeds';
  if (/展览|光学|glass|chamber|minimal/i.test(words)) return 'instrument';
  if (semantic.cinematic) return mid + high < .34 ? 'sanctuary' : 'instrument';
  if (/metal|工业|金属|industrial/i.test([state.tracks[state.current]?.title, state.tracks[state.current]?.genre].join(' '))) return 'instrument';
  if (semantic.energetic || semantic.bpm >= 132) return 'overdrive';
  if (semantic.calm || (semantic.bpm > 0 && semantic.bpm <= 76)) return low + mid < .28 ? 'sanctuary' : 'dreamscape';
  if (semantic.melancholy) return low + mid < .3 ? 'afterdark' : low + mid < .42 ? 'solitude' : 'melancholy';
  if (low > mid * 1.16) return 'overdrive';
  if (high > low * 1.12) return 'dreamscape';
  if (mid > low * 1.1) return 'velvet';
  if (low + mid + high < .28) return 'sanctuary';
  if (low + mid + high < .34) return 'solitude';
  return 'melancholy';
}

function applyAmbientPreset(name, options = {}) {
  const requestedName = name;
  if (name === 'recommended') name = recommendedAmbientPresetName();
  if (name === 'curator' || name === 'titanium') name = 'instrument';
  if (name === 'voyage') name = 'tidal';
  const preset = AMBIENT_PRESETS[name];
  if (!preset) return;
  if (options.announce !== false) window.ExperienceTools.manualVisual();
  const persist = options.persist !== false;
  window.ExperienceTools.automatic(() => {
    applyTheme(preset.theme, persist);
    setScene(preset.scene, false, persist);
    setAtmosphere(preset.atmosphere, false, persist);
  });
  renderTunePanel();
  $$('#ambientPresets button').forEach((button) => button.classList.toggle('active', button.dataset.ambientPreset === requestedName));
  if (options.announce !== false) toast(`${preset.label}：主题、光效与环境粒子已联动`);
}

const INTERACTIVE_SCENES = {
  ...window.ExpansionCatalog.hints,
  cyber: '可互动 · 点击触发频段光圈，拖拽镜头',
  shockwave: '可互动 · 点击释放音浪冲击波',
  ripple: '可互动 · 点击液面扩散涟漪',
  halo: '可互动 · 点击点亮双环光爆',
  lightsea: '可互动 · 点击唤起光海浪峰',
  lunar: '可互动 · 点击激起远处月潮',
  gallery: '可互动 · 点击切换光廊焦点',
  sanctum: '可互动 · 点击唤醒穹顶回响',
  eclipse: '可互动 · 点击唤醒暮色日冕',
  orrery: '可互动 · 点击唤醒环体反光',
  singularity: '可互动 · 点击激起吸积盘光潮',
  argent: '可互动 · 点击展开银色褶皱',
  magnetar: '可互动 · 点击激起局部磁光脉动',
};

function syncInteractionHint() {
  const hint = $('#interactionHint');
  const text = INTERACTIVE_SCENES[state.scene];
  clearTimeout(state.interactionHintTimer);
  clearTimeout(state.interactionHintLeaveTimer);
  const generation = ++state.interactionHintGeneration;
  hint.classList.remove('pulse', 'leaving');
  hint.hidden = !text;
  $('#interactionHintText').textContent = text || '';
  if (text) {
    if (motionAllowed()) requestAnimationFrame(() => {
      if (generation === state.interactionHintGeneration) hint.classList.add('pulse');
    });
    state.interactionHintTimer = window.setTimeout(() => {
      if (generation !== state.interactionHintGeneration) return;
      hint.classList.remove('pulse');
      hint.classList.add('leaving');
      state.interactionHintLeaveTimer = window.setTimeout(() => {
        if (generation !== state.interactionHintGeneration) return;
        hint.hidden = true;
        hint.classList.remove('leaving');
      }, 320);
    }, 5200);
  }
}

function triggerSceneInteraction(event, direction) {
  const x = event?.clientX ?? state.viewportWidth * .58;
  const y = event?.clientY ?? state.viewportHeight * .43;
  if (state.scene === 'basalt_ember' || state.scene === 'bamboo_dawn') {
    const changed=motionAllowed()&&window.NextScenes.interact(event?.clientX,event?.clientY,performance.now(),direction);
    if(changed)requestVisualPreview();
    return changed;
  }
  const motionScale = motionStyleScale();
  if (state.scene === 'cyber') {
    const localX = (x / Math.max(1, state.viewportWidth) - .5) * 110;
    const localZ = (y / Math.max(1, state.viewportHeight) - .48) * 86;
    const macroBand = Math.max(0, Math.min(2, Math.floor(y / Math.max(1, state.viewportHeight) * 3)));
    spawnCyberRipple(macroBand, { x: localX, z: localZ });
  } else if (isArchitectureScene()) {
    ensureMonolithRenderer()?.triggerRipple(
      x / Math.max(1, state.viewportWidth),
      y / Math.max(1, state.viewportHeight),
      (.72 + state.smoothedLow * .8) * motionScale
    );
  } else if (state.scene === 'shockwave') {
    spawnShockwave(false);
  } else {
    state.sceneBursts.push({
      scene: state.scene,
      x,
      y,
      born: performance.now(),
      power: (.78 + state.smoothedMid * .9) * motionScale
    });
    if (state.sceneBursts.length > 10) state.sceneBursts.shift();
    if (!['orrery', 'singularity', 'argent', 'magnetar', 'tidal', 'reeds', 'alpine_frost', 'ink_wash'].includes(state.scene)) {
      state.beatFlash = Math.max(state.beatFlash, state.comfortMotion ? .20 : .34 * motionScale);
    }
  }
}

function formatTuneOutput(scope, def, value) {
  if (scope === 'cyber' && def.key === 'grid') {
    return `${value}×${value} · ${(value * value).toLocaleString()} 柱`;
  }
  return `${value}${def.unit}`;
}

// 按当前场景 + 环境渲染专属微调滑杆，改动即时生效并持久化
function renderTunePanel() {
  const panel = $('#tunePanel');
  if (!panel) return;
  const studio = window.ListeningStudio;
  const native = studio?.scenicStage() || window.NarrativeScenes?.supported(state.scene);
  const sceneVisible = !native && (!studio?.ready || studio.sceneAllowed()) && state.wallpaperLayerMode !== 'wallpaper';
  const atmosphereVisible = state.wallpaperLayerMode !== 'wallpaper';
  const groups = [
    ...(sceneVisible ? [{ scope: state.scene, title: '场景' }] : []),
    ...(atmosphereVisible ? [{ scope: `atm:${state.atmosphere}`, title: '环境' }] : [])
  ];
  $('#tuneHint').textContent = [
    sceneVisible && SCENE_LABELS[state.scene].split(' · ')[0],
    atmosphereVisible && ATMOSPHERE_LABELS[state.atmosphere].split(' · ')[0]
  ].filter(Boolean).join(' · ');
  const html = groups.map(({ scope, title }) => {
    const defs = TUNE_DEFS[scope];
    if (!defs?.length) return '';
    const rows = defs.map((def) => {
      const value = getTune(scope, def.key);
      return `
        <div class="tune-row">
          <label for="tune-${scope.replace(':', '-')}-${def.key}"><span>${def.label}</span><output id="tune-out-${scope.replace(':', '-')}-${def.key}">${formatTuneOutput(scope, def, value)}</output></label>
          <input id="tune-${scope.replace(':', '-')}-${def.key}" type="range" min="${def.min}" max="${def.max}" value="${value}" data-tune-scope="${scope}" data-tune-key="${def.key}" />
        </div>`;
    }).join('');
    return `<p class="eyebrow" style="margin:4px 2px 0">${title}微调</p>${rows}`;
  }).join('');
  panel.innerHTML = html || '<div class="tune-empty">当前效果没有可调参数</div>';
  if (!sceneVisible && state.activeView === 'player' && (native || MusicSpace.mode === 'stage')) {
    const destination = native ? 'visual:.narrative-settings' : 'visual:.visual-basics-setting';
    const preview = document.createElement('button');
    preview.type = 'button'; preview.className = 'secondary-button subtle';
    preview.textContent = native ? '打开当前场景设计' : '打开舞台灯光与粒子';
    preview.onclick = () => UiLayout.openDestination(destination);
    panel.append(preview);
  }
  addTuneControls(panel, groups);
  panel.querySelectorAll('input[type="range"]').forEach((input) => {
    syncRange(input);
    input.addEventListener('input', () => {
      const scope = input.dataset.tuneScope;
      window.ExperienceTools.manualVisual();
      const key = input.dataset.tuneKey;
      const value = Number(input.value);
      if (!state.tune[scope]) state.tune[scope] = {};
      state.tune[scope][key] = value;
      localStorage.setItem('ripple-tune', JSON.stringify(state.tune));
      const output = $(`#tune-out-${scope.replace(':', '-')}-${key}`);
      const def = (TUNE_DEFS[scope] || []).find((item) => item.key === key);
      if (output && def) output.textContent = formatTuneOutput(scope, def, value);
      syncRange(input);
      requestVisualPreview();
    });
  });
  // 赛博像素柱追加独立镜头模式：固定观察、电影漂移或自由拖拽。
  if (sceneVisible && state.scene === 'cyber') {
    const camModes = [
      ['orbit', '银河环游'], ['top', '高空'], ['low', '贴地'], ['dolly', '电影'], ['free', '自由']
    ];
    panel.insertAdjacentHTML('beforeend', `
      <p class="eyebrow" style="margin:4px 2px 0">音域色彩</p>
      <div class="cyber-palette-switch" id="cyberPaletteSwitch">
        ${Object.entries(CYBER_PALETTES).map(([key, item]) => `<button data-cyber-palette="${key}" class="${state.cyberPalette === key ? 'active' : ''}">${item.label}</button>`).join('')}
      </div>
      <div class="cyber-color-pickers ${state.cyberPalette === 'custom' ? 'show' : ''}" id="cyberColorPickers">
        ${state.cyberColors.slice(0, 3).map((color, index) => `<label><span>${['低频', '中频', '高频'][index]}</span><input type="color" value="${color}" data-cyber-color="${index}"></label>`).join('')}
      </div>
      <p class="eyebrow" style="margin:4px 2px 0">视角模式</p>
      <div class="cam-switch" id="cyberCamSwitch">
        ${camModes.map(([mode, label]) => `<button data-cam="${mode}" class="${state.cyberCam === mode ? 'active' : ''}">${label}</button>`).join('')}
      </div>
      <div class="tune-empty cyber-camera-help">
        <span>${state.cyberCam === 'free' ? '拖拽旋转 · 滚轮缩放 · 双击复位' : '切换自由镜头后可在播放画面直接操控'}</span>
        ${state.cyberCam === 'free' ? '<button class="camera-reset" id="cyberCamReset">复位镜头</button>' : ''}
      </div>`);
    panel.querySelectorAll('#cyberPaletteSwitch button').forEach((button) => {
      button.addEventListener('click', () => {
        state.cyberPalette = button.dataset.cyberPalette;
        localStorage.setItem('ripple-cyber-palette', state.cyberPalette);
        renderTunePanel();
      });
    });
    panel.querySelectorAll('[data-cyber-color]').forEach((input) => {
      input.addEventListener('input', () => {
        state.cyberColors[Number(input.dataset.cyberColor)] = input.value;
        state.cyberPalette = 'custom';
        localStorage.setItem('ripple-cyber-colors', JSON.stringify(state.cyberColors));
        localStorage.setItem('ripple-cyber-palette', state.cyberPalette);
        $('#cyberColorPickers')?.classList.add('show');
        panel.querySelectorAll('#cyberPaletteSwitch button').forEach((button) =>
          button.classList.toggle('active', button.dataset.cyberPalette === 'custom'));
        requestVisualPreview();
      });
    });
    panel.querySelectorAll('#cyberCamSwitch button').forEach((button) => {
      button.addEventListener('click', () => {
        state.cyberCam = button.dataset.cam;
        localStorage.setItem('ripple-cyber-cam', state.cyberCam);
        renderTunePanel();
      });
    });
    $('#cyberCamReset')?.addEventListener('click', () => {
      resetCyberCamera();
      toast('自由镜头已复位');
    });
  }
}

function addTuneControls(panel, groups) {
  const scopes = groups.map(group => group.scope).filter(scope => TUNE_DEFS[scope]);
  if (!scopes.length) return;
  const reset = document.createElement('button');
  reset.type = 'button'; reset.className = 'secondary-button subtle'; reset.id = 'tuneDefaults';
  reset.textContent = '恢复当前场景与环境默认值'; panel.append(reset);
  reset.addEventListener('click', () => {
    const snapshot = Object.fromEntries(scopes.map(scope => [scope, state.tune[scope] ? { ...state.tune[scope] } : null]));
    const next = { ...state.tune }; for (const scope of scopes) delete next[scope];
    try { localStorage.setItem('ripple-tune', JSON.stringify(next)); }
    catch { return toast('默认值未能保存，请释放存储空间后重试'); }
    state.tune = next; renderTunePanel();
    requestVisualPreview();
    toast('已恢复当前搭配的默认值', { actionLabel: '撤销', action: () => {
      const restored = { ...state.tune };
      for (const [scope, values] of Object.entries(snapshot)) {
        if (values) restored[scope] = values; else delete restored[scope];
      }
      try { localStorage.setItem('ripple-tune', JSON.stringify(restored)); }
      catch { return toast('撤销未能保存，请释放存储空间后重试'); }
      state.tune = restored; renderTunePanel();
      requestVisualPreview();
    } });
  });
  panel.querySelectorAll('[data-tune-scope]').forEach(input => {
    let startValue = getTune(input.dataset.tuneScope, input.dataset.tuneKey);
    input.addEventListener('change', () => {
      const scope = input.dataset.tuneScope, key = input.dataset.tuneKey, previous = startValue;
      startValue = getTune(scope, key); if (previous === startValue) return;
      window.ExperienceTools.manualVisual();
      toast('已更新当前搭配微调', { actionLabel: '撤销', action: () => {
        const next = { ...state.tune, [scope]: { ...state.tune[scope], [key]: previous } };
        try { localStorage.setItem('ripple-tune', JSON.stringify(next)); }
        catch { return toast('撤销未能保存，请释放存储空间后重试'); }
        state.tune = next; renderTunePanel();
        requestVisualPreview();
      } });
    });
  });
}

function setQuality(quality, announce = true) {
  state.quality = ['eco', 'auto', 'ultra'].includes(quality) ? quality : 'auto';
  const now = performance.now(), utc = Date.now();
  let reason = '使用手动画质';
  adaptiveSceneQuality.enter('', now, utc);
  if (state.quality === 'auto') {
    adaptiveSceneQuality.enter(sceneQualityScope, now, utc);
    const profile = adaptiveSceneQuality.inspect();
    applySceneQuality(profile);
    reason = profile.restored ? '已恢复此场景在当前窗口的稳定画质' : '等待当前场景的稳定采样';
  } else {
    const tier = state.quality === 'eco' ? 0 : 2;
    applySceneQuality({ detail: tier, effects: tier });
  }
  $$('[data-quality]').forEach((button) => {
    const active = button.dataset.quality === state.quality;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const detail = state.quality === 'auto' ? '每个场景记住合适的画质，先调整远景和雨雾' : state.quality === 'eco' ? '精简粒子、几何和像素采样' : '保留完整粒子与精细采样';
  $('#performanceDetail').textContent = detail;
  localStorage.setItem('ripple-quality', state.quality);
  window.ExperienceTools.pauseSampling(1250, reason);
  if (announce) toast(`渲染质量：${state.quality === 'auto' ? '自适应' : state.quality === 'eco' ? '节能' : '高画质'}`);
}

function setFrameRateLimit(limit, announce = true) {
  const allowed = [25, 30, 45, 60];
  state.frameRateLimit = allowed.includes(Number(limit)) ? Number(limit) : 60;
  localStorage.setItem('ripple-frame-limit', String(state.frameRateLimit));
  $$('[data-frame-limit]').forEach((button) => {
    const active = Number(button.dataset.frameLimit) === state.frameRateLimit;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  state.lastDraw = 0;
  state.nextRenderAt = 0;
  resetRenderWindow();
  postWallpaperMedia('general',{fps:{value:state.frameRateLimit}});
  if (announce) toast(`动画帧率上限：${state.frameRateLimit} FPS`);
}

function currentProfile() {
  return QUALITY_PROFILES[state.qualityLevel];
}

function sceneEffectsLevel() {
  return Math.min(state.qualityLevel, state.effectsQuality);
}

function applySceneQuality({ detail, effects }) {
  state.qualityLevel = detail;
  state.effectsQuality = effects;
  syncGlassBudget();
  window.ParticleMotes?.setQuality(effects);
  resizeCanvas();
}

function effectiveVisualDensity() {
  return state.density * (state.comfortMotion ? .7 : 1);
}

function applyMaterial(material) {
  state.material = ['frosted', 'liquid'].includes(material) ? material : 'default';
  document.body.classList.toggle('mat-frosted', state.material === 'frosted');
  document.body.classList.toggle('mat-liquid', state.material === 'liquid');
  $$('#materialSwitch button').forEach((button) => {
    const active = button.dataset.material === state.material;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  localStorage.setItem('ripple-material', state.material);
  applyMaterialVars();
}

const MATERIAL_LEVELS = {
  soft: { label: '轻盈', strength: 66 },
  balanced: { label: '平衡', strength: 100 },
  deep: { label: '浓郁', strength: 136 }
};

function syncMaterialLevelButtons() {
  if (!MATERIAL_LEVELS[state.materialLevel]) state.materialLevel = 'balanced';
  $$('#materialLevelSwitch button').forEach((button) => {
    const active = button.dataset.materialLevel === state.materialLevel;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const output = $('#materialLevelValue');
  if (output) output.textContent = MATERIAL_LEVELS[state.materialLevel].label;
}

function setMaterialLevel(level, announce = true) {
  state.materialLevel = MATERIAL_LEVELS[level] ? level : 'balanced';
  state.matStrength = MATERIAL_LEVELS[state.materialLevel].strength;
  localStorage.setItem('ripple-material-level', state.materialLevel);
  localStorage.setItem('ripple-material-strength', state.matStrength);
  $('#matStrength').value = state.matStrength;
  $('#matStrengthValue').textContent = `${state.matStrength}%`;
  syncRange($('#matStrength'));
  syncMaterialLevelButtons();
  applyMaterialVars();
  if (announce) toast(`材质档位：${MATERIAL_LEVELS[state.materialLevel].label}`);
}

const MOTION_STYLES = {
  calm: { label: '克制', scale: .55 },
  fluid: { label: '流畅', scale: 1 },
  vivid: { label: '灵动', scale: 1.22 }
};

function applyMotionStyle(style, announce = true) {
  state.motionStyle = MOTION_STYLES[style] ? style : 'fluid';
  window.UiMotion?.applyProfile();
  document.body.dataset.motion = state.motionStyle;
  document.documentElement.style.setProperty('--motion-scale', MOTION_STYLES[state.motionStyle].scale);
  $$('#motionStyleSwitch button').forEach((button) => {
    const active = button.dataset.motionStyle === state.motionStyle;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const output = $('#motionStyleValue');
  if (output) output.textContent = MOTION_STYLES[state.motionStyle].label;
  localStorage.setItem('ripple-motion-style', state.motionStyle);
  if (announce) toast(`动效性格：${MOTION_STYLES[state.motionStyle].label}`);
}

function motionStyleScale() {
  return MOTION_STYLES[state.motionStyle]?.scale || 1;
}

function applySpatialDepth(value, save = true) {
  const amount = Math.round(Math.max(0, Math.min(100, Number.isFinite(value) ? value : 65)));
  state.spatialDepth = amount;
  const range = $('#spatialDepth');
  range.value = amount;
  range.setAttribute('aria-valuetext', amount ? `${amount}%` : '原镜头');
  $('#spatialDepthValue').textContent = `${amount}%`;
  syncRange(range);
  document.body.style.setProperty('--spatial-depth', String(amount / 100));
  if (save) {
    localStorage.setItem('ripple-spatial-depth', String(amount));
    resetParallax();
    state.nextRenderAt = 0;
    scheduleRenderTick();
  }
}

// 材质精调按类型映射到不同光学范围：毛玻璃强调散射，液态玻璃强调清晰边缘与局部折射。
function applyMaterialVars() {
  const strength = state.matStrength / 100;
  const baseBlur = state.material === 'frosted' ? 30 : state.material === 'liquid' ? 15 : 24;
  const baseAlpha = state.material === 'frosted' ? .125 : state.material === 'liquid' ? .058 : .07;
  const baseEdge = state.material === 'frosted' ? .14 : state.material === 'liquid' ? .17 : .12;
  const root = document.documentElement.style;
  root.setProperty('--mat-blur', `${Math.round(baseBlur * (.52 + strength * .48))}px`);
  root.setProperty('--mat-alpha', Math.min(.24, baseAlpha * strength).toFixed(3));
  root.setProperty('--mat-edge', Math.min(.42, baseEdge * (.55 + strength * .45)).toFixed(3));
  root.setProperty('--ui-light-strength',(Math.min(1.28,.47+strength*.53)*(state.material==='liquid'?1:state.material==='frosted'?.82:.68)).toFixed(2));
  root.setProperty('--mat-refraction', `${Math.round((state.material === 'liquid' ? 6 : 0) * strength)}px`);
}

function applyHue() {
  canvas.style.filter = state.hue ? `hue-rotate(${state.hue}deg)` : '';
}

const WALLPAPER_READY_TIMEOUT_MS = 9000;
let wallpaperLoadGeneration = 0;
let wallpaperLoadWatchdog = 0;
let wallpaperFrameSession = null;
let wallpaperRestoreProject = state.wallpaperActiveProject;
let wallpaperActivationGeneration = 0;
let wallpaperTimelineAt = 0;

async function requestWallpaperEngineActivation(projectPath) {
  const requestGeneration = ++wallpaperActivationGeneration;
  const result = await window.ripple.wallpaperEngineActivate?.(projectPath).catch(() => null);
  if (requestGeneration !== wallpaperActivationGeneration) {
    return { ok: false, stale: true };
  }
  return result;
}

function clearWallpaperLoadWatchdog() {
  if (!wallpaperLoadWatchdog) return;
  clearTimeout(wallpaperLoadWatchdog);
  wallpaperLoadWatchdog = 0;
}

function invalidateWallpaperFrame(resolveStale = true) {
  clearWallpaperLoadWatchdog();
  wallpaperLoadGeneration += 1;
  const previous = wallpaperFrameSession;
  wallpaperFrameSession = null;
  if (resolveStale && previous && !previous.settled) {
    previous.settled = true;
    previous.resolve?.({ ok: false, stale: true, generation: previous.generation });
  }
  return wallpaperLoadGeneration;
}

function replaceWallpaperWebFrame() {
  const current = $('#wallpaperWeb');
  if (!current) return null;
  const replacement = current.cloneNode(false);
  replacement.removeAttribute('src');
  replacement.removeAttribute('srcdoc');
  current.replaceWith(replacement);
  return replacement;
}

function persistWallpaperDescriptor(descriptor = {}) {
  state.wallpaper = descriptor.url || '';
  state.wallpaperType = descriptor.type || 'image';
  state.wallpaperPreview = descriptor.previewUrl || '';
  if (state.wallpaper) localStorage.setItem('ripple-wallpaper', state.wallpaper);
  else localStorage.removeItem('ripple-wallpaper');
  localStorage.setItem('ripple-wallpaper-type', state.wallpaperType);
  if (state.wallpaperPreview) localStorage.setItem('ripple-wallpaper-preview', state.wallpaperPreview);
  else localStorage.removeItem('ripple-wallpaper-preview');
}

function commitEmbeddedWallpaper(session) {
  if (!session
    || session !== wallpaperFrameSession
    || session.generation !== wallpaperLoadGeneration
    || session.settled) return false;
  session.ready = true;
  session.settled = true;
  clearWallpaperLoadWatchdog();
  persistWallpaperDescriptor(session.descriptor);
  state.wallpaperNative = false;
  state.wallpaperActiveProject = session.projectPath || '';
  wallpaperRestoreProject = state.wallpaperActiveProject;
  localStorage.removeItem('ripple-wallpaper-native');
  if (state.wallpaperActiveProject) {
    localStorage.setItem('ripple-wallpaper-active-project', state.wallpaperActiveProject);
  } else {
    localStorage.removeItem('ripple-wallpaper-active-project');
  }
  const layer = $('#wallpaper');
  layer?.classList.add('ready');
  layer?.style.removeProperty('background-image');
  if ($('#weInteraction')) $('#weInteraction').disabled = false;
  setWallpaperLayerMode(state.wallpaperLayerMode, false);
  syncNativeWallpaperClasses();
  renderWallpaperEngineLibrary();
  postWallpaperMedia('general',{fps:{value:state.frameRateLimit}});
  postWallpaperMedia('paused',{paused:document.hidden});
  postWallpaperMedia('status',{enabled:true});
  pushWallpaperTrackMedia(state.tracks[state.current]);
  session.resolve?.({
    ok: true,
    descriptor: session.descriptor,
    projectPath: session.projectPath,
    generation: session.generation
  });
  return true;
}

function failEmbeddedWallpaper(session, reason = 'Wallpaper 网页壁纸加载失败') {
  if (!session
    || session !== wallpaperFrameSession
    || session.generation !== wallpaperLoadGeneration
    || session.settled) return false;
  session.settled = true;
  clearWallpaperLoadWatchdog();
  const resolve = session.resolve;
  wallpaperFrameSession = null;
  wallpaperLoadGeneration += 1;
  wallpaperRestoreProject = '';
  state.wallpaperActiveProject = '';
  localStorage.removeItem('ripple-wallpaper-active-project');
  localStorage.removeItem('ripple-wallpaper-native');
  if (state.wallpaperInteraction) window.ripple.wallpaperEngineInteraction?.(false).catch(() => {});
  syncWallpaperInteraction(false);
  const previewUrl = session.descriptor?.previewUrl || '';
  if (previewUrl) {
    storeWallpaperDescriptor({
      url: previewUrl,
      type: 'image',
      previewUrl,
      fallback: true
    });
    toast(`${reason}，已回退到项目预览图`);
  } else {
    disableWallpaper(`${reason}，已恢复 Ripple 场景`);
  }
  renderWallpaperEngineLibrary();
  resolve?.({
    ok: false,
    error: reason,
    fallback: Boolean(previewUrl),
    generation: session.generation
  });
  return true;
}

function beginEmbeddedWallpaper(descriptor = {}, projectPath = '') {
  const generation = invalidateWallpaperFrame();
  const frame = replaceWallpaperWebFrame();
  if (!frame) return Promise.resolve({ ok: false, error: 'Wallpaper 运行画布不可用' });
  const layer = $('#wallpaper');
  const previewUrl = descriptor.previewUrl || '';
  const session = {
    generation,
    frame,
    descriptor: { ...descriptor, type: 'web' },
    origin:descriptor.embeddedHtml?'null':'ripple-wallpaper://local',
    projectPath: projectPath || '',
    loaded: false,
    ready: false,
    settled: false,
    resolve: null
  };
  const result = new Promise((resolve) => { session.resolve = resolve; });
  wallpaperFrameSession = session;
  wallpaperRestoreProject = session.projectPath;
  state.wallpaperNative = false;
  state.wallpaperActiveProject = '';
  state.wallpaper = descriptor.url;
  state.wallpaperType = 'web';
  state.wallpaperPreview = previewUrl;
  localStorage.removeItem('ripple-wallpaper');
  localStorage.removeItem('ripple-wallpaper-type');
  localStorage.removeItem('ripple-wallpaper-preview');
  localStorage.removeItem('ripple-wallpaper-native');
  localStorage.removeItem('ripple-wallpaper-active-project');
  if (state.wallpaperInteraction) window.ripple.wallpaperEngineInteraction?.(false).catch(() => {});
  syncWallpaperInteraction(false);
  if ($('#weInteraction')) $('#weInteraction').disabled = true;
  layer?.classList.remove('ready');
  if (layer) {
    if (previewUrl) layer.style.backgroundImage = `url(${JSON.stringify(previewUrl)})`;
    else layer.style.removeProperty('background-image');
  }
  frame.addEventListener('load', () => {
    if (wallpaperFrameSession === session && session.generation === wallpaperLoadGeneration) {
      session.loaded = true;
    }
  }, { once: true });
  frame.addEventListener('error', () => {
    failEmbeddedWallpaper(session, 'Wallpaper 网页资源无法读取');
  }, { once: true });
  wallpaperLoadWatchdog = window.setTimeout(() => {
    const reason = session.loaded
      ? 'Wallpaper 页面已载入，但互动运行桥未就绪'
      : 'Wallpaper 网页壁纸加载超时';
    failEmbeddedWallpaper(session, reason);
  }, WALLPAPER_READY_TIMEOUT_MS);
  if (descriptor.embeddedHtml) frame.srcdoc = descriptor.embeddedHtml;
  else frame.src = descriptor.url;
  return result;
}

function handleWallpaperFrameMessage(event) {
  const session = wallpaperFrameSession;
  if (!session
    || session.generation !== wallpaperLoadGeneration
    || event.source !== session.frame.contentWindow
    || event.origin !== session.origin) return;
  if (event.data?.type === 'ripple-wallpaper-ready') {
    commitEmbeddedWallpaper(session);
    return;
  }
  if (event.data?.type === 'ripple-wallpaper-exit') setWallpaperInteractionMode(false);
  if (event.data?.type === 'ripple-wallpaper-activity') noteUserActivity();
}

function applyWallpaper(descriptor, options = {}) {
  wallpaperActivationGeneration += 1;
  const layer = $('#wallpaper');
  const video = $('#wallpaperVideo');
  const web = $('#wallpaperWeb');
  const url = typeof descriptor === 'string' ? descriptor : descriptor?.url;
  const type = typeof descriptor === 'object' ? descriptor?.type : state.wallpaperType;
  if ($('#weInteraction')) $('#weInteraction').disabled = true;
  if ($('#weDisableWallpaper')) $('#weDisableWallpaper').disabled = !url;
  video.onerror = null;
  glassWallpaperImage.onerror = null;
  video.pause();
  video.removeAttribute('src');
  layer.classList.remove('video', 'web', 'ready');
  if (type === 'web' && url) {
    glassWallpaperUrl = descriptor?.previewUrl || state.wallpaperPreview || '';
    if (glassWallpaperUrl) glassWallpaperImage.src = glassWallpaperUrl;
    else glassWallpaperImage.removeAttribute('src');
    layer.classList.add('web', 'show');
    const projectPath = options.projectPath
      || descriptor?.projectPath
      || wallpaperRestoreProject
      || '';
    return beginEmbeddedWallpaper(descriptor, projectPath);
  }
  invalidateWallpaperFrame();
  web?.removeAttribute('src');
  web?.removeAttribute('srcdoc');
  if (!url) {
    glassWallpaperUrl = '';
    glassWallpaperImage.removeAttribute('src');
    layer.classList.remove('show');
    layer.style.removeProperty('background-image');
    video.load();
    return;
  }
  if (type === 'video') {
    glassWallpaperUrl = '';
    glassWallpaperImage.removeAttribute('src');
    layer.style.removeProperty('background-image');
    layer.classList.add('video', 'show');
    video.src = url;
    video.onerror = () => {
      if(state.wallpaper!==url)return;
      const preview=descriptor?.previewUrl;
      if(preview){leaveNativeWallpaper();storeWallpaperDescriptor({type:'image',url:preview,previewUrl:preview,fallback:true});renderWallpaperEngineLibrary();toast('视频格式无法解码，已显示项目预览');}
      else disableWallpaper('视频壁纸无法读取，已恢复 Ripple 背景');
    };
    video.load();
    video.play().catch(() => {});
  } else {
    if (glassWallpaperUrl !== url) {
      glassWallpaperUrl = url;
      glassWallpaperImage.onerror = () => {
        if (state.wallpaper === url) disableWallpaper('图片壁纸无法读取，已安全恢复 Ripple 背景');
      };
      glassWallpaperImage.src = url;
    }
    layer.style.backgroundImage = `url(${JSON.stringify(url)})`;
    layer.classList.add('show');
  }
  return { ok: true, descriptor };
}

function pushWallpaperAudio(now) {
  if (state.wallpaperType !== 'web' || now - (state.wallpaperAudioAt || 0) < 34) return;
  const session = wallpaperFrameSession;
  const frame = $('#wallpaperWeb');
  if (!session?.ready
    || session.generation !== wallpaperLoadGeneration
    || session.frame !== frame
    || !frame?.contentWindow) return;
  state.wallpaperAudioAt = now;
  const samples = new Array(128).fill(0);
  if (state.analyser && (state.playing || state.noiseEnabled)) {
    for (let index = 0; index < 64; index += 1) {
      const ratio = index / 63;
      const bin = Math.min(state.spectrum.length - 1, Math.round(ratio * ratio * (state.spectrum.length - 1)));
      const value = Math.min(1, state.spectrum[bin] / 190);
      samples[index] = value;
      samples[index + 64] = value;
    }
  }
  frame.contentWindow.postMessage({ type: 'ripple-wallpaper-audio', samples }, session.origin==='null'?'*':session.origin);
}

function postWallpaperMedia(kind, payload) {
  if (state.wallpaperType !== 'web') return false;
  const session = wallpaperFrameSession;
  const frame = $('#wallpaperWeb');
  if (!session?.ready
    || session.generation !== wallpaperLoadGeneration
    || session.frame !== frame
    || !frame?.contentWindow) return false;
  frame.contentWindow.postMessage({
    type: 'ripple-wallpaper-media',
    kind,
    payload: payload || {}
  }, session.origin==='null'?'*':session.origin);
  return true;
}

function pushWallpaperPlayback() {
  const hasTrack = Boolean(state.tracks[state.current]);
  postWallpaperMedia('playback', {
    state: state.playing ? 1 : hasTrack ? 2 : 3
  });
}

function pushWallpaperTimeline(force = false) {
  const now = performance.now();
  if (!force && now - wallpaperTimelineAt < 240) return;
  wallpaperTimelineAt = now;
  const track = state.tracks[state.current];
  postWallpaperMedia('timeline', {
    position: Number(audio.currentTime) || 0,
    duration: Number.isFinite(audio.duration) ? audio.duration : Number(track?.duration) || 0
  });
}

function pushWallpaperThumbnail(track = state.tracks[state.current]) {
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#829dff';
  postWallpaperMedia('thumbnail', {
    thumbnail: track?.coverUrl || '',
    primaryColor: accent,
    textColor: '#ffffff'
  });
}

function pushWallpaperTrackMedia(track = state.tracks[state.current]) {
  postWallpaperMedia('properties', {
    title: track?.title || '',
    artist: track?.artist || '',
    albumTitle: track?.album || '',
    albumArtist: track?.artist || '',
    genres: track ? trackGenres(track).join(', ') : '',
    contentType: 'music'
  });
  pushWallpaperThumbnail(track);
  pushWallpaperPlayback();
  pushWallpaperTimeline(true);
}

function storeWallpaperDescriptor(descriptor, options = {}) {
  if (!descriptor?.url) return;
  if ((descriptor.type || 'image') !== 'web' && state.wallpaperInteraction) {
    window.ripple.wallpaperEngineInteraction?.(false).catch(() => {});
    syncWallpaperInteraction(false);
  }
  if ((descriptor.type || 'image') !== 'web') persistWallpaperDescriptor(descriptor);
  const applied = applyWallpaper(descriptor, options);
  setWallpaperLayerMode(state.wallpaperLayerMode, false);
  return applied;
}

function disableWallpaper(message = '已关闭 Wallpaper 壁纸') {
  leaveNativeWallpaper();
  state.wallpaper = '';
  state.wallpaperType = 'image';
  state.wallpaperPreview = '';
  localStorage.removeItem('ripple-wallpaper');
  localStorage.removeItem('ripple-wallpaper-type');
  localStorage.removeItem('ripple-wallpaper-preview');
  setWallpaperLayerMode('hybrid', false);
  applyWallpaper({ url: '', type: 'image' });
  renderWallpaperEngineLibrary();
  toast(message);
}

function applyWallpaperOptions() {
  state.wallpaperFit = ['cover', 'contain'].includes(state.wallpaperFit) ? state.wallpaperFit : 'cover';
  const root = document.documentElement.style;
  root.setProperty('--wallpaper-fit', state.wallpaperFit);
  root.setProperty('--wallpaper-blur', `${state.wallpaperBlur}px`);
  root.setProperty('--wallpaper-brightness', Math.max(.2, 1 - state.wallpaperDim / 100).toFixed(2));
  $$('#wallpaperFit button').forEach((button) => {
    const active = button.dataset.wallpaperFit === state.wallpaperFit;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('#wallpaperDim').value = state.wallpaperDim;
  $('#wallpaperBlur').value = state.wallpaperBlur;
  syncRange($('#wallpaperDim'));
  syncRange($('#wallpaperBlur'));
}

function syncNativeWallpaperClasses() {
  document.documentElement.classList.remove('we-native-wallpaper');
  document.body.classList.remove('we-native-wallpaper');
  document.body.classList.toggle('wallpaper-layer-only', state.wallpaperLayerMode === 'wallpaper');
}

function setWallpaperLayerMode(mode, announce = true) {
  const wantsWallpaperOnly = mode === 'wallpaper';
  if (wantsWallpaperOnly && !state.wallpaper) {
    state.wallpaperLayerMode = 'hybrid';
    if (announce) toast('请先选择可用壁纸，再开启“仅壁纸”模式');
  } else {
    state.wallpaperLayerMode = wantsWallpaperOnly ? 'wallpaper' : 'hybrid';
  }
  localStorage.setItem('ripple-wallpaper-layer', state.wallpaperLayerMode);
  $$('[data-wallpaper-layer]').forEach((button) => {
    const active = button.dataset.wallpaperLayer === state.wallpaperLayerMode;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
    if (button.dataset.wallpaperLayer === 'wallpaper') button.disabled = !state.wallpaper;
  });
  cyberRenderer?.setVisible(state.wallpaperLayerMode !== 'wallpaper' && state.scene === 'cyber');
  monolithRenderer?.setVisible(state.wallpaperLayerMode !== 'wallpaper' && isArchitectureScene());
  rainRenderer?.setVisible(state.wallpaperLayerMode !== 'wallpaper'
    && state.atmosphere === 'glass'
    && rainEffectAllowed());
  syncNativeWallpaperClasses();
  if (announce) {
    toast(state.wallpaperLayerMode === 'wallpaper'
      ? '仅使用 Wallpaper 壁纸，Ripple 场景与粒子已关闭'
      : '已叠加 Ripple 音乐动效');
  }
}

function activateEmbeddedWallpaper(descriptor = {}, projectPath = '') {
  state.wallpaperNative = false;
  const nextProjectPath = projectPath || descriptor.projectPath || '';
  localStorage.removeItem('ripple-wallpaper-native');
  if ((descriptor.type || 'image') === 'web') {
    wallpaperRestoreProject = nextProjectPath;
    state.wallpaperActiveProject = '';
    localStorage.removeItem('ripple-wallpaper-active-project');
    syncNativeWallpaperClasses();
    renderWallpaperEngineLibrary();
    return storeWallpaperDescriptor(descriptor, { projectPath: nextProjectPath });
  }
  state.wallpaperActiveProject = nextProjectPath;
  wallpaperRestoreProject = nextProjectPath;
  if (state.wallpaperActiveProject) {
    localStorage.setItem('ripple-wallpaper-active-project', state.wallpaperActiveProject);
  } else {
    localStorage.removeItem('ripple-wallpaper-active-project');
  }
  const applied = storeWallpaperDescriptor(descriptor);
  syncNativeWallpaperClasses();
  renderWallpaperEngineLibrary();
  return applied;
}

function leaveNativeWallpaper() {
  if (state.wallpaperInteraction) window.ripple.wallpaperEngineInteraction?.(false).catch(() => {});
  state.wallpaperNative = false;
  state.wallpaperActiveProject = '';
  wallpaperRestoreProject = '';
  localStorage.removeItem('ripple-wallpaper-native');
  localStorage.removeItem('ripple-wallpaper-active-project');
  syncWallpaperInteraction(false);
  syncNativeWallpaperClasses();
  renderWallpaperEngineLibrary();
}

async function setWallpaperInteractionMode(enabled) {
  if (enabled && (!wallpaperFrameSession?.ready
    || wallpaperFrameSession.generation !== wallpaperLoadGeneration)) {
    toast('Wallpaper 网页壁纸仍在加载，运行就绪后才能开启互动');
    return false;
  }
  const result = await window.ripple.wallpaperEngineInteraction?.(Boolean(enabled)).catch(() => null);
  if (!result?.ok) {
    toast(result?.error || '壁纸互动状态切换失败');
    return false;
  }
  syncWallpaperInteraction(Boolean(result.enabled));
  if (result.enabled) {
    closePanel();
    toast('壁纸互动已开启；界面仍可使用，Esc、右上角按钮或 Ctrl+Shift+W 均可退出');
  }
  return true;
}

function syncWallpaperInteraction(enabled) {
  state.wallpaperInteraction = Boolean(enabled);
  document.body.classList.toggle('wallpaper-interaction', state.wallpaperInteraction);
  const button = $('#weInteraction');
  if (button) {
    button.classList.toggle('active', state.wallpaperInteraction);
    button.textContent = state.wallpaperInteraction ? '退出壁纸互动' : '开启壁纸互动';
    button.setAttribute('aria-pressed', String(state.wallpaperInteraction));
  }
  const exit = $('#wallpaperInteractionExit');
  if (exit) exit.hidden = !state.wallpaperInteraction;
}

function renderWallpaperEngineLibrary() {
  const container = $('#weLibrary');
  if (!container) return;
  container.replaceChildren();
  const query=$('#weSearch').value.trim().toLocaleLowerCase(),kind=$('#weKind').value;
  const projects=state.wallpaperProjects.filter(project=>{
    const type=project.fallback?'fallback':project.type;
    return (kind==='all'||type===kind)&&(!query||String(project.name||'').toLocaleLowerCase().includes(query));
  });
  if (!projects.length) {
    const empty = document.createElement('div');
    empty.className = 'we-library-empty';
    empty.textContent = state.wallpaperProjects.length?'没有符合筛选条件的项目。':'可以刷新壁纸库，或手动添加一个项目。';
    container.append(empty);
    return;
  }
  for (const project of projects) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'we-project';
    button.classList.toggle('active', project.nativePath === state.wallpaperActiveProject);
    button.setAttribute('aria-pressed',String(project.nativePath===state.wallpaperActiveProject));
    const preview = document.createElement('i');
    if (project.previewUrl) preview.style.backgroundImage = `url(${JSON.stringify(project.previewUrl)})`;
    const copy = document.createElement('span');
    const title = document.createElement('strong');
    title.textContent = project.name || `创意工坊 ${project.workshopId || ''}`;
    const meta = document.createElement('small');
    const format=project.fallback?({scene:'Scene 预览',video:'视频文件缺失 · 预览',web:'网页入口缺失 · 预览'})[String(project.projectType).toLowerCase()]||'项目预览':({web:'互动网页',video:'视频',image:'图片'}[project.type]||'入口不可用');
    meta.textContent = `${format}${project.audioReactive&&!project.fallback?' · 音频响应':''}`;
    copy.append(title, meta);
    button.append(preview, copy);
    button.title = `使用 ${title.textContent}`;
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      const result = await requestWallpaperEngineActivation(project.nativePath);
      button.disabled = false;
      if (result?.stale) return;
      if (!result?.ok) {
        toast(result?.error || 'Wallpaper 壁纸无法在 Ripple 内运行');
        return;
      }
      const applied = await activateEmbeddedWallpaper(result.descriptor, project.nativePath);
      if (!applied?.ok) return;
      toast(`${result.descriptor?.fallback ? '该 Scene 项目使用预览：' : '已在 Ripple 内运行：'}${project.name || 'Wallpaper 壁纸'}`);
    });
    container.append(button);
  }
}

async function loadWallpaperEngineLibrary() {
  wallpaperLibraryHydrated = true;
  const status = $('#weLibraryStatus');
  if (status) status.textContent = '正在自动读取创意工坊…';
  const result = await window.ripple.wallpaperEngineLibrary?.().catch(() => null);
  state.wallpaperProjects = Array.isArray(result?.projects) ? result.projects : [];
  renderWallpaperEngineLibrary();
  if (status) {
    status.textContent = state.wallpaperProjects.length
      ? `已发现 ${state.wallpaperProjects.length} 个项目`
      : '未发现创意工坊项目';
  }
  return result;
}

async function restoreActiveWallpaperProject() {
  const projectPath = state.wallpaperActiveProject || wallpaperRestoreProject;
  if (!projectPath) return null;
  const restored = await requestWallpaperEngineActivation(projectPath);
  if (restored?.stale) return restored;
  if (restored?.ok) {
    const applied = await activateEmbeddedWallpaper(restored.descriptor, projectPath);
    if (applied?.ok) updateWallpaperEngineStatus({ available: true });
    return { ...restored, applied };
  }
  if (wallpaperFrameSession && wallpaperFrameSession.projectPath === projectPath) {
    failEmbeddedWallpaper(wallpaperFrameSession, restored?.error || 'Wallpaper 项目恢复失败');
  } else {
    wallpaperRestoreProject = '';
    state.wallpaperActiveProject = '';
    localStorage.removeItem('ripple-wallpaper-active-project');
    renderWallpaperEngineLibrary();
  }
  return restored;
}

async function refreshWallpaperEngineStatus() {
  wallpaperLibraryHydrated = true;
  const library = await loadWallpaperEngineLibrary();
  updateWallpaperEngineStatus(library);
  if (state.wallpaperActiveProject) {
    await restoreActiveWallpaperProject();
  }
}

function updateWallpaperEngineStatus(status) {
  const output = $('#wallpaperEngineStatus');
  output.textContent = status?.available?'壁纸库就绪':status?.installed?'已找到 Steam 安装':'可手动添加';
  output.classList.toggle('connected', Boolean(status?.available));
  $('#weInteraction').disabled = state.wallpaperType !== 'web' || !wallpaperFrameSession?.ready;
}

// 辉光强度滑杆按 60% 为基准缩放各场景的柔光半径；主题 glowScale 决定整体气质
function glowBlur(profile, factor = 1) {
  return profile.blur * factor * (state.glow / 60) * (THEMES[state.theme]?.glowScale ?? 1);
}

/* ---------- 手写 3D 引擎：透视除法 + 深度雾 + 相机缓动 ---------- */

// 相机位于 z = state.camZ，注视 +z 方向；返回 null 表示在相机近平面之后
function project3D(x, y, z, cx, cy) {
  const depth = z - state.camZ;
  if (depth < 14) return null;
  const scale = 560 / depth;
  return {
    x: cx + x * scale,
    y: cy + y * scale,
    s: scale,
    fog: Math.max(0, Math.min(1, 1.05 - (depth - 40) / 820))
  };
}

// 把水平圆环上的点 (cos·r, sin·r) 倾斜到 3D 平面后投影
function projectRingPoint(angle, radius, tilt, zBase, cx, cy) {
  const x2 = Math.cos(angle) * radius;
  const z2 = Math.sin(angle) * radius;
  const y3 = z2 * Math.sin(tilt);
  const z3 = z2 * Math.cos(tilt) + zBase;
  return project3D(x2, y3, z3, cx, cy);
}

function updateAccentForTrack(track) {
  if (state.theme !== 'aurora') return;
  const color = colorForText(track.title);
  const second = colorForText(track.artist + track.album, 52);
  const rgb = hexToRgb(color);
  document.documentElement.style.setProperty('--scene-accent', color);
  document.documentElement.style.setProperty('--scene-accent-2', second);
  document.documentElement.style.setProperty('--scene-accent-rgb', `${rgb.r}, ${rgb.g}, ${rgb.b}`);
}

function ensureAudioAnalysis() {
  if (state.audioContext) return;
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  state.audioContext = new AudioContext();
  const source = state.audioContext.createMediaElementSource(audio);
  state.analyser = state.audioContext.createAnalyser();
  state.analyser.fftSize = 2048;
  state.analyser.smoothingTimeConstant = .72;
  state.spectrum = new Uint8Array(state.analyser.frequencyBinCount);
  // source → 音效预设 → 10 段 EQ → 安全压限 → analyser → 独立主音量 → destination
  state.fxBusIn = state.audioContext.createGain();
  state.fxBusOut = state.audioContext.createGain();
  state.safetyCompressor = state.audioContext.createDynamicsCompressor();
  state.masterGain = state.audioContext.createGain();
  state.eqNodes = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000].map((frequency) => {
    const node = state.audioContext.createBiquadFilter();
    node.type = frequency === 31 ? 'lowshelf' : frequency === 16000 ? 'highshelf' : 'peaking';
    node.frequency.value = frequency;
    node.Q.value = frequency === 31 || frequency === 16000 ? .7 : 1.08;
    return node;
  });
  state.safetyCompressor.threshold.value = -5;
  state.safetyCompressor.knee.value = 8;
  state.safetyCompressor.ratio.value = 3;
  state.safetyCompressor.attack.value = .004;
  state.safetyCompressor.release.value = .16;
  window.AdvancedListening.attach(source);
  let eqTail = state.fxBusOut;
  for (const node of state.eqNodes) {
    eqTail.connect(node);
    eqTail = node;
  }
  window.SoundLab.attach(eqTail,state.safetyCompressor);
  state.safetyCompressor.connect(state.analyser);
  state.analyser.connect(state.masterGain);
  state.masterGain.connect(state.audioContext.destination);
  audio.volume = 1;
  audio.muted = false;
  applyEqGains();
  applyMasterGain();
  rebuildAudioFx();
}

/* ---------- 白噪音空间：可独立放松，也可与音乐实时混音 ---------- */

const NOISE_PRESETS = {
  white: '白噪音',
  pink: '粉红噪音',
  brown: '棕噪音',
  rain: '细雨',
  ocean: '海浪',
  fire: '篝火',
  thunder: '远雷雨夜',
  forest: '森林晨雾',
  night: '夏夜虫鸣',
  fan: '柔和风扇',
  train: '夜行列车',
  cafe: '雨天咖啡馆'
};

const NOISE_FILTERS = {
  white: 15000,
  pink: 12500,
  brown: 4800,
  rain: 10500,
  ocean: 3600,
  fire: 7800,
  thunder: 7200,
  forest: 9600,
  night: 8200,
  fan: 4200,
  train: 5200,
  cafe: 6800
};

function createNoiseBuffer(preset) {
  const actx = state.audioContext;
  const cached = state.noiseBuffers.get(preset);
  if (cached) return cached;
  const duration = 4;
  const length = Math.floor(actx.sampleRate * duration);
  const buffer = actx.createBuffer(2, length, actx.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const data = buffer.getChannelData(channel);
    let low = 0;
    let brown = 0;
    let drop = 0;
    let crackle = 0;
    let p0 = 0;
    let p1 = 0;
    let p2 = 0;
    let rumble = 0;
    let ambience = 0;
    for (let index = 0; index < length; index += 1) {
      const time = index / actx.sampleRate;
      const white = Math.random() * 2 - 1;
      low += (white - low) * .035;
      p0 = .99765 * p0 + white * .099046;
      p1 = .963 * p1 + white * .296516;
      p2 = .57 * p2 + white * 1.052691;
      const pink = (p0 + p1 + p2 + white * .1848) * .16;
      brown = Math.max(-1, Math.min(1, brown * .995 + white * .028));
      rumble += (white - rumble) * .0014;
      ambience += (white - ambience) * .008;
      let sample = white * .32;
      if (preset === 'pink') sample = pink * .76;
      if (preset === 'brown') sample = brown * .82;
      if (preset === 'rain') {
        if (Math.random() < .0007) drop = .45 + Math.random() * .5;
        drop *= .982;
        sample = white * .18 + pink * .38 + drop * (Math.random() * .28 + .08);
      }
      if (preset === 'ocean') {
        const wave = .36 + .28 * Math.sin(index / actx.sampleRate * Math.PI * .42 + channel * .8);
        sample = (brown * .62 + low * .22) * wave;
      }
      if (preset === 'fire') {
        if (Math.random() < .00045) crackle = .75 + Math.random() * .25;
        crackle *= .955;
        sample = pink * .28 + brown * .18 + crackle * white;
      }
      if (preset === 'thunder') {
        if (Math.random() < .00018) drop = .7 + Math.random() * .3;
        drop *= .9972;
        const stormPulse = (.45 + .55 * Math.sin(time * Math.PI * .23 + channel)) * drop;
        sample = white * .12 + pink * .26 + rumble * (1.15 + stormPulse * 2.4);
      }
      if (preset === 'forest') {
        const leaves = ambience * (.32 + .22 * Math.sin(time * .7 + channel));
        const birdGate = Math.pow(Math.max(0, Math.sin(time * 6.7 + channel * 2.3)), 18);
        const bird = Math.sin(time * (1750 + Math.sin(time * 2.1) * 420) * Math.PI * 2) * birdGate * .055;
        sample = pink * .26 + leaves * .44 + bird;
      }
      if (preset === 'night') {
        const cricketGate = Math.pow(Math.max(0, Math.sin(time * 18.5 + channel * 1.9)), 10);
        const cricket = Math.sin(time * 4350 * Math.PI * 2) * cricketGate * .06;
        sample = brown * .22 + pink * .18 + cricket;
      }
      if (preset === 'fan') {
        const blades = Math.sin(time * 54 * Math.PI * 2 + channel * .35) * .055
          + Math.sin(time * 108 * Math.PI * 2) * .018;
        sample = low * .36 + pink * .2 + blades;
      }
      if (preset === 'train') {
        const rail = Math.pow(Math.max(0, Math.sin(time * 3.15 * Math.PI * 2)), 26) * (white * .18 + .07);
        const carriage = Math.sin(time * .72 * Math.PI * 2 + channel) * .055;
        sample = brown * .48 + low * .18 + rail + carriage;
      }
      if (preset === 'cafe') {
        const murmur = ambience * .4 + brown * .19;
        if (Math.random() < .00016) crackle = .45 + Math.random() * .35;
        crackle *= .94;
        sample = pink * .2 + murmur + crackle * white * .22;
      }
      data[index] = Math.max(-1, Math.min(1, sample));
    }
  }
  state.noiseBuffers.set(preset, buffer);
  return buffer;
}

function disconnectNoiseSource(immediate = false) {
  const source = state.noiseSource;
  const gain = state.noiseGain;
  const filter = state.noiseFilter;
  if (source && gain && state.audioContext && !immediate) {
    const now = state.audioContext.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setTargetAtTime(0, now, .045);
    setTimeout(() => {
      try { source.stop(); } catch { /* 已停止 */ }
      try { source.disconnect(); } catch { /* 已断开 */ }
      try { gain.disconnect(); } catch { /* 已断开 */ }
      try { filter?.disconnect(); } catch { /* 已断开 */ }
    }, 240);
  } else {
    try { source?.stop(); } catch { /* 已停止 */ }
    try { source?.disconnect(); } catch { /* 已断开 */ }
    try { gain?.disconnect(); } catch { /* 已断开 */ }
    try { filter?.disconnect(); } catch { /* 已断开 */ }
  }
  state.noiseSource = null;
  state.noiseGain = null;
  state.noiseFilter = null;
}

async function startNoise() {
  const wasEnabled = state.noiseEnabled;
  ensureAudioAnalysis();
  if (state.audioContext.state === 'suspended') await state.audioContext.resume();
  if (!wasEnabled) state.noiseResumeTrack = false;
  if (state.noiseMode === 'solo' && state.playbackWanted) {
    state.noiseResumeTrack = true;
    setPlaybackIntent(false);
    audio.pause();
  }
  disconnectNoiseSource();
  const source = state.audioContext.createBufferSource();
  const gain = state.audioContext.createGain();
  const filter = state.audioContext.createBiquadFilter();
  source.buffer = createNoiseBuffer(state.noisePreset);
  source.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = NOISE_FILTERS[state.noisePreset] || 10000;
  filter.Q.value = .28;
  const targetGain = Math.pow(state.noiseVolume / 100, 1.35) * .48;
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(targetGain, state.audioContext.currentTime, .055);
  source.connect(filter);
  filter.connect(gain);
  // White noise shares the real output gain, but cannot enter song FFT/onsets.
  gain.connect(state.masterGain);
  source.start();
  state.noiseSource = source;
  state.noiseGain = gain;
  state.noiseFilter = filter;
  state.noiseEnabled = true;
  document.body.classList.add('noise-active');
  syncNoiseUi();
  if (!wasEnabled) toast(`${NOISE_PRESETS[state.noisePreset]}已开启 · ${state.noiseMode === 'mix' ? '叠加音乐' : '独立放松'}`);
}

function stopNoise(resumeMusic = false) {
  const shouldResume = resumeMusic && state.noiseResumeTrack && state.current >= 0;
  disconnectNoiseSource();
  state.noiseEnabled = false;
  state.noiseResumeTrack = false;
  document.body.classList.remove('noise-active');
  syncNoiseUi();
  if (shouldResume) {
    setPlaybackIntent(true, { clearRecovery: true });
    void playAudio();
  }
}

function setNoisePreset(preset) {
  state.noisePreset = NOISE_PRESETS[preset] ? preset : 'pink';
  localStorage.setItem('ripple-noise-preset', state.noisePreset);
  if (state.noiseEnabled) void startNoise();
  else syncNoiseUi();
}

function setNoiseMode(mode) {
  const nextMode = mode === 'solo' ? 'solo' : 'mix';
  if (nextMode === state.noiseMode) return;
  state.noiseMode = nextMode;
  localStorage.setItem('ripple-noise-mode', state.noiseMode);
  if (state.noiseEnabled && state.noiseMode === 'solo' && state.playbackWanted) {
    state.noiseResumeTrack = true;
    setPlaybackIntent(false);
    audio.pause();
  } else if (state.noiseEnabled && state.noiseMode === 'mix' && state.noiseResumeTrack && state.current >= 0) {
    state.noiseResumeTrack = false;
    setPlaybackIntent(true, { clearRecovery: true });
    void playAudio();
  }
  syncNoiseUi();
}

function setNoiseVolume(value) {
  state.noiseVolume = Math.max(0, Math.min(100, Number(value) || 0));
  localStorage.setItem('ripple-noise-volume', state.noiseVolume);
  if (state.noiseGain && state.audioContext) {
    state.noiseGain.gain.setTargetAtTime(Math.pow(state.noiseVolume / 100, 1.35) * .48, state.audioContext.currentTime, .02);
  }
  syncNoiseUi();
}

function syncNoiseUi() {
  $('#noiseQuick').classList.toggle('active', state.noiseEnabled);
  $('#noiseQuickLabel').textContent = state.noiseEnabled ? NOISE_PRESETS[state.noisePreset] : '白噪';
  $('#noiseStatus').textContent = state.noiseEnabled
    ? `${NOISE_PRESETS[state.noisePreset]} · ${state.noiseMode === 'mix' ? '混音中' : '独立播放'}`
    : '未开启';
  $('#noiseToggle').textContent = state.noiseEnabled ? '停止白噪音' : '开始放松';
  $('#noiseToggle').classList.toggle('active', state.noiseEnabled);
  $('#noiseVolume').value = state.noiseVolume;
  $('#noiseVolumeValue').textContent = `${Math.round(state.noiseVolume)}%`;
  syncRange($('#noiseVolume'));
  $$('[data-noise-preset]').forEach((button) => button.classList.toggle('active', button.dataset.noisePreset === state.noisePreset));
  $$('[data-noise-mode]').forEach((button) => button.classList.toggle('active', button.dataset.noiseMode === state.noiseMode));
}

/* ---------- 音效、EQ 与主音量：全部在本机实时处理 ---------- */

const AUDIO_FX_DEFS = {
  off: '关闭',
  bass: '超重低音',
  vocal: '人声增强',
  radio: '留声机',
  bath: '浴室混响',
  wide: '宽广立体声',
  soft: '夜间柔声',
  live: '现场空间',
  cinema: '影院沉浸',
  crystal: '水晶高频',
  club: '俱乐部',
  podcast: '播客清晰',
  spatial: '环绕空间',
  dream: '梦境回声',
  lofi: 'Lo-Fi 磁带',
  studio: '录音室监听',
  concert: '音乐厅',
  subtle: '细节增强'
};

const EQ_PRESETS = {
  flat: { label: '平直', gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  bass: { label: '低频', gains: [5, 7, 6, 4, 2, 0, -1, -1, 0, 0] },
  vocal: { label: '人声', gains: [-3, -2, -1, 0, 2, 3, 5, 4, 2, 0] },
  bright: { label: '明亮', gains: [-2, -1, 0, 0, 1, 2, 3, 4.5, 6, 5] },
  warm: { label: '温暖', gains: [3, 4, 3, 2, 1, 0, -1, -2, -3, -3] },
  pop: { label: '流行', gains: [-1, 1, 3, 3, 1, -1, 1, 3, 4, 2] },
  rock: { label: '摇滚', gains: [4, 5, 3, 1, -1, -2, 1, 3, 4, 4] },
  electronic: { label: '电子', gains: [5, 6, 4, 1, -1, 0, 1, 3, 5, 6] },
  classical: { label: '古典', gains: [2, 2, 1, 0, -1, -1, 0, 2, 3, 3] },
  jazz: { label: '爵士', gains: [3, 3, 2, 1, -1, 0, 2, 3, 3, 2] },
  sleep: { label: '深夜', gains: [2, 2, 1, 0, -1, -2, -3, -5, -7, -9] },
  custom: { label: '自定', gains: null }
};

function applyMasterGain() {
  const maxBoost = Math.max(0, ...state.eqGains.map((value) => Number(value) || 0));
  const headroom = Math.pow(10, -Math.min(4.5, maxBoost * .48) / 20);
  const gain = state.muted ? 0 : state.volume / 100 * headroom;
  if (state.masterGain && state.audioContext) {
    state.masterGain.gain.setTargetAtTime(gain, state.audioContext.currentTime, .012);
  } else {
    audio.volume = gain;
  }
}

function setVolume(value, announce = false) {
  state.volume = Math.max(0, Math.min(100, Number(value) || 0));
  if (state.volume > 0 && state.muted) state.muted = false;
  localStorage.setItem('ripple-volume', state.volume);
  localStorage.setItem('ripple-muted', state.muted ? '1' : '0');
  applyMasterGain();
  syncVolumeUi();
  if (announce) toast(`音量 ${Math.round(state.volume)}%`);
}

function toggleMute() {
  state.muted = !state.muted;
  localStorage.setItem('ripple-muted', state.muted ? '1' : '0');
  applyMasterGain();
  syncVolumeUi();
  window.RemoteControlUI?.push();
  toast(state.muted ? '已静音' : '已恢复声音');
}

function syncVolumeUi() {
  $('#volume').value = state.volume;
  $('#volumeValue').textContent = Math.round(state.volume);
  const muteButton = $('#volumeMute');
  muteButton.dataset.level = state.muted || state.volume === 0 ? 'silent' : state.volume < 45 ? 'low' : 'high';
  muteButton.setAttribute('aria-pressed', String(state.muted));
  muteButton.classList.toggle('active', state.muted);
  syncRange($('#volume'));
  applyMasterGain();
}

function applyEqGains() {
  state.eqNodes.forEach((node, index) => {
    const gain = Math.max(-12, Math.min(12, Number(state.eqGains[index]) || 0));
    node.gain.setTargetAtTime(gain, state.audioContext.currentTime, .018);
  });
  applyMasterGain();
  state.playbackEngine?.applyLoudness();
}

function setEqPreset(preset) {
  const definition = EQ_PRESETS[preset] || EQ_PRESETS.flat;
  state.eqPreset = preset;
  if (definition.gains) state.eqGains = [...definition.gains];
  localStorage.setItem('ripple-eq-preset', state.eqPreset);
  localStorage.setItem('ripple-eq-gains', JSON.stringify(state.eqGains));
  applyEqGains();
  syncEqUi();
  toast(`EQ：${definition.label}`);
}

function syncEqUi() {
  const definition = EQ_PRESETS[state.eqPreset] || EQ_PRESETS.custom;
  $('#eqPresetValue').textContent = definition.label;
  $$('#eqPresets button').forEach((button) => button.classList.toggle('active', button.dataset.eq === state.eqPreset));
  $$('#eqBands input').forEach((input) => {
    const index = Number(input.dataset.eqBand);
    const gain = Number(state.eqGains[index]) || 0;
    input.value = gain;
    const output = $(`[data-eq-out="${index}"]`);
    if (output) output.textContent = `${gain > 0 ? '+' : ''}${gain}`;
    syncRange(input);
  });
}

function setAudioFx(fx) {
  state.audioFx = AUDIO_FX_DEFS[fx] ? fx : 'off';
  localStorage.setItem('ripple-audiofx', state.audioFx);
  rebuildAudioFx();
  state.playbackEngine?.applyLoudness();
  syncAudioFxButtons();
  toast(`音效：${AUDIO_FX_DEFS[state.audioFx]}`);
}

function syncAudioFxButtons() {
  $$('#audioFxSwitch button').forEach((button) => button.classList.toggle('active', button.dataset.fx === state.audioFx));
}

function rebuildAudioFx() {
  const actx = state.audioContext;
  if (!actx || !state.fxBusIn) return;
  // 拆除旧链路（含 LFO 振荡器）
  for (const node of state.fxNodes) {
    try { node.stop?.(); } catch { /* 非振荡器 */ }
    try { node.disconnect(); } catch { /* 已断开 */ }
  }
  try { state.fxBusIn.disconnect(); } catch { /* 首次为空 */ }
  state.fxNodes = [];
  const keep = (node) => { state.fxNodes.push(node); return node; };
  const biquad = (type, frequency, gain = 0, q = 1) => {
    const node = keep(actx.createBiquadFilter());
    node.type = type;
    node.frequency.value = frequency;
    node.gain.value = gain;
    node.Q.value = q;
    return node;
  };
  const gainNode = (value) => {
    const node = keep(actx.createGain());
    node.gain.value = value;
    return node;
  };
  const chain = (nodes) => {
    let tail = state.fxBusIn;
    for (const node of nodes) {
      tail.connect(node);
      tail = node;
    }
    tail.connect(state.fxBusOut);
  };
  switch (state.audioFx) {
    case 'bass':
      chain([biquad('lowshelf', 120, 9), biquad('peaking', 62, 4.5, .9), gainNode(.92)]);
      break;
    case 'vocal':
      chain([biquad('highpass', 90), biquad('peaking', 3000, 6, 1), biquad('highshelf', 8200, 2.5)]);
      break;
    case 'radio':
      chain([biquad('highpass', 480, 0, .9), biquad('lowpass', 3100, 0, .9), biquad('peaking', 1250, 5, 1.4), gainNode(.9)]);
      break;
    case 'bath': {
      // 干湿两路：干路直通，湿路经短延迟 + 反馈模拟瓷砖反射
      const dry = gainNode(.85);
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      const delay = keep(actx.createDelay(.5));
      delay.delayTime.value = .17;
      const feedback = gainNode(.34);
      const wet = gainNode(.42);
      const dampen = biquad('highpass', 700);
      state.fxBusIn.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(dampen);
      dampen.connect(wet);
      wet.connect(state.fxBusOut);
      break;
    }
    case 'wide': {
      // 稳定的 Haas 扩展：中央干声保留低频与人声，两侧只加入高通后的短交叉延迟。
      // 相比左右摇摆 LFO，不会让主体漂移；低频保持居中，单声道折叠也更安全。
      const dry = gainNode(.86);
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      const splitter = keep(actx.createChannelSplitter(2));
      const merger = keep(actx.createChannelMerger(2));
      const leftDelay = keep(actx.createDelay(.05));
      const rightDelay = keep(actx.createDelay(.05));
      const leftHighpass = biquad('highpass', 190, 0, .72);
      const rightHighpass = biquad('highpass', 190, 0, .72);
      const leftAir = biquad('highshelf', 7200, 1.25, .7);
      const rightAir = biquad('highshelf', 7200, 1.25, .7);
      const leftSide = gainNode(.22);
      const rightSide = gainNode(.22);
      leftDelay.delayTime.value = .011;
      rightDelay.delayTime.value = .017;
      state.fxBusIn.connect(splitter);
      splitter.connect(leftDelay, 0);
      leftDelay.connect(leftHighpass);
      leftHighpass.connect(leftAir);
      leftAir.connect(leftSide);
      leftSide.connect(merger, 0, 1);
      splitter.connect(rightDelay, 1);
      rightDelay.connect(rightHighpass);
      rightHighpass.connect(rightAir);
      rightAir.connect(rightSide);
      rightSide.connect(merger, 0, 0);
      merger.connect(state.fxBusOut);
      break;
    }
    case 'soft':
      chain([
        biquad('lowshelf', 145, 2.5),
        biquad('peaking', 2700, 1.8, .8),
        biquad('highshelf', 7800, -3.5),
        gainNode(.88)
      ]);
      break;
    case 'live': {
      // 小型现场：清晰干声配合双侧早期反射，避免大混响掩盖人声。
      const dry = gainNode(.82);
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      const leftDelay = keep(actx.createDelay(.2));
      const rightDelay = keep(actx.createDelay(.2));
      leftDelay.delayTime.value = .037;
      rightDelay.delayTime.value = .061;
      const leftPan = keep(actx.createStereoPanner());
      const rightPan = keep(actx.createStereoPanner());
      leftPan.pan.value = -.62;
      rightPan.pan.value = .62;
      const reflections = gainNode(.22);
      state.fxBusIn.connect(leftDelay);
      state.fxBusIn.connect(rightDelay);
      leftDelay.connect(leftPan);
      rightDelay.connect(rightPan);
      leftPan.connect(reflections);
      rightPan.connect(reflections);
      const roomTone = biquad('highshelf', 7200, -4);
      reflections.connect(roomTone);
      roomTone.connect(state.fxBusOut);
      break;
    }
    case 'cinema': {
      const dry = gainNode(.78);
      const delay = keep(actx.createDelay(.5));
      const feedback = gainNode(.22);
      const wet = gainNode(.24);
      delay.delayTime.value = .085;
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      state.fxBusIn.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(state.fxBusOut);
      break;
    }
    case 'crystal':
      chain([biquad('highpass', 55), biquad('peaking', 4600, 3.5, .8), biquad('highshelf', 9200, 5), gainNode(.9)]);
      break;
    case 'club':
      chain([biquad('lowshelf', 105, 6), biquad('peaking', 820, -2.2, .7), biquad('highshelf', 7600, 2.5), gainNode(.9)]);
      break;
    case 'podcast':
      chain([biquad('highpass', 82), biquad('peaking', 220, -2.5, .9), biquad('peaking', 2500, 4.8, 1.1), biquad('lowpass', 14500), gainNode(.94)]);
      break;
    case 'spatial': {
      const dry = gainNode(.74);
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      const splitter = keep(actx.createChannelSplitter(2));
      const merger = keep(actx.createChannelMerger(2));
      const leftDelay = keep(actx.createDelay(.08));
      const rightDelay = keep(actx.createDelay(.08));
      const sideFilter = biquad('highpass', 240, 0, .7);
      const sideGain = gainNode(.3);
      leftDelay.delayTime.value = .018;
      rightDelay.delayTime.value = .031;
      state.fxBusIn.connect(splitter);
      splitter.connect(leftDelay, 0);
      splitter.connect(rightDelay, 1);
      leftDelay.connect(merger, 0, 1);
      rightDelay.connect(merger, 0, 0);
      merger.connect(sideFilter);
      sideFilter.connect(sideGain);
      sideGain.connect(state.fxBusOut);
      break;
    }
    case 'dream': {
      const dry = gainNode(.76);
      const delay = keep(actx.createDelay(1.2));
      const feedback = gainNode(.36);
      const wet = gainNode(.27);
      const haze = biquad('lowpass', 5400, 0, .65);
      delay.delayTime.value = .34;
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      state.fxBusIn.connect(delay);
      delay.connect(haze);
      haze.connect(feedback);
      feedback.connect(delay);
      haze.connect(wet);
      wet.connect(state.fxBusOut);
      break;
    }
    case 'lofi': {
      const curve = new Float32Array(1024);
      for (let index = 0; index < curve.length; index += 1) {
        const x = index / (curve.length - 1) * 2 - 1;
        curve[index] = Math.tanh(x * 1.7) * .82;
      }
      const shaper = keep(actx.createWaveShaper());
      shaper.curve = curve;
      shaper.oversample = '2x';
      chain([
        biquad('highpass', 110),
        biquad('lowpass', 7800),
        biquad('peaking', 1100, 2.4, .7),
        shaper,
        gainNode(.82)
      ]);
      break;
    }
    case 'studio':
      chain([
        biquad('highpass', 28),
        biquad('lowshelf', 90, -1),
        biquad('peaking', 320, -1.6, .8),
        biquad('peaking', 2800, 1.3, .9),
        biquad('highshelf', 11000, 1.5),
        gainNode(.94)
      ]);
      break;
    case 'concert': {
      const dry = gainNode(.78);
      state.fxBusIn.connect(dry);
      dry.connect(state.fxBusOut);
      const wet = gainNode(.22);
      [0.052, 0.087, 0.133, 0.196].forEach((seconds, index) => {
        const delay = keep(actx.createDelay(.4));
        const tap = gainNode(.25 - index * .04);
        delay.delayTime.value = seconds;
        state.fxBusIn.connect(delay);
        delay.connect(tap);
        tap.connect(wet);
      });
      const hallDamp = biquad('lowpass', 7400, 0, .6);
      wet.connect(hallDamp);
      hallDamp.connect(state.fxBusOut);
      break;
    }
    case 'subtle':
      chain([
        biquad('highpass', 24),
        biquad('peaking', 180, 1.2, .7),
        biquad('peaking', 2100, 1.6, .8),
        biquad('highshelf', 9500, 1.8),
        gainNode(.94)
      ]);
      break;
    default:
      state.fxBusIn.connect(state.fxBusOut);
  }
}

function timeCorrectedAlpha(frameAlpha, dt = state.dt) {
  const alpha = Math.max(0, Math.min(.98, Number(frameAlpha) || 0));
  return 1 - Math.pow(1 - alpha, Math.max(0, Math.min(.1, dt)) * 60);
}

function draw(now, force = false) {
  if(window.CreativeStudio?.renderPaused()){state.renderFrame=0;return;}
  if (!force) {
    state.renderFrame = 0;
    if (document.hidden) return;
    window.ExperienceTools.animationFrame(now);
  }
  const playerActive = state.activeView === 'player';
  const wallpaperOnly = state.wallpaperLayerMode === 'wallpaper' && Boolean(state.wallpaper);
  const sceneActive = !window.ListeningStudio?.ready || ListeningStudio.sceneAllowed();
  const scenicStage = window.ListeningStudio?.scenicStage();
  const narrativeScene = scenicStage || state.scene;
  const narrative = window.NarrativeScenes?.supported(narrativeScene);
  const basaltVisible = playerActive && sceneActive && !wallpaperOnly && !narrative
    && state.scene==='basalt_ember' && state.intensity>0;
  const bambooVisible = playerActive && sceneActive && !wallpaperOnly && !narrative
    && state.scene==='bamboo_dawn' && state.intensity>0;
  document.body.classList.toggle('basalt-visible',basaltVisible);
  document.body.classList.toggle('bamboo-visible',bambooVisible);
  if (!basaltVisible) window.NextScenes?.leaveBasalt();
  if (!bambooVisible) window.NextScenes?.leaveBamboo();
  const atmosphereActive = state.atmosphere !== 'none' && state.intensity > 0;
  const audioReactive = state.playing || state.noiseEnabled;
  const movingWallpaper=state.wallpaperType==='web'&&audioReactive;
  const movingScene=!wallpaperOnly&&(sceneActive||atmosphereActive);
  const reframing = playerActive && Math.hypot(state.parallaxTargetX - state.parallaxX, state.parallaxTargetY - state.parallaxY) > .001;
  const activeFps = movingScene||movingWallpaper||reframing||window.ListeningStudio?.animating()||window.LyricBackdrop?.animating()||window.RecordPlayer3D?.animating()
    ? targetRenderFps() : state.playing&&playerActive&&state.lyrics.length ? Math.min(30,targetRenderFps()) : 12;
  // Keep the selected frame budget while idle and on other visible pages.
  // Geometry/particle quality controls cost; visibility alone suspends drawing.
  const expectedFps = activeFps;
  const targetFrameMs = 1000 / expectedFps;
  if (!force) {
    // Advance an absolute deadline instead of resetting it to `now` after
    // every frame. Fractional caps such as 25/45 FPS then average correctly on
    // 60/120/144/240 Hz panels instead of collapsing to a lower divisor.
    if (!state.nextRenderAt || now - state.nextRenderAt > targetFrameMs * 2.5
      || state.nextRenderAt - now > targetFrameMs * 2.5) {
      state.nextRenderAt = now;
    }
    if (now + .5 < state.nextRenderAt) {
      scheduleRenderTick(state.nextRenderAt - now);
      return;
    }
    state.nextRenderAt += targetFrameMs;
    while (state.nextRenderAt <= now + .5) state.nextRenderAt += targetFrameMs;
    scheduleRenderTick(state.nextRenderAt - now);
  }
  const measuredScene = playerActive && !wallpaperOnly && sceneActive && (narrative || state.intensity > 0) ? narrativeScene : '';
  if (!force) syncSceneQualityScope(measuredScene, expectedFps);
  window.ExperienceTools.frameBegin(now, force ? 0 : expectedFps, measuredScene, sceneQualityScope);
  state.lastDraw = now;
  // Clamp dt below as well: the rAF timestamp clock can run behind
  // performance.now() (virtual time, visibility resets), and a negative dt
  // would reverse time-decayed animation values.
  const dt = Math.min(Math.max((now - state.lastFrame) / 1000, 0), .05);
  state.lastFrame = now;
  state.dt = dt;
  const intensity = state.intensity / 100;
  state.idlePhase += dt * .55;

  const parallaxAlpha = timeCorrectedAlpha(.105, dt);
  state.parallaxX += (state.parallaxTargetX - state.parallaxX) * parallaxAlpha;
  state.parallaxY += (state.parallaxTargetY - state.parallaxY) * parallaxAlpha;
  if (playerActive && !state.comfortMotion
    && (Math.abs(state.parallaxX - state.parallaxAppliedX) > .0005
      || Math.abs(state.parallaxY - state.parallaxAppliedY) > .0005)) {
    state.parallaxAppliedX = state.parallaxX;
    state.parallaxAppliedY = state.parallaxY;
    const strength = state.spatialDepth / 100, cover = $('#cover'), aura = $('.cover-aura');
    cover.style.translate = `${(state.parallaxX * (7 + strength * 14)).toFixed(1)}px ${(state.parallaxY * (6 + strength * 10)).toFixed(1)}px`;
    cover.style.setProperty('--cover-yaw', `${(state.parallaxX * strength * 13).toFixed(2)}deg`);
    cover.style.setProperty('--cover-pitch', `${(-state.parallaxY * strength * 11).toFixed(2)}deg`);
    aura.style.transform = `translate(${(state.parallaxX * (15 - strength * 10)).toFixed(1)}px, ${(state.parallaxY * (12 - strength * 8)).toFixed(1)}px)`;
  }

  if (state.analyser && audioReactive) {
    state.analyser.getByteFrequencyData(state.spectrum);
    const nyquist = state.audioContext.sampleRate / 2;
    state.low = averageBand(20, 250, nyquist);
    state.mid = averageBand(250, 4000, nyquist);
    state.high = averageBand(4000, 16000, nyquist);
  } else {
    const breath = .07 + (Math.sin(state.idlePhase) + 1) * .025;
    state.low = breath;
    state.mid = breath * .65;
    state.high = breath * .35;
  }
  updateFrequencyBands(nyquistForAnalysis());
  state.visualFeatures = window.AudioVisualFeatures.update({
    trackId: state.tracks[state.current]?.id || '', generation: state.trackSelectionGeneration,
    playing: state.playing, spectrum: state.spectrum, low: state.low, mid: state.mid, high: state.high,
    timeSeconds: audio.currentTime, nowSeconds: now / 1000, dtSeconds: dt
  });
  pushWallpaperAudio(now);

  // Ambient particles also run outside the dynamic-scene view. Update the
  // shared envelopes before either path can return, rather than freezing them
  // at the last immersive frame.
  const smoothing = .025 + state.response / 900;
  const lowAlpha = timeCorrectedAlpha(smoothing * (state.low > state.smoothedLow ? 3.3 : 1.45), dt);
  const midAlpha = timeCorrectedAlpha(smoothing * (state.mid > state.smoothedMid ? 2.65 : 1.25), dt);
  const highAlpha = timeCorrectedAlpha(smoothing * (state.high > state.smoothedHigh ? 2.35 : 1.05), dt);
  state.smoothedLow += (state.low - state.smoothedLow) * lowAlpha;
  state.smoothedMid += (state.mid - state.smoothedMid) * midAlpha;
  state.smoothedHigh += (state.high - state.smoothedHigh) * highAlpha;

  const lyricOffset = ListeningTools.offset();
  const lyricTime = MusicSpace.clock()-lyricOffset/1000;
  const lyricSample = {time:lyricTime,offset:lyricOffset,index:lyricIndexAt(lyricTime)};
  const lyricMediaEnd = (state.playbackEngine?.bufferState?.buffer.duration ?? audio.duration) - lyricOffset / 1000;
  const directorSpace = playerActive && sceneActive && !wallpaperOnly
    ? sceneDirectorFrame(now, lyricSample, lyricMediaEnd, narrative ? narrativeScene : '', force) : 0;
  window.ListeningStudio?.backgroundFrame(lyricSample,now,wallpaperOnly,basaltVisible||bambooVisible);
  window.RoomExperience?.stageFrame(lyricSample);
  if(!wallpaperOnly)drawRoomAtmosphere(now,basaltVisible,bambooVisible);
  window.RecordPlayer3D?.frame(now);
  if (window.RecordPlayer3D?.ready) window.MusicSpace?.positionNeedle();
  if (playerActive && state.lyrics.length && lyricSample.index!==state.lyricIndex) updateLyricsDisplay(lyricTime,lyricSample.index);
  window.ListeningStudio?.frame(lyricSample);
  paintPlayerLyricHandoff(lyricTime);
  if (wallpaperOnly) {
    const scene=window.ListeningStudio?.scenicStage();
    if(scene){
      NarrativeScenes.wallpaperCaption(scene,NarrativeCore.snapshot(state.lyrics,lyricTime,state.tracks[state.current]?.id||'',
        `${state.trackSelectionGeneration}:${lyricContentRevision}:${lyricSeekRevision}`,lyricSample.index),!motionAllowed());
    }else window.NarrativeScenes?.deactivate();
    ctx.clearRect(0, 0, state.viewportWidth, state.viewportHeight);
    window.ExperienceTools.frameEnd();
    updateRenderStats(now, expectedFps, false);
    return;
  }

  if(!sceneActive){
    window.NarrativeScenes?.deactivate();
    ctx.clearRect(0,0,state.viewportWidth,state.viewportHeight);
    cyberRenderer?.setVisible(false);monolithRenderer?.setVisible(false);rainRenderer?.setVisible(false);
    SceneTransitions.resume(motionAllowed());
    window.ExperienceTools.frameEnd();updateRenderStats(now,expectedFps,false);return;
  }
  const narrativeVisible=narrative&&state.activeView==='player'&&(MusicSpace.mode==='immersive'||MusicSpace.mode==='stage');
  document.body.classList.toggle('narrative-active',!!narrativeVisible);
  if(narrative){
    NarrativeScenes.render(ctx,narrativeScene,{now,width:state.viewportWidth,height:state.viewportHeight,color:state.theme==='aurora'?null:THEMES[state.theme].accent,reduced:!motionAllowed(),paused:audio.paused,
      analysed:audioReactive&&Boolean(state.analyser),mediaDuration:lyricMediaEnd,directorSpace,
      lyrics:NarrativeCore.snapshot(state.lyrics,lyricTime,state.tracks[state.current]?.id||'',
        `${state.trackSelectionGeneration}:${lyricContentRevision}:${lyricSeekRevision}`,lyricSample.index),empty:(LYRIC_EMPTY_COPY[state.lyricEmptyReason]||LYRIC_EMPTY_COPY.empty)[0]});
    window.ExperienceTools.frameEnd();updateRenderStats(now,expectedFps,!force&&Boolean(measuredScene)&&NarrativeScenes.frameReady(narrativeScene));return;
  }else {
    window.NarrativeScenes?.deactivate();
  }
  if (state.scene === 'cyber' && audioReactive && motionAllowed()) {
    const highSensitivity = getTune('cyber', 'meteor') / 100;
    const macroBands = [
      (state.smoothedBands[0] + state.smoothedBands[1]) / 2,
      (state.smoothedBands[2] + state.smoothedBands[3] + state.smoothedBands[4]) / 3,
      (state.smoothedBands[5] + state.smoothedBands[6] + state.smoothedBands[7]) / 3
    ];
    const onsetCandidates = [];
    macroBands.forEach((energy, index) => {
      const onset = state.cyberBandOnsets[index];
      onset.avg += (energy - onset.avg) * timeCorrectedAlpha(.045, dt);
      const threshold = index === 0
        ? .065
        : index === 1
          ? .052
          : .07 - highSensitivity * .04;
      if (energy > onset.avg * 1.32 + threshold && now - onset.last > 360 + index * 90) {
        const margin = energy - (onset.avg * 1.32 + threshold);
        onsetCandidates.push({ index, score: margin / Math.max(.025, threshold) });
      }
    });
    if (onsetCandidates.length) {
      // A full-band transient can cross all three thresholds at once. Consume
      // the coincident onset as one event and launch only the most dominant
      // regional wave, keeping the terrain readable instead of stacking rings.
      onsetCandidates.forEach(({ index }) => {
        state.cyberBandOnsets[index].last = now;
      });
      onsetCandidates.sort((a, b) => b.score - a.score);
      spawnCyberRipple(onsetCandidates[0].index);
    }
  }

  // Beat detection: a short-window bass spike over the rolling average,
  // rate-limited so double hits collapse into one shockwave.
  state.beat.avg += (state.smoothedLow - state.beat.avg) * timeCorrectedAlpha(.04, dt);
  if (audioReactive && state.smoothedLow > state.beat.avg * 1.34 + .07 && now - state.beat.last > 240) {
    state.beat.last = now;
    state.beatFlash = state.comfortMotion ? .44 : Math.min(1, motionStyleScale());
    if (motionAllowed()) {
      if (state.scene === 'shockwave') spawnShockwave(false);

      if (state.atmosphere === 'storm') spawnStormSplash();
      if (state.atmosphere === 'glass') spawnGlassDrop(true);
    }
  }
  state.beatFlash = Math.max(0, state.beatFlash - dt * 2.1);
  if (Math.abs(state.beatFlash - state.lastBeatVar) > .02) {
    state.lastBeatVar = state.beatFlash;
    document.documentElement.style.setProperty('--beat', state.beatFlash.toFixed(3));
  }
  // Per-song energy sampling powers the scene suggestion chip.
  if (state.playing && !state.energy.done) {
    state.energy.n += 1;
    state.energy.low += state.smoothedLow;
    state.energy.mid += state.smoothedMid;
    state.energy.high += state.smoothedHigh;
    if (audio.currentTime > 25) suggestSceneFromEnergy();
  }
  // Galaxy rotation is integrated with a smoothed speed so bass hits ease
  // the disc instead of kicking it.
  state.galaxySpeed += ((.35 + state.smoothedLow * 2.8) - state.galaxySpeed) * Math.min(1, dt * 4.5);
  state.galaxyAngle += state.galaxySpeed * dt;
  // 3D 相机呼吸：低频能量把镜头轻轻推近场景
  state.camZ += ((-state.smoothedLow * 130) - state.camZ) * Math.min(1, dt * 3);
  // 频谱隧道持续推进，速度随低频起伏
  state.tunnelShift += (60 + state.smoothedLow * 260) * dt * getTune('tunnel', 'speed') / 100;
  // 各 3D 场景的镜头 / 旋转积分（受微调面板控制）
  state.haloAngle += (.3 + state.smoothedMid * .5) * dt * getTune('halo', 'ringSpeed') / 100;
  state.cyberAngle += .14 * dt * getTune('cyber', 'cam') / 100;
  state.nebulaSpin += .07 * dt * getTune('nebula', 'drift') / 100;
  const coverScale = state.playing
    ? 1 + state.smoothedLow * .032 * intensity * Math.min(1.16, motionStyleScale())
    : .965;
  if (Math.abs(coverScale - state.coverScale) > .001) {
    state.coverScale = coverScale;
    $('#cover').style.setProperty('--cover-scale', coverScale.toFixed(4));
  }

  ctx.clearRect(0, 0, state.viewportWidth, state.viewportHeight);
  const cyberRendered = state.scene === 'cyber' && intensity > 0
    ? drawCyberGpu(now, intensity)
    : false;
  const architectureRendered = isArchitectureScene() && intensity > 0
    ? drawArchitectureGpu(now, intensity)
    : false;
  if (intensity > 0) {
    drawPulse(now, intensity);
    const cinematicRendered=drawCinematicScene(now,intensity);
    const nextVisible = state.scene==='basalt_ember'?basaltVisible:state.scene==='bamboo_dawn'?bambooVisible:window.NextScenes.supported(state.scene);
    const nextRendered = nextVisible
      && window.NextScenes.render(ctx,state.scene,nextSceneFrame(now,intensity));
    if(!cinematicRendered && !nextRendered) {
    if (['tidal', 'reeds'].includes(state.scene)) {
      const frame = expansionFrame(now, intensity, state.scene);
      window.LandscapeScenes.render(ctx, frame);
      for (let i = state.sceneBursts.length - 1; i >= 0; i--) if (now - state.sceneBursts[i].born > 4000) state.sceneBursts.splice(i, 1);
    }
    if (state.scene === 'aurora') drawAurora(now, intensity);
    if (state.scene === 'silk') drawSilk(now, intensity);
    if (state.scene === 'galaxy') drawGalaxy(now, intensity);
    if (state.scene === 'spectrum') drawSpectrumRing(now, intensity);
    if (state.scene === 'shockwave') drawShockwave(now, intensity);
    if (state.scene === 'prism') drawPrism(now, intensity);
    if (state.scene === 'ripple') drawRippleMirror(now, intensity);

    if (state.scene === 'lightsea') drawLightSea(now, intensity);
    if (state.scene === 'lunar') drawLunarTide(now, intensity);
    if (state.scene === 'gallery') drawObsidianGallery(now, intensity);
    if (isArchitectureScene() && !architectureRendered) drawObsidianGallery(now, intensity);
    if (state.scene === 'eclipse') drawVelvetEclipse(now, intensity);

    if (state.scene === 'halo') drawHalo(now, intensity);
    if (state.scene === 'cyber' && !cyberRendered) drawCyber(now, intensity);
    if (state.scene === 'nebula') drawNebula(now, intensity);
    if (state.scene === 'tunnel') drawTunnel(now, intensity);
    if (['orrery', 'singularity', 'argent', 'magnetar'].includes(state.scene)) {
      const sceneRenderer = state.scene === 'magnetar' ? window.OpticalScenes : window.AtelierScenes;
      sceneRenderer.render(ctx, state.scene, {
        now, width: state.viewportWidth, height: state.viewportHeight,
        quality: state.qualityLevel, intensity, reduced: !motionAllowed(),
        low: state.smoothedLow, mid: state.smoothedMid, high: state.smoothedHigh,
        pace: getTune(state.scene, 'pace') / 100,
        detail: getTune(state.scene, 'detail') / 100,
        glow: getTune(state.scene, 'glow') / 100, bursts: state.sceneBursts
      });
      for (let index = state.sceneBursts.length - 1; index >= 0; index--) {
        if (now - state.sceneBursts[index].born > 2400) state.sceneBursts.splice(index, 1);
      }
    }
    }
    if(cinematicRendered)for(let i=state.sceneBursts.length-1;i>=0;i--)if(now-state.sceneBursts[i].born>4000)state.sceneBursts.splice(i,1);
    const paintAir = !cinematicRendered && !nextRendered && !cyberRendered && !architectureRendered && state.scene !== 'tidal';
    window.SceneMaterials.finish(ctx, state.scene, state.viewportWidth, state.viewportHeight,
      intensity * (.62 + .38 * Math.min(1,state.glow / 100)), paintAir);
  }
  const ready=(!basaltVisible||window.NextScenes.basaltReady())&&(!bambooVisible||window.NextScenes.bambooReady());
  SceneTransitions.resume(motionAllowed(),ready,
    [canvas,...(cyberRendered?[cyberCanvas]:architectureRendered?[monolithCanvas]:[])]);
  window.ExperienceTools.frameEnd();
  updateRenderStats(now, expectedFps, !force && Boolean(measuredScene));
}

let nextSafeRects = [], nextSafeKey = '';
const nextSafeObserver = new ResizeObserver(() => { nextSafeKey = ''; });
for (const selector of ['#cover','#focusLyric','#miniLyric','.transport','#lyricStageBody']) {
  const node=$(selector);if(node)nextSafeObserver.observe(node);
}
function nextSceneFrame(now,intensity) {
  // UI geometry is cached, rather than queried per particle or animation frame.
  const layoutKey = [state.viewportWidth,state.viewportHeight,state.mode,state.focusHidden,state.lyricStage,state.activeView,state.lyricScaleImmersive,state.lyricScaleLite].join(':');
  if(layoutKey!==nextSafeKey) {
    nextSafeKey=layoutKey;nextSafeRects=[];
    const selectors = [];
    if (!state.focusHidden) selectors.push('#cover','.transport');
    if ($('#focusLyric').classList.contains('has-text')) selectors.push('#focusLyric');
    if (!state.focusHidden && $('#miniLyric').classList.contains('show')) selectors.push('#miniLyric');
    if (state.lyricStage) selectors.push('#lyricStageBody');
    for(const selector of selectors) {
      const node=$(selector);if(!node||!node.getClientRects().length)continue;
      const r=node.getBoundingClientRect();if(r.width>0&&r.height>0)nextSafeRects.push({x:r.x-10,y:r.y-6,right:r.right+10,bottom:r.bottom+6});
    }
  }
  const frame={now,width:state.viewportWidth,height:state.viewportHeight,intensity,quality:state.qualityLevel,
    effectsQuality:sceneEffectsLevel(),reduced:!motionAllowed(),features:state.visualFeatures,bursts:state.sceneBursts,safeRects:nextSafeRects};
  for(const def of TUNE_DEFS[state.scene]||[])frame[def.key]=getTune(state.scene,def.key)/100;
  if (state.scene === 'basalt_ember') {
    const scope='atm:cooling_scales';
    frame.density=state.atmosphere===scope.slice(4)
      ?frame.scales*getTune(scope,'density')/100*effectiveVisualDensity()/100:0;
    frame.speed=getTune(scope,'speed')/100;
    frame.size=getTune(scope,'size')/100;
  }
  if (state.scene === 'bamboo_dawn') {
    const scope='atm:bamboo_leaves';
    frame.density=state.atmosphere==='bamboo_leaves'?getTune(scope,'density')/100*effectiveVisualDensity()/100:0;
    frame.speed=getTune(scope,'speed')/100;
    frame.size=getTune(scope,'size')/100;
  }
  document.body.dataset.inkPaper = getTune('ink_wash','paper') > 50 ? 'night' : 'light';
  return frame;
}

function drawCinematicScene(now,intensity) {
  const scene=state.scene;if(scene!=='reeds'&&!window.SceneCinema?.supported(scene))return false;
  let pace=1,controls=[1,1,1,state.glow/100],detail=1;
  if(scene==='reeds') {
    pace=getTune('reeds','pace')/100;
    const frame=expansionFrame(now,intensity,scene);
    controls=[frame.heightScale??frame.reedHeight??1,frame.vegetation??1,frame.wind??1,frame.warmth??1];
  }
  else if(scene==='eclipse') {pace=getTune(scene,'drift')/100;controls=[1,getTune(scene,'corona')/100,getTune(scene,'veil')/100,state.glow/100];}
  else if(scene==='lightsea') {pace=getTune(scene,'flow')/100;controls=[getTune(scene,'depth')/100,getTune(scene,'layers')/100,1,state.glow/100];}
  else {pace=getTune(scene,'pace')/100;detail=getTune(scene,'detail')/100;controls=[1,detail,getTune(scene,'glow')/100,state.glow/100];}
  let impulse=0;
  for(const burst of state.sceneBursts.slice(-4))if(burst.scene===scene){const age=(now-burst.born)/1000;if(age>=0&&age<4)impulse=Math.max(impulse,(1-Math.exp(-age*10))*Math.exp(-age*1.7));}
  const tint=hexToRgb(THEMES[state.theme].accent);
  const input={now,width:state.viewportWidth,height:state.viewportHeight,intensity,quality:state.qualityLevel,reduced:!motionAllowed(),
    effectsQuality:sceneEffectsLevel(),low:state.smoothedLow,mid:state.smoothedMid,high:state.smoothedHigh,pace,controls,detail,impulse,bursts:state.sceneBursts,exposure:state.glow/100,accent:[tint.r/255,tint.g/255,tint.b/255]};
  return scene==='reeds'?window.ReedMeadow.render(ctx,input):window.SceneCinema.render(ctx,scene,input);
}

// Quadratic reconstruction stays inside the sampled control hull: no spline
// overshoot, no extra trigonometric samples, and continuous closed contours.
function traceSceneCurve(target, points, closed = false) {
  if (!points.length) return;
  if (points.some(point => !point)) {
    let run = [];
    for (const point of points) {
      if (point) run.push(point);
      else { traceSceneCurve(target, run); run = []; }
    }
    traceSceneCurve(target, run);
    return;
  }
  const first = points[0];
  const last = points[points.length - 1];
  if (closed && points.length > 2) {
    target.moveTo((last.x + first.x) * .5, (last.y + first.y) * .5);
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      const next = points[(i + 1) % points.length];
      target.quadraticCurveTo(p.x, p.y, (p.x + next.x) * .5, (p.y + next.y) * .5);
    }
    target.closePath();
  } else {
    target.moveTo(first.x, first.y);
    for (let i = 1; i < points.length - 1; i += 1) {
      const p = points[i];
      const next = points[i + 1];
      target.quadraticCurveTo(p.x, p.y, (p.x + next.x) * .5, (p.y + next.y) * .5);
    }
    if (points.length > 1) target.lineTo(last.x, last.y);
  }
}

function drawPrism(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const cx = w * .56;
  const cy = h * .43;
  const palette = THEMES[state.theme];
  const spin = now * .00011 * getTune('prism', 'spin') / 100;
  const count = Math.round(14 * getTune('prism', 'beams') / 100);
  const depth = getTune('prism', 'depth') / 100;
  const base = Math.min(w, h) * .12;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < count; index += 1) {
    const angle = spin + index / count * Math.PI * 2;
    const band = state.smoothedBands[index % state.smoothedBands.length];
    const radius = base * (1.2 + (index % 4) * .33) * depth;
    const x = cx + Math.cos(angle) * radius * 1.8;
    const y = cy + Math.sin(angle) * radius * .72;
    const size = 14 + band * 74 + (index % 3) * 8;
    const color = index % 3 === 0
      ? palette.highlight
      : index % 2 ? palette.accent : palette.accent2;
    ctx.save();
    ctx.translate(x, y);
    const rotation = -angle * .62 + spin;
    ctx.rotate(rotation);
    // Three differently lit facets share an internal apex, giving each
    // crystal volume rather than an unfilled triangular outline.
    const corners = [[0, -size], [size * .78, size * .62], [-size * .72, size * .48]];
    const apex = [size * .06, -size * .08];
    for (let face = 0; face < 3; face += 1) {
      const a = corners[face];
      const b = corners[(face + 1) % 3];
      ctx.beginPath();
      ctx.moveTo(apex[0], apex[1]);
      ctx.lineTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.closePath();
      const normal = [[-.6, -.7, .65], [.7, .2, .45], [-.35, .6, .45]][face];
      const light = window.SceneMaterials.lighting('prism', [normal[0]*Math.cos(rotation)-normal[1]*Math.sin(rotation), normal[0]*Math.sin(rotation)+normal[1]*Math.cos(rotation), normal[2]]);
      ctx.fillStyle = window.SceneMaterials.gradient(ctx, 'prism', face === 0 ? palette.highlight : color,
        0, 0, size, (.09 + band * .20) * (light.diffuse + light.fresnel * .24) * intensity, rotation);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(size * .78, size * .62);
    ctx.lineTo(-size * .72, size * .48);
    ctx.closePath();
    ctx.strokeStyle = rgba(color, (.045 + band * .2) * intensity);
    ctx.lineWidth = .7 + band * 1.7;
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.strokeStyle = rgba(color, (.012 + band * .055) * intensity);
    ctx.lineWidth = .5 + band;
    ctx.stroke();
  }
  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, base * 1.25);
  core.addColorStop(0, rgba(palette.highlight, (.11 + state.smoothedHigh * .3) * intensity));
  core.addColorStop(.35, rgba(palette.accent, (.08 + state.smoothedMid * .2) * intensity));
  core.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, base * 1.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawRippleMirror(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const cx = w * .57;
  const cy = h * .45;
  const palette = THEMES[state.theme];
  const flow = getTune('ripple', 'flow') / 100;
  const ringCount = Math.max(5, Math.round(12 * getTune('ripple', 'rings') / 100));
  const depth = getTune('ripple', 'depth') / 100;
  const maxRadius = Math.min(w, h) * .52 * depth;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const water = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxRadius);
  water.addColorStop(0, rgba(palette.accent, (.07 + state.smoothedLow * .16) * intensity));
  water.addColorStop(.48, rgba(palette.accent2, .035 * intensity));
  water.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, w, h);
  for (let index = 0; index < ringCount; index += 1) {
    const phase = ((now * .00012 * flow + index / ringCount) % 1);
    const radius = 16 + phase * maxRadius;
    const fade = Math.sin(phase * Math.PI);
    const band = state.smoothedBands[index % state.smoothedBands.length];
    ctx.beginPath();
    ctx.ellipse(
      cx + Math.sin(now * .00019 + index) * state.smoothedMid * 28,
      cy + Math.cos(now * .00015 + index) * state.smoothedLow * 12,
      radius * (1 + band * .12),
      radius * (.29 + depth * .12),
      -.08 + Math.sin(now * .00008 + index) * .035,
      0,
      Math.PI * 2
    );
    ctx.strokeStyle = rgba(index % 2 ? palette.accent2 : palette.accent, fade * (.035 + band * .19) * intensity);
    // Reuse the analytic ellipse as a low broad shoulder beneath its crest.
    ctx.lineWidth = 3 + phase * 3.5 + band * 2;
    window.SceneMaterials.stroke(ctx, 'ripple', null, palette.accent, cx, cy, radius,
      ctx.lineWidth + 2, fade * .12 * intensity);
    ctx.globalAlpha = .18;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = .6 + band * 2.2;
    ctx.stroke();
  }
  drawSceneBursts('ripple', now, intensity, palette);
  ctx.restore();
}

function drawLightSea(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const layerTune = getTune('lightsea', 'layers') / 100;
  const flow = getTune('lightsea', 'flow') / 100;
  const depth = getTune('lightsea', 'depth') / 100;
  const layers = Math.max(10, Math.round((state.qualityLevel === 0 ? 14 : state.qualityLevel === 1 ? 20 : 26) * layerTune));
  const step = state.qualityLevel === 0 ? 24 : state.qualityLevel === 1 ? 16 : 12;
  const time = AtelierScenes.timeFor('lightsea', now, flow, !motionAllowed()) * .1;
  const cameraDrift = Math.sin(now * .000037) * w * .012 - state.parallaxX * w * .022;
  ctx.save();
  const glow = ctx.createLinearGradient(0, 0, 0, h);
  glow.addColorStop(0, 'rgba(2,4,12,.28)');
  glow.addColorStop(.28, rgba(mixHex(palette.accent2, '#0b1223', .78), .14 * intensity));
  glow.addColorStop(.48, rgba(mixHex(palette.accent, '#15223a', .72), .23 * intensity));
  glow.addColorStop(1, 'rgba(2,3,10,.86)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  // A restrained, asymmetrical horizon bloom adds depth without turning the
  // whole scene into a flat neon wash.
  const horizonX = w * (.46 + Math.sin(now * .000021) * .025 - state.parallaxX * .016);
  const horizon = ctx.createRadialGradient(horizonX, h * .4, 0, horizonX, h * .4, w * .42);
  horizon.addColorStop(0, rgba(mixHex(palette.accent, '#9bb5df', .5), (.072 + state.smoothedMid * .045) * intensity));
  horizon.addColorStop(.38, rgba(palette.accent2, .028 * intensity));
  horizon.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = horizon;
  ctx.fillRect(0, h * .16, w, h * .5);

  const waterBody = ctx.createLinearGradient(0, h * .33, 0, h);
  waterBody.addColorStop(0, rgba(mixHex(palette.accent2, '#111b30', .68), .052 * intensity));
  waterBody.addColorStop(.42, rgba(mixHex(palette.accent, '#15223a', .72), .115 * intensity));
  waterBody.addColorStop(1, 'rgba(1,2,7,.3)');
  ctx.fillStyle = waterBody;
  ctx.fillRect(0, h * .32, w, h * .68);

  ctx.globalCompositeOperation = 'screen';
  for (let layer = 0; layer < layers; layer += 1) {
    const p = layer / Math.max(1, layers - 1);
    const perspective = Math.pow(p, 1.82);
    const baseY = h * (.36 + perspective * .62);
    const rowSeed = hash(layer * 17.31);
    const amplitude = (1.4 + perspective * 31) * depth * (1 + state.smoothedLow * (.22 + perspective * .5));
    const primaryFrequency = .0042 + perspective * .011 + rowSeed * .0018;
    const rowPhase = layer * (.43 + rowSeed * .19);
    ctx.beginPath();
    const wavePoints = [];
    for (let x = -step * 2; x <= w + step * 2; x += step) {
      const normalizedX = Math.max(0, Math.min(.999, (x - cameraDrift) / Math.max(1, w)));
      const bandPosition = normalizedX * 7;
      const bandIndex = Math.floor(bandPosition);
      const bandBlend = bandPosition - bandIndex;
      const spectrum = (state.smoothedBands[bandIndex] || 0) * (1 - bandBlend)
        + (state.smoothedBands[Math.min(7, bandIndex + 1)] || 0) * bandBlend;
      const worldX = x + cameraDrift * (.25 + perspective * .75);
      // Three incommensurate waves prevent the repeating "equalizer line"
      // look while staying deterministic and cheap enough for ECO mode.
      const broad = Math.sin(worldX * primaryFrequency + time * (1.02 + rowSeed * .24) + rowPhase);
      const cross = Math.sin(worldX * primaryFrequency * 1.83 - time * .71 + layer * 1.17);
      const capillary = Math.cos(worldX * (primaryFrequency * 3.37) + time * 1.46 + rowSeed * 8.4);
      const y = baseY
        + broad * amplitude
        + cross * amplitude * .28
        + capillary * amplitude * (.045 + perspective * .075)
        - spectrum * (2.5 + perspective * 21) * (1 + rowSeed * .22);
      wavePoints.push({ x, y });
    }
    const color = layer % 5
      ? mixHex(palette.accent, '#a8bee3', .4 + rowSeed * .18)
      : mixHex(palette.accent2, '#d2ddf0', .38);
    const crest = .046 + perspective * .115 + state.smoothedMid * (.03 + perspective * .055);
    // Paint water sheets from the horizon towards the viewer. Opaque troughs
    // occlude distant crests and coherent normals define broad reflections.
    ctx.globalCompositeOperation='source-over';
    const gap=h*.62*(Math.pow(Math.min(1,(layer+1)/Math.max(1,layers-1)),1.82)-perspective)+amplitude*.45+3;
    traceSceneCurve(ctx,wavePoints);
    for(let i=wavePoints.length-1;i>=0;i--)ctx.lineTo(wavePoints[i].x,wavePoints[i].y+gap);
    ctx.closePath();
    const sheet=ctx.createLinearGradient(0,baseY-amplitude,0,baseY+gap+amplitude);
    sheet.addColorStop(0,rgba(mixHex(color,'#0c1725',.78),(.48+perspective*.23)*intensity));
    sheet.addColorStop(.5,rgba(mixHex(color,'#12273a',.74),(.36+perspective*.22)*intensity));
    sheet.addColorStop(1,rgba('#040914',.77*intensity));
    ctx.fillStyle=sheet;ctx.fill();
    ctx.globalCompositeOperation='screen';
    traceSceneCurve(ctx,wavePoints);
    // Reuse the same sampled path for a broad soft shoulder and a crisp crest:
    // visibility improves without adding any wave-field sampling work.
    if (layer % 2 === 0 || p > .58) {
      window.SceneMaterials.stroke(ctx, 'lightsea', null, color, horizonX, baseY,
        w * .55, 3 + perspective * 6, (.07 + perspective * .1) * intensity);
      ctx.strokeStyle = rgba(color, (.018 + perspective * .052 + state.smoothedMid * .018) * intensity);
      ctx.lineWidth = 1.5 + perspective * 4.8;
      ctx.stroke();
    }
    if (state.qualityLevel > 0 && layer % 5 === 0) {
      ctx.save();
      ctx.shadowBlur = 7 + perspective * 10;
      ctx.shadowColor = rgba(color, (.28 + perspective * .2) * intensity);
      ctx.strokeStyle = rgba(color, (.065 + perspective * .1) * intensity);
      ctx.lineWidth = .65 + perspective * 1.3;
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = rgba(color, crest * intensity);
    ctx.lineWidth = .42 + perspective * 1.48;
    ctx.stroke();

    // Near rows receive sparse broken specular strokes. They follow a
    // different phase, so the highlights drift over the water instead of
    // being permanently attached to the wireframe.
    if (p > .28 && (layer + Math.floor(now * .00008 * flow)) % 2 === 0) {
      const glintY = baseY
        + Math.sin((horizonX + layer * 29) * primaryFrequency + time * .92 + rowPhase) * amplitude;
      const glintWidth = w * (.018 + perspective * .045) * (1 + state.smoothedHigh * .45);
      const glintX = ((horizonX + rowSeed * w * .36 + Math.sin(time * .47 + layer) * w * .08) % (w + glintWidth)) - glintWidth;
      const glint = ctx.createLinearGradient(glintX, 0, glintX + glintWidth, 0);
      glint.addColorStop(0, 'rgba(0,0,0,0)');
      glint.addColorStop(.48, rgba(mixHex(palette.highlight, '#d8e3f5', .48), (.055 + state.smoothedHigh * .075) * (.45 + perspective * .55) * intensity));
      glint.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.moveTo(glintX, glintY);
      ctx.quadraticCurveTo(glintX + glintWidth * .5, glintY - perspective * 2.4, glintX + glintWidth, glintY);
      ctx.strokeStyle = glint;
      ctx.lineWidth = .6 + perspective * 1.15;
      ctx.stroke();
    }
  }

  // Broken reflection shelves introduce readable water surface between the
  // long contours. They are cheap, short strokes rather than another sampled
  // wave mesh.
  const shelfCount = state.qualityLevel === 0 ? 8 : state.qualityLevel === 1 ? 14 : 18;
  for (let shelf = 0; shelf < shelfCount; shelf += 1) {
    const shelfDepth = hash(shelf * 5.73 + 1);
    const y = h * (.38 + Math.pow(shelfDepth, 1.55) * .58);
    const centerX = hash(shelf * 12.17 + 4) * w;
    const width = w * (.018 + shelfDepth * .055) * (.55 + hash(shelf * 8.3));
    const drift = Math.sin(time * (.4 + shelfDepth * .3) + shelf * 1.4) * width * .24;
    const reflection = ctx.createLinearGradient(centerX - width, 0, centerX + width, 0);
    reflection.addColorStop(0, 'rgba(0,0,0,0)');
    reflection.addColorStop(.46, rgba(
      mixHex(palette.highlight, '#b9d0eb', .5),
      (.075 + shelfDepth * .14 + state.smoothedHigh * .05) * intensity
    ));
    reflection.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(centerX - width + drift, y);
    ctx.quadraticCurveTo(centerX + drift, y - .6 - shelfDepth * 1.8, centerX + width + drift, y);
    ctx.strokeStyle = reflection;
    ctx.lineWidth = .6 + shelfDepth * 1.35;
    ctx.stroke();
  }

  const horizonGlow = ctx.createLinearGradient(0, h * .25, 0, h * .5);
  horizonGlow.addColorStop(0, 'rgba(0,0,0,0)');
  horizonGlow.addColorStop(.52, rgba(mixHex(palette.accent, '#a9bee2', .4), (.042 + state.smoothedMid * .04) * intensity));
  horizonGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, h * .18, w, h * .36);

  // Sparse sea-spray motes sit at different depths. They are simple circles,
  // with no per-particle gradients, and scale down with the ECO profile.
  const sprayCount = state.qualityLevel === 0 ? 10 : state.qualityLevel === 1 ? 18 : 26;
  for (let mote = 0; mote < sprayCount; mote += 1) {
    const moteDepth = hash(mote * 7.37 + 2);
    const driftX = Math.sin(time * (.32 + moteDepth * .4) + mote * 1.9) * (4 + moteDepth * 18);
    const x = (hash(mote * 13.13) * w + driftX + w) % w;
    const y = h * (.39 + Math.pow(hash(mote * 5.21 + 4), 1.25) * .5)
      + Math.sin(time * .8 + mote * 2.3) * (2 + moteDepth * 5);
    const sparkle = .45 + .55 * (.5 + .5 * Math.sin(time * (1.3 + moteDepth) + mote * 2.6));
    ctx.fillStyle = rgba(
      mixHex(palette.highlight, '#cbdcf4', .46),
      (.028 + moteDepth * .078) * sparkle * intensity
    );
    ctx.beginPath();
    ctx.arc(x, y, .32 + moteDepth * .85, 0, Math.PI * 2);
    ctx.fill();
  }
  drawSceneBursts('lightsea', now, intensity, palette);
  ctx.restore();
}

function drawLunarTide(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const tide = getTune('lunar', 'tide') / 100;
  const cloudTune = getTune('lunar', 'cloud') / 100;
  const moonTune = getTune('lunar', 'moon') / 100;
  const moonX = w * (.68 - state.parallaxX * .024);
  const moonY = h * (.24 - state.parallaxY * .018);
  const radius = Math.min(w, h) * .074;
  const time = now * .0001;
  const eco = state.qualityLevel === 0;
  ctx.save();
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, 'rgba(1,3,11,.96)');
  sky.addColorStop(.48, rgba(mixHex(palette.accent, '#07101c', .9), .46));
  sky.addColorStop(.62, rgba(mixHex(palette.accent2, '#0a1420', .9), .28));
  sky.addColorStop(1, 'rgba(1,3,8,.96)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const skyBloom = ctx.createRadialGradient(moonX, moonY * 1.15, 0, moonX, moonY * 1.15, w * .48);
  skyBloom.addColorStop(0, rgba('#7088aa', .035 * intensity * moonTune));
  skyBloom.addColorStop(.42, rgba(palette.accent, .012 * intensity));
  skyBloom.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = skyBloom;
  ctx.fillRect(0, 0, w, h * .62);

  // A sparse deep star field gives scale. Each star has a different slow
  // envelope, avoiding a synchronized decorative twinkle.
  const starCount = eco ? 24 : state.qualityLevel === 1 ? 42 : 58;
  ctx.globalCompositeOperation = 'screen';
  for (let star = 0; star < starCount; star += 1) {
    const sx = hash(star * 17.71) * w;
    const sy = hash(star * 8.93 + 4.1) * h * .52;
    if (Math.hypot(sx - moonX, sy - moonY) < radius * 1.22) continue;
    const near = hash(star * 3.17);
    const twinkle = .38 + .62 * (.5 + .5 * Math.sin(time * (.65 + near * .7) + star * 2.41));
    const size = .25 + near * (eco ? .65 : .95);
    ctx.fillStyle = rgba(mixHex('#dce6f5', palette.highlight, .2), (.025 + near * .09) * twinkle * intensity);
    ctx.beginPath();
    ctx.arc(sx, sy, size, 0, Math.PI * 2);
    ctx.fill();
  }

  const lunarGlow = ctx.createRadialGradient(moonX, moonY, radius * .18, moonX, moonY, radius * 5.2);
  lunarGlow.addColorStop(0, rgba('#dce7f4', .24 * intensity * moonTune));
  lunarGlow.addColorStop(.18, rgba('#8fa6c9', .075 * intensity));
  lunarGlow.addColorStop(.5, rgba(palette.accent, .022 * intensity));
  lunarGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = lunarGlow;
  ctx.fillRect(moonX - radius * 5.4, moonY - radius * 5.4, radius * 10.8, radius * 10.8);

  ctx.globalCompositeOperation = 'source-over';
  const moon = ctx.createRadialGradient(
    moonX - radius * .34,
    moonY - radius * .38,
    radius * .06,
    moonX,
    moonY,
    radius * 1.04
  );
  moon.addColorStop(0, rgba('#eef1ef', .9 * intensity * moonTune));
  moon.addColorStop(.34, rgba('#d7dcdd', .88 * intensity * moonTune));
  moon.addColorStop(.68, rgba('#a9b3bc', .79 * intensity * moonTune));
  moon.addColorStop(.9, rgba('#687786', .67 * intensity * moonTune));
  moon.addColorStop(1, rgba('#344253', .58 * intensity));
  ctx.fillStyle = moon;
  ctx.beginPath();
  ctx.arc(moonX, moonY, radius, 0, Math.PI * 2);
  ctx.fill();

  // Irregular maria, crater bowls and limb falloff are clipped to the disc.
  // All geometry is deterministic, so the surface feels natural without
  // temporal texture noise or image allocations.
  ctx.save();
  ctx.beginPath();
  ctx.arc(moonX, moonY, radius * .992, 0, Math.PI * 2);
  ctx.clip();
  ctx.globalCompositeOperation = 'multiply';
  const mariaCount = eco ? 9 : 15;
  for (let patch = 0; patch < mariaCount; patch += 1) {
    const angle = hash(patch * 8.2) * Math.PI * 2;
    const distance = Math.sqrt(hash(patch * 4.7 + .8)) * radius * .63;
    const patchRadius = radius * (.045 + hash(patch * 5.19 + 2) * .14);
    const squash = .48 + hash(patch * 6.3) * .42;
    const cx = moonX + Math.cos(angle) * distance;
    const cy = moonY + Math.sin(angle) * distance;
    const vertices = eco ? 8 : 12;
    const outline = [];
    ctx.beginPath();
    for (let vertex = 0; vertex < vertices; vertex += 1) {
      const vertexAngle = vertex / vertices * Math.PI * 2;
      const edgeNoise = .7 + hash(patch * 31.1 + vertex * 7.7) * .38;
      const rotation = angle + hash(patch * 9.7);
      const localX = Math.cos(vertexAngle) * patchRadius * edgeNoise;
      const localY = Math.sin(vertexAngle) * patchRadius * squash * edgeNoise;
      const px = cx + localX * Math.cos(rotation) - localY * Math.sin(rotation);
      const py = cy + localX * Math.sin(rotation) + localY * Math.cos(rotation);
      outline.push({ x: px, y: py });
    }
    traceSceneCurve(ctx, outline, true);
    ctx.fillStyle = `rgba(40,52,64,${.045 + hash(patch * 2.2) * .085})`;
    ctx.fill();
  }

  const craterCount = eco ? 7 : 12;
  for (let crater = 0; crater < craterCount; crater += 1) {
    const angle = hash(crater * 12.9 + 3) * Math.PI * 2;
    const distance = Math.sqrt(hash(crater * 5.7 + 2)) * radius * .71;
    const craterRadius = radius * (.012 + hash(crater * 7.8) * .029);
    const cx = moonX + Math.cos(angle) * distance;
    const cy = moonY + Math.sin(angle) * distance;
    // Tangential crater rims compress toward the spherical limb.
    const tilt = angle + Math.PI * .5;
    const foreshortening = Math.sqrt(Math.max(.12, 1 - (distance / radius) ** 2));
    ctx.beginPath();
    ctx.ellipse(cx, cy, craterRadius, craterRadius * foreshortening, tilt, 0, Math.PI * 2);
    const moonNormal = [(cx-moonX)/radius,(cy-moonY)/radius,foreshortening];
    const craterLight = window.SceneMaterials.lighting('lunar', moonNormal);
    ctx.fillStyle = `rgba(31,43,53,${(.07 + hash(crater * 4.4) * .07) * (1.2-craterLight.diffuse*.35)})`;
    ctx.fill();
    ctx.globalCompositeOperation = 'screen';
    ctx.beginPath();
    ctx.ellipse(cx - craterRadius * .12, cy - craterRadius * .16, craterRadius * .92, craterRadius * foreshortening * .92, tilt, Math.PI * 1.04, Math.PI * 1.68);
    ctx.strokeStyle = `rgba(239,242,239,${.035 + hash(crater * 4.4) * .045})`;
    ctx.lineWidth = .3 + craterRadius * .08;
    ctx.stroke();
    ctx.globalCompositeOperation = 'multiply';
  }

  // Fine mineral mottling is deliberately tiny and dark; it breaks the clean
  // vector surface without reading as another set of cartoon craters.
  const grainCount = eco ? 15 : 28;
  for (let grain = 0; grain < grainCount; grain += 1) {
    const angle = hash(grain * 3.93 + 6) * Math.PI * 2;
    const distance = Math.sqrt(hash(grain * 8.17 + 1)) * radius * .86;
    const size = radius * (.003 + hash(grain * 11.2) * .008);
    ctx.fillStyle = `rgba(41,53,62,${.02 + hash(grain * 5.6) * .04})`;
    ctx.beginPath();
    ctx.arc(moonX + Math.cos(angle) * distance, moonY + Math.sin(angle) * distance, size, 0, Math.PI * 2);
    ctx.fill();
  }

  // Directional falloff at the lower-right limb gives the disc true volume.
  ctx.globalCompositeOperation = 'source-over';
  const limbShade = ctx.createRadialGradient(
    moonX - radius * .3,
    moonY - radius * .34,
    radius * .28,
    moonX - radius * .05,
    moonY - radius * .03,
    radius * 1.18
  );
  limbShade.addColorStop(0, 'rgba(20,29,39,0)');
  limbShade.addColorStop(.56, 'rgba(20,29,39,.025)');
  limbShade.addColorStop(.82, 'rgba(20,29,39,.17)');
  limbShade.addColorStop(1, 'rgba(13,21,31,.46)');
  ctx.fillStyle = limbShade;
  ctx.fillRect(moonX - radius, moonY - radius, radius * 2, radius * 2);

  ctx.globalCompositeOperation = 'screen';
  const surfaceLight = ctx.createRadialGradient(
    moonX - radius * .38,
    moonY - radius * .42,
    0,
    moonX - radius * .32,
    moonY - radius * .36,
    radius * .72
  );
  surfaceLight.addColorStop(0, rgba('#ffffff', .12 * intensity * moonTune));
  surfaceLight.addColorStop(.4, rgba('#e8edf0', .045 * intensity * moonTune));
  surfaceLight.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = surfaceLight;
  ctx.fillRect(moonX - radius, moonY - radius, radius * 1.5, radius * 1.5);
  ctx.restore();

  ctx.globalCompositeOperation = 'screen';
  ctx.beginPath();
  ctx.arc(moonX, moonY, radius * 1.005, Math.PI * .92, Math.PI * 1.82);
  ctx.strokeStyle = rgba('#edf2f5', .12 * intensity * moonTune);
  ctx.lineWidth = .65;
  ctx.stroke();

  ctx.globalCompositeOperation = 'source-over';
  // Cloud banks combine three scales and independent parallax speeds. They
  // cross the moon naturally without repeating as identical ribbons.
  const cloudLayers = eco ? 3 : 5;
  for (let layer = 0; layer < cloudLayers; layer += 1) {
    const depth = (layer + 1) / cloudLayers;
    const seed = hash(layer * 9.41 + 2);
    const y = h * (.16 + depth * .31) + Math.sin(time * (.18 + depth * .12) + layer) * (4 + depth * 7);
    const drift = time * w * (.014 + depth * .01) * cloudTune;
    const xStep = eco ? w * .13 : w * .09;
    ctx.beginPath();
    for (let x = -w * .18; x <= w * 1.18; x += xStep) {
      const worldX = x - drift;
      const upper = y
        + Math.sin(worldX * (.0062 + seed * .002) + layer * 2.11) * (7 + depth * 8)
        + Math.sin(worldX * .0147 - layer * 1.3) * (2 + depth * 4);
      if (x === -w * .18) ctx.moveTo(x, upper);
      else ctx.lineTo(x, upper);
    }
    for (let x = w * 1.18; x >= -w * .18; x -= xStep) {
      const worldX = x - drift * .72;
      const lower = y + h * (.025 + depth * .025)
        + Math.sin(worldX * .0041 + layer * 1.67) * (5 + depth * 6);
      ctx.lineTo(x, lower);
    }
    ctx.closePath();
    const cloud = ctx.createLinearGradient(0, y - h * .035, 0, y + h * .07);
    cloud.addColorStop(0, 'rgba(0,0,0,0)');
    cloud.addColorStop(.38, rgba(mixHex('#657181', palette.accent, .1), (.012 + depth * .022) * intensity * cloudTune));
    cloud.addColorStop(.68, rgba('#293442', (.008 + depth * .012) * intensity * cloudTune));
    cloud.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cloud;
    ctx.fill();
  }

  const horizon = h * .57;
  ctx.globalCompositeOperation = 'source-over';
  const seaBody = ctx.createLinearGradient(0, horizon, 0, h);
  seaBody.addColorStop(0, rgba(mixHex('#0a1523', palette.accent2, .08), .68));
  seaBody.addColorStop(.32, rgba(mixHex('#07111d', palette.accent, .05), .78));
  seaBody.addColorStop(1, 'rgba(1,4,9,.94)');
  ctx.fillStyle = seaBody;
  ctx.fillRect(0, horizon, w, h - horizon);

  const silverHorizon = ctx.createLinearGradient(0, 0, w, 0);
  silverHorizon.addColorStop(0, 'rgba(0,0,0,0)');
  silverHorizon.addColorStop(.5, rgba('#8299b8', .045 * intensity));
  silverHorizon.addColorStop(.68, rgba('#c4d2e3', .09 * intensity * moonTune));
  silverHorizon.addColorStop(.86, rgba('#7890ae', .03 * intensity));
  silverHorizon.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = silverHorizon;
  ctx.fillRect(0, horizon - 1, w, 2);

  ctx.globalCompositeOperation = 'screen';
  const seaLines = eco ? 14 : state.qualityLevel === 1 ? 21 : 27;
  const seaStep = eco ? 24 : 16;
  for (let line = 0; line < seaLines; line += 1) {
    const p = line / Math.max(1, seaLines - 1);
    const perspective = Math.pow(p, 1.68);
    const y = horizon + perspective * h * .43;
    const band = state.smoothedBands[line % 8];
    const seed = hash(line * 6.73);
    const amplitude = (1.1 + perspective * 15.5) * tide * (1 + band * .28);
    ctx.beginPath();
    const seaOutline = [];
    for (let x = -seaStep; x <= w + seaStep; x += seaStep) {
      const wave = Math.sin(x * (.006 + perspective * .011) + time * (.82 + seed * .3) + line * .61) * amplitude
        + Math.sin(x * (.014 + perspective * .014) - time * .63 + line * 1.43) * amplitude * .25
        + Math.cos(x * .0031 + time * .28 + seed * 8) * amplitude * .16;
      seaOutline.push({ x, y: y + wave });
    }
    traceSceneCurve(ctx, seaOutline);
    const waveColor = mixHex(palette.accent, '#aebfd7', .55 + seed * .14);
    if (line % 3 === 0 || p > .72) {
      ctx.strokeStyle = rgba(waveColor, (.012 + perspective * .034 + band * .01) * intensity);
      ctx.lineWidth = 1.3 + perspective * 3.9;
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(waveColor, (.029 + perspective * .088 + band * .03) * intensity);
    ctx.lineWidth = .46 + perspective * 1.42;
    ctx.stroke();
  }

  // Broken moon path on the water: short, irregular reflections become wider
  // toward the viewer and never form a single synthetic vertical beam.
  const reflectionRows = eco ? 9 : 15;
  for (let row = 0; row < reflectionRows; row += 1) {
    const p = (row + 1) / reflectionRows;
    const y = horizon + Math.pow(p, 1.55) * h * .39;
    const seed = hash(row * 11.2 + 4.7);
    const spread = w * (.012 + p * .095);
    const segmentWidth = spread * (.34 + seed * .36);
    const x = moonX + (seed - .5) * spread * 1.3 + Math.sin(time * .7 + row) * spread * .12;
    const shimmer = .45 + .55 * (.5 + .5 * Math.sin(time * (1.8 + seed) + row * 2.3));
    const reflection = ctx.createLinearGradient(x - segmentWidth, 0, x + segmentWidth, 0);
    reflection.addColorStop(0, 'rgba(0,0,0,0)');
    reflection.addColorStop(.5, rgba('#e4ebf2', (.072 + p * .18) * shimmer * intensity * moonTune));
    reflection.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(x - segmentWidth, y);
    ctx.quadraticCurveTo(x, y - 1.2 - p * 2.6, x + segmentWidth, y);
    ctx.strokeStyle = reflection;
    ctx.globalAlpha = .32;
    ctx.lineWidth = 2.4 + p * 3.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = .7 + p * 2;
    ctx.stroke();
  }
  drawSceneBursts('lunar', now, intensity, palette);
  ctx.restore();
}

function drawObsidianGallery(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const depthTune = getTune('gallery', 'depth') / 100;
  const pace = getTune('gallery', 'pace') / 100;
  const lightTune = getTune('gallery', 'light') / 100;
  const vx = w * (.58 - state.parallaxX * .02);
  const vy = h * (.43 - state.parallaxY * .015);
  const cycle = (now * .000045 * pace) % 1;
  ctx.save();
  const background = ctx.createLinearGradient(0, 0, 0, h);
  background.addColorStop(0, 'rgba(2,3,6,.98)');
  background.addColorStop(.55, rgba(mixHex(palette.accent2, '#05070b', .94), .52));
  background.addColorStop(1, 'rgba(0,1,3,.99)');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'screen';
  const portal = ctx.createRadialGradient(vx, vy, 0, vx, vy, Math.min(w, h) * .32);
  portal.addColorStop(0, rgba(palette.accent, (.075 + state.smoothedMid * .12) * intensity * lightTune));
  portal.addColorStop(.34, rgba(palette.accent2, .026 * intensity * lightTune));
  portal.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = portal;
  ctx.fillRect(vx - w * .36, vy - h * .36, w * .72, h * .72);
  const frameCount = state.qualityLevel === 0 ? 10 : 15;
  for (let frame = frameCount - 1; frame >= 0; frame -= 1) {
    const z = ((frame / frameCount + cycle) % 1);
    const scale = .035 + Math.pow(z, 2.25) * 1.2 * depthTune;
    const frameW = w * scale;
    const frameH = h * scale * .74;
    const alpha = Math.sin(z * Math.PI) * (.025 + state.smoothedMid * .045) * lightTune * intensity;
    const frameColor = frame % 4 ? palette.accent : palette.accent2;
    const inset = Math.max(1, Math.min(frameW, frameH) * .014);
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = window.SceneMaterials.gradient(ctx, 'gallery', frameColor, vx, vy, Math.max(frameW,frameH), Math.min(.7, alpha * 3.8));
    ctx.beginPath();
    ctx.rect(vx - frameW * .5, vy - frameH * .5, frameW, frameH);
    ctx.rect(vx - frameW * .5 + inset, vy - frameH * .5 + inset, Math.max(0, frameW - inset * 2), Math.max(0, frameH - inset * 2));
    ctx.fill('evenodd');
    ctx.globalCompositeOperation = 'screen';
    ctx.strokeStyle = rgba(palette.highlight, alpha * .42);
    ctx.lineWidth = .6;
    ctx.strokeRect(vx - frameW * .5 + inset, vy - frameH * .5 + inset, Math.max(0, frameW - inset * 2), Math.max(0, frameH - inset * 2));
    if (frame % 2 === 0 && state.qualityLevel > 0) {
      ctx.strokeStyle = rgba(frameColor, alpha * .28);
      ctx.lineWidth = 3.2 + z * 5.2;
      ctx.strokeRect(vx - frameW * .5, vy - frameH * .5, frameW, frameH);
    }
    ctx.strokeStyle = rgba(frameColor, alpha * 1.35);
    ctx.lineWidth = .5 + z * 1.55;
    ctx.strokeRect(vx - frameW * .5, vy - frameH * .5, frameW, frameH);
  }
  const architecturalLines = [
    [0, 0, vx, vy], [w, 0, vx, vy], [0, h, vx, vy], [w, h, vx, vy],
    [w * .18, 0, vx, vy], [w * .82, 0, vx, vy]
  ];
  for (const [x1, y1, x2, y2] of architecturalLines) {
    const line = ctx.createLinearGradient(x1, y1, x2, y2);
    line.addColorStop(0, 'rgba(0,0,0,0)');
    line.addColorStop(1, rgba(palette.accent, .055 * intensity * lightTune));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = line;
    ctx.lineWidth = .7;
    ctx.stroke();
  }
  const floorHorizon = h * .58;
  const floorFade = ctx.createLinearGradient(0, floorHorizon, 0, h);
  floorFade.addColorStop(0, rgba(palette.accent2, .025 * intensity * lightTune));
  floorFade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.strokeStyle = floorFade;
  ctx.lineWidth = .6;
  for (let rail = -3; rail <= 3; rail += 1) {
    ctx.beginPath();
    ctx.moveTo(vx + rail * 5, vy);
    ctx.lineTo(vx + rail * w * .17, h);
    ctx.stroke();
  }
  // Restrained floor reflection gives polish without a full-screen flare.
  const floorLight = ctx.createRadialGradient(vx, h * .76, 0, vx, h * .76, w * .32);
  floorLight.addColorStop(0, rgba(palette.accent, (.03 + state.smoothedLow * .035) * intensity));
  floorLight.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = floorLight;
  ctx.fillRect(0, h * .5, w, h * .5);
  drawSceneBursts('gallery', now, intensity, palette);
  ctx.restore();
}

function drawVelvetEclipse(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const drift = getTune('eclipse', 'drift') / 100;
  const coronaTune = getTune('eclipse', 'corona') / 100;
  const veilTune = getTune('eclipse', 'veil') / 100;
  const time = AtelierScenes.timeFor('eclipse', now, Math.max(.05, drift), !motionAllowed()) * .075;
  const eco = state.qualityLevel === 0;
  const cx = w * .69 + Math.sin(time * .37) * w * .012 * drift;
  const cy = h * .285 + Math.cos(time * .29) * h * .009 * drift;
  const radius = Math.min(w, h) * (.09 + state.smoothedLow * .008);
  const horizon = h * .635;

  ctx.save();
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, 'rgba(3,3,8,.99)');
  sky.addColorStop(.46, rgba(mixHex(palette.accent2, '#080711', .84), .46 * veilTune));
  sky.addColorStop(.69, rgba(mixHex(palette.accent, '#100a14', .91), .22 * veilTune));
  sky.addColorStop(1, 'rgba(2,2,5,.99)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Sparse, deterministic stars keep the field cinematic rather than decorative.
  const starCount = eco ? 24 : state.qualityLevel === 1 ? 42 : 58;
  ctx.globalCompositeOperation = 'screen';
  for (let star = 0; star < starCount; star += 1) {
    const sx = hash(star * 17.31 + 1.7) * w;
    const sy = hash(star * 8.91 + 5.4) * horizon * .92;
    if (Math.hypot(sx - cx, sy - cy) < radius * 1.45) continue;
    const depth = hash(star * 3.77 + .4);
    const shimmer = .54 + .46 * Math.sin(time * (.7 + depth * .8) + star * 2.13);
    ctx.fillStyle = rgba(
      mixHex(palette.highlight, '#b7c5dc', .44),
      (.024 + depth * .075 + state.smoothedHigh * .06) * shimmer * intensity
    );
    ctx.beginPath();
    ctx.arc(sx, sy, .28 + depth * .68, 0, Math.PI * 2);
    ctx.fill();
  }

  // A wide dim corona is split into several optical falloffs, avoiding a neon disc.
  const corona = ctx.createRadialGradient(cx, cy, radius * .72, cx, cy, radius * 5.6);
  corona.addColorStop(0, rgba(palette.highlight, (.13 + state.smoothedMid * .13) * intensity * coronaTune));
  corona.addColorStop(.1, rgba(palette.accent, (.095 + state.smoothedLow * .07) * intensity * coronaTune));
  corona.addColorStop(.28, rgba(palette.accent2, .036 * intensity * coronaTune));
  corona.addColorStop(.62, rgba(palette.accent, .008 * intensity));
  corona.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = corona;
  ctx.fillRect(cx - radius * 5.8, cy - radius * 5.8, radius * 11.6, radius * 11.6);

  // Fine orbital traces carry high-frequency motion without full-screen flashing.
  const orbitCount = eco ? 2 : 4;
  ctx.lineCap = 'round';
  for (let orbit = 0; orbit < orbitCount; orbit += 1) {
    const spread = 1.5 + orbit * .48;
    const rotation = -.24 + orbit * .15 + Math.sin(time * .3 + orbit) * .02;
    ctx.beginPath();
    ctx.ellipse(cx, cy, radius * spread, radius * (.46 + orbit * .11), rotation, Math.PI * (1.08 + orbit * .06), Math.PI * (1.88 + orbit * .08));
    ctx.strokeStyle = rgba(orbit % 2 ? palette.accent2 : palette.accent, (.025 + state.smoothedHigh * .045) * intensity);
    ctx.lineWidth = .55 + orbit * .18;
    ctx.stroke();
  }

  ctx.globalCompositeOperation = 'source-over';
  const body = ctx.createRadialGradient(cx - radius * .32, cy - radius * .34, radius * .08, cx, cy, radius);
  body.addColorStop(0, 'rgba(18,17,24,.99)');
  body.addColorStop(.58, 'rgba(6,6,10,.995)');
  body.addColorStop(.88, 'rgba(1,1,3,1)');
  body.addColorStop(1, rgba(mixHex(palette.accent2, '#030305', .82), .98));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();ctx.clip();
  // Stable relief receives the same upper-left illumination as the body.
  for(let i=0;i<(eco?10:22);i++) {
    const angle=hash(i*7.31)*Math.PI*2,radial=Math.sqrt(hash(i*9.13+.4))*.86;
    const x=cx+Math.cos(angle)*radius*radial,y=cy+Math.sin(angle)*radius*radial;
    const size=radius*(.018+hash(i*3.7)*.06),light=(1-radial)*.045;
    const relief=ctx.createRadialGradient(x-size*.25,y-size*.3,0,x,y,size);
    relief.addColorStop(0,`rgba(1,1,4,${.28+radial*.3})`);relief.addColorStop(.7,`rgba(1,1,4,${.12+radial*.1})`);relief.addColorStop(1,`rgba(121,110,129,${light})`);
    ctx.fillStyle=relief;ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fill();
  }
  ctx.restore();

  ctx.globalCompositeOperation = 'screen';
  ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.015, -.93, 1.47);
  window.SceneMaterials.stroke(ctx, 'eclipse', null, palette.accent, cx, cy, radius, 4, .12 * intensity);
  ctx.strokeStyle = rgba(palette.highlight, (.16 + state.smoothedHigh * .13) * intensity * coronaTune);
  ctx.lineWidth = 1.05 + state.smoothedMid * 1.4;
  ctx.stroke();

  // Layered low-altitude veils replace synthetic fog sprites with broad, slow curves.
  const veilCount = eco ? 3 : state.qualityLevel === 1 ? 5 : 7;
  for (let layer = 0; layer < veilCount; layer += 1) {
    const p = layer / Math.max(1, veilCount - 1);
    const y = horizon + p * h * .27;
    const phase = time * (.7 + p * .44) + layer * 1.73;
    const amplitude = h * (.008 + p * .025) * veilTune * (1 + state.smoothedMid * .6);
    const veil = ctx.createLinearGradient(0, 0, w, 0);
    veil.addColorStop(0, 'rgba(0,0,0,0)');
    veil.addColorStop(.36, rgba(palette.accent2, (.012 + p * .018) * intensity * veilTune));
    veil.addColorStop(.68, rgba(palette.accent, (.02 + p * .03) * intensity * veilTune));
    veil.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    const veilOutline = [];
    for (let step = 0; step <= 30; step += 1) {
      const x = step / 30 * w;
      const wave = Math.sin(step * .34 + phase) * amplitude
        + Math.sin(step * .13 - phase * .62) * amplitude * .42;
      veilOutline.push({ x, y: y + wave });
    }
    traceSceneCurve(ctx, veilOutline);
    ctx.strokeStyle = veil;
    ctx.lineWidth = 1.1 + p * 3.4;
    ctx.stroke();
  }

  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, rgba(palette.accent2, (.016 + state.smoothedLow * .018) * intensity));
  floor.addColorStop(.34, 'rgba(5,4,8,.28)');
  floor.addColorStop(1, 'rgba(1,1,2,.82)');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = floor;
  ctx.fillRect(0, horizon, w, h - horizon);
  drawSceneBursts('eclipse', now, intensity, palette);
  ctx.restore();
}

function drawSceneBursts(scene, now, intensity, palette) {
  for (let index = state.sceneBursts.length - 1; index >= 0; index -= 1) {
    const burst = state.sceneBursts[index];
    const age = (now - burst.born) / 1300;
    if (age >= 1) {
      state.sceneBursts.splice(index, 1);
      continue;
    }
    if (burst.scene !== scene && !(scene === 'lightsea' && burst.scene === 'ripple')) continue;
    const travel = 1 - Math.pow(1 - age, 2.25);
    const radius = 14 + travel * Math.min(state.viewportWidth, state.viewportHeight) * .34 * burst.power;
    const fade = Math.pow(1 - age, 1.55) * intensity;
    if (scene === 'gallery') {
      const reflection = ctx.createLinearGradient(burst.x, burst.y - radius, burst.x, burst.y + radius * 1.7);
      reflection.addColorStop(0, 'rgba(0,0,0,0)');
      reflection.addColorStop(.48, rgba(scene === 'gallery' ? palette.highlight : palette.accent, fade * .1));
      reflection.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = reflection;
      ctx.fillRect(burst.x - 3 - radius * .08, burst.y - radius, 6 + radius * .16, radius * 2.7);
      continue;
    }
    for (let ring = 0; ring < 3; ring += 1) {
      const delayedAge = Math.max(0, Math.min(1, (age - ring * .055) / (1 - ring * .055)));
      if (delayedAge <= 0) continue;
      const ringTravel = 1 - Math.pow(1 - delayedAge, 2.2);
      const ringRadius = 14 + ringTravel * Math.min(state.viewportWidth, state.viewportHeight) * .34 * burst.power;
      const ringFade = Math.pow(1 - delayedAge, 1.7) * intensity;
      ctx.beginPath();
      ctx.ellipse(burst.x, burst.y, ringRadius, ringRadius * (.32 + ring * .035), 0, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(ring % 2 ? palette.accent2 : palette.accent, ringFade * (.2 / (ring + 1)));
      ctx.lineWidth = Math.max(.5, (2.7 - ring * .62) * Math.pow(1 - delayedAge, .65));
      ctx.stroke();
    }
  }
}

function averageBand(lowHz, highHz, nyquist) {
  const start = Math.floor((lowHz / nyquist) * state.spectrum.length);
  const end = Math.min(state.spectrum.length, Math.ceil((highHz / nyquist) * state.spectrum.length));
  let sum = 0;
  for (let i = start; i < end; i += 1) sum += state.spectrum[i];
  return end > start ? sum / (end - start) / 255 : 0;
}

function nyquistForAnalysis() {
  return state.audioContext?.sampleRate ? state.audioContext.sampleRate / 2 : 24000;
}

function updateFrequencyBands(nyquist) {
  const ranges = [
    [20, 90], [90, 220], [220, 500], [500, 1200],
    [1200, 2800], [2800, 5200], [5200, 9000], [9000, 16000]
  ];
  const idle = [.09, .075, .06, .052, .043, .034, .026, .018];
  for (let index = 0; index < ranges.length; index += 1) {
    state.bands[index] = state.analyser && (state.playing || state.noiseEnabled)
      ? averageBand(ranges[index][0], ranges[index][1], nyquist)
      : idle[index] * (.82 + Math.sin(state.idlePhase + index * .62) * .18);
    const response = index < 2 ? .2 : index < 5 ? .15 : .11;
    const rising = state.bands[index] > state.smoothedBands[index];
    const alpha = timeCorrectedAlpha(response * (rising ? 1 : .48), state.dt);
    state.smoothedBands[index] += (state.bands[index] - state.smoothedBands[index]) * alpha;
  }
}

function drawPulse(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const surface = window.SceneMaterials.profile(state.scene);
  if(!surface||state.scene==='ink_wash')return;
  const {rig,emission}=surface;
  const moving=motionAllowed();
  const x = w * (rig.x - (moving?state.parallaxX*.012:0));
  const y = h * (rig.y - (moving?state.parallaxY*.010:0));
  const radius = Math.max(w,h) * (rig.spread*.67 + state.smoothedLow*.12);
  const palette = THEMES[state.theme];
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(rig.key, (.030 + emission*.085 + state.smoothedLow*.10)*intensity));
  gradient.addColorStop(.44, rgba(palette.accent, (.018+state.smoothedLow*.064)*intensity));
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawAurora(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const flowTune = getTune('aurora', 'flow') / 100;
  const ampTune = getTune('aurora', 'amp') / 100;
  const energy = .16 + state.smoothedMid * 1.4;
  const flowTime = window.AtelierScenes.timeFor('aurora', now, flowTune * (1 + energy) / 2, !motionAllowed()) * 1000;
  const horizon = h * (.2 - state.parallaxY * .012);
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  for (let ribbon = 0; ribbon < profile.ribbons; ribbon += 1) {
    const path = new Path2D();
    const curtain = new Path2D();
    const curtainPoints = [];
    const step = (w + 80) / profile.segments;
    const depth = profile.ribbons <= 1 ? 1 : ribbon / (profile.ribbons - 1);
    for (let x = -40; x <= w + 40; x += step) {
      const progress = x / w;
      const yBase = horizon + h * ribbon * .17;
      const y = yBase
        + Math.sin(progress * 7 + flowTime * .00036 + ribbon * 1.5) * h * (.035 + energy * .04) * ampTune
        + Math.sin(progress * 2.4 - flowTime * .0001 + ribbon) * h * .025 * ampTune
        + Math.sin(progress * 15 + flowTime * .00031 + ribbon * 2.4) * state.smoothedHigh * h * .006;
      const px = x - state.parallaxX * (9 + depth * 11);
      curtainPoints.push({ x: px, y });
    }
    traceSceneCurve(path, curtainPoints);
    traceSceneCurve(curtain, curtainPoints);
    curtain.lineTo(w + 40, h * (.72 + depth * .08));
    curtain.lineTo(-40, h * (.72 + depth * .08));
    curtain.closePath();
    const color = ribbon % 2 ? palette.accent : palette.accent2;
    const veil = ctx.createLinearGradient(0, horizon, 0, h * .76);
    veil.addColorStop(0, rgba(color, (.018 + energy * .022) * intensity));
    veil.addColorStop(.46, rgba(color, (.008 + state.smoothedLow * .018) * intensity));
    veil.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = veil;
    ctx.fill(curtain);
    // Fine continuous sheets remain tied to the sampled curtain, rather than
    // independently blinking vertical particles.
    if (state.qualityLevel > 0) {
      ctx.save(); ctx.clip(curtain); ctx.shadowBlur = 0;
      const columns = state.qualityLevel === 1 ? 34 : 48;
      for (let column = 0; column < columns; column++) {
        const x = column / (columns - 1) * w;
        const point = curtainPoints[Math.min(curtainPoints.length - 1, Math.round(column / (columns - 1) * (curtainPoints.length - 1)))];
        const ray = ctx.createLinearGradient(x, point.y, x, point.y + h * .28);
        ray.addColorStop(0, rgba(color, .042 * intensity)); ray.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.strokeStyle = ray; ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.moveTo(x, point.y); ctx.lineTo(x + 3, point.y + h * .28); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.strokeStyle = rgba(color, (.024 + energy * .034) * intensity);
    ctx.lineWidth = h * (.032 + state.smoothedMid * .026) * (1 - depth * .12);
    ctx.shadowBlur = profile.blur * (.7 + depth * .2);
    ctx.shadowColor = color;
    ctx.stroke(path);
    if (state.qualityLevel > 0) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = rgba(mixHex(color, '#ffffff', .28), (.018 + state.smoothedHigh * .05) * intensity);
      ctx.lineWidth = .55 + depth * .35;
      ctx.stroke(path);
    }
  }
  ctx.shadowBlur = 0;
}

function drawSilk(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const flowTune = getTune('silk', 'flow') / 100;
  const ampTune = getTune('silk', 'amp') / 100;
  const centerX = w * (.59 - state.parallaxX * .018);
  const centerY = h * (.43 - state.parallaxY * .014);
  const baseRadius = Math.min(w, h) * (.205 + state.smoothedLow * .035);
  const energy = .12 + state.smoothedMid * 1.15;
  const flowTime = window.AtelierScenes.timeFor('silk', now, flowTune * (1 + energy) / 2, !motionAllowed()) * 1000;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  const silkCore = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, baseRadius * 1.5);
  silkCore.addColorStop(0, rgba(palette.accent, (.045 + state.smoothedLow * .08) * intensity));
  silkCore.addColorStop(.42, rgba(palette.accent2, .018 * intensity));
  silkCore.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = silkCore;
  ctx.fillRect(centerX - baseRadius * 1.6, centerY - baseRadius * 1.6, baseRadius * 3.2, baseRadius * 3.2);
  for (let band = 0; band < profile.ribbons; band += 1) {
    ctx.beginPath();
    const silkPoints = [];
    for (let step = 0; step < profile.segments; step += 1) {
      const angle = (step / profile.segments) * Math.PI * 2;
      const depth = band / Math.max(1, profile.ribbons - 1);
      const wave = Math.sin(angle * (3 + band) + flowTime * .0009 + band * 1.8);
      const weave = Math.sin(angle * (8 + band) - flowTime * .00021 + band) * state.smoothedHigh * (3 + depth * 5);
      const radius = baseRadius * (1 + band * .085) + wave * (10 + energy * 18) * ampTune + weave;
      const x = centerX + Math.cos(angle + depth * .08) * radius * (1.18 - depth * .035);
      const y = centerY + Math.sin(angle) * radius * (.76 + depth * .075);
      silkPoints.push({ x, y });
    }
    traceSceneCurve(ctx, silkPoints, true);
    const color = band % 2 ? palette.accent2 : palette.accent;
    // A broad, shaded fold gives the weave a surface before the thin rim.
    // The same contour is reused, so no detached highlights or extra mesh.
    window.SceneMaterials.stroke(ctx, 'silk', null, color, centerX, centerY, baseRadius * 1.5,
      16 + band * 4 + state.smoothedMid * 12, (.31 + state.smoothedMid * .14) * intensity);
    ctx.strokeStyle = rgba(color, (.028 + state.smoothedMid * .075) * intensity);
    ctx.lineWidth = 4 + band * 3 + state.smoothedMid * 7;
    ctx.shadowBlur = profile.blur * .7;
    ctx.shadowColor = color;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba(mixHex(color, '#ffffff', .24), (.04 + state.smoothedHigh * .075) * intensity);
    ctx.lineWidth = .65 + band * .32;
    ctx.stroke();
    if (state.qualityLevel > 0) {
      // Subtle warp threads follow the fold contour; fixed offsets avoid
      // screen-space grain that swims while the fabric moves.
      ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = rgba(palette.highlight, .018 * intensity); ctx.lineWidth = .35;
      for (const offset of [-3, 3]) {
        const thread = new Path2D();
        traceSceneCurve(thread, silkPoints.map(point => ({x:point.x,y:point.y+offset})), true);
        ctx.stroke(thread);
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

const galaxyDust = Array.from({ length: 260 }, (_, index) => ({
  arm: index % 3,
  radius: .06 + hash(index * 5.13) * .94,
  offset: hash(index * 9.7) * Math.PI * 2,
  size: .5 + hash(index * 3.3) * 1.9,
  speed: .55 + hash(index * 7.1) * .85,
  twinkle: hash(index * 13.7),
  z: (hash(index * 17.3) - .5) * 2
}));

function drawGalaxy(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const spinTune = getTune('galaxy', 'spin') / 100;
  const dustTune = getTune('galaxy', 'dust') / 100;
  const centerX = w * (.59 - state.parallaxX * .018);
  const centerY = h * (.43 - state.parallaxY * .014);
  const maxRadius = Math.min(w, h) * .5;
  const low = state.smoothedLow;
  const count = Math.min(galaxyDust.length, Math.round((profile.particles * 2 + 10) * effectiveVisualDensity() / 100 * (.72 + dustTune * .28)));
  const rotation = state.galaxyAngle * .12 * spinTune;
  const tilt = 1.12;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // Three restrained continuous arm volumes give the dust a coherent galaxy
  // silhouette. The paths are quality bounded and reuse the same 3D plane.
  const galaxyArmSteps = state.qualityLevel === 0 ? 24 : state.qualityLevel === 1 ? 34 : 44;
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 3; arm += 1) {
    const armPath = new Path2D();
    const armPoints = [];
    for (let step = 0; step <= galaxyArmSteps; step += 1) {
      const progress = step / galaxyArmSteps;
      const radius = maxRadius * (.05 + progress * .9);
      const angle = arm * Math.PI * 2 / 3 + progress * 3.4 + rotation * (1.5 - progress);
      const x2 = Math.cos(angle) * radius;
      const z2 = Math.sin(angle) * radius;
      const point = project3D(x2, z2 * Math.sin(tilt), z2 * Math.cos(tilt) + 520, centerX, centerY);
      armPoints.push(point);
    }
    traceSceneCurve(armPath, armPoints);
    const armColor = arm % 2 ? palette.accent2 : palette.accent;
    ctx.strokeStyle = rgba(armColor, (.018 + low * .045) * intensity * dustTune);
    ctx.lineWidth = Math.max(5, maxRadius * (.026 + low * .018));
    ctx.shadowBlur = glowBlur(profile, .42);
    ctx.shadowColor = armColor;
    ctx.stroke(armPath);
    ctx.save();ctx.globalCompositeOperation='source-over';ctx.shadowBlur=0;
    ctx.strokeStyle=rgba('#050811',.25*intensity);ctx.lineWidth=Math.max(1,maxRadius*.008);ctx.translate(0,2);
    ctx.stroke(armPath);ctx.restore();
  }
  ctx.shadowBlur = 0;
  // 银河核心：投影到倾斜盘面中心
  const corePoint = project3D(0, 0, 520, centerX, centerY);
  if (corePoint) {
    const coreRadius = Math.max(8, maxRadius * (.16 + low * .12 + state.beatFlash * .05) * corePoint.s);
    const core = ctx.createRadialGradient(corePoint.x, corePoint.y, 0, corePoint.x, corePoint.y, coreRadius);
    core.addColorStop(0, rgba(palette.accent, (.16 + low * .3 + state.beatFlash * .18) * intensity * corePoint.fog));
    core.addColorStop(.45, rgba(palette.accent2, (.06 + low * .12) * intensity * corePoint.fog));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(corePoint.x, corePoint.y, coreRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let index = 0; index < count; index += 1) {
    const dust = galaxyDust[index];
    // Logarithmic spiral arms: radius sweeps the arm forward while bass
    // energy accelerates the whole disc.
    const spiral = dust.offset + dust.radius * 3.4 + dust.arm * (Math.PI * 2 / 3);
    const angle = spiral + rotation * (1.6 - dust.radius) * dust.speed;
    const radius = dust.radius * maxRadius * (1 + low * .06 * Math.sin(now * .0004 + dust.offset));
    // 倾斜盘面的 3D 坐标，dust.z 给星星一点盘外厚度
    const x2 = Math.cos(angle) * radius;
    const z2 = Math.sin(angle) * radius;
    const y3 = z2 * Math.sin(tilt) + dust.z * 42;
    const z3 = z2 * Math.cos(tilt) + 520;
    const point = project3D(x2, y3, z3, centerX, centerY);
    if (!point) continue;
    const fade = (1 - dust.radius * .62) * (.12 + low * .8);
    const twinkle = .5 + .5 * Math.sin(now * (.00045 + dust.speed * .00022) + dust.offset * 2.3);
    const flash = dust.twinkle > .8 ? state.smoothedHigh * Math.pow(twinkle, 3) * .55 : 0;
    ctx.beginPath();
    ctx.arc(point.x, point.y, (dust.size + low * 1.3) * point.s * 1.6, 0, Math.PI * 2);
    ctx.fillStyle = rgba(dust.arm % 2 ? palette.accent2 : palette.accent, Math.min(1, (fade + flash) * intensity * point.fog * dustTune));
    ctx.fill();
  }
  ctx.restore();
}

function spectrumValueAt(index, count) {
  if (state.analyser && state.playing) {
    const nyquist = state.audioContext.sampleRate / 2;
    const hz = 55 * Math.pow(13000 / 55, index / Math.max(1, count - 1));
    const bin = Math.min(state.spectrum.length - 1, Math.round((hz / nyquist) * state.spectrum.length));
    return state.spectrum[bin] / 255;
  }
  return .07 + (Math.sin(state.idlePhase * 1.6 + index * .55) + 1) * .05;
}

function drawSpectrumRing(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const spinTune = getTune('spectrum', 'spin') / 100;
  const heightTune = getTune('spectrum', 'height') / 100;
  const centerX = w * .59;
  const centerY = h * .43;
  const baseRadius = Math.min(w, h) * (.3 + state.smoothedLow * .04);
  const bars = profile.segments;
  const rotation = now * .00003 * (1 + state.smoothedMid) * spinTune;
  const tilt = .78;
  const zBase = 560;
  const barWidth = Math.max(1.1, ((Math.PI * 2 * baseRadius) / bars) * .42);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  ctx.shadowBlur = glowBlur(profile, .5);
  for (let bar = 0; bar < bars; bar += 1) {
    const target = spectrumValueAt(bar, bars);
    // Per-bar exponential smoothing removes hard jumps between frames.
    state.ringSmooth[bar] += (target - state.ringSmooth[bar]) * Math.min(1, state.dt * 13);
    const value = state.ringSmooth[bar];
    const angle = (bar / bars) * Math.PI * 2 - Math.PI / 2 + rotation;
    const length = (baseRadius * .05 + value * baseRadius * (.55 + state.smoothedMid * .25) * intensity) * heightTune;
    // 柱底贴在倾斜环面上，柱顶沿环面法线（+y）方向竖起
    const inner = projectRingPoint(angle, baseRadius, tilt, zBase, centerX, centerY);
    if (!inner) continue;
    const tipLift = length;
    const x2 = Math.cos(angle) * baseRadius;
    const z2 = Math.sin(angle) * baseRadius;
    const tip = project3D(x2, z2 * Math.sin(tilt) - tipLift, z2 * Math.cos(tilt) + zBase, centerX, centerY);
    if (!tip) continue;
    const color = bar % 3 === 0 ? palette.accent2 : palette.accent;
    ctx.beginPath();
    ctx.moveTo(inner.x, inner.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.strokeStyle = rgba(color, (.14 + value * .72) * intensity * inner.fog);
    ctx.lineWidth = Math.max(.8, barWidth * inner.s);
    ctx.shadowColor = color;
    ctx.stroke();
  }
  ctx.shadowBlur = 0;
  // 环心光晕与内侧基准环（投影到同一 3D 平面）
  const haloPoint = project3D(0, 0, zBase, centerX, centerY);
  if (haloPoint) {
    const haloRadius = baseRadius * (.78 + state.smoothedLow * .12 + state.beatFlash * .06) * haloPoint.s;
    const halo = ctx.createRadialGradient(haloPoint.x, haloPoint.y, haloRadius * .25, haloPoint.x, haloPoint.y, haloRadius);
    halo.addColorStop(0, 'rgba(0,0,0,0)');
    halo.addColorStop(.72, rgba(palette.accent, (.05 + state.smoothedLow * .2 + state.beatFlash * .12) * intensity * haloPoint.fog));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(haloPoint.x, haloPoint.y, haloRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  const spectrumOutline = [];
  for (let step = 0; step < 48; step += 1) {
    const point = projectRingPoint((step / 48) * Math.PI * 2, baseRadius * .985, tilt, zBase, centerX, centerY);
    spectrumOutline.push(point);
  }
  traceSceneCurve(ctx, spectrumOutline, true);
  window.SceneMaterials.stroke(ctx, 'spectrum', null, palette.accent, centerX, centerY, baseRadius, 4, .36 * intensity);
  ctx.strokeStyle = rgba(palette.accent2, (.05 + state.smoothedHigh * .1) * intensity);
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function spawnShockwave(ambient) {
  if (state.shockwaves.length >= 10) state.shockwaves.shift();
  const energy = ambient ? .3 : state.smoothedLow;
  state.shockwaves.push({
    r: Math.min(state.viewportWidth, state.viewportHeight) * .16,
    alpha: (.3 + energy * .55) * (ambient ? .5 : 1),
    width: 1.6 + energy * 7,
    speed: (2.6 + energy * 9) * (ambient ? .45 : 1),
    alt: state.shockwaves.length % 2 === 0
  });
}

function drawShockwave(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const lifeTune = getTune('shockwave', 'life') / 100;
  const coreTune = getTune('shockwave', 'core') / 100;
  const centerX = w * .59;
  const centerY = h * .43;
  const tilt = .95;
  const zBase = 540;
  if (!state.playing && motionAllowed() && now - state.lastAmbientWave > 2600) {
    state.lastAmbientWave = now;
    spawnShockwave(true);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const maxRadius = Math.max(w, h) * .62;
  for (let index = state.shockwaves.length - 1; index >= 0; index -= 1) {
    const wave = state.shockwaves[index];
    wave.speed *= Math.pow(.988, state.dt * 60);
    wave.r += wave.speed * (1 + state.smoothedLow * .9) * state.dt * 60;
    wave.alpha *= Math.pow(.955, state.dt * 60 / Math.max(.35, lifeTune));
    if (wave.alpha < .012 || wave.r > maxRadius) {
      state.shockwaves.splice(index, 1);
      continue;
    }
    const color = wave.alt ? palette.accent2 : palette.accent;
    // Reconstruct the projected wave without visible polygon corners.
    for (const [ratio, alphaFactor, widthFactor] of [[.9, .28, 2.2], [1, 1, 1]]) {
      ctx.beginPath();
      let started = false;
      let fog = 1;
      const waveOutline = [];
      for (let step = 0; step < 40; step += 1) {
        const point = projectRingPoint((step / 40) * Math.PI * 2, wave.r * ratio, tilt, zBase, centerX, centerY);
        waveOutline.push(point);
        if (!point) continue;
        fog = point.fog;
        started = true;
      }
      traceSceneCurve(ctx, waveOutline, true);
      if (!started) continue;
      window.SceneMaterials.stroke(ctx, 'shockwave', null, color, centerX, centerY, wave.r,
        wave.width * widthFactor + 2, wave.alpha * alphaFactor * .18 * intensity * fog);
      ctx.strokeStyle = rgba(color, wave.alpha * alphaFactor * intensity * fog);
      ctx.lineWidth = Math.max(.6, wave.width * widthFactor * (560 / zBase));
      if (ratio === 1) {
        ctx.shadowBlur = glowBlur(profile, .55);
        ctx.shadowColor = color;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }
  // Bass-reactive core so beats read as an explosion, not just rings.
  const corePoint = project3D(0, 0, zBase, centerX, centerY);
  if (corePoint) {
    const coreRadius = Math.max(4, Math.min(w, h) * (.09 + state.smoothedLow * .07 + state.beatFlash * .05) * corePoint.s * 1.8 * coreTune);
    const core = ctx.createRadialGradient(corePoint.x, corePoint.y, 0, corePoint.x, corePoint.y, coreRadius);
    core.addColorStop(0, rgba(palette.accent, (.18 + state.smoothedLow * .34 + state.beatFlash * .3) * intensity * corePoint.fog));
    core.addColorStop(.5, rgba(palette.accent2, (.07 + state.smoothedLow * .14) * intensity * corePoint.fog));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(corePoint.x, corePoint.y, coreRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function echoBandColor(palette, position) {
  // 频段能量分层着色：低频暖色、中频主色、高频冷色
  if (position < .24) return mixHex('#ff9d5c', palette.accent2, position / .24 * .5);
  if (position > .76) return mixHex(palette.accent, '#7fd8ff', (position - .76) / .24);
  return position < .5 ? palette.accent : mixHex(palette.accent, palette.accent2, (position - .5) * 2);
}

function mixHex(a, b, ratio) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  const mix = (x, y) => Math.round(x + (y - x) * Math.max(0, Math.min(1, ratio)));
  return `#${[mix(ca.r, cb.r), mix(ca.g, cb.g), mix(ca.b, cb.b)].map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}

// 飞向镜头的光柱粒子：在 3D 空间里沿 -z 方向穿梭
function drawTunnel(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const ringsTune = getTune('tunnel', 'rings') / 100;
  const centerX = w * (.5 - state.parallaxX * .018);
  const centerY = h * (.44 - state.parallaxY * .014);
  const ringBase = profile === QUALITY_PROFILES[0] ? 10 : profile === QUALITY_PROFILES[1] ? 13 : 16;
  const ringCount = Math.max(5, Math.round(ringBase * ringsTune));
  const spacing = 90;
  const span = ringCount * spacing;
  const segCount = profile.segments;
  const innerRadius = 110;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  const tunnelVolume = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, Math.max(w, h) * .58);
  tunnelVolume.addColorStop(0, rgba(palette.accent2, (.075 + state.smoothedMid * .09) * intensity));
  tunnelVolume.addColorStop(.32, rgba(palette.accent, .022 * intensity));
  tunnelVolume.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = tunnelVolume;
  ctx.fillRect(0, 0, w, h);
  // 隧道尽头的中继光晕
  const farPoint = project3D(0, 0, 140 + span, centerX, centerY);
  if (farPoint) {
    const farGlow = ctx.createRadialGradient(farPoint.x, farPoint.y, 0, farPoint.x, farPoint.y, 260 * farPoint.s + 12);
    farGlow.addColorStop(0, rgba(palette.accent2, (.12 + state.smoothedMid * .2) * intensity));
    farGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = farGlow;
    ctx.beginPath();
    ctx.arc(farPoint.x, farPoint.y, 260 * farPoint.s + 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = glowBlur(profile, .4);
  for (let ring = 0; ring < ringCount; ring += 1) {
    const z = ((ring * spacing - state.tunnelShift) % span + span) % span + 140;
    const ringOffset = ring * 3;
    const color = ring % 2 ? mixHex(palette.accent, palette.accent2, ring / ringCount) : mixHex(palette.accent2, palette.accent, ring / ringCount);
    const ringPoints = [];
    for (let seg = 0; seg < segCount; seg += 1) {
      const value = spectrumValueAt((seg + ringOffset) % segCount, segCount);
      const angle = (seg / segCount) * Math.PI * 2;
      const x1 = Math.cos(angle) * innerRadius;
      const y1 = Math.sin(angle) * innerRadius;
      const outer = innerRadius + value * 200 * intensity + 8;
      const x2 = Math.cos(angle) * outer;
      const y2 = Math.sin(angle) * outer;
      const p1 = project3D(x1, y1, z, centerX, centerY);
      if (!p1) continue;
      ringPoints.push(p1);
      const p2 = project3D(x2, y2, z, centerX, centerY);
      if (!p2) continue;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = rgba(color, (.1 + value * .68) * intensity * p1.fog);
      ctx.lineWidth = Math.max(.5, 2.6 * p1.s);
      ctx.shadowColor = color;
      ctx.stroke();
    }
    if (ringPoints.length > 2) {
      ctx.beginPath();
      traceSceneCurve(ctx, ringPoints, true);
      window.SceneMaterials.stroke(ctx, 'tunnel', null, color, centerX, centerY,
        innerRadius * ringPoints[0].s, Math.max(1, ringPoints[0].s * 3.5), .22 * intensity * ringPoints[0].fog);
      const fog = ringPoints[0].fog;
      ctx.strokeStyle = rgba(color, (.018 + state.smoothedHigh * .035) * intensity * fog);
      ctx.lineWidth = Math.max(.45, ringPoints[0].s * 1.15);
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.shadowBlur = glowBlur(profile, .4);
    }
  }
  ctx.shadowBlur = 0;
  ctx.restore();
}

/* ---------- 回响 · 光环：双环反向旋转 + 节拍光点抛射 ---------- */

const haloDotsPool = Array.from({ length: 120 }, (_, index) => ({
  angle: hash(index * 2.3) * Math.PI * 2,
  z: 900 + hash(index * 7.9) * 900,
  speed: .6 + hash(index * 4.1) * .8,
  alt: index % 2
}));

function drawHalo(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const cx = w * (.5 - state.parallaxX * .02);
  const cy = h * (.44 - state.parallaxY * .015);
  const tilt = .62;
  const zBase = 560;
  const ringOuter = Math.min(w, h) * .4;
  const ringInner = ringOuter * .58;
  const coreTune = getTune('halo', 'core') / 100;
  const dotsTune = getTune('halo', 'dots') / 100;
  const ejectTune = getTune('halo', 'eject') / 100;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  // 中心光核：随低频与节拍呼吸，可加封面式光晕
  const corePoint = project3D(0, 0, zBase, cx, cy);
  if (corePoint && coreTune > 0) {
    const coreRadius = Math.max(12, ringInner * (.5 + state.smoothedLow * .3 + state.beatFlash * .2) * corePoint.s * coreTune);
    const core = ctx.createRadialGradient(corePoint.x, corePoint.y, 0, corePoint.x, corePoint.y, coreRadius);
    core.addColorStop(0, rgba('#ffffff', (.2 + state.smoothedLow * .2 + state.beatFlash * .25) * intensity * coreTune));
    core.addColorStop(.3, rgba(palette.accent, (.16 + state.smoothedLow * .3) * intensity * coreTune));
    core.addColorStop(.7, rgba(palette.accent2, (.07 + state.smoothedMid * .12) * intensity * coreTune));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(corePoint.x, corePoint.y, coreRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  // 内外双环：反向旋转的频谱环（外环低频段、内环高频段）
  const rings = [
    { radius: ringOuter, spin: state.haloAngle, dir: 1, segs: profile.segments, width: 2.6 },
    { radius: ringInner, spin: -state.haloAngle * 1.4, dir: -1, segs: Math.round(profile.segments * .66), width: 2 }
  ];
  ctx.shadowBlur = glowBlur(profile, .5);
  for (const ring of rings) {
    for (let seg = 0; seg < ring.segs; seg += 1) {
      const bandIndex = ring.dir === 1 ? seg / ring.segs : 1 - seg / ring.segs;
      const value = spectrumValueAt(Math.round(bandIndex * (ring.segs - 1)), ring.segs);
      const angle = (seg / ring.segs) * Math.PI * 2 + ring.spin;
      const lift = ring.radius * .04 + value * ring.radius * .3 * intensity;
      const inner = projectRingPoint(angle, ring.radius, tilt, zBase, cx, cy);
      if (!inner) continue;
      const outer = projectRingPoint(angle, ring.radius + lift, tilt, zBase, cx, cy);
      if (!outer) continue;
      const color = echoBandColor(palette, bandIndex);
      ctx.beginPath();
      ctx.moveTo(inner.x, inner.y);
      ctx.lineTo(outer.x, outer.y);
      ctx.strokeStyle = rgba(color, (.14 + value * .66) * intensity * inner.fog);
      ctx.lineWidth = Math.max(.8, ring.width * inner.s);
      ctx.shadowColor = color;
      ctx.stroke();
    }
    const ringSpine = new Path2D();
    const spinePoints = [];
    for (let step = 0; step < 48; step += 1) {
      const point = projectRingPoint((step / 48) * Math.PI * 2 + ring.spin, ring.radius, tilt, zBase, cx, cy);
      spinePoints.push(point);
    }
    traceSceneCurve(ringSpine, spinePoints, true);
    window.SceneMaterials.stroke(ctx, 'halo', ringSpine, palette.accent, cx, cy, ring.radius, 3.5, .26 * intensity);
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba(ring.dir === 1 ? palette.accent : palette.accent2, (.045 + state.smoothedLow * .05) * intensity);
    ctx.lineWidth = .7 + (ring.dir === 1 ? .35 : .15);
    ctx.stroke(ringSpine);
    ctx.shadowBlur = glowBlur(profile, .5);
  }
  ctx.shadowBlur = 0;
  // 节拍抛射的光点流：从双环飞向镜头，形成纵深粒子流
  const dotCount = Math.min(haloDotsPool.length, Math.max(0, Math.round((profile.particles + 20) * dotsTune)));
  for (let index = 0; index < dotCount; index += 1) {
    const dot = haloDotsPool[index];
    dot.z -= (150 + state.smoothedMid * 420 + state.beatFlash * 700 * ejectTune) * dot.speed * state.dt;
    if (dot.z < state.camZ + 34) {
      dot.z = 1000 + hash(now * .001 + index * 3) * 900;
      dot.angle = hash(index * 2.3 + now * .00013) * Math.PI * 2;
      continue;
    }
    const ringRadius = dot.alt ? ringOuter : ringInner;
    const x2 = Math.cos(dot.angle + state.haloAngle * dot.speed) * ringRadius;
    const z2 = Math.sin(dot.angle + state.haloAngle * dot.speed) * ringRadius;
    const head = project3D(x2, z2 * Math.sin(tilt), dot.z, cx, cy);
    if (!head) continue;
    const tail = project3D(x2, z2 * Math.sin(tilt), dot.z + 46 + state.beatFlash * 120 * ejectTune, cx, cy);
    if (!tail) continue;
    const color = dot.alt ? palette.accent : palette.accent2;
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.strokeStyle = rgba(color, (.08 + state.smoothedMid * .3 + state.beatFlash * .3) * intensity * head.fog);
    ctx.lineWidth = Math.max(.5, 1.9 * head.s);
    ctx.stroke();
  }
  drawSceneBursts('halo', now, intensity, palette);
  ctx.restore();
}

/* ---------- 赛博像素柱 3.0：可控精确阵列 + 低矮双旋臂体素银河 ---------- */

const cyberGridCache = new Map();

function cyberGridLayout(count) {
  const target = Math.max(1200, Math.min(9000, Math.round(count)));
  if (cyberGridCache.has(target)) return cyberGridCache.get(target);
  const side = Math.max(20, Math.ceil(Math.sqrt(target * 1.32)));
  const cells = [];
  const center = (side - 1) / 2;
  for (let gx = 0; gx < side; gx += 1) {
    for (let gz = 0; gz < side; gz += 1) {
      const nx = gx - center;
      const nz = gz - center;
      cells.push({
        gx,
        gz,
        radius2: nx * nx + nz * nz,
        angle01: Math.atan2(nz, nx) / (Math.PI * 2) + .5
      });
    }
  }
  cells.sort((a, b) => a.radius2 - b.radius2 || a.gx - b.gx || a.gz - b.gz);
  const layout = { side, cells: cells.slice(0, target) };
  cyberGridCache.set(target, layout);
  if (cyberGridCache.size > 12) cyberGridCache.delete(cyberGridCache.keys().next().value);
  return layout;
}

function spawnCyberRipple(macroBand = 0, point = null) {
  if (state.cyberRipples.length >= 6) state.cyberRipples.shift();
  const now = performance.now();
  const group = Math.max(0, Math.min(2, Number(macroBand) || 0));
  const bandIndex = group === 0 ? 0 : group === 1 ? 3 : 6;
  const hotspot = cyberHotspotCenter(bandIndex, now);
  const radius = [0.10, 0.48, 0.74][group] * 78;
  const angle = group === 0 ? hash(now * .013) * Math.PI * 2 : hotspot.angle;
  const anchorX = Number.isFinite(point?.x) ? point.x : Math.cos(angle) * radius;
  const anchorZ = Number.isFinite(point?.z) ? point.z : Math.sin(angle) * radius;
  state.cyberRipples.push({
    r: 0,
    age: 0,
    alpha: .96,
    speed: 260,
    x: anchorX + (hash(now * .031) - .5) * (point ? 1.5 : group ? 5 : 3),
    z: anchorZ + (hash(now * .037) - .5) * (point ? 1.5 : group ? 5 : 3),
    strength: Math.min(1, .34 + [state.smoothedLow, state.smoothedMid, state.smoothedHigh][group] * 1.8),
    band: group,
    meteorImpact: Boolean(point?.meteorImpact)
  });
}

function resetCyberCamera() {
  state.cyberYaw = .6;
  state.cyberPitch = .86;
  state.cyberDist = 780;
  state.cyberTargetDist = 780;
  state.cyberInertiaYaw = 0;
  state.cyberInertiaPitch = 0;
}

// 相机：pitch 0 为贴地，约 1.3 为接近俯视；自由镜头带惯性与缩放缓动。
function cyberCamera() {
  if (state.cyberCam === 'free') {
    state.cyberYaw += state.cyberInertiaYaw;
    state.cyberPitch = Math.max(.12, Math.min(1.35, state.cyberPitch + state.cyberInertiaPitch));
    const inertia = Math.pow(.9, Math.max(1, state.dt * 60));
    state.cyberInertiaYaw *= inertia;
    state.cyberInertiaPitch *= inertia;
    state.cyberDist += (state.cyberTargetDist - state.cyberDist) * Math.min(1, state.dt * 7);
    return { yaw: state.cyberYaw, pitch: state.cyberPitch, dist: state.cyberDist };
  }
  switch (state.cyberCam) {
    case 'top':
      return { yaw: state.cyberAngle * .42, pitch: 1.28, dist: 850 };
    case 'low':
      return { yaw: state.cyberAngle * .68, pitch: .38, dist: 720 };
    case 'dolly':
      return {
        yaw: state.cyberAngle * .62 + Math.sin(state.cyberAngle * .31) * .34,
        pitch: .72 + Math.sin(state.cyberAngle * .47) * .08,
        dist: 770 + Math.sin(state.cyberAngle * .37) * 64
      };
    default:
      return { yaw: state.cyberAngle, pitch: .86, dist: 780 };
  }
}

// 世界坐标经 yaw/pitch 旋转后投影，同时返回深度供体素画家算法排序。
function projectCyberPoint(lx, ly, lz, cam, cx, cy) {
  const cosY = Math.cos(cam.yaw);
  const sinY = Math.sin(cam.yaw);
  const rx = lx * cosY - lz * sinY;
  const rz1 = lx * sinY + lz * cosY;
  const cosP = Math.cos(cam.pitch);
  const sinP = Math.sin(cam.pitch);
  const ry = ly * cosP - rz1 * sinP;
  const rz2 = ly * sinP + rz1 * cosP;
  const point = project3D(rx, ry, cam.dist + rz2, cx, cy);
  return point
    ? {
        ...point,
        x: cx + (point.x - cx) * 1.13,
        y: cy + (point.y - cy) * 1.13,
        fog: Math.max(.68, point.fog),
        depth: cam.dist + rz2 - state.camZ
      }
    : null;
}

function cyberBandAt(radius, angle) {
  // Frequency bands own different spatial zones: sub-bass lives at the core,
  // vocals travel through the middle arms, and treble lights the outer dust.
  const warped = Math.max(0, Math.min(.999, radius + Math.sin(angle * 3.2) * .035));
  if (warped < .14) return 0;
  if (warped < .27) return 1;
  if (warped < .39) return 2;
  if (warped < .52) return 3;
  if (warped < .64) return 4;
  if (warped < .76) return 5;
  if (warped < .88) return 6;
  return 7;
}

function cyberHotspotCenter(bandIndex, now) {
  const t = now * .001;
  const targetRadius = [.055, .17, .285, .405, .525, .65, .775, .89][bandIndex] || .5;
  if (bandIndex === 0) return { radius: targetRadius, angle: 0 };
  const direction = bandIndex % 2 ? 1 : -1;
  const center = -2.25 + bandIndex * 2.399963 + direction * t * (.035 + bandIndex * .004)
    + Math.sin(t * .13 + bandIndex * 1.6) * .22;
  return { radius: targetRadius, angle: center };
}

function cyberHotspotAt(bandIndex, radius, angle, now) {
  const target = cyberHotspotCenter(bandIndex, now);
  if (bandIndex === 0) return Math.exp(-Math.pow(radius / .14, 2));
  const angularDistance = (candidate) => Math.atan2(
    Math.sin(angle - candidate),
    Math.cos(angle - candidate)
  );
  const angularWidth = Math.max(.28, .68 - bandIndex * .045);
  const radialWidth = bandIndex >= 6 ? .075 : .1;
  const radial = Math.exp(-Math.pow((radius - target.radius) / radialWidth, 2));
  const primary = Math.exp(-Math.pow(angularDistance(target.angle) / angularWidth, 2));
  const echo = Math.exp(-Math.pow(angularDistance(target.angle + Math.PI * 1.04) / (angularWidth * .7), 2)) * .28;
  return Math.min(1, radial * (primary + echo));
}

// Eight FFT regions are laid out as a continuous spiral terrain. Each area is
// driven by its own frequency band, while neighbouring bands leak softly into
// one another so the surface feels organic instead of like a graphic equalizer.
function cyberFieldHeight(lx, lz, half, now, segs, maxHeight, intensity, swirlTune, reliefTune) {
  const radius = Math.hypot(lx, lz) / (half * .96);
  const angle = Math.atan2(lz, lx);
  const t = now * .001;
  const falloff = Math.max(0, 1 - Math.pow(Math.min(1, radius), 3.3));
  const bandIndex = cyberBandAt(radius, angle);
  const current = state.smoothedBands[bandIndex] || 0;
  const previous = state.smoothedBands[Math.max(0, bandIndex - 1)] || current;
  const next = state.smoothedBands[Math.min(7, bandIndex + 1)] || current;
  const bandEnergy = current * .72 + previous * .14 + next * .14;
  const core = Math.exp(-radius * radius * 27) * (state.smoothedBands[0] * 1.3 + state.smoothedBands[1] * .45);
  const armPhase = angle * 2.15 - radius * 8.8 + t * .2;
  const mainArm = Math.pow(Math.max(0, (Math.cos(armPhase) + 1) * .5), 3.1);
  const secondFilament = Math.pow(Math.max(0, (Math.cos(armPhase + .64 + Math.sin(radius * 8) * .16) + 1) * .5), 8);
  const localizedBand = Math.exp(-Math.pow((radius - (.08 + bandIndex * .118)) / .12, 2));
  const fineDust = .5 + .5 * Math.sin(lx * .041 - lz * .027 + bandIndex * 1.7 + t * .34);
  const hotspot = cyberHotspotAt(bandIndex, radius, angle, now);
  const theta = (angle + Math.PI) / (Math.PI * 2);
  const spectrum = spectrumValueAt(Math.floor(theta * (segs - 1)), segs);
  const spiral = (mainArm * .48 + secondFilament * .2) * localizedBand * swirlTune;
  const bed = (.006 + fineDust * .011) * Math.max(.08, falloff);
  const frequencyRelief = bandEnergy * (.18 + spiral * 1.05 + hotspot * 2.8)
    + spectrum * .11 * (mainArm + hotspot * 1.4);
  const highNeedles = bandIndex >= 6 ? Math.pow(fineDust, 8) * bandEnergy * (.26 + hotspot * .82) : 0;
  let field = bed + core * 1.08 + frequencyRelief + highNeedles + state.beatFlash * (core * .3 + hotspot * bandEnergy * .24);
  if (radius > 1) field *= Math.max(.035, 1 - (radius - 1) * 4.5);
  const quantized = Math.max(.004, Math.round(Math.max(.004, field) * 22) / 22);
  return Math.min(maxHeight * 1.42, Math.max(.6, quantized * maxHeight * reliefTune * intensity));
}

function cyberPaletteColors() {
  if (state.cyberPalette === 'custom') return state.cyberColors.slice(0, 3);
  if (state.cyberPalette === 'mono') {
    const theme = THEMES[state.theme];
    return [mixHex(theme.accent2, '#03040a', .58), theme.accent, theme.highlight];
  }
  return CYBER_PALETTES[state.cyberPalette]?.colors || CYBER_PALETTES.nocturne.colors;
}

function cyberColorVector(hex) {
  const color = hexToRgb(hex);
  return [color.r / 255, color.g / 255, color.b / 255];
}

function drawArchitectureGpu(now, intensity) {
  const variant = isArchitectureScene() ? state.scene : 'sanctum';
  const values = variant === 'sanctum'
    ? {
        depth: getTune('sanctum', 'vault') / 100,
        pace: getTune('sanctum', 'drift') / 100,
        light: getTune('sanctum', 'light') / 100,
        detail: getTune('sanctum', 'ornament') / 100
      }
    : { depth: 1, pace: .5, light: 1, detail: 1 };
  const renderer = ensureMonolithRenderer();
  if (!renderer?.ready) return false;
  const palette = THEMES[state.theme] || THEMES.atelier;
  renderer.setVisible(state.wallpaperLayerMode !== 'wallpaper');
  return renderer.render({
    time: now,
    dt: state.dt,
    low: Math.min(1, state.smoothedLow * (.7 + values.depth * .45)),
    mid: Math.min(1, state.smoothedMid * (.82 + values.depth * .18)),
    high: Math.min(1, state.smoothedHigh * (.9 + values.light * .1)),
    bands: state.smoothedBands,
    beat: state.beatFlash,
    intensity: Math.min(1.5, intensity * values.light),
    pace: values.pace,
    detail: values.detail,
    variant,
    qualityLevel: state.qualityLevel,
    comfortMotion: state.comfortMotion,
    colors: {
      cold: palette.highlight,
      accent: palette.accent,
      deep: variant === 'sanctum' ? '#0b0b0d' : '#070a0e'
    }
  });
}

// Absolute deadlines preserve fractional caps on 60/120/144 Hz displays.
// Rebase after suspension, clock rollback or a live FPS setting change.
function advanceSceneFrame(clock, now, fps) {
  const interval = 1000 / fps;
  if (!clock.next || clock.fps !== fps || now < clock.last || now - clock.next > interval * 2.5) {
    clock.next = now;
  }
  clock.last = now;
  clock.fps = fps;
  if (now + .5 < clock.next) return false;
  clock.next += Math.max(1, Math.floor((now + .5 - clock.next) / interval) + 1) * interval;
  return true;
}

function drawCyberGpu(now, intensity) {
  if (!cyberRenderer?.ready) return false;
  const rippleSpeedTune = getTune('cyber', 'rippleSpeed') / 100;
  const meteorTune = getTune('cyber', 'meteor') / 100;
  for (let index = state.cyberRipples.length - 1; index >= 0; index -= 1) {
    const ripple = state.cyberRipples[index];
    ripple.age = (ripple.age || 0) + state.dt * rippleSpeedTune;
    ripple.r = (ripple.r || 0) + ripple.speed * state.dt;
    ripple.alpha *= Math.pow(.994, state.dt * 60);
    if (ripple.age > 3.45 || ripple.alpha < .035) state.cyberRipples.splice(index, 1);
  }
  const cyberFps = state.frameRateLimit;
  if (!advanceSceneFrame(cyberFrameClock, now, cyberFps)) {
    compositeCyberFrame();
    drawCyberGpuMeteors(now, intensity, meteorTune);
    return true;
  }
  const cyberDt = state.lastCyberRender ? Math.min(.1, Math.max(0, (now - state.lastCyberRender) / 1000)) : 1 / cyberFps;
  state.lastCyberRender = now;

  const rippleUniforms = cyberRippleUniforms;
  rippleUniforms.fill(0);
  for (let index = 0; index < 6; index += 1) {
    const ripple = state.cyberRipples[index];
    rippleUniforms[index * 4 + 2] = -1;
    if (!ripple) continue;
    rippleUniforms[index * 4] = ripple.x || 0;
    rippleUniforms[index * 4 + 1] = ripple.z || 0;
    rippleUniforms[index * 4 + 2] = ripple.age || 0;
    const signedStrength = (ripple.strength || .5) * ripple.alpha;
    rippleUniforms[index * 4 + 3] = ripple.meteorImpact ? -signedStrength : signedStrength;
  }

  const bands = cyberBandUniforms;
  for (let index = 0; index < bands.length; index += 1) {
    bands[index] = Math.max(0, Math.min(1, state.smoothedBands[index] || 0));
  }
  const energy = bands.reduce((sum, value) => sum + value, 0) / bands.length;
  const lowEnergy = bands[0] + bands[1] + bands[2];
  const highEnergy = bands[5] + bands[6] + bands[7];
  const totalEnergy = lowEnergy + bands[3] + bands[4] + highEnergy + .001;
  const average = totalEnergy / 8;
  let activeBands = 0;
  for (const value of bands) if (value > average * 1.35) activeBands += 1;
  const colors = cyberPaletteColors();
  const first = colors[0] || '#241533';
  const second = colors[1] || first;
  const third = colors[2] || second;
  const peak = colors[3] || colors[colors.length - 1] || '#f7e9f8';

  let azimuth = 120 + state.cyberAngle * 180 / Math.PI;
  let elevation = 21.5;
  let distance = 94;
  if (state.cyberCam === 'top') {
    elevation = 62;
    distance = 104;
  } else if (state.cyberCam === 'low') {
    elevation = 12;
    distance = 90;
  } else if (state.cyberCam === 'dolly') {
    const cameraTime = cyberRenderer.inspect().time;
    azimuth += Math.sin(cameraTime * .08) * 14;
    elevation = 21.5 + Math.sin(cameraTime * .11) * 2.2;
    distance = 94 + Math.sin(cameraTime * .09) * 4;
  } else if (state.cyberCam === 'free') {
    cyberCamera();
    azimuth = 120 + state.cyberYaw * 180 / Math.PI;
    elevation = Math.max(10, Math.min(70, state.cyberPitch * 180 / Math.PI));
    distance = Math.max(58, Math.min(108, state.cyberDist / 9.2));
  }

  let gridSize = Math.round(getTune('cyber', 'grid'));
  if (state.qualityLevel === 0) gridSize = Math.min(gridSize, 80);
  else if (state.qualityLevel === 1) gridSize = Math.min(gridSize, 120);
  else gridSize = Math.min(180, Math.max(gridSize, 160));
  const rendererColors = state.cyberPalette === 'nocturne'
    ? {
        base1: [.005, .008, .025],
        base2: [.012, .018, .045],
        coolCore: [.24, .08, .58],
        coolEdge: [.09, .02, .26],
        warmCore: [.48, .16, .70],
        warmEdge: [.22, .06, .40],
        ripple: [.62, .38, .96],
        peak: [.84, .72, .98]
      }
    : {
        base1: cyberColorVector(mixHex(first, '#010106', .91)),
        base2: cyberColorVector(mixHex(first, '#05020a', .75)),
        coolCore: cyberColorVector(second),
        coolEdge: cyberColorVector(mixHex(first, '#090311', .42)),
        warmCore: cyberColorVector(third),
        warmEdge: cyberColorVector(mixHex(second, third, .48)),
        ripple: cyberColorVector(mixHex(second, third, .34)),
        peak: cyberColorVector(mixHex(peak, '#fff8f3', .28))
      };
  if (energy > .02) state.cyberLastEnergyAt = now;
  const idleTarget = !state.playing || now - state.cyberLastEnergyAt > 1000 ? 1 : 0;
  state.cyberIdleMix += (idleTarget - state.cyberIdleMix) * (1 - Math.exp(-cyberDt));
  const rendered = cyberRenderer.render({
    time: now * .001,
    reduced: state.comfortMotion,
    gridSize,
    azimuth,
    elevation,
    distance,
    bands,
    ripples: rippleUniforms,
    idleWave: state.cyberIdleMix,
    audioIntensity: getTune('cyber', 'relief') / 100 * intensity * 1.1,
    responseRange: getTune('cyber', 'swirl') / 100,
    cellFill: getTune('cyber', 'column') / 100,
    energy: Math.min(1, energy * 1.55 + state.beatFlash * .16),
    warmth: Math.min(1, lowEnergy / totalEnergy * 1.35),
    brightness: Math.min(1, highEnergy / totalEnergy * 1.65),
    sharpness: Math.min(1, state.beatFlash * .7 + bands[6] * .35 + bands[7] * .25),
    smoothness: Math.max(0, 1 - state.beatFlash * .75 - bands[7] * .25),
    density: activeBands / 8,
    glow: .54 + getTune('cyber', 'bloom') / 100 * .22,
    colors: rendererColors
  });
  if (rendered) {
    if (cyberFrameCanvas.width !== cyberCanvas.width || cyberFrameCanvas.height !== cyberCanvas.height) {
      cyberFrameCanvas.width = cyberCanvas.width;
      cyberFrameCanvas.height = cyberCanvas.height;
    }
    cyberFrameCtx.clearRect(0, 0, cyberFrameCanvas.width, cyberFrameCanvas.height);
    cyberFrameCtx.drawImage(cyberCanvas, 0, 0);
    compositeCyberFrame();
  }
  if (rendered) drawCyberGpuMeteors(now, intensity, meteorTune);
  return rendered;
}

function compositeCyberFrame() {
  if (!cyberFrameCanvas.width || !cyberFrameCanvas.height) return;
  ctx.drawImage(cyberFrameCanvas, 0, 0, state.viewportWidth, state.viewportHeight);
}

function drawCyberGpuMeteors(now, intensity, meteorTune) {
  const height = state.viewportHeight;
  const visibility = Math.min(1, Math.max(0, meteorTune) * 1.8);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  for (let index = state.cyberGpuMeteors.length - 1; index >= 0; index -= 1) {
    const meteor = state.cyberGpuMeteors[index];
    meteor.life += state.dt;
    meteor.x += meteor.vx * state.dt;
    meteor.y += meteor.vy * state.dt;
    const alpha = Math.sin(Math.min(1, meteor.life / meteor.maxLife) * Math.PI) * intensity * visibility;
    const tailX = meteor.x - meteor.vx * .13;
    const tailY = meteor.y - meteor.vy * .13;
    const streak = ctx.createLinearGradient(tailX, tailY, meteor.x, meteor.y);
    streak.addColorStop(0, 'rgba(245,216,255,0)');
    streak.addColorStop(1, `rgba(255,244,255,${(.74 * alpha).toFixed(3)})`);
    ctx.strokeStyle = streak;
    ctx.lineWidth = 1.1 + state.smoothedBands[7] * 1.8;
    ctx.shadowBlur = 12;
    ctx.shadowColor = 'rgba(240,145,255,.82)';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(meteor.x, meteor.y);
    ctx.stroke();
    if (meteor.life >= meteor.maxLife || meteor.y > height * .78) {
      if (!meteor.impacted && meteor.y > height * .58) {
        meteor.impacted = true;
        spawnCyberRipple(2, { meteorImpact: true });
      }
      state.cyberGpuMeteors.splice(index, 1);
    }
  }
  ctx.restore();
}

function spawnCyberGpuMeteor(power = 1) {
  const width = Math.max(1, state.viewportWidth);
  const height = Math.max(1, state.viewportHeight);
  const strength = Math.max(.55, Math.min(2.2, Number(power) || 1));
  state.cyberGpuMeteors.push({
    x: width * (.2 + Math.random() * .66),
    y: height * (.025 + Math.random() * .23),
    vx: (-180 - Math.random() * 150) * (.82 + strength * .16),
    vy: (270 + Math.random() * 190) * (.84 + strength * .18),
    life: 0,
    maxLife: .48 + Math.random() * .34,
    power: strength,
    impacted: false
  });
  if (state.cyberGpuMeteors.length > 7) state.cyberGpuMeteors.shift();
}

function sampleColorStops(colors, position) {
  if (!colors.length) return '#ffffff';
  if (colors.length === 1) return colors[0];
  const wrapped = ((position % 1) + 1) % 1;
  const scaled = wrapped * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(scaled));
  return mixHex(colors[index], colors[index + 1], scaled - index);
}

function drawCyber(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const profile = currentProfile();
  const cx = w * .52;
  const cy = h * (state.cyberCam === 'low' ? .6 : .465);
  const columnCount = Math.max(1200, Math.min(9000, Math.round(getTune('cyber', 'grid'))));
  const layout = cyberGridLayout(columnCount);
  const reliefTune = getTune('cyber', 'relief') / 100;
  const columnTune = getTune('cyber', 'column') / 100;
  const swirlTune = getTune('cyber', 'swirl') / 100;
  const rippleSpeedTune = getTune('cyber', 'rippleSpeed') / 100;
  const meteorTune = getTune('cyber', 'meteor') / 100;
  const bloomTune = getTune('cyber', 'bloom') / 100;
  const modelWidth = 840;
  const spacing = modelWidth / Math.max(1, layout.side - 1);
  const half = modelWidth * .5;
  const maxHeight = Math.min(w, h) * .175;
  const cam = cyberCamera();
  const spectrumColors = cyberPaletteColors();
  const colorWheel = Array.from({ length: 56 }, (_, index) => sampleColorStops(spectrumColors, index / 55));

  for (let index = state.cyberRipples.length - 1; index >= 0; index -= 1) {
    const ripple = state.cyberRipples[index];
    ripple.r += ripple.speed * rippleSpeedTune * state.dt;
    ripple.alpha *= Math.pow(.94, state.dt * 60);
    if (ripple.alpha < .04 || ripple.r > half * 1.35) state.cyberRipples.splice(index, 1);
  }

  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  const veil = ctx.createRadialGradient(cx, cy, Math.min(w, h) * .09, cx, cy, Math.max(w, h) * .66);
  veil.addColorStop(0, rgba(spectrumColors[2] || spectrumColors[1], .045 * intensity));
  veil.addColorStop(.48, rgba(mixHex(spectrumColors[0], '#08050d', .5), .19 * intensity));
  veil.addColorStop(1, rgba('#09050f', .82 * intensity));
  ctx.fillStyle = veil;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'screen';
  const floorGlow = ctx.createRadialGradient(cx, cy + h * .12, 0, cx, cy + h * .12, Math.max(w, h) * .46);
  floorGlow.addColorStop(0, rgba(spectrumColors[spectrumColors.length - 1], (.045 + state.smoothedLow * .08) * intensity * Math.max(.2, bloomTune)));
  floorGlow.addColorStop(.58, rgba(spectrumColors[Math.floor(spectrumColors.length / 2)], (.018 + state.smoothedMid * .035) * intensity * Math.max(.16, bloomTune)));
  floorGlow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = floorGlow;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const segs = profile.segments;
  ctx.globalCompositeOperation = 'screen';
  for (let bandIndex = 0; bandIndex < 8; bandIndex += 1) {
    const bandEnergy = state.smoothedBands[bandIndex] || 0;
    if (bandEnergy < .045) continue;
    const target = cyberHotspotCenter(bandIndex, now);
    const radius = target.radius * half * .96;
    const point = projectCyberPoint(
      Math.cos(target.angle) * radius,
      -maxHeight * (.18 + bandEnergy * .92),
      Math.sin(target.angle) * radius,
      cam,
      cx,
      cy
    );
    if (!point) continue;
    const glowRadius = 22 + bandEnergy * 76;
    const glowColor = sampleColorStops(spectrumColors, Math.min(1, bandIndex / 9 + bandEnergy * .18));
    const glow = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, glowRadius);
    glow.addColorStop(0, rgba('#fff8fd', bandEnergy * .105 * bloomTune * intensity));
    glow.addColorStop(.24, rgba(glowColor, bandEnergy * .1 * bloomTune * intensity));
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(point.x - glowRadius, point.y - glowRadius, glowRadius * 2, glowRadius * 2);
  }
  ctx.globalCompositeOperation = 'source-over';

  const cells = [];
  const groups = Array.from({ length: 24 }, () => []);
  for (const gridCell of layout.cells) {
    const { gx, gz } = gridCell;
    const jitterX = (hash(gx * 17.31 + gz * 3.17) - .5) * spacing * .36;
    const jitterZ = (hash(gx * 5.91 + gz * 19.73) - .5) * spacing * .36;
    const lx = (gx - (layout.side - 1) / 2) * spacing + jitterX;
    const lz = (gz - (layout.side - 1) / 2) * spacing + jitterZ;
    const radius = Math.hypot(lx, lz);
    const radiusNorm = radius / (half * .96);
    const angle = Math.atan2(lz, lx);
    const bandIndex = cyberBandAt(radiusNorm, angle);
    const bandEnergy = state.smoothedBands[bandIndex] || 0;
    const hotspot = cyberHotspotAt(bandIndex, radiusNorm, angle, now);
    const detail = hash(gx * 7.13 + gz * 13.7);
    let height = cyberFieldHeight(lx, lz, half, now, segs, maxHeight, intensity, swirlTune, reliefTune);
    height *= .88 + detail * .24;
    const spike = bandIndex >= 5 && detail > .972 && bandEnergy > .08;
    if (spike) height = Math.min(maxHeight * 1.5, height * (1.35 + detail * .35));
    for (const ripple of state.cyberRipples) {
      const waveDist = Math.abs(radius - ripple.r);
      if (waveDist < spacing * 2.1) {
        height += (1 - waveDist / (spacing * 2.1)) * ripple.alpha * maxHeight * .13;
      }
    }
    const basePoint = projectCyberPoint(lx, 0, lz, cam, cx, cy);
    const topPoint = projectCyberPoint(lx, -height, lz, cam, cx, cy);
    if (!basePoint || !topPoint) continue;
    const energy = Math.min(1.25, height / maxHeight);
    const radialFade = Math.max(.04, Math.min(1, 1.13 - Math.pow(radius / half, 2.55)));
    const screenSize = Math.max(.85, Math.min(4.1, spacing * topPoint.s * (.28 + columnTune * .45)));
    const tier = energy > .68 || hotspot * bandEnergy > .34 ? 2 : energy > .2 ? 1 : 0;
    const cell = {
      basePoint,
      topPoint,
      energy,
      radialFade,
      screenSize: spike ? screenSize * .72 : screenSize,
      bandIndex,
      bandEnergy,
      hotspot,
      spike
    };
    cells.push(cell);
    groups[bandIndex * 3 + tier].push(cell);
  }

  ctx.lineCap = 'square';
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    if (!group.length) continue;
    const bandIndex = Math.floor(groupIndex / 3);
    const tier = groupIndex % 3;
    const colorPosition = Math.min(1, bandIndex / 7 * .62 + tier * .17);
    const color = colorWheel[Math.round(colorPosition * 55)];
    ctx.beginPath();
    for (const cell of group) {
      if (Math.abs(cell.basePoint.y - cell.topPoint.y) < .7) continue;
      ctx.moveTo(cell.basePoint.x, cell.basePoint.y);
      ctx.lineTo(cell.topPoint.x, cell.topPoint.y);
    }
    ctx.lineWidth = Math.max(.65, Math.min(2.2, group[0].screenSize * (.34 + tier * .08)));
    ctx.strokeStyle = rgba(
      mixHex(color, tier === 2 ? '#351a42' : '#08050d', tier === 2 ? .48 : .68),
      (.18 + tier * .15) * intensity
    );
    ctx.stroke();

    ctx.beginPath();
    for (const cell of group) {
      const size = cell.screenSize * (tier === 2 ? 1.08 : 1);
      ctx.rect(cell.topPoint.x - size * .5, cell.topPoint.y - size * .5, size, size);
    }
    const topColor = tier === 2
      ? mixHex(color, '#fff9fc', .62)
      : tier === 1 ? mixHex(color, '#e3cae8', .18) : mixHex(color, '#100916', .48);
    ctx.fillStyle = rgba(topColor, (.25 + tier * .28) * intensity);
    ctx.fill();
  }

  ctx.globalCompositeOperation = 'screen';
  ctx.beginPath();
  for (const cell of cells) {
    if (cell.hotspot * cell.bandEnergy < .22 && cell.energy < .76 && !cell.spike) continue;
    const size = cell.screenSize * (1.05 + Math.min(.55, cell.hotspot * .6));
    ctx.rect(cell.topPoint.x - size * .5, cell.topPoint.y - size * .5, size, size);
  }
  ctx.fillStyle = rgba('#fff3fb', .52 * intensity * Math.max(.35, bloomTune));
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';

  if (meteorTune > 0 && now - state.lastMeteor > 3600 / Math.max(.2, meteorTune)) {
    state.lastMeteor = now;
    state.cyberMeteors.push({
      x: (hash(now * .01) - .5) * half * 2.2,
      z: (hash(now * .02) - .5) * half * 2,
      y: -maxHeight * (1.6 + hash(now * .025) * .6),
      vx: (hash(now * .03) - .5) * 120,
      vy: 460 + hash(now * .04) * 260
    });
  }
  for (let index = state.cyberMeteors.length - 1; index >= 0; index -= 1) {
    const meteor = state.cyberMeteors[index];
    meteor.x += meteor.vx * state.dt;
    meteor.y += meteor.vy * state.dt;
    const head = projectCyberPoint(meteor.x, meteor.y, meteor.z, cam, cx, cy);
    const tail = projectCyberPoint(meteor.x - meteor.vx * .18, meteor.y - meteor.vy * .18, meteor.z, cam, cx, cy);
    if (!head || !tail || meteor.y > 0) {
      state.cyberMeteors.splice(index, 1);
      continue;
    }
    const streak = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    streak.addColorStop(0, 'rgba(255,255,255,0)');
    streak.addColorStop(1, rgba('#fff0fb', .68 * intensity * head.fog));
    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.lineTo(head.x, head.y);
    ctx.strokeStyle = streak;
    ctx.lineWidth = Math.max(.8, 2.2 * head.s);
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------- 星云呼吸 3D：体积尘埃球壳随中频吞吐 ---------- */

const nebulaDust = Array.from({ length: 900 }, (_, index) => ({
  theta: hash(index * 3.3) * Math.PI * 2,
  phi: Math.acos(2 * hash(index * 7.7) - 1),
  radius: .55 + hash(index * 5.1) * .55,
  size: .6 + hash(index * 9.3) * 2.2,
  speed: .5 + hash(index * 11.7) * .8,
  alt: index % 3
}));

function drawNebula(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const palette = THEMES[state.theme];
  const profile = currentProfile();
  const cx = w * (.5 - state.parallaxX * .018);
  const cy = h * (.44 - state.parallaxY * .014);
  const pointsTune = getTune('nebula', 'points') / 100;
  const breathTune = getTune('nebula', 'breath') / 100;
  const baseRadius = Math.min(w, h) * .42;
  const breath = 1 + (state.smoothedMid * .35 + state.beatFlash * .12) * breathTune;
  const spin = state.nebulaSpin;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  // 星云核心
  const corePoint = project3D(0, 0, 620, cx, cy);
  if (corePoint) {
    const coreRadius = Math.max(10, baseRadius * .5 * breath * corePoint.s);
    const core = ctx.createRadialGradient(corePoint.x, corePoint.y, 0, corePoint.x, corePoint.y, coreRadius);
    core.addColorStop(0, rgba(palette.accent, (.12 + state.smoothedMid * .22) * intensity * corePoint.fog));
    core.addColorStop(.5, rgba(palette.accent2, (.05 + state.smoothedLow * .1) * intensity * corePoint.fog));
    core.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(corePoint.x, corePoint.y, coreRadius, 0, Math.PI * 2);
    ctx.fill();
  }
  // A few transformed radial volumes create coherent cloud masses behind the
  // motes. Their count is quality bounded, so the scene gains depth without
  // turning every particle into an expensive gradient.
  const cloudCount = state.qualityLevel === 0 ? 3 : state.qualityLevel === 1 ? 4 : 5;
  for (let cloud = 0; cloud < cloudCount; cloud += 1) {
    const seed = hash(cloud * 9.73 + 2.1);
    const angle = spin * (.42 + seed * .35) + cloud * 1.67;
    const orbit = baseRadius * (.16 + seed * .42) * breath;
    const x = cx + Math.cos(angle) * orbit;
    const y = cy + Math.sin(angle * .83) * orbit * .48;
    const radius = baseRadius * (.2 + hash(cloud * 4.37) * .18) * breath;
    const cloudColor = cloud % 2 ? palette.accent2 : mixHex(palette.accent, '#c8d6ef', .22);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle * .34);
    ctx.scale(1.42 + seed * .5, .48 + seed * .2);
    const volume = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    volume.addColorStop(0, rgba(cloudColor, (.060 + state.smoothedMid * .075) * intensity));
    volume.addColorStop(.42, rgba(cloudColor, (.028 + state.smoothedLow * .030) * intensity));
    volume.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = volume;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
    ctx.globalCompositeOperation = 'source-over';
    const dustLane = ctx.createRadialGradient(-radius*.12,radius*.08,0,0,0,radius*.75);
    dustLane.addColorStop(0,'rgba(4,6,15,.20)');dustLane.addColorStop(1,'rgba(4,6,15,0)');
    ctx.fillStyle=dustLane;ctx.fillRect(-radius,-radius,radius*2,radius*2);
    ctx.restore();
  }
  const count = Math.min(nebulaDust.length, Math.round((profile.particles * 6) * pointsTune));
  for (let index = 0; index < count; index += 1) {
    const dust = nebulaDust[index];
    const theta = dust.theta + spin * dust.speed;
    const filament = 1 + .10 * Math.sin(dust.phi * 5 + dust.theta * 3)
      + .055 * Math.cos(dust.theta * 7 - dust.phi * 2);
    const radius = baseRadius * dust.radius * breath * filament;
    const x = radius * Math.sin(dust.phi) * Math.cos(theta);
    const y = radius * Math.cos(dust.phi) * .58
      + Math.sin(dust.theta * 2 + dust.phi) * radius * .12;
    const z = 620 + radius * Math.sin(dust.phi) * Math.sin(theta);
    const point = project3D(x, y, z, cx, cy);
    if (!point) continue;
    const twinkle = dust.alt === 0 ? state.smoothedHigh * .4 : 0;
    const color = dust.alt === 1 ? palette.accent2 : dust.alt === 2 ? mixHex(palette.accent, '#ffffff', .35) : palette.accent;
    ctx.beginPath();
    ctx.arc(point.x, point.y, (dust.size + state.smoothedMid * 1.4) * point.s * 1.8, 0, Math.PI * 2);
    ctx.fillStyle = rgba(color, Math.min(1, (.1 + state.smoothedMid * .3 + twinkle) * intensity * point.fog));
    ctx.fill();
  }
  ctx.restore();
}

const particles = Array.from({ length: 112 }, (_, index) => ({
  x: hash(index * 3.1),
  y: hash(index * 7.7),
  z: .25 + hash(index * 11.9) * .75,
  drift: .15 + hash(index * 2.9) * .55
}));

function spawnStormSplash() {
  if (state.stormSplashes.length >= 14) state.stormSplashes.shift();
  state.stormSplashes.push({
    x: Math.random(),
    born: performance.now(),
    power: .5 + state.smoothedLow
  });
}

function organicParticleFlow(index, now, speed = 1) {
  const phase = index * 1.61803398875;
  const time = now * .0001 * speed;
  return Math.sin(time * .73 + phase) * .56
    + Math.sin(time * 1.91 + phase * 2.37) * .29
    + Math.cos(time * .31 - phase * 1.13) * .15;
}

function drawVolumetricVeil(now, intensity, mode) {
  window.OpticalParticles.renderMist(ctx, mode, {
    now, intensity, width: state.viewportWidth, height: state.viewportHeight,
    quality: sceneEffectsLevel(), reduced: !motionAllowed(),
    flow: mode === 'mist' ? getTune('atm:mist', 'flow') / 100 : 1,
    depth: mode === 'haze' ? getTune('atm:haze', 'depth') / 100 : 1
  });
}

const PARTICLE_TRAVEL_TUNES = { storm: 'power', wind: 'gust', embers: 'lift', bubbles: 'float', comets: 'speed', snow: 'drift' };

function expansionFrame(now, intensity, scene) {
  const frame = { scene, now: now / 1000, dt: state.dt, width: state.viewportWidth, height: state.viewportHeight,
    quality: state.qualityLevel, intensity, reduced: !motionAllowed(), comfortMotion: state.comfortMotion,
    low: state.smoothedLow, mid: state.smoothedMid, high: state.smoothedHigh, bursts: state.sceneBursts,
    tuneScene: key => getTune(scene, key) / 100, tuneParticle: key => getTune(`atm:${scene}`, key) / 100 * (key === 'density' ? effectiveVisualDensity() / 100 : 1) };
  for (const def of TUNE_DEFS[scene] || []) frame[def.key] = getTune(scene, def.key) / 100;
  return frame;
}

let roomAtmospherePainted = false;
let roomAtmospherePaintAt = 0;
function drawRoomAtmosphere(now,basaltVisible,bambooVisible) {
  const layer=$('#roomAtmosphere');if(!layer)return;
  const changed = layer.dataset.atmosphere !== state.atmosphere;
  if (changed) layer.dataset.atmosphere=state.atmosphere;
  if (layer.dataset.view !== state.activeView) layer.dataset.view=state.activeView;
  const intensity=.65*Math.max(0,Math.min(1,state.intensity/100));
  if (state.atmosphere==='none'||intensity===0||basaltVisible&&state.atmosphere==='cooling_scales'
      ||bambooVisible&&state.atmosphere==='bamboo_leaves') {
    if (roomAtmospherePainted) layer.getContext('2d').clearRect(0,0,layer.width,layer.height);
    roomAtmospherePainted = false;
    roomAtmospherePaintAt = 0;
    SceneTransitions.startAtmosphere(motionAllowed());
    return;
  }
  const w=state.viewportWidth,h=state.viewportHeight;
  const dpr=Math.min(devicePixelRatio,currentProfile().dpr,Math.sqrt(2000000/Math.max(1,w*h)));
  const width=Math.round(w*dpr),height=Math.round(h*dpr);
  const resized=layer.width!==width||layer.height!==height;
  // During a paper turn the sheet, lyrics and camera retain the full frame budget.
  if (!changed && !resized && BookStage.transitioning && now-roomAtmospherePaintAt<1000/24) return;
  if(resized){layer.width=width;layer.height=height;}
  const original=ctx;ctx=layer.getContext('2d');ctx.save();ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';ctx.filter='none';ctx.clearRect(0,0,w,h);
  roomAtmospherePainted = true;
  const frameDelta = state.dt;
  state.dt = roomAtmospherePaintAt ? Math.max(0,Math.min(.05,(now-roomAtmospherePaintAt)/1000)) : frameDelta;
  roomAtmospherePaintAt = now;
  try{drawParticles(now,intensity);if(state.atmosphere==='glass')drawGlassRain(now,intensity);if(state.atmosphere==='sakura')drawSakura(now,intensity);}
  finally{state.dt=frameDelta;ctx.restore();ctx=original;}
  SceneTransitions.startAtmosphere(motionAllowed());
}

function drawParticles(now, intensity) {
  if (['none', 'glass', 'sakura'].includes(state.atmosphere)) return;
  const effects = sceneEffectsLevel();
  if (window.ResonanceField.modes.includes(state.atmosphere)) {
    const scope=`atm:${state.atmosphere}`,features=state.visualFeatures||{};
    window.ResonanceField.render(ctx,state.atmosphere,{
      now,intensity,width:state.viewportWidth,height:state.viewportHeight,quality:effects,
      reduced:!motionAllowed(),playing:state.playing,
      low:features.low||0,mid:features.mid||0,high:features.high||0,
      speed:getTune(scope,'speed')/100,density:getTune(scope,'density')/100*effectiveVisualDensity()/100,
      size:getTune(scope,'size')/100,response:getTune(scope,'response')/100,tint:THEMES[state.theme].rgb
    });return;
  }
  if (['frost_needles','ink_granules','cooling_scales','bamboo_leaves'].includes(state.atmosphere)) {
    const frame=nextSceneFrame(now,intensity),scope=`atm:${state.atmosphere}`;
    frame.quality=effects;
    frame.density=getTune(scope,'density')/100*effectiveVisualDensity()/100;
    frame.speed=getTune(scope,'speed')/100;frame.size=getTune(scope,'size')/100;
    window.NextScenes.renderParticles(ctx,state.atmosphere,frame);return;
  }
  if (['tidal', 'reeds'].includes(state.atmosphere)) {
    const frame = expansionFrame(now, intensity, state.atmosphere);
    frame.quality = effects;
    frame.density = getTune(`atm:${state.atmosphere}`, 'density') / 100 * effectiveVisualDensity() / 100;
    frame.size = getTune(`atm:${state.atmosphere}`, 'size') / 100;
    frame.speed = getTune(`atm:${state.atmosphere}`, 'speed') / 100;
    window.LandscapeScenes.renderParticles(ctx, frame);
    return;
  }
  if (state.atmosphere === 'titanium') {
    window.TitaniumScene.renderParticles(ctx, {
      now, intensity, width: state.viewportWidth, height: state.viewportHeight,
      quality: effects, reduced: !motionAllowed(),
      speed: getTune('atm:titanium', 'speed') / 100,
      density: getTune('atm:titanium', 'density') / 100 * effectiveVisualDensity() / 100,
      size: getTune('atm:titanium', 'size') / 100
    });
    return;
  }
  if (['bio', 'ions', 'lens'].includes(state.atmosphere)) {
    const scope = `atm:${state.atmosphere}`;
    window.OpticalParticles.render(ctx, state.atmosphere, {
      now, intensity, width: state.viewportWidth, height: state.viewportHeight,
      quality: effects, reduced: !motionAllowed(), visualDensity: effectiveVisualDensity() / 100,
      low: state.smoothedLow, mid: state.smoothedMid, high: state.smoothedHigh,
      speed: getTune(scope, 'speed') / 100, density: getTune(scope, 'density') / 100, size: getTune(scope, 'size') / 100
    });
    return;
  }
  ctx.save();
  if (state.atmosphere === 'mist' || state.atmosphere === 'haze') {
    drawVolumetricVeil(now, intensity, state.atmosphere);
    ctx.restore();
    return;
  }
  const palette = THEMES[state.theme];
  const profile = QUALITY_PROFILES[effects];
  const eco = effects === 0;
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const count = Math.min(particles.length, Math.round(profile.particles * effectiveVisualDensity() / 100));
  const travelKey = PARTICLE_TRAVEL_TUNES[state.atmosphere];
  const travelSpeed = travelKey ? getTune(`atm:${state.atmosphere}`, travelKey) / 100 : 1;
  const motion = travelKey ? window.ParticleMotion.advance(state.atmosphere, now, {
    speed: travelSpeed, low: state.smoothedLow, mid: state.smoothedMid, reduced: !motionAllowed()
  }) : null;
  const moonTime = state.atmosphere === 'moondust'
    ? window.AtelierScenes.timeFor('particle:moondust', now, getTune('atm:moondust', 'drift') / 100, !motionAllowed()) * 1000
    : now;
  ctx.globalCompositeOperation = 'screen';
  for (let index = 0; index < count; index += 1) {
    const particle = particles[index];
    if (state.atmosphere === 'storm') {
      const now = motion.time;
      const powerTune = travelSpeed;
      const depth = particle.z;
      const speed = .00022 * (.55 + depth * .75);
      const slant = (.24 + state.smoothedLow * .28 + hash(index * 8.7) * .13) * powerTune;
      const cycle = ((particle.y + motion.travel * speed * particle.drift) % 1 + 1) % 1;
      const envelope = Math.min(1, cycle * 12, (1 - cycle) * 10);
      const turbulence = organicParticleFlow(index + 131, now, .64) * (3 + depth * 8);
      const driftSlant = .24 + hash(index * 8.7) * .13;
      const px = ((particle.x * w + turbulence - cycle * h * driftSlant + w) % w + w) % w;
      const y = cycle * h * 1.06 - h * .03;
      const length = (18 + Math.pow(depth, 1.4) * 42 + state.smoothedHigh * 22) * powerTune;
      ctx.beginPath();
      ctx.moveTo(px, y);
      ctx.lineTo(px - length * slant, y + length);
      ctx.strokeStyle = rgba('#c8dcfa', (.032 + state.smoothedHigh * .105) * depth * envelope * intensity);
      ctx.lineWidth = .35 + depth * 1.05;
      ctx.stroke();
      continue;
    }
    if (state.atmosphere === 'wind') {
      const now = motion.time;
      const depth = particle.z;
      const gust = motion.rate;
      const travelSpan = w + 180;
      const travel = (particle.x * travelSpan + motion.travel * .011 * particle.drift * (1 + depth * .45)) % travelSpan;
      const life = travel / travelSpan;
      const envelope = Math.min(1, life * 9, (1 - life) * 8);
      const flow = organicParticleFlow(index + 173, now, .45 + particle.drift * .25);
      const x = travel - 90;
      const y = ((particle.y * h) + flow * (10 + depth * 31) + h) % h;
      const length = 12 + depth * 31 + gust * 3.2;
      const lift = flow * .055 - state.smoothedHigh * .07;
      ctx.beginPath();
      ctx.moveTo(x, y);
      if (!eco && depth > .58) {
        ctx.quadraticCurveTo(x + length * .48, y + flow * 2.2, x + length, y + length * lift);
      } else {
        ctx.lineTo(x + length, y + length * lift);
      }
      ctx.strokeStyle = rgba(mixHex(palette.accent, '#dce7ff', .2), (.022 + state.smoothedLow * .07 + state.smoothedHigh * .045) * depth * envelope * intensity);
      ctx.lineWidth = .3 + depth * .92;
      ctx.stroke();
      continue;
    }
    if (state.atmosphere === 'embers') {
      const now = motion.time;
      const depth = particle.z;
      const cycle = ((particle.y + motion.travel * (.0000065 + particle.drift * .000005)) % 1 + 1) % 1;
      const envelope = Math.min(1, cycle * 7.5, (1 - cycle) * 3.2);
      const flow = organicParticleFlow(index, now, .72 + particle.drift * .42);
      const sway = flow * (10 + depth * 28)
        + Math.sin(now * .00083 + index * 3.1) * (2 + depth * 5);
      const x = ((particle.x * w + sway + w) % w + w) % w;
      const y = h * (1.04 - cycle * 1.12);
      const flickerNoise = .5 + .3 * Math.sin(now * .0027 * particle.drift + index * 1.9)
        + .2 * Math.sin(now * .0061 + index * 4.7);
      const flicker = Math.max(.08, Math.min(1, flickerNoise));
      const alpha = envelope * (.15 + depth * .57) * (.62 + flicker * .38) * intensity;
      const size = .35 + depth * 1.55 + state.smoothedLow * (1.1 + depth * .7);
      const warm = mixHex(index % 5 ? '#ef8c3b' : '#ffd18a', palette.accent, .12);

      // The short curved trail establishes upward velocity; only near embers
      // receive a glow, keeping the effect dimensional and inexpensive.
      const trailLength = (4 + depth * 17) * (1 + state.smoothedLow * .28);
      const trail = ctx.createLinearGradient(x, y + trailLength, x, y);
      trail.addColorStop(0, 'rgba(0,0,0,0)');
      trail.addColorStop(.72, rgba(warm, alpha * .13));
      trail.addColorStop(1, rgba('#ffe0aa', alpha * .42));
      ctx.beginPath();
      ctx.moveTo(x - sway * .018, y + trailLength);
      ctx.quadraticCurveTo(x + Math.sin(index) * 1.5, y + trailLength * .44, x, y);
      ctx.strokeStyle = trail;
      ctx.lineWidth = .3 + depth * .65;
      ctx.stroke();

      if (depth > .58 && (index % 2 === 0 || state.qualityLevel > 1)) {
        const glowRadius = size * (3.4 + flicker * 1.2);
        const emberGlow = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
        emberGlow.addColorStop(0, rgba('#fff1c6', alpha * .24));
        emberGlow.addColorStop(.24, rgba(warm, alpha * .11));
        emberGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = emberGlow;
        ctx.beginPath();
        ctx.arc(x, y, glowRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = rgba(index % 4 ? '#ffd9a0' : '#fff1c7', Math.min(.9, alpha));
      ctx.beginPath();
      ctx.ellipse(x, y, size * (.32 + flicker * .2), size * (1.05 + particle.drift), Math.sin(index * 2.3) * .24, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    if (state.atmosphere === 'bubbles') {
      const now = motion.time;
      const depth = particle.z;
      const cycle = ((particle.y + motion.travel * (.0000038 + particle.drift * .0000045) * (.72 + depth * .48)) % 1 + 1) % 1;
      const envelope = Math.min(1, cycle * 9, (1 - cycle) * 7);
      const flowNoise = organicParticleFlow(index, now, .62 + particle.drift * .28);
      const wobble = flowNoise * (9 + depth * 30)
        + Math.sin(now * .00013 + index * 4.2) * (3 + depth * 7);
      const x = ((particle.x * w + wobble + w) % w + w) % w;
      const y = h * (1.08 - cycle * 1.18);
      const size = 1.45 + Math.pow(depth, 1.7) * 9.8 + state.smoothedMid * (1.4 + depth * 2.4);
      const squash = .9 + Math.sin(now * .00072 * particle.drift + index * 2.7) * .045;
      const rotation = Math.sin(now * .00019 + index) * .12;
      const rimColor = mixHex('#cceaf1', palette.accent, .16);
      const backRim = mixHex('#7fa6bc', palette.accent2, .14);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rotation);
      ctx.scale(1 / squash, squash);

      // A faint interior refraction is reserved for large foreground bubbles.
      if (depth > .62 && (index % 3 === 0 || state.qualityLevel > 1)) {
        const bubble = ctx.createRadialGradient(-size * .28, -size * .32, size * .06, 0, 0, size);
        bubble.addColorStop(0, rgba('#ffffff', .17 * depth * envelope * intensity));
        bubble.addColorStop(.25, rgba(rimColor, .028 * depth * envelope * intensity));
        bubble.addColorStop(.68, 'rgba(0,0,0,0)');
        bubble.addColorStop(.92, rgba(backRim, .075 * depth * envelope * intensity));
        bubble.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = bubble;
        ctx.beginPath();
        ctx.arc(0, 0, size, 0, Math.PI * 2);
        ctx.fill();
      }

      // Broken front and rear arcs look like a refractive membrane instead of
      // a perfect UI circle.
      ctx.beginPath();
      ctx.arc(0, 0, size, Math.PI * 1.08, Math.PI * 1.82);
      ctx.strokeStyle = rgba(rimColor, (.082 + state.smoothedHigh * .075) * depth * envelope * intensity);
      ctx.lineWidth = .35 + depth * .48;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, size, Math.PI * .02, Math.PI * .66);
      ctx.strokeStyle = rgba(backRim, (.034 + state.smoothedMid * .035) * depth * envelope * intensity);
      ctx.lineWidth = .3 + depth * .32;
      ctx.stroke();

      const highlightSize = Math.max(.45, size * .12);
      ctx.fillStyle = rgba('#f1fcff', (.12 + state.smoothedHigh * .09) * depth * envelope * intensity);
      ctx.beginPath();
      ctx.ellipse(-size * .34, -size * .38, highlightSize * .55, highlightSize, -.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }
    if (state.atmosphere === 'comets') {
      const travelSpan = w + h + 280;
      const travel = (motion.travel * .045 * particle.drift + particle.x * (w + h)) % travelSpan;
      const life = travel / travelSpan;
      const envelope = Math.min(1, life * 13, (1 - life) * 11);
      const x = travel - h * .25;
      const y = particle.y * h + travel * .22 - h * .22;
      const length = 18 + particle.z * 46 + state.smoothedHigh * 34;
      const gradient = ctx.createLinearGradient(x - length, y - length * .22, x, y);
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(1, rgba(palette.highlight, (.05 + state.smoothedHigh * .2) * particle.z * envelope * intensity));
      ctx.beginPath();
      ctx.moveTo(x - length, y - length * .22);
      ctx.lineTo(x, y);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = .65 + particle.z;
      ctx.stroke();
      continue;
    }
    if (state.atmosphere === 'prisms') {
      const spark = getTune('atm:prisms', 'spark') / 100;
      const depth = particle.z;
      const flow = organicParticleFlow(index + 19, now, .38 + particle.drift * .3);
      const x = ((particle.x * w) + flow * (12 + depth * 32) + w) % w;
      const y = ((particle.y * h) - now * .0032 * particle.drift
        + Math.cos(now * .00012 + index * 1.73) * (4 + depth * 13) + h) % h;
      const flash = Math.pow(.5 + .5 * Math.sin(now * .0017 * particle.drift + index * 2.8), 6);
      const size = 1.7 + depth * 5.6 + state.smoothedHigh * 6.5;
      const prismColor = index % 2 ? palette.accent : palette.accent2;
      if (!eco && depth > .62 && index % 4 === 0 && flash > .16) {
        const streak = size * (2.2 + flash * 2.8);
        const spectral = ctx.createLinearGradient(x - streak, y + streak * .22, x + streak, y - streak * .22);
        spectral.addColorStop(0, 'rgba(0,0,0,0)');
        spectral.addColorStop(.46, rgba(prismColor, flash * .035 * depth * spark * intensity));
        spectral.addColorStop(.52, rgba('#ffffff', flash * .11 * depth * spark * intensity));
        spectral.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.beginPath();
        ctx.moveTo(x - streak, y + streak * .22);
        ctx.lineTo(x + streak, y - streak * .22);
        ctx.strokeStyle = spectral;
        ctx.lineWidth = .45 + depth * .4;
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(now * .00014 * particle.drift + index + flow * .08);
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * .72, size * .68);
      ctx.lineTo(-size * .72, size * .68);
      ctx.closePath();
      ctx.strokeStyle = rgba(prismColor, (.016 + flash * .15 + state.smoothedHigh * .085) * depth * spark * intensity);
      ctx.lineWidth = .42 + depth * .3;
      ctx.stroke();
      ctx.restore();
      continue;
    }
    if (state.atmosphere === 'moondust') {
      const depth = particle.z;
      const depthSpeed = .35 + depth * .9;
      const flowNoise = organicParticleFlow(index, moonTime, .3 + particle.drift * .22);
      const xDrift = flowNoise * (11 + depth * 49)
        + Math.sin(moonTime * .000019 + index * 3.8) * (5 + depth * 13);
      const x = ((particle.x * w + xDrift + w) % w + w) % w;
      const yDrift = Math.cos(moonTime * .000041 * particle.drift + index * 2.11) * (5 + depth * 19);
      const y = ((particle.y * h - moonTime * .0018 * particle.drift * depthSpeed + yDrift + h) % h + h) % h;
      ctx.globalAlpha = Math.min(1, x / 28, (w - x) / 28, y / 28, (h - y) / 28);
      const pulse = .5 + .5 * Math.sin(moonTime * (.00038 + particle.drift * .00019) + index * 2.17);
      const rareFlash = Math.pow(pulse, 8);
      const size = .28 + Math.pow(depth, 1.45) * 1.75;
      const dustColor = mixHex('#dbe5ff', palette.accent2, .28);

      if (depth > .56 && (index % 3 === 0 || state.qualityLevel > 1)) {
        const haloRadius = size * (3.2 + rareFlash * 1.8);
        const halo = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
        halo.addColorStop(0, rgba('#ffffff', (.09 + rareFlash * .105) * depth * intensity));
        halo.addColorStop(.28, rgba(dustColor, (.024 + pulse * .034) * depth * intensity));
        halo.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      const alpha = (.09 + pulse * .15 + state.smoothedHigh * .06) * (.25 + depth * .75) * intensity;
      ctx.fillStyle = rgba(mixHex('#f6f8ff', dustColor, .28), alpha);
      ctx.beginPath();
      ctx.ellipse(x, y, size * (.65 + pulse * .18), size, index * .37, 0, Math.PI * 2);
      ctx.fill();

      // Only rare near motes diffract into a tiny cross; most remain soft,
      // preserving a dusty atmosphere instead of a field of identical stars.
      if (!eco && depth > .72 && hash(index * 12.7) > .78 && rareFlash > .3) {
        const flare = size * (2.3 + rareFlash * 2);
        ctx.beginPath();
        ctx.moveTo(x - flare, y);
        ctx.lineTo(x + flare, y);
        ctx.moveTo(x, y - flare * .55);
        ctx.lineTo(x, y + flare * .55);
        ctx.strokeStyle = rgba('#f3f6ff', rareFlash * .075 * depth * intensity);
        ctx.lineWidth = .35;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      continue;
    }
    if (state.atmosphere === 'dust') {
      const visibility = getTune('atm:dust', 'visibility') / 100;
      const depth = particle.z;
      const flow = organicParticleFlow(index + 211, now, .24 + particle.drift * .18);
      const x = ((particle.x * w) + flow * (9 + depth * 42) + w) % w;
      const y = ((particle.y * h) + organicParticleFlow(index + 257, now + 3200, .2) * (6 + depth * 26) + h) % h;
      const beam = Math.max(0, 1 - Math.abs(x / w - .58) / .3);
      const pulse = .72 + Math.sin(now * .00034 + index * 2.7) * .28;
      const size = .22 + Math.pow(depth, 1.55) * 1.45;
      ctx.fillStyle = rgba(mixHex('#e3ded3', palette.highlight, .22), (.012 + beam * .095 * pulse + state.smoothedHigh * .022) * depth * visibility * intensity);
      ctx.beginPath();
      ctx.ellipse(x, y, size * (.68 + pulse * .14), size, flow * .25, 0, Math.PI * 2);
      ctx.fill();
      if (!eco && depth > .68 && index % 7 === 0 && beam > .45) {
        ctx.beginPath();
        ctx.moveTo(x - size * 3.2, y);
        ctx.lineTo(x + size * 3.2, y);
        ctx.strokeStyle = rgba('#f0eadf', beam * pulse * .035 * depth * visibility * intensity);
        ctx.lineWidth = .32;
        ctx.stroke();
      }
      continue;
    }
    if (state.atmosphere === 'snow') {
      const now = motion.time;
      const depth = particle.z;
      const cycle = ((particle.y + motion.travel * (.000006 + particle.drift * .0000065) * (.62 + depth * .55)) % 1 + 1) % 1;
      const envelope = Math.min(1, cycle * 9, (1 - cycle) * 8);
      const flow = organicParticleFlow(index + 307, now, .35 + particle.drift * .25);
      const x = ((particle.x * w) + flow * (12 + depth * 44) + w) % w;
      const y = h * (cycle * 1.08 - .04);
      const turn = now * .00012 * particle.drift + index * .91;
      const size = .45 + Math.pow(depth, 1.45) * 2.45 + state.smoothedHigh * .45;
      const alpha = (.055 + state.smoothedHigh * .105) * depth * envelope * intensity;
      if (!eco && depth > .68 && index % 9 === 0) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(turn);
        ctx.beginPath();
        for (let arm = 0; arm < 3; arm += 1) {
          const angle = arm * Math.PI / 3;
          ctx.moveTo(Math.cos(angle) * -size, Math.sin(angle) * -size);
          ctx.lineTo(Math.cos(angle) * size, Math.sin(angle) * size);
        }
        ctx.strokeStyle = rgba('#edf8ff', alpha * .72);
        ctx.lineWidth = .38 + depth * .25;
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.ellipse(x, y, size * .72, size, turn, 0, Math.PI * 2);
        ctx.fillStyle = rgba('#e9f7ff', alpha);
        ctx.fill();
      }
      continue;
    }
    if (state.atmosphere === 'firefly') {
      const glowTune = getTune('atm:firefly', 'glow') / 100;
      const depth = particle.z;
      const flow = organicParticleFlow(index + 53, now, .5 + particle.drift * .32);
      const x = ((particle.x * w) + flow * (18 + depth * 52) + w) % w;
      const y = ((particle.y * h)
        + organicParticleFlow(index + 91, now + 1900, .34 + particle.drift * .21) * (11 + depth * 31) + h) % h;
      const pulseBase = .5 + .5 * Math.sin(now * (.00072 + particle.drift * .00031) + index * 2.1);
      const pulse = Math.pow(pulseBase, 2.4);
      const alpha = (.025 + pulse * (.065 + state.smoothedMid * .24)) * depth * glowTune * intensity;
      const size = .75 + depth * 1.9 + pulse * 1.05;
      const fireflyColor = mixHex('#ffd98a', palette.accent, .2);
      // Only nearby motes allocate a gradient. Distant ones use one broad fill,
      // keeping the atmosphere lively without multiplying per-frame shaders.
      if (!eco && depth > .55 && index % 5 === 0) {
        const haloRadius = size * (3.2 + pulse * 2.4);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, haloRadius);
        glow.addColorStop(0, rgba('#fff5cf', alpha * .55));
        glow.addColorStop(.2, rgba(fireflyColor, alpha * .28));
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(x, y, haloRadius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, size * (2.2 + pulse), 0, Math.PI * 2);
        ctx.fillStyle = rgba(fireflyColor, alpha * .16);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fillStyle = rgba('#fff0bd', Math.min(1, alpha * 1.72));
      ctx.fill();
      continue;
    }
    if (state.atmosphere === 'sakura') continue; // 落樱由 drawSakura 独立绘制（预渲染花瓣精灵）
    const depth = particle.z;
    const starFlow = organicParticleFlow(index + 349, now, .16 + particle.drift * .12);
    const x = ((particle.x * w) + starFlow * (5 + depth * 18) + w) % w;
    const y = ((particle.y * h) + organicParticleFlow(index + 383, now + 5100, .13) * (4 + depth * 12) + h) % h;
    const pulse = .5 + .5 * Math.sin(now * (.00028 + particle.drift * .00024) + index * 2.41);
    const rareFlash = index % 7 === 0 ? Math.pow(pulse, 7) * state.smoothedHigh : 0;
    const flash = (.055 + pulse * .085 + rareFlash * .72) * getTune('atm:stars', 'twinkle') / 100;
    const size = .35 + Math.pow(depth, 1.5) * 1.65 + rareFlash * 1.2;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = rgba(index % 5 ? palette.accent2 : palette.highlight, flash * depth * intensity);
    ctx.fill();
    if (!eco && depth > .72 && index % 11 === 0 && rareFlash > .08) {
      const flare = size * (2 + rareFlash * 2.4);
      ctx.beginPath();
      ctx.moveTo(x - flare, y);
      ctx.lineTo(x + flare, y);
      ctx.moveTo(x, y - flare * .55);
      ctx.lineTo(x, y + flare * .55);
      ctx.strokeStyle = rgba('#ffffff', rareFlash * .075 * depth * intensity);
      ctx.lineWidth = .34;
      ctx.stroke();
    }
  }
  if (state.atmosphere === 'storm') {
    // 落地水花：节拍触发，三层扩散弧快速渐隐
    for (let index = state.stormSplashes.length - 1; index >= 0; index -= 1) {
      const splash = state.stormSplashes[index];
      const age = (now - splash.born) / 400;
      if (age >= 1) {
        state.stormSplashes.splice(index, 1);
        continue;
      }
      const sx = splash.x * w;
      const sy = h * .97;
      for (let arc = 0; arc < 3; arc += 1) {
        const radius = (6 + arc * 14) * (0.4 + age * 1.4) * splash.power;
        ctx.beginPath();
        ctx.ellipse(sx, sy, radius, radius * .32, 0, Math.PI, Math.PI * 2);
        ctx.strokeStyle = rgba('#bcd7ff', (1 - age) * .22 * intensity / (arc + 1));
        ctx.lineWidth = 1.1 - arc * .25;
        ctx.stroke();
      }
    }
    // 屏幕雨痕：极淡的垂直水迹缓慢下滑
    if (now - state.lastTrailSpawn > 1500 && state.rainTrails.length < Math.round(9 * getTune('atm:storm', 'trails') / 100)) {
      state.lastTrailSpawn = now;
      state.rainTrails.push({ x: Math.random(), y: -.1, len: .06 + Math.random() * .12, alpha: .05 + Math.random() * .05 });
    }
    for (let index = state.rainTrails.length - 1; index >= 0; index -= 1) {
      const trail = state.rainTrails[index];
      trail.y += state.dt * .12;
      if (trail.y > 1.2) {
        state.rainTrails.splice(index, 1);
        continue;
      }
      const tx = (trail.x + Math.sin(now * .0005 + index) * .004) * w;
      const ty = trail.y * h;
      const gradient = ctx.createLinearGradient(tx, ty, tx, ty + trail.len * h);
      gradient.addColorStop(0, 'rgba(0,0,0,0)');
      gradient.addColorStop(.7, rgba('#cfe4ff', trail.alpha * intensity));
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx, ty + trail.len * h);
      ctx.strokeStyle = gradient;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/* ---------- 落樱：贝塞尔花瓣精灵 + 风力飘落 + 落地堆积 ---------- */

// 樱花花瓣轮廓：顶部圆润、外缘带缺口；variant 控制不对称、卷边与侧视差异。
function sakuraPetalPath(size, variant = 0) {
  const s = size;
  const asym = variant === 2 ? .18 : variant === 1 ? -.1 : 0;
  const notch = variant === 1 ? .32 : .18;
  const path = new Path2D();
  path.moveTo(0, -s);
  path.bezierCurveTo(s * (.78 + asym), -s * .96, s * (.94 + asym), s * .02, s * .32, s * .68);
  path.quadraticCurveTo(s * notch, s * .37, 0, s * .53);
  path.quadraticCurveTo(-s * notch, s * .37, -s * .36, s * .64);
  path.bezierCurveTo(-s * (.94 - asym), s * .02, -s * (.78 - asym), -s * .96, 0, -s);
  return path;
}

// 离屏预渲染：4 种尺寸 × 5 种轮廓 × 12 帧翻滚，覆盖远中近景。
const SAKURA_SIZES = [3.2, 4.8, 6.9, 9.4];
const SAKURA_FRAMES = 12;
const SAKURA_VARIANTS = 5;
let sakuraSprites = null;
function buildSakuraSprites() {
  sakuraSprites = SAKURA_SIZES.map((size) => {
    return Array.from({ length: SAKURA_VARIANTS }, (_, variant) => (
      Array.from({ length: SAKURA_FRAMES }, (_, frame) => {
        const frameSize = Math.ceil(size * (variant === 4 ? 5.2 : 3.4));
        const sprite = document.createElement('canvas');
        sprite.width = frameSize;
        sprite.height = frameSize;
        const sctx = sprite.getContext('2d');
        sctx.translate(frameSize / 2, frameSize / 2);
        const phase = (frame / SAKURA_FRAMES) * Math.PI * 2;
        const paintOne = (rotation, x = 0, y = 0, scale = 1) => {
          sctx.save();
          sctx.translate(x, y);
          sctx.rotate(rotation + Math.sin(phase * .73 + variant) * .22);
          const roll = .2 + .8 * Math.abs(Math.cos(phase * 1.17 + variant * .8));
          sctx.scale(scale * (variant === 3 ? .58 : 1), scale * roll);
          sctx.shadowBlur = Math.max(.7, size * .14);
          sctx.shadowColor = 'rgba(255,150,194,.16)';
          const gradient = sctx.createLinearGradient(0, -size, 0, size);
          gradient.addColorStop(0, '#fff8fc');
          gradient.addColorStop(.48, variant === 2 ? '#ffddea' : '#ffd3e3');
          gradient.addColorStop(1, '#ee94b6');
          sctx.fillStyle = gradient;
          sctx.fill(sakuraPetalPath(size, variant));
          sctx.shadowBlur = 0;
          sctx.strokeStyle = 'rgba(255,244,249,.2)';
          sctx.lineWidth = Math.max(.3, size * .035);
          sctx.stroke(sakuraPetalPath(size, variant));
          sctx.beginPath();
          sctx.moveTo(0, size * .42);
          sctx.quadraticCurveTo(size * .05, 0, size * .08, -size * .58);
          sctx.strokeStyle = 'rgba(181,75,117,.3)';
          sctx.lineWidth = Math.max(.45, size * .055);
          sctx.stroke();
          sctx.restore();
        };
        if (variant === 4) {
          paintOne(-.72, -size * .56, size * .1, .62);
          paintOne(.08, 0, -size * .24, .72);
          paintOne(.82, size * .58, size * .14, .58);
        } else {
          paintOne(phase * .42);
        }
        return sprite;
      })
    ));
  });
}

function spawnSakuraPetal(atTop) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const depth = Math.random();
  const variantRoll = Math.random();
  return {
    x: Math.random() * w * 1.1 - w * .05,
    y: atTop ? -12 - Math.random() * 60 : Math.random() * h,
    depth,
    vy: 10 + depth * 34 + Math.random() * 12,
    frame: Math.floor(Math.random() * SAKURA_FRAMES),
    frameSpeed: 3.5 + Math.random() * 8,
    frameAcc: 0,
    sizeIndex: depth < .28
      ? Math.floor(Math.random() * 2)
      : depth > .78 ? 2 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2),
    variant: variantRoll > .988 ? 4 : Math.floor(Math.random() * 4),
    sway: Math.random() * Math.PI * 2,
    swaySpeed: .55 + Math.random() * 1.8,
    spin: Math.random() * Math.PI * 2,
    spinSpeed: (Math.random() - .5) * (1.1 + depth * 1.6),
    eddy: Math.random() * Math.PI * 2,
    landed: 0
  };
}

function drawSakura(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  if (!sakuraSprites) buildSakuraSprites();
  const countTune = getTune('atm:sakura', 'count') / 100;
  const sizeTune = getTune('atm:sakura', 'size') / 100;
  const windTune = getTune('atm:sakura', 'wind') / 100;
  const depthTune = getTune('atm:sakura', 'depth') / 100;
  const cap = [78, 118, 168][sceneEffectsLevel()];
  const target = Math.min(cap, Math.round(68 * countTune * effectiveVisualDensity() / 100));
  while (state.sakuraPetals.length < target) state.sakuraPetals.push(spawnSakuraPetal(false));
  if (state.sakuraPetals.length > target) state.sakuraPetals.length = target;
  const gustEnvelope = .5 + .5 * Math.sin(now * .00017 + Math.sin(now * .000071));
  const gust = (Math.sin(now * .00039) * 18 * gustEnvelope + Math.sin(now * .00107) * 6 + state.smoothedLow * 48) * windTune;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  // 月夜薄雾、远景散景与枝影先建立空间层次，花瓣只是氛围的一部分。
  const haze = ctx.createRadialGradient(w * .68, h * .18, 0, w * .68, h * .18, Math.max(w, h) * .72);
  haze.addColorStop(0, `rgba(255,187,222,${.055 * intensity})`);
  haze.addColorStop(.38, `rgba(119,76,167,${.035 * intensity})`);
  haze.addColorStop(1, 'rgba(8,4,14,0)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.filter = 'blur(13px)';
  for (let index = 0; index < 11; index += 1) {
    const bx = hash(index * 14.7) * w;
    const by = hash(index * 8.31 + 4) * h * .72;
    const radius = 8 + hash(index * 19.1) * 34;
    const pulse = .72 + Math.sin(now * .00024 + index) * .18;
    ctx.beginPath();
    ctx.arc(bx, by, radius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(${index % 3 ? '255,151,205' : '190,163,255'},${.012 * pulse * intensity})`;
    ctx.fill();
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = `rgba(22,10,27,${.2 * intensity})`;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(5, w * .009);
  ctx.beginPath();
  ctx.moveTo(w * 1.02, h * .03);
  ctx.bezierCurveTo(w * .86, h * .06, w * .9, h * .19, w * .69, h * .22);
  ctx.stroke();
  ctx.lineWidth *= .48;
  for (let branch = 0; branch < 4; branch += 1) {
    ctx.beginPath();
    ctx.moveTo(w * (.91 - branch * .055), h * (.12 + branch * .025));
    ctx.quadraticCurveTo(w * (.82 - branch * .07), h * (.05 + branch * .02), w * (.74 - branch * .07), h * (.07 + branch * .015));
    ctx.stroke();
  }
  ctx.restore();
  // 原地按景深排序，避免旧实现每片花瓣 indexOf 导致的 O(n²) 帧开销。
  state.sakuraPetals.sort((a, b) => a.depth - b.depth);
  let currentLayer = -1;
  for (let index = 0; index < state.sakuraPetals.length; index += 1) {
    const petal = state.sakuraPetals[index];
    if (petal.landed > 0) {
      petal.landed += state.dt;
      if (petal.landed > 2.8) {
        state.sakuraPetals[index] = spawnSakuraPetal(true);
        continue;
      }
    } else {
      petal.sway += state.dt * petal.swaySpeed;
      petal.eddy += state.dt * (.4 + petal.depth * .8);
      petal.spin += petal.spinSpeed * state.dt;
      const localCurl = organicParticleFlow(index + 37, now + petal.x * 2.1, .52 + petal.depth * .34)
        * (7 + petal.depth * 16) * depthTune;
      const lift = Math.sin(petal.eddy * .73 + petal.sway) > .88 ? -petal.vy * .42 : 0;
      petal.x += (gust * (.26 + petal.depth * .62) + Math.sin(petal.sway) * 14 + localCurl) * state.dt;
      petal.y += (petal.vy + lift) * (1 + Math.abs(gust) * .003) * state.dt;
      petal.frameAcc += state.dt * petal.frameSpeed * (1 + state.smoothedMid * .8);
      if (petal.frameAcc >= 1) {
        petal.frame = (petal.frame + Math.floor(petal.frameAcc)) % SAKURA_FRAMES;
        petal.frameAcc %= 1;
      }
      if (petal.y > h * (.94 + petal.depth * .045)) {
        petal.y = h * (.94 + petal.depth * .045);
        petal.landed = state.dt;
      }
      if (petal.x > w + 42 || petal.x < -42) {
        state.sakuraPetals[index] = spawnSakuraPetal(true);
        continue;
      }
    }
    const sprite = sakuraSprites[petal.sizeIndex][petal.variant][petal.frame];
    const fade = petal.landed > 0 ? Math.max(0, 1 - petal.landed / 2.8) : 1;
    const depthScale = (.5 + petal.depth * .58 * depthTune) * sizeTune;
    const layer = petal.depth < .28 ? 0 : petal.depth > .78 ? 2 : 1;
    if (layer !== currentLayer) {
      currentLayer = layer;
      ctx.filter = layer === 0 ? 'blur(1.2px)' : layer === 2 ? 'drop-shadow(0 2px 3px rgba(75,18,52,.3))' : 'none';
    }
    const flipLight = .64 + Math.abs(Math.cos((petal.frame / SAKURA_FRAMES) * Math.PI * 2 + petal.spin)) * .36;
    ctx.globalAlpha = Math.min(.88, (.28 + petal.depth * .6) * flipLight * intensity * fade);
    ctx.save();
    ctx.translate(petal.x, petal.y);
    ctx.rotate(petal.spin);
    ctx.scale(depthScale, depthScale);
    if (petal.landed > 0) {
      ctx.scale(1, .3);
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    } else {
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    }
    ctx.restore();
  }
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.restore();
}

/* ---------- 雨打玻璃 3.0：折射水膜 + 无描边凝结珠 + 连续粘滞流痕 ---------- */

function createGlassRunner(x, y, r, moving = false) {
  return {
    x, y, r,
    vx: (Math.random() - .5) * 3.4,
    vy: moving ? 18 + Math.random() * 28 : 0,
    phase: moving ? 'slip' : 'pinned',
    phaseAge: 0,
    hold: .42 + Math.random() * 2.2,
    drift: Math.random() * Math.PI * 2,
    trail: [],
    wobble: .72 + Math.random() * .7
  };
}

// 节拍只触发少量大滴，避免整块玻璃像图标雨一样同时移动。
function spawnGlassDrop(burst) {
  const sizeTune = getTune('atm:glass', 'size') / 100;
  const limit = currentProfile() === QUALITY_PROFILES[0] ? 10 : currentProfile() === QUALITY_PROFILES[1] ? 16 : 22;
  if (state.glassDrops.length >= limit) return;
  const count = burst && state.smoothedLow > .55 ? 2 : 1;
  for (let i = 0; i < count; i += 1) {
    state.glassDrops.push(createGlassRunner(
      .04 + Math.random() * .92,
      .02 + Math.random() * .54,
      (7.2 + Math.random() * 7.4) * sizeTune,
      burst
    ));
  }
}

// 凝结珠没有完整外轮廓：体积来自软暗部、局部高光和单独的折射遮罩。
function paintStaticDrop(sctx, mctx, x, y, r, aspect = 1, tilt = 0, shine = .7) {
  if (r < 1.65) {
    sctx.save();
    sctx.translate(x, y);
    sctx.rotate(tilt);
    sctx.scale(aspect, 1 / Math.sqrt(aspect));
    sctx.beginPath();
    sctx.ellipse(0, 0, r, r * .94, 0, 0, Math.PI * 2);
    sctx.fillStyle = `rgba(1,5,11,${.16 + shine * .13})`;
    sctx.fill();
    sctx.beginPath();
    sctx.ellipse(-r * .3, -r * .32, Math.max(.18, r * .17), Math.max(.12, r * .08), -.55, 0, Math.PI * 2);
    sctx.fillStyle = `rgba(245,252,255,${.24 + shine * .22})`;
    sctx.fill();
    sctx.restore();
    mctx.save();
    mctx.translate(x, y);
    mctx.scale(aspect, 1 / Math.sqrt(aspect));
    mctx.beginPath();
    mctx.ellipse(0, 0, r, r * .94, 0, 0, Math.PI * 2);
    mctx.fillStyle = `rgba(255,255,255,${.2 + shine * .18})`;
    mctx.fill();
    mctx.restore();
    return;
  }
  sctx.save();
  sctx.translate(x, y);
  sctx.rotate(tilt);
  sctx.scale(aspect, 1 / Math.sqrt(aspect));
  const core = sctx.createRadialGradient(-r * .34, -r * .38, r * .03, r * .12, r * .12, r * 1.08);
  core.addColorStop(0, `rgba(247,252,255,${.16 + shine * .18})`);
  core.addColorStop(.3, 'rgba(214,232,246,.015)');
  core.addColorStop(.68, 'rgba(6,12,21,.18)');
  core.addColorStop(.88, 'rgba(1,5,10,.34)');
  core.addColorStop(1, 'rgba(2,6,12,0)');
  sctx.fillStyle = core;
  sctx.beginPath();
  sctx.ellipse(0, 0, r, r * .94, 0, 0, Math.PI * 2);
  sctx.fill();
  if (r > 1.05) {
    sctx.beginPath();
    sctx.ellipse(-r * .3, -r * .34, Math.max(.28, r * .18), Math.max(.18, r * .09), -.55, 0, Math.PI * 2);
    sctx.fillStyle = `rgba(255,255,255,${.2 + shine * .23})`;
    sctx.fill();
    sctx.beginPath();
    sctx.ellipse(r * .12, r * .58, r * .42, Math.max(.16, r * .09), .08, 0, Math.PI * 2);
    sctx.fillStyle = `rgba(226,242,253,${.045 + shine * .07})`;
    sctx.fill();
  }
  sctx.restore();

  mctx.save();
  mctx.translate(x, y);
  mctx.rotate(tilt);
  mctx.scale(aspect, 1 / Math.sqrt(aspect));
  const mask = mctx.createRadialGradient(-r * .18, -r * .2, r * .04, 0, 0, r);
  mask.addColorStop(0, `rgba(255,255,255,${.16 + shine * .18})`);
  mask.addColorStop(.56, `rgba(255,255,255,${.23 + shine * .22})`);
  mask.addColorStop(.83, `rgba(255,255,255,${.12 + shine * .12})`);
  mask.addColorStop(1, 'rgba(255,255,255,0)');
  mctx.fillStyle = mask;
  mctx.beginPath();
  mctx.ellipse(0, 0, r, r * .94, 0, 0, Math.PI * 2);
  mctx.fill();
  mctx.restore();
}

// 三档尺寸分布：大量微珠、少量中珠、极少大珠；低频更新不占用主动画预算。
function tickGlassStatic(now, intensity) {
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const sizeTune = getTune('atm:glass', 'size') / 100;
  const rateTune = getTune('atm:glass', 'rate') / 100;
  const amountTune = getTune('atm:glass', 'amount') / 100;
  const profile = currentProfile();
  const scale = 1;
  const bw = Math.max(2, Math.floor(w * scale));
  const bh = Math.max(2, Math.floor(h * scale));
  if (glassStaticCanvas.width !== bw || glassStaticCanvas.height !== bh) {
    glassStaticCanvas.width = bw;
    glassStaticCanvas.height = bh;
    glassMaskCanvas.width = bw;
    glassMaskCanvas.height = bh;
    state.glassStaticDirty = true;
  }
  const target = Math.round(
    (profile === QUALITY_PROFILES[0] ? 280 : profile === QUALITY_PROFILES[1] ? 520 : 780)
    * effectiveVisualDensity() / 100 * amountTune
  );
  if (now - state.glassStaticAt < 180) return;
  state.glassStaticAt = now;
  for (const drop of state.glassStatic) {
    drop.r += .018 * sizeTune * rateTune * (drop.kind === 'large' ? 1.35 : .72);
  }
  for (let attempt = 0; attempt < 3 && state.glassStatic.length > 2; attempt += 1) {
    const i = Math.floor(Math.random() * state.glassStatic.length);
    const a = state.glassStatic[i];
    let nearest = -1;
    let nearestDist = Infinity;
    for (let j = 0; j < state.glassStatic.length; j += 1) {
      if (j === i) continue;
      const b = state.glassStatic[j];
      const dist = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = j;
      }
    }
    const b = state.glassStatic[nearest];
    if (b && nearestDist < (a.r + b.r) * .78) {
      a.r = Math.min(8.5 * sizeTune, Math.hypot(a.r, b.r));
      a.kind = a.r > 4.4 * sizeTune ? 'large' : 'medium';
      state.glassStatic.splice(nearest, 1);
    }
  }
  for (let index = state.glassStatic.length - 1; index >= 0; index -= 1) {
    const drop = state.glassStatic[index];
    const runnerLimit = profile === QUALITY_PROFILES[0] ? 10 : profile === QUALITY_PROFILES[1] ? 16 : 22;
    if (drop.r > 6.2 * sizeTune && Math.random() < .08 && state.glassDrops.length < runnerLimit) {
      state.glassDrops.push(createGlassRunner(drop.x, drop.y, drop.r, Math.random() < .35));
      state.glassStatic.splice(index, 1);
    }
  }
  const remaining = target - state.glassStatic.length;
  const spawnCount = Math.min(
    remaining,
    Math.max(Math.round(3 * rateTune), Math.round(remaining * (state.glassStatic.length < target * .72 ? .42 : .025)))
  );
  for (let i = 0; i < spawnCount; i += 1) {
    const roll = Math.random();
    const kind = roll < .55 ? 'micro' : roll < .9 ? 'medium' : 'large';
    const baseRadius = kind === 'micro'
      ? .55 + Math.pow(Math.random(), 1.8) * 1.15
      : kind === 'medium'
        ? 1.9 + Math.pow(Math.random(), 1.25) * 3.7
        : 5.3 + Math.random() * 5.4;
    let spawnX = Math.random();
    let spawnY = Math.random();
    if (state.glassDrops.length && Math.random() < .34) {
      const runner = state.glassDrops[Math.floor(Math.random() * state.glassDrops.length)];
      const trailPoint = runner.trail[Math.floor(Math.random() * Math.max(1, runner.trail.length))] || runner;
      spawnX = Math.max(.005, Math.min(.995, trailPoint.x + (Math.random() - .5) * .045));
      spawnY = Math.max(.005, Math.min(.995, trailPoint.y + (Math.random() - .5) * .09));
    } else if (Math.random() < .46) {
      const lane = Math.floor(Math.random() * 8);
      const laneX = .06 + hash(lane * 17.31 + Math.floor(now / 12000) * 2.17) * .88;
      spawnX = Math.max(.005, Math.min(.995, laneX + (Math.random() - .5) * .035));
    }
    state.glassStatic.push({
      x: spawnX,
      y: spawnY,
      r: baseRadius * sizeTune,
      kind,
      aspect: .76 + Math.random() * .46,
      tilt: (Math.random() - .5) * .64,
      shine: .24 + Math.random() * .76
    });
  }
  if (state.glassStatic.length > target * 1.08) {
    state.glassStatic.splice(0, state.glassStatic.length - Math.round(target * 1.08));
  }
  const sctx = glassStaticCtx;
  const mctx = glassMaskCtx;
  sctx.clearRect(0, 0, bw, bh);
  mctx.clearRect(0, 0, bw, bh);
  for (const drop of state.glassStatic) {
    paintStaticDrop(
      sctx, mctx, drop.x * bw, drop.y * bh, drop.r * scale * (1 + state.smoothedLow * .04),
      drop.aspect || 1, drop.tilt || 0, drop.shine ?? .7
    );
  }
  state.glassStaticDirty = true;
}

function glassDropPath(rx, ry) {
  const path = new Path2D();
  path.moveTo(0, -ry);
  path.bezierCurveTo(rx * .32, -ry * .92, rx * .88, -ry * .42, rx * .82, ry * .16);
  path.bezierCurveTo(rx * .78, ry * .72, rx * .38, ry, 0, ry);
  path.bezierCurveTo(-rx * .38, ry, -rx * .78, ry * .72, -rx * .82, ry * .16);
  path.bezierCurveTo(-rx * .88, -ry * .42, -rx * .32, -ry * .92, 0, -ry);
  path.closePath();
  return path;
}

function buildGlassTrailPath(points, w, h) {
  if (!points || points.length < 2) return null;
  const ordered = points.slice().reverse();
  const path = new Path2D();
  path.moveTo(ordered[0].x * w, ordered[0].y * h);
  for (let i = 1; i < ordered.length - 1; i += 1) {
    const current = ordered[i];
    const next = ordered[i + 1];
    path.quadraticCurveTo(
      current.x * w, current.y * h,
      (current.x + next.x) * .5 * w, (current.y + next.y) * .5 * h
    );
  }
  const last = ordered[ordered.length - 1];
  path.lineTo(last.x * w, last.y * h);
  return path;
}

function paintGlassTrail(points, radius, life, w, h, intensity, trailTune) {
  const path = buildGlassTrailPath(points, w, h);
  if (!path) return;
  const oldest = points[points.length - 1];
  const fade = Math.max(0, 1 - (oldest?.age || 0) / life);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.filter = 'blur(.75px)';
  ctx.strokeStyle = `rgba(2,8,16,${.16 * fade * intensity})`;
  ctx.lineWidth = Math.max(1.2, radius * 1.02 * trailTune);
  ctx.stroke(path);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'screen';
  ctx.strokeStyle = `rgba(221,239,252,${.052 * fade * intensity})`;
  ctx.lineWidth = Math.max(.45, radius * .14 * trailTune);
  ctx.stroke(path);
  ctx.restore();
}

function drawGlassMediaCover(targetCtx, source, width, height, fit = 'cover') {
  const sourceWidth = source?.videoWidth || source?.naturalWidth || source?.width || 0;
  const sourceHeight = source?.videoHeight || source?.naturalHeight || source?.height || 0;
  if (!sourceWidth || !sourceHeight) return false;
  const scale = fit === 'contain'
    ? Math.min(width / sourceWidth, height / sourceHeight)
    : Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  targetCtx.drawImage(source, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
  return true;
}

function composeGlassSceneGpu(width, height, blurTune, now) {
  const resized = glassSceneCanvas.width !== width || glassSceneCanvas.height !== height;
  if (resized) {
    glassSceneCanvas.width = width;
    glassSceneCanvas.height = height;
  }
  const profile = currentProfile();
  const updateFps = state.frameRateLimit || 60;
  const updateInterval = 1000 / updateFps;
  if (resized || state.glassSceneUpdateFps !== updateFps) {
    state.glassSceneNextAt = 0;
    state.glassSceneUpdateFps = updateFps;
  }
  if (!state.glassSceneNextAt) state.glassSceneNextAt = now;
  if (now - state.glassSceneNextAt > updateInterval * 2.5
    || state.glassSceneNextAt - now > updateInterval * 2.5) {
    state.glassSceneNextAt = now;
  }
  if (now + .5 < state.glassSceneNextAt) return false;
  state.glassSceneNextAt += updateInterval;
  while (state.glassSceneNextAt <= now + .5) state.glassSceneNextAt += updateInterval;
  state.glassSceneAt = now;
  const backdrop = glassSceneCtx.createRadialGradient(
    width * .4, height * .24, 0,
    width * .5, height * .5, width * .88
  );
  backdrop.addColorStop(0, '#111827');
  backdrop.addColorStop(.56, '#070a11');
  backdrop.addColorStop(1, '#020305');
  glassSceneCtx.fillStyle = backdrop;
  glassSceneCtx.fillRect(0, 0, width, height);

  if (state.scene !== 'cyber' && !isArchitectureScene()) {
    const video = $('#wallpaperVideo');
    const media = video?.readyState >= 2
      ? video
      : glassWallpaperImage.complete && glassWallpaperImage.naturalWidth
        ? glassWallpaperImage
        : null;
    if (media) {
      glassSceneCtx.save();
      glassSceneCtx.globalAlpha = Math.max(.2, 1 - state.wallpaperDim / 100);
      glassSceneCtx.filter = state.wallpaperBlur > 0
        ? `blur(${Math.min(24, state.wallpaperBlur)}px) saturate(1.06)`
        : 'saturate(1.06)';
      drawGlassMediaCover(glassSceneCtx, media, width, height, state.wallpaperFit);
      glassSceneCtx.restore();
    }
  }
  if (state.scene === 'cyber' && cyberCanvas && cyberRenderer?.ready) {
    glassSceneCtx.drawImage(cyberCanvas, 0, 0, width, height);
  }
  if (isArchitectureScene() && monolithCanvas && monolithRenderer?.ready) {
    glassSceneCtx.drawImage(monolithCanvas, 0, 0, width, height);
  }
  glassSceneCtx.drawImage(canvas, 0, 0, width, height);
  state.glassSceneRevision += 1;

  if (now - state.glassBlurAt > 84 || !state.glassBlurReady) {
    state.glassBlurAt = now;
    const blurWidth = Math.max(2, Math.floor(width * .36));
    const blurHeight = Math.max(2, Math.floor(height * .36));
    if (glassBlurCanvas.width !== blurWidth || glassBlurCanvas.height !== blurHeight) {
      glassBlurCanvas.width = blurWidth;
      glassBlurCanvas.height = blurHeight;
    }
    glassBlurCtx.clearRect(0, 0, blurWidth, blurHeight);
    glassBlurCtx.filter = `blur(${Math.max(1.25, blurTune * 4.1)}px) brightness(.78) saturate(.9)`;
    glassBlurCtx.drawImage(glassSceneCanvas, 0, 0, blurWidth, blurHeight);
    glassBlurCtx.filter = 'none';
    state.glassBlurReady = true;
    state.glassBlurRevision += 1;
  }
  return true;
}

function drawGlassRainGpu(now, intensity) {
  if (!rainEffectAllowed() || !rainRenderer?.ready) {
    rainRenderer?.setVisible(false);
    return false;
  }
  const width = Math.max(2, Math.floor(state.viewportWidth));
  const height = Math.max(2, Math.floor(state.viewportHeight));
  const blurTune = getTune('atm:glass', 'blur') / 100;
  composeGlassSceneGpu(width, height, blurTune, now);
  const updateFps = Math.max(25, Math.min(60, state.frameRateLimit || 60));
  const comfortScale = rainComfortScale();
  const baseBudget = [340, 620, 860][sceneEffectsLevel()];
  const budget = Math.max(220, Math.round(baseBudget * (.66 + comfortScale * .34)));
  rainRenderer.setVisible(true);
  return rainRenderer.render({
    variant: 'normal',
    mid: state.smoothedMid, high: state.smoothedHigh, interactions: state.sceneBursts,
    scene: glassSceneCanvas,
    blurred: glassBlurCanvas,
    clarity: Math.max(.4, Math.min(2.2, getTune('atm:glass', 'clarity') / 100)),
    intensity: Math.max(.34, Math.min(1, intensity)),
    time: now,
    dt: state.dt,
    amount: getTune('atm:glass', 'amount') / 100 * effectiveVisualDensity() / 100 * (.82 + comfortScale * .18),
    size: getTune('atm:glass', 'size') / 100,
    rate: getTune('atm:glass', 'rate') / 100 * comfortScale,
    trail: getTune('atm:glass', 'trail') / 100 * (.72 + comfortScale * .28),
    low: state.smoothedLow,
    beat: state.beatFlash,
    budget,
    updateFps,
    sceneRevision: state.glassSceneRevision,
    blurredRevision: state.glassBlurRevision
  });
}

function drawGlassRain(now, intensity) {
  if (!rainEffectAllowed()) {
    rainRenderer?.setVisible(false);
    return;
  }
  if (drawGlassRainGpu(now, intensity)) return;
  const w = state.viewportWidth;
  const h = state.viewportHeight;
  const blurTune = getTune('atm:glass', 'blur') / 100;
  const sizeTune = getTune('atm:glass', 'size') / 100;
  const rateTune = getTune('atm:glass', 'rate') / 100;
  getTune('atm:glass', 'amount');
  const trailTune = getTune('atm:glass', 'trail') / 100;
  const clarityTune = getTune('atm:glass', 'clarity') / 100;

  // 先保存未叠加玻璃的清晰场景，所有水滴从这张纹理中折射，杜绝递归自采样。
  if (glassSceneCanvas.width !== Math.max(2, Math.floor(w)) || glassSceneCanvas.height !== Math.max(2, Math.floor(h))) {
    glassSceneCanvas.width = Math.max(2, Math.floor(w));
    glassSceneCanvas.height = Math.max(2, Math.floor(h));
  }
  glassSceneCtx.clearRect(0, 0, glassSceneCanvas.width, glassSceneCanvas.height);
  if (state.scene === 'cyber' && cyberCanvas && cyberRenderer?.ready) {
    glassSceneCtx.drawImage(cyberCanvas, 0, 0, glassSceneCanvas.width, glassSceneCanvas.height);
  }
  if (isArchitectureScene() && monolithCanvas && monolithRenderer?.ready) {
    glassSceneCtx.drawImage(monolithCanvas, 0, 0, glassSceneCanvas.width, glassSceneCanvas.height);
  }
  glassSceneCtx.drawImage(canvas, 0, 0, glassSceneCanvas.width, glassSceneCanvas.height);

  // 模糊底图与折射纹理低频更新，主动画只移动水滴轮廓。
  const refreshTextures = now - state.glassBlurAt > 82 || !state.glassBlurReady || state.glassStaticDirty;
  if (refreshTextures) {
    state.glassBlurAt = now;
    const bw = Math.max(2, Math.floor(w * .27));
    const bh = Math.max(2, Math.floor(h * .27));
    if (glassBlurCanvas.width !== bw || glassBlurCanvas.height !== bh) {
      glassBlurCanvas.width = bw;
      glassBlurCanvas.height = bh;
    }
    try {
      glassBlurCtx.clearRect(0, 0, bw, bh);
      glassBlurCtx.filter = `blur(${Math.max(.7, 1.75 * blurTune)}px) brightness(.72) saturate(1.04)`;
      glassBlurCtx.drawImage(glassSceneCanvas, 0, 0, bw, bh);
      glassBlurCtx.filter = 'none';
      state.glassBlurReady = true;
    } catch {
      state.glassBlurReady = false;
    }
  }
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  if (state.glassBlurReady) {
    ctx.drawImage(glassBlurCanvas, 0, 0, w, h);
  } else {
    ctx.fillStyle = 'rgba(10,12,18,.55)';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.fillStyle = `rgba(184,207,228,${.018 + blurTune * .013})`;
  ctx.fillRect(0, 0, w, h);
  const bottomShade = ctx.createLinearGradient(0, h * .55, 0, h);
  bottomShade.addColorStop(0, 'rgba(6,8,14,0)');
  bottomShade.addColorStop(1, 'rgba(6,8,14,.24)');
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, 0, w, h);
  // 宽而模糊的竖向湿膜，只提供玻璃质感，不形成可见图标。
  ctx.save();
  ctx.filter = 'blur(10px)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i += 1) {
    const x = hash(i * 17.3) * w;
    ctx.beginPath();
    ctx.moveTo(x, -h * .08);
    ctx.bezierCurveTo(x + 12, h * .28, x - 18, h * .62, x + 8, h * 1.08);
    ctx.strokeStyle = `rgba(3,9,17,${.018 + hash(i * 4.1) * .018})`;
    ctx.lineWidth = 8 + hash(i * 7.9) * 16;
    ctx.stroke();
  }
  ctx.restore();

  tickGlassStatic(now, intensity);
  if (
    refreshTextures
    || glassRefractionCanvas.width !== glassSceneCanvas.width
    || glassRefractionCanvas.height !== glassSceneCanvas.height
  ) {
    glassRefractionCanvas.width = glassSceneCanvas.width;
    glassRefractionCanvas.height = glassSceneCanvas.height;
    glassRefractionCtx.clearRect(0, 0, glassRefractionCanvas.width, glassRefractionCanvas.height);
    const offset = Math.max(1, 3.4 * clarityTune);
    glassRefractionCtx.drawImage(
      glassSceneCanvas,
      offset, -offset * .55,
      glassRefractionCanvas.width, glassRefractionCanvas.height
    );
    glassRefractionCtx.globalCompositeOperation = 'destination-in';
    glassRefractionCtx.drawImage(glassMaskCanvas, 0, 0);
    glassRefractionCtx.globalCompositeOperation = 'source-over';
    const lensLimit = [72, 150, 230][sceneEffectsLevel()];
    let renderedLenses = 0;
    for (const drop of state.glassStatic) {
      if (drop.r < 1.8 || renderedLenses >= lensLimit) continue;
      renderedLenses += 1;
      const px = drop.x * glassRefractionCanvas.width;
      const py = drop.y * glassRefractionCanvas.height;
      const radius = drop.r;
      const sourceRadius = radius * (drop.kind === 'large' ? .72 : .82);
      const lensOffset = Math.min(radius * .24, clarityTune * 2.8);
      glassRefractionCtx.save();
      glassRefractionCtx.translate(px, py);
      glassRefractionCtx.rotate(drop.tilt || 0);
      glassRefractionCtx.scale(drop.aspect || 1, 1 / Math.sqrt(drop.aspect || 1));
      glassRefractionCtx.beginPath();
      glassRefractionCtx.ellipse(0, 0, radius, radius * .94, 0, 0, Math.PI * 2);
      glassRefractionCtx.clip();
      glassRefractionCtx.globalAlpha = Math.min(.96, .6 + clarityTune * .24);
      glassRefractionCtx.drawImage(
        glassSceneCanvas,
        px - sourceRadius + lensOffset,
        py - sourceRadius - lensOffset * .55,
        sourceRadius * 2,
        sourceRadius * 2,
        -radius,
        -radius * .94,
        radius * 2,
        radius * 1.88
      );
      glassRefractionCtx.restore();
    }
    state.glassStaticDirty = false;
  }
  ctx.globalAlpha = Math.min(1, .72 + clarityTune * .2);
  ctx.drawImage(glassRefractionCanvas, 0, 0, w, h);
  ctx.globalAlpha = intensity;
  ctx.drawImage(glassStaticCanvas, 0, 0, w, h);
  ctx.globalAlpha = 1;
  // 滑滴经过处留下不规则的清晰“擦痕”，恢复背后场景而不是画一条直线。
  const clearPattern = ctx.createPattern(glassSceneCanvas, 'no-repeat');
  if (clearPattern) {
    ctx.save();
    ctx.globalAlpha = .16 * clarityTune * intensity;
    ctx.strokeStyle = clearPattern;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const runner of state.glassDrops) {
      const path = buildGlassTrailPath(runner.trail, w, h);
      if (!path || runner.trail.length < 2) continue;
      ctx.lineWidth = Math.max(4, runner.r * (1.7 + trailTune * .7));
      ctx.stroke(path);
    }
    ctx.restore();
  }

  // 首次进入立即布置少量不同阶段的滑滴，之后由凝结和节拍自然补充。
  if (state.glassDrops.length < 7) {
    while (state.glassDrops.length < 7) {
      const runner = createGlassRunner(
        .08 + Math.random() * .84,
        .03 + Math.random() * .48,
        (10 + Math.random() * 10.5) * sizeTune,
        state.glassDrops.length < 3
      );
      runner.hold *= .34;
      state.glassDrops.push(runner);
    }
  } else if (Math.random() < state.dt * .12 * rateTune) {
    spawnGlassDrop(false);
  }

  // 邻近大滴按面积合并，质量变大后更容易突破附着力。
  for (let i = state.glassDrops.length - 1; i >= 0; i -= 1) {
    const a = state.glassDrops[i];
    for (let j = i - 1; j >= 0; j -= 1) {
      const b = state.glassDrops[j];
      const distance = Math.hypot((a.x - b.x) * w, (a.y - b.y) * h);
      if (distance > (a.r + b.r) * .72) continue;
      a.r = Math.min(17 * sizeTune, Math.hypot(a.r, b.r));
      a.vy = Math.max(a.vy, b.vy);
      a.phase = a.r > 8 * sizeTune ? 'slip' : a.phase;
      state.glassDrops.splice(j, 1);
      i -= 1;
    }
  }

  for (let index = state.glassTrails.length - 1; index >= 0; index -= 1) {
    const detached = state.glassTrails[index];
    for (const point of detached.points) point.age += state.dt;
    detached.points = detached.points.filter((point) => point.age <= detached.life);
    if (detached.points.length < 2) {
      state.glassTrails.splice(index, 1);
      continue;
    }
    paintGlassTrail(detached.points, detached.r, detached.life, w, h, intensity, trailTune);
  }

  // 附着 → 突滑 → 加速 → 再附着；流痕用一条连续贝塞尔水膜绘制。
  for (let index = state.glassDrops.length - 1; index >= 0; index -= 1) {
    const drop = state.glassDrops[index];
    drop.phaseAge += state.dt;
    drop.drift += state.dt * (.8 + drop.r * .04);
    if (drop.phase === 'pinned' || drop.phase === 'stick') {
      drop.hold -= state.dt * (.45 + rateTune * .42 + drop.r * .018);
      drop.vy *= Math.pow(.42, state.dt * 60);
      if (drop.hold <= 0 || state.beatFlash > .72) {
        drop.phase = 'slip';
        drop.phaseAge = 0;
        drop.vy = Math.max(drop.vy, 10 + drop.r * 1.35);
      }
    } else {
      drop.vy = Math.min(285, drop.vy + state.dt * (205 + drop.r * 8.5)) * (1 + state.smoothedLow * .1);
      drop.vx += Math.sin(drop.drift * 1.13) * state.dt * 11 * drop.wobble;
      drop.vx *= Math.pow(.94, state.dt * 60);
      drop.y += (drop.vy * state.dt) / h;
      drop.x += (drop.vx * state.dt) / w;
      if (drop.phase === 'slip' && drop.phaseAge > .2) drop.phase = 'run';
      if (drop.phase === 'run' && drop.phaseAge > .48 && Math.random() < state.dt * .22 / Math.max(.6, rateTune)) {
        drop.phase = 'stick';
        drop.phaseAge = 0;
        drop.hold = .12 + Math.random() * .7;
      }
    }
    drop.x = Math.max(.01, Math.min(.99, drop.x));

    const trailLife = 1.2 + trailTune * 1.75;
    for (const point of drop.trail) point.age += state.dt;
    if (drop.phase === 'run' || drop.phase === 'slip') {
      const last = drop.trail[0];
      if (!last || Math.hypot((drop.x - last.x) * w, (drop.y - last.y) * h) > 2.2) {
        drop.trail.unshift({ x: drop.x, y: drop.y, r: drop.r, age: 0 });
        for (let staticIndex = state.glassStatic.length - 1; staticIndex >= 0; staticIndex -= 1) {
          const condensation = state.glassStatic[staticIndex];
          const distance = Math.hypot(
            (condensation.x - drop.x) * w,
            (condensation.y - drop.y) * h
          );
          if (distance < drop.r * .48 + condensation.r * .35) {
            state.glassStatic.splice(staticIndex, 1);
            state.glassStaticDirty = true;
          }
        }
        if (Math.random() < .22 * trailTune) {
          const childRadius = drop.r * (.2 + Math.random() * .25);
          state.glassStatic.push({
            x: drop.x + (Math.random() - .5) * drop.r * .12 / w,
            y: drop.y - drop.r * .02 / h,
            r: childRadius,
            kind: childRadius > 3.2 ? 'medium' : 'micro',
            aspect: .78 + Math.random() * .32,
            tilt: (Math.random() - .5) * .35,
            shine: .45 + Math.random() * .5
          });
          drop.r *= Math.pow(.97, Math.max(1, state.dt * 60));
          state.glassStaticDirty = true;
        }
      }
    }
    drop.trail = drop.trail.filter((point, i) => i < Math.round(22 + trailTune * 18) && point.age <= trailLife);
    if (drop.y > 1.08 || drop.r < 1) {
      if (drop.trail.length > 2) {
        state.glassTrails.push({ points: drop.trail.map((point) => ({ ...point })), r: drop.r, life: trailLife });
        if (state.glassTrails.length > 10) state.glassTrails.shift();
      }
      state.glassDrops.splice(index, 1);
      continue;
    }
    const px = drop.x * w;
    const py = drop.y * h;
    const r = drop.r * (1 + state.smoothedLow * .12);
    const speedStretch = Math.min(1, drop.vy / 250);
    const rx = r * (1 - speedStretch * .06);
    const ry = r * (1.12 + speedStretch * 1.08);
    const tilt = Math.max(-.22, Math.min(.22, drop.vx * .008));

    paintGlassTrail(drop.trail, r, trailLife, w, h, intensity, trailTune);

    // 梨形水滴只在内部恢复清晰场景，轮廓本身完全不描边。
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt);
    const path = glassDropPath(rx, ry);
    ctx.clip(path);
    const offset = Math.min(10, r * .42 * clarityTune);
    const sourceRx = rx * .72;
    const sourceRy = ry * .72;
    ctx.drawImage(
      glassSceneCanvas,
      px - sourceRx + offset,
      py - sourceRy - offset * .55,
      sourceRx * 2,
      sourceRy * 2,
      -rx,
      -ry,
      rx * 2,
      ry * 2
    );
    const inner = ctx.createRadialGradient(-rx * .34, -ry * .38, r * .04, rx * .08, ry * .12, Math.max(rx, ry));
    inner.addColorStop(0, `rgba(246,252,255,${.08 * clarityTune})`);
    inner.addColorStop(.42, 'rgba(20,28,42,.015)');
    inner.addColorStop(.78, `rgba(3,9,16,${.16 * clarityTune})`);
    inner.addColorStop(1, 'rgba(2,7,13,0)');
    ctx.fillStyle = inner;
    ctx.fillRect(-rx, -ry, rx * 2, ry * 2);
    ctx.restore();

    // 局部软高光与底部焦散是填充块，不会再次形成白色圆环。
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt);
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = 'blur(.35px)';
    ctx.beginPath();
    ctx.ellipse(-rx * .3, -ry * .38, Math.max(.55, rx * .16), Math.max(.35, ry * .075), -.55, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,255,255,${.24 * intensity * clarityTune})`;
    ctx.fill();
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.ellipse(rx * .08, ry * .59, rx * .48, Math.max(.45, ry * .075), .04, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(1,6,12,${.2 * intensity})`;
    ctx.fill();
    ctx.globalCompositeOperation = 'screen';
    ctx.beginPath();
    ctx.ellipse(rx * .18, ry * .67, rx * .31, Math.max(.28, ry * .035), 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(228,242,252,${.12 * intensity * clarityTune})`;
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function bindCoverGestures() {
  const cover = $('#coverWrap');
  const visual = $('#cover');
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let longPress;
  let moved = false;
  let longPressed = false;
  let pointerActive = false;

  cover.addEventListener('pointerdown', (event) => {
    pointerActive = true;
    startX = event.clientX;
    startY = event.clientY;
    startTime = Date.now();
    moved = false;
    longPressed = false;
    cover.setPointerCapture(event.pointerId);
    longPress = setTimeout(() => {
      if (!moved) {
        longPressed = true;
        // 走同一套模式状态：标准 ↔ 沉浸，不再只改外观类。
        const next = window.MusicSpace?.inspect().mode === 'immersive' ? 'standard' : 'immersive';
        if (window.MusicSpace) window.MusicSpace.setMode(next);
        else setMode(state.mode === 'immersive' ? 'lite' : 'immersive');
        toast(`已切换为${next === 'immersive' ? '沉浸' : '标准'}模式`);
      }
    }, 620);
  });
  cover.addEventListener('pointermove', (event) => {
    if (!pointerActive) return;
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (Math.hypot(dx, dy) > 8) {
      moved = true;
      clearTimeout(longPress);
    }
    visual.style.translate = `${dx * .34}px ${dy * .18}px`;
    visual.style.rotate = `${dx * .018}deg`;
  });
  cover.addEventListener('pointerup', (event) => {
    if (!pointerActive) return;
    pointerActive = false;
    clearTimeout(longPress);
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    visual.style.translate = '';
    visual.style.rotate = '';
    if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy)) changeTrack(dx < 0 ? 1 : -1);
    else if (dy < -60) openPanel();
    else if (dy > 60) switchView('library');
    else if (!moved && !longPressed && Date.now() - startTime < 560) openTrackDetail();
  });
  cover.addEventListener('pointercancel', () => {
    pointerActive = false;
    clearTimeout(longPress);
    visual.style.translate = '';
    visual.style.rotate = '';
  });
  cover.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openTrackDetail();
    }
  });
}

function bindDrop() {
  let depth = 0;
  const setActive = (active) => {
    document.body.classList.toggle('drop-active', active);
    $('#dropOverlay')?.setAttribute('aria-hidden', active ? 'false' : 'true');
  };
  document.addEventListener('dragenter', (event) => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.preventDefault();
    depth += 1;
    setActive(true);
  });
  document.addEventListener('dragover', (event) => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('dragleave', (event) => {
    if (![...(event.dataTransfer?.types || [])].includes('Files')) return;
    depth = Math.max(0, depth - 1);
    if (!depth) setActive(false);
  });
  document.addEventListener('drop', async (event) => {
    event.preventDefault();
    depth = 0;
    setActive(false);
    const paths = [...(event.dataTransfer?.files || [])]
      .map((file) => {
        try {
          return window.ripple.pathForFile?.(file) || '';
        } catch {
          return '';
        }
      })
      .filter(Boolean);
    if (!paths.length) return toast('没有读取到可导入的文件');
    await runLibraryImport(operationId => window.ripple.importAudioPaths(paths, { operationId }), '正在安全扫描拖入的音乐…');
  });
}

function trapOverlayFocus(event, container) {
  if (event.key !== 'Tab' || !container) return false;
  const focusable = [...container.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [href], [tabindex]:not([tabindex="-1"])'
  )].filter(element=>element.tabIndex>=0&&!element.closest('[inert],[aria-disabled="true"]')&&
    element.getClientRects().length>0&&getComputedStyle(element).visibility==='visible');
  // A bookmark deletion uses the shared undo notice while its detail modal
  // remains open. Keep that external action inside this modal's Tab cycle.
  const undo = $('#toastAction');
  if (container === $('#trackDetailOverlay') && $('#toast')?.classList.contains('show') && !undo.hidden) {
    focusable.push(undo);
    const index = focusable.indexOf(document.activeElement);
    const next = index < 0 ? (event.shiftKey ? focusable.length - 1 : 0)
      : (index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
    event.preventDefault();
    focusable[next].focus();
    return true;
  }
  if (!focusable.length) {
    event.preventDefault();
    container.focus?.();
    return true;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  } else if (!container.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
  return true;
}

function noteUserActivity() {
  state.lastMouseMove = performance.now();
  if (state.focusHidden) setFocusHidden(false);
  scheduleFocusVisibilityCheck();
}

function keyboardShortcuts(event) {
  if (event.defaultPrevented) return;
  if(event.isComposing||event.keyCode===229)return;
  if(document.querySelector('select:open,dialog:modal'))return;
  if(window.CreativeStudio?.keyboard(event))return;
  const modal=window.SurfaceSystem?.activeModal();
  if((!modal||modal.id==='effectPanel')&&window.ListeningStudio?.ready&&ListeningStudio.keyboard(event))return;
  if(document.querySelector('[popover]:popover-open:not(#moteLayer,#windowExitSurface)'))return;
  const quietPlaybackKey = state.focusHidden && state.activeView === 'player'
    && document.body.dataset.singleMode === 'immersive'
    && ['ArrowLeft','ArrowRight','Space','MediaTrackNext','MediaTrackPrevious','AudioVolumeUp','AudioVolumeDown'].includes(event.code)
    || state.focusHidden && state.activeView === 'player' && document.body.dataset.singleMode === 'immersive'
      && ['+','=','-','_','m'].includes(event.key.toLowerCase());
  if (!quietPlaybackKey) noteUserActivity();
  if(modal?.id==='lyricEditorOverlay')return;
  if (modal?.id==='streamLoading' && event.key === 'Escape') {
    event.preventDefault();
    cancelStreamLoading();
    return;
  }
  if (state.wallpaperInteraction && event.key === 'Escape') {
    event.preventDefault();
    setWallpaperInteractionMode(false);
    return;
  }
  if (modal?.id!=='streamLoading'&&(event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
    event.preventDefault();
    if ($('#commandCenter').classList.contains('show')) closeCommandCenter();
    else openCommandCenter();
    return;
  }
  const activeOverlay=modal?.id==='trackDetailOverlay'&&window.SegmentBookmarks?.editorOpen()
    ?$('#bookmarkEditor'):modal||(state.lyricStage?$('#lyricStage'):null);
  if (activeOverlay) {
    if (trapOverlayFocus(event, activeOverlay)) return;
    if(activeOverlay.id==='shortcutOverlay'&&event.key==='?'){
      event.preventDefault();closeShortcutGuide();
    }else if (event.key === 'Escape') {
      event.preventDefault();
      if (activeOverlay === $('#commandCenter')) closeCommandCenter();
      else if (activeOverlay === $('#bookmarkEditor')) window.SegmentBookmarks.closeEditor();
      else if (activeOverlay === $('#lyricStage')) closeLyricReading();
      else if (activeOverlay === $('#queueDrawer')) closePlayQueue();
      else if (activeOverlay === $('#trackDetailOverlay')) closeTrackDetail();
      else if (activeOverlay === $('#shortcutOverlay')) closeShortcutGuide();
      else if (activeOverlay === $('#effectPanel')) closePanel();
    }
    // Modal surfaces own every other key. Their local handlers (including
    // queue Alt+Arrow reordering) run before this window listener and can mark
    // the event handled; global playback/navigation shortcuts never leak
    // through to the obscured player.
    return;
  }
  if ((event.ctrlKey || event.metaKey) && ['k', 'f'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    const online = event.key.toLowerCase() === 'f' && state.activeView === 'online';
    if (!online) switchView('library');
    const field = online ? $('#onlineSearch') : $('#librarySearch');
    field.focus(); field.select();
    return;
  }
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
    || event.target instanceof HTMLSelectElement || event.target?.isContentEditable) {
    if (event.key === 'Escape' && (event.target === $('#librarySearch') || event.target === $('#onlineSearch'))) {
      if (event.target === $('#librarySearch') && event.target.value) {
        event.preventDefault(); clearLibrarySearch(); return;
      }
      event.target.value = '';
      event.target.blur();
      if (event.target === $('#librarySearch')) renderTrackList();
      else handleOnlineInput();
    }
    return;
  }
  if (event.target.closest?.('button,summary') && (event.code === 'Space' || event.key === 'Enter')) return;
  if (event.key === '?') {
    event.preventDefault();
    toggleShortcutGuide();
    return;
  }
  if (event.code === 'Space') { event.preventDefault(); togglePlay(); }
  if (event.code === 'ArrowRight') changeTrack(1);
  if (event.code === 'ArrowLeft') changeTrack(-1);
  if (event.code === 'ArrowUp') { event.preventDefault(); openPanel(); }
  if (event.code === 'ArrowDown') { event.preventDefault(); switchView('library'); }
  if (event.key.toLowerCase() === 'f') toggleLyricStage();
  if (event.key.toLowerCase() === 'l') toggleLike();
  if (event.key.toLowerCase() === 'm') toggleMute();
  if (event.key.toLowerCase() === 'd') {
    window.ripple.desktopLyricsToggle?.(!state.desktopLyrics.visible).then((status) => {
      syncDesktopLyricsStatus(status);
      syncDesktopLyrics(true);
    });
  }
  if (event.key === '+' || event.key === '=') {
    setVolume(state.volume + 8, true);
  }
  if (event.key === '-' || event.key === '_') {
    setVolume(state.volume - 8, true);
  }
  if (event.key === 'Escape') {
    const menus=$$('.room-submenu[open]');
    if(menus.length){menus.forEach(menu=>{menu.open=false;});event.preventDefault();}
    else if(state.activeView==='player'&&MusicSpace.view==='single'&&MusicSpace.mode==='stage'){
      event.preventDefault();void ListeningDesign.back();
    }
  }
}

function bindMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const actions = {
    play: () => {
      setPlaybackIntent(true, { clearRecovery: true });
      void playAudio();
    },
    pause: () => {
      setPlaybackIntent(false);
      audio.pause();
    },
    previoustrack: () => changeTrack(-1),
    nexttrack: () => changeTrack(1),
    seekbackward: (details) => { audio.currentTime = Math.max(0, audio.currentTime - (details.seekOffset || 10)); },
    seekforward: (details) => { audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (details.seekOffset || 10)); },
    seekto: (details) => { if (Number.isFinite(details.seekTime)) audio.currentTime = details.seekTime; }
  };
  Object.entries(actions).forEach(([action, handler]) => {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // The installed Chromium build does not expose this media action.
    }
  });
}

function syncMediaPositionState(force = false) {
  if (!navigator.mediaSession?.setPositionState) return;
  const now = performance.now();
  if (!force && now - state.lastMediaPositionAt < 900) return;
  const duration = Number(audio.duration);
  const position = Number(audio.currentTime);
  if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position)) return;
  state.lastMediaPositionAt = now;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: Number(audio.playbackRate) || 1,
      position: Math.max(0, Math.min(duration, position))
    });
  } catch {
    // Media Session can reject transient metadata states during a track swap.
  }
}

function commitMediaMetadata(track, artworkUrl = '') {
  const metadata = {
    title: track.title,
    artist: track.artist,
    album: track.album
  };
  if (artworkUrl) metadata.artwork = [{ src: artworkUrl }];
  try {
    navigator.mediaSession.metadata = new MediaMetadata(metadata);
    syncMediaPositionState(true);
  } catch {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album
    });
  }
}

function updateMediaMetadata(track) {
  pushWallpaperTrackMedia(track);
  if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
  const generation = ++state.mediaMetadataGeneration;
  const coverUrl = String(track.coverUrl || '');
  if (!coverUrl.startsWith('file:')) {
    commitMediaMetadata(track, coverUrl);
    return;
  }
  commitMediaMetadata(track);
  void window.ripple.mediaArtwork?.(coverUrl).then((artworkUrl) => {
    if (!artworkUrl || generation !== state.mediaMetadataGeneration
      || state.tracks[state.current]?.id !== track.id) return;
    commitMediaMetadata(track, artworkUrl);
  }).catch(() => {});
}

let canvasResizeKey = '';
function resizeCanvas() {
  const scale = Math.min(window.devicePixelRatio || 1, currentProfile().dpr);
  const width = Math.floor(innerWidth * scale), height = Math.floor(innerHeight * scale);
  const key = [innerWidth, innerHeight, scale, cyberRenderScale(), monolithRenderScale(), state.qualityLevel].join(':');
  if (key === canvasResizeKey && canvas.width === width && canvas.height === height
    && state.viewportWidth === innerWidth && state.viewportHeight === innerHeight) return false;
  state.viewportWidth = innerWidth;
  state.viewportHeight = innerHeight;
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${innerWidth}px`;
  canvas.style.height = `${innerHeight}px`;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  cyberRenderer?.resize(innerWidth, innerHeight, cyberRenderScale());
  monolithRenderer?.resize(innerWidth, innerHeight, monolithRenderScale());
  rainRenderer?.resize(innerWidth, innerHeight, Math.min(scale, 1.15));
  state.glassStaticDirty = true;
  state.glassBlurReady = false;
  canvasResizeKey = key;
  return true;
}

function resetRenderWindow(now = performance.now()) {
  state.frameCount = 0;
  state.fpsWindowStart = now;
  state.qualityLateFrames = 0;
  state.qualityLastFrame = 0;
}

function updateRenderStats(now, expectedFps = targetRenderFps(), allowAutoQuality = true) {
  // A fractional cap can alternate between normal and longer display ticks.
  // Large gaps still count even when the one-second mean looks fast enough.
  if (allowAutoQuality && state.qualityLastFrame && now - state.qualityLastFrame > 1650 / expectedFps) {
    state.qualityLateFrames += 1;
  }
  state.qualityLastFrame = allowAutoQuality ? now : 0;
  state.frameCount += 1;
  const elapsed = now - state.fpsWindowStart;
  if (elapsed >= 1000) {
    state.fps = Math.round((state.frameCount * 1000) / elapsed);
    const lateFrames = state.qualityLateFrames / state.frameCount;
    resetRenderWindow(now);
    if (state.quality === 'auto' && allowAutoQuality) adaptQuality(state.fps, expectedFps, lateFrames);
    else adaptiveSceneQuality.reset();
    const modeLabel = state.playing ? currentProfile().label : 'IDLE';
    $('#renderStatus').textContent = `${modeLabel} · ${state.fps}`;
    $('#fpsValue').textContent = `${state.fps} FPS`;
    $('#fpsValue').style.color = state.fps >= expectedFps * .92 || !state.playing
      ? '#61d6a3'
      : state.fps >= expectedFps * .72 ? '#e8a33d' : '#ff7b7b';
  }
  if (now - state.lastUiUpdate >= 110) {
    state.lastUiUpdate = now;
    $('#lowMeter').style.transform = `scaleX(${Math.max(.04, state.smoothedLow)})`;
    $('#midMeter').style.transform = `scaleX(${Math.max(.04, state.smoothedMid)})`;
    $('#highMeter').style.transform = `scaleX(${Math.max(.04, state.smoothedHigh)})`;
  }
}

function targetRenderFps() {
  return Math.max(25, Math.min(60, state.frameRateLimit || 60));
}

function syncSceneQualityScope(scene, fps) {
  const dpr = window.devicePixelRatio || 1;
  // Use the balanced canvas as the reference so a budget change cannot change
  // its own lookup key. Actual per-pass dimensions are reported by the timer.
  const scale = Math.min(dpr, QUALITY_PROFILES[1].dpr);
  const next = window.RenderQuality.scope(scene, innerWidth * scale, innerHeight * scale, dpr, fps,
    state.atmosphere, state.material, !motionAllowed());
  if (next === sceneQualityScope) return;
  sceneQualityScope = next;
  const now = performance.now();
  resetRenderWindow(now);
  let reason = '画面切换后等待稳定采样';
  if (state.quality === 'auto') {
    adaptiveSceneQuality.enter(next, now, Date.now());
    if (next) {
      const profile = adaptiveSceneQuality.inspect();
      applySceneQuality(profile);
      if (profile.restored) reason = '已恢复此场景在当前窗口的稳定画质';
    }
  }
  window.ExperienceTools.pauseSampling(1500, reason);
}

function adaptQuality(fps, targetFps = targetRenderFps(), lateFrames = 0) {
  if (!window.ExperienceTools.canAutoQuality()) { adaptiveSceneQuality.reset(); return; }
  const decision = adaptiveSceneQuality.observe(fps, targetFps, performance.now(), Date.now(), lateFrames);
  if (!decision) return;
  if (decision === 'learned') { window.ExperienceTools.qualityReason('已记住此场景的稳定画质'); return; }
  const previous = state.qualityLevel;
  const profile = adaptiveSceneQuality.inspect();
  applySceneQuality(profile);
  const reason = decision === 'raise' ? '连续十二个窗口稳定，恢复一级画质'
    : previous === profile.detail ? '帧率持续偏低，先精简远景、雨雾和粒子'
    : '帧率持续偏低，降低主体绘制开销';
  window.ExperienceTools.pauseSampling(900, reason);
}

function syncGlassBudget() {
  document.body.dataset.glassBudget = state.qualityLevel > 0 && sceneEffectsLevel() === state.qualityLevel ? 'local' : 'tint';
}

function parseStoredLibraryDirect(raw) {
  try {
    const stored = JSON.parse(raw || '[]');
    if (!Array.isArray(stored)) return { valid: false, tracks: [] };
    return {
      valid: true,
      tracks: stored
        .filter((track) => track?.id && track?.title && (track.url || track.source))
        .map((track) => track.path && String(track.coverUrl || '').startsWith('file:') && !track.coverCacheScope
          ? { ...track, coverCacheScope: 'offline' }
          : track)
        .slice(0, MAX_LIBRARY_TRACKS)
    };
  } catch {
    return { valid: false, tracks: [] };
  }
}

function validateStoredLibrary(raw) {
  return parseStoredLibraryDirect(raw).tracks;
}

function parseStoredLibrary(raw) {
  if (raw === '[]' || !window.Worker) {
    state.libraryRestoreMode = window.Worker ? 'direct' : 'fallback';
    return Promise.resolve(parseStoredLibraryDirect(raw));
  }
  return new Promise((resolve) => {
    let worker;
    let settled = false;
    const finish = (snapshot) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      worker?.terminate();
      resolve(snapshot?.valid
        ? { valid: true, tracks: Array.isArray(snapshot.tracks) ? snapshot.tracks : [] }
        : { valid: false, tracks: [] });
    };
    const timeout = window.setTimeout(() => {
      state.libraryRestoreMode = 'fallback-timeout';
      finish(parseStoredLibraryDirect(raw));
    }, 2400);
    try {
      worker = new Worker('library-worker.js');
      worker.addEventListener('message', (event) => {
        state.libraryRestoreMode = 'worker';
        finish(event.data);
      });
      worker.addEventListener('error', () => {
        state.libraryRestoreMode = 'fallback-error';
        finish(parseStoredLibraryDirect(raw));
      }, { once: true });
      worker.postMessage({ raw, maxTracks: MAX_LIBRARY_TRACKS });
    } catch {
      finish(parseStoredLibraryDirect(raw));
    }
  });
}

async function restoreLibrary() {
  let snapshot = { valid: false, tracks: [] };
  let storageSource = 'legacy';
  const recoveryRaw = localStorage.getItem('ripple-library-recovery');
  if (recoveryRaw) {
    snapshot = await parseStoredLibrary(recoveryRaw);
    if (snapshot.valid) storageSource = 'recovery';
  }
  if (!snapshot.valid && window.ripple.libraryRead) {
    const primary = await window.ripple.libraryRead('primary').catch(() => null);
    if (primary?.found) {
      snapshot = await parseStoredLibrary(primary.raw);
      if (snapshot.valid) storageSource = 'primary';
    }
    if (!snapshot.valid) {
      const backup = await window.ripple.libraryRead('backup').catch(() => null);
      if (backup?.found) {
        snapshot = await parseStoredLibrary(backup.raw);
        if (snapshot.valid) storageSource = 'backup';
      }
    }
  }
  const legacyRaw = localStorage.getItem('ripple-library');
  if (!snapshot.valid) {
    const legacySnapshot = legacyRaw === null ? {valid:true,tracks:[]} : await parseStoredLibrary(legacyRaw || '[]');
    if (legacySnapshot.valid) {
      snapshot = legacySnapshot;
      storageSource = legacyRaw !== null ? 'legacy' : 'empty';
    } else {
      snapshot = { valid: true, tracks: [] };
      storageSource = 'unrecoverable';
      state.libraryRestoreMode = 'unrecoverable';
    }
  }
  state.tracks = snapshot.tracks.map(SourceMigration.migrateTrack);
  state.libraryStorageSource = storageSource;
  prunePlaybackPositions();
  state.libraryRevision += 1;
  state.libraryRenderKey = '';
  $('#libraryCount').textContent = state.tracks.length;
  $('#emptyState').classList.toggle('hidden', state.tracks.length > 0);
  const currentId = localStorage.getItem('ripple-current-track');
  const currentIndex = Math.max(0, state.tracks.findIndex((track) => track.id === currentId));
  if (state.tracks.length) selectTrack(currentIndex, false, { deferEnrichment: true });
  else {
    state.current = -1;
    state.currentQueueEntryId = '';
    syncTransportAvailability();
    renderTrackList();
  }
  const validTrackIds = new Set(state.tracks.map((track) => track.id));
  state.playQueue = QueueView.normalizeSlots(state.playQueue.filter((slot) => validTrackIds.has(QueueView.slotTrackId(slot))), MAX_PLAY_QUEUE_TRACKS);
  persistPlayQueue(true);
  if (['backup', 'recovery', 'legacy'].includes(storageSource)) {
    void flushLibraryPersistence({ force: true, preserveBackup: storageSource === 'backup' });
  }
}

let libraryPersistTimer = 0;
let libraryPersistQueuedAt = 0;
let libraryPersistInFlight = null;
let libraryPersistLatest = null;

function writeLibrarySnapshot(request) {
  const { tracks, preserveBackup } = request;
  if (!window.ripple.libraryWrite) {
    try {
      localStorage.setItem('ripple-library', JSON.stringify(tracks));
      return Promise.resolve({ ok: true, legacy: true });
    } catch (error) {
      reportRecoverableRuntimeFault('library-persist', error);
      return Promise.resolve({ ok: false, error: error?.message || String(error) });
    }
  }
  return window.ripple.libraryWrite({ tracks, preserveBackup }).then(() => {
    state.libraryStorageSource = 'primary';
    localStorage.removeItem('ripple-library');
    return { ok: true };
  }).catch((error) => {
    console.error('[Ripple:library-persist]', error);
    try {
      localStorage.setItem('ripple-library-recovery', JSON.stringify(tracks));
    } catch (recoveryError) {
      reportRecoverableRuntimeFault('library-persist', recoveryError);
    }
    return { ok: false, error: error?.message || String(error) };
  });
}

function beginLibrarySnapshotWrite(request) {
  let writeSucceeded = false;
  const operation = writeLibrarySnapshot(request).then((result) => {
    writeSucceeded = result?.ok === true;
    return result;
  });
  libraryPersistInFlight = operation;
  operation.finally(() => {
    if (libraryPersistInFlight !== operation) return;
    libraryPersistInFlight = null;
    const latest = libraryPersistLatest;
    libraryPersistLatest = null;
    if (latest) beginLibrarySnapshotWrite(latest);
    else if (writeSucceeded) localStorage.removeItem('ripple-library-recovery');
  });
  return operation;
}

function flushLibraryPersistence(options = {}) {
  if (!options.force && !libraryPersistTimer && !libraryPersistQueuedAt) return Promise.resolve({ ok: true, skipped: true });
  clearTimeout(libraryPersistTimer);
  libraryPersistTimer = 0;
  libraryPersistQueuedAt = 0;
  const request = {
    tracks: state.tracks.slice(0, MAX_LIBRARY_TRACKS),
    preserveBackup: options.preserveBackup === true || state.libraryStorageSource === 'backup'
  };
  // At most one full-library structured clone + fsync is active. If metadata
  // changes during it, retain only the newest snapshot instead of building an
  // unbounded disk-write queue.
  if (libraryPersistInFlight) {
    libraryPersistLatest = request;
    if (options.emergencyRecovery) {
      try {
        localStorage.setItem('ripple-library-recovery', JSON.stringify(request.tracks));
      } catch {
        // The already committed primary/backup pair remains the safe fallback.
      }
    }
    return libraryPersistInFlight;
  }
  return beginLibrarySnapshotWrite(request);
}

function persistLibrary() {
  state.libraryRevision += 1;
  state.libraryRenderKey = '';
  const now = performance.now();
  if (!libraryPersistQueuedAt) libraryPersistQueuedAt = now;
  clearTimeout(libraryPersistTimer);
  // Coalesce metadata, cover, lyric and playback-stat updates. The hard cap
  // keeps durability predictable while avoiding repeated 5000-track JSON
  // serialization on the renderer's interaction path.
  if (now - libraryPersistQueuedAt >= 1400) {
    flushLibraryPersistence();
    return;
  }
  libraryPersistTimer = window.setTimeout(flushLibraryPersistence, 280);
}

let viewportUpdateTimer = 0;
let viewportUpdateLastAt = 0;
let resizeClassTimer = 0;
let viewportUpdateFrame = 0;

function commitViewportUpdate() {
  viewportUpdateTimer = 0;
  viewportUpdateFrame = 0;
  viewportUpdateLastAt = performance.now();
  resizeCanvas();
  updateAdaptivePlayerLayout();
}

function queueViewportCommit() {
  if (viewportUpdateFrame) return;
  viewportUpdateFrame = requestAnimationFrame(commitViewportUpdate);
}

function scheduleViewportUpdate() {
  document.body.classList.add('window-resizing');
  clearTimeout(resizeClassTimer);
  resizeClassTimer = window.setTimeout(() => document.body.classList.remove('window-resizing'), 150);
  const elapsed = performance.now() - viewportUpdateLastAt;
  clearTimeout(viewportUpdateTimer);
  if (elapsed >= 72) {
    queueViewportCommit();
    return;
  }
  viewportUpdateTimer = window.setTimeout(queueViewportCommit, 72 - elapsed);
}

let parallaxFrame = 0;
let parallaxPointerX = 0;
let parallaxPointerY = 0;

function updateParallax(event) {
  if (!motionAllowed() || event.pointerType === 'touch' || event.buttons) return;
  if (state.mode !== 'immersive' && !(state.spatialDepth && MusicSpace.mode === 'standard' && MusicSpace.view !== 'collage')) return;
  parallaxPointerX = event.clientX;
  parallaxPointerY = event.clientY;
  if (parallaxFrame) return;
  // Pointer events can arrive much faster than the display refresh rate.
  // Commit only the newest coordinates once per frame to avoid needless
  // style invalidation on high-polling-rate mice.
  parallaxFrame = requestAnimationFrame(() => {
    parallaxFrame = 0;
    state.parallaxTargetX = Math.max(-.5, Math.min(.5, parallaxPointerX / innerWidth - .5));
    state.parallaxTargetY = Math.max(-.5, Math.min(.5, parallaxPointerY / innerHeight - .5));
  });
}

function resetParallax() {
  if (parallaxFrame) cancelAnimationFrame(parallaxFrame);
  parallaxFrame = 0;
  state.parallaxTargetX = 0;
  state.parallaxTargetY = 0;
  state.parallaxX = 0;
  state.parallaxY = 0;
  state.parallaxAppliedX = 0;
  state.parallaxAppliedY = 0;
  $('#cover').style.translate = '0 0';
  $('#cover').style.removeProperty('--cover-yaw');
  $('#cover').style.removeProperty('--cover-pitch');
  $('.cover-aura').style.transform = '';
}

function pulseInterface() {
  statusPulseAnimation?.cancel();
  statusPulseAnimation = null;
  if (!motionAllowed()) return;
  const status = $('#renderStatus')?.parentElement;
  statusPulseAnimation = status?.animate([
    { opacity: state.motionStyle === 'vivid' ? .52 : .66, filter: `brightness(${state.motionStyle === 'vivid' ? 1.22 : 1.1})` },
    { opacity: 1, filter: 'brightness(1)' }
  ], { duration: state.motionStyle === 'vivid' ? 360 : 260, easing: 'cubic-bezier(.2,.78,.2,1)' });
}

function syncRange(input) {
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const value = ((Number(input.value) - min) / (max - min)) * 100;
  input.style.setProperty('--range', `${value}%`);
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '00:00';
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return `${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

function colorForText(text, offset = 0) {
  let hashValue = offset;
  for (let i = 0; i < text.length; i += 1) hashValue = text.charCodeAt(i) + ((hashValue << 5) - hashValue);
  const hue = ((hashValue % 360) + 360) % 360;
  return hslToHex(hue, 62, 64);
}

function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return `#${[r, g, b].map((value) => Math.round((value + m) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function hexToRgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return { r: value >> 16, g: (value >> 8) & 255, b: value & 255 };
}

function rgba(hex, alpha) {
  const rgb = hexToRgb(hex);
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${Math.max(0, Math.min(alpha, 1))})`;
}

function hash(value) {
  return Math.abs(Math.sin(value * 12.9898) * 43758.5453) % 1;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char]));
}

let toastTimer;
function toast(message, options = {}) {
  const element = $('#toast');
  const label = $('#toastMessage');
  const action = $('#toastAction');
  label.textContent = message;
  action.hidden = !options.action;
  action.textContent = options.actionLabel || '撤销';
  action.onclick = null;
  const dismiss = () => {
    if (element.classList.contains('show') && motionAllowed()) {
      ParticleMotes.dismiss(element.getBoundingClientRect());
    }
    element.classList.remove('show');
    action.hidden = true;
    action.onclick = null;
  };
  if (options.action) {
    action.onclick = () => {
      clearTimeout(toastTimer);
      dismiss();
      options.action();
    };
  }
  element.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(dismiss, options.action ? 5200 : 2400);
}

function updateAdaptivePlayerLayout() {
  const stage = $('.player-stage');
  const transport = $('.transport');
  if (!stage || !transport) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  const compactHeight = height < 680;
  const narrow = width < 760;
  const transportHeight = transport.offsetHeight || 92;
  const safeHeight = Math.max(150, height - transportHeight - (narrow ? 176 : 140));
  const immersive = state.mode === 'immersive';
  const maxCover = narrow ? (immersive ? 218 : 194) : (immersive ? 340 : 260);
  const minCover = narrow ? 118 : (immersive ? 168 : 150);
  const cover = Math.max(minCover, Math.min(
    maxCover,
    safeHeight * (immersive ? .72 : .62),
    width * (immersive ? .32 : .25)
  ));
  document.body.classList.toggle('stage-short', compactHeight);
  document.body.classList.toggle('stage-narrow', narrow);
  document.body.style.setProperty('--adaptive-cover', `${Math.round(cover)}px`);
  document.body.style.setProperty('--transport-height', `${Math.round(transportHeight)}px`);
  const lyricBottom = Math.max(28, Math.min(height * .18, transportHeight + 28));
  document.body.style.setProperty('--safe-lyric-bottom', `${Math.round(lyricBottom)}px`);
}

function searchRelatedTrack(kind) {
  const track = state.tracks[state.current];
  if (!track) return toast('先选择一首音乐');
  const query = kind === 'artist' ? track.artist : track.title;
  if (!query) return;
  closeTrackDetail();
  switchView('online');
  $('#onlineSearch').value = query;
  rememberSearch('online', query);
  runOnlineSearch(query);
  toast(kind === 'artist' ? `正在搜索 ${query} 的相关歌曲` : `正在搜索同名歌曲「${query}」`);
}

function openTrackDetail() {
  if (state.current < 0) return toast('先选择一首音乐');
  window.SurfaceSystem?.dismissPopovers();
  renderTrackDetail();
  $('#trackDetailOverlay').inert = false;
  $('#trackDetailOverlay').classList.add('show');
  $('#trackDetailOverlay').setAttribute('aria-hidden', 'false');
  requestAnimationFrame(() => {
    if(window.SurfaceSystem?.activeModal()?.id==='trackDetailOverlay')$('#trackDetailClose').focus({preventScroll:true});
  });
}

function closeTrackDetail() {
  window.SegmentBookmarks?.closeEditor(false);
  $('#trackDetailOverlay').inert = true;
  $('#trackDetailOverlay')?.classList.remove('show');
  $('#trackDetailOverlay')?.setAttribute('aria-hidden', 'true');
}

function renderTrackDetail() {
  const track = state.tracks[state.current];
  if (!track) return;
  const source = track.source ? PLATFORM_LABELS[track.source] : '本地音乐';
  $('#trackDetailTitle').textContent = track.title;
  $('#trackDetailArtist').textContent = track.artist || '未知歌手';
  $('#trackDetailSource').textContent = `${source.toUpperCase()} · SONG PROFILE`;
  const genres = trackGenres(track);
  const yearText = track.year ? `${track.year} 年` : '发行年份未知';
  $('#trackDetailSummary').textContent = `${track.artist || '未知歌手'}演唱，收录于《${track.album || '未知专辑'}》。${yearText}，${genres.join(' / ')}；可直接搜索同名歌曲或歌手的更多作品。`;
  const meta = [
    ['专辑', track.album || '未知专辑'],
    ['歌曲类型', genres.join(' / ')],
    ['发行年份', track.year || '未知'],
    ['时长', track.duration ? formatTime(track.duration) : '未知'],
    ['来源', source],
    ['音质', track.streamQuality || (track.source ? '由平台实际音源决定' : '本地原始文件')]
  ];
  if (track.bpm) meta.push(['节奏识别', `${track.bpm} BPM${track.musicalKey ? ` · ${track.musicalKey}` : ''}`]);
  if (track.audioProfile) meta.push(['能量画像', `${track.audioProfile.dominant === 'low' ? '低频主导' : track.audioProfile.dominant === 'high' ? '高频主导' : '中频主导'} · ${Math.round(track.audioProfile.energy * 100)}%`]);
  if (track.recognition?.confidence) meta.push(['识别可信度', `${Math.round(track.recognition.confidence * 100)}% · ${track.recognition.source === 'embedded-tags' ? '内嵌标签' : ['online-metadata-match', 'online-acoustic-metadata-match'].includes(track.recognition.source) ? '在线元数据匹配' : '文件名识别'}`]);
  if (track.path) meta.push(['本地文件', track.path]);
  $('#trackDetailMeta').innerHTML = meta.map(([label, value]) =>
    `<div><dt>${escapeHtml(label)}</dt><dd title="${escapeHtml(value)}">${escapeHtml(value)}</dd></div>`).join('');
  const cover = $('#trackDetailCover');
  if (track.coverUrl) {
    cover.classList.add('has-art');
    cover.style.backgroundImage = `url(${JSON.stringify(track.coverUrl)})`;
  } else {
    cover.classList.remove('has-art');
    cover.style.removeProperty('background-image');
  }
  $('#trackDetailLike').textContent = state.liked.has(track.id) ? '♥ 已收藏' : '♡ 收藏';
  $('#trackDetailLike').classList.toggle('active', state.liked.has(track.id));
  $('#trackDetailOfficial').hidden = !track.pageUrl;
  window.SegmentBookmarks?.render();
}

function syncDesktopLyricsStatus(status) {
  if (!status) return;
  state.desktopLyrics.visible = Boolean(status.visible);
  state.desktopLyrics.locked = Boolean(status.locked);
  $('#desktopLyricsStatus').textContent = state.desktopLyrics.visible
    ? (state.desktopLyrics.locked ? `已锁定 · ${status.unlockShortcut || '可从设置解除穿透'}` : '已开启 · 可拖动')
    : '未开启';
  $('#desktopLyricsToggle').textContent = state.desktopLyrics.visible ? '关闭桌面歌词' : '开启桌面歌词';
  $('#desktopLyricsLock').textContent = state.desktopLyrics.locked ? '解除穿透' : '锁定穿透';
  $('#desktopLyricsLock').disabled = !state.desktopLyrics.visible;
}

function syncDesktopLyrics(force = false) {
  const desktop=state.desktopLyrics;
  clearTimeout(desktop.cueTimer);
  if (!desktop.visible || !window.ripple.desktopLyricsUpdate) return;
  const now = performance.now();
  const track = state.tracks[state.current];
  const time=MusicSpace.clock()-ListeningTools.offset()/1000;
  const index=lyricIndexAt(time),line=state.lyrics[index],next=state.lyrics[index+1];
  const lineKey=[track?.id,lyricContentRevision,index].join('|');
  const clockRunning=state.playing&&!audio.seeking&&(state.playbackEngine?.bufferState||audio.readyState>=HTMLMediaElement.HAVE_FUTURE_DATA);
  if(clockRunning&&next){
    // The desktop overlay must see boundaries between audio timeupdate events.
    const delay=(next.t-time)*1000/audio.playbackRate;
    if(delay<=550)desktop.cueTimer=setTimeout(()=>{
      if(desktop.visible&&state.playing)syncDesktopLyrics();
    },Math.max(12,delay+7));
  }
  const configured=$('#desktopLyricEntrance')?.value||'shared';
  const shared=window.ListeningStudio?.sharedAppearance()||'fade';
  const entrance=configured==='shared'?({normal:'still',characters:'mist',highlight:'words'}[shared]||shared):configured;
  const timedEntrance=entrance==='words'||entrance==='step'||entrance==='ripple'||ListeningEngine.isInk(entrance);
  if (!force && lineKey===desktop.lastLineKey && now - desktop.lastSync < (timedEntrance?100:520)) return;
  desktop.lastSync = now;
  desktop.lastLineKey = lineKey;
  const palette = THEMES[state.theme] || THEMES.aurora;
  const desktopFont=$('#desktopLyricFont')?.value;
  const font=Object.hasOwn(LYRIC_FONTS,desktopFont)?desktopFont:state.lyricFont;
  const subtitleLayout=$('#desktopLyricLayout')?.value||'auto';
  const grouped=subtitleLayout==='groups';
  const subtitlePreview=$('#desktopSubtitlePreview')?.checked??false;
  const showNext=Boolean(line||subtitlePreview);
  window.ripple.desktopLyricsUpdate({
    resolvedTheme: window.Appearance?.resolved || 'light',
    title: track?.title || '',
    artist: track ? `${track.artist}${track.album ? ` · ${track.album}` : ''}` : '',
    source: track?.source ? PLATFORM_LABELS[track.source] : 'RIPPLE · LOCAL',
    trackKey: track?.id || '',
    line: line?.text || '',
    nextLine: showNext ? next?.text || '' : '',
    nextTranslation: (grouped?showNext:state.lyricTrans&&line) ? next?.trans||'' : '',
    nextRomanization:grouped&&showNext?next?.romanization||'':'',
    romanization:line?.romanization||'',
    lineKey,
    lineIndex: index,
    selectionGeneration: state.trackSelectionGeneration,
    seekRevision: lyricSeekRevision,
    handoff: window.ListeningStudio?.handoffStyle() || 'overlap',
    lineStart:line?.t||0,
    lineEnd:state.lyrics[index+1]?.t??((line?.t||0)+6),
    words:timedEntrance?line?.words:undefined,
    time,entrance,rate:audio.playbackRate,reduced:!motionAllowed(),
    clockRunning:Boolean(clockRunning),
    translation: grouped||state.lyricTrans ? line?.trans || '' : '',
    playing: state.playing,
    progress: Number.isFinite(audio.duration) && audio.duration > 0 ? audio.currentTime / audio.duration * 100 : 0,
    accent: palette.accent,
    accent2: palette.accent2,
    accentRgb: palette.rgb,
    lyricFont: LYRIC_FONTS[font]?.family || LYRIC_FONTS.modern.family,
    subtitleFont: LYRIC_FONTS[$('#desktopSubtitleFont')?.value]?.family||LYRIC_FONTS[$('#subtitleFont')?.value]?.family||LYRIC_FONTS[font]?.family,
    subtitleLayout,subtitlePreview,
    desktopGroups:grouped?desktop.groups:undefined,
    lyricFontStyle: font,
    lyricScale: state.desktopLyricScale / 100
  }).then(syncDesktopLyricsStatus).catch(() => {});
}

/* ---------- 歌词舞台 ---------- */

function toggleLyricStage(force) {
  if(typeof force!=='boolean'&&window.ListeningDesign?.ready){
    return MusicSpace.view==='single'&&MusicSpace.mode==='stage'?ListeningDesign.back():ListeningDesign.go('stage');
  }
  const open = typeof force === 'boolean' ? force : !state.lyricStage;
  const stage = $('#lyricStage');
  if (open === state.lyricStage) return;
  state.lyricStage = open;
  stage.classList.toggle('open', open);
  stage.setAttribute('aria-hidden', String(!open));
  stage.inert = !open;
  if (open) {
    state.lyricStageReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : $('#lyricToggle');
    syncLyricStageMeta();
    state.lyricIndex = -2;
    updateLyricsDisplay();
    requestAnimationFrame(() => $('#closeLyricStage')?.focus());
  } else {
    window.ListeningStudio?.closeLyricFind();
    const returnFocus = state.lyricStageReturnFocus;
    state.lyricStageReturnFocus = null;
    requestAnimationFrame(() => returnFocus?.isConnected && returnFocus.focus?.());
  }
}

function closeLyricReading(){
  if(MusicSpace.view==='single'&&MusicSpace.mode==='lyrics')void ListeningDesign.back();
  else toggleLyricStage(false);
}

function syncLyricStageMeta() {
  const track = state.tracks[state.current];
  $('#lyricStageTitle').textContent = track ? track.title : '—';
  $('#lyricStageArtist').textContent = track ? `${track.artist} · ${track.album}` : '—';
  $('#lyricStageSource').textContent = track?.source ? `${SOURCE_LABELS[track.source]}` : 'LOCAL · LYRIC STAGE';
}

function parseLrc(lrc) {
  const lines = LyricEditorCore.parseLrc(lrc, {precise:true});
  return lines.filter((line, index) => !index || line.text !== lines[index-1].text || line.t !== lines[index-1].t);
}

function lyricIndexAt(time) {
  return ListeningEngine.indexAt(state.lyrics,time);
}

function resolveLyricTracks({lrc,ylrc,tlrc,rlrc}) {
  const timed=LyricEditorCore.parseYrc(ylrc);
  const lines=timed.length?timed:parseLrc(lrc);
  for (const [field, source] of [['trans',tlrc],['romanization',rlrc]]) {
    const alternateTimed=LyricEditorCore.parseYrc(source);
    for (const alternate of alternateTimed.length?alternateTimed:parseLrc(source)) {
      const i=ListeningEngine.indexAt(lines,alternate.t);
      const left=lines[i], right=lines[i+1];
      const nearest=!left || right && right.t-alternate.t<alternate.t-left.t?right:left;
      if (nearest && Math.abs(nearest.t-alternate.t)<=.75 && !nearest[field]) nearest[field]=alternate.text;
    }
  }
  return lines;
}

const LYRIC_EMPTY_COPY = {
  searching: ['正在匹配歌词', '会优先读取本机缓存，再连接平台搜索'],
  offline: ['离线暂无歌词', '联网播放一次后，匹配结果会自动保存到本机'],
  pure: ['纯音乐，请欣赏', '让旋律代替文字陪你听完整首歌'],
  empty: ['暂无歌词', '这首歌暂未找到可信的歌词版本'],
  error: ['歌词暂时加载失败', '可在听歌工具中重试，已有缓存不会被清除'],
  deferred: ['播放后加载歌词', '开始播放时会读取歌词缓存与平台数据']
};

let playerLyricHandoff = null;
let lyricSeekRevision = 0;
let lyricContentRevision = 0;

function clearPlayerLyricHandoff() {
  if (!playerLyricHandoff) return;
  const { host, ghost } = playerLyricHandoff;
  LyricPresentation.paintHandoff(host, ghost, null);
  ghost.remove();
  playerLyricHandoff = null;
  window.ParticleMotes?.clearLyricHandoff();
}

function beginPlayerLyricHandoff(previous, line, next, time) {
  clearPlayerLyricHandoff();
  if (!previous?.text || !line?.text || previous.text === line.text || !state.playing || state.draggingSeek || audio.seeking || !motionAllowed()
    || time - line.t > .18 || state.activeView !== 'player' || state.lyricStage
    || document.body.classList.contains('narrative-active')) return;
  const mode = MusicSpace.mode;
  if (MusicSpace.view !== 'single' || !['standard','immersive'].includes(mode)) return;
  const visible = node => node?.getClientRects().length && getComputedStyle(node).visibility === 'visible';
  const mini = mode === 'standard' ? $('#miniLyric') : null;
  const host = visible(mini) ? mini : $('#focusLyric');
  if (!visible(host)) return;
  const style = ListeningStudio.handoffStyle();
  const timing = LyricPresentation.handoffTiming(line.t, next?.t ?? line.t + 5, previous.t, style);
  if (!timing.enter) return;
  const ghost = document.createElement('div');
  ghost.className = 'player-lyric-outgoing';
  ghost.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.dir = 'auto';
  text.textContent = previous.text;
  ghost.append(text);
  if (state.lyricTrans && previous.trans) {
    const translation = document.createElement('small');
    translation.dir = 'auto';
    translation.textContent = previous.trans;
    ghost.append(translation);
  }
  // The old cue stays inside the incoming lyric area, including on narrow layouts.
  ghost.style.maxBlockSize = host.clientHeight + 'px';
  host.append(ghost);
  playerLyricHandoff = { host, ghost, timing, start: line.t, mode, style, direction: ListeningEngine.textDirection(line.text) === 'rtl' ? -1 : 1 };
  if (style === 'glide' && timing.enter >= .14) {
    const target = host === mini ? host.querySelector('.studio-line') : $('#focusLyricMain');
    window.ParticleMotes?.lyricHandoff(target, playerLyricHandoff.direction, state.visualFeatures?.onsetConfidence);
  }
  paintPlayerLyricHandoff(time);
}

function paintPlayerLyricHandoff(time = MusicSpace.clock() - ListeningTools.offset() / 1000) {
  if (!playerLyricHandoff) return;
  const { host, ghost, timing, start, mode, style, direction } = playerLyricHandoff;
  const frame = motionAllowed() && !document.hidden && state.playing && !state.draggingSeek && !audio.seeking && state.activeView === 'player' && !state.lyricStage
    && !document.body.classList.contains('narrative-active') && MusicSpace.view === 'single' && MusicSpace.mode === mode && ListeningStudio.handoffStyle() === style
    ? LyricPresentation.handoffFrame(timing, time - start, direction) : null;
  if (frame) LyricPresentation.paintHandoff(host, ghost, frame);
  else clearPlayerLyricHandoff();
}

function setLyrics(lines, reason = state.lyricEmptyReason || 'empty') {
  clearPlayerLyricHandoff();
  window.ListeningStudio?.lyricsChanged();
  state.lyrics = lines;
  lyricContentRevision++;
  state.lyricEmptyReason = lines.length ? '' : reason;
  state.lyricIndex = -2;
  PlaybackTimeline.contentChanged();
  const stage = $('#lyricStage');
  stage.classList.toggle('empty', !lines.length);
  const [emptyTitle, emptyText] = LYRIC_EMPTY_COPY[reason] || LYRIC_EMPTY_COPY.empty;
  $('#lyricStageEmptyTitle').textContent = emptyTitle;
  $('#lyricStageEmptyText').textContent = emptyText;
  $('#lyricLines').innerHTML = lines.map((line,index) => `
    <div class="lyric-line" data-line-number="${String(index+1).padStart(2,'0')}" dir="auto"${LyricPresentation.language(line.text)?' lang="'+LyricPresentation.language(line.text)+'"':''}><span class="studio-line">${escapeHtml(line.text)}</span>${state.lyricTrans && line.trans ? `<span class="lyric-trans" dir="auto">${escapeHtml(line.trans)}</span>` : ''}
      <span class="lyric-actions"><button type="button" data-lyric-index="${index}" data-lyric-action="play" aria-label="从第 ${index+1} 句播放">从此播放</button><button type="button" data-lyric-index="${index}" data-lyric-action="save" aria-label="保存第 ${index+1} 段">保存这一段</button></span>
    </div>`).join('');
  updateLyricsDisplay();
}

function updateLyricsDisplay(time = MusicSpace.clock() - ListeningTools.offset() / 1000, timelineIndex = lyricIndexAt(time)) {
  const miniLyric = $('#miniLyric');
  const focusLyric = $('#focusLyric');
  if (!state.lyrics.length) {
    if (state.lyricIndex !== -1) {
      state.lyricIndex = -1;
      const [title, detail] = LYRIC_EMPTY_COPY[state.lyricEmptyReason] || LYRIC_EMPTY_COPY.empty;
      miniLyric.innerHTML = `${escapeHtml(title)}<span class="ml-trans">${escapeHtml(detail)}</span>`;
      miniLyric.classList.add('show', 'is-status');
      UiMotion.focusText(title, detail, { snap: true });
      focusLyric.classList.add('has-text');
      focusLyric.classList.add('is-status');
      syncDesktopLyrics(true);
    }
    return;
  }
  const index = Math.max(0, timelineIndex);
  if (timelineIndex === state.lyricIndex && miniLyric.classList.contains('show')) return;
  const previousIndex=state.lyricIndex;
  state.lyricIndex = timelineIndex;
  const line = state.lyrics[index];
  const text = line?.text || '';
  const trans = state.lyricTrans ? line?.trans || '' : '';
  clearPlayerLyricHandoff();
  miniLyric.innerHTML = `<span class="studio-line" dir="auto">${escapeHtml(text)}</span>${trans ? `<span class="ml-trans" dir="auto">${escapeHtml(trans)}</span>` : ''}`;
  LyricPresentation.tagLanguage(miniLyric.querySelector('.studio-line'),text);
  miniLyric.classList.remove('is-status');
  focusLyric.classList.remove('is-status');
  miniLyric.classList.toggle('show', Boolean(text));
  UiMotion.focusText(text, trans);
  focusLyric.classList.toggle('has-text', Boolean(text));
  if (previousIndex >= 0 && timelineIndex === previousIndex + 1) {
    beginPlayerLyricHandoff(state.lyrics[previousIndex], line, state.lyrics[index+1], time);
  }
  const container = $('#lyricLines');
  const nodes = container.children;
  const previousRow = Math.max(0, previousIndex);
  nodes[previousRow]?.classList.remove('active');
  if (timelineIndex >= 0) nodes[index]?.classList.add('active');
  const begin = previousIndex < -1 ? 0 : Math.max(0,Math.min(previousRow, index));
  const end = previousIndex < -1 ? nodes.length : Math.max(previousRow, index) + 1;
  for (let i = begin; i < end; i += 1) {
    nodes[i].classList.toggle('past', i < index);
  }
  if (timelineIndex >= 0 && nodes[index] && !window.ListeningStudio?.ready) {
    const center = $('#lyricStageBody').clientHeight / 2;
    const active = nodes[index];
    container.style.transform = `translateY(${(center - active.offsetTop - active.offsetHeight / 2).toFixed(1)}px)`;
  }
  syncDesktopLyrics(true);
}

/* ---------- 歌词 / 封面匹配 ---------- */

const LOCAL_MATCH_NEGATIVE_TTL = 6 * 60 * 60 * 1000;

function hasFreshLocalMatchFailure(track) {
  const failedAt = Number(track?.matchFailedAt) || 0;
  return failedAt > 0 && Date.now() - failedAt < LOCAL_MATCH_NEGATIVE_TTL;
}

async function loadTrackLyrics(track) {
  if (state.lyricOperationId) void window.ripple.netTaskCancel?.(state.lyricOperationId).catch(() => {});
  const token = ++state.lyricToken;
  const operationId = `lyric:${Date.now()}:${token}`;
  state.lyricOperationId = operationId;
  const offlineEpoch = cacheEpoch('offline');
  setLyrics([], 'searching');
  const applyResult = (result, emptyReason = 'empty') => {
    if (token !== state.lyricToken || state.tracks[state.current]?.id !== track.id) return false;
    if (!result?.lrc && !result?.ylrc) {
      setLyrics([], result?.error ? 'error' : emptyReason);
      return false;
    }
    const lines = resolveLyricTracks(result);
    setLyrics(lines, lines.length ? '' : emptyReason);
    return Boolean(lines.length);
  };
  try {
    if (track.path) {
      const manual = await window.ripple.cacheGet?.('offline', `manual-lyric:${track.id}`).catch(() => null);
      if (token !== state.lyricToken || state.tracks[state.current]?.id !== track.id || !isCacheEpochCurrent('offline', offlineEpoch)) return;
      if (manual?.lrc) {
        const manualLines = parseLrc(manual.lrc);
        if (manualLines.length) {
          setLyrics(manualLines, '');
          window.AdvancedListening?.protect(track);
          return;
        }
      }
      const confirmed = await window.ripple.matchGet?.(track.id).catch(() => null);
      if (token !== state.lyricToken || state.tracks[state.current]?.id !== track.id) return;
      if (confirmed) {
        window.AdvancedListening.applyMatch(track, confirmed);
        if (confirmed.pure) setLyrics([], 'pure'); else applyResult(confirmed, confirmed.lrc || confirmed.ylrc ? 'empty' : 'error');
        window.AdvancedListening.protect(track); return;
      }
    }
    if (['netease', 'qq', 'kugou', 'navidrome'].includes(track.source)) {
      const result = await window.ripple.netLyric({
        operationId,
        platform: track.source,
        id: track.onlineId || track.id.split(':')[1],
        hash: track.hash,
        highHash: track.highHash,
        losslessHash: track.losslessHash,
        albumId: track.albumId,
        encodeId: track.encodeId,
        pageUrl: track.pageUrl
      });
      applyResult(result, looksInstrumental(track) ? 'pure' : 'empty');
      return;
    }
    const cacheKey = `local-match:${track.id}`;
    const cached = await window.ripple.cacheGet?.('offline', cacheKey).catch(() => null);
    if (token !== state.lyricToken || state.tracks[state.current]?.id !== track.id || !isCacheEpochCurrent('offline', offlineEpoch)) return;
    if (cached) {
      if (cached.coverSourceUrl) track.coverSourceUrl = cached.coverSourceUrl;
      if (cached.coverCacheScope) track.coverCacheScope = cached.coverCacheScope;
      if (cached.coverUrl && !track.coverUrl) {
        track.coverUrl = cached.coverUrl;
        track.coverMatchedOnline = true;
        track.coverCacheScope = cached.coverCacheScope || 'offline';
        applyCover(track);
      }
      if (cached.platform && cached.songId) {
        track.matchPlatform = cached.platform;
        track.lyricSongId = cached.songId;
      }
      if (cached.lrc || cached.ylrc) {
        applyResult(cached, cached.pure ? 'pure' : 'empty');
        persistLibrary();
        return;
      }
      if (cached.pure) {
        setLyrics([], 'pure');
        return;
      }
    }
    if (!navigator.onLine) {
      setLyrics([], 'offline');
      return;
    }
    if (track.lyricSongId) {
      const platform = track.matchPlatform || 'netease';
      const result = await window.ripple.netLyric({ platform, id: track.lyricSongId, operationId });
      const hasLyrics = applyResult(result, looksInstrumental(track) ? 'pure' : 'empty');
      await runScopedCacheMutation('offline', offlineEpoch, () => window.ripple.cacheSet?.('offline', cacheKey, {
        platform,
        songId: track.lyricSongId,
        lrc: result?.lrc || '',
        tlrc: result?.tlrc || '',
        ylrc: result?.ylrc || '',
        rlrc: result?.rlrc || '',
        pure: !hasLyrics && looksInstrumental(track),
        coverUrl: track.coverUrl || '',
        coverSourceUrl: track.coverSourceUrl || '',
        coverCacheScope: track.coverCacheScope || '',
        cachedAt: Date.now()
      }).catch(() => {}));
      if (!track.coverUrl) fetchMatchedCover(track, track.lyricSongId, token, true, offlineEpoch);
      return;
    }
    // 旧版本的永久负缓存不再沿用；可信的“没有匹配”也只短暂缓存，
    // 网络恢复或平台内容更新后会自动获得再次匹配的机会。
    if (track.matchFailed && !track.matchFailedAt) {
      delete track.matchFailed;
      persistLibrary();
    }
    if (hasFreshLocalMatchFailure(track)) {
      setLyrics([], looksInstrumental(track) ? 'pure' : 'empty');
      return;
    }
    await autoMatchLocalTrack(track, token);
  } catch (error) {
    if (token !== state.lyricToken || state.tracks[state.current]?.id !== track.id) return;
    setLyrics([], navigator.onLine ? 'error' : 'offline');
    console.warn('Lyric loading failed:', error?.message || error);
  }
}

async function performLocalTrackMatch(track) {
  const offlineEpoch = cacheEpoch('offline');
  const revision = Number(track.matchRevision) || 0;
  const stillAutomatic = () => !track.userConfirmed && (Number(track.matchRevision) || 0) === revision
    && isCacheEpochCurrent('offline', offlineEpoch);
  try {
    const confirmed = await window.ripple.matchGet?.(track.id).catch(() => null);
    if (confirmed) return { status: 'confirmed', ...confirmed };
    if (!stillAutomatic()) return { status: 'stale' };
    const query = `${track.title} ${track.artist}`.trim();
    if (!query || query === '本地音乐') return { status: 'empty', pure: looksInstrumental(track) };
    const result = await window.ripple.netSearch({ query, source: 'all' });
    if (!stillAutomatic()) return { status: 'stale', pure: looksInstrumental(track) };
    const candidates = ['netease', 'qq', 'kugou']
      .flatMap((platform) => (result?.[platform] || []).map((item) => ({ ...item, platform: item.platform || platform })));
    const best = pickBestMatch(candidates, track);
    if (!best) {
      const providerFailed = Object.keys(result?.errors || {}).length > 0;
      if (!providerFailed) {
        track.matchFailedAt = Date.now();
        track.matchReason = 'no-match';
        delete track.matchFailed;
        persistLibrary();
      }
      return { status: providerFailed ? 'error' : 'empty', pure: looksInstrumental(track) };
    }
    const platform = best.platform || 'netease';
    const lyric = await window.ripple.netLyric({
      platform,
      id: best.id,
      hash: best.hash,
      highHash: best.highHash,
      losslessHash: best.losslessHash,
      albumId: best.albumId,
      encodeId: best.encodeId,
      pageUrl: best.pageUrl
    });
    if (!stillAutomatic()) return { status: 'stale', pure: looksInstrumental(track) };
    track.lyricSongId = best.id;
    track.matchPlatform = platform;
    delete track.matchFailed; delete track.matchFailedAt; delete track.matchReason;
    track.recognition = { source: 'online-metadata-match', confidence: best._matchConfidence || .72,
      matchedTitle: best.title, matchedArtist: best.artist, matchedAt: Date.now() };
    const pure = !lyric?.lrc && !lyric?.ylrc && looksInstrumental(track);
    let coverUrl = track.coverUrl || '';
    if (best.coverUrl) {
      track.coverSourceUrl = best.coverUrl;
      track.coverCacheScope = 'offline';
    }
    if (!coverUrl && best.coverUrl) {
      const cover = await runScopedCacheMutation('offline', offlineEpoch,
        () => window.ripple.cacheOfflineCover?.(best.coverUrl, `${track.id}:${best.id}`).catch(() => null));
      if (!stillAutomatic()) return { status: 'stale' };
      if (cover?.url) {
        coverUrl = cover.url;
        track.coverUrl = cover.url;
        track.coverMatchedOnline = true;
        track.coverCacheScope = 'offline';
        if (state.tracks[state.current]?.id === track.id) applyCover(track);
      }
    }
    if (!coverUrl && track.matchPlatform === 'netease') {
      await fetchMatchedCover(track, best.id, state.lyricToken, true, offlineEpoch, revision);
      coverUrl = track.coverUrl || '';
    }
    if (!stillAutomatic()) return { status: 'stale', pure };
    await runScopedCacheMutation('offline', offlineEpoch, () => window.ripple.cacheSet?.('offline', `local-match:${track.id}`, {
      platform: track.matchPlatform,
      songId: best.id,
      lrc: lyric?.lrc || '',
      tlrc: lyric?.tlrc || '',
      ylrc: lyric?.ylrc || '',
      rlrc: lyric?.rlrc || '',
      pure,
      coverUrl,
      coverSourceUrl: track.coverSourceUrl || best.coverUrl || '',
      coverCacheScope: track.coverCacheScope || 'offline',
      title: best.title,
      artist: best.artist,
      cachedAt: Date.now()
    }).catch(() => {}));
    if (!stillAutomatic()) return { status: 'stale', pure };
    invalidateCacheStats();
    persistLibrary();
    return { status: 'matched', lrc:lyric?.lrc, tlrc:lyric?.tlrc, ylrc:lyric?.ylrc, rlrc:lyric?.rlrc, pure };
  } catch (error) {
    return { status: navigator.onLine ? 'error' : 'offline', error, pure: looksInstrumental(track) };
  }
}

async function autoMatchLocalTrack(track, token) {
  let job = state.localMatchJobs.get(track.id);
  if (!job) {
    job = performLocalTrackMatch(track).finally(() => {
      if (state.localMatchJobs.get(track.id) === job) state.localMatchJobs.delete(track.id);
    });
    state.localMatchJobs.set(track.id, job);
  }
  const result = await job;
  if (token !== state.lyricToken || state.tracks[state.current]?.id !== track.id) return result;
  if (result?.lrc || result?.ylrc) {
    const lines = resolveLyricTracks(result);
    setLyrics(lines, lines.length ? '' : (result.pure ? 'pure' : 'empty'));
    if (lines.length) toast(`已为「${track.title}」匹配到歌词`);
  } else {
    const reason = result?.status === 'offline' || !navigator.onLine
      ? 'offline'
      : result?.status === 'error' ? 'error' : result?.pure ? 'pure' : 'empty';
    setLyrics([], reason);
  }
  return result;
}

async function fetchMatchedCover(track, songId, token, offline = false, expectedEpoch = cacheEpoch(offline ? 'offline' : 'online'), revision = Number(track.matchRevision) || 0) {
  const scope = offline ? 'offline' : 'online';
  const valid = () => isCacheEpochCurrent(scope, expectedEpoch) && !track.userConfirmed && (Number(track.matchRevision) || 0) === revision;
  try {
    const detail = await window.ripple.netDetail({ id: songId });
    if (!detail?.picUrl || !valid()) return false;
    track.coverSourceUrl = detail.picUrl;
    track.coverCacheScope = scope;
    const cover = await runScopedCacheMutation(scope, expectedEpoch, () => (offline
      ? window.ripple.cacheOfflineCover?.(detail.picUrl, `${track.id}:${songId}`)
      : window.ripple.netCover(detail.picUrl)));
    if (!cover?.url || !valid()) return false;
    track.coverUrl = cover.url;
    if (offline) track.coverMatchedOnline = true;
    persistLibrary();
    renderTrackList();
    if (state.tracks[state.current]?.id === track.id) applyCover(track);
    return true;
  } catch {
    // 封面匹配失败静默降级
    return false;
  }
}

function pickBestMatch(candidates, track) {
  let best = null;
  let bestScore = 0;
  for (const candidate of candidates.slice(0, 24)) {
    const titleScore = textSimilarity(track.title, candidate.title);
    const artistUnknown = !track.artist || /^(本地音乐|未知歌手|unknown)$/i.test(track.artist);
    const artistScore = artistUnknown
      ? .55
      : Math.max(...String(candidate.artist || '').split(/[\/、,&]/).map((name) => textSimilarity(track.artist, name)), 0);
    const albumScore = textSimilarity(track.album, candidate.album);
    const durationScore = Number.isFinite(track.duration) && Number.isFinite(candidate.duration)
      ? Math.max(0, 1 - Math.abs(track.duration - candidate.duration) / 18)
      : .45;
    const exactTitleBonus = normalizeMatchText(track.title) === normalizeMatchText(candidate.title) ? .07 : 0;
    const durationPenalty = Number.isFinite(track.duration) && Number.isFinite(candidate.duration) && Math.abs(track.duration - candidate.duration) > 35 ? .18 : 0;
    const score = titleScore * .6 + artistScore * .25 + albumScore * .05 + durationScore * .1 + exactTitleBonus - durationPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  if (bestScore < .58 || !best) return null;
  return { ...best, _matchConfidence: Math.max(.58, Math.min(.99, bestScore)) };
}

function looksInstrumental(track) {
  const text = `${track?.title || ''} ${track?.album || ''}`.toLowerCase();
  return /纯音乐|纯音樂|instrumental|伴奏|piano|钢琴曲|鋼琴曲|轻音乐|輕音樂|bgm|soundtrack|ost/.test(text);
}

function normalizeMatchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\(.*?\)|（.*?）|\[.*?\]|【.*?】/g, '')
    .replace(/[\s\-_·•,，.。!！?？:：;；'’"\"&＆/\\|~～]+/g, '');
}

function textSimilarity(a, b) {
  const left = normalizeMatchText(a);
  const right = normalizeMatchText(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.includes(right) || right.includes(left)) {
    return .8 + .2 * (Math.min(left.length, right.length) / Math.max(left.length, right.length));
  }
  if (left.length < 2 || right.length < 2) return 0;
  const grams = new Map();
  for (let i = 0; i < left.length - 1; i += 1) {
    const gram = left.slice(i, i + 2);
    grams.set(gram, (grams.get(gram) || 0) + 1);
  }
  let overlap = 0;
  for (let i = 0; i < right.length - 1; i += 1) {
    const gram = right.slice(i, i + 2);
    const count = grams.get(gram) || 0;
    if (count > 0) {
      overlap += 1;
      grams.set(gram, count - 1);
    }
  }
  return (2 * overlap) / (left.length + right.length - 2);
}

async function warmLocalMatches() {
  // Startup should stay responsive even with a large library. Only warm a few
  // unmatched tracks while idle; every selected local track is still matched
  // immediately by loadTrackLyrics().
  for (const track of state.tracks.slice(0, 4)) {
    if (track.source || track.lyricSongId || hasFreshLocalMatchFailure(track)) continue;
    await autoMatchLocalTrack(track, state.lyricToken);
    await new Promise((resolve) => setTimeout(resolve, 180));
  }
}

/* ---------- 音源 / 音质与定时关闭 ---------- */

function syncOnlineControls() {
  $('#onlinePreflight').checked = state.streamPreflightEnabled;
  $$('#onlineSourceSwitch [data-online-source]').forEach((button) => {
    const active = button.dataset.onlineSource === state.onlineSource;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $$('#audioQualitySwitch [data-audio-quality]').forEach((button) => {
    const active = button.dataset.audioQuality === state.audioQuality;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const sourceName = state.onlineSource === 'all' ? '全部音源' : PLATFORM_LABELS[state.onlineSource];
  const qualityNames = { auto: '自动', standard: '标准', high: '高品质', lossless: '无损' };
  const limited = `${sourceName} · 优先请求${qualityNames[state.audioQuality]}，无权限时会明确降级`;
  const privateLibrary = state.onlineSource === 'navidrome';
  $('#audioQualityHint').textContent = privateLibrary ? 'Navidrome 按服务器为 Ripple 配置的音质播放' : limited;
  $('#audioQualitySwitch').closest('.online-control-group').hidden = privateLibrary;
  $('#chartChips').hidden = privateLibrary;
  renderSearchHistory();
}

let navidromeConnection = { connected: false };

function selectOnlineSource(source) {
  const previous = state.onlineSource;
  state.onlineSource = source;
  localStorage.setItem('ripple-online-source', source);
  syncOnlineControls();
  clearTimeout(onlineDebounce);
  if (previous !== source && (previous === 'navidrome' || source === 'navidrome')) $('#onlineSearch').value = '';
  const query = $('#onlineSearch').value.trim();
  if (query) void runOnlineSearch(query);
  else if (previous === 'navidrome' || source === 'navidrome') handleOnlineInput();
}

function updateNavidromeStatus(status) {
  navidromeConnection = status;
  $('#navidromeAccount').classList.toggle('connected', status.connected);
  $('#navidromeAccountAction').textContent = status.connected ? '管理' : '连接';
  $('#navidromeAccountStatus').textContent = status.connected ? `已连接 · ${status.username}` : '自托管音乐曲库';
  $('#navidromeDisconnect').hidden = !status.connected;
}

function openNavidromeDialog() {
  const dialog = $('#navidromeDialog');
  if (dialog.open) return;
  $('#navidromeServer').value = navidromeConnection.server || '';
  $('#navidromeUser').value = navidromeConnection.username || '';
  $('#navidromePassword').value = '';
  $('#navidromeFormStatus').textContent = navidromeConnection.connected ? '当前连接已保存。' : '';
  dialog.showModal();
}

function bindNavidromeControls() {
  const dialog = $('#navidromeDialog');
  const form = $('#navidromeForm');
  const connect = $('#navidromeConnect');
  const disconnect = $('#navidromeDisconnect');
  const status = $('#navidromeFormStatus');
  const password = $('#navidromePassword');
  const setBusy = (busy) => {
    form.setAttribute('aria-busy', String(busy));
    connect.disabled = disconnect.disabled = $('#navidromeClose').disabled = busy;
  };
  $('#navidromeAccount').addEventListener('click', openNavidromeDialog);
  $('#navidromeClose').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => { if (connect.disabled) event.preventDefault(); });
  dialog.addEventListener('close', () => { password.value = ''; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (connect.disabled) return;
    setBusy(true);
    status.textContent = '正在验证服务器与账号…';
    try {
      const result = await window.ripple.navidromeConnect({
        server: $('#navidromeServer').value,
        username: $('#navidromeUser').value,
        password: password.value
      });
      if (result.error) {
        status.textContent = result.error;
        return;
      }
      updateNavidromeStatus(result);
      $('#onlineSearch').value = '';
      selectOnlineSource('navidrome');
      dialog.close();
      $('#onlineSearch').focus();
    } catch {
      status.textContent = '无法连接 Navidrome，请重试';
    } finally {
      password.value = '';
      setBusy(false);
    }
  });
  disconnect.addEventListener('click', async () => {
    setBusy(true);
    try {
      const result = await window.ripple.navidromeDisconnect();
      if (result.error) {
        status.textContent = result.error;
        return;
      }
      updateNavidromeStatus(result);
      if (state.onlineSource === 'navidrome') selectOnlineSource('all');
      dialog.close();
      $('#navidromeAccount').focus();
    } catch {
      status.textContent = '无法断开 Navidrome，请重试';
    } finally {
      setBusy(false);
    }
  });
  void window.ripple.navidromeStatus().then((result) => {
    updateNavidromeStatus(result);
    if (!result.connected && state.onlineSource === 'navidrome') selectOnlineSource('all');
  }).catch(() => {});
}

function setSleepTimer(value) {
  if (value === 'end') {
    state.sleep = { mode: 'end', endAt: 0 };
    toast('将在本曲播放结束后关闭 Ripple');
  } else {
    const minutes = Number(value);
    state.sleep = minutes > 0
      ? { mode: 'time', endAt: Date.now() + minutes * 60 * 1000 }
      : { mode: 'off', endAt: 0 };
    toast(minutes > 0 ? `将在 ${minutes} 分钟后关闭 Ripple` : '定时关闭已取消');
  }
  localStorage.setItem('ripple-sleep-timer', JSON.stringify(state.sleep));
  scheduleSleepTimerTick();
}

function restoreSleepTimer() {
  if (!state.sleep || typeof state.sleep !== 'object') state.sleep = { mode: 'off', endAt: 0 };
  if (state.sleep.mode === 'time' && (!Number.isFinite(state.sleep.endAt) || state.sleep.endAt <= Date.now())) {
    state.sleep = { mode: 'off', endAt: 0 };
    localStorage.removeItem('ripple-sleep-timer');
  }
  scheduleSleepTimerTick();
}

function scheduleSleepTimerTick() {
  clearTimeout(state.sleepTick);
  state.sleepTick = 0;
  tickSleepTimer();
  if (state.sleep?.mode !== 'time') return;
  const remaining = state.sleep.endAt - Date.now();
  if (remaining <= 0) return;
  // The label changes only when ceil(minutes) changes, so waking every second
  // wastes work. Wake at the next minute boundary or at the exact end time.
  const minuteBoundary = remaining % 60000 || 60000;
  const delay = Math.min(remaining, Math.max(250, minuteBoundary + 24));
  state.sleepTick = window.setTimeout(scheduleSleepTimerTick, delay);
}

function tickSleepTimer() {
  const label = $('#sleepTimerLabel');
  const status = $('#sleepTimerStatus');
  if (state.sleep?.mode === 'end') {
    label.textContent = '本曲';
    status.textContent = '本曲结束后关闭';
    $('#sleepTimer').classList.add('active');
    return;
  }
  if (state.sleep?.mode === 'time') {
    const remaining = Math.max(0, state.sleep.endAt - Date.now());
    if (remaining <= 0) {
      finishSleepTimer();
      return;
    }
    const minutes = Math.ceil(remaining / 60000);
    label.textContent = `${minutes}m`;
    status.textContent = `还剩 ${minutes} 分钟`;
    $('#sleepTimer').classList.add('active');
    return;
  }
  label.textContent = '定时';
  status.textContent = '未设置';
  $('#sleepTimer').classList.remove('active');
}

function finishSleepTimer() {
  clearTimeout(state.sleepTick);
  state.sleepTick = 0;
  state.sleep = { mode: 'off', endAt: 0 };
  localStorage.removeItem('ripple-sleep-timer');
  setPlaybackIntent(false);
  audio.pause();
  tickSleepTimer();
  toast('定时结束，Ripple 即将关闭');
  setTimeout(() => window.ripple.windowAction('close'), 550);
}

/* ---------- 在线搜索与播放 ---------- */

function rememberSearch(kind, rawQuery) {
  if (!window.ExperienceTools.canRecord() || (kind === 'online' && state.onlineSource === 'navidrome')) return;
  const query = String(rawQuery || '').trim().slice(0, 60);
  if (!query) return;
  const current = Array.isArray(state.searchHistory[kind]) ? state.searchHistory[kind] : [];
  state.searchHistory[kind] = [query, ...current.filter((item) => item !== query)].slice(0, 8);
  localStorage.setItem(`ripple-search-${kind}`, JSON.stringify(state.searchHistory[kind]));
  renderSearchHistory();
}

function renderSearchHistory() {
  const rows = Array.isArray(state.searchHistory.online) ? state.searchHistory.online : [];
  const wrap = $('#onlineSearchMemory');
  wrap.hidden = rows.length === 0 || state.onlineSource === 'navidrome';
  $('#onlineSearchHistory').innerHTML = rows
    .map((query) => `<button data-history-query="${escapeHtml(query)}">${escapeHtml(query)}</button>`)
    .join('');
}

let onlineDebounce;
function handleOnlineInput() {
  clearTimeout(onlineDebounce);
  const query = ($('#onlineSearch')?.value || '').trim();
  if (!query) {
    if (state.searchOperationId) void window.ripple.netTaskCancel?.(state.searchOperationId).catch(() => {});
    state.searchOperationId = '';
    state.onlineSeq += 1;
    state.onlineLoading = false;
    state.onlineRows = [];
    $('#onlineStatus').classList.remove('error');
    $('#onlineStatus').textContent = state.onlineSource === 'navidrome'
      ? '输入歌名、歌手或专辑，搜索你的 Navidrome 曲库' : '输入关键词，选择音源后开始搜索';
    $('#onlineList').innerHTML = '';
    clearListBusy('#onlineList');
    return;
  }
  onlineDebounce = setTimeout(() => runOnlineSearch(query), 450);
}

async function runOnlineSearch(query) {
  if (state.searchOperationId) void window.ripple.netTaskCancel?.(state.searchOperationId).catch(() => {});
  const seq = ++state.onlineSeq;
  const operationId = `search:${Date.now()}:${seq}`;
  state.searchOperationId = operationId;
  const onlineEpoch = cacheEpoch('online');
  const source = state.onlineSource;
  const privateLibrary = source === 'navidrome';
  state.onlineLoading = true;
  $('#onlineStatus').classList.remove('error');
  const sourceName = source === 'all' ? '网易云、QQ与酷狗' : PLATFORM_LABELS[source];
  $('#onlineStatus').innerHTML = `<span class="online-spinner"></span>正在搜索${sourceName}…`;
  if (!state.onlineRows.length) renderListSkeleton('#onlineList', 7);
  let diskCache = null;
  try {
    const cacheKey = `${source}:${query}`;
    let result = privateLibrary ? null : onlineQueryCache.get(cacheKey);
    if (!result && !privateLibrary) {
      diskCache = await window.ripple.cacheGet?.('online', `search:${cacheKey}`).catch(() => null);
      const fresh = diskCache?.result && Date.now() - Number(diskCache.cachedAt || 0) < 30 * 60 * 1000;
      const diskFailures = Object.values(diskCache?.result?.errors || {}).filter(Boolean);
      if (diskCache?.result && (!navigator.onLine || (fresh && diskFailures.length === 0))) result = diskCache.result;
    }
    if (!result && !privateLibrary && !navigator.onLine) throw new Error('当前离线且没有这次搜索的本机缓存');
    if (seq !== state.onlineSeq) return;
    if (!result) result = await window.ripple.netSearch({ query, source, operationId });
    if (seq !== state.onlineSeq) return;
    const rowCount = ['netease', 'qq', 'kugou', 'navidrome']
      .reduce((sum, platform) => sum + (Array.isArray(result?.[platform]) ? result[platform].length : 0), 0);
    const failures = Object.values(result?.errors || {}).filter(Boolean);
    if (!rowCount && failures.length && result !== diskCache?.result) {
      if (diskCache?.result) {
        if (seq !== state.onlineSeq) return;
        state.onlineLoading = false;
        renderOnlineResults(diskCache.result, query, 'stale');
        return;
      }
      throw new Error(failures[0] || '音乐平台暂时不可用');
    }
    const completeResult = !privateLibrary && failures.length === 0;
    if (rowCount) {
      rememberSearch('online', query);
      if (completeResult) {
        onlineQueryCache.set(cacheKey, result);
        if (onlineQueryCache.size > 40) onlineQueryCache.delete(onlineQueryCache.keys().next().value);
      }
    }
    if (rowCount && completeResult && (!diskCache?.result || result !== diskCache.result)) {
      runScopedCacheMutation('online', onlineEpoch, () => window.ripple.cacheSet?.('online', `search:${cacheKey}`, {
        result,
        query,
        source,
        cachedAt: Date.now()
      })).then((saved) => { if (saved) invalidateCacheStats(); }).catch(() => {});
    }
    if (seq !== state.onlineSeq) return;
    state.onlineLoading = false;
    renderOnlineResults(result, query, result === diskCache?.result ? 'cache' : 'network');
  } catch (error) {
    if (seq !== state.onlineSeq) return;
    state.onlineLoading = false;
    if (diskCache?.result) {
      renderOnlineResults(diskCache.result, query, 'stale');
      return;
    }
    $('#onlineStatus').classList.add('error');
    $('#onlineStatus').textContent = `搜索失败：${error?.message || '网络异常'}`;
    state.onlineRows = [];
    $('#onlineList').innerHTML = '';
    clearListBusy('#onlineList');
  }
}

function handleOnlineListAction(event) {
  if(event.target.closest('#onlineMore')){appendOnlineResults();return;}
  const row = event.target.closest('.online-row');
  if (!row) return;
  const item = state.onlineRows[Number(row.dataset.online)];
  if (!item) return;
  if (event.target.closest('.row-queue-next')) queueOnlineNext(item);
  else playOnlineTrack(item, row);
}

function handleOnlineListKeydown(event) {
  const focusedRow=event.target.closest('.online-row');
  if(event.key==='ArrowDown'&&focusedRow&&focusedRow===document.querySelector('#onlineList .online-row:last-of-type'))appendOnlineResults();
  if (moveListFocus(event, '#onlineList .online-row')) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (event.target.closest('.row-queue-next')) return;
  const row = event.target.closest('.online-row');
  const item = state.onlineRows[Number(row?.dataset.online)];
  if (!row || !item) return;
  event.preventDefault();
  event.stopPropagation();
  playOnlineTrack(item, row);
}

function renderOnlineResults(result, query, origin = 'network') {
  clearListBusy('#onlineList');
  const platforms = state.onlineSource === 'all' ? ['netease', 'qq', 'kugou'] : [state.onlineSource];
  const groups = platforms.map((platform) => result?.[platform] || []);
  const errors = result?.errors || {};
  const rows = interleaveResults(groups, (item) => `${item.platform}:${item.id}`);
  state.onlineRows = rows.slice(0,ListBatchCore.MAX);
  const statusParts = [];
  if (rows.length) {
    if(rows.length>ListBatchCore.MAX)statusParts.push(`仅显示前 ${ListBatchCore.MAX} 条，请细化搜索`);
    const sources = platforms.length === 1 ? PLATFORM_LABELS[platforms[0]]
      : platforms.map((platform, index) => `${PLATFORM_LABELS[platform]} ${groups[index].length}`).join(' / ');
    statusParts.push(`「${query}」${rows.length} 条 · ${sources}`);
    if (origin === 'cache') statusParts.push(navigator.onLine ? '本机缓存' : '离线结果');
    if (origin === 'stale') statusParts.push('网络不可用，显示上次缓存');
  }
  for (const platform of platforms) {
    if (errors[platform]) statusParts.push(`${PLATFORM_LABELS[platform]}：${errors[platform]}`);
  }
  if (!rows.length && !statusParts.length) statusParts.push('没有找到匹配的歌曲');
  $('#onlineStatus').classList.toggle('error', !rows.length && Boolean(statusParts.length));
  $('#onlineStatus').textContent = statusParts.join(' · ') || '没有找到匹配的歌曲';
  state.onlineRenderLimit=0;
  $('#onlineList').replaceChildren();
  appendOnlineResults(true);
  if(state.lastAnimatedOnlineQuery!==query&&origin==='network')UiMotion.rows($('#onlineList'));
  state.lastAnimatedOnlineQuery=query;
}

function appendOnlineResults(initial=false){
  const list=$('#onlineList');if(!initial&&!list.querySelector('#onlineMore'))return;
  const page=ListBatchCore.page(state.onlineRows.length,state.onlineRenderLimit);
  if(page.end===page.start)return;
  let more=list.querySelector('#onlineMore');if(!more){more=document.createElement('button');more.id='onlineMore';more.type='button';more.className='online-more secondary-button';more.setAttribute('aria-controls','onlineList');list.append(more);}
  more.insertAdjacentHTML('beforebegin',state.onlineRows.slice(page.start,page.end).map((item,offset)=>{const index=page.start+offset;return `
    <div class="track-row online-row" data-online="${index}" role="button" tabindex="0">
      <span class="track-main">
        ${item.coverUrl ? `<img class="online-cover" loading="lazy" src="${escapeHtml(item.coverUrl)}" alt="" draggable="false">` : '<i class="online-cover online-cover-empty" aria-hidden="true">♪</i>'}
        <span class="platform-badge ${item.platform}">${PLATFORM_LABELS[item.platform]}</span>
        <span class="track-name"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.artist)}${item.qualities?.length ? ` · ${item.qualities.includes('lossless') ? '无损' : item.qualities.includes('high') ? '高品质' : '标准'}` : ''}</small></span>
      </span>
      <span class="track-album">${escapeHtml(item.album || '—')}</span>
      <span class="track-duration">${item.duration ? formatTime(item.duration) : '—:—'}</span>
      <button class="row-queue-next" type="button" title="下一首播放">下一首</button>
    </div>`;}).join(''));
  state.onlineRenderLimit=page.end;
  if(page.remaining){more.textContent=`加载更多 · 已显示 ${page.end} / ${page.total}`;}
  else{const focused=more===document.activeElement;more.remove();if(focused)list.querySelector(`[data-online="${page.start}"]`)?.focus({preventScroll:true});}
}

function interleaveResults(groups, identify = (item) => `${normalizeMatchText(item.title)}|${normalizeMatchText(item.artist)}`) {
  const rows = [];
  const seen = new Set();
  const push = (item) => {
    const key = identify(item);
    if (seen.has(key)) return;
    seen.add(key);
    rows.push(item);
  };
  const length = Math.max(0, ...groups.map((group) => group.length));
  for (let i = 0; i < length; i += 1) {
    for (const group of groups) if (group[i]) push(group[i]);
  }
  return rows;
}

/* ---------- 在线播放加载界面 ---------- */

const STREAM_STAGE_TEXTS = {
  connect: '正在连接音乐平台…',
  account: '正在确认账号可用音源…',
  verify: '正在验证媒体地址…',
  sniff: '正在连接官方网页版播放器…',
  fallback: '正在请求备用音源…',
  cached: '已找到可复用的音源…',
  buffer: '正在缓冲音频…'
};
const STREAM_REQUEST_TIMEOUT_MS = 25000;
const STREAM_FAILURE_VISIBLE_MS = 1800;
let streamPlayback = null;
let streamPreflight = null;
const streamPreflightTransport = {
  request: (payload, operationId) => window.ripple.netStream(payload, operationId),
  cancel: (operationId) => window.ripple.netStreamCancel(operationId, 'superseded')
};

function cancelStreamPreflight() {
  if (streamPreflight && !streamPreflight.done) {
    streamPreflightTransport.cancel(streamPreflight.operationId).catch(() => {});
  }
  streamPreflight = null;
}

function streamIsFresh(track, reserve = 0) {
  const now = Date.now();
  return Boolean(track.url && track.streamResolvedAt && now - track.streamResolvedAt < 120_000 - reserve
    && (!track.streamExpiresAt || track.streamExpiresAt > now + reserve));
}

function upcomingStream() {
  // Only an explicit queue or a deterministic successor can be prepared.
  const currentId = state.tracks[state.current]?.id;
  for (const slot of state.playQueue) {
    const track = state.tracks.find((item) => item.id === QueueView.slotTrackId(slot));
    if (track && track.id !== currentId && !track.sourceUnavailable) return track;
  }
  if (state.radioActive || !['sequence', 'loop'].includes(state.playMode)) return null;
  return state.tracks[state.current + 1] || (state.playMode === 'loop' ? state.tracks[0] : null);
}

function maybePreflightNextStream(remaining) {
  if (!(remaining >= 0 && remaining <= 12) || !state.streamPreflightEnabled || !state.playbackWanted || audio.paused
      || !navigator.onLine || navigator.connection?.saveData || !window.ExperienceTools.canRecord()
      || window.ListeningTools.status().enabled || state.activeStreamOperationId) return;
  if (streamPreflight?.generation === state.trackSelectionGeneration) return;
  const track = upcomingStream();
  if (!track?.source || track.source === 'navidrome' || track.sourceUnavailable || track.offlineAudio || track.id === state.tracks[state.current]?.id
      || streamIsFresh(track, 12000)) return;
  cancelStreamPreflight();
  const operationId = 'warm-' + nextStreamOperationId();
  const job = { operationId, platform: track.source, trackId: track.id, generation: state.trackSelectionGeneration, done: false };
  streamPreflight = job;
  job.finished = streamPreflightTransport.request({
    ...track, platform: track.source, id: track.onlineId || track.id.split(':')[1], quality: state.audioQuality
  }, operationId).catch(() => {}).finally(() => { job.done = true; });
}

function nextStreamOperationId() {
  state.streamOperationSequence += 1;
  return `stream:${Date.now().toString(36)}:${state.streamOperationSequence.toString(36)}`;
}

function cancelActiveStreamOperation(reason = 'canceled') {
  const operationId = state.activeStreamOperationId;
  if (!operationId) return '';
  state.activeStreamOperationId = '';
  state.streamCancelGeneration += 1;
  window.ripple.netStreamCancel?.(operationId, reason).catch(() => {});
  return operationId;
}

function showStreamLoading(title, track = state.tracks[state.current]) {
  const trackId = track?.source ? track.id : track?.platform ? `${track.platform}:${track.id}` : '';
  if (streamPreflight?.trackId !== trackId) cancelStreamPreflight();
  const preflight = streamPreflight;
  const startedAt = performance.now();
  const returnFocus = state.streamReturnFocus || document.activeElement;
  cancelActiveStreamOperation('superseded');
  if (streamPlayback || $('#streamLoading').classList.contains('show')) hideStreamLoading();
  state.streamToken += 1;
  const operationId = nextStreamOperationId();
  state.activeStreamOperationId = operationId;
  state.streamReturnFocus = returnFocus instanceof HTMLElement ? returnFocus : null;
  clearTimeout(state.streamExitTimer);
  $('#streamLoadingTitle').textContent = title || '准备播放';
  const artwork=$('#streamLoadingArt');if(artwork)artwork.src=RecordArt.artwork(track||{});
  $('#streamLoading').dataset.stage='connect';
  $('#streamLoadingText').textContent = STREAM_STAGE_TEXTS.connect;
  $('#streamLoading').classList.remove('failed');
  $('#streamLoading').setAttribute('aria-busy', 'true');
  clearTimeout(state.streamStageTimer);
  const token = state.streamToken;
  state.streamStageTimer = setTimeout(() => {
    if (token !== state.streamToken) return;
    window.SurfaceSystem?.dismissPopovers();
    $('#streamLoading').classList.add('show');
    $('#streamLoading').setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      if (token === state.streamToken && $('#streamLoading').classList.contains('show')) {
        $('#streamLoadingCancel')?.focus({ preventScroll: true });
      }
    });
  }, 180);
  return { token, operationId, startedAt, sourceReadyAt: 0, preflight };
}

function startStreamPlayback(loading, track) {
  if (loading.token !== state.streamToken) return;
  streamPlayback = { ...loading, trackId: track.id, platform: track.source,
    generation: state.trackSelectionGeneration, sourceReadyAt: loading.sourceReadyAt || performance.now() };
  $('#streamLoading').dataset.stage = 'buffer';
  $('#streamLoadingText').textContent = STREAM_STAGE_TEXTS.buffer;
}

function finishStreamPlayback() {
  const attempt = streamPlayback;
  if (!attempt || state.tracks[state.current]?.id !== attempt.trackId
    || state.trackSelectionGeneration !== attempt.generation || !state.playbackWanted
    || audio.paused || audio.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
  const now = performance.now();
  const samples = window.rippleStreamTimings ??= [];
  samples.push({ platform: attempt.platform, sourceMs: Math.round(attempt.sourceReadyAt - attempt.startedAt),
    playingMs: Math.round(now - attempt.startedAt), cacheHit: Boolean(attempt.cacheHit) });
  if (samples.length > 24) samples.shift();
  hideStreamLoading();
  if (motionAllowed()) {
    const button = $('#play');
    const rect = button.getBoundingClientRect();
    window.ParticleMotes?.gather(button, { count: 24, duration: 330, local: true,
      anchor: { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } });
  }
}

function requestOnlineStream(payload, operationId, preflight) {
  if (!navigator.onLine) {
    if (state.activeStreamOperationId === operationId) state.activeStreamOperationId = '';
    return Promise.resolve({
      operationId,
      error: '当前设备离线，无法获取新的在线音源',
      offline: true
    });
  }
  let timeoutId = 0;
  const request = Promise.resolve()
    .then(async () => {
      if (preflight && !preflight.done && !payload.refresh) {
        // A nearly finished background request can fill the validated cache.
        // Give it less than a network round trip before taking the direct path.
        let handoffTimer;
        await Promise.race([preflight.finished, new Promise(resolve => { handoffTimer = setTimeout(resolve, 360); })]);
        clearTimeout(handoffTimer);
      }
      if (streamPreflight === preflight) cancelStreamPreflight();
      if (operationId !== state.activeStreamOperationId) return { canceled: true };
      return streamPreflightTransport.request(payload, operationId);
    })
    .catch((error) => ({ error: error?.message || '网络请求失败' }));
  const timeout = new Promise((resolve) => {
    timeoutId = setTimeout(() => {
      window.ripple.netStreamCancel?.(operationId, 'timeout').catch(() => {});
      resolve({
        operationId,
        error: '获取音源超时，请检查网络后重试',
        timedOut: true
      });
    }, STREAM_REQUEST_TIMEOUT_MS);
  });
  return Promise.race([request, timeout]).finally(() => {
    clearTimeout(timeoutId);
    if (state.activeStreamOperationId === operationId) state.activeStreamOperationId = '';
  });
}

function showStreamFailure(message, token = state.streamToken) {
  if (token !== state.streamToken) return;
  clearTimeout(state.streamStageTimer);
  clearTimeout(state.streamExitTimer);
  $('#streamLoadingTitle').textContent = '获取失败';
  $('#streamLoadingText').textContent = message || '未能获取播放地址，请稍后重试';
  window.SurfaceSystem?.dismissPopovers();
  $('#streamLoading').classList.add('failed', 'show');
  $('#streamLoading').setAttribute('aria-hidden', 'false');
  $('#streamLoading').setAttribute('aria-busy', 'false');
  state.streamExitTimer = setTimeout(() => {
    if (token === state.streamToken) hideStreamLoading();
  }, STREAM_FAILURE_VISIBLE_MS);
}

function setStreamStage(stage, operationId) {
  if (!operationId || operationId !== state.activeStreamOperationId) return;
  const text = STREAM_STAGE_TEXTS[stage];
  if (text) {
    $('#streamLoading').dataset.stage=stage;
    $('#streamLoadingText').textContent = text;
  }
}

function cancelStreamLoading() {
  if (!$('#streamLoading').classList.contains('show')) return;
  state.onlinePlayOperation += 1;
  state.streamRetryTrack = '';
  cancelActiveStreamOperation('canceled');
  cancelStreamPreflight();
  if (streamPlayback) {
    setPlaybackIntent(false);
    audio.pause();
  }
  hideStreamLoading();
  toast('已取消获取在线音源');
}

function hideStreamLoading(operationId = '') {
  if (operationId && state.activeStreamOperationId && state.activeStreamOperationId !== operationId) return;
  const wasVisible = $('#streamLoading').classList.contains('show');
  const returnFocus = state.streamReturnFocus;
  if (!operationId || state.activeStreamOperationId === operationId) state.activeStreamOperationId = '';
  const token = ++state.streamToken;
  clearTimeout(state.streamStageTimer);
  clearTimeout(state.streamExitTimer);
  streamPlayback = null;
  $('#streamLoading').classList.remove('show');
  $('#streamLoading').setAttribute('aria-hidden', 'true');
  $('#streamLoading').setAttribute('aria-busy', 'false');
  state.streamReturnFocus = null;
  setTimeout(() => {
    if (token === state.streamToken) $('#streamLoading').classList.remove('failed');
  }, 380);
  if (wasVisible) requestAnimationFrame(() => {
    if (token !== state.streamToken) return;
    const target = state.activeView === 'player' ? $('#play') : returnFocus;
    if (target instanceof HTMLElement && target.getClientRects().length) target.focus();
  });
}

async function playOnlineTrack(item, row, options = {}) {
  if (!item) return;
  const operation = ++state.onlinePlayOperation;
  hidePlayError();
  const onlineEpoch = cacheEpoch('online');
  row?.classList.add('loading');
  const strong = row?.querySelector('.track-name strong');
  const originalText = strong?.textContent;
  if (row) row.dataset.streamOperation = String(operation);
  if (strong) strong.innerHTML = `<span class="online-spinner"></span>${escapeHtml(originalText)}`;
  const loading = showStreamLoading(`${item.title} · ${PLATFORM_LABELS[item.platform]}`, item);
  let result;
  try {
    result = await requestOnlineStream({
      ...item,
      platform: item.platform,
      id: item.id,
      quality: state.audioQuality
    }, loading.operationId, loading.preflight);
    if (result?.url) {
      loading.sourceReadyAt = performance.now();
      loading.cacheHit = result.cacheHit;
    }
  } finally {
    if (row?.dataset.streamOperation === String(operation)) {
      delete row.dataset.streamOperation;
      row.classList.remove('loading');
      if (strong) strong.textContent = originalText;
    }
    if (operation === state.onlinePlayOperation) {
      if (result?.timedOut) showStreamFailure(result.error, loading.token);
      else if (!result?.url && loading.token === state.streamToken) hideStreamLoading(loading.operationId);
    }
  }
  if (operation !== state.onlinePlayOperation || result?.url && loading.token !== state.streamToken) return;
  if (!result?.url) {
    const retry = result?.retryable !== false && !result?.canceled
      ? () => void playOnlineTrack(item, row?.isConnected ? row : null, options) : null;
    showPlayError(result?.error || '未能获取播放地址', result?.pageUrl || item.pageUrl, retry,
      result?.canceled ? null : { track: item, stay: options.stay });
    return;
  }
  const trackId = `${item.platform}:${item.id}`;
  const existingTrack = state.tracks.find((entry) => entry.id === trackId);
  const existingCover = existingTrack?.coverUrl || '';
  let track = {
    id: trackId,
    onlineId: item.id,
    title: item.title,
    artist: item.artist,
    album: item.album || '在线音乐',
    duration: item.duration,
    url: makeStreamProxyUrl(result.url),
    source: item.platform,
    pageUrl: item.pageUrl,
    streamQuality: result.qualityLabel || '',
    streamResolvedAt: Date.now(),
    streamExpiresAt: result.expiresAt || 0,
    mediaMid: item.mediaMid,
    hash: item.hash,
    highHash: item.highHash,
    losslessHash: item.losslessHash,
    albumId: item.albumId,
    encodeId: item.encodeId,
    qualities: item.qualities || []
    ,
    coverUrl: item.coverUrl || existingCover,
    coverSourceUrl: item.coverUrl || existingTrack?.coverSourceUrl || '',
    coverCacheScope: existingTrack?.coverCacheScope || 'online'
  };
  let index = state.tracks.findIndex((entry) => entry.id === track.id);
  if (index < 0) {
    index = appendTrackRecord(track);
    if (index < 0) { hideStreamLoading(loading.operationId); return; }
    track = state.tracks[index];
  } else {
    Object.assign(state.tracks[index], track);
    track = state.tracks[index];
  }
  persistLibrary();
  runScopedCacheMutation('online', onlineEpoch, () => window.ripple.cacheSet?.('online', `track:${item.platform}:${item.id}`, {
    item: {
      platform: item.platform,
      id: item.id,
      title: item.title,
      artist: item.artist,
      album: item.album || '',
      duration: item.duration,
      coverUrl: item.coverUrl || '',
      pageUrl: item.pageUrl || '',
      qualities: item.qualities || []
    },
    ...(window.ExperienceTools.canRecord() ? { lastPlayedAt: Date.now() } : {})
  })).then((saved) => { if (saved) invalidateCacheStats(); }).catch(() => {});
  toast(`正在播放：${item.title} · ${PLATFORM_LABELS[item.platform]} · ${result.qualityLabel || '自动音质'}${result.via === 'account' ? '（你的账号）' : result.via === 'official-page' ? '（网页版音源）' : ''}`);
  if (!options.stay) switchView('player');
  selectTrack(index, true, { streamLoading: loading });
  void ensureOnlineCover(track, item, onlineEpoch);
}

async function ensureOnlineCover(track, item, expectedEpoch = cacheEpoch('online')) {
  if (!track || track.coverMatchPending) return;
  const onlineEpoch = expectedEpoch;
  if (!isCacheEpochCurrent('online', onlineEpoch)) return;
  track.coverMatchPending = true;
  try {
    if (item.coverUrl) {
      const cover = await runScopedCacheMutation('online', onlineEpoch,
        () => window.ripple.netCover(item.coverUrl).catch(() => null));
      if (cover?.url && isCacheEpochCurrent('online', onlineEpoch)) {
        track.coverUrl = cover.url;
        track.coverSourceUrl = item.coverUrl;
        track.coverCacheScope = 'online';
        persistLibrary();
        renderTrackList();
        if (state.tracks[state.current]?.id === track.id) applyCover(track);
        return;
      }
    }
    if (item.platform === 'navidrome' || !isCacheEpochCurrent('online', onlineEpoch)) return;
    if (item.platform === 'netease'
      && await fetchMatchedCover(track, item.id, state.lyricToken, false, onlineEpoch)) return;
    const query = `${item.title || track.title} ${item.artist || track.artist}`.trim();
    const result = await window.ripple.netSearch({ query, source: 'netease' }).catch(() => null);
    if (!isCacheEpochCurrent('online', onlineEpoch)) return;
    const best = pickBestMatch(result?.netease || [], track);
    if (best) await fetchMatchedCover(track, best.id, state.lyricToken, false, onlineEpoch);
  } finally {
    track.coverMatchPending = false;
  }
}

/* ---------- 我的歌单 ---------- */

async function loadMyPlaylists(force) {
  if ((state.mine.loaded && !force) || (state.mine.loading && !force)) return;
  const requestGeneration = ++mineRequestGeneration;
  const ids = MINE_IDS;
  state.mine.loading = true;
  // 先显示上次成功缓存，网络或平台接口波动时歌单入口仍可见。
  const platforms = ['netease', 'qq', 'kugou'];
  if (platforms.some((platform) => state.mine[platform])) {
    platforms.forEach(renderMinePlatform);
  }
  platforms.forEach((platform) => {
    $(`#mine${ids[platform]}Hint`).textContent = '同步中…';
  });
  const data = await window.ripple.myPlaylists().catch(() => null);
  if (requestGeneration !== mineRequestGeneration) return;
  const mergePlatform = (platform) => {
    const fresh = data?.[platform];
    const cached = state.mine[platform];
    const sameIdentity = String(fresh?.uin || fresh?.userId || fresh?.uid || fresh?.accountId || '') === String(cached?.uin || cached?.userId || cached?.uid || cached?.accountId || '');
    if (fresh?.error && cached?.playlists?.length && sameIdentity && !fresh.needsLogin) {
      return { ...cached, ...fresh, playlists: cached.playlists, cached: true };
    }
    return fresh || cached || { logged: false, playlists: [], error: '无法连接平台' };
  };
  platforms.forEach((platform) => { state.mine[platform] = mergePlatform(platform); });
  const networkSuccess = platforms.some((platform) => data?.[platform] && !data[platform].error);
  state.mine.loaded = !navigator.onLine || networkSuccess;
  state.mine.loading = false;
  const cacheable = {
    netease: state.mine.netease,
    qq: state.mine.qq,
    kugou: state.mine.kugou
  };
  if (Object.values(cacheable).some(Boolean)) localStorage.setItem('ripple-mine-cache', JSON.stringify(cacheable));
  platforms.forEach(renderMinePlatform);
  updatePersonalDock();
}

function renderMinePlatform(platform) {
  const info = state.mine[platform];
  const ids = MINE_IDS;
  const suffix = ids[platform];
  const grid = $(`#mine${suffix}Grid`);
  const loginCard = $(`#mine${suffix}Login`);
  const hint = $(`#mine${suffix}Hint`);
  const strong = loginCard.querySelector('strong');
  const small = loginCard.querySelector('small');
  const action = loginCard.querySelector('button');
  if (!info?.logged) {
    grid.innerHTML = '';
    loginCard.hidden = false;
    hint.textContent = '';
    const saved = info?.credentialPresent && info?.verificationUnavailable;
    strong.textContent = saved ? '网页会话已保存，账号暂无法验证' : `登录${PLATFORM_LABELS[platform]}后同步歌单`;
    small.textContent = info?.message || info?.error || '登录态仅保存在本机；播放权限与会员规则以官方平台为准';
    action.textContent = saved ? '重新验证' : '去登录';
    return;
  }
  if (info.error && !info.playlists?.length) {
    loginCard.hidden = true;
    hint.textContent = '账号已登录 · 同步暂不可用';
    grid.innerHTML = `
      <div class="playlist-sync-state">
        <strong>${PLATFORM_LABELS[platform]}歌单暂未同步</strong>
        <small>${escapeHtml(info.error)}</small>
        <button type="button">重新同步</button>
      </div>`;
    grid.querySelector('button')?.addEventListener('click', () => loadMyPlaylists(true));
    return;
  }
  loginCard.hidden = true;
  hint.textContent = info.cached
    ? `本机缓存 ${info.playlists.length} 个 · 云端同步暂不可用`
    : `${info.playlists.length} 个歌单`;
  if (!info.playlists?.length) {
    grid.innerHTML = `
      <div class="playlist-sync-state">
        <strong>账号已连接</strong>
        <small>这个账号暂时没有可同步的歌单</small>
      </div>`;
    return;
  }
  grid.innerHTML = info.playlists.map((list, index) => `
    <button class="playlist-card" data-platform="${platform}" data-index="${index}">
      ${list.special === 'daily' ? '<span class="playlist-tag">每日</span>' : list.special === 'liked' ? '<span class="playlist-tag">喜欢</span>' : ''}
      <span class="playlist-cover" data-cover="${escapeHtml(list.cover || '')}">♫</span>
      <strong>${escapeHtml(list.name)}</strong>
      <small>${list.count} 首</small>
    </button>`).join('');
  grid.querySelectorAll('.playlist-card').forEach((card) => {
    const list = info.playlists[Number(card.dataset.index)];
    card.addEventListener('click', () => openMinePlaylist(platform, list));
    // 封面经主进程代理缓存后回填
    const coverEl = card.querySelector('.playlist-cover');
    const rawCover = coverEl.dataset.cover;
    if (rawCover) {
      const onlineEpoch = cacheEpoch('online');
      runScopedCacheMutation('online', onlineEpoch, () => window.ripple.netCover(rawCover)).then((cover) => {
        if (cover?.url) coverEl.style.backgroundImage = `url(${JSON.stringify(cover.url)})`;
      }).catch(() => {});
    }
  });
}

function updatePersonalDock() {
  const mineCount = ['netease', 'qq', 'kugou']
    .reduce((sum, platform) => sum + (state.mine[platform]?.playlists?.length || 0), 0);
  const localLiked = state.tracks.filter((track) => state.liked.has(track.id)).length;
  const cloudLikedSources = ['netease', 'qq', 'kugou']
    .filter((platform) => state.mine[platform]?.playlists?.some((list) => list.special === 'liked')).length;
  const mineMeta = $('#quickMineMeta');
  const likedMeta = $('#quickLikedMeta');
  const dockStatus = $('#personalDockStatus');
  if (mineMeta) mineMeta.textContent = mineCount ? `${mineCount} 个账号歌单` : '登录后同步账号歌单';
  if (likedMeta) likedMeta.textContent = `${localLiked} 首本地${cloudLikedSources ? ` · ${cloudLikedSources} 个平台` : ''}`;
  if (dockStatus) dockStatus.textContent = mineCount ? `已连接 ${mineCount} 个歌单` : '本地收藏与账号歌单';
}

function mineDetailRowMarkup(item, index) {
  return `
    <div class="track-row online-row" data-index="${index}" role="button" tabindex="0"
      aria-label="播放 ${escapeHtml(item.title)}，${escapeHtml(item.artist || '未知歌手')}">
      <span class="track-main">
        ${item.coverUrl ? `<img class="online-cover" loading="lazy" src="${escapeHtml(item.coverUrl)}" alt="" draggable="false">` : '<i class="online-cover online-cover-empty" aria-hidden="true">♪</i>'}
        <span class="platform-badge ${item.platform}">${PLATFORM_LABELS[item.platform]}</span>
        <span class="track-name"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.artist)}</small></span>
      </span>
      <span class="track-album">${escapeHtml(item.album || '—')}</span>
      <span class="track-duration">${item.duration ? formatTime(item.duration) : '—:—'}</span>
      <button class="row-queue-next" type="button" title="下一首播放" aria-label="将 ${escapeHtml(item.title)} 加入下一首">下一首</button>
    </div>`;
}

function appendMineDetailRows(batchSize = 120, reset = false) {
  const list = $('#mineDetailList');
  if (reset) {
    list.innerHTML = '';
    list.dataset.rendered = '0';
  }
  const start = Math.max(0, Number(list.dataset.rendered) || 0);
  const end = Math.min(state.mineDetailRows.length, start + Math.max(1, batchSize));
  list.querySelector('#mineDetailLoadMore')?.remove();
  const markup = state.mineDetailRows.slice(start, end)
    .map((item, offset) => mineDetailRowMarkup(item, start + offset)).join('');
  const remaining = state.mineDetailRows.length - end;
  list.insertAdjacentHTML('beforeend', markup + (remaining > 0
    ? `<button class="library-load-more" id="mineDetailLoadMore" type="button">再显示 ${Math.min(120, remaining)} 首<small>还有 ${remaining} 首</small></button>`
    : ''));
  list.dataset.rendered = String(end);
}

function handleMineDetailListAction(event) {
  if (event.target.closest('#mineDetailLoadMore')) {
    appendMineDetailRows();
    return;
  }
  const row = event.target.closest('.online-row');
  const item = state.mineDetailRows[Number(row?.dataset.index)];
  if (!row || !item) return;
  if (event.target.closest('.row-queue-next')) queueOnlineNext(item);
  else playOnlineTrack(item, row);
}

function handleMineDetailListKeydown(event) {
  if (moveListFocus(event, '#mineDetailList .online-row')) return;
  if (!['Enter', ' '].includes(event.key) || event.target.closest('.row-queue-next')) return;
  const row = event.target.closest('.online-row');
  const item = state.mineDetailRows[Number(row?.dataset.index)];
  if (!row || !item) return;
  event.preventDefault();
  event.stopPropagation();
  playOnlineTrack(item, row);
}

function renderMinePlaylistTracks(platform, list, result, origin = 'network', cachedAt = 0, renderLimit = 120) {
  const tracks = Array.isArray(result?.tracks)
    ? result.tracks.map((item) => ({ ...item, platform: item.platform || platform }))
    : [];
  state.mineDetailRows = tracks;
  clearListBusy('#mineDetailList');
  $('#minePlayAll').hidden = tracks.length === 0;
  $('#mineDetailStatus').classList.remove('error');
  const cacheLabel = origin === 'network' ? ''
    : origin === 'offline' ? ' · 离线快照（播放仍需可用音源）'
      : ' · 同步失败，显示上次快照';
  const savedLabel = cachedAt ? ` · ${new Date(cachedAt).toLocaleString('zh-CN')}` : '';
  $('#mineDetailStatus').textContent = `${result?.name || list.name} · 已载入 ${tracks.length} 首${cacheLabel}${savedLabel}`;
  appendMineDetailRows(renderLimit, true);
}

async function openMinePlaylist(platform, list) {
  if (state.mineNetworkId) void window.ripple.netTaskCancel?.(state.mineNetworkId).catch(() => {});
  const operation = ++state.mineDetailOperation;
  const operationId = `mine:${Date.now()}:${operation}`;
  state.mineNetworkId = operationId;
  const onlineEpoch = cacheEpoch('online');
  saveViewScroll('mine');
  $('#mineHome').hidden = true;
  $('#mineDetail').hidden = false;
  $('#mineDetailName').textContent = list.name;
  $('#mineDetailMeta').textContent = `${PLATFORM_LABELS[platform]} · ${list.count} 首`;
  $('#mineDetailStatus').classList.remove('error');
  $('#mineDetailStatus').innerHTML = '<span class="online-spinner"></span>正在拉取曲目…';
  renderListSkeleton('#mineDetailList', 7);
  $('#minePlayAll').hidden = true;
  requestAnimationFrame(() => restoreViewScroll('mine'));
  const cacheKey = `playlist:${platform}:${list.id}`;
  const cachedPromise = window.ripple.cacheGet?.('online', cacheKey).catch(() => null);
  const result = navigator.onLine
    ? await window.ripple.playlistTracks({ ...list, platform, id: list.id, name: list.name, operationId }).catch(() => null)
    : null;
  if (operation !== state.mineDetailOperation || $('#mineDetail').hidden) return;
  if (result && !result.error && Array.isArray(result.tracks)) {
    renderMinePlaylistTracks(platform, list, result, 'network');
    runScopedCacheMutation('online', onlineEpoch, () => window.ripple.cacheSet?.('online', cacheKey, {
      result: { name: result.name || list.name, tracks: result.tracks.slice(0, 500) },
      cachedAt: Date.now()
    })).catch(() => {});
    return;
  }
  const cached = await cachedPromise;
  if (operation !== state.mineDetailOperation || $('#mineDetail').hidden) return;
  if (cached?.result?.tracks?.length) {
    renderMinePlaylistTracks(platform, list, cached.result, navigator.onLine ? 'stale' : 'offline', cached.cachedAt);
    return;
  }
  {
    $('#mineDetailStatus').classList.add('error');
    const errorText = !navigator.onLine ? '当前离线，且这张歌单还没有本机快照' : (result?.error || '歌单拉取失败，请稍后再试');
    $('#mineDetailStatus').innerHTML = `
      <span>${escapeHtml(errorText)}</span>
      <span class="online-status-actions">
        ${platform === 'qq' ? '<button type="button" id="mineDetailRelogin">重新打开 QQ 登录</button>' : ''}
        <button type="button" id="mineDetailRetry">重试同步</button>
      </span>`;
    $('#mineDetailRelogin')?.addEventListener('click', () => window.ripple.openPlatform('qq'));
    $('#mineDetailRetry')?.addEventListener('click', () => openMinePlaylist(platform, list));
    $('#mineDetailList').innerHTML = '';
    clearListBusy('#mineDetailList');
  }
}

function queuedTrackFromOnline(item) {
  return {
    id: `${item.platform}:${item.id}`,
    onlineId: item.id,
    title: item.title,
    artist: item.artist,
    album: item.album || '在线音乐',
    duration: item.duration,
    url: '',
    source: item.platform,
    pageUrl: item.pageUrl,
    mediaMid: item.mediaMid,
    hash: item.hash,
    highHash: item.highHash,
    losslessHash: item.losslessHash,
    albumId: item.albumId,
    encodeId: item.encodeId,
    qualities: item.qualities || [],
    coverUrl: item.coverUrl || '',
    coverSourceUrl: item.coverUrl || '',
    coverCacheScope: 'online'
  };
}

function queueOnlineNext(item) {
  if (!item) return;
  const id = `${item.platform}:${item.id}`;
  let queued = state.tracks.find((track) => track.id === id);
  if (!queued) {
    queued = queuedTrackFromOnline(item);
    const queuedIndex = appendTrackRecord(queued);
    if (queuedIndex < 0) return;
    queued = state.tracks[queuedIndex];
    persistLibrary();
  }
  if (enqueueTrackNext(queued)) toast(`下一首播放：${item.title}`);
}

function playAllMineTracks() {
  const items = state.mineDetailRows.filter(Boolean);
  if (!items.length) return toast('这个歌单没有可播放的歌曲');
  const existing = new Map(state.tracks.map((track) => [track.id, track]));
  const queued = items.map((item) => {
    const fresh = queuedTrackFromOnline(item);
    const cached = existing.get(fresh.id);
    if (!cached) return fresh;
    const resolved = {
      url: cached.url,
      streamResolvedAt: cached.streamResolvedAt,
      streamQuality: cached.streamQuality,
      coverUrl: cached.coverUrl || fresh.coverUrl
    };
    return Object.assign(cached, fresh, resolved);
  });
  for (const track of queued) {
    if (!existing.has(track.id)) {
      const index = appendTrackRecord(track);
      if (index >= 0) existing.set(track.id, state.tracks[index]);
    }
  }
  const playable = queued.filter((track) => existing.has(track.id));
  if (!playable.length) return;
  persistLibrary();
  $('#libraryCount').textContent = state.tracks.length;
  replacePlayQueue(playable.slice(1).map((track) => track.id));
  toast(`开始播放「${$('#mineDetailName').textContent}」，队列共 ${playable.length} 首`);
  switchView('player');
  const firstIndex = state.tracks.findIndex((track) => track.id === playable[0].id);
  if (firstIndex >= 0) selectTrack(firstIndex, true);
}

/* ---------- 曲库顶栏小卡：我喜欢 / 每日 30 首 ---------- */

let sheetRows = [];
let sheetOperationSequence = 0;
function nextSheetOperation() {
  if (state.sheetOperationId) void window.ripple.netTaskCancel?.(state.sheetOperationId).catch(() => {});
  state.sheetOperationId = `sheet:${Date.now()}:${++sheetOperationSequence}`;
  return state.sheetOperationId;
}
function openLibrarySheet(title, meta) {
  nextSheetOperation();
  saveViewScroll('library');
  $('#libraryList').hidden = true;
  $('#librarySheet').hidden = false;
  $('#sheetTitle').textContent = title;
  $('#sheetMeta').textContent = meta || '';
  $('#sheetStatus').classList.remove('error');
  $('#sheetStatus').textContent = '';
  $('#sheetList').innerHTML = '';
  $('#likedSourceTabs').hidden = true;
  $('#likedSourceTabs').innerHTML = '';
  requestAnimationFrame(() => restoreViewScroll('library'));
}

function closeLibrarySheet() {
  nextSheetOperation();
  saveViewScroll('library');
  $('#librarySheet').hidden = true;
  $('#libraryList').hidden = false;
  requestAnimationFrame(() => restoreViewScroll('library'));
}

function sheetRowMarkup(item, index) {
  return `
    <button class="track-row online-row" data-index="${index}" type="button"
      aria-label="播放 ${escapeHtml(item.title)}，${escapeHtml(item.artist || '未知歌手')}">
      <span class="track-main">
        ${item.platform ? `<span class="platform-badge ${item.platform}">${PLATFORM_LABELS[item.platform]}</span>` : '<span class="track-index">♪</span>'}
        <span class="track-name"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.artist)}</small></span>
      </span>
      <span class="track-album">${escapeHtml(item.album || '—')}</span>
      <span class="track-duration">${item.duration ? formatTime(item.duration) : '—:—'}</span>
    </button>`;
}

function appendSheetRows(batchSize = 120, reset = false) {
  const list = $('#sheetList');
  if (reset) {
    list.innerHTML = '';
    list.dataset.rendered = '0';
  }
  const start = Math.max(0, Number(list.dataset.rendered) || 0);
  const end = Math.min(sheetRows.length, start + Math.max(1, batchSize));
  list.querySelector('#sheetLoadMore')?.remove();
  const markup = sheetRows.slice(start, end)
    .map((item, offset) => sheetRowMarkup(item, start + offset)).join('');
  const remaining = sheetRows.length - end;
  list.insertAdjacentHTML('beforeend', markup + (remaining > 0
    ? `<button class="library-load-more" id="sheetLoadMore" type="button">再显示 ${Math.min(120, remaining)} 首<small>还有 ${remaining} 首</small></button>`
    : ''));
  list.dataset.rendered = String(end);
}

function playSheetRow(row) {
  const item = sheetRows[Number(row?.dataset.index)];
  if (!row || !item) return;
  if (item.platform) playOnlineTrack(item, row);
  else {
    const index = state.tracks.findIndex((track) => track.id === item.id);
    if (index >= 0) {
      selectTrack(index, true);
      switchView('player');
    }
  }
}

function handleSheetListAction(event) {
  if (event.target.closest('#sheetLoadMore')) {
    appendSheetRows();
    return;
  }
  const row = event.target.closest('.online-row');
  if (row) playSheetRow(row);
}

function handleSheetListKeydown(event) {
  if (moveListFocus(event, '#sheetList .online-row')) return;
  if (!['Enter', ' '].includes(event.key)) return;
  const row = event.target.closest('.online-row');
  if (!row) return;
  event.preventDefault();
  event.stopPropagation();
  playSheetRow(row);
}

function renderSheetTracks(tracks, note, renderLimit = 120) {
  sheetRows = tracks;
  clearListBusy('#sheetList');
  $('#sheetStatus').classList.remove('error');
  $('#sheetStatus').textContent = note || `共 ${tracks.length} 首，点击即可播放`;
  appendSheetRows(renderLimit, true);
}

function sheetError(message) {
  $('#sheetStatus').classList.add('error');
  $('#sheetStatus').textContent = message;
  $('#sheetList').innerHTML = '';
  clearListBusy('#sheetList');
}

function renderLikedSourceTabs(activeSource) {
  const localCount = state.tracks.filter((track) => state.liked.has(track.id)).length;
  const sources = [
    { key: 'local', label: '本地收藏', count: localCount, available: true },
    ...['netease', 'qq', 'kugou'].map((platform) => {
      const info = state.mine[platform];
      const list = info?.playlists?.find((item) => item.special === 'liked');
      return {
        key: platform,
        label: PLATFORM_LABELS[platform],
        count: list?.count,
        available: Boolean(info?.logged && list)
      };
    })
  ];
  const tabs = $('#likedSourceTabs');
  tabs.hidden = false;
  tabs.innerHTML = sources.map((source) => `
    <button data-liked-source="${source.key}" class="${source.key === activeSource ? 'active' : ''} ${source.available ? '' : 'unavailable'}">
      <span>${escapeHtml(source.label)}</span>
      <small>${Number.isFinite(source.count) ? `${source.count} 首` : source.available ? '云端' : '未连接'}</small>
    </button>`).join('');
  tabs.querySelectorAll('[data-liked-source]').forEach((button) => {
    button.addEventListener('click', () => loadLikedSource(button.dataset.likedSource));
  });
}

async function loadLikedSource(source) {
  const operationId = nextSheetOperation();
  renderLikedSourceTabs(source);
  if (source === 'local') {
    const localLiked = state.tracks.filter((track) => state.liked.has(track.id));
    if (localLiked.length) renderSheetTracks(localLiked, `本地收藏 · 共 ${localLiked.length} 首`);
    else sheetError('本地收藏还是空的 — 在播放页点 ♡ 即可加入');
    return;
  }
  const info = state.mine[source];
  const likedList = info?.playlists?.find((list) => list.special === 'liked');
  if (!info?.logged) {
    sheetError(`尚未连接${PLATFORM_LABELS[source]}账号 — 前往「我的歌单」连接后即可查看`);
    return;
  }
  if (!likedList) {
    sheetError(`${PLATFORM_LABELS[source]}当前没有开放“我喜欢”歌单读取，平台与本地收藏仍保持独立`);
    return;
  }
  $('#sheetStatus').classList.remove('error');
  $('#sheetStatus').innerHTML = `<span class="online-spinner"></span>正在拉取${PLATFORM_LABELS[source]}收藏…`;
  renderListSkeleton('#sheetList', 6);
  const result = await window.ripple.playlistTracks({ ...likedList, platform: source, id: likedList.id, name: likedList.name, operationId }).catch(() => null);
  if ($('#librarySheet').hidden || operationId !== state.sheetOperationId) return;
  if (result && !result.error && result.tracks?.length) {
    renderSheetTracks(result.tracks, `${result.name} · ${PLATFORM_LABELS[source]} · 共 ${result.tracks.length} 首`);
  } else {
    sheetError(result?.error || `${PLATFORM_LABELS[source]}收藏暂时无法同步`);
  }
}

// 「我喜欢」按本地与四个平台独立分类，避免不同账号收藏混为一体。
async function openLikedSheet() {
  openLibrarySheet('我喜欢', '本地收藏与各平台收藏独立分类');
  const operationId = state.sheetOperationId;
  if (!state.mine.loaded) await loadMyPlaylists();
  if (operationId !== state.sheetOperationId || $('#librarySheet').hidden) return;
  const localLiked = state.tracks.filter((track) => state.liked.has(track.id));
  const firstRemote = ['netease', 'qq', 'kugou']
    .find((platform) => state.mine[platform]?.playlists?.some((list) => list.special === 'liked'));
  await loadLikedSource(localLiked.length || !firstRemote ? 'local' : firstRemote);
}

// 「每日 30 首」：网易云每日推荐（需登录），失败时给引导而不报错崩溃
async function openDailySheet() {
  openLibrarySheet('每日 30 首', '网易云每日推荐 · 每天更新');
  const operationId = state.sheetOperationId;
  $('#sheetStatus').innerHTML = '<span class="online-spinner"></span>正在拉取每日推荐…';
  renderListSkeleton('#sheetList', 6);
  const result = await window.ripple.playlistTracks({ platform: 'netease', id: 'daily', operationId }).catch(() => null);
  if ($('#librarySheet').hidden || operationId !== state.sheetOperationId) return;
  if (result && !result.error && result.tracks.length) {
    renderSheetTracks(result.tracks, `${result.name} · 共 ${result.tracks.length} 首，点击即可播放`);
  } else {
    sheetError('每日推荐需要登录网易云 — 在「光效设置 → 平台账号」登录后再试');
  }
}

/* ---------- 每日热歌：网易云公开榜单 ---------- */

const ONLINE_CHARTS = {
  19723756: '飙升榜',
  3778678: '热歌榜',
  3779629: '新歌榜'
};

async function loadOnlineChart(chartId, announce) {
  if (state.searchOperationId) void window.ripple.netTaskCancel?.(state.searchOperationId).catch(() => {});
  if (!navigator.onLine) {
    $('#onlineStatus').classList.remove('error');
    $('#onlineStatus').textContent = '当前处于离线模式，可搜索本机保存过的结果';
    return;
  }
  state.onlineChart = chartId;
  $$('#chartChips button').forEach((button) => button.classList.toggle('active', button.dataset.chart === chartId));
  const seq = ++state.onlineSeq;
  const operationId = `chart:${Date.now()}:${seq}`;
  state.searchOperationId = operationId;
  $('#onlineStatus').classList.remove('error');
  $('#onlineStatus').innerHTML = `<span class="online-spinner"></span>正在加载${ONLINE_CHARTS[chartId] || '榜单'}…`;
  renderListSkeleton('#onlineList', 7);
  const result = await window.ripple.playlistTracks({ platform: 'netease', id: chartId, operationId }).catch(() => null);
  if (seq !== state.onlineSeq) return;
  if (!result || result.error || !result.tracks?.length) {
    // 失败静默降级：隐藏榜单区，恢复搜索提示
    $('#onlineStatus').classList.remove('error');
    $('#onlineStatus').textContent = '输入关键词，选择音源后开始搜索';
    $('#onlineList').innerHTML = '';
    state.onlineRows = [];
    clearListBusy('#onlineList');
    if (announce) toast('榜单暂时不可用，可直接搜索歌曲');
    return;
  }
  const rows = result.tracks.slice(0, 60);
  state.onlineRows = rows;
  clearListBusy('#onlineList');
  $('#onlineStatus').textContent = `每日热歌 · ${ONLINE_CHARTS[chartId]} · 共 ${rows.length} 首，点击即可播放`;
  $('#onlineList').innerHTML = rows.map((item, index) => `
    <button class="track-row online-row" data-online="${index}">
      <span class="track-main">
        ${item.coverUrl ? `<img class="online-cover" loading="lazy" src="${escapeHtml(item.coverUrl)}" alt="" draggable="false">` : ''}
        <span class="track-index">${String(index + 1).padStart(2, '0')}</span>
        <span class="track-name"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.artist)}</small></span>
      </span>
      <span class="track-album">${escapeHtml(item.album || '—')}</span>
      <span class="track-duration">${item.duration ? formatTime(item.duration) : '—:—'}</span>
    </button>`).join('');
}

/* ---------- 微调系统自检（主进程 RIPPLE_TUNE_CHECK 触发） ---------- */

async function runTuneSelfCheck() {
  const report = { ok: true, sliders: [], usage: null, render: [] };
  const backup = localStorage.getItem('ripple-tune');
  const backupTune = JSON.parse(JSON.stringify(state.tune || {}));
  const backupScene = state.scene;
  const backupAtmosphere = state.atmosphere;
  const backupWallpaperLayerMode = state.wallpaperLayerMode;
  const comfortMotionBackup = state.comfortMotion;
  const intensityBackup = state.intensity;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  try {
    // 1) 全部滑杆：写入 state.tune → localStorage 持久化 → getTune 读回，三方一致
    for (const [scope, defs] of Object.entries(TUNE_DEFS)) {
      for (const def of defs) {
        const testValue = def.min + Math.round((def.max - def.min) * .77);
        if (!state.tune[scope]) state.tune[scope] = {};
        state.tune[scope][def.key] = testValue;
        localStorage.setItem('ripple-tune', JSON.stringify(state.tune));
        const stored = readJson('ripple-tune', {})?.[scope]?.[def.key];
        const readBack = getTune(scope, def.key);
        const pass = stored === testValue && readBack === testValue;
        report.sliders.push({ scope, key: def.key, set: testValue, stored, readBack, pass });
        if (!pass) report.ok = false;
      }
    }
    // 2) 逐场景 / 环境运行真实渲染路径，确认每个微调键至少被渲染器读取一次。
    state.intensity = 100;
    state.wallpaperLayerMode = 'hybrid';
    state.comfortMotion = false;
    document.body.classList.remove('comfort-motion');
    tuneRenderUsageSeen.clear();
    trackTuneUsage = true;
    const forceRender = () => draw(Math.max(performance.now(), state.lastFrame + 50), true);
    setAtmosphere('none');
    for (const scene of Object.keys(SCENE_LABELS)) {
      setScene(scene);
      forceRender();
      await wait(35);
    }
    setScene('aurora');
    for (const scope of Object.keys(TUNE_DEFS).filter((key) => key.startsWith('atm:'))) {
      setAtmosphere(scope.slice(4));
      forceRender();
      await wait(35);
    }
    const expectedUsage = Object.entries(TUNE_DEFS)
      .flatMap(([scope, defs]) => defs.map((def) => `${scope}:${def.key}`));
    const missingUsage = expectedUsage.filter((key) => !tuneRenderUsageSeen.has(key));
    report.usage = {
      expected: expectedUsage.length,
      seen: expectedUsage.length - missingUsage.length,
      missing: missingUsage,
      pass: missingUsage.length === 0
    };
    if (missingUsage.length) report.ok = false;

    // 3) 关键光学参数取 min/max 两档，画布像素哈希必须不同。
    const webGlHash = (renderer) => {
      const gl = renderer?.gl;
      if (!renderer?.ready || !gl) return 0;
      const pixels = new Uint8Array(renderer.canvas.width * renderer.canvas.height * 4);
      gl.finish();
      gl.readPixels(0, 0, renderer.canvas.width, renderer.canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let hashValue = 0;
      for (let i = 0; i < pixels.length; i += 997) hashValue = (hashValue * 31 + pixels[i]) >>> 0;
      return hashValue;
    };
    const canvasHash = () => {
      if (state.atmosphere === 'glass' && rainRenderer?.ready) {
        drawGlassRainGpu(performance.now(), 1);
        return webGlHash(rainRenderer);
      }
      if (state.scene === 'cyber' && cyberRenderer?.ready) {
        drawCyberGpu(performance.now(), 1);
        return webGlHash(cyberRenderer);
      }
      if (isArchitectureScene() && monolithRenderer?.ready) {
        drawArchitectureGpu(performance.now(), 1);
        return webGlHash(monolithRenderer);
      }
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let hashValue = 0;
      for (let i = 0; i < data.length; i += 997) hashValue = (hashValue * 31 + data[i]) >>> 0;
      return hashValue;
    };
    const cases = [


      { scene: 'orrery', atmosphere: 'titanium', scope: 'atm:titanium', key: 'size', a: 50, b: 180, waitMs: 150 },
      { scene: 'magnetar', atmosphere: 'none', scope: 'magnetar', key: 'glow', a: 30, b: 160, waitMs: 150 },
      { scene: 'argent', atmosphere: 'bio', scope: 'atm:bio', key: 'density', a: 30, b: 180, waitMs: 150 },
      { scene: 'argent', atmosphere: 'ions', scope: 'atm:ions', key: 'size', a: 50, b: 180, waitMs: 150 },
      { scene: 'argent', atmosphere: 'lens', scope: 'atm:lens', key: 'size', a: 50, b: 180, waitMs: 150 },
      { scene: 'argent', atmosphere: 'haze', scope: 'atm:haze', key: 'depth', a: 30, b: 180, waitMs: 150 },
      { scene: 'orrery', atmosphere: 'none', scope: 'orrery', key: 'glow', a: 30, b: 160, waitMs: 150 },
      { scene: 'singularity', atmosphere: 'none', scope: 'singularity', key: 'glow', a: 30, b: 160, waitMs: 150 },
      { scene: 'argent', atmosphere: 'none', scope: 'argent', key: 'glow', a: 30, b: 160, waitMs: 150 },
      { scene: 'cyber', atmosphere: 'none', scope: 'cyber', key: 'grid', a: 80, b: 220, waitMs: 600 },
      { scene: 'cyber', atmosphere: 'none', scope: 'cyber', key: 'swirl', a: 0, b: 220, waitMs: 900 },
      { scene: 'cyber', atmosphere: 'none', scope: 'cyber', key: 'column', a: 55, b: 112, waitMs: 650 },

      { scene: 'sanctum', atmosphere: 'none', scope: 'sanctum', key: 'ornament', a: 20, b: 170, waitMs: 700 },

      { scene: 'aurora', atmosphere: 'glass', scope: 'atm:glass', key: 'blur', a: 20, b: 200, waitMs: 900 },
      { scene: 'aurora', atmosphere: 'glass', scope: 'atm:glass', key: 'clarity', a: 30, b: 200, waitMs: 850 },
      { scene: 'aurora', atmosphere: 'sakura', scope: 'atm:sakura', key: 'count', a: 30, b: 200, waitMs: 900 },
      { scene: 'aurora', atmosphere: 'sakura', scope: 'atm:sakura', key: 'size', a: 60, b: 180, waitMs: 800 }
    ];
    for (const testCase of cases) {
      setScene(testCase.scene);
      setAtmosphere(testCase.atmosphere);
      if (!state.tune[testCase.scope]) state.tune[testCase.scope] = {};
      state.tune[testCase.scope][testCase.key] = testCase.a;
      await wait(testCase.waitMs);
      forceRender();
      const hashA = canvasHash();
      state.tune[testCase.scope][testCase.key] = testCase.b;
      await wait(testCase.waitMs);
      forceRender();
      const hashB = canvasHash();
      const pass = hashA !== hashB;
      report.render.push({ scope: testCase.scope, key: testCase.key, a: testCase.a, b: testCase.b, hashA, hashB, pass });
      if (!pass) report.ok = false;
    }
  } finally {
    // 还原用户的微调配置，自检不留痕
    trackTuneUsage = false;
    state.intensity = intensityBackup;
    state.wallpaperLayerMode = backupWallpaperLayerMode;
    state.comfortMotion = comfortMotionBackup;
    syncComfortMotion();
    state.tune = backupTune;
    setScene(backupScene);
    setAtmosphere(backupAtmosphere);
    if (backup === null) localStorage.removeItem('ripple-tune');
    else localStorage.setItem('ripple-tune', backup);
  }
  return report;
}

/* ---------- 播放错误条 ---------- */

let playErrorTimer, playErrorRetry = null, playErrorAlternates = null;
function showPlayError(message, url, retry = null, alternatives = null) {
  hidePlayError();
  state.playErrorUrl = url || '';
  $('#playErrorText').textContent = message;
  $('#playErrorOpen').hidden = !url;
  playErrorRetry = retry;
  $('#playErrorRetry').hidden = !retry;
  const track = alternatives?.track;
  const platform = track?.platform || track?.source;
  if (['netease', 'qq', 'kugou'].includes(platform) && track.title && track.artist && Number(track.duration) > 0 && navigator.onLine) {
    playErrorAlternates = {
      track: { platform, title: track.title, artist: track.artist, album: track.album, duration: track.duration },
      stay: alternatives.stay,
      operationId: ''
    };
  }
  $('#playErrorAlternates').hidden = !playErrorAlternates;
  $('#playError').classList.add('show');
  playErrorTimer = setTimeout(hidePlayError, 9000);
}

function hidePlayError() {
  if (playErrorAlternates?.operationId) {
    void window.ripple.netTaskCancel(playErrorAlternates.operationId).catch(() => {});
  }
  playErrorAlternates = null;
  $('#playError').classList.remove('show');
  playErrorRetry = null;
  $('#playErrorRetry').hidden = true;
  const find = $('#playErrorAlternates');
  find.hidden = true;
  find.textContent = '查找其他平台';
  find.removeAttribute('aria-disabled');
  find.setAttribute('aria-expanded', 'false');
  $('#playErrorSources').hidden = true;
  $('#playErrorSourceList').replaceChildren();
  $('#playErrorSourceStatus').textContent = '';
  clearTimeout(playErrorTimer);
}

async function findPlayErrorAlternates() {
  const lookup = playErrorAlternates;
  if (!lookup || lookup.operationId) return;
  clearTimeout(playErrorTimer);
  const sourceList = $('#playErrorSourceList');
  const status = $('#playErrorSourceStatus');
  const find = $('#playErrorAlternates');
  $('#playErrorSources').hidden = false;
  find.setAttribute('aria-expanded', 'true');
  find.setAttribute('aria-disabled', 'true');
  sourceList.replaceChildren();
  status.textContent = '正在查找其他平台的歌曲版本…';
  const operationId = `alternate:${crypto.randomUUID()}`;
  lookup.operationId = operationId;
  const result = navigator.onLine
    ? await window.ripple.netStreamAlternates(lookup.track, { operationId })
      .catch(() => ({ error: '查找失败，请检查网络后重试' }))
    : { error: '当前离线，请联网后重试' };
  if (playErrorAlternates !== lookup) return;
  lookup.operationId = '';
  find.removeAttribute('aria-disabled');
  find.textContent = '重新查找';
  renderPlayErrorAlternates(lookup, result);
}

function renderPlayErrorAlternates(lookup, result) {
  const items = result?.candidates || [];
  const unavailable = (result?.unavailable || []).map((platform) => PLATFORM_LABELS[platform]).filter(Boolean);
  const message = result?.error || (items.length ? '其他平台的候选版本' : '未找到时长与署名相符的版本');
  $('#playErrorSourceStatus').textContent = unavailable.length ? `${message} · ${unavailable.join('、')}暂未返回` : message;
  const sourceList = $('#playErrorSourceList');
  for (const item of items) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'play-error-source';
    const label = document.createElement('strong');
    label.textContent = `${PLATFORM_LABELS[item.platform]} · ${item.title}`;
    const detail = document.createElement('small');
    detail.textContent = [item.artist, item.album, formatTime(item.duration)].filter(Boolean).join(' · ');
    const action = document.createElement('span');
    action.textContent = '播放';
    row.append(label, detail, action);
    row.addEventListener('click', () => {
      if (playErrorAlternates === lookup) void playOnlineTrack(item, null, { stay: lookup.stay });
    });
    sourceList.append(row);
  }
}

/* ---------- 体验开关 / 沉浸自动隐藏 ---------- */

const sceneDirector = SceneDirector.create();
const savedExclusions = readJson('ripple-director-excluded', []);
const directorExcluded = new Set(SceneRegistry.categories.filter(category => Array.isArray(savedExclusions) && savedExclusions.includes(category)));
const directorPresets = {
  quiet: ['tidal', 'reeds', 'dreamscape', 'solitude'],
  surge: ['overdrive', 'polarfield', 'gravity', 'instrument']
};
let directorResponse = localStorage.getItem('ripple-director-response') || 'follow';
if (!Object.hasOwn(SceneDirector.profiles, directorResponse)) directorResponse = 'follow';
let directorResidence = Number(localStorage.getItem('ripple-director-residence'));
let directorContrast = Number(localStorage.getItem('ripple-director-contrast'));
if (![20, 30, 40, 45].includes(directorResidence)) directorResidence = 0;
if (![5, 8, 12].includes(directorContrast)) directorContrast = 0;
let directorHeldGeneration = -1;
let directorSampleAt = -Infinity;
let directorLook = null;

function directorCategory(scene = SceneRegistry.currentId()) {
  return SceneRegistry.byId.get(scene)?.category || '';
}

function directorBlock() {
  return window.ExperienceTools.directorBlock() || (directorHeldGeneration === state.trackSelectionGeneration ? 'hold' : '');
}

function resetSceneDirector() {
  sceneDirector.reset();
  directorSampleAt = -Infinity;
}

function restoreDirectorLook() {
  const look = directorLook;
  directorLook = null;
  resetSceneDirector();
  if (!look) return;
  window.ExperienceTools.automatic(() => {
    applyTheme(look.theme, false);
    setScene(look.scene, false, false);
    setAtmosphere(look.atmosphere, false, false);
  });
  $$('#ambientPresets [data-ambient-preset]').forEach(button => button.classList.remove('active'));
  renderTunePanel();
}

function adoptDirectorLook() {
  if (!directorLook) return;
  for (const key of ['theme', 'scene', 'atmosphere']) localStorage.setItem(`ripple-${key}`, state[key]);
  directorLook = null;
}

function syncSceneDirectorControls() {
  const status = $('#directorStatus');
  if (!status) return;
  const hasTrack = Boolean(state.tracks[state.current]);
  const held = hasTrack && directorHeldGeneration === state.trackSelectionGeneration;
  const blocked = directorBlock();
  const messages = { manual: '本曲手动选景', binding: '使用本曲绑定', hold: '本曲已保持' };
  status.textContent = !state.autoRotate ? '已关闭' : messages[blocked]
    || (hasTrack ? (!motionAllowed() ? '舒适动效下保持当前场景' : '跟随本曲') : '等待播放');
  const hold = $('#directorHold');
  hold.disabled = !hasTrack;
  hold.setAttribute('aria-pressed', String(held));
  const category = directorCategory();
  const excluded = directorExcluded.has(category);
  const exclude = $('#directorExclude');
  exclude.disabled = !category;
  exclude.textContent = excluded ? `恢复推荐 · ${category}` : '不推荐这类场景';
  exclude.title = category;
  exclude.setAttribute('aria-pressed', String(excluded));
  $$('#effectPanel [data-director-response]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.directorResponse === directorResponse));
  });
  $('#directorResidence').value = directorResidence;
  $('#directorContrast').value = directorContrast;
  $('#directorExclusions').hidden = directorExcluded.size === 0;
  $('#directorExcluded').textContent = `已排除 ${[...directorExcluded].join('、')}`;
}

function bindSceneDirector() {
  $('#toggleRotate').addEventListener('click', () => {
    state.autoRotate = !state.autoRotate;
    localStorage.setItem('ripple-rotate', state.autoRotate ? '1' : '0');
    if (!state.autoRotate) restoreDirectorLook();
    else resetSceneDirector();
    syncToggleButtons();
    scheduleRenderTick();
  });
  $$('#effectPanel [data-director-response]').forEach(button => button.addEventListener('click', () => {
    directorResponse = button.dataset.directorResponse;
    localStorage.setItem('ripple-director-response', directorResponse);
    resetSceneDirector();
    syncSceneDirectorControls();
    scheduleRenderTick();
  }));
  $('#directorHold').addEventListener('click', () => {
    directorHeldGeneration = directorHeldGeneration === state.trackSelectionGeneration ? -1 : state.trackSelectionGeneration;
    resetSceneDirector();
    syncSceneDirectorControls();
    scheduleRenderTick();
  });
  $('#directorExclude').addEventListener('click', () => {
    const category = directorCategory();
    if (directorExcluded.has(category)) directorExcluded.delete(category);
    else directorExcluded.add(category);
    localStorage.setItem('ripple-director-excluded', JSON.stringify([...directorExcluded]));
    if (directorExcluded.has(category) && directorCategory($('#sceneSuggest').dataset.scene) === category) hideSceneSuggest();
    syncSceneDirectorControls();
  });
  $('#directorResetExcluded').addEventListener('click', () => {
    directorExcluded.clear();
    localStorage.removeItem('ripple-director-excluded');
    syncSceneDirectorControls();
    $('#directorExclude').focus();
  });
  $('#directorResidence').addEventListener('change', event => {
    directorResidence = Number(event.target.value);
    localStorage.setItem('ripple-director-residence', directorResidence);
  });
  $('#directorContrast').addEventListener('change', event => {
    directorContrast = Number(event.target.value);
    localStorage.setItem('ripple-director-contrast', directorContrast);
  });
}

function directorCanCut() {
  return state.activeView === 'player' && MusicSpace.mode === 'immersive' && !ListeningStudio.scenicStage()
    && !NarrativeScenes.supported(state.scene) && !state.lyricStage && !state.draggingSeek
    && document.body.dataset.playbackView !== 'collage' && document.body.dataset.singleMode !== 'vinyl'
    && !document.body.classList.contains('panel-open') && !window.SurfaceSystem?.activeModal()
    && !document.hidden && motionAllowed();
}

function directorMusicRunning() {
  const buffered = state.playbackEngine?.bufferState;
  return state.playing && !audio.seeking && (buffered ? !buffered.paused : !audio.paused && audio.readyState >= 2);
}

function sceneDirectorFrame(now, sample, mediaEnd, nativeScene, force) {
  if (!state.autoRotate || !motionAllowed() || directorBlock()) {
    if (directorSampleAt !== -Infinity) resetSceneDirector();
    return 0;
  }
  const pure = state.lyricEmptyReason === 'pure';
  if (nativeScene === 'rain_platform' || nativeScene === 'fogged_car') {
    return SceneDirector.readingMoment(state.lyrics, sample.index, sample.time, mediaEnd, pure).space
      * SceneDirector.profile(directorResponse).space;
  }
  if (force || now - directorSampleAt < 220) return 0;
  directorSampleAt = now;
  const generation = state.trackSelectionGeneration, revision = lyricSeekRevision;
  const moment = SceneDirector.readingMoment(state.lyrics, sample.index, sample.time, mediaEnd, pure, state.lyricEmptyReason === 'empty');
  const change = sceneDirector.sample({
    key: `${generation}:${revision}`, time: sample.time + sample.offset / 1000, features: state.visualFeatures,
    active: Boolean(state.analyser) && directorMusicRunning(),
    safeCut: moment.safeCut && !nativeScene && directorCanCut(), response: directorResponse,
    residence: directorResidence, contrast: directorContrast / 100
  });
  if (!change) return 0;
  const name = directorPresets[change].find(preset => AMBIENT_PRESETS[preset]
    && !directorExcluded.has(directorCategory(AMBIENT_PRESETS[preset].scene)));
  if (!name || AMBIENT_PRESETS[name].scene === state.scene) return 0;
  const content = lyricContentRevision;
  queueMicrotask(() => {
    if (!state.autoRotate || directorBlock() || !directorMusicRunning() || !directorCanCut()
      || generation !== state.trackSelectionGeneration || revision !== lyricSeekRevision || content !== lyricContentRevision) return;
    directorLook ??= { theme: state.theme, scene: state.scene, atmosphere: state.atmosphere };
    applyAmbientPreset(name, { announce: false, persist: false });
  });
  return 0;
}

function syncToggleButtons() {
  [
    ['#toggleTrans', state.lyricTrans],
    ['#toggleAutoHide', state.autoHide],
    ['#toggleAlwaysLyric', state.alwaysLyric],
    ['#toggleRotate', state.autoRotate],
    ['#toggleComfort', state.comfortMotion]
  ].forEach(([selector, active]) => {
    const button = $(selector);
    button?.classList.toggle('on', active);
    button?.setAttribute('aria-pressed', String(active));
  });
  syncSceneDirectorControls();
}

function motionAllowed() {
  return !state.comfortMotion
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    && state.intensity > 0;
}

// Rain-on-glass is a deliberately selected ambient surface. Accessibility
// motion preferences reduce its speed instead of silently removing it.
function rainEffectAllowed() {
  return state.intensity > 0 && state.wallpaperLayerMode !== 'wallpaper';
}

function rainComfortScale() {
  const reduced = state.comfortMotion
    || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return reduced ? .42 : 1;
}

function syncComfortMotion() {
  document.body.classList.toggle('comfort-motion', state.comfortMotion);
  if (!motionAllowed()) { window.SceneTransitions.cancel(); clearPlayerLyricHandoff(); window.ParticleMotes?.clear(); }
  if (state.comfortMotion) {
    state.beatFlash = Math.min(state.beatFlash, .44);
    state.sceneBursts.length = 0;
    state.shockwaves.length = 0;

    state.stormSplashes.length = 0;
    state.cyberRipples.length = 0;
    state.glassDrops.length = 0;
    state.glassTrails.length = 0;
    resetParallax();
  }
  if (state.atmosphere === 'glass') {
    ensureRainRenderer()?.setVisible(rainEffectAllowed());
  }
  state.lastDraw = 0;
  state.nextRenderAt = 0;
  window.RemoteControlUI?.push();
}

function setFocusHidden(hidden) {
  state.focusHidden = hidden;
  document.body.classList.toggle('focus-hide', hidden);
  if (hidden) {
    state.lyricIndex = -2;
    updateLyricsDisplay();
  }
}

function immersiveControlsCanAutoHide() {
  const overlayOpen = state.lyricStage
    || $('#queueDrawer')?.classList.contains('open')
    || $('#commandCenter')?.classList.contains('show')
    || $('#trackDetailOverlay')?.classList.contains('show')
    || $('#shortcutOverlay')?.classList.contains('show')
    || $('#streamLoading')?.classList.contains('show')
    || !$('#sleepMenu')?.hidden
    || !$('#noiseMenu')?.hidden
    || !$('#abMenu')?.hidden;
  const focused = document.activeElement;
  // A pointer click leaves Chromium focus on the button. Treat only a real
  // keyboard-visible focus ring as active control use, otherwise one click on
  // the sidebar/transport would permanently prevent immersive auto-hide.
  const controlsFocused = Boolean(focused && focused !== document.body && focused !== document.documentElement
    && focused.matches?.(':focus-visible')
    && focused.closest?.('.titlebar, .sidebar, .mode-header, .transport, .cover-wrap, .interaction-hint, #performanceStage:is([data-studio-style=bound_book],[data-studio-style=lyric_book],[data-studio-style=lyric_paper])'));
  return state.mode === 'immersive'
    && document.body.dataset.playbackView !== 'collage'
    && document.body.dataset.singleMode !== 'vinyl'
    && state.autoHide
    && $('#playerView').classList.contains('active')
    && !document.body.classList.contains('panel-open')
    && !overlayOpen
    && !controlsFocused;
}

function updateFocusVisibility() {
  const idle = performance.now() - state.lastMouseMove >= FOCUS_HIDE_DELAY_MS;
  const shouldHide = immersiveControlsCanAutoHide() && idle;
  if (shouldHide && !state.focusHidden && !state.focusHideHintShown) {
    // 首次自动隐藏给一次明确提示，避免误以为界面失去响应。
    state.focusHideHintShown = true;
    toast('控制已自动隐藏 · 移动鼠标即可唤回');
  }
  if (shouldHide !== state.focusHidden) setFocusHidden(shouldHide);
}

/* ---------- 场景智能推荐 ---------- */

function suggestSceneFromEnergy() {
  const sample = state.energy;
  sample.done = true;
  if (!sample.n) return;
  const low = sample.low / sample.n;
  const mid = sample.mid / sample.n;
  const high = sample.high / sample.n;
  const track = state.tracks[state.current];
  if (track?.id === sample.trackId && window.ExperienceTools.canRecord()) {
    const energy = Math.max(0, Math.min(1, (low * 1.18 + mid + high * .84) / 3));
    const dominance = Math.max(low, mid, high) - Math.min(low, mid, high);
    track.audioProfile = {
      low, mid, high, energy,
      dominant: low >= mid && low >= high ? 'low' : mid >= high ? 'mid' : 'high',
      confidence: Math.max(.65, Math.min(.98, .7 + sample.n / 1800 + dominance * .2)),
      sampledAt: Date.now()
    };
    persistLibrary();
  }
  suggestSceneFromTrackProfile(track, true);
}

function suggestSceneFromTrackProfile(track = state.tracks[state.current], refined = false) {
  if (!track) return;
  const { low, mid, high } = currentMusicEnergy();
  const semantic = semanticMusicSignals(track);
  const hour = new Date().getHours();
  let scene = null;
  let basis = refined ? '实时频谱' : '歌曲信息';
  if (semantic.cinematic) { scene = mid + high < .34 ? 'sanctum' : 'orrery'; basis = '电影原声氛围'; }
  else if (semantic.energetic || semantic.bpm >= 132 || (low > .3 && low >= mid * 1.08)) { scene = high > .25 ? 'cyber' : 'shockwave'; basis = '高能节奏'; }
  else if (semantic.calm || (semantic.bpm > 0 && semantic.bpm <= 76)) { scene = low + mid < .28 ? 'sanctum' : high > low ? 'lightsea' : 'lunar'; basis = '舒缓声场'; }
  else if (semantic.melancholy) { scene = hour >= 19 || hour < 6 ? 'tidal' : low > high * 1.28 ? 'lunar' : 'lightsea'; basis = '情绪语义'; }
  else if (high > .26 && high >= low) { scene = 'cyber'; basis = '高频细节'; }
  else if (mid > .3 && high < .2) { scene = 'lightsea'; basis = '中频流动'; }
  else if (mid > .3) { scene = 'gallery'; basis = '均衡声场'; }
  else if (low + mid > .42) { scene = 'halo'; basis = '低中频空间'; }
  else if (track.audioProfile) { scene = 'lunar'; basis = '低能量氛围'; }
  if (!scene || scene === state.scene || directorExcluded.has(directorCategory(scene))) return;
  const chip = $('#sceneSuggest');
  chip.dataset.scene = scene;
  $('#sceneSuggestText').textContent = `${basis} · ${SCENE_LABELS[scene].split(' · ')[1] || SCENE_LABELS[scene]}`;
  chip.hidden = false;
  clearTimeout(state.suggestTimer);
  state.suggestTimer = setTimeout(hideSceneSuggest, 12000);
}

function hideSceneSuggest() {
  $('#sceneSuggest').hidden = true;
  clearTimeout(state.suggestTimer);
}

/* ---------- 平台账号状态 ---------- */

async function refreshAuthStatus() {
  try {
    const status = await window.ripple.authStatus();
    for (const platform of ['netease', 'qq', 'kugou']) {
      updateAccountRow(platform, status?.[platform]);
    }
  } catch {
    // 状态读取失败时保持当前显示
  }
}

const AUTH_PLATFORM_LABELS = {
  netease: '网易云音乐',
  qq: 'QQ 音乐',
  kugou: '酷狗音乐'
};

const AUTH_CONNECTING_PHASES = new Set(['opening', 'waiting', 'verifying']);

function updateAccountRow(platform, info) {
  info = info || { logged: false, phase: 'idle' };
  state.authFlow.statuses[platform] = info;
  const element = $(`#${platform}Status`);
  if (!element) return;
  element.classList.remove('logged', 'vip');
  if (info?.logged) {
    const name = info.nickname ? `${info.nickname} · ` : '';
    element.textContent = info.vip ? `${name}已连接 · VIP` : `${name}已连接`;
    element.classList.add(info.vip ? 'vip' : 'logged');
  } else if (AUTH_CONNECTING_PHASES.has(info?.phase)) {
    element.textContent = info.phase === 'verifying' ? '正在确认登录…' : '等待官方登录';
  } else if (info?.credentialPresent && (info.verificationUnavailable || info.portalOnly)) {
    element.textContent = '会话已保存 · 授权未确认';
  } else if (info?.sessionReady) {
    // 任意网站 Cookie 只说明页面访问过，不能当成账号已经登录。
    element.textContent = '未登录 · 已保留网页数据';
  } else {
    element.textContent = '未登录';
  }
  const card = $(`[data-platform-open="${platform}"]`);
  const stateLabel = $(`[data-platform-state="${platform}"]`);
  const action = card?.querySelector('i');
  card?.classList.toggle('connected', Boolean(info?.logged));
  card?.classList.toggle('connecting', AUTH_CONNECTING_PHASES.has(info?.phase));
  card?.classList.toggle('auth-error', info?.phase === 'error');
  if (action) {
    action.textContent = info?.logged ? '已连接'
      : AUTH_CONNECTING_PHASES.has(info?.phase) ? '登录中…'
        : info?.phase === 'error' ? '重试' : '登录';
  }
  if (stateLabel) {
    stateLabel.textContent = info?.logged
      ? '账号已连接 · 点击进入'
      : AUTH_CONNECTING_PHASES.has(info?.phase) ? (info.message || '请在官方页面完成登录')
        : info?.credentialPresent && (info.verificationUnavailable || info.portalOnly) ? (info.message || '已保留会话，点击重新核验权限')
        : info?.phase === 'error' ? (info.message || '连接失败 · 点击修复')
          : '登录后同步歌单';
  }
  if (state.authFlow.platform === platform || AUTH_CONNECTING_PHASES.has(info?.phase)) {
    renderAuthFlow(platform, info);
  }
}

function renderAuthFlow(platform, info) {
  const bar = $('#authFlowBar');
  if (!bar || !platform) return;
  const label = AUTH_PLATFORM_LABELS[platform] || '音乐平台';
  const phase = info?.phase || 'idle';
  state.authFlow.platform = platform;
  bar.dataset.platform = platform;
  bar.hidden = false;
  bar.classList.toggle('authenticated', Boolean(info?.logged));
  bar.classList.toggle('error', phase === 'error');
  $('#authFlowTitle').textContent = info?.logged
    ? `${label}已连接`
    : phase === 'error' ? `${label}连接失败`
      : phase === 'verifying' ? `正在确认${label}登录状态`
        : `正在连接${label}`;
  $('#authFlowText').textContent = info?.message || (info?.logged
    ? '已检测到本机登录会话；读取歌单或播放时会继续按平台返回结果验证可用权限'
    : '请在弹出的官方页面完成扫码或账号登录，Ripple 会自动检测');
  $('#authCheckBtn').hidden = Boolean(info?.logged);
  $('#authRepairBtn').hidden = Boolean(info?.logged);
  $('#authCloseBtn').textContent = info?.logged ? '完成' : '关闭窗口';
}

async function connectPlatform(platform) {
  const pending = {
    platform,
    phase: 'opening',
    logged: false,
    message: '正在打开官方登录页面…',
    windowOpen: false
  };
  updateAccountRow(platform, pending);
  renderAuthFlow(platform, pending);
  try {
    const info = await window.ripple.authStart(platform);
    updateAccountRow(platform, info);
    renderAuthFlow(platform, info);
    if (info?.logged) {
      toast(`${AUTH_PLATFORM_LABELS[platform]}账号已连接`);
    } else if (info?.phase === 'error') {
      toast(info.message || '官方登录页面打开失败');
    } else {
      toast(`请在弹出的${AUTH_PLATFORM_LABELS[platform]}官方页面完成登录`);
    }
  } catch {
    const failed = { ...pending, phase: 'error', message: '无法启动登录窗口，请点击修复后重试' };
    updateAccountRow(platform, failed);
    renderAuthFlow(platform, failed);
  }
}

function handleAuthChanged(info) {
  if (!info?.platform) {
    refreshAuthStatus();
    return;
  }
  if (!MINE_IDS[info.platform]) return;
  const previous = state.authFlow.statuses[info.platform];
  if (Number(info.generation || 0) < Number(previous?.generation || 0)) return;
  const wasLogged = Boolean(previous?.logged);
  updateAccountRow(info.platform, info);
  const changedSession = info.generation !== previous?.generation;
  if (changedSession) {
    if (streamPreflight?.platform === info.platform) cancelStreamPreflight();
    if (previous) {
      for (const track of state.tracks || []) {
        if (track.source === info.platform && !track.offlineAudio) track.streamResolvedAt = 0;
      }
    }
    ++mineRequestGeneration;
    state.mine.loading = false;
    state.mine.loaded = false;
    state.mine[info.platform] = { ...info, playlists: [] };
    const saved = JSON.parse(localStorage.getItem('ripple-mine-cache') || '{}');
    delete saved[info.platform];
    localStorage.setItem('ripple-mine-cache', JSON.stringify(saved));
  } else {
    state.mine[info.platform] = { ...(state.mine[info.platform] || {}), ...info };
  }
  renderMinePlatform(info.platform);
  if (info.logged && !wasLogged) {
    state.mine.loaded = false;
    toast(`${AUTH_PLATFORM_LABELS[info.platform]}登录成功，正在刷新账号数据`);
  }
  if ($('#mineView').classList.contains('active') && (changedSession || info.logged && !wasLogged || info.verificationUnavailable)) loadMyPlaylists(true);
}

async function checkPlatformLogin(requestedPlatform) {
  const platform = typeof requestedPlatform === 'string' ? requestedPlatform : $('#authFlowBar')?.dataset.platform || state.authFlow.platform;
  if (!platform) return;
  const checking = {
    ...(state.authFlow.statuses[platform] || {}),
    platform,
    phase: 'verifying',
    message: '正在通过官方账号接口确认登录状态…'
  };
  updateAccountRow(platform, checking);
  renderAuthFlow(platform, checking);
  const info = await window.ripple.authCheck(platform).catch(() => ({
    ...checking,
    phase: 'error',
    message: '登录检测失败，请检查网络后重试'
  }));
  updateAccountRow(platform, info);
  renderAuthFlow(platform, info);
  toast(info?.logged ? '已检测到账号会话，将在使用时继续验证' : (info?.message || '尚未检测到有效登录'));
}

async function repairPlatformLogin() {
  const platform = $('#authFlowBar')?.dataset.platform || state.authFlow.platform;
  if (!platform) return;
  const info = await window.ripple.authRepair(platform).catch(() => ({
    platform,
    phase: 'error',
    logged: false,
    message: '登录窗口修复失败，请关闭后重新连接'
  }));
  updateAccountRow(platform, info);
  renderAuthFlow(platform, info);
}

async function closePlatformLogin() {
  const bar = $('#authFlowBar');
  const platform = bar?.dataset.platform || state.authFlow.platform;
  if (platform) await window.ripple.authClose(platform).catch(() => {});
  if (bar) bar.hidden = true;
  state.authFlow.platform = '';
}

async function logoutPlatform(platform) {
  const info = await window.ripple.authLogout(platform).catch(() => null);
  updateAccountRow(platform, info);
  if ($('#authFlowBar')?.dataset.platform === platform) $('#authFlowBar').hidden = true;
  state.mine.loaded = false;
  toast(`已彻底清除${AUTH_PLATFORM_LABELS[platform] || '平台'}本机登录会话`);
}

boot();
