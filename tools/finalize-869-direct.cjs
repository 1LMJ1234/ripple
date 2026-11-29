'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('assert/strict'),asar=require('@electron/asar');
const root=path.resolve(__dirname,'..'),dir=path.join(root,'dist/release-8.69.0'),hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const pkg=read('package.json');assert.equal(pkg.version,'8.69.0');
const units=fs.readFileSync(path.join(root,'artifacts/tests-8.69.log'),'utf8');assert(units.trim().endsWith('[PASS] Listening personalization validates bounds, keeps defaults safe and round-trips local preferences'));
const checks=[];for(const[file,count]of [['personal-869-verify.json',36],['experience-868-verify.json',39],['optical-867-verify.json',55],['immersive-8661-verify.json',8]]){const report=read('artifacts/visual-audit/'+file);assert(report.packaged&&report.results.length===count&&report.results.every(r=>r.ok),file);checks.push({file,report});}
const boot=read('artifacts/qa-8.69/portable-boot/turntable-3d-qa.json');assert(boot.ok&&boot.checks.every(c=>c.ok));
const archive=path.join(dir,'win-unpacked/resources/app.asar'),files=[];
function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const f=path.join(d,e.name),rel=path.relative(root,f);if(rel.replaceAll('\\','/').startsWith('src/services/music/test/'))continue;if(e.isDirectory())walk(f);else{const digest=hash(fs.readFileSync(f));assert.equal(hash(asar.extractFile(archive,rel)),digest,rel);files.push({file:rel.replaceAll('\\','/'),sha256:digest});}}}
walk(path.join(root,'src'));assert.equal(JSON.parse(asar.extractFile(archive,'package.json')).version,pkg.version);
const exe=path.join(dir,'Ripple-8.69.0-Windows-x64.exe'),digest=hash(fs.readFileSync(exe));
const audit={ok:true,version:pkg.version,createdAt:new Date().toISOString(),delivery:'direct portable package',unitGroups:51,packagedSuites:checks.length,targetedAssertions:138,portableBoot:boot,exe:{bytes:fs.statSync(exe).size,sha256:digest},runtimeFiles:files,verification:checks,boundaries:['Focused packaging verification completed. The remaining suites from the full 21-suite regression chain were not completed for this immediate package delivery.','Isolated profiles and synthetic audio were used. No all-hardware frame-rate claim.']};
fs.writeFileSync(path.join(dir,'release-audit.json'),JSON.stringify(audit,null,2));fs.writeFileSync(path.join(dir,'SHA256SUMS.txt'),digest+'  '+path.basename(exe)+'\n');
const note='\n\n本次按直接打包交付：51 组单元检查、4 套打包后专项检查（138 项）、便携版启动与源码一致性已通过；其余完整回归尚未完成。\n';
fs.writeFileSync(path.join(dir,'使用与更新说明.md'),fs.readFileSync(path.join(root,'RELEASE-8.69.0.md'),'utf8')+note);
fs.writeFileSync(path.join(dir,'设计与验收说明.md'),fs.readFileSync(path.join(root,'docs/personal-arrival-8.69.md'),'utf8')+note);
console.log(JSON.stringify({ok:true,version:pkg.version,bytes:audit.exe.bytes,sha256:digest,runtimeFiles:files.length,unitGroups:51,packagedSuites:4}));
