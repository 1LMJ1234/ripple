'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.22.0',base=path.join(root,'artifacts/qa-8.22');
const relativeExe=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`,exe=path.join(root,relativeExe),bytes=fs.statSync(exe).size,sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const runs=['common','small','large'].map(size=>{
  const relative=`artifacts/qa-8.22/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,relative),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||!r.studioSheetPan||r.stage821?.length!==16||r.transport822?.length!==6||!r.cameraPerformance822)throw Error('Final EXE regression incomplete: '+size);
  if(size==='common'&&!r.checks.some(c=>c.ok&&c.name.startsWith('Needle previews a mechanically valid target')))throw Error('Full mechanical regression is missing');
  return {size,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,package:r.package,queue:r.studioQueuePan,library:r.studioLibraryPan,sheet:r.studioSheetPan,camera:r.cameraPerformance822,transport:r.transport822,animations:r.studioHandoffs,materials:r.materialInventory.length,buttons:r.buttonInventory.reduce((n,g)=>n+g.buttons.length,0),report:relative};
});
const testLog=fs.readFileSync(path.join(base,'automated-tests-final.log'),'utf8');
if(!testLog.includes('QQ_NATIVE_OK')||!testLog.includes('Continuous lyric-camera boundaries'))throw Error('Unit log incomplete');
const summary={ok:true,version,bytes,sha256,checks:runs.reduce((n,r)=>n+r.checks,0),automatedGroups:23,runs,boundaries:['Isolated profiles, synthetic WAV, original SVG covers and fixture lyrics.','Local short RAF sampling is not sustained GPU FPS or a Folia benchmark.','No private account authorization or remote member stream revalidation.']};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
const rows=runs.map(r=>`| ${r.size} | ${r.conditions.join(' × ')} | ${r.checks} | ${r.errors} | [报告](${r.report}) |`).join('\n');
const perf=runs.flatMap(r=>[['队列',r.queue],['本地曲库',r.library],['本地歌单',r.sheet]].map(([name,p])=>`| ${r.size} · ${name} | ${p.entries} | ${p.nodes} | ${p.reads} | ${p.frames} | ${p.p95.toFixed(2)} ms |`)).join('\n');
const cameras=runs.map(r=>`| ${r.size} | ${r.camera.stageCount} | ${r.camera.stageP95.toFixed(2)} ms | ${r.camera.count} | ${r.camera.p95.toFixed(2)} ms | ${r.camera.jump.toFixed(2)} px | ${r.camera.indices.join(', ')} |`).join('\n');
const audit=`# Ripple ${version} 交付与功能审计

2026-10-11。所有最终窗口测试针对下面同一个 EXE。测试使用隔离配置、合成 WAV、原创 SVG 封面和测试歌词，未操作用户的正常 Ripple 进程、私人曲库或账号。

## 交付

[Windows EXE](${relativeExe})，${bytes.toLocaleString('en-US')} 字节。

SHA-256：\`${sha256}\`

保留 8.21.0 历史包与审计。依赖未升级；沿用未签名便携包配置。

## 本轮结果

- 标准播放栏以内容面板为基准居中，移除两条旧版强制覆盖位移的规则；进度、总时长及所有可见控制在三种窗口中均未越界。小窗口操作分两行，唱片室保留竖栏和机身控制。
- 舞台由重复重置主句改为持久歌词场景，最多五个相邻节点；相机跨句界连续插值，真实逐词焦点同步混合。前奏不显示未来主句，暂停不漂移，回拖重现构图。歌词动画遵守用户设定的帧率上限，取消场景关闭时固定 30 帧的旧限制。
- 设计舞台、全部歌词、离开移到右上独立组；小窗口保留图标与真实命中区域。封面/名字改为小卡片，隐藏控制后移到左下角。舞台打开阅读，关闭阅读返回原舞台。
- 聊天删除底部“旋律正在继续 / 歌词演出”栏，扩大消息区与气泡，隐藏普通镜头背景，保留发送、送达和头像。两主题均验证没有旧文本叠加。
- 沉浸“选一张唱片”移到模式导航旁，避开歌词与设置按钮；深色动态场景使用局部浅色字幕，修复暖白主题下的低对比度。
- 拼贴新增直接可见的选歌去向：留在拼贴、标准、沉浸、歌词舞台、歌词阅读、唱片室。六种去向均通过原生封面选择和播放验证；共享封面过渡优先采用所选物理实例。
- 保留紧贴无框封面、裁剪和惯性；扩大悬停吸附保留范围，按视口限制放大。移除旧摆动相机、旧舞台 CSS 区块和聊天栏的更新/样式。

参考源码、实现映射及未实现范围见 [研究与任务排序](docs/ripple-redesign/Folia-8.22-连续镜头与交互修复.md)。本轮未运行 Folia 或逐帧观看抖音视频，没有移植其完整 Sonnet/Pixi 引擎。

## 最终 EXE 检查

| 窗口 | 尺寸 | 通过断言 | 渲染异常 | 原始记录 |
|---|---|---:|---:|---|
${rows}

合计 ${summary.checks} 条原生断言。每次启动及重启校验实际包内 ${runs[0].package.files} 个源码/资源文件与工作区 SHA-256；三个报告的 EXE 哈希和版本一致。

常规窗口含完整唱针拖动、预览、提交、取消、换片及播放回归；全部窗口含两主题、三材质、菜单命中与按键归属、八种舞台、歌词滚动、六空间播放栏、六个选歌去向和快速切换收敛检查。按钮清单覆盖各次测试中可见控件，没有逐一调用所有外部账号操作。

23 组自动测试通过：[日志](artifacts/qa-8.22/automated-tests-final.log)。[构建日志](artifacts/qa-8.22/build-final.log)。[机器可读汇总](artifacts/qa-8.22/final-summary.json)。

## 5000 条目原生拖动

| 窗口 / 页面 | 条目 | 可见节点 | 封面边界读取 | rAF 样本 | 间隔 P95 |
|---|---:|---:|---:|---:|---:|
${perf}

真实鼠标事件验证拖动确实移动相机、惯性收敛。数据为本机短时 rAF 间隔，不等同屏幕呈现 FPS、长期性能、网络图片解码或不同 GPU 的表现。

## 连续舞台播放样本

| 窗口 | 实际舞台更新 | 舞台间隔 P95 | rAF 样本 | rAF 间隔 P95 | 最大相机位移 | 经过句索引 |
|---|---:|---:|---:|---:|---:|---|
${cameras}

以真实本地音频播放跨歌词边界取样，检查时将帧率上限设为 60。实际舞台更新计数来自渲染入口，rAF 样本另行记录；两者都不等同 GPU 实际呈现帧数。另以暂停、回拖、真实逐词时间和重复时间戳检查连续性。共享封面动画在五个目的地实际处于运行态；快速打断后无残留快照，原音频实例保持。

## 截图

- [标准播放栏](artifacts/qa-8.22/release-large/822-transport-standard.png)
- [小窗口播放栏](artifacts/qa-8.22/release-small/822-transport-standard.png)
- [舞台换句](artifacts/qa-8.22/release-common/822-camera-handoff.png)
- [放大聊天](artifacts/qa-8.22/release-large/822-dark-chat.png)
- [沉浸按钮与字幕](artifacts/qa-8.22/release-large/822-light-immersive.png)
- [拼贴](artifacts/qa-8.22/release-common/821-seamless-queue.png)

## 验证边界

没有重新验证私人 QQ/网易云授权、会员全曲、远端网络可用性或持续长时间播放。参考研究与测试不构成全部动画在任何设备绝不掉帧的保证。测试使用新 EXE；用户仍运行旧 EXE 时，界面不会自动更新，需退出旧进程后打开新版。
`;
fs.writeFileSync(path.join(root,`AUDIT-${version}.md`),audit);
fs.writeFileSync(path.join(root,`RELEASE-${version}.md`),`# Ripple ${version}\n\n[Windows 便携版](${relativeExe})\n\n本版修复标准播放栏越界、沉浸选歌按钮冲突和暖白场景字幕对比度；重做持续歌词镜头，整理舞台操作及封面位置，删除聊天底部条并放大消息区。拼贴可选择播放后前往六种空间。\n\n请退出旧 Ripple 后打开本版。保留此前历史版本。\n\n${bytes.toLocaleString('en-US')} 字节；SHA-256：\`${sha256}\`。\n\n23 组自动测试、三个窗口共 ${summary.checks} 条原生断言通过，渲染异常为 0。[详细审计](AUDIT-${version}.md)。本机短时采样不能保证任意设备绝不掉帧；私人账号及远端会员音源本轮未重新验证。\n`);
console.log(JSON.stringify({ok:true,version,bytes,sha256,checks:summary.checks}));
