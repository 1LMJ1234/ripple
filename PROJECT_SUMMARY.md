# Ripple 8.81.0 项目总结快照

以下是 **8.81.0** 当时的功能与验证记录。当前版本、功能入口和开发命令见 [AI 开发总交接](AI_DEVELOPMENT_PROMPT.md)。

Ripple 是围绕本地曲库、在线音乐和空间歌词设计的 Windows 播放器。该版桌面端使用 Electron 37.10.3、JavaScript、HTML/CSS、Web Audio、Canvas/WebGL 和 Three.js 0.186.1。开发与打包入口见 [package.json](package.json)。

[Windows x64 便携版](dist/release-8.81.0/Ripple-8.81.0-Windows-x64.exe) · [总更新日志](CHANGELOG.md) · [项目思路](PROJECT_IDEAS.md) · [AI 开发交接提示词](AI_DEVELOPMENT_PROMPT.md)

## 在哪里使用、在哪里实现

| 功能 | 用户入口或实际表现 | 主要实现 |
| --- | --- | --- |
| 桌面窗口、系统集成与服务 | 启动、托盘、独立窗口及桌面命令 | [main.js](src/main.js)、[preload.js](src/preload.js)。主进程负责原生窗口和服务，渲染器通过预加载接口调用。 |
| 主界面与播放 | 正在播放、播放条、切歌、进度、倍速和跨页面控制 | [index.html](src/index.html)、[renderer.js](src/renderer.js)、[playback-engine.js](src/playback-engine.js)、[playback-command-core.js](src/playback-command-core.js)、[playback-rate.js](src/playback-rate.js) |
| 本地曲库与歌单 | 导入、搜索、分类、收藏、M3U、本地及智能歌单 | [library-store.js](src/library-store.js)、[library-worker.js](src/library-worker.js)、[library-import-tasks.js](src/library-import-tasks.js)、[library-search.js](src/library-search.js)、[local-playlists-ui.js](src/local-playlists-ui.js)、[m3u-core.js](src/m3u-core.js)、[smart-playlists.js](src/smart-playlists.js) |
| 在线音乐 | 网易云、QQ 音乐、酷狗的搜索与账号接入 | [音乐服务入口](src/services/music/index.js)、[auth-session.js](src/services/auth-session.js)、[qq-native.js](src/services/qq-native.js)。登录、同步和播放取决于平台返回与实际账号权限。 |
| 音乐空间与队列 | 标准、沉浸、唱片室、拼贴，以及拼贴选歌后的去向 | [music-space.js](src/music-space.js)、[listening-design.js](src/listening-design.js)、[queue-view.js](src/queue-view.js)、[queue-history.js](src/queue-history.js)、[room-experience.js](src/room-experience.js) |
| 唱片室 | 从唱片架取片、放上唱盘、切换 2D/3D、拖唱针定位 | [record-room.js](src/record-room.js)、[record-geometry.js](src/record-geometry.js)、[turntable-3d.js](src/turntable-3d.js)、[turntable-3d-model.js](src/turntable-3d-model.js) |
| 歌词阅读与演出 | 完整歌词、歌词校准、逐词着色、聊天舞台、镜头与 PV | [renderer.js](src/renderer.js)、[listening-tools.js](src/listening-tools.js)、[lyric-editor-core.js](src/lyric-editor-core.js)、[stage-catalog.js](src/stage-catalog.js)、[stage-direction.js](src/stage-direction.js)、[pv-stage.js](src/pv-stage.js) |
| 空间歌词场景 | 从音乐空间进入天际灯谱、雾痕旅途、末班雨站和霓虹后巷。各场景字号和排布集中于「歌词与舞台」。 | [narrative-engine.js](src/narrative-engine.js) 负责共享场景生命周期和参数。 |
| 声效与聆听工具 | EQ、耳机虚拟 5.1、左右耳和设备调音、A/B、白噪音、定时 | [listening-engine.js](src/listening-engine.js)、[sound-lab.js](src/sound-lab.js)、[sound-lab-core.js](src/sound-lab-core.js)、[listening-tools.js](src/listening-tools.js)、[sleep-mode.js](src/sleep-mode.js)。耳机虚拟 5.1 是双声道处理。Demucs 和 AudioSR 已取消。 |
| 独立窗口与遥控 | 桌面歌词、迷你播放器、局域网配对遥控 | [desktop-lyrics.js](src/desktop-lyrics.js)、[mini-player.html](src/mini-player.html)、[remote-page.html](src/remote-page.html)、[remote-control-server.js](src/remote-control-server.js)、[main.js](src/main.js)。Android 应用有 [独立说明](mobile/README.md)。 |
| 材质与窗口动效 | 暖白/暗夜、玻璃材质、粒子、启动、最小化和退出 | [appearance.js](src/appearance.js)、[surface-system.js](src/surface-system.js)、[ui-layout.js](src/ui-layout.js)、[particle-motes.js](src/particle-motes.js)、[entry-portal.js](src/entry-portal.js)、[entry-motion.js](src/entry-motion.js)、[window-motion.js](src/window-motion.js) |
| 个性化与创作 | 初次引导、舞台与氛围设置、氛围工坊 | [listening-guide.js](src/listening-guide.js)、[listening-personalization.js](src/listening-personalization.js)、[listening-studio.js](src/listening-studio.js)、[creative-studio.js](src/creative-studio.js) |

## 场景实现

| 当前名称和 ID | 渲染入口与关键机制 | 当前边界 |
| --- | --- | --- |
| 天际灯谱 / `city_lights` | [narrative-metropolis.js](src/narrative-metropolis.js)、[narrative-city-model.js](src/narrative-city-model.js)、[narrative-building-lights.js](src/narrative-building-lights.js)、[narrative-city-direction.js](src/narrative-city-direction.js)。歌词映射到楼体，支持可调视角、横竖排及逐笔、逐词和整句点亮。 | 使用历史楼体数据和官方航拍，地理范围限于曼哈顿中城。夜景材质为重建效果。见 [地景说明](docs/new-york-geography.md)。 |
| 雾痕旅途 / `fogged_car` | [narrative-fog-glass.js](src/narrative-fog-glass.js)、[narrative-handwriting.js](src/narrative-handwriting.js)、[narrative-pen.js](src/narrative-pen.js)。支持局部笔尖聚光、横竖混排、五种字形和三种玻璃效果。 | 原生指写优先使用笔顺数据。其他字体和缺字采用字体骨架估算。 |
| 末班雨站 / `rain_platform`、霓虹后巷 / `neon_alley` | [narrative-nightwalk.js](src/narrative-nightwalk.js)、[narrative-led-layout.js](src/narrative-led-layout.js)。LED 屏只显示当前歌词与可选译文，长句分页。 | 程序化模型使用本地沥青、铺砖和混凝土贴图。湿面反射在静止时复用。 [素材来源](src/assets/narrative/ASSET_SOURCES.md) |

## 开发、构建和验收

在项目根目录运行以下命令。Windows PowerShell 下也可将 `npm` 写作 `npm.cmd`。

```powershell
npm ci
npm start
npm test
npm run build
```

构建输出为 `dist/release-<版本>/Ripple-<版本>-Windows-x64.exe`。另有 `build:verified` 和 `release:verified` 两个验证脚本入口。部分专项验收脚本和结果存放在本地 `artifacts/`，移交项目时需先确认该目录是否一起提供。没有对应脚本时使用可用测试与隔离配置手工复核。

8.81.0 通过 56 组源码测试和最终便携版的 22 项专项检查。本机隔离验证覆盖大小窗口排版、键盘调整、场景字幕入口和模式独立设置。 [8.81.0 验证记录](artifacts/visual-audit/lyrics-881-portable/report.json) · [总更新日志](CHANGELOG.md)

素材和第三方依赖见 [3D 声明](THIRD-PARTY-3D.md) 与 [历史音频模型声明](THIRD-PARTY-AUDIO.md)。部署前核对运行包中的模型、纹理、字体及许可证。用户数据由应用写入系统配置目录，在线凭证和配对令牌应留在用户设备上。
