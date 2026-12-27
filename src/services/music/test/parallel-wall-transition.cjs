'use strict';
// Run with node. This tiny, offline Electron page uses the production wall CSS and WAAPI.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const parent = path.join(root, 'work/parallel-wall-79/transition');
if (!process.versions.electron) {
  fs.mkdirSync(parent, {recursive:true});
  const dir = fs.mkdtempSync(path.join(parent, 'frames-'));
  const env = {...process.env, APPDATA:dir, LOCALAPPDATA:dir, TEMP:dir, TMP:dir, TMPDIR:dir, WALL_PROFILE:dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'), [
    '--user-data-dir='+dir, '--disable-background-networking', '--mute-audio', __filename
  ], {cwd:root, env, windowsHide:true, stdio:'inherit', timeout:45000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const dir = process.env.WALL_PROFILE;
  assert.ok(dir && path.dirname(dir) === parent, 'Start with node to isolate the profile');
  const {app, BrowserWindow, session} = require('electron');
  app.disableHardwareAcceleration();
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('wall-frames');
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_w, _p, done) => done(false));
    isolated.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*']}, (_r,done) => done({cancel:true}));
    const win = new BrowserWindow({width:960, height:650, show:false,
      webPreferences:{session:isolated, sandbox:true, backgroundThrottling:false}});
    const base = require('node:url').pathToFileURL(path.join(root,'src','index.html')).href;
    const page = path.join(dir,'frames.html');
    fs.writeFileSync(page,'<!doctype html><html data-theme="light"><meta charset="utf-8"><base href="'+base+'">'+
      '<link rel="stylesheet" href="queue-wall.css"><body data-player-shell="collage">'+
      '<section id="playerView"><div id="collageViewport" data-captioned style="inset:10px auto auto 15px;width:600px;height:400px">'+
      '<div id="collageWorld"></div></div></section><script src="wall-transition.js"></script></body></html>');
    await win.loadFile(page);
    const result = await win.webContents.executeJavaScript('('+exercise.toString()+')()');
    fs.writeFileSync(path.join(dir, 'metrics.json'), JSON.stringify(result,null,2));
    console.log(dir, JSON.stringify(result));
    for (const [name, delta] of Object.entries(result)) assert.ok(Number.isFinite(delta) && delta <= (name.endsWith('Px') ? .2 : .002), name+' drifted by '+delta);
    console.log('[PASS] Wall arrangement, reversal, reflow and cancellation');
    app.exit(0);
  }).catch(error => { console.error(error); app.exit(1); });
}

async function exercise() {
  let enable = true;
  window.motionAllowed = () => enable;
  const view = document.getElementById('collageViewport'), world = document.getElementById('collageWorld');
  const nodes = new Map(), wall = window.WallTransition, result = {};
  const move = (id,x,y,width,gap=18) => {
    let node = nodes.get(id);
    if (!node) {
      node = document.createElement('article');
      node.className = 'queue-poster';
      node.dataset.entry = id.split('@')[0];
      node.dataset.instance = id;
      node.innerHTML = '<div class="poster-art"></div><div class="poster-copy"><small>01</small><h3>静海</h3><p>同一首歌</p></div>';
      world.append(node); nodes.set(id,node);
    }
    node._wallRect = {x,y,width,height:width+47,gap};
    Object.assign(node.style,{left:x+'px',top:y+'px',width:width+'px',height:width+47+'px'});
    node.style.setProperty('--inset',gap/2+'px');
  };
  const read = id => {
    const node = nodes.get(id), r = node.querySelector('.poster-art').getBoundingClientRect();
    return {x:r.x,y:r.y,w:r.width,h:r.height,art:+getComputedStyle(node).opacity,copy:+getComputedStyle(node.querySelector('.poster-copy')).opacity};
  };
  const drift = (a,b) => Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y),Math.abs(a.w-b.w),Math.abs(a.h-b.h));
  const pin = time => {
    for (const anim of world.getAnimations({subtree:true})) { anim.pause(); anim.currentTime=time; }
  };
  const toggle = fn => { const finish = wall.capture(view,nodes); fn(); finish(); };
  const residual = () => Number(wall.moving)+Number(view.hasAttribute('data-reflow'))+world.getAnimations({subtree:true}).length;
  const free = () => { move('a',12,36,210,28); move('b',315,84,210,28); };
  const order = () => { move('a',340,14,158); move('b',59,16,158); };
  free();
  const a = read('a'), b = read('b');
  toggle(order);
  result.slotsPx = Math.max(drift(a,read('a')),drift(b,read('b')));
  pin(176);
  const mid = read('a');
  toggle(free);
  result.reversePx = drift(mid,read('a'));
  result.reverseOpacity = Math.abs(mid.copy-read('a').copy);
  await Promise.resolve();
  result.newBatchLost = Number(!wall.moving || !view.hasAttribute('data-reflow'));
  for (const anim of world.getAnimations({subtree:true})) anim.finish();
  await Promise.resolve();
  result.restorePx = Math.max(drift(a,read('a')),drift(b,read('b')));
  result.finished = residual();

  toggle(() => move('c',14,204,131));
  pin(29);
  const arriving = read('c');
  if (!(arriving.art>0 && arriving.art<1)) throw Error('Expected mid-fade');
  toggle(() => move('c',278,176,162));
  result.entryOpacity = Math.abs(arriving.art-read('c').art);
  result.entryPx = drift(arriving,read('c'));
  wall.stop();

  document.body.style.zoom='1.5';
  const zoomed = read('a');
  toggle(order);
  result.cssZoomPx = drift(zoomed,read('a'));
  wall.stop();
  document.body.style.zoom='';
  toggle(free);
  pin(81);
  const resizing = read('b');
  view.style.width='468px';
  move('b',175,80,158);
  await Promise.resolve();
  result.reflowPx = drift(resizing,read('b'));
  nodes.clear(); world.replaceChildren();
  await Promise.resolve();
  result.empty = residual();
  wall.stop();

  free();
  const stale = wall.capture(view,nodes);
  wall.stop();
  order(); stale();
  result.stale = residual();
  wall.stop();
  enable=false;
  toggle(free);
  result.reduced = residual();
  enable=true;
  toggle(order); pin(85);
  enable=false;
  toggle(free);
  result.interrupted = residual();
  result.interruptedPx = drift(a,read('a'));
  enable=true;
  result.burstPx = 0;
  for (let index=0; index<12; index++) {
    const before = read('a');
    toggle(index%2 ? free : order);
    result.burstPx = Math.max(result.burstPx, drift(before,read('a')));
    pin(17+index*4);
  }
  wall.stop();
  result.burstEnd = residual();
  result.burstEndPx = drift(a,read('a'));

  const art = nodes.get('a').querySelector('.poster-art');
  const beforeCrop = read('a');
  toggle(() => {
    order();
    art.style.aspectRatio='auto';
    art.style.height='64px';
  });
  result.cropPx = drift(beforeCrop,read('a'));
  pin(124);
  const duringCrop = read('a');
  toggle(() => { free(); art.style.cssText=''; });
  result.reverseCropPx = drift(duringCrop,read('a'));
  wall.stop();

  view.style.height='108px';
  const compact = width => {
    move('a',20,0,width,12);
    const node=nodes.get('a');
    node._wallRect.height=108;
    node.style.height='108px';
  };
  compact(155);
  const short = read('a');
  toggle(() => compact(196));
  result.shortPx = drift(short,read('a'));
  pin(61);
  const stretch = new DOMMatrixReadOnly(getComputedStyle(nodes.get('a')).transform);
  result.shortStretch = Math.abs(stretch.a-stretch.d);
  wall.stop();

  view.style.height='400px';
  view.style.width='600px';
  move('a',453,40,140);
  const edge = read('a');
  toggle(() => move('a@seam',168,40,140));
  result.seamOpacity = Math.abs(read('a').art-edge.art);
  result.seamDuplicate = read('a@seam').art;
  wall.stop();
  return result;
}
