'use strict';
// Final audit deliberately reads the frozen 8.43 application, never the live workspace package.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {inflateRawSync}=require('node:zlib'),{execFileSync}=require('node:child_process'),asar=require('@electron/asar');
const root=path.resolve(__dirname,'..'),version='8.43.0',base=path.join(root,'artifacts/qa-8.43');
const frozen=path.join(base,'frozen-source'),output=path.join(root,'outputs/ripple-turntable-3d');
const specs=[['release-common','turntable-3d-qa.json'],['release-960','turntable-3d-qa.json'],['release-short','turntable-3d-qa.json'],['navigation-common','navigation-qa.json'],['stage-960','stage-library-qa.json'],['integration-common','integration-qa.json']];
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const relative=file=>path.relative(root,file).replaceAll('\\','/');
function contained(directory,file){const result=path.resolve(directory,file);assert(result.startsWith(path.resolve(directory)+path.sep),'Artifact path stays within its directory: '+file);return result;}
function artifact(directory,item){
  assert(item&&typeof item.file==='string'&&/^[a-f0-9]{64}$/i.test(item.sha256),'Artifact has an expected hash');
  const file=contained(directory,item.file),bytes=fs.readFileSync(file);assert(bytes.length>0,item.file+' is nonempty');
  if(item.bytes!==undefined)assert.equal(bytes.length,item.bytes,item.file+' byte size');
  assert.equal(hash(bytes),item.sha256,item.file+' SHA-256');return{file:relative(file),bytes:bytes.length,sha256:hash(bytes)};
}
function cleanReport(report,label){
  assert.equal(report.ok,true,label+' completed');assert(!report.error,label+' has no top-level failure');
  assert(Array.isArray(report.errors)&&report.errors.length===0,label+' has no renderer errors');
  assert(Array.isArray(report.checks)&&report.checks.length>0,label+' has actual assertions');
  assert(report.checks.every(check=>check.ok===true),label+' has no failed assertions');
}
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes){let value=0xffffffff;for(const byte of bytes)value=crcTable[(value^byte)&255]^(value>>>8);return(value^0xffffffff)>>>0;}
function zipEntries(bytes){
  let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(bytes.readUInt32LE(i)===0x06054b50){end=i;break;}
  assert(end>=0,'ZIP central directory exists');assert.equal(bytes.readUInt16LE(end+4),0,'Single-disk ZIP');assert.equal(bytes.readUInt16LE(end+6),0,'Single-disk ZIP directory');
  const count=bytes.readUInt16LE(end+10),entries=new Map();let cursor=bytes.readUInt32LE(end+16);
  assert(count>0&&count<100,'ZIP entry count is bounded');
  for(let i=0;i<count;i++){
    assert.equal(bytes.readUInt32LE(cursor),0x02014b50,'ZIP central entry');const flags=bytes.readUInt16LE(cursor+8),method=bytes.readUInt16LE(cursor+10),crc=bytes.readUInt32LE(cursor+16);
    const packed=bytes.readUInt32LE(cursor+20),unpacked=bytes.readUInt32LE(cursor+24),nameLength=bytes.readUInt16LE(cursor+28),extra=bytes.readUInt16LE(cursor+30),comment=bytes.readUInt16LE(cursor+32),offset=bytes.readUInt32LE(cursor+42);
    const name=bytes.toString('utf8',cursor+46,cursor+46+nameLength);assert(!(flags&1),'ZIP entry is not encrypted');assert(!entries.has(name),'ZIP names are unique');
    assert.equal(bytes.readUInt32LE(offset),0x04034b50,'ZIP local entry');assert.equal(bytes.readUInt16LE(offset+8),method,'ZIP compression agrees');
    const begin=offset+30+bytes.readUInt16LE(offset+26)+bytes.readUInt16LE(offset+28),compressed=bytes.subarray(begin,begin+packed);
    assert([0,8].includes(method),'Supported ZIP compression');const data=method===8?inflateRawSync(compressed):compressed;
    assert.equal(data.length,unpacked,'ZIP inflated size '+name);assert.equal(crc32(data),crc,'ZIP CRC '+name);entries.set(name,data);cursor+=46+nameLength+extra+comment;
  }
  return entries;
}
function validateGlb(file,inspection){
  const b=fs.readFileSync(file);assert.equal(b.readUInt32LE(0),0x46546c67,'Actual GLB magic');assert.equal(b.readUInt32LE(4),2,'GLB 2.0');assert.equal(b.readUInt32LE(8),b.length,'GLB total length');
  const length=b.readUInt32LE(12);assert.equal(b.readUInt32LE(16),0x4e4f534a,'GLB JSON chunk');const json=JSON.parse(b.toString('utf8',20,20+length));
  const triangles=json.meshes.flatMap(mesh=>mesh.primitives).reduce((sum,p)=>{assert(p.mode===undefined||p.mode===4,'GLB uses triangles');return sum+json.accessors[p.indices===undefined?p.attributes.POSITION:p.indices].count/3;},0);
  assert.equal(json.meshes.length,inspection.validation.loadedMeshes,'Actual GLB mesh count');assert.equal(triangles,inspection.validation.loadedTriangles,'Actual GLB triangles');
  assert.equal(json.materials.length,inspection.validation.loadedMaterials,'Actual GLB materials');assert.equal(json.images.length,inspection.validation.decodedEmbeddedTextures,'Actual embedded textures');
  assert(json.images.every(image=>Number.isInteger(image.bufferView)&&image.mimeType==='image/png'),'GLB textures are embedded PNGs');
  assert(inspection.validation.gltfReloadPassed===true,'Export was reloaded using GLTFLoader');
  return{meshes:json.meshes.length,triangles,materials:json.materials.length,embeddedTextures:json.images.length,nodes:json.nodes.length};
}
function exeVersion(file){
  assert.equal(process.platform,'win32','Final Windows PE metadata is inspected on Windows');
  const escaped=file.replaceAll("'","''"),command="$v=(Get-Item -LiteralPath '"+escaped+"').VersionInfo;[pscustomobject]@{fileVersion=$v.FileVersion;productVersion=$v.ProductVersion}|ConvertTo-Json -Compress";
  const meta=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true}).trim());
  for(const key of ['fileVersion','productVersion'])assert(/^8\.43\.0(?:[. +\-]|$)/.test(meta[key]),'Final EXE '+key+' is 8.43.0');return meta;
}
function main(){
  const manifestPath=path.join(frozen,'.ripple-build-isolation.json'),manifest=read(manifestPath),pkg=read(path.join(frozen,'package.json'));
  assert.equal(manifest.version,version);assert.equal(pkg.version,version);assert.equal(manifest.baselineVersion,'8.42.4');
  assert.equal(hash(fs.readFileSync(path.join(frozen,'package.json'))),manifest.packageSha256,'Frozen application package matches its manifest');
  assert(Array.isArray(manifest.runtimeFiles)&&manifest.runtimeFiles.length>100,'Frozen source has a complete runtime manifest');
  const listed=new Set();for(const item of manifest.runtimeFiles){assert(!listed.has(item.file),'No duplicate runtime paths');listed.add(item.file);artifact(frozen,item);}
  const visit=directory=>fs.readdirSync(directory,{withFileTypes:true}).flatMap(e=>{const f=path.join(directory,e.name),r=path.relative(frozen,f).replaceAll('\\','/');return r.startsWith('src/services/music/test/')?[]:e.isDirectory()?visit(f):[r];});
  assert.deepEqual([...listed].sort(),visit(path.join(frozen,'src')).sort(),'Manifest covers every frozen runtime file');
  const exe=path.join(root,'dist/release-'+version+'/Ripple-'+version+'-Windows-x64.exe'),exeBytes=fs.readFileSync(exe),exeHash=hash(exeBytes),pe=exeVersion(exe);
  const archive=path.join(root,'dist/release-'+version+'/win-unpacked/resources/app.asar');
  const packaged=JSON.parse(asar.extractFile(archive,'package.json'));assert.equal(packaged.version,version,'Packaged application version');assert.equal(packaged.main,pkg.main,'Packaged entrypoint');
  for(const item of manifest.runtimeFiles)assert.equal(hash(asar.extractFile(archive,path.normalize(item.file))),item.sha256,'Final ASAR matches frozen '+item.file);
  const reports=specs.map(([directory,file])=>{
    const absolute=path.join(base,directory,file),r=read(absolute);cleanReport(r,directory);assert.equal(r.package?.version,version,directory+' package version');assert.equal(r.package?.sha256,exeHash,directory+' tested this exact EXE');assert.equal(r.package?.files,manifest.runtimeFiles.length,directory+' checked all runtime files');
    const integrity=r.checks.filter(c=>c.name.startsWith('Packaged source matches ')).length,policy=r.checks.filter(c=>c.name==='Final package has no removed provider').length;
    assert(integrity>=manifest.runtimeFiles.length*2,directory+' validates runtime bytes at boot and restart');
    return{directory,file:relative(absolute),sha256:hash(fs.readFileSync(absolute)),conditions:r.conditions,totalAssertions:r.checks.length,sourceIntegrityAssertions:integrity,packagePolicyAssertions:policy,behaviorAssertions:r.checks.length-integrity-policy,frames:r.turntableFrames?{samples:45,p95Ms:r.turntableFrames.p95Ms,maxMs:r.turntableFrames.maxMs,kind:'requestAnimationFrame interval, local observation'}:null,screenshots:r.screenshots||[],boundaries:r.boundaries||[]};
  });
  const inspection=read(path.join(output,'model-inspection.json')),preview=read(path.join(output,'preview-native-qa.json')),zip=read(path.join(output,'archive-inspection.json'));
  const model=artifact(output,inspection.artifacts.glb),offline=artifact(output,inspection.artifacts.preview),source=artifact(output,inspection.artifacts.editableSource);
  assert.equal(source.sha256,hash(fs.readFileSync(path.join(frozen,'src/turntable-3d-model.js'))),'Editable deliverable uses the same frozen model builder');
  assert.equal(inspection.artifacts.preview.offline,true,'HTML is self-contained');cleanReport(preview,'Offline native preview');assert.equal(preview.checks.length,8,'Eight actual native preview assertions');
  assert.equal(inspection.previewValidation.passed,true);assert.equal(inspection.previewValidation.passedChecks,8);assert.equal(inspection.previewValidation.rendererExceptions,0);assert.equal(inspection.previewValidation.previewSha256,offline.sha256,'Native preview report is bound to this HTML');
  const glb=validateGlb(path.join(output,inspection.artifacts.glb.file),inspection);
  assert.equal(zip.ok,true,'Archive inspection passed');const archiveArtifact=artifact(output,{file:zip.archive,bytes:zip.bytes,sha256:zip.sha256}),entries=zipEntries(fs.readFileSync(path.join(output,zip.archive)));
  assert.equal(entries.size,zip.entryCount,'Actual ZIP count');assert.equal(zip.verifiedEntries.length,entries.size,'Every ZIP entry has expected hashes');
  for(const item of zip.verifiedEntries){assert.equal(item.matchesDisk,true,'Recorded ZIP disk match');artifact(output,item);assert(entries.has(item.file),'Expected ZIP file '+item.file);assert.equal(hash(entries.get(item.file)),item.sha256,'Actual ZIP entry matches disk '+item.file);}
  const counts=reports.reduce((a,r)=>({total:a.total+r.totalAssertions,behavior:a.behavior+r.behaviorAssertions,sourceIntegrity:a.sourceIntegrity+r.sourceIntegrityAssertions,packagePolicy:a.packagePolicy+r.packagePolicyAssertions}),{total:0,behavior:0,sourceIntegrity:0,packagePolicy:0});
  const result={ok:true,version,createdAt:new Date().toISOString(),exe:{file:relative(exe),bytes:exeBytes.length,sha256:exeHash,...pe},frozen:{manifest:relative(manifestPath),manifestSha256:hash(fs.readFileSync(manifestPath)),files:manifest.runtimeFiles.length,packageSha256:manifest.packageSha256,baselineVersion:manifest.baselineVersion,baselineIntegrityVerified:manifest.baselineIntegrityVerified},asar:{file:relative(archive),sha256:hash(fs.readFileSync(archive)),verifiedRuntimeFiles:manifest.runtimeFiles.length},counts,reports,model:{...model,...glb,reloadPassed:true},offline:{...offline,nativeChecks:preview.checks.length,rendererErrors:preview.errors.length},editableSource:source,zip:{...archiveArtifact,verifiedEntries:entries.size},boundaries:['Native QA used isolated profiles, synthetic local WAV audio, original cover/lyric fixtures and controlled service responses.','No physical mobile network, sound device insertion, platform login or all online sources were verified.','45-frame rAF observations describe this machine and session; they are not a guaranteed fixed frame rate or GPU timing.','GLB is an original approximate visual concept, not measurement-grade manufacturing geometry.','GLB was reloaded with GLTFLoader; no manual Blender opening was performed.','Standalone HTML previews geometry and animation; actual music playback belongs to the Ripple EXE.']};
  fs.writeFileSync(path.join(base,'release-audit.json'),JSON.stringify(result,null,2)+'\n');
  const rows=reports.map(r=>`| ${r.directory} | ${r.conditions.join(' × ')} | ${r.behaviorAssertions} | ${r.sourceIntegrityAssertions} | ${r.packagePolicyAssertions} |`).join('\n');
  const frames=reports.filter(r=>r.frames).map(r=>`- ${r.conditions.join(' × ')}：45 帧 requestAnimationFrame 间隔的 P95 ${r.frames.p95Ms.toFixed(1)} ms，最大 ${r.frames.maxMs.toFixed(1)} ms。`).join('\n');
  const doc=`# Ripple ${version} · 3D 唱机验证报告\n\n已验证最终 EXE、冻结应用源码、可编辑 GLB、离线预览及完整 ZIP 的实际文件。此报告只描述本轮已执行的检查。\n\n## 软件版本与一致性\n\n- Windows x64 EXE：${exeBytes.length.toLocaleString('en-US')} 字节。文件与产品版本均为 ${version}。\n- SHA-256：\`${exeHash}\`。\n- 独立冻结的 ${version} 应用以用户提供的 ${manifest.baselineVersion} 为基线；不使用工作区后续版本的 package.json。\n- 最终 ASAR 的 ${manifest.runtimeFiles.length} 个运行文件逐个匹配冻结清单；六份原生报告分别在启动与重启时复核全部运行文件，并绑定同一 EXE 哈希。\n\n## 原生回归统计\n\n共 ${counts.behavior} 项交互及运行断言、${counts.sourceIntegrity} 项源码哈希断言、${counts.packagePolicy} 项包内容断言；总计 ${counts.total} 项。源码哈希数量没有当成功能数量。六份报告全部完成，断言均通过，记录的渲染异常为零。\n\n| 报告 | 窗口 | 交互及运行 | 源码哈希 | 包内容 |\n| --- | --- | ---: | ---: | ---: |\n${rows}\n\n覆盖实际本地播放的 3D 唱片、封面纹理、三种视角、鼠标旋转缩放、实体播放/切歌控制、拖针与键盘定位、主题和减少动态设置、换片过渡、模式退出、上下文丢失恢复，以及导航、歌词舞台、迷你窗、桌面歌词和 HTTP 遥控回归。各项行为以对应 JSON 断言为准；未把合成输入当成真实在线账号测试。\n\n## 模型与离线文件\n\n- GLB 实际结构：${glb.meshes} 个可见网格、${glb.triangles.toLocaleString('en-US')} 个三角形、${glb.materials} 种材质、${glb.embeddedTextures} 张嵌入 PNG 纹理。已用 GLTFLoader 重新读取导出文件。\n- 模型约 44 × 34 cm，采用米制单位；可编辑机身、唱片、唱臂、按钮和材质。交互命中用的透明网格不导出到 GLB。\n- 离线 HTML 完成 8 项原生检查：真实 WebGL 初始化、唱片旋转、抬臂、针位滑块、旋转视角、明暗主题、独立预览边界和渲染异常。\n- ZIP 实际解压校验 ${entries.size} 项文件的长度、CRC 和 SHA-256，均与磁盘版本一致。\n- GLB SHA-256：\`${model.sha256}\`。\n- HTML SHA-256：\`${offline.sha256}\`。\n- ZIP SHA-256：\`${archiveArtifact.sha256}\`。\n\n## 流畅度观测与边界\n\n${frames}\n\n这些是本机单次原生会话的帧间隔采样，不是所有硬件固定 60 FPS 的承诺，也不是完整 GPU 耗时。测试使用隔离配置、合成 WAV、原创歌词/封面及受控服务数据，未改动日常配置和音乐库。实体手机网络、声卡插拔、平台登录及全部在线音源未实测。\n\n模型为原创概念，尺寸用于视觉表现，不是实物测绘或制造图。GLB 已通过加载器复读；未在 Blender 中人工打开验收。离线 HTML 不播放音频，实际听歌由 Ripple EXE 提供。旧版保留；退出旧版后再运行新版。\n\n机器可读报告：\`artifacts/qa-8.43/release-audit.json\`。\n`;
  fs.writeFileSync(path.join(output,'Ripple-8.43.0-验证报告.md'),doc);
  fs.writeFileSync(path.join(output,'Ripple-8.43.0-唱机使用说明.md'),`# Ripple ${version} · 3D 唱机\n\n先正常退出旧版，再运行 Ripple-${version}-Windows-x64.exe。在“正在播放”页面打开“音乐空间 → 唱片室”。从唱片架选择曲目或拖到唱盘，音乐仍由原播放器播放。\n\n- “立体 / 俯瞰 / 低角度”切换镜头；拖动空白处旋转，滚轮缩放。\n- 唱机上的电源 / 播放按钮控制播放暂停，前后按钮切歌；拖动音量旋钮上下调音量，点击静音。\n- 拖动唱针预览位置，松手定位；唱针聚焦后可用左右键微调，Home / End 定位到首尾，Esc 取消预览。\n- 控制台保留真实播放器的按键和键盘入口；WebGL 不可用时回退平面唱机。\n- 33 / 45 是模型装饰，当前唱片按 33⅓ RPM 视觉速度旋转，不会改变音频速度或音高。\n\n独立模型包：双击 Ripple-RP02-preview.html 可以离线浏览 3D 模型并切换主题、旋转和抬针；此 HTML 不播放音乐。Ripple-RP02.glb 可导入支持 glTF 的 3D 工具，turntable-3d-model.js 是原始参数化构建源码。模型以米为单位，机身约 44 × 34 cm，为原创视觉概念。\n\n检查结论和限制见 Ripple-8.43.0-验证报告.md。\n`);
  console.log(JSON.stringify({ok:true,version,bytes:exeBytes.length,sha256:exeHash,counts,nativePreviewChecks:preview.checks.length,zipEntries:entries.size,report:relative(path.join(base,'release-audit.json'))}));return result;
}
if(require.main===module){try{main();}catch(error){fs.mkdirSync(base,{recursive:true});fs.writeFileSync(path.join(base,'release-audit.json'),JSON.stringify({ok:false,version,createdAt:new Date().toISOString(),error:error.stack},null,2)+'\n');console.error(error.stack);process.exitCode=1;}}
module.exports={main,zipEntries,validateGlb,cleanReport};
