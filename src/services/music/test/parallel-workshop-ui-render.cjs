'use strict';
// Run with node. No Ripple bootstrap, user profile, audio device or external resources.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../../../..');
const work = path.join(root, 'work/parallel-workshop-79/ui');
const read = name => fs.readFileSync(path.join(root, 'src', name), 'utf8');
if (!process.versions.electron) {
  fs.mkdirSync(work, {recursive: true});
  const dir = fs.mkdtempSync(path.join(work,'keyboard-'));
  const env = {...process.env, APPDATA: dir, LOCALAPPDATA: dir, TEMP: dir, TMP: dir, TMPDIR: dir};
  delete env.ELECTRON_RUN_AS_NODE;
  const child = require('node:child_process').spawnSync(require('electron'),
    ['--user-data-dir=' + dir, '--mute-audio', '--disable-background-networking', __filename],
    {cwd:root, env, stdio:'inherit', windowsHide:true, timeout:60000});
  if (child.error) throw child.error;
  process.exitCode = child.status ?? 1;
} else {
  const {app, BrowserWindow, session} = require('electron');
  const dir = process.env.TEMP;
  assert.equal(path.dirname(dir), work);
  app.setPath('userData', dir);
  app.setPath('sessionData', dir);
  app.disableHardwareAcceleration();
  app.whenReady().then(async () => {
    const isolated = session.fromPartition('workshop-keys');
    isolated.setPermissionCheckHandler(() => false);
    isolated.setPermissionRequestHandler((_wc, _permission, done) => done(false));
    isolated.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']}, (_d, cb) => cb({cancel:true}));
    const win = new BrowserWindow({show:false, width:820, height:620, useContentSize:true, frame:false,
      webPreferences:{offscreen:true, session:isolated, backgroundThrottling:false, sandbox:true}});
    const web = win.webContents;
    web.setAudioMuted(true);
    const html = read('index.html');
    const launcher = html.match(/<button id="lyricEditorOpen"[\s\S]*?<\/button>/)[0];
    const dialogs = html.match(/<dialog class="lyric-editor"[\s\S]*?<\/dialog>\s*<dialog id="workshopExit"[\s\S]*?<\/dialog>/)[0];
    const links = html.match(/<link rel="stylesheet" href="[^"]+\.css"[^>]*>/g).join('\n');
    const fixture = path.join(dir, 'workshop.html');
    const base = require('node:url').pathToFileURL(path.join(root, 'src') + path.sep);
    fs.writeFileSync(fixture, '<!doctype html><html lang="zh-CN" data-theme="light"><meta charset="utf-8">' +
      '<base href="'+base+'">'+links+'<body data-design="glass" data-finish="clear" data-material="liquid">'+launcher+dialogs);
    await win.loadFile(fixture);
    const run = code => web.executeJavaScript(code);
    await run('(' + setup.toString() + ')()');
    for (const file of ['seek-control', 'listening-engine', 'lyric-editor-core', 'lyric-workshop-core', 'lyric-editor-ui'])
      await run(read(file + '.js'));
    web.debugger.attach('1.3');
    const send = (name, params) => web.debugger.sendCommand('Input.'+name,params);
    const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
    async function click(selector) {
      const [x,y] = await run('point('+JSON.stringify(selector)+')');
      for (const type of ['mousePressed','mouseReleased'])
        await send('dispatchMouseEvent',{type,x,y,button:'left',clickCount:1});
      await wait(40);
    }
    async function key(code, modifiers = 0, repeat = false) {
      const [key, vk] = {Escape:['Escape',27], Space:[' ',32], Enter:['Enter',13], Tab:['Tab',9],
        KeyZ:['z',90], KeyY:['y',89], ArrowDown:['ArrowDown',40], ArrowUp:['ArrowUp',38],
        ArrowRight:['ArrowRight',39], End:['End',35], Home:['Home',36]}[code];
      const event = {code, key, windowsVirtualKeyCode:vk, modifiers};
      await send('dispatchKeyEvent',{...event,type:'rawKeyDown'});
      if (repeat) await send('dispatchKeyEvent',{...event,type:'rawKeyDown',autoRepeat:true});
      if (code === 'Space') await send('dispatchKeyEvent',{...event,type:'char',text:' '});
      await send('dispatchKeyEvent',{...event,type:'keyUp'});
      await wait(25);
    }
    const shot = async label => {
      web.invalidate(); await wait(220);
      fs.writeFileSync(path.join(dir, label+'.png'), (await web.capturePage()).toPNG());
    };
    console.log(dir);
    const log = [];
    const snapshot = async label => {
      const metrics = await run('frame()');
      log.push({label, ...metrics});
      console.log(label, JSON.stringify(metrics));
      await shot(label);
    };
    const inside = ([y,h], [a,b]) => y>=a-1 && y+h<=a+b+1;
    const active = () => run('document.activeElement.id');
    const current = () => run('$(".cursor")?.dataset.index');
    const expectSounding = async index => {
      await wait(290);
      assert.equal(await run('$("[aria-current=time]")?.dataset.index'), String(index));
      assert.equal(await run('document.querySelectorAll("[aria-current=time]").length'),1);
    };
    const timeVisible = async selector => {
      const [clock,list,editor] = await run('['+JSON.stringify(selector)+',"#lyricEditorLines","#lyricEditorOverlay"].map(s=>{const r=$(s).getBoundingClientRect();return [r.y,r.height]})');
      assert.ok(inside(clock,list) && inside(clock,editor), JSON.stringify({clock,list,editor}));
    };
    const zoom = async scale => { web.setZoomFactor(scale); await wait(140); };
    const discard = async () => {
      await key('Escape');
      assert.equal(await active(),'draftContinue');
      await click('#draftDiscard');
      assert.equal(await active(),'lyricEditorOpen');
      assert.equal(await run('localStorage.length + writes'),0);
    };

    await zoom(2);
    await click('#lyricEditorOpen');
    assert.equal(await active(),'lyricEditorText');
    const start = await run('frame()');
    assert.ok(inside(start.focus,start.editor),'text area in view');
    const original = '长窗'.repeat(130)+'\n甲\n乙';
    await send('insertText',{text:original});
    await key('Space');
    assert.equal(await run('$("#lyricEditorText").value'),original+' ');
    await run('$("#lyricEditorText").setSelectionRange(5,12,"backward")');
    await key('Escape');
    await key('Escape');
    assert.equal(await active(),'lyricEditorText');
    assert.deepEqual(await run('["selectionStart","selectionEnd","selectionDirection"].map(k=>$("#lyricEditorText")[k])'),[5,12,'backward']);
    await click('#lyricEditorPlain');
    await timeVisible('.cursor .time');
    await run('$("#lyricEditorLines").scrollTop=195');
    await timeVisible('.cursor .time');
    await snapshot('long');
    await key('Space',0,true);
    assert.equal(await current(),'1','held Space marks once');
    await key('KeyZ',2);
    assert.equal(await current(),'0');
    await run('now=4');
    await key('KeyY',2);
    assert.equal(await current(),'1');
    assert.equal(await run('$(".time").textContent'),'00:01.000','redo preserves time');
    await key('KeyZ',2);
    await key('KeyZ',10);
    assert.equal(await current(),'1','Ctrl+Shift+Z');
    await click('#lyricEditorSave');
    assert.equal(await active(),'draftContinue');
    await key('Escape');
    assert.equal(await active(),'lyricEditorSave','partial-save cancellation');
    await key('ArrowDown');
    assert.equal(await current(),'2');
    await key('Space');
    await key('Space');
    assert.equal(await active(),'lyricEditorLines');
    await key('Space');
    await key('Space');
    assert.equal(await run('writes'),0,'extra beats cannot reach Save');
    await click('#workshopSeek');
    assert.notEqual(await active(),'lyricEditorSave');
    await key('Space');
    assert.equal(await run('writes'),0);
    await key('Home');
    assert.equal(await run('document.querySelectorAll(".cue[tabindex=\\"0\\"]").length'),1);
    await click('#lyricEditorBackInput');
    await send('insertText',{text:'修订'});
    await click('#lyricEditorPlain');
    assert.equal(await active(),'draftContinue');
    await click('#draftContinue');
    assert.equal(await active(),'lyricEditorPlain','rebuild cancellation');
    await discard();

    await zoom(1.5);
    await click('#lyricEditorOpen');
    const rows = Array.from({length:50}, (_,i) => '[00:'+String(i+1).padStart(2,'0')+'.000]样句'+i);
    await send('insertText',{text:rows.join('\n')});
    await run('now=38');
    await click('#lyricEditorParse');
    await expectSounding(37);
    await timeVisible('[aria-current=time] .time');
    assert.equal(await current(),'0');
    assert.match(await run('$("#lyricEditorStamp").textContent'),/第 1 句/);
    await snapshot('follow');
    await click('#workshopPlay');
    await run('now=47');
    await expectSounding(46);
    await timeVisible('[aria-current=time] .time');
    const [x,y] = await run('point("#lyricEditorLines")');
    await send('dispatchMouseEvent',{type:'mouseWheel',x,y,deltaY:-400,deltaX:0});
    await wait(240);
    const manual = await run('$("#lyricEditorLines").scrollTop');
    await run('now=8');
    await expectSounding(7);
    assert.equal(await run('$("#lyricEditorLines").scrollTop'),manual,'no pull after scrolling');
    await click('#workshopReplay');
    await expectSounding(4);
    await timeVisible('[aria-current=time] .time');
    await key('End');
    assert.equal(await current(),'49');
    await timeVisible('.cursor .time');
    await key('Tab',8);
    assert.equal(await run('document.activeElement.className'),'time');
    await key('Space');
    assert.equal(await run('now'),50,'focused time replays on Space');
    assert.equal(await current(),'49');
    assert.equal(await run('$("#lyricEditorUndoStamp").disabled'),true);
    await key('ArrowUp');
    assert.equal(await current(),'48');
    await run('state.current=1;now=58');
    await key('Space');
    assert.equal(await current(),'48');
    assert.equal(await run('$(".cursor .time").textContent'),'00:49.000');
    await wait(270);
    assert.equal(await run('$("[aria-current=time]")'), null);
    assert.equal(await run('$("#workshopPlay").disabled && $("#workshopSeek").disabled'),true);
    await snapshot('other-song');
    await run('state.current=0');
    await wait(275);
    await discard();

    await zoom(1);
    await click('#lyricEditorOpen');
    await send('insertText',{text:'甲\n乙'});
    await click('#lyricEditorPlain');
    const [sx,sy] = await run('point("#workshopSeek")');
    const count = await run('seeks');
    await send('dispatchMouseEvent',{type:'mousePressed',x:sx,y:sy,button:'left',clickCount:1});
    await send('dispatchMouseEvent',{type:'mouseMoved',x:sx+12,y:sy,button:'left',buttons:1});
    await key('Escape');
    await send('dispatchMouseEvent',{type:'mouseReleased',x:sx+12,y:sy,button:'left',clickCount:1});
    assert.equal(await run('seeks'),count,'Escape cancels seek');
    assert.equal(await run('$("#workshopExit").open'),false,'Escape cancels only the drag');
    await discard();
    await click('#lyricEditorOpen');
    const stress = Array.from({length:1000}, (_,i)=>'[00:01.'+String(i).padStart(3,'0')+']场次'+i+(i%4===0?' abcdef'.repeat(18):''));
    await send('insertText',{text:stress.join('\n')});
    await run('now=1.620');
    await click('#lyricEditorParse');
    await expectSounding(620);
    await timeVisible('[aria-current=time] .time');
    await zoom(2);
    await timeVisible('[aria-current=time] .time');
    const scaled = await run('frame()');
    assert.ok(inside(scaled.focus,scaled.editor),'focus visible after zoom');
    await snapshot('resize');
    await key('End');
    await timeVisible('.cursor .time');
    assert.match(await run('$("#lyricEditorStamp").textContent'),/第 1000 句/);
    assert.equal(await run('$("#lyricEditorOverlay").scrollWidth <= $("#lyricEditorOverlay").clientWidth'),true);
    await snapshot('end');
    await discard();
    fs.writeFileSync(path.join(dir,'metrics.json'),JSON.stringify(log,null,2));
    console.log('PASS workshop keyboard, narrow window, cue tracking, focus and transport isolation');
    assert.deepEqual(await run('errors'), []);
    app.exit(0);
  }).catch(err => {console.error(err); app.exit(1);});
}

function setup() {
  window.errors = [];
  window.addEventListener('error', e => errors.push(e.message));
  window.addEventListener('unhandledrejection', e => errors.push(String(e.reason)));
  window.$ = selector => document.querySelector(selector);
  window.state = {tracks:[{id:'a', path:'sample.a', title:'自拟标点片段'}, {id:'b', path:'sample.b'}], current:0,
    lyrics:[], playbackWanted:false};
  window.now = 1;
  window.writes = 0;
  window.seeks = 0;
  window.ripple = {workshopActive(){}, cacheSet:async () => {writes++; return false;}};
  window.MusicSpace = {clock:() => now, duration:() => 120, seek(t){seeks++; now=Math.max(0,t);return true;}};
  window.runTransportControl = () => {state.playbackWanted=!state.playbackWanted};
  window.toast = () => {};
  window.point = selector => {
    const el = $(selector);
    el.scrollIntoView({block:'nearest'});
    const r=el.getBoundingClientRect();
    const x=r.x+r.width/2, y=r.y+r.height/2;
    if (!el.contains(document.elementFromPoint(x,y))) throw Error('obscured '+selector+' '+x+' '+y);
    return [x,y];
  };
  window.frame = () => {
    const editor = $('#lyricEditorOverlay'), list=$('#lyricEditorLines'), el=document.activeElement;
    const box = e => e && [e.getBoundingClientRect().top,e.getBoundingClientRect().height].map(Math.round);
    return {size:[innerWidth,innerHeight], hidden:document.hidden, focused:el.id||el.className, focus:box(el), editor:box(editor),
      list:box(list), scroll:list.scrollTop, cur:$('.cursor')?.dataset.index, stamp:box($('#lyricEditorStamp')),
      current:$('[aria-current="time"]')?.dataset.index, status:$('#lyricEditorStatus').textContent,
      time:box($('.cursor .time')), row:box($('.cursor')), writes, seeks};
  };
}
