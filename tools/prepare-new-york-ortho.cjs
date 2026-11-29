'use strict';
// Run with Electron. Stitch unchanged official aerial tiles with nativeImage.
const {app,nativeImage}=require('electron'),fs=require('node:fs'),path=require('node:path');
app.whenReady().then(()=>{const cache=path.resolve('artifacts/narrative-reference/nyc-ortho'),meta=JSON.parse(fs.readFileSync(path.join(cache,'manifest.json'))),w=(meta.x1-meta.x0+1)*256,h=(meta.y1-meta.y0+1)*256,bitmap=Buffer.alloc(w*h*4,255);
 for(const t of meta.tiles){const img=nativeImage.createFromPath(path.join(cache,t.file));if(img.isEmpty()||img.getSize().width!==256)throw Error('Invalid aerial tile '+t.file);const b=img.toBitmap(),x=(t.x-meta.x0)*256,y=(t.y-meta.y0)*256;for(let r=0;r<256;r++)b.copy(bitmap,((y+r)*w+x)*4,r*256*4,(r+1)*256*4);}
 const out=path.resolve('src/assets/narrative/new-york');fs.mkdirSync(out,{recursive:true});const jpg=nativeImage.createFromBitmap(bitmap,{width:w,height:h}).toJPEG(94);fs.writeFileSync(path.join(out,'ortho-2024.jpg'),jpg);console.log('NYC OTI 2024 aerial mosaic',w,h,jpg.length,'bytes');app.quit();}).catch(e=>{console.error(e);app.exit(1);});
