'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../../assets/narrative/new-york'),meta=JSON.parse(fs.readFileSync(path.join(root,'midtown.json'))),bin=fs.readFileSync(path.join(root,'midtown.bin'));
assert.equal(meta.partial,false,'shipping excerpt must contain every selected source model');
assert.equal(meta.models,4691);assert.equal(new Set(meta.buildings.map(b=>b.id)).size,meta.models);
assert.equal(meta.vertices*meta.stride*4,bin.length);assert.equal(meta.triangles*3,meta.vertices);
assert.equal(crypto.createHash('sha256').update(bin).digest('hex'),meta.sha256,'binary matches geographic manifest');
const empire=meta.buildings.find(b=>Math.abs(b.lat-40.7487242)<1e-7&&Math.abs(b.lon+73.9863111)<1e-7);
assert(empire,'actual Empire State Building object retained');assert(empire.max[1]>440&&empire.max[1]<446,'metre height including antenna, not feet');
assert(empire.min[0]>-100&&empire.max[0]<150&&empire.min[2]>0&&empire.max[2]<150,'Empire State sits south of the defined origin');
const bryant=meta.buildings.filter(b=>b.lat>40.752&&b.lat<40.756&&b.lon>-73.986&&b.lon<-73.98);assert(bryant.length>50);assert(bryant.every(b=>b.min[2]<0),'northern blocks must project north, not mirror south');
const floats=new Float32Array(bin.buffer,bin.byteOffset,bin.length/4);let up=0,walls=0;
for(let i=0;i<floats.length;i+=9){for(let q=0;q<9;q++)assert(Number.isFinite(floats[i+q]));const [nx,ny,nz]=[floats[i+3],floats[i+4],floats[i+5]];assert(Math.abs(Math.hypot(nx,ny,nz)-1)<.002);assert(floats[i+6]>=0&&floats[i+6]<=1&&floats[i+7]>=0&&floats[i+7]<=1,'all rooftop UVs inside official ortho coverage');if(ny>.8)up++;if(Math.abs(ny)<.1)walls++;}
assert(up>10000&&walls>10000,'roof and wall surfaces survive the Y-up conversion');
assert(fs.statSync(path.join(root,'ortho-2024.jpg')).size>1000000);assert.equal(meta.source.orthophotoYear,2024);assert.equal(meta.source.modelRelease,'NYC-Model-20170501');
console.log('[PASS] NYC complete source excerpt, WGS84 placements, metre scale, landmark height, normals, aerial UV coverage and asset integrity');

const grid=require('../../../city-night-grid');
const strips=grid.trafficStrips(),pads=grid.roofPads(floats,meta.buildings);
assert.equal(strips.vertices.length,40*4*3);
assert.equal(strips.indices.length,40*6);
assert.equal(strips.lanes.length,40*4*4);
assert(strips.indices.every(index=>index>=0&&index<strips.vertices.length/3));
assert(strips.vertices.every(Number.isFinite));
assert.equal(pads.length,520);
for(const {id,j,x,y,z,r} of pads){
 const b=meta.buildings[id];
 assert(j>=b.offset*9&&j+26<(b.offset+b.count)*9);
 assert(y>=b.max[1]*.76&&r>2.35&&Number.isFinite(r));
 for(const [i,k] of [[0,9],[9,18],[18,0]]){
   const dx=floats[j+k]-floats[j+i],dz=floats[j+k+2]-floats[j+i+2];
   const distance=Math.abs(dx*(z-floats[j+i+2])-dz*(x-floats[j+i]))/Math.hypot(dx,dz);
   assert(Math.abs(distance-r)<1e-5,'pad is contained within this roof triangle');
   assert(Math.abs(floats[j+i+1]-y)<.03,'flat attachment surface');
 }
}
// The synthetic shoreline must never occlude a measured building, run
// through the avenue corridor, or populate the reflective water surface.
const azimuth=29*Math.PI/180,across=(x,z)=>x*Math.cos(azimuth)+z*Math.sin(azimuth);
for(let i=0;i<floats.length;i+=9)assert(Math.abs(across(floats[i],floats[i+2]))<grid.nearBank);
const blocks=grid.shoreline();
assert(blocks.length>1500&&blocks.length<12000);
assert.deepEqual(blocks,grid.shoreline(),'identical context when switching away and back');
for(const [x,z,width,height,depth] of blocks){
 const u=Math.abs(across(x,z)),r=Math.hypot(width,depth)*.5;
 assert([x,z,width,height,depth].every(Number.isFinite)&&Math.min(width,height,depth)>0);
 assert(u+width*.5<grid.nearBank||u-width*.5>grid.farBank,'dry foundation');
 assert(x-r>meta.extent.max[0]||x+r<meta.extent.min[0]||z-r>meta.extent.max[2]||z+r<meta.extent.min[2],'separate from real NYC extent');
}
console.log('[PASS] Street lights, equipment footprints and riverbanks respect the local metre grid, roof faces and measured city extent');
