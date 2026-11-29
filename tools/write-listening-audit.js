'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.19'),exe=path.join(root,'dist/release-8.19.0/Ripple-8.19.0-Windows-x64.exe');
const hash=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),bytes=fs.statSync(exe).size;
const runs=['common','small','large'].map(size=>{
 const r=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));
 if(!r.ok||r.checks.some(c=>!c.ok)||r.errors.length||r.package?.sha256!==hash||r.package.version!=='8.19.0'||r.package.files!==109)throw Error('Final package verification incomplete: '+size);
 return{size,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,scope:size==='small'?'完整原生回归':'布局与交互回归、资源校验及重启',package:r.package,spatialPan:r.spatialPan,queueStress:r.queueStress,screenshots:r.screenshots,report:'artifacts/qa-8.19/release-'+size+'/record-house-qa.json'};
});
const total=runs.reduce((n,r)=>n+r.checks,0),summary={ok:true,version:'8.19.0',bytes,sha256:hash,checks:total,automatedGroups:22,runs,boundaries:['Local audio and covers are synthetic/original QA fixtures.','Only the final small-window run includes the full physical needle and jacket suite; common and large rerun presentation, real playback, menus, keyboard, camera transitions, 5000-entry native dragging, restart and all packaged resources after a CSS change scoped below 1000px.','The earlier full common suite passed before the final compact-shelf CSS adjustment. Its record is preserved as full-common-before-shelf.json.','No real private platform account authorization or cross-GPU sustained benchmark.']};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
const rows=runs.map(r=>`| ${r.conditions.join('×')} | ${r.checks} 项通过 | ${r.scope} | 0 | [原生记录](${r.report}) |`).join('\n');
const perf=runs.map(r=>`| ${r.size} | ${r.spatialPan.nodes} | ${r.spatialPan.frames} | ${r.spatialPan.p95FrameMs.toFixed(1)} ms | ${r.spatialPan.reads} |`).join('\n');
const doc=`# Ripple 8.19.0 功能与界面审计

本轮完成歌词舞台／阅读分离、全窗口拼贴、悬停吸附、拖动和连续切换、唱片架与机身控件、竖向播放栏、菜单与玻璃材质，以及用户追加的封面圆角和位置下移。实际交付：[Windows x64 便携 EXE](dist/release-8.19.0/Ripple-8.19.0-Windows-x64.exe)。这是本轮功能回归与界面检查，验证边界见下文。

## 最终交付与验证范围

日期：2026-10-11。版本：8.19.0。大小：${bytes.toLocaleString('en-US')} 字节。SHA-256：

\`\`\`text
${hash}
\`\`\`

| 实际窗口 | 通过断言 | 本次范围 | 渲染异常 | 证据 |
|---|---|---|---|---|
${rows}

最终 EXE 三轮共 ${total} 项通过断言，均核对同一个 SHA-256。每轮启动及重启都逐一比较包内的 109 个源码／资源文件与当前工作目录。[汇总 JSON](artifacts/qa-8.19/final-summary.json)。

常规窗口此前完成完整回归：[完整记录](artifacts/qa-8.19/full-common-before-shelf.json)。最终调整仅为小于 1000px 的唱片架标题布局；随后重新构建，小窗口重新运行完整回归，常规和大窗口针对交互、布局、播放、菜单、过渡、5000 条队列、包内资源及重启做回归。最终三轮没有重新运行三套完全相同的完整机械唱针用例，不能把此前包的校验值当作最终 EXE 的校验值。开发期间的失败和中间截图保留，最终应以本表列出的报告和其中截图清单为准。

22 组自动化测试通过：[日志](artifacts/qa-8.19/automated-tests-final.log)，涵盖媒体处理、搜索、导入／匹配取消、账号隔离、音效、动态场景、队列、UI 动效、唱针几何与 QQ 授权竞争。构建成功：[日志](artifacts/qa-8.19/build-final.log)。依赖版本未变；EXE 沿用未数字签名的项目配置。

## 已验证的交互

- 拼贴占满标题栏下的实际窗口；侧栏不拦截指针，沉浸歌词不残留在墙上。真实封面填满卡片，悬停停留放大，指针轻微抖动保留选中卡，邻居坐标不变。拖动不误播放，键盘可浏览／播放和取消。
- 拼贴 → 舞台 → 原视图，拼贴 → 沉浸 → 选歌拼贴，以及阅读返回选歌和关闭返回均通过。检查了原生 Chromium 实际运行的封面过渡动画，记录了封面的起止矩阵／尺寸和 700ms 动画，而非只检查最终模式。快速打断收敛到最后选择，无残留封面快照。
- 独立舞台使用真实播放行；长句不丢失，能滚动查看。阅读、诗页、演出有不同字体、对齐和字号。歌词页封套与沉浸主封面下移并采用圆角。浅／深主题有实际截图。
- 唱机上的按钮和音量控制保持原 ID 与事件，无重复控件；按钮真实播放／暂停，滑杆改变共享音量；离开唱机后控件回到原播放栏。右侧竖栏不覆盖机身。取片、放片、同片换曲、跨片换片、拖放、唱针提交／取消和未知时长检查在最终小窗口完整套件通过。
- 小窗口封套标题保持水平短行，完整名称仍有无障碍标签；曲目预览内部独立滚动。二三级菜单通过真实指针打开、选择与关闭。液体玻璃／毛玻璃计算样式不同。
- 沉浸自动隐藏后，键盘音量和切歌不唤出菜单／播放栏；指针移动仍能唤出。正常播放引擎与媒体位置在空间切换中保持。
- 本地曲库、在线结果、我的歌单与歌单内曲目保留列表、封面网格及拼贴。环境层使用原绘制预算，阅读页也保留粒子且不拦截点击。

## 5000 条合成队列

| 窗口 | 拖动后可见节点 | 帧间隔样本 | 帧间隔 P95 | 拖动时海报边界测量 |
|---|---|---|---|---|
${perf}

真实鼠标输入触发拖动与惯性，验证 5000 条队列、歌曲未被切换、惯性结束后镜头 RAF 释放，拖动期间海报边界测量为 0。另有静止队列的可见节点检查，均不超过 100 个。帧间隔是本机短时 requestAnimationFrame 采样，不是持续渲染帧率或 GPU 基准；测试使用合成 WAV、原创 SVG 封面，不能据此保证真实大曲库、其他 GPU 或图片解码负载下的表现。

## 截图与参考

- [最终小窗口唱片室](artifacts/qa-8.19/release-small/spatial-record-room.png)
- [最终小窗口歌词阅读](artifacts/qa-8.19/release-small/spatial-reading-reading.png)
- [最终大窗口完整海报墙](artifacts/qa-8.19/release-large/spatial-wall-populated.png)
- [最终原生封面交接中间帧](artifacts/qa-8.19/release-common/spatial-cover-handoff.png)

研读固定版本 [Folia v0.7.17](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17) 的 Lattice、Bravais 和 Sonnet 源码。[源码研究与实现对应](docs/ripple-redesign/Folia-8.19-源码研究与实现.md)。本轮没有安装运行 Folia，不声称复制它的完整摄影机、语义排版、翻牌、所有视觉效果或性能。

## 保留的边界

普通 LRC 不提供词级时间，装饰字素入场不冒充真实逐词跟唱。完整 TTML／QRC／YRC 解析、同曲重复队列实例、QQ 大歌单完整分页和之前的 GPU 墨流升级仍未完成。

QQ 微信扫码通道沿用 8.18.0；本轮验证 IPC／界面和已有自动化会话隔离，未用真实私人账号完成授权、会员流或私人歌单验证。也没有重新进行真实酷狗账号验证或新的生产依赖安全审计。搜索可用、网页会话已保存或二维码已生成都不能代替私人账号授权成功。

应用测试使用独立配置，不修改正常应用的曲库／账号，也不修改或删除原音乐文件。原始提示词、源码、8.18.0 回退包与历史验收记录保留。本次不包含旧产物删除。
`;
fs.writeFileSync(path.join(root,'AUDIT-8.19.0.md'),doc);console.log(JSON.stringify({ok:true,bytes,sha256:hash,checks:total,runs:runs.map(r=>({size:r.size,checks:r.checks}))}));
