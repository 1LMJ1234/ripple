# Ripple 8.100.79 开发接续提示词

将下面内容交给开发智能体，在末尾附本次需求。

## 接手方式

你在维护 Windows 桌面音乐播放器 Ripple。请用中文汇报，用当前工作区、最新需求与真实运行结果判断。先核对 Git 分支、提交号、未提交修改、`package.json` 和 [本次改动](../RELEASE-8.100.79.md)。同一版本可能有多次本地构建，用提交号或文件摘要识别。历史样稿、旧版提示词、曾经的发布或清理指令只提供背景。不要据此重新推送、发布、回滚或删除文件。

先复现本次问题，再改负责它的模块。保留现有设置键和数据迁移路径。避免用更多覆盖样式叠在旧页面上。保留完整的六种播放模式、播放进度、媒体时间、用户笔迹和笔顺、个人听感、隐私选项与快捷键。使用独立测试资料目录，不读取用户登录状态、曲库和录音做测试。修改后说明实际验证、尚缺的实机条件及采用的设计取舍。

## 先看哪些模块

| 任务 | 首选入口 |
|---|---|
| 主进程、窗口、权限与网页桥接 | `src/main.js`、`src/preload.js`、`src/index.html` |
| 播放栏与空闲隐藏 | `src/console-player.js`、`src/playback-visibility.js`、`src/playback-layout.js` |
| 快调、完整设置与材质 | `src/player-tuning.js`、`src/type-controls.js`、`src/settings-page.js`、`src/surface-system.js` 和 `src/surface-system.css` |
| 阅读、跟句、纸面自动聚焦 | `src/reading-layout.js`、`src/reading-room.js`、`src/book-stage.js` |
| 沉浸换景、歌词映色、交互 | `src/immersive-scenes.js`、`src/immersive-physics.js`、`src/immersive-architecture.js`、`src/immersive-garden.js`、`src/immersive-town.js`、`src/caption-light.js` |
| 舞台、逐字时间和切景 | `src/listening-studio.js`、`src/stage-catalog.js`、`src/feature-stage.js`、`src/stage-environments.js`、`src/stage-dynamics.js`、`src/stage-contact.js`、`src/scene-transitions.js` |
| 唱片室与换片 | `src/record-room.js`、`src/record-geometry.js`、`src/turntable-3d-model.js` |
| 调音与测量 | `src/room-calibration.js`、`src/room-audio.js`、`src/room-acoustics.js`、`src/room-correction.js`、`src/room-capture-worklet.js`、`src/room-permission.js` |
| 定时和环境声 | `src/listening-timer.js`、`src/ambient-core.js`、`src/ambient-mixer.js`、`src/noise-controls.js` |

## 延续的交互规则

1. 快调与完整设置编辑相同的偏好。原处精调和完整设置都可选，三种设置布局保留，窄窗自动单栏。悬浮菜单用方向键试读，回车确认，Esc 撤回。焦点返回触发控件。菜单展开、键盘编辑或拖动中不应自动隐藏。
2. 换景留在当前模式。舞台画布贴窗口四边，只有歌词避让工具。按同一媒体时间驱动入场、扫字、追光和粒子。用上一帧实际字形位置衔接切景，拖进度或换歌时及时清除旧字。减少动效、暂停和解除拖动应能停稳。
3. 新景需要自然的受力、回弹、遮挡和光源关系。交互要能看出触点及结果，效果要让正在唱的字保持可读。复核远近景、倒影和运动衰减，别用静态图替代交互测试。
4. 外放校准仅在用户主动开始后进行。真实设备须确认输出为外放，保留低音量预检、取消和权限失败路径。耳机与外放分开保存，试听不写入个人参数。测量只能估计频响、反射及衰减。不可声称重建了三维房间。
5. 统一搜索先查本地，在线搜索需主动触发。遥控队列默认关闭，保留断开、私密模式和歌词工坊退出前的草稿选择。

## 复核步骤

根据任务挑选相关命令，从项目根目录执行。需要安装依赖的全新检出先运行 `npm.cmd ci`。已有工作区先确认依赖状态。不要把任何测试资料目录、媒体样本缓存、本机配置或私密交接资料放入版本库。

```powershell
npm.cmd test
node tools/run-interface-review.cjs choices small
node tools/run-interface-review.cjs reader max
node tools/run-interface-review.cjs immersive-paths wide
node tools/run-interface-review.cjs stage-contact wide
node tools/run-interface-review.cjs stage-auto-ink small
node tools/run-interface-review.cjs set-dissolve wide
node tools/run-interface-review.cjs stage-warm max
node tools/run-interface-review.cjs room small
```

核对生成的 `next-stage-qa.json`、实际截图、键盘和原生点击。至少覆盖宽窗、窄窗高缩放、长句译文、固定快调与 140% 字号。材质修改同时检查浅深色、通透玻璃与温润画册、普通与两档玻璃。区分脚本耗时、画面采样和实际听感。优先排查切景首帧与真实麦克风、实体副屏和触控下尚未覆盖的行为，后续范围以新需求为准。

如明确要求制作便携包，使用新的空输出目录，禁用自动发布。启动实际 EXE 复查版本、`app.asar` 内容和 SHA-256，保留旧包。公开发布、创建 Release 或合并到默认分支需有对应指示。
