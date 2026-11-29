'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.27.0',base='artifacts/qa-8.27',artifact=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`;
const bytes=fs.readFileSync(path.join(root,artifact)),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
const runs=['common','small','large'].map(size=>{
  const file=`${base}/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||!r.aurora827||!r.blur825?.pressure||r.creative826?.outputs?.length!==4)throw Error('Incomplete verification '+size);
  if(size==='common'&&!r.studioQueuePan)throw Error('Missing existing studio regression');
  return{size,file,conditions:r.conditions,checks:r.checks.length,package:r.package,aurora:r.aurora827,creative:r.creative826,blur:r.blur825};
});
const log=fs.readFileSync(path.join(root,base,'automated-tests.log'),'utf8');if(!log.includes('QQ_NATIVE_OK')||!log.includes('Aurora cover sampling')||!log.includes('real PNG/project disk round-trip'))throw Error('Automated tests missing');
const groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts.test.split(' && ').length;
const checks=runs.reduce((a,r)=>a+r.checks,0),result={ok:true,version,bytes:bytes.length,sha256,checks,automatedGroups:groups,runs};
fs.writeFileSync(path.join(root,base,'final-summary.json'),JSON.stringify(result,null,2));
const table=runs.map(r=>`| ${r.conditions.join(' × ')} | ${r.checks} | ${r.aurora.performance.p95.toFixed(2)} ms | ${r.aurora.performance.costP95.toFixed(2)} ms | [报告](${r.file}) |`).join('\n');
fs.writeFileSync(path.join(root,'AUDIT-8.27.0.md'),`# Ripple 8.27.0 · 极光歌词舞台验收

2026-10-17。最终 EXE 为 [Windows x64 便携包](${artifact})，${bytes.length.toLocaleString('en-US')} 字节。SHA-256：\`${sha256}\`。

## 已完成

极光舞台、四种可切换配色、封面采样与稳定回退、缓动音乐响应、连续歌词镜头、逐字清晰与高光余辉、暖白和暗夜外观。侧栏直达舞台配色，保留已有空间与歌词出现设置。菜单在播放刷新时保留未变化的按钮和焦点。实现与边界见 [设计记录](docs/ripple-redesign/8.27-极光歌词舞台.md)。

背景由一个约 110 万像素以内的 Canvas 绘制，上限约 30 FPS；歌词镜头使用现有界面调度，不新增音频引擎或自有 RAF。暂停后停止背景连续绘制；换配色完成颜色过渡。减少动态时只绘制静态画面。极光覆盖的全局场景停绘，其他模式仍使用原有偏好。

## 实测

${groups} 组自动测试通过。三个窗口使用同一最终 EXE，启动与重启逐一核对 ${runs[0].package.files} 个运行文件，共 ${checks} 个断言通过，渲染异常为零。

| 窗口 | 断言 | 播放回调间隔 P95 | 舞台回调执行 P95 | 记录 |
|---|---:|---:|---:|---|
${table}

播放采样为 60 FPS 设置下的 2.4 秒本机短测，跨越至少两个歌词行，最多五个歌词节点；背景不另开动画循环。时间数据不是对其他电脑或长时间运行的保证。

检查覆盖原生菜单点击、聚焦节点保留、两种主题与三种材质的布局/按钮命中、连续边界与节点保留、往返定位的文字状态、真实逐词时序与 emoji、颜色中间态、播放/队列保持、暂停/减少动态/自动隐藏控件、空歌词、跨空间停绘、聊天舞台独立、重启保存。旧有拼贴中心模糊与五千曲目压力检查、创作工坊 PNG/工程读写、留白展映也在最终包回归；普通窗口还执行既有聆听/材质/队列检查。

## 边界

- 原生播放使用合成 WAV 和原创测试封面，测试配置独立于用户正常曲库和账号；本次未重新验证真实在线账号登录。
- 真实逐词同步依赖有效时间数据，普通 LRC 仅有入场动画。背景光带维持连续相位，不随进度重启；歌词和镜头可重复定位。
- 棱镜、霓虹等其他新舞台尚未制作；本版交付极光。未新增副歌识别、视频导出或操作系统壁纸服务。
- PNG/工程导出回归走实际文件服务与本地文件，不自动操作 Windows 文件选择器。
- 8.26.0 和旧发布包保留用于回退。

![极光暗夜](${base}/release-common/827-hero-dark.png)

![极光暖白](${base}/release-common/827-hero-light.png)
`);
fs.writeFileSync(path.join(root,'RELEASE-8.27.0.md'),`# Ripple 8.27.0

[下载 Windows x64 便携包](${artifact})。正常退出旧版后启动，原有配置继续保留。

进入歌词舞台 → 设计舞台 → 舞台镜头 → 极光。侧栏“舞台配色”可直接选择跟随封面、青绿与玫紫、落日与海蓝、鸢尾与琥珀。新配置默认极光，已有舞台选择保持原样。

- 彩色流光随音乐慢速能量舒展，歌词在持续镜头中切换，逐字清晰、亮起、退回正文。
- 有效逐词时间驱动真实同步，普通歌词使用入场效果；原有出现方式、镜头节奏与幅度仍可选。
- 暖白与暗夜分别保护正文对比度，歌曲信息和舞台工具随自动隐藏淡出。
- 单个受限 Canvas，共享渲染调度；离开舞台、暂停及减少动态时节约绘制。
- 舞台配色从侧栏直达，播放刷新保持菜单按钮和键盘焦点。

${groups} 组自动测试和最终 EXE 三种窗口共 ${checks} 个断言通过。详细指标、截图及边界见 [验收记录](AUDIT-8.27.0.md)。8.26.0 保留。

SHA-256：\`${sha256}\`
`);
console.log(JSON.stringify({version,bytes:bytes.length,sha256,checks,automatedGroups:groups,runs:runs.map(r=>({size:r.size,checks:r.checks,p95:r.aurora.performance.p95,costP95:r.aurora.performance.costP95}))},null,2));
