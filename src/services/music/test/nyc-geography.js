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
