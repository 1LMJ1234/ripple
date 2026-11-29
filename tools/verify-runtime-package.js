'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {fileURLToPath}=require('node:url'),asar=require('@electron/asar');
module.exports=async function verifyRuntime(evaluate,executable,root){
  const runtimeURL=await evaluate('location.href');
  if(!runtimeURL.includes('.asar/'))return {runtimeURL,sourceRun:true};
  const runtimeFile=fileURLToPath(runtimeURL),archive=runtimeFile.slice(0,runtimeFile.indexOf('.asar')+5);
  const hash=data=>crypto.createHash('sha256').update(data).digest('hex');let files=0;
  function visit(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
    const file=path.join(directory,entry.name),relative=path.relative(root,file);
    if(relative.replaceAll('\\','/').startsWith('src/services/music/test/'))continue;
    if(entry.isDirectory())visit(file);else{
      if(hash(asar.extractFile(archive,relative))!==hash(fs.readFileSync(file)))throw Error('Running package contains stale source: '+relative);
      files++;
    }
  }}
  visit(path.join(root,'src'));
  const version=JSON.parse(asar.extractFile(archive,'package.json')).version;
  if(version!==JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version)throw Error('Running package version differs from workspace');
  return {runtimeURL,version,files,archiveSha256:hash(fs.readFileSync(archive)),exeSha256:hash(fs.readFileSync(executable)),executable};
};
