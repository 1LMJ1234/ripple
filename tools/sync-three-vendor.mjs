import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),source=path.join(root,'node_modules/three'),out=path.join(root,'src/vendor');
const info=JSON.parse(await fs.readFile(path.join(source,'package.json'),'utf8'));if(info.version!=='0.186.1')throw Error('Review vendor compatibility before changing Three.js version');
await fs.mkdir(out,{recursive:true});for(const name of ['three.module.js','three.core.js'])await fs.copyFile(path.join(source,'build',name),path.join(out,name));
for(const name of ['controls/OrbitControls','environments/RoomEnvironment','loaders/GLTFLoader','utils/BufferGeometryUtils','utils/SkeletonUtils','objects/Reflector']){const value=(await fs.readFile(path.join(source,'examples/jsm',name+'.js'),'utf8')).replaceAll("from 'three'","from './three.module.js'").replaceAll("'../utils/BufferGeometryUtils.js'","'./BufferGeometryUtils.js'").replaceAll("'../utils/SkeletonUtils.js'","'./SkeletonUtils.js'");await fs.writeFile(path.join(out,path.basename(name)+'.js'),value);}
await fs.copyFile(path.join(source,'LICENSE'),path.join(out,'THREE-LICENSE.txt'));console.log('Pinned Three.js 0.186.1 runtime vendor files synchronized');
