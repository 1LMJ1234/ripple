'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert/strict'),crypto=require('crypto'),asar=require('@electron/asar'),{spawnSync}=require('child_process');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'dist/release-8.66.1');
function run(name,args,log,env={}){const p=path.join(root,log),fd=fs.openSync(p,'w');console.log('START '+name);const r=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,...env},stdio:['ignore',fd,fd]});fs.closeSync(fd);console.log((r.status===0?'PASS ':'FAIL ')+name);if(r.status!==0){console.log(fs.readFileSync(p,'utf8').split('\n').slice(-8).join('\n'));process.exit(r.status||1);}}
run('portable build',['node_modules/electron-builder/cli.js','--win','portable','--x64'],'artifacts/build-8.66.1.log',{ELECTRON_RUN_AS_NODE:'',CSC_IDENTITY_AUTO_DISCOVERY:'false'});
const env={RIPPLE_VERIFY_EXE:path.join(dir,'win-unpacked/Ripple.exe')};
for(const [name,file] of [['immersive screenshot regression','immersive-8661-verify.js'],['DPI, menus and turntable controls','screenshot-8631-verify.js'],['short-window layouts','height-adapt.js']])run(name,['artifacts/visual-audit/'+file],'artifacts/visual-audit/8661-'+file+'.log',env);
run('final portable boot',['tools/run-turntable-3d-qa.js',path.join(dir,'Ripple-8.66.1-Windows-x64.exe'),'artifacts/qa-8.66.1/portable-boot','baseline'],'artifacts/boot-8.66.1.log');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),archive=path.join(dir,'win-unpacked/resources/app.asar'),files=[];
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name),rel=path.relative(root,p);if(rel.replaceAll('\\','/').startsWith('src/services/music/test/'))continue;if(e.isDirectory())walk(p);else{assert.equal(hash(fs.readFileSync(p)),hash(asar.extractFile(archive,rel)),rel);files.push(rel);}}}walk(path.join(root,'src'));
const checks=JSON.parse(fs.readFileSync(path.join(root,'artifacts/visual-audit/immersive-8661-verify.json'),'utf8'));assert(checks.packaged&&checks.results.length===8&&checks.results.every(x=>x.ok));
const boot=JSON.parse(fs.readFileSync(path.join(root,'artifacts/qa-8.66.1/portable-boot/turntable-3d-qa.json'),'utf8'));assert(boot.ok);
const exe=path.join(dir,'Ripple-8.66.1-Windows-x64.exe'),sha=hash(fs.readFileSync(exe));
fs.writeFileSync(path.join(dir,'release-audit.json'),JSON.stringify({ok:true,version:'8.66.1',sha256:sha,bytes:fs.statSync(exe).size,runtimeFiles:files,checks,portableBoot:boot.ok,validation:'8 immersive geometry/colour checks, 53 DPI/menu/deck checks, 18 short-window checks, and portable cold boot. Isolated profiles and synthetic audio; not all user combinations.'},null,2));
fs.writeFileSync(path.join(dir,'SHA256SUMS.txt'),sha+'  '+path.basename(exe)+'\n');
fs.writeFileSync(path.join(dir,'更新说明.md'),'# Ripple 8.66.1\n\n修复暖白沉浸歌词对比不足、封面与字幕位置失衡、超大字号挤压播放区，以及侧栏曲库名称被四位数计数挤掉的问题。歌词使用独立的柔和底色与正文色，不再跟随场景变成白底白字；翻译与下一句去掉厚重阴影。\n\n先从托盘退出旧版，再启动本版。\n');
console.log(JSON.stringify({ok:true,exe,sha256:sha,bytes:fs.statSync(exe).size,files:files.length}));
