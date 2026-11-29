import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

// Offline, deterministic export of Ripple's original editable model. No browser,
// native image dependency, external asset, user profile or music file is used.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'outputs/ripple-turntable-3d');
const require = createRequire(import.meta.url);
const modelApi = require(path.join(root, 'src/turntable-3d-model.js'));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const name = Buffer.from(type), size = Buffer.alloc(4), crc = Buffer.alloc(4);
  size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([size, name, data, crc]);
}
function encodePng(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const scan = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(scan, y * (width * 4 + 1) + 1);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(scan)), pngChunk('IEND', Buffer.alloc(0))]);
}
function decodePng(bytes) {
  const buffer = Buffer.from(bytes); let cursor = 8, width, height; const chunks = [];
  while (cursor < buffer.length) {
    const length = buffer.readUInt32BE(cursor), type = buffer.toString('ascii', cursor + 4, cursor + 8), data = buffer.subarray(cursor + 8, cursor + 8 + length);
    if (crc32(buffer.subarray(cursor + 4, cursor + 8 + length)) !== buffer.readUInt32BE(cursor + 8 + length)) throw new Error('PNG CRC mismatch');
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error('Expected RGBA8 PNG');
    }
    if (type === 'IDAT') chunks.push(data);
    cursor += length + 12;
    if (type === 'IEND') break; // GLB buffer views can include alignment padding.
  }
  const scan = inflateSync(Buffer.concat(chunks)), rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    if (scan[y * (width * 4 + 1)] !== 0) throw new Error('Verification decoder expects filter 0 from exporter');
    rgba.set(scan.subarray(y * (width * 4 + 1) + 1, (y + 1) * (width * 4 + 1)), y * width * 4);
  }
  return { width, height, rgba };
}
globalThis.self = globalThis;
globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(result => { this.result = result; this.onloadend?.(); }).catch(error => this.onerror?.(error)); }
  readAsDataURL(blob) { blob.arrayBuffer().then(result => { this.result = `data:${blob.type};base64,${Buffer.from(result).toString('base64')}`; this.onloadend?.(); }).catch(error => this.onerror?.(error)); }
};
globalThis.document = { createElement(type) {
  if (type !== 'canvas') throw new Error('Exporter requested unsupported DOM element ' + type);
  return { width: 0, height: 0, pixels: null, getContext() { return { translate() {}, scale() {}, putImageData: image => { this.pixels = image; } }; },
    toBlob(callback, mime) {
      if (mime !== 'image/png' || !this.pixels || this.width !== this.pixels.width || this.height !== this.pixels.height) throw new Error('Only unscaled RGBA PNG export is allowed');
      callback(new Blob([encodePng(this.width, this.height, this.pixels.data)], { type: mime }));
    }
  };
} };

await fs.mkdir(out, { recursive: true });
const model = modelApi.build(THREE, { theme: 'light' });
model.group.traverse(object => { if (object.userData.action === 'tonearm') object.visible = false; });
model.group.userData.description = 'Original Ripple RP-02 concept. Approximate dimensions, not a manufacturing drawing. Independent editable parts and procedural artwork.';
const scene = new THREE.Scene(); scene.name = 'Ripple RP-02 · original 3D record player'; scene.add(model.group);
scene.updateMatrixWorld(true);
const exporter = new GLTFExporter();
const binary = await exporter.parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 1024, copyright: 'Ripple original procedural concept, 2026' });
const glb = Buffer.from(binary);
await fs.writeFile(path.join(out, 'Ripple-RP02.glb'), glb);

// Parse actual exported bytes with GLTFLoader, decode both embedded PNG textures,
// and measure the reloaded scene rather than trusting only the source builder.
let decodedTextures = 0;
const loader = new GLTFLoader();
loader.register(parser => {
  parser.textureLoader = { load(url, onLoad, _onProgress, onError) {
    const texture = new THREE.DataTexture();
    fetch(url).then(response => response.arrayBuffer()).then(bytes => {
      const image = decodePng(bytes); texture.image = { data: image.rgba, width: image.width, height: image.height };
      texture.format = THREE.RGBAFormat; texture.needsUpdate = true; decodedTextures++; onLoad(texture);
    }).catch(error => { console.error('Embedded PNG reload error:', error); onError(error); });
    return texture;
  } };
  return { name: 'RippleNodePngVerification' };
});
const loaded = await loader.parseAsync(binary, '');
const bounds = new THREE.Box3().setFromObject(loaded.scene), size = bounds.getSize(new THREE.Vector3());
const namedParts = [], loadedMaterials = new Set(), textureMaps = new Set(); let meshes = 0, triangles = 0;
loaded.scene.traverse(object => {
  if (!object.isMesh) return;
  meshes++; namedParts.push(object.name); triangles += (object.geometry.index?.count ?? object.geometry.attributes.position.count) / 3;
  for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
    loadedMaterials.add(material); if (material.map) textureMaps.add(material.map);
  }
});
if (meshes < 100 || triangles < 10000 || size.x < .43 || size.z < .33 || decodedTextures !== 2 || textureMaps.size !== 2 || !namedParts.some(name => name.includes('tonearm')) || !namedParts.some(name => name.includes('Full_face'))) {
  throw new Error('Reloaded model failed structural or texture checks: ' + JSON.stringify({ meshes, triangles, size, decodedTextures, maps: textureMaps.size, names: namedParts.slice(0, 20) }));
}
const builder = await fs.readFile(path.join(root, 'src/turntable-3d-model.js'), 'utf8');
await fs.writeFile(path.join(out, 'turntable-3d-model.js'), builder);
const threePackage = path.join(root, 'node_modules/three');
const dataModule = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const core = await fs.readFile(path.join(threePackage, 'build/three.core.js'), 'utf8');
const moduleSource = (await fs.readFile(path.join(threePackage, 'build/three.module.js'), 'utf8')).replaceAll("'./three.core.js'", "'#three-core'");
const controls = await fs.readFile(path.join(threePackage, 'examples/jsm/controls/OrbitControls.js'), 'utf8');
const room = await fs.readFile(path.join(threePackage, 'examples/jsm/environments/RoomEnvironment.js'), 'utf8');
const importMap = JSON.stringify({ imports: { '#three-core': dataModule(core), three: dataModule(moduleSource), 'three/addons/controls/OrbitControls.js': dataModule(controls), 'three/addons/environments/RoomEnvironment.js': dataModule(room) } });
const html = `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ripple RP—02 · 3D 唱片机</title>
<style>
:root{color-scheme:light;--paper:#ece9df;--ink:#303a35;--muted:#6b746c;--plate:rgba(255,255,250,.64);--edge:rgba(55,66,52,.15);--accent:#8a7651}*{box-sizing:border-box}body{margin:0;font:14px/1.55 'Segoe UI','Microsoft YaHei',sans-serif;background:var(--paper);color:var(--ink);overflow:hidden}body.dark{color-scheme:dark;--paper:#14211d;--ink:#e8e7d9;--muted:#a3b1a7;--plate:rgba(22,36,29,.72);--edge:rgba(210,224,201,.16);--accent:#d1b77a}canvas{display:block;touch-action:none}header{position:absolute;top:28px;left:38px;pointer-events:none}header span{letter-spacing:.28em;font-size:11px;color:var(--muted)}h1{font:400 clamp(25px,3vw,42px)/1.2 Georgia,'Microsoft YaHei',serif;margin:12px 0 8px}header p{margin:0;color:var(--muted);font-size:12px}.detail{position:absolute;right:35px;top:32px;max-width:200px;color:var(--muted);font-size:12px;text-align:right}.detail b{color:var(--ink);font-size:13px;font-weight:500}.controls{position:absolute;bottom:28px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;background:var(--plate);border:1px solid var(--edge);border-radius:24px;padding:10px 13px;box-shadow:0 12px 40px #0001;backdrop-filter:blur(18px);max-width:calc(100vw - 24px)}button,a{font:inherit;color:var(--ink);background:transparent;border:1px solid transparent;border-radius:14px;padding:10px 13px;text-decoration:none;white-space:nowrap;cursor:pointer;transition:background .18s,transform .18s}button:hover,a:hover{background:var(--edge)}button:active{transform:scale(.96)}button:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:3px}button[aria-pressed=true]{background:var(--edge)}#spin{background:var(--ink);color:var(--paper);min-width:80px}label{font-size:11px;color:var(--muted);padding:0 6px}input{width:120px;accent-color:var(--accent);cursor:pointer}.hint{position:absolute;bottom:107px;left:0;right:0;text-align:center;color:var(--muted);font-size:12px;pointer-events:none}.error{position:absolute;inset:35% 15%;background:var(--plate);border-radius:22px;padding:30px;display:none}small{font-size:10px;opacity:.8}@media(max-width:760px){header{top:20px;left:22px}.detail{display:none}.controls{gap:2px;padding:8px;flex-wrap:wrap;justify-content:center;min-width:320px}button,a{font-size:12px;padding:9px 10px}input{width:90px}.hint{bottom:130px;padding:0 15px;font-size:11px}}
</style>
<header><span>RIPPLE · THE RECORD ROOM</span><h1>RP—02 唱片播放器</h1><p>温润胡桃木 · 缎面铝合金 · 可动唱臂</p></header>
<div class="detail"><b>原生 3D · 可编辑模型</b><br>约 44 × 34 厘米，米制尺寸<br><small>概念模型，并非量产工程图</small></div>
<main id="viewport" aria-label="可旋转查看的 3D 唱片播放器"></main>
<div class="hint" id="hint">拖动查看 · 滚轮缩放 · 拖动唱臂落针 ｜ 模型预览，不播放音频</div>
<nav class="controls" aria-label="模型控制"><button id="spin" aria-pressed="false">转动唱片</button><button id="lift" aria-pressed="false">抬起唱臂</button><button id="speed" aria-label="切换唱片转速">33⅓ RPM</button><label>落针<input id="progress" type="range" min="0" max="100" value="0" aria-label="唱针位置"></label><button id="theme">暗夜</button><button id="reset">归位</button><a href="Ripple-RP02.glb" download>下载 GLB ↗</a></nav>
<div class="error" id="error"></div><script type="importmap">${importMap}</script>
<script>${builder.replaceAll('</script', '<\\/script')}</script>
<script type="module">
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
try {
  const host=document.getElementById('viewport'),renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.8));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.appendChild(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(35,innerWidth/innerHeight,.01,6);camera.position.set(.51,.47,.56);
  const pmrem=new THREE.PMREMGenerator(renderer),room=new RoomEnvironment(),env=pmrem.fromScene(room,.04);scene.environment=env.texture;room.dispose();pmrem.dispose();
  const model=window.Turntable3DModel.build(THREE,{theme:'light'});scene.add(model.group);
  const ambient=new THREE.HemisphereLight(0xffffff,0x696448,1.7);scene.add(ambient);
  const key=new THREE.DirectionalLight(0xfff7db,3.2);key.position.set(-.4,.85,.45);key.castShadow=true;key.shadow.mapSize.set(2048,2048);key.shadow.camera.left=-.6;key.shadow.camera.right=.6;key.shadow.camera.top=.6;key.shadow.camera.bottom=-.6;key.shadow.camera.near=.1;key.shadow.camera.far=2;key.shadow.camera.updateProjectionMatrix();key.shadow.bias=-.0001;key.shadow.normalBias=.002;key.shadow.radius=4;scene.add(key);
  const fill=new THREE.DirectionalLight(0xc9e4e1,1.8);fill.position.set(.5,.3,-.3);scene.add(fill);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(10,10),new THREE.MeshStandardMaterial({color:0xece9df,roughness:.9,metalness:.01}));floor.rotation.x=-Math.PI/2;floor.position.y=-.0011;floor.receiveShadow=true;scene.add(floor);
  const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,.045,0);controls.enableDamping=true;controls.dampingFactor=.09;controls.minDistance=.46;controls.maxDistance=1.3;controls.minPolarAngle=.16;controls.maxPolarAngle=Math.PI*.47;controls.enablePan=false;controls.update();controls.saveState();
  let spin=false,lift=false,rpm=33.333,frame=0,last=0,night=false,dragging=false;
  const progress=document.getElementById('progress'),ray=new THREE.Raycaster(),point=new THREE.Vector2(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),-model.recordSurfaceY),hitPoint=new THREE.Vector3();
  function request(){if(!frame&&!document.hidden)frame=requestAnimationFrame(draw);}
  function draw(now){frame=0;const dt=Math.min(.05,Math.max(0,(now-(last||now))/1000));last=now;const moving=controls.update();if(spin)model.record.rotation.y+=dt*rpm*Math.PI*2/60;renderer.render(scene,camera);if(spin||moving)request();}
  controls.addEventListener('change',request);controls.addEventListener('start',request);
  function theme(){document.body.classList.toggle('dark',night);document.getElementById('theme').textContent=night?'暖白':'暗夜';model.setTheme(night?'dark':'light');scene.background=new THREE.Color(night?0x14211d:0xece9df);floor.material.color.copy(scene.background);renderer.toneMappingExposure=night?1:1.08;request();}
  document.getElementById('spin').onclick=()=>{spin=!spin;last=0;document.getElementById('spin').textContent=spin?'暂停转动':'转动唱片';document.getElementById('spin').setAttribute('aria-pressed',String(spin));request();};
  document.getElementById('lift').onclick=()=>{lift=!lift;model.setArmLift(lift?1:0);document.getElementById('lift').textContent=lift?'放下唱臂':'抬起唱臂';document.getElementById('lift').setAttribute('aria-pressed',String(lift));request();};
  document.getElementById('speed').onclick=event=>{rpm=rpm<40?45:33.333;event.currentTarget.textContent=rpm<40?'33⅓ RPM':'45 RPM';request();};
  progress.oninput=()=>{model.setProgress(Number(progress.value)/100);request();};
  document.getElementById('theme').onclick=()=>{night=!night;theme();};
  document.getElementById('reset').onclick=()=>{controls.reset();model.record.rotation.y=0;model.setProgress(0);progress.value='0';request();};
  function aim(event){const rect=renderer.domElement.getBoundingClientRect();point.set((event.clientX-rect.left)/rect.width*2-1,-(event.clientY-rect.top)/rect.height*2+1);ray.setFromCamera(point,camera);}
  renderer.domElement.addEventListener('pointerdown',event=>{aim(event);const hit=ray.intersectObjects(model.controls,true)[0];if(hit?.object.userData.action==='tonearm'){dragging=true;controls.enabled=false;renderer.domElement.setPointerCapture(event.pointerId);model.setArmLift(1);event.stopImmediatePropagation();request();}},{capture:true});
  renderer.domElement.addEventListener('pointermove',event=>{if(!dragging)return;aim(event);if(ray.ray.intersectPlane(plane,hitPoint)){const value=model.progressForPoint(hitPoint.x,hitPoint.z);model.setProgress(value);progress.value=String(Math.round(value*100));request();}},{capture:true});
  function end(event){if(!dragging)return;dragging=false;controls.enabled=true;model.setArmLift(lift?1:0);if(renderer.domElement.hasPointerCapture(event.pointerId))renderer.domElement.releasePointerCapture(event.pointerId);request();}
  renderer.domElement.addEventListener('pointerup',end,{capture:true});renderer.domElement.addEventListener('pointercancel',end,{capture:true});
  addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);request();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&frame){cancelAnimationFrame(frame);frame=0;}last=0;if(!document.hidden)request();});
  addEventListener('pagehide',()=>{if(frame)cancelAnimationFrame(frame);controls.dispose();model.dispose();floor.geometry.dispose();floor.material.dispose();env.dispose();renderer.dispose();},{once:true});
  window.turntablePreview={model,renderer,scene,camera,controls,inspect:()=>({ready:true,...model.inspect(),drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,canvas:[renderer.domElement.width,renderer.domElement.height],theme:night?'dark':'light',spinning:spin})};theme();request();
} catch(error) {document.getElementById('error').style.display='block';document.getElementById('error').textContent='3D 预览无法启动：'+error.message;console.error(error);}
</script></html>`;
await fs.writeFile(path.join(out, 'Ripple-RP02-preview.html'), html);
const metadata = {
  title: 'Ripple RP-02 original editable 3D record player', version: 1, generatedAt: new Date().toISOString(), units: 'metres', nominalDeck: { width: .44, depth: .34 },
  fidelity: 'Original concept, approximate dimensions. Not a physical brand replica or manufacturing drawing.',
  artifacts: { glb: { file: 'Ripple-RP02.glb', bytes: glb.length, sha256: hash(glb) }, preview: { file: 'Ripple-RP02-preview.html', bytes: Buffer.byteLength(html), sha256: hash(html), offline: true }, editableSource: { file: 'turntable-3d-model.js', sha256: hash(builder) } },
  validation: { source: model.inspect(), gltfReloadPassed: true, loadedMeshes: meshes, loadedTriangles: triangles, loadedMaterials: loadedMaterials.size, decodedEmbeddedTextures: decodedTextures, texturedMaps: textureMaps.size, boundsMetres: { min: bounds.min.toArray(), max: bounds.max.toArray(), size: size.toArray() }, namedParts },
  previewValidation: 'Structural generation only; browser rendering must be checked separately.'
};
await fs.writeFile(path.join(out, 'model-inspection.json'), JSON.stringify(metadata, null, 2) + '\n');
await fs.copyFile(path.join(threePackage, 'LICENSE'), path.join(out, 'THREE-LICENSE.txt'));
await fs.writeFile(path.join(out, 'README-使用说明.md'), `# Ripple RP—02 原创 3D 唱片播放器\n\n双击 **Ripple-RP02-preview.html**，离线查看模型。拖动旋转、滚轮缩放，可抬起唱臂、拖动落针、切换暖白与暗夜。此文件是模型预览，不播放音乐。\n\n**Ripple-RP02.glb** 是可导入 Blender、Three.js 等工具的可编辑模型；唱片、唱臂、机身、按钮和材质均有独立名称。两张原创程序纹理已经嵌入 GLB。**turntable-3d-model.js** 保留可参数化的原始模型构建代码，需要 Three.js。\n\n采用米制单位；机身约 44 × 34 厘米。原创概念设计，尺寸和细节用于视觉表现，不是实物测绘或制造工程图。\n\n验证：已用 GLTFLoader 重新加载实际导出 GLB，检查 ${meshes} 个可见网格、${Math.round(triangles)} 个三角形、${loadedMaterials.size} 种材质、2 张嵌入 PNG 纹理和模型包围盒。详见 model-inspection.json。浏览器视觉验收另行记录。\n\nThree.js 以 MIT 许可证分发，见 THREE-LICENSE.txt。\n`);
model.dispose();
console.log(JSON.stringify({ output: out, bytes: glb.length, sha256: hash(glb), meshes, triangles, materials: loadedMaterials.size, textures: decodedTextures, bounds: size.toArray(), previewBytes: Buffer.byteLength(html) }, null, 2));
