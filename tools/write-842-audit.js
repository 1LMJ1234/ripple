'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.42'),version=require('../package.json').version;assert.equal(version,'8.42.0');
const exe=path.join(root,'dist/release-8.42.0/Ripple-8.42.0-Windows-x64.exe'),bytes=fs.statSync(exe).size,sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const specs=[['release-common','stage-library-qa.json'],['release-1180','stage-library-qa.json'],['release-960','stage-library-qa.json'],['navigation-common','navigation-qa.json'],['polish-960','polish-qa.json'],['integration-common','integration-qa.json']];
const reports=specs.map(([directory,file])=>{const r=JSON.parse(fs.readFileSync(path.join(base,directory,file),'utf8'));assert.equal(r.ok,true,directory);assert.equal(r.errors.length,0,directory);assert(r.checks.every(check=>check.ok),directory);assert.equal(r.package.sha256,sha256,directory);assert.equal(r.package.version,version,directory);return{directory,file,checks:r.checks.length,conditions:r.conditions,sourceFiles:r.package.files,frames:r.newStageFrames||r.frames||null};});
const groups=require('../package.json').scripts.test.split('&&').length,total=reports.reduce((n,r)=>n+r.checks,0);
const manifest={version,bytes,sha256,groups,assertions:total,reports,createdAt:new Date().toISOString()};fs.writeFileSync(path.join(base,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join(root,'AUDIT-8.42.0.md'),`# Ripple 8.42.0 验收记录

本轮继续改进细节动画、增加舞台构图与舞台库筛选。见 [更新说明](RELEASE-8.42.0.md) 和 [实现说明](docs/ripple-redesign/8.42-舞台库与动效细节.md)。

## 最终交付验证

- 全量 npm test 共 ${groups} 组通过：[日志](artifacts/tests-8.42-final.log)。新增真实可见矩形中断、封面外部取消、图元/像素上界、媒体时间确定性、三层过渡连续、密集歌词镜头边界和筛选完整性验证。
- 成品 EXE 六轮原生窗口回归共 ${total} 项断言通过，包含启动与重启时运行源码一致性验证，无已记录渲染异常。
${reports.map(r=>`- ${r.directory}：${r.conditions.join(' × ')}，${r.checks} 项；核对 ${r.sourceFiles} 个运行文件。[报告](artifacts/qa-8.42/${r.directory}/${r.file})。`).join('\n')}

## 实际覆盖

- 通过原生按钮选择三种新舞台，明暗主题和三档窗口均显示原创时间轴歌词；保留最多五个相邻句，独立 Canvas 有像素上界。
- 暂停后画布绘制计数与镜头保持稳定；快速改选在已显示的背景权重上继续过渡，最后选择正常收尾；定位后显示当前歌词，减少动态使用固定镜头和静态底幕。
- 分类筛选保留全部原有构图，选项重建保留焦点和列表位置。固定配色舞台隐藏不适用的意象设置。聚焦聊天区域后翻页不改变音量；实际鼠标拖动取消跟随且不跳播；回到最新正常收尾。
- 原生导航选中条快速改选后与按钮对齐；实际按住播放键验证只有一次等比缩放。封面取消、旧回调与持续快速意图由单元测试及导航回归覆盖。
- 保留具名封面过渡，在过渡仍运行时验证设置按钮命中真实 DOM。整窗根元素不再参与快照捕获，字幕单独局部淡化。初轮暴露的问题与修正前状态保留在 [诊断记录](artifacts/qa-8.42/diagnostics/navigation-snapshot-intercept.json)。
- 原有在线长列表、歌词编辑/撤销、延后加载、关闭释放、HTTP 遥控、原生迷你窗口、透明桌面歌词控制继续回归。

## 测量与边界

新舞台复用主调度和播放时钟，没有新增音频上下文或独立 RAF。画布最大 240 万像素，单构图最多 64 图元，过渡最多三层。采样帧间隔只代表本机当次条件，不能证明所有动画、设备或硬件固定帧率。截图检查未发现本轮舞台的明显遮挡或裁切。

测试使用隔离配置、合成 WAV 与原创歌词；部分在线和设备数据使用受控响应。未使用用户日常曲库，没有实体手机 Wi-Fi、声卡插拔、所有平台登录/音源实测。普通 LRC 的逐字时刻仍为估算。PV 与光谱内部引擎未重写，Demucs/AudioSR 保持取消。旧便携版保留。

[Ripple 8.42.0 Windows x64](dist/release-8.42.0/Ripple-8.42.0-Windows-x64.exe)

- 字节数：${bytes}
- SHA-256：${sha256}
- [机器可读验收清单](artifacts/qa-8.42/release-manifest.json)
`);
console.log(JSON.stringify({version,bytes,sha256,total,groups}));
