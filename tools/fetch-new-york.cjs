'use strict';
// Build-time download of TUM's geographically referenced NYC Open Data model.
// Original data stays in artifacts; only a bounded, merged excerpt ships.
const fs=require('node:fs'),path=require('node:path'),{execFile}=require('node:child_process');
const cache=path.resolve('artifacts/narrative-reference/nyc');fs.mkdirSync(cache,{recursive:true});
const base='https://www.3dcitydb.net/3dcitydb/fileadmin/public/3dwebclientprojects/NYC-Model-20170501/Building_gltf/';
const bounds={west:-73.998,east:-73.975,south:40.739,north:40.759};
function download(url,file){if(fs.existsSync(file)&&fs.statSync(file).size>100)return Promise.resolve();return new Promise((ok,no)=>execFile('curl.exe',['--retry','2','--retry-all-errors','--connect-timeout','8','--max-time','25','-sSfL',url,'-o',file+'.part'],{windowsHide:true},(err)=>{if(err){try{fs.unlinkSync(file+'.part');}catch{}no(Error(url+' '+err.message.slice(0,200)));}else{fs.renameSync(file+'.part',file);ok();}}));}
async function pool(items,fn,label){let cursor=0,done=0;const failed=[];await Promise.all(Array.from({length:8},async()=>{while(cursor<items.length){const item=items[cursor++];try{await fn(item);}catch(e){failed.push({item,error:e.message});}done++;if(done%40===0||done===items.length)console.log(label,done+'/'+items.length,'failures',failed.length);}}));if(failed.length)throw Error(label+' failed '+failed.length+': '+failed[0].error);}
const val=(s,k)=>s.match(new RegExp('<(?:kml:)?'+k+'>([^<]+)'))?.[1];
(async()=>{
 await download(base+'Building_gltf.kml',path.resolve('artifacts/narrative-reference/nyc-root.kml'));
 const root=fs.readFileSync('artifacts/narrative-reference/nyc-root.kml','utf8');
 const tiles=[...root.matchAll(/<NetworkLink>([\s\S]*?)<\/NetworkLink>/g)].map(m=>({north:+val(m[1],'north'),south:+val(m[1],'south'),east:+val(m[1],'east'),west:+val(m[1],'west'),href:val(m[1],'href').replaceAll('\\','/')})).filter(b=>b.north>bounds.south&&b.south<bounds.north&&b.east>bounds.west&&b.west<bounds.east);
 console.log('Selected real NYC tiles',tiles.length,bounds);
 await pool(tiles,t=>download(base+t.href,path.join(cache,path.basename(t.href))),'KML');
 const models=new Map();for(const tile of tiles){const text=fs.readFileSync(path.join(cache,path.basename(tile.href)),'utf8');for(const m of text.matchAll(/<kml:Placemark[\s\S]*?<\/kml:Placemark>/g)){const s=m[0],href=val(s,'href')?.replace(/\.dae$/,'.gltf');if(!href)continue;const id=val(s,'name');models.set(id,{id,lon:+val(s,'longitude'),lat:+val(s,'latitude'),alt:+val(s,'altitude'),heading:+val(s,'heading')||0,url:new URL(href,new URL(tile.href,base)).href,file:id+'.gltf'});}}
 const list=[...models.values()];fs.writeFileSync(path.join(cache,'manifest.json'),JSON.stringify({source:base,bounds,downloadDate:'2026-11-02',tiles:tiles.length,models:list},null,2));
 await pool(list,m=>download(m.url,path.join(cache,m.file)),'glTF');console.log('DONE',list.length,'real geographically positioned models');
})().catch(e=>{console.error(e);process.exitCode=1;});
