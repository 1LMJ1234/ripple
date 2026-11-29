'use strict';
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
function run(name,args,log,env={}){
  const file=path.join(root,log),fd=fs.openSync(file,'w');
  console.log('START '+name);
  const result=spawnSync(process.execPath,args,{cwd:root,env:{...process.env,RIPPLE_SKIP_GUIDE:'1',...env},stdio:['ignore',fd,fd]});
  fs.closeSync(fd);console.log((result.status===0?'PASS ':'FAIL ')+name);
  if(result.status!==0){console.log(fs.readFileSync(file,'utf8').split('\n').slice(-12).join('\n'));process.exit(result.status||1);}
}
// Run the unchanged package test chain without a PowerShell pipeline. Native
// window suites remain sequential to avoid competing for focus or the GPU.
if(!process.argv.includes('--finish')){
const scripts=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts.test.split(' && ');
const unitFd=fs.openSync(path.join(root,'artifacts/tests-8.68.log'),'w');
for(const command of scripts){const r=spawnSync(process.execPath,[command.slice('node '.length)],{cwd:root,stdio:['ignore',unitFd,unitFd]});if(r.status!==0){fs.closeSync(unitFd);process.exit(r.status||1);}}
fs.closeSync(unitFd);console.log('PASS 50 unit groups');
run('verified portable build',['tools/build-verified.js'],'artifacts/build-8.68-verified.log');
}
run('companion density and exit',['artifacts/visual-audit/density-share-864-verify.js'],'artifacts/visual-audit/density-share-866-packaged.log',{RIPPLE_VERIFY_EXE:path.join(root,'dist/release-8.68.0/win-unpacked/Ripple.exe')});
run('final portable boot',['tools/run-turntable-3d-qa.js','dist/release-8.68.0/Ripple-8.68.0-Windows-x64.exe','artifacts/qa-8.68/portable-boot','baseline'],'artifacts/qa-8.68-portable.log');
run('source and package integrity',['tools/finalize-868.cjs'],'artifacts/finalize-868.log');
console.log(fs.readFileSync(path.join(root,'artifacts/finalize-868.log'),'utf8'));
