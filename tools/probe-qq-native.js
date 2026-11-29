'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createQQNative}=require('../src/services/qq-native');
const out=path.resolve('artifacts/qa-8.18/qq-native-live.json');
(async()=>{const bridge=createQQNative({directory:path.dirname(out),safeStorage:{isEncryptionAvailable:()=>false}}),born=Date.now();
 const report={checkedAt:new Date().toISOString(),accountScanned:false,privatePlaylistsVerified:false};
 try{const result=await bridge.start();report.qrObtained=Boolean(result.image);report.imageKind=result.image.startsWith('data:')?'data':'https';report.message=result.message;const status=await bridge.check();report.pollCode=status.code;report.message=status.message;}
 catch(error){report.qrObtained=false;report.error=String(error.message).replace(/(?:key|token|cookie|secret)=[^&\s]+/gi,'[redacted]');}
 finally{await bridge.cancel();report.elapsedMs=Date.now()-born;fs.mkdirSync(path.dirname(out),{recursive:true});fs.writeFileSync(out,JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
