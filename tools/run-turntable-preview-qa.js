'use strict';
const {spawn}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const root=path.resolve(__dirname,'..'),env={...process.env,RIPPLE_PREVIEW_PROFILE:fs.mkdtempSync(path.join(os.tmpdir(),'ripple-3d-preview-'))};delete env.ELECTRON_RUN_AS_NODE;
const child=spawn(path.join(root,'node_modules/electron/dist/electron.exe'),[path.join(__dirname,'check-turntable-preview.cjs'),'--force-device-scale-factor=1'],{env,stdio:'inherit',windowsHide:true,cwd:root});child.on('error',e=>{console.error(e);process.exitCode=1;});child.on('exit',code=>process.exitCode=code||0);
