'use strict';
const path=require('node:path'),asar=require('@electron/asar'),fs=require('node:fs');
const root=path.resolve(__dirname,'..');
for(const version of ['8.42.4','8.43.0']){
 const archive=path.join(root,'dist/release-'+version+'/win-unpacked/resources/app.asar');if(!fs.existsSync(archive))continue;
 const code=asar.extractFile(archive,'src/main.js').toString(),index=code.indexOf('app.whenReady().then');
 console.log(JSON.stringify({version,mainStartup:code.slice(index,index+470),migration:code.slice(code.indexOf('async function migrateRemovedPlatformSession'),code.indexOf('async function migrateRemovedPlatformSession')+450),files:asar.listPackage(archive).length,package:JSON.parse(asar.extractFile(archive,'package.json')).version}));
}
