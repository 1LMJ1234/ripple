# Ripple 开发总交接

当前桌面端请先读 [8.100.79 开发接续提示词](docs/AI-HANDOFF-8.100.79.md) 和 [改动记录](RELEASE-8.100.79.md)。下文保留早期架构与历史说明。

把本文件和 Ripple 项目目录一起交给接手的 AI。在末尾追加本轮任务。以当前用户任务、实际源码和 `package.json` 为准。历史提示词和发布记录提供背景，可用来排查旧行为及设置迁移。

## 产品与版本

Ripple 是 Windows 音乐播放器，从本地曲库、在线搜索、歌单和队列进入播放。标准、沉浸、歌词阅读、歌词舞台、唱片室和队列拼贴共用同一个播放状态。桌面歌词、迷你播放器与局域网遥控通过现有接口操控主播放器。

本交接整理于桌面 **8.100.30**。技术栈为 Electron 37、JavaScript、HTML/CSS、Web Audio、Canvas/WebGL 与 Three.js。启动入口在 `src/main.js`，IPC 桥接在 `src/preload.js`。主界面用 `src/index.html` 按顺序加载脚本，改模块依赖时检查入口顺序。Android 工程位于 `mobile/`，按该目录说明单独开发和验证。

## 入口和源码

| 任务 | 先从这里进入 | 主要源码 |
| --- | --- | --- |
| 播放、进度、队列、切歌、倍速、A/B | 正在播放、播放栏和队列抽屉 | `renderer.js`、`playback-engine.js`、`playback-timeline.js`、`queue-view.js`、`queue-history.js`、`listening-tools.js` |
| 本地曲库、导入、筛选、歌单 | 本地曲库、音乐管理、我的歌单 | `library-store.js`、`library-worker.js`、`library-import-tasks.js`、`library-order.js`、`library-search.js`、`local-playlists-ui.js`、`m3u-core.js`、`smart-playlists.js` |
| 在线取流和账号 | 在线音乐、设置里的账号 | `services/music/index.js`、`services/auth-session.js`、`services/qq-native.js`。主进程统一处理授权、超时、取消和同会话的短时缓存 |
| 模式切换、拼贴和唱片 | 播放页「音乐空间」、单曲和拼贴、唱片室 | `music-space.js` 管模式与媒体时间，`listening-design.js` 管导航和封面衔接，`room-experience.js` 管浏览布局，`record-room.js`、`turntable-3d.js` 管唱机 |
| 歌词、逐词时间、舞台与字幕 | 歌词与舞台、歌词阅读、歌词工坊 | `listening-studio.js`、`lyric-presentation.js`、`lyric-layout-stage.js`、`lyric-backdrop.js`、`lyric-editor-core.js`、`stage-catalog.js`、`stage-direction.js` |
| 桌面歌词、迷你播放器、手机遥控 | 侧栏「桌面与设备」、工具与集成 | `desktop-lyrics.js`、`mini-player.html`、`remote-page.html`、`remote-control-server.js`、`integration-ui.js` |
| 外观、设置排布、浮层和粒子 | 设置「画面」、播放栏、空间和场景工具 | `appearance.js`、`surface-system.css` / `.js`、`glass-compositing.css`、`interface-shell.js`、`ui-layout.js`、`surface-geometry.js`、`ui-motion.js`、`particle-motes.js` |
| 景深与透视 | 设置「画面 → 外观与材质」 | `spatial-optics.js` 管文字舞台焦平面，`prism-stage.js` 管空间光线和虚焦，`renderer.js` 管封面透视，书页和实体场景各自按渲染深度取景 |
| 场景与按钮光影 | 场景、舞台与「画面 → 外观与材质」 | `scene-materials.js` 保存各场景的主光、反射光和阴影参数。`surface-system.js` 将场景光色带入控件，管理鼠标触点、键盘居中反馈和释放回弹。`particle-motes.js` 负责播放、切歌、收藏和选择时的粒子轨迹 |
| 启动、最小化、关闭和恢复 | Windows 主窗口和托盘 | `entry-portal.js`、`entry-motion.js`、`window-motion.js`、`main.js` |
| EQ、虚拟声场、白噪音和定时 | 播放栏 EQ、设置「声音」 | `listening-engine.js`、`sound-lab.js`、`sound-lab-core.js`、`sleep-mode.js`。耳机虚拟 5.1 经双声道输出 |

表中源码路径以 `src/` 为起点。`stage-catalog.js`、`scene-registry.js` 和设置菜单中的实际可见项提供当前功能清单。

## 场景与歌词

| 场景 | 表现与修改位置 |
| --- | --- |
| 雾痕旅途 `fogged_car` | `narrative-fog-glass.js`、`narrative-handwriting.js`、`narrative-pen.js`。用玻璃遮罩呈现擦雾、笔尖局部聚光、水珠和回雾。核对横竖和混合排布、缺字回退与旧字迹交叠。 |
| 末班雨站 `rain_platform`、霓虹后巷 `neon_alley` | `narrative-nightwalk.js`、`narrative-led-layout.js`。LED 屏显示当前句及可选译文，长句按实体牌面排布。雨站逐词点亮，后巷沿牌面过渡。核对真实镜头、湿面、雨层和屏幕尺度。 |
| 天际灯谱 `city_lights` | `narrative-metropolis.js`、`narrative-city-direction.js`、`narrative-building-lights.js`。楼体亮暗形成歌词，随视角投影；素材范围见 [地景说明](docs/new-york-geography.md)。 |
| 灯下诗卷、纸页长歌与报纸 | `book-stage.js` / `.css`。文字排在纸面上。长歌与报纸用密排正文、当前句加粗和聚焦灯光引导阅读。镜头、换页与正文保持在同一坐标系。 |
| 独立歌词舞台 | `lyric-layout-stage.js` 保有 11 种排演。`prism-stage.js` 管棱光航道、回声环幕和折页剧场的空间投影，`aurora-stage.js`、`pv-stage.js` 管相应舞台画布。 |

- 媒体时间是歌词的权威时间。保留平台提供的逐词起止和译文。普通 LRC 的逐词时序属于估算。检查播放、暂停、拖进度、倒拖、切歌、倍速、极短句、长句、双语和缺字。
- 原生实体歌词与可开关的底部字幕是两个独立入口。字体、字号、字重与出场方式按所属模式读取。桌面小窗走现有 IPC，检查锁定穿透、拖动和短窗口回退。
- 按用户指定版本参考 Folia。对照发布说明与已读实现，注明参考的是时序、排布、渲染或操作。素材与代码复用前核对许可。项目已有 [Folia 研究记录](docs/folia-0.7.29-study.md)。富士山、涩谷、河岸灯语、街角便利店等历史方案是否可用，先核对当前目录与用户要求。

## 界面与动效约定

- 列表行、分段选项、播放按钮和场景预览使用各自的材质规则。设置和浮层共用外层质感与状态变量。桌面歌词、迷你播放器和手机遥控使用 `companion-ui.css` 和各自窗口的样式。暖白和暗夜检查同一组操作。
- `surface-system.css` 管设置面板的固定导航和浮层材质。`glass-compositing.css` 管普通文档浮层的顺序。原生对话框和 popover 依托浏览器顶层。弹出后检查 Esc、Tab、焦点归还、真实点击和触发点锚定。
- 按压反馈使用底色变化，按钮的可点击区域保持稳定。标题栏、舞台工具条和播放栏共用轻量状态。设置和队列有实色衬底，可以在边缘加反光。依据可见层级布置材质和主次按钮。[Windows 材质指南](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/materials) · [Fluent 2 按钮](https://fluent2.microsoft.design/components/web/react/core/button/usage)
- `SurfaceSystem` 管按压状态、局部反光与浮层交接。`UiMotion` 管选中指示、封面、播放符号和页面衔接，`SceneTransitions` 管保留画面与换场。快速连切从可见状态继续。退出浮层比入场短。参考 [Carbon 动效](https://carbondesignsystem.com/building-blocks/foundations/motion/overview)。
- 光感强度跟随现有材质档位与强度。环境反光沿界面表面衰减，队列与设置用实色衬底保护文字对比度。触点光斑是单个被动装饰层，窗口隐藏、切页和减少动态时回收。设计参考 [HarmonyOS 沉浸光感](https://developer.huawei.com/consumer/cn/doc/design-guides/immersivelight-0000002612101053/) · [HarmonyOS 6.1/7.0 UI Design Kit](https://developer.huawei.com/consumer/cn/doc/guidebook/solution-0000002784651005/)。
- 景深强度保存在 `ripple-spatial-depth`，0% 恢复原镜头。对焦使用现有媒体时间，窗口、侧栏与按钮维持屏幕坐标。减少动态时可以保留静止的焦距和虚实关系。
- 粒子跟随有效操作和窗口生命周期。限制发射数量、拖动频率和同屏资源。保持装饰粒子可穿透。减少动态、隐藏和取消时回收动画、粒子、定时器与 GPU 资源。
- 清理历史入口时同时核对脚本、样式、选择器、现行测试和设置读取。旧用户偏好、曲库、歌词与账号会话通过现有迁移逻辑读取；源文件或历史数据的删除范围按用户当轮授权确定。

## 开发、构建和交付

在项目根目录使用 PowerShell。工作区已有依赖时使用现有版本。需要重新安装时从锁文件安装。仓库测试由 Node 运行。

```powershell
npm.cmd ci
npm.cmd start
npm.cmd test
npm.cmd run build
```

打包产物位于 `dist/release-<版本>/Ripple-<版本>-Windows-x64.exe`。完整打包回归入口是 `npm.cmd run build:verified`，另有 `npm.cmd run release:verified`。这些入口依赖本机 `artifacts/visual-audit/` 下的脚本。移交前确认该目录可用。

专项验收可以用同一份本地合成音频和隔离配置跑源码或便携版。以下命令复验界面材质、短窗口、浮层、按压与 Esc。

```powershell
$env:RIPPLE_INTERFACE_POLISH='1'
$env:RIPPLE_VERIFY_EXE=(Resolve-Path 'dist/release-8.100.30/Ripple-8.100.30-Windows-x64.exe').Path
$env:RIPPLE_VERIFY_DIR='interface-handoff'
node artifacts/visual-audit/phrase-886.cjs
```

测试报告在 `artifacts/visual-audit/<验证目录>/report.json`。`RIPPLE_LIGHTING='1'` 检查所有常驻背景、舞台、按钮的实际触点和界面反光。`RIPPLE_VISUAL_RESTORE='verify'` 复验列表、队列、曲库提示和空歌词状态。`RIPPLE_DEPTH_OPTICS` 搭配 `RIPPLE_DEPTH_NATIVE` 验证对焦、透视和实体场景。`RIPPLE_SPACE_PROFILE` 搭配 `RIPPLE_SPACE_HANDOFF` 验证快速换模式，`RIPPLE_PRINT_STAGE` 验证书页与报纸。每次运行按所需场景单独设置标志。测试样例位于 `tools/fixtures/`。线上可播放性取决于账号、版权、地区与网络。真实平台结果记录测试条件。使用隔离数据，留存错误与验证边界。

交接时给出实际改动、使用入口、源码与打包验证结果及可运行产物。项目资料见 [更新日志](CHANGELOG.md)、[设计思路](PROJECT_IDEAS.md)、[3D 声明](THIRD-PARTY-3D.md) 和 [音频声明](THIRD-PARTY-AUDIO.md)。

## 本轮任务

〔在这里填写下一轮要做的具体改动、优先场景和验收条件。〕

