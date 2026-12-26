/* Small, seamless, precomputed paper fibres and brushed-metal grain. */
const fs=require('node:fs'),path=require('node:path'),z=require('node:zlib');
let seed=78067;
const next=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296)-.5;
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b};
function chunk(id,buf) {
 const data=Buffer.concat([Buffer.from(id),buf]);
 let crc=-1;
 for(const octet of data){crc^=octet;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 return Buffer.concat([u32(buf.length),data,u32(~crc)]);
}
for(const metal of [true,false]){
 const n=192,stride=n*2+1,b=Buffer.alloc(stride*n);
 const noise=Float32Array.from({length:n*n},next);
 const grain=(x,y)=>noise[((x+n)%n)+n*((y+n)%n)];
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=stride*y+1+x*2;
  let g=grain(x,y)*.55;
  if(metal) {
   for(let t=-15;t<=15;t++)g+=grain(x+t,y)*.42*(1-Math.abs(t)/18);
   g+=grain(0,y)*.4;
  } else g+=(grain(x-1,y)+grain(x+1,y+1)+grain(x,y-1))*.20;
  b[i]=g<0?0:255;b[i+1]=Math.min(18,Math.round(Math.abs(g)*18));
 }
 const out=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([u32(n),u32(n),Buffer.from([8,4,0,0,0])])),chunk('IDAT',z.deflateSync(b)),chunk('IEND',Buffer.alloc(0))]);
 fs.writeFileSync(path.join(__dirname,'../src/assets/'+(metal?'alloy':'pulp')+'.png'),out);
}