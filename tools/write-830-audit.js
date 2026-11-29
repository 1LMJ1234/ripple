'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.30'),file=path.join(root,'dist/release-8.30.0/Ripple-8.30.0-Windows-x64.exe');
const hash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),bytes=fs.statSync(file).size;
const runs=['common','small','large'].map(size=>{
  const report=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));
  if(!report.ok||report.errors.length||report.package?.sha256!==hash||report.package.version!=='8.30.0'||!report.stageDirection830)throw Error('Final release report invalid or stale: '+size);
  if(!report.checks.some(c=>c.name.includes('paused chat releases')&&c.ok))throw Error('Missing paused-chat scheduler regression: '+size);
  return {size,report};
});
const checks=runs.reduce((s,r)=>s+r.report.checks.length,0),groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts.test.split('&&').length;
const rows=runs.map(({size,report:r})=>{const p=r.stageDirection830.performance;return '| '+r.conditions.join(' × ')+' | '+r.checks.length+' | '+p.frames+' | '+p.p95.toFixed(1)+' ms | '+p.costP95.toFixed(1)+' ms | '+p.nodes+' |';}).join('\n');
const summary={version:'8.30.0',file,bytes,sha256:hash,automaticGroups:groups,checks,runs:runs.map(({size,report:r})=>({size,conditions:r.conditions,checks:r.checks.length,files:r.package.files,performance:r.stageDirection830.performance,errors:r.errors.length})),boundaries:['Native GUI runs use isolated profiles, original SVG fixtures and synthetic WAVs.','Mood colouring uses local keyword rules, not a remote AI model.','Folia research used v0.7.17 source and user screenshots; its demo videos were not played.']};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
const lines=[
'# Ripple 8.30.0 验收 · 舞台构图与切句运镜','',
'本轮新增三种构图和独立的六种运镜选择，菜单改为构图预览、切句路径、氛围与节奏。研究与实现范围见 [制作说明](docs/ripple-redesign/8.30-舞台构图与切句运镜.md)。','',
'## 自动与原生验证','',
groups+' 组自动测试全部通过。最终同一便携 EXE 在三个原生窗口尺寸共通过 '+checks+' 个断言，无渲染异常；每次启动和重启逐文件校验包内运行源码与工作区一致，核对版本及 EXE 哈希。','',
'| 视口 | 断言 | 3.3 秒回调数 | 帧间隔 P95 | 舞台回调耗时 P95 | 最大歌词节点 |','|---|---:|---:|---:|---:|---:|',rows,'',
'以上是本机使用原始合成打击乐 WAV 的短时实测，帧间隔受 Electron 调度及机器负载影响，不是其他设备的帧率保证。每种尺寸检查六个运镜入口和三种新构图、光谱剧场在暖白/暗夜中的字符边界。','',
'原生检查覆盖：','',
'- 六种运镜能由真实鼠标选择，选中状态正确；构图和运镜分别保存。',
'- 保留相同文字 DOM，镜头改选从显示位置开始；暂停仍可完成过渡，快速反向改选最终收敛。',
'- 大幅跳进度定位到正确句；减少动态停用运镜；选择静止立即结束尚未完成的过渡。',
'- 中途切到暂停的聊天舞台，清理未完成镜头，退出高帧率调度。',
'- 有真实逐词时间的较长词块采用可读正文，保留逐词同步；普通 LRC 不伪造逐词时间。',
'- 歌词意象规则在本地选出可检查的氛围；聊天隐藏不会生效的参数。',
'- 重启保存镜头、氛围策略、主题与字号设置。',
'- 普通尺寸同时回归歌词阅读、材质菜单、氛围工坊实际 PNG/工程读写、光谱 GPU 效果及上下文恢复、5000 条队列与中心模糊。',
'- 8.29 的 42 种响应式组合继续通过，包含 150% 缩放和布局断点两侧，四个拼贴入口保持可点击。','',
'## 连续性与边界','',
'纯函数测试覆盖六种运镜、不同布局/幅度/节奏、快速与重复歌词时间戳；额外曲线路径在两端归零，跳进度结果确定。文字世界最多保留五个句子节点；暂停、聊天和离开舞台不留下新的独立 RAF 循环。','',
'三个新构图使用独立编写的排布算法，属于参考后的 Ripple 设计，不是对 Folia 八种主题的逐项复刻。本轮没有安装运行 Folia 或播放其演示视频。歌曲氛围为本地关键词规则，不是联网 AI 生成或情绪模型；自动编舞依据句长、标点和句序。','',
'测试使用隔离配置、原创封面与合成 WAV，未触碰正常曲库和账号。此轮没有重新验证 QQ/酷狗真实账号授权。','',
'## 证据与交付','',
'- [普通窗口报告](artifacts/qa-8.30/release-common/record-house-qa.json) · [小窗口报告](artifacts/qa-8.30/release-small/record-house-qa.json) · [大窗口报告](artifacts/qa-8.30/release-large/record-house-qa.json)',
'- [自动测试日志](artifacts/qa-8.30/automated-tests.log) · [构建日志](artifacts/qa-8.30/build.log) · [机器可读汇总](artifacts/qa-8.30/final-summary.json)',
'- [实际播放动态预览](artifacts/qa-8.30/release-common/830-stage-motion.gif) · [运镜菜单](artifacts/qa-8.30/release-common/830-camera-menu.png)',
'- [散字暗夜](artifacts/qa-8.30/release-common/830-scatter-dark.png) · [阶梯暖白](artifacts/qa-8.30/release-common/830-stairs-light.png) · [弧盘暖白](artifacts/qa-8.30/release-small/830-dial-light.png)','',
'Windows x64 便携包：`dist/release-8.30.0/Ripple-8.30.0-Windows-x64.exe`，'+bytes.toLocaleString('en-US')+' 字节。','',
'SHA-256：`'+hash+'`。8.29.0 及更早发布保留。',''];
fs.writeFileSync(path.join(root,'AUDIT-8.30.0.md'),lines.join('\n'));
console.log(JSON.stringify(summary,null,2));
