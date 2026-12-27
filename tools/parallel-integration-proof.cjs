'use strict';
// A checkout can change without a new Git commit. Inventory the local HTML entry
// points plus their script/style dependencies on both sides of every run.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const now = () => new Date().toISOString();
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const unique = () => now().replace(/[-:.]/g, '') + '-' + crypto.randomBytes(4).toString('hex');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const write = (file, obj) => fs.writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', {flag:'wx'});
function git(...args) {
  return execFileSync('git', args, {cwd:root, windowsHide:true, encoding:'utf8',
    env:{...process.env, GIT_OPTIONAL_LOCKS:'0'}}).trimEnd();
}
function context() {
  return {at:now(), branch:git('branch','--show-current'), head:git('rev-parse','HEAD'),
    version:read(path.join(root, 'package.json')).version,
    node:process.version, electron:read(path.join(root,'node_modules/electron/package.json')).version,
    sourceStatus:git('status','--porcelain=v1','-uall','--','src',':(exclude)src/services/music/test')};
}
// The full manifest is deliberately conservative. Keep changes outside the directly
// exercised path visible, without calling a room-EQ edit a queue regression.
const core = {
  common: /^(index\.html|preload\.js|renderer\.js|music-space\.js|playback-(engine|clock|timeline)\.js|library-worker\.js|styles\.css|surface-system\.(css|js)|console-player\.(css|js))$/,
  queue: /^(library-|queue-|music-finder|playlist-|local-playlist|console-collection|collection-|nav-|ui-navigation|playback-|transport-|lyric-editor|listening-shell)/,
  modes: /^(console-|listening-|type-controls|player-|preferences-|settings-|reading-|book-stage|lyric-|playback-|surface-|ui-|transport-|record-room|turntable-|vendor\/|stage-browser)/,
  scenes: /^(stage-|scene-|feature-stage|listening-|book-stage|immersive-|lyric-|playback-|surface-|caption-|pv-|motion-|audio-visual|performance-)/,
  bridges: /^(remote-|experience-tools|queue-|library-|music-finder|music-search|source-|online-|playback-|lyric-|local-playlist|console-collection|advanced-listening|listening-stats|nav-|ui-navigation)/
};
function primary(lane,key){
  const f=key.slice(4);
  return !key.startsWith('src/') || core.common.test(f) || core[lane].test(f);
}
function snapshot(lane) {
  const started = now();
  const paths = new Set(['package.json','src/index.html','src/preload.js',
    'tools/parallel-integration-' + lane + '.cjs']);
  for (const n of ['library-worker.js','audio-analysis-worker.js','ambient-worker.js']) paths.add('src/'+n);
  if (lane === 'modes') {
    for (const n of ['three.core','three.module','RoomEnvironment','OrbitControls']) paths.add('src/vendor/'+n+'.js');
  }
  if (lane === 'bridges') paths.add('tools/parallel-integration-queue.cjs');
  if (lane === 'scenes') {
    for (const name of ['stage-view.html','stage-output-main.js','stage-present-preload.js']) paths.add('src/'+name);
  }
  for (const f of fs.readdirSync(path.join(root,'tools'))) {
    if (f.startsWith('parallel-integration-' + lane + '-') ||
        (lane === 'bridges' && f.startsWith('parallel-integration-queue-'))) paths.add('tools/'+f);
  }
  const files = {};
  for (const file of paths) {
    const full = path.join(root, file);
    let bytes, stat;
    try {
      stat = fs.statSync(full);
      bytes = fs.readFileSync(full);
    } catch (err) {
      if (err.code !== 'ENOENT') throw err;
      files[file] = {sha256:null};
      continue;
    }
    files[file] = {sha256:hash(bytes), size:bytes.length, modified:stat.mtime.toISOString()};
    if (!/\.(html|css)$/.test(file)) continue;
    const regex = file.endsWith('.html') ?
      /<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"'?#]+\.(?:css|js))(?:[?#][^"']*)?["']/gi :
      /@import\s+(?:url\(\s*)?["']?([^"')?#\s]+\.css)/gi;
    for (const [,value] of bytes.toString('utf8').matchAll(regex)) {
      const name = path.posix.join(path.posix.dirname(file), value);
      if (name.startsWith('src/') && !name.includes('\\') && !name.includes(':')) paths.add(name);
    }
  }
  const digest = source => hash(JSON.stringify(Object.keys(files).sort()
    .filter(k=>!source || !k.startsWith('tools/')).map(k=>[k,files[k].sha256])));
  const main=Object.keys(files).filter(k=>primary(lane,k)).sort();
  const primarySha256=hash(JSON.stringify(main.map(k=>[k,files[k].sha256])));
  return {started, ended:now(), sha256:digest(false), sourceSha256:digest(true), primarySha256, main, files};
}
function changed(a,b) {
  return [...new Set([...Object.keys(a.files), ...Object.keys(b.files)])]
    .filter(k=>a.files[k]?.sha256 !== b.files[k]?.sha256);
}
function observe() {
  const edits = new Set(), errors = [], watches = [];
  for (const prefix of ['src','tools']) {
    try {
      const w=fs.watch(path.join(root,prefix), {persistent:false}, (_,name)=>{
        if (name) edits.add(prefix+'/'+name.replaceAll('\\','/'));
      });
      w.on('error', err=>errors.push(err.message));
      watches.push(w);
    } catch(err) {errors.push(err.message);}
  }
  return (a,b) => {
    for (const w of watches) w.close();
    const files=changed(a,b);
    const touched=Object.keys(a.files).filter(k=>edits.has(k) ||
      a.files[k].modified!==b.files[k]?.modified);
    return {changed:files, touched, errors, stable:!files.length&&!touched.length};
  };
}
function validate(result,code) {
  if(result?.failure || result?.error || result?.toolError || result?.exitCode===2) return '测试提前中断，请查看日志';
  if (!result || !Array.isArray(result.checks) || !result.checks.length ||
      result.checks.some(c=>!c.name||typeof c.ok!=='boolean')) return '缺失有效检查';
  if (![result.issues,result.limitations].every(Array.isArray)) return '缺失缺陷或边界说明';
  if (![0,1].includes(code)) return '未正常完成，退出码 ' + code;
  if (code===0 && result.checks.some(c=>!c.ok)) return '检查失败却返回成功';
  if (code===1 && !result.checks.some(c=>!c.ok) && !result.issues.length) return '异常退出无失败明细';
  return '';
}
module.exports={root,context,snapshot,observe,changed,read,write,now,unique,hash,validate};