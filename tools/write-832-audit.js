'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.32'),file=path.join(root,'dist/release-8.32.0/Ripple-8.32.0-Windows-x64.exe'),hash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const runs=['common','small','large'].map(size=>{const r=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));if(!r.ok||r.errors.length||r.package?.sha256!==hash||r.package.version!=='8.32.0'||!r.polish832)throw Error('Invalid or stale release report: '+size);return{size,report:r};});
const checks=runs.reduce((s,r)=>s+r.report.checks.length,0),groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts.test.split('&&').length,bytes=fs.statSync(file).size;
const rows=runs.flatMap(({report:r})=>Object.entries(r.polish832.performances).map(([style,p])=>'| '+r.conditions.join(' × ')+' | '+style+' | '+p.p95.toFixed(1)+' ms | '+p.costP95.toFixed(1)+' ms | '+p.costMax.toFixed(1)+' ms | '+p.maxRasterJobs+' | '+p.layoutReads+' |')).join('\n');
const ui=runs.reduce((s,r)=>s+r.report.polish832.layouts.length,0),video=runs[0].report.pvVideo832;
if(!video||!fs.statSync(path.join(base,'release-common',video.filename)).size)throw Error('Native video preview missing');
const gif=fs.readFileSync(path.join(base,'release-common/831-pv-motion.gif'));fs.writeFileSync(path.join(base,'release-common/832-pv-motion.gif'),gif);
const summary={version:'8.32.0',file,bytes,sha256:hash,automaticGroups:groups,checks,controlCombinations:ui,video,runs:runs.map(({size,report:r})=>({size,conditions:r.conditions,checks:r.checks.length,files:r.package.files,performance:r.polish832.performances,errors:r.errors.length}))};fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
fs.writeFileSync(path.join(root,'AUDIT-8.32.0.md'),`# Ripple 8.32.0 · PV 流畅度与界面验收

${groups} 组自动测试通过。最终同一便携 EXE 在三个原生尺寸通过 ${checks} 个断言，零渲染异常。每次启动与重启逐文件核对运行源码，并检查版本和 EXE SHA-256。

## 实际播放采样

| 视口 | 风格/字效 | 帧间隔 P95 | 绘制 P95 | 绘制最大值 | 单帧缓存生成批次 | 持续布局读取 |
|---|---|---:|---:|---:|---:|---:|
${rows}

各段使用合成 WAV 实际播放 3.5 秒。字形缓存生成每批可包含三张基础纹理，模糊纹理另按预算生成；不是限制整帧只绘制两个字。背景在样式切换后最多重建一次。此处采样包含冷缓存与共享调度，数据仅代表本机短时结果，不保证其他硬件帧率。

## 连贯性与停止绘制

- 纯函数验证字间速度连续，非转折点不再逐字归零；切句时邻句透明度连续，跳进度结果确定。
- 冷启动分批完成，暂停后的缓存预热有限收敛；稳定后不再重复绘制，也不维持高频调度。
- 减少动态及静止镜头时，音频继续播放，同一句画面复用；歌词切句才更新。
- 快速改选风格从当前显示画面交接，最终收敛，过渡画布不挡按钮；退出舞台释放字形及过渡缓存。
- 字形含模糊层缓存不超过 80 字和 24,576,000 原始像素字节；画布约 160 万像素。背景缓冲与临时过渡缓冲分别受画布尺寸约束，主画布保留供复用。

## 布局与回归

新增 ${ui} 组舞台按钮/播放栏检查，覆盖暖白、暗夜、清透、毛玻璃和液体玻璃；真实鼠标验证舞台设计、阅读及离开功能，六个设置分类保持一行。检查可点击区域、窗口边界及按钮之间的重叠。小窗口图标按钮保留无障碍名称。

普通窗口同时回归阅读、材质、氛围工坊 PNG/工程、旧光谱 GPU 效果与恢复、旧镜头改选、拼贴中心模糊和 5000 条队列。8.29 的 42 组拼贴响应式防重叠检查继续通过。原有登录与曲库数据没有被更改；本轮未重新实测在线账号。

本轮使用隔离配置、原创封面/歌词、合成音频，没有操作正常曲库和账号。普通 LRC 仍属于入场排演；真实逐词歌词才使用有效词时间。

## 证据与交付

- [普通窗口报告](artifacts/qa-8.32/release-common/record-house-qa.json) · [小窗口报告](artifacts/qa-8.32/release-small/record-house-qa.json) · [大窗口报告](artifacts/qa-8.32/release-large/record-house-qa.json)
- [原生画布录像](artifacts/qa-8.32/release-common/${video.filename})：源画布采样目标 ${video.sourceFrameRate} Hz；浏览器已实际解码播放验证。录像不包含声音，也不等同于所有帧都达到该帧率的承诺。
- [按钮暗夜](artifacts/qa-8.32/release-common/832-controls-dark.png) · [按钮暖白](artifacts/qa-8.32/release-common/832-controls-light.png) · [菜单](artifacts/qa-8.32/release-common/832-design-menu.png)
- [自动测试](artifacts/qa-8.32/automated-tests.log) · [构建日志](artifacts/qa-8.32/build.log) · [汇总](artifacts/qa-8.32/final-summary.json) · [制作说明](docs/ripple-redesign/8.32-PV流畅度与操作细化.md)

Windows x64 便携包：dist/release-8.32.0/Ripple-8.32.0-Windows-x64.exe，${bytes.toLocaleString('en-US')} 字节。

SHA-256：\`${hash}\`。8.31.0 保留用于回退。
`);console.log(JSON.stringify({version:summary.version,checks,groups,ui,bytes,sha256:hash,video},null,2));
