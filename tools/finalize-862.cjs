'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),asar=require('@electron/asar');
const root=path.resolve(__dirname,'..'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),'utf8'));
const pkg=read('package.json');assert.equal(pkg.version,'8.62.0');
const report=read('artifacts/visual-audit/verify-all.json');assert(report.packaged&&report.results.length===12&&report.results.every(r=>r.ok),'Packaged verification must pass');
const repair=read('artifacts/visual-audit/repair-862-verify.json');assert(repair.results.length===8&&repair.results.every(r=>r.ok),'Screenshot regression checks must pass');
const shell=read('artifacts/visual-audit/shell-861-verify.json');assert(shell.results.length===39&&shell.results.every(r=>r.ok),'Targeted checks must pass');
for(const r of report.results){const match=r.tail.match(/(?:CLIPPED_OVERFLOW|OCCLUSION) (\{.*\})/);if(match){const sample=JSON.parse(match[1]);assert(Object.values(sample.report).every(items=>items.length===0),'Layout findings must be empty: '+sample.size);}}
const dir=path.join(root,'dist/release-8.62.0'),archive=path.join(dir,'win-unpacked/resources/app.asar'),files=[];
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,e.name),relative=path.relative(root,f);if(relative.replaceAll('\\','/').startsWith('src/services/music/test/'))continue;if(e.isDirectory())walk(f);else{const digest=hash(fs.readFileSync(f));assert.equal(hash(asar.extractFile(archive,relative)),digest,'Packaged source differs: '+relative);files.push({file:relative.replaceAll('\\','/'),sha256:digest});}}}
walk(path.join(root,'src'));assert.equal(JSON.parse(asar.extractFile(archive,'package.json')).version,pkg.version);
const exe=path.join(dir,'Ripple-8.62.0-Windows-x64.exe'),digest=hash(fs.readFileSync(exe));
const audit={ok:true,version:pkg.version,createdAt:new Date().toISOString(),exe:{bytes:fs.statSync(exe).size,sha256:digest},packagedSuites:report.results.length,targetedAssertions:shell.results.length,runtimeFiles:files,verification:report,boundaries:['Isolated profiles and synthetic audio. Phone viewport rendering used local HTTP, not a physical handset.','Layout scans sample known pages and controls, not all user-created content and materials.','Window content motion is combined with native OS window actions; no cross-hardware frame-rate guarantee.']};
fs.writeFileSync(path.join(dir,'release-audit.json'),JSON.stringify(audit,null,2));
fs.writeFileSync(path.join(dir,'SHA256SUMS.txt'),digest+'  '+path.basename(exe)+'\n');
fs.writeFileSync(path.join(dir,'使用与更新说明.md'),require('./release-note-lookup.cjs').read(root,'8.62.0'));
console.log(JSON.stringify({ok:true,version:pkg.version,bytes:audit.exe.bytes,sha256:digest,suites:report.results.length,assertions:shell.results.length,runtimeFiles:files.length}));
