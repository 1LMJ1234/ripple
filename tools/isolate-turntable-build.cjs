/* Reconstruct this task from an integrity-checked release, excluding concurrent work. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const child=require('node:child_process');
const asar=require('@electron/asar');
const root=path.resolve(__dirname,'..');
const archive=path.join(root,'dist','release-8.42.4','win-unpacked','resources','app.asar');
const stage=path.join(root,'artifacts','qa-8.43','frozen-source');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const read=file=>fs.readFileSync(file,'utf8');
const live=file=>read(path.join(root,'src',file));
const rootPackage=fs.readFileSync(path.join(root,'package.json'));
const manifestPath=path.join(stage,'.ripple-build-isolation.json');
function assert(value,message){if(!value)throw new Error(message);}
function filesIn(directory,base=directory){
  return fs.readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{
    const file=path.join(directory,entry.name);
    return entry.isDirectory()?filesIn(file,base):[{file:path.relative(base,file).replaceAll('\\','/'),bytes:fs.statSync(file).size,sha256:digest(fs.readFileSync(file))}];
  });
}
function replaceOnce(text,before,after,label){assert(text.split(before).length===2,'Expected one baseline integration target: '+label);return text.replace(before,after);}
function writeSource(name,text){fs.writeFileSync(path.join(stage,'src',name),text);}
function verifiedArchiveEntries(){
  const bytes=fs.readFileSync(archive),header=asar.getRawHeader(archive),base=header.headerSize+8,entries=[];
  function walk(files,prefix=''){for(const[name,file]of Object.entries(files)){const key=prefix?prefix+'/'+name:name;if(file.files)walk(file.files,key);else if(file.offset!==undefined)entries.push({file:key,...file});}}
  walk(header.header.files);
  for(const entry of entries){assert(entry.integrity?.algorithm==='SHA256','Baseline entry lacks SHA256: '+entry.file);const start=base+Number(entry.offset);assert(digest(bytes.subarray(start,start+entry.size))===entry.integrity.hash,'Baseline archive integrity failed: '+entry.file);}
  return entries.map(entry=>({file:entry.file,bytes:entry.size,sha256:entry.integrity.hash}));
}
function integrateRecordRoom(){
  let text=read(path.join(stage,'src','record-room.js'));
  text=replaceOnce(text,"      const target=new DOMPoint(270,240).matrixTransform($('#turntable').getScreenCTM()),flight=document.createElement('img');flight.className='record-flight';flight.alt='';flight.src=artwork(record.cover);",[
    "      const projected=window.RecordPlayer3D?.projectDisc(),matrix=$('#turntable').getScreenCTM();",
    "      const target=projected||(matrix?new DOMPoint(270,240).matrixTransform(matrix):null);if(!target)return;",
    "      const flight=document.createElement('img');flight.className='record-flight';flight.alt='';flight.src=artwork(record.cover);"
  ].join('\n'),'record flight projection');
  text=replaceOnce(text,"const r=$('#turntable').getBoundingClientRect(),inside=","const r=$('#turntableSurface').getBoundingClientRect(),inside=",'record drop surface');
  text=replaceOnce(text,'    <svg id="turntable" viewBox="0 0 640 480" aria-label="银色黑胶唱机"><defs>','    <div id="turntableSurface"><svg id="turntable" viewBox="0 0 640 480" aria-label="黑胶唱机"><defs>','3D surface');
  text=replaceOnce(text,'<circle id="stylus" cx="430" cy="200" r="23" fill="transparent" tabindex="0" role="slider" aria-label="拖动唱针调整播放位置" aria-valuemin="0" aria-valuemax="100"/>','<circle id="stylusSvg" cx="430" cy="200" r="23" fill="transparent" pointer-events="none"/>','decorative fallback needle');
  text=replaceOnce(text,'    </svg><div class="deck-caption">','    </svg><button id="stylus" type="button" class="needle-hit" role="slider" aria-label="拖动唱针调整播放位置" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-disabled="true"></button></div><div class="deck-caption">','single semantic needle');
  writeSource('record-room.js',text);
}
function integrateMusicSpace(){
  let text=read(path.join(stage,'src','music-space.js'));
  text=replaceOnce(text,'    renderWall(); renderVinyl();','    renderWall(); renderVinyl();window.RecordPlayer3D?.sync();','viewer synchronization');
  text=replaceOnce(text,'      const d=duration(),p=preview??(d?clock()/d:0),q=RecordRoom.arm(p);','      const d=duration(),p=Math.max(0,Math.min(1,preview??(d?clock()/d:0))),q=RecordRoom.arm(p);','needle progress clamp');
  text=replaceOnce(text,"$('#stylus').setAttribute('cx',q.x);$('#stylus').setAttribute('cy',q.y);","$('#stylusSvg').setAttribute('cx',q.x);$('#stylusSvg').setAttribute('cy',q.y);positionNeedle(p,q);",'projected needle positioning');
  const positionFunction=live('music-space.js').match(/  function positionNeedle\(progress,point\)\{[\s\S]*?\n  \}\n(?=  function tick\()/)?.[0];
  assert(positionFunction&&positionFunction.includes('RecordPlayer3D.needlePoint'),'Own positionNeedle integration must exist');
  text=replaceOnce(text,'  function tick(){',positionFunction+'  function tick(){','projection helper');
  const needlePattern=/    const handle=\$\('#stylus'\),svg=\$\('#turntable'\);let needleId=null;[\s\S]*?(?=    const lyricStyles=)/;
  const handlers=live('music-space.js').match(needlePattern)?.[0];
  assert(handlers&&handlers.includes('handle.focus({preventScroll:true})')&&handlers.includes('lostpointercapture'),'Own needle handlers including focus/cancellation must exist');
  assert(text.match(needlePattern),'Baseline needle handlers must exist');text=text.replace(needlePattern,handlers);
  text=replaceOnce(text,'clearSelection,seek,clock,inspect:','clearSelection,seek,clock,positionNeedle,inspect:','projection helper export');
  writeSource('music-space.js',text);
}
function integrateListeningDesign(){
  let text=read(path.join(stage,'src','listening-design.js'));
  const heroPattern=/  function vinylHero\(\)\{[\s\S]*?\n  \}\n(?=  function hero\()/;
  const hero=live('listening-design.js').match(heroPattern)?.[0];assert(hero?.includes('RecordPlayer3D?.projectDisc()'),'Own vinyl hero integration must exist');assert(text.match(heroPattern),'Baseline vinyl hero must exist');text=text.replace(heroPattern,hero);
  text=replaceOnce(text,"model.id='deckModel';$('#turntable').before(model);model.append($('#turntable'));","model.id='deckModel';$('#turntableSurface').before(model);model.append($('#turntableSurface'));",'surface deck mounting');
  text=replaceOnce(text,"    $('#vinylPlay').hidden=true;","    window.RecordPlayer3D?.mount($('#turntableSurface'));\n    $('#vinylPlay').hidden=true;",'viewer mounting');
  text=replaceOnce(text,'available*640/458','available*640/480','3D aspect fit');
  writeSource('listening-design.js',text);
}
function integrateRenderer(){
  let text=read(path.join(stage,'src','renderer.js'));
  text=replaceOnce(text,'  const activeFps = sceneActive || window.ListeningStudio?.animating() ? targetRenderFps() : 12;','  const activeFps = sceneActive || window.ListeningStudio?.animating() || window.RecordPlayer3D?.animating() ? targetRenderFps() : 12;','shared frame rate');
  text=replaceOnce(text,'  window.RoomExperience?.stageFrame();','  window.RoomExperience?.stageFrame();\n  window.RecordPlayer3D?.frame(now);\n  if (window.RecordPlayer3D?.ready) window.MusicSpace?.positionNeedle();','shared render scheduler');
  writeSource('renderer.js',text);
}
function integrateIndex(){
  let text=read(path.join(stage,'src','index.html'));
  text=replaceOnce(text,'    <link rel="stylesheet" href="stage-library.css" />','    <link rel="stylesheet" href="stage-library.css" />\n    <link rel="stylesheet" href="turntable-3d.css" />','3D styles');
  text=replaceOnce(text,'    <script src="record-room.js"></script>','    <script src="record-room.js"></script>\n    <script src="turntable-3d-model.js"></script>\n    <script src="turntable-3d.js"></script>','3D classic entrypoints');
  writeSource('index.html',text);
}
assert(stage.startsWith(path.join(root,'artifacts','qa-8.43')+path.sep),'Staging path must stay inside its QA folder');
assert(!fs.existsSync(stage),'Frozen source already exists; refusing to replace it');
const baselineEntries=verifiedArchiveEntries();
fs.mkdirSync(path.dirname(stage),{recursive:true});asar.extractAll(archive,stage);
const baselineMain=digest(fs.readFileSync(path.join(stage,'src','main.js')));
const frozenPackage=JSON.parse(read(path.join(stage,'package.json')));assert(frozenPackage.version==='8.42.4','Unexpected baseline version');
frozenPackage.version='8.43.0';frozenPackage.devDependencies={...(frozenPackage.devDependencies||{}),three:'0.186.1'};frozenPackage.build={...(frozenPackage.build||{}),directories:{...(frozenPackage.build?.directories||{}),output:'dist/release-8.43.0'}};
fs.writeFileSync(path.join(stage,'package.json'),JSON.stringify(frozenPackage,null,2)+'\n');
const ownFiles=['turntable-3d.js','turntable-3d.css','turntable-3d-model.js',...['OrbitControls.js','RoomEnvironment.js','THREE-LICENSE.txt','three.core.js','three.module.js'].map(file=>'vendor/'+file)];
for(const file of ownFiles){const target=path.join(stage,'src',file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,'src',file),target);}
integrateRecordRoom();integrateMusicSpace();integrateListeningDesign();integrateRenderer();integrateIndex();
assert(digest(fs.readFileSync(path.join(stage,'src','main.js')))===baselineMain,'Baseline main must remain byte-identical');
const runtime=filesIn(path.join(stage,'src'));
const changed=baselineEntries.filter(entry=>entry.file.startsWith('src/')&&digest(fs.readFileSync(path.join(stage,entry.file)))!==entry.sha256).map(entry=>entry.file).sort();
assert(JSON.stringify(changed)===JSON.stringify(['src/index.html','src/listening-design.js','src/music-space.js','src/record-room.js','src/renderer.js'].sort()),'Unexpected baseline runtime changes: '+changed.join(', '));
const checked=[];
for(const file of runtime.filter(file=>file.file.endsWith('.js'))){child.execFileSync(process.execPath,['--check',path.join(stage,'src',file.file)],{stdio:'pipe'});checked.push(file.file);}
assert(fs.readFileSync(path.join(root,'package.json')).equals(rootPackage),'Live workspace package must remain untouched');
const manifest={version:'8.43.0',baselineVersion:'8.42.4',createdAt:new Date().toISOString(),archive:path.relative(root,archive).replaceAll('\\','/'),archiveSha256:digest(fs.readFileSync(archive)),baselineIntegrityVerified:baselineEntries.length,baselineMainSha256:baselineMain,baselineChangedFiles:changed,addedOwnFiles:ownFiles.map(file=>'src/'+file),runtimeFiles:runtime.map(file=>({...file,file:'src/'+file.file})),javascriptSyntaxChecks:checked.length,packageSha256:digest(fs.readFileSync(path.join(stage,'package.json'))),liveWorkspaceVersion:JSON.parse(rootPackage).version};
fs.writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({stage,version:'8.43.0',baselineIntegrityVerified:baselineEntries.length,baselineMainUnchanged:true,liveWorkspaceVersion:manifest.liveWorkspaceVersion,runtimeFiles:runtime.length,javascriptSyntaxChecks:checked.length,productionNodeModules:fs.existsSync(path.join(stage,'node_modules')),manifest:manifestPath,buildCommand:'node node_modules/electron-builder/cli.js --win portable --x64 --config.directories.app=artifacts/qa-8.43/frozen-source --config.directories.output=dist/release-8.43.0 --config.npmRebuild=false'},null,2));
