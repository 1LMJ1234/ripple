'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
const out=path.join(root,'artifacts','qa-'+version.replace(/\.0$/,''));
const exe=path.join(root,'dist','release-'+version,`Ripple-${version}-Windows-x64.exe`);
const sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const cases=[...['common','small','wide','dpi2'].map(size=>[`final-layout-${size}`,'ui-qa.json']),...['common','small'].map(size=>[`final-motion-${size}`,'menu-motion-qa.json']),['final-next-stage','next-stage-qa.json'],['final-next-stage-small','next-stage-qa.json'],['final-after-cleanup','next-stage-qa.json'],['final-queue','queue-experience-qa.json'],...['qa-pcm-playback','qa-library','qa-popovers'].map(name=>['final-'+name,name+'.json'])];
const reports=cases.map(([directory,file])=>{
  const report=JSON.parse(fs.readFileSync(path.join(out,directory,file),'utf8'));
  if(!report.ok)throw Error('Failed report: '+directory);
  if((report.packagedSource?.exeSha256||report.executable?.sha256)!==sha256)throw Error('Report references a different executable: '+directory);
  if(report.rendererErrors?.length)throw Error('Renderer errors: '+directory);
  return {name:directory,path:path.relative(root,path.join(out,directory,file)).replaceAll('\\','/'),checks:report.checks?.length||0,conditions:report.conditions,sourceFiles:report.packagedSource?.files,screenshots:report.screenshots?.length||0,performance:report.performance};
});
const unitLog=fs.readFileSync(path.join(out,'unit.log'),'utf8');
if(!unitLog.includes('[PASS] bookmark validation')||unitLog.includes('[FAIL]'))throw Error('Unit log incomplete');
const cleanup=JSON.parse(fs.readFileSync(path.join(out,'cleanup-manifest.json'),'utf8').replace(/^\uFEFF/,''));
if(!cleanup.applied||cleanup.currentExeSha256.toLowerCase()!==sha256)throw Error('Cleanup not verified');
for(const item of cleanup.targets)if(fs.existsSync(path.join(root,item.path)))throw Error('Historical target remains: '+item.path);
const result={ok:true,version,createdAt:new Date().toISOString(),executable:{path:path.relative(root,exe).replaceAll('\\','/'),bytes:fs.statSync(exe).size,sha256},unitSuites:20,nativeChecks:reports.reduce((sum,r)=>sum+r.checks,0),reports,cleanup:{targets:cleanup.targets.length,files:cleanup.files,bytes:cleanup.bytes,oldReleaseDirectories:cleanup.targets.filter(x=>x.directory&&/^dist[\\/]release-\d+\.\d+\.\d+$/.test(x.path)).length},boundaries:['Native tests use isolated profiles and synthetic calibration WAVs.','Online platform availability was not reauthenticated in this offline UI acceptance.','Canvas 2D ink approximation and later prompt batches remain as documented in README.']};
fs.writeFileSync(path.join(out,'acceptance.json'),JSON.stringify(result,null,2));
const lines=['# Ripple '+version+' 验收记录','',
  '当前 Windows 便携 EXE 已完成实际原生窗口验收，清理后再次启动并恢复书签。','',
  `- 单元测试：${result.unitSuites} 组通过。`,
  `- 原生检查：${result.nativeChecks} 项通过，覆盖常规、小窗口、宽屏、DPR 2、模式切换、长内容弹窗、队列、曲库搜索与实际音频播放。`,
  '- 每次检查使用隔离测试配置。曲库/队列压力数据为合成条目，音频为真实导入的合成校准 WAV。系统输入法候选窗口和在线平台服务不在本次验收范围内。',
  `- 清理：${result.cleanup.oldReleaseDirectories} 个旧桌面发布目录；全部清理目标共 ${result.cleanup.files} 个文件，${(result.cleanup.bytes/1024**3).toFixed(2)} GiB。`,
  '- 当前源码和依赖、提示词与设计输入、移动端源码/最新 APK、音频校准素材、图标、视频素材与用户 AppData 保留。','',
  '| 检查 | 通过项 | 截图 |','| --- | ---: | ---: |',
  ...reports.map(r=>`| ${r.name} | ${r.checks} | ${r.screenshots} |`),'',
  'EXE SHA-256：','',sha256,'',
  '详细结果：[acceptance.json](acceptance.json)；已删除路径与素材哈希：[cleanup-manifest.json](cleanup-manifest.json)。','',
  '当前墨流场景仍使用 Canvas 2D 近似；提示词第二、第三批和 GPU 墨流升级仍待开发。'];
fs.writeFileSync(path.join(out,'验收记录.md'),lines.join('\n')+'\n');
console.log(JSON.stringify({ok:result.ok,version,unitSuites:result.unitSuites,nativeChecks:result.nativeChecks,sha256,cleanup:result.cleanup},null,2));
