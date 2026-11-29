'use strict';
const fs=require('node:fs'),path=require('node:path');
for(const file of ['run-turntable-3d-qa.js','run-navigation-qa.js','run-stage-library-qa.js','run-integration-qa.js']){
 const target=path.join(__dirname,file);let text=fs.readFileSync(target,'utf8');
 if(!text.includes('const sourceRoot='))text=text.replace('const exe=path.resolve(exeArg)',"const sourceRoot=process.env.RIPPLE_QA_SOURCE_ROOT?path.resolve(process.env.RIPPLE_QA_SOURCE_ROOT):root;\nconst exe=path.resolve(exeArg)");
 text=text.replaceAll("?[root]:[]","?[sourceRoot]:[]").replaceAll('relative=path.relative(root,f)','relative=path.relative(sourceRoot,f)').replaceAll("visit(path.join(root,'src'))","visit(path.join(sourceRoot,'src'))");
 fs.writeFileSync(target,text);
}
