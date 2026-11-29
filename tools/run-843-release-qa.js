'use strict';
const {spawn}=require('node:child_process'),path=require('node:path');
const root=path.resolve(__dirname,'..'),exe=path.join(root,'dist/release-8.43.0/Ripple-8.43.0-Windows-x64.exe');
const qaEnv={...process.env,RIPPLE_QA_SOURCE_ROOT:path.join(root,'artifacts/qa-8.43/frozen-source')};
const runs=[['run-turntable-3d-qa.js','release-common','common'],['run-turntable-3d-qa.js','release-960','960'],['run-turntable-3d-qa.js','release-short','short'],['run-navigation-qa.js','navigation-common','common'],['run-stage-library-qa.js','stage-960','960'],['run-integration-qa.js','integration-common','common']];
(async()=>{for(const [script,out,size]of runs){console.log('START '+out);const result=await new Promise((resolve,reject)=>{const child=spawn(process.execPath,[path.join(__dirname,script),exe,path.join(root,'artifacts/qa-8.43',out),size],{cwd:root,env:qaEnv,stdio:'inherit',windowsHide:true});child.once('error',reject);child.once('exit',code=>resolve(code));});if(result!==0)throw Error('Release QA failed: '+out);console.log('PASS '+out);}console.log('All packaged 3D and compatibility runs passed');})().catch(error=>{console.error(error);process.exitCode=1;});
