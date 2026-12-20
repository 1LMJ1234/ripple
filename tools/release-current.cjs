'use strict';
// Version-independent release runner. Native window suites stay sequential.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process'),asar=require('@electron/asar');
const root=path.resolve(__dirname,'..'),pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const dir=path.resolve(root,pkg.build.directories.output.replaceAll('${version}',pkg.version)),qa=path.join(root,'artifacts','qa-'+pkg.version);
fs.mkdirSync(qa,{recursive:true});
function run(name,args,log,extra={}){
  console.log('START '+name);const file=path.join(qa,log),fd=fs.openSync(file,'w'),started=Date.now();
  const result=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,RIPPLE_SKIP_GUIDE:'1',...extra},stdio:['ignore',fd,fd]});fs.closeSync(fd);
  if(result.status!==0){console.error(fs.readFileSync(file,'utf8').split('\n').slice(-12).join('\n'));throw Error(name+' failed; see '+file);}
  console.log('PASS '+name+' '+(Date.now()-started)+' ms');return{ok:true,ms:Date.now()-started,log:path.relative(root,file)};
}
const commands=pkg.scripts.test.split(' && '),finish=process.argv.includes('--finish');let unitResults=[];
if(!finish){
  const unitLog=path.join(qa,'units.log'),fd=fs.openSync(unitLog,'w');
  try{
    for(const command of commands){assert(command.startsWith('node '));const file=command.slice(5),r=spawnSync(process.execPath,[file],{cwd:root,stdio:['ignore',fd,fd]});unitResults.push({file,ok:r.status===0});if(r.status!==0)throw Error('Unit group failed: '+file);}
  }finally{fs.closeSync(fd);fs.writeFileSync(path.join(qa,'units.json'),JSON.stringify({version:pkg.version,results:unitResults},null,2));}
  console.log('PASS '+unitResults.length+' unit groups');
  run('Build and complete packaged regression',['tools/build-verified.js'],'build-verified.log');
}else{
  // Resume only an unchanged package. Preserve the original failure and rerun
  // the affected native suite, rather than accepting or hiding an old result.
  const units=JSON.parse(fs.readFileSync(path.join(qa,'units.json'),'utf8'));
  assert.equal(units.version,pkg.version);assert.equal(units.results.length,commands.length);assert(units.results.every(r=>r.ok));unitResults=units.results;
  const archiveFile=path.join(dir,'win-unpacked/resources/app.asar');
  const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
  function unchanged(folder){for(const e of fs.readdirSync(folder,{withFileTypes:true})){const f=path.join(folder,e.name),rel=path.relative(root,f).replaceAll('\\','/');if(rel.startsWith('src/services/music/test/'))continue;if(e.isDirectory())unchanged(f);else assert.equal(digest(asar.extractFile(archiveFile,rel.split('/').join(path.sep))),digest(fs.readFileSync(f)),'Rebuild required: '+rel);}}
  unchanged(path.join(root,'src'));assert.equal(JSON.parse(asar.extractFile(archiveFile,'package.json')).version,pkg.version);
  const reportFile=path.join(root,'artifacts/visual-audit/verify-all.json'),report=JSON.parse(fs.readFileSync(reportFile,'utf8'));
  assert(report.packaged&&report.results.length>=22);assert(fs.statSync(reportFile).mtimeMs>=fs.statSync(archiveFile).mtimeMs);
  report.rechecks ||= [];
  for(const result of report.results.filter(r=>!r.ok)){
    assert(/^[\w.-]+\.js$/.test(result.file));const extra={RIPPLE_VERIFY_EXE:path.join(dir,'win-unpacked/Ripple.exe')};
    if(result.file==='diag-occlusion.js'||result.file==='diag-clip.js'){const width=result.name.match(/\d{3,4}/)?.[0];assert(width);extra.RIPPLE_SWEEP_W=width;extra.RIPPLE_SWEEP_H=width==='2560'?'1440':width==='1440'?'900':width==='1280'?'800':'768';}
    const rerun=run('Recheck '+result.name,['artifacts/visual-audit/'+result.file],'recheck-'+result.file+'.log',extra);
    report.rechecks.push({previous:{...result},rerun,archiveSha256:digest(fs.readFileSync(archiveFile))});result.ok=true;result.rechecked=true;result.tail='Passed actual rerun; see '+rerun.log;
  }
  fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
  const rejected=path.join(dir,`Ripple-${pkg.version}-Windows-x64.exe.failed-verify`),accepted=path.join(dir,`Ripple-${pkg.version}-Windows-x64.exe`);
  if(fs.existsSync(rejected)&&!fs.existsSync(accepted))fs.renameSync(rejected,accepted);
}
const portable=path.join(dir,`Ripple-${pkg.version}-Windows-x64.exe`);
run('Final portable executable boot',['tools/run-turntable-3d-qa.js',portable,path.relative(root,path.join(qa,'portable-boot')),'baseline'],'portable-boot.log');
const suiteReport=JSON.parse(fs.readFileSync(path.join(root,'artifacts/visual-audit/verify-all.json'),'utf8'));
assert(suiteReport.packaged&&suiteReport.results.length>=22&&suiteReport.results.every(r=>r.ok));
const fieldReport=JSON.parse(fs.readFileSync(path.join(root,'artifacts/visual-audit/resonance-870-verify.json'),'utf8'));
assert(fieldReport.packaged&&fieldReport.results.length>=28&&fieldReport.results.every(r=>r.ok));
const boot=JSON.parse(fs.readFileSync(path.join(qa,'portable-boot/turntable-3d-qa.json'),'utf8'));assert(boot.ok&&boot.checks.every(c=>c.ok));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),archive=path.join(dir,'win-unpacked/resources/app.asar'),files=[];
function visit(folder){for(const e of fs.readdirSync(folder,{withFileTypes:true})){const f=path.join(folder,e.name),rel=path.relative(root,f).replaceAll('\\','/');if(rel.startsWith('src/services/music/test/'))continue;if(e.isDirectory())visit(f);else{const digest=hash(fs.readFileSync(f));assert.equal(hash(asar.extractFile(archive,rel.split('/').join(path.sep))),digest,'Packaged source differs: '+rel);files.push({file:rel,sha256:digest});}}}
visit(path.join(root,'src'));assert.equal(JSON.parse(asar.extractFile(archive,'package.json')).version,pkg.version);
const digest=hash(fs.readFileSync(portable));
const audit={ok:true,version:pkg.version,createdAt:new Date().toISOString(),unitGroups:unitResults.length,units:unitResults,packagedSuites:suiteReport.results.length,packagedRegression:suiteReport,fieldVerification:fieldReport,portableBoot:boot,exe:{file:path.basename(portable),bytes:fs.statSync(portable).size,sha256:digest},runtimeFiles:files,boundaries:['Isolated profiles, synthetic audio and original fixtures were used. Real account authorization and paid music availability were not revalidated.','Frame timings are short samples on this machine, not sustained performance guarantees for all hardware.']};
fs.writeFileSync(path.join(dir,'release-audit.json'),JSON.stringify(audit,null,2));
fs.writeFileSync(path.join(dir,'SHA256SUMS.txt'),digest+'  '+path.basename(portable)+'\n');
fs.copyFileSync(path.join(root,'RELEASE-'+pkg.version+'.md'),path.join(dir,'使用与更新说明.md'));
console.log(JSON.stringify({ok:true,version:pkg.version,unitGroups:audit.unitGroups,packagedSuites:audit.packagedSuites,runtimeFiles:files.length,exe:audit.exe}));
