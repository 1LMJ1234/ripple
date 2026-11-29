# Folia 0.7.27 源码研读

对照 GitHub 正式版 `v0.7.27`（`4a545c9`）。这次按歌词、玻璃、三维布景和设置分开追到具体实现。 [正式发布](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.27)

## 17 个内置模式

按模式注册表与各自的渲染入口核对。动态安装的模式另走模块注册流程。 [模式列表](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/types/visualizerModes.ts)

| 模式 | 排版和实现 |
| --- | --- |
| 静止 | 在共用壳里渲染静态歌词，保留有效行索引，背景渲染器无需挂载。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/still/VisualizerStill.tsx) |
| 流光 | 当前句和后续行由独立的行栈布局，主句按逐词时间驱动字素发光。短句通过时序提示缩短换行和扫光。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/classic/Visualizer.tsx) |
| 心象 | 为词片段选择画面位置，按碰撞面积、几何距离和主角位置评估候选。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/cadenza/cadenzaPlacements.ts) |
| 云阶 | 把歌词按逻辑方向分成若干列，缓存排版结果，词间距跟随文字方向。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/partita/partitaLayout.ts) |
| 浮名 | 把整曲排成报刊式多栏版面，正文走窄栏，重点块可跨栏。排版分批计算以让出主线程。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/fume/fumeArticleLayout.ts) |
| 莫奈 | 以主句为定位锚点，按行状态和实测高度为当前句、已唱句及后续句预留空间。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/monet/monetRailLayout.ts) |
| 群唱 | 用头像与气泡编排歌词，逐词时间映射到字素出现进度，时间轴控制可见消息。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/cappella/cappellaReveal.ts) |
| 倾诉 | 将歌词分段，计算段内字素在原歌词中的偏移，再对回逐词时间。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/tilt/VisualizerTilt.tsx) |
| 回环 | 把文本沿圆弧排开，字距和最大弧长限制横向占用，后层以不同幅度跟随。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/claddagh/claddaghLayout.ts) |
| 镜台 | 只挂载可见的歌词行，把歌词单元、走廊跨度和粒子簇放到空间场景里。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/diorama/dioramaSceneLayout.ts) |
| 时计 | 按实际歌词块高度和视口半径在擒纵弧线上布置相邻行，避免占用同一角度。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/pendolo/pendoloGeometry.ts) |
| 商籁 | 语义片段承担主角、次主角、陪衬和装饰四种角色。字素位置预先计算，镜头在正文目标之间插值。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/sonnet/sonnetTypographyRoles.ts) |
| 凝彩 | 在排版留出的移动距离内做滑移、四向进入、摆入或盖印，保留统一的缩放规则。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/tempera/temperaEnterStyles.ts) |
| 绘光 | 每段选主镜头决定对应歌词的排版，分镜提供独立的相机进度和坐标变换。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/lumiere/lumiereUnitLayout.ts) |
| 花火 | 把歌词段和间奏编入同一分镜序列，过长间奏切分为多个桥段。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/hanabi/hanabiProgram.ts) |
| 雾笺 | 先规划全曲字迹在玻璃上的占位，再由书写、擦除、呼气和湿痕遮罩驱动变化。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaLayout.ts) |
| 町景 | 把当前歌词画成三维场景内的屏幕纹理，使用多个纹理层完成词牌切换。 [源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/machi/engine/lyricScreen.ts) |

Ripple 8.98.0 的「歌词排演」已接入静读、流光唱词、分栏云阶、夜报、墨轨和分节独白，分别参考静止、流光、云阶、浮名、莫奈和倾诉。夜报按固定版次呈现全曲，换句时将当前行带进视口。流光唱词优先使用真实逐词数据。分节独白按词组区分字号与颜色。每种排演分别保存字号和适用的入场选项。

Ripple 8.99.0 加入词岛、合唱信笺、回音字环、摆轮诗行和凝彩字印，分别参考心象、群唱、回环、时计和凝彩。词岛先量词组矩形再挑位置，遇到长句会退回顺排。合唱信笺交替排列气泡。回音字环以字宽换算弧上位置。摆轮以主句为轴，邻句间距由实际行高决定。凝彩字印的滑入、回摆和盖印以媒体时间计算。

Ripple 8.99.1 把 11 种排演接入雾痕旅途、末班雨站、霓虹后巷和天际灯谱。每个场景分别保存呈现方式、排演字号和译文选项。选择排演时，歌词交给画面上的文字层，雨、玻璃和三维灯光继续渲染。切回场景原生即可恢复笔迹、站牌或建筑灯字。

## 字体、字幕与短句

- 正文有无衬线、衬线、等宽三套回退顺序。衬线优先獅尾四季春加糖 SC，再尝试 Iowan、Noto 或思源宋体等。无衬线首选 Inter，等宽首选 IBM Plex Mono。自选家族和回退字体排在内置列表前。 [字体栈](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/utils/fontStacks.ts)
- 底部字幕可以继承正文字体，也可以单独设家族、回退、字重与缩放。行内容按原文、翻译、罗马音和跟随行组织。Ripple 桌面歌词窗口已有单独字号和字体，字体资源包含霞鹜文楷、龙藏体、站酷小薇体等。 [字体设置](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/stores/useTypographySettingsStore.ts) · [字幕行组合](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/utils/lyrics/subtitleOverlayLayout.ts)
- Ripple 的播放器与桌面歌词共用中日韩字体回退。桌面浮窗可单独选附行字体，以及当前句、译文、下一句的显示组合，舞台字幕沿用同一套行选择规则。罗马音显示需要音源提供独立的罗马音文本。
- Folia 将不足 100 毫秒的句子设为即时显示，将 100 到不足 180 毫秒的句子设为快速入场。Ripple 以当前句与下一句起点的间隔计算可用时长，不足 100 毫秒即显，不足 260 毫秒压缩入场和接句，保留原有逐词时间数据。桌面歌词在密集换句时额外对准媒体时钟。 [Folia 行时序提示](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/utils/lyrics/renderHints.ts)

## 桌面歌词和窗口

- Folia 的桌面覆盖由透明播放页和独立遥控窗配合。透明播放页沿用选中的歌词模式，遥控窗在鼠标离开时让歌词替代控件。Ripple 把桌面歌词放进独立窗口，排版和字体由本地设置控制，逐句时间来自主播放器。 [桌面指南](https://github.com/chthollyphile/folia-site/blob/master/docs/guide/desktop.md) · [遥控窗源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/remote/RemoteControlApp.tsx)
- Folia 将壁纸窗口的桌面层挂载、显示器几何、鼠标转发和挂载恢复分开处理。桌面图标层变化后，监测器会尝试恢复挂载。这些行为属于窗口管理，歌词仍从播放页的时间轴取得。 [Windows 壁纸控制](https://github.com/chthollyphile/folia-major/blob/v0.7.27/electron/wallpaper/windowsWallpaperController.cjs) · [挂载监测](https://github.com/chthollyphile/folia-major/blob/v0.7.27/electron/wallpaper/wallpaperWatchdog.cjs)

## 雾笺的细节

- **整曲构图**。Folia 按可用区域、句子占用时间、构图和候选字号寻找位置，也会顾及尚未消失的句子。Ripple 现有四区错落排版之外，新增东亚文字竖写，并按可用高度分列。 [整曲布局](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaLayout.ts) · [构图类型](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaCompositions.ts)
- **擦痕与回雾**。Folia 将笔画、退场擦除、哈气和湿痕作为不同遮罩。Ripple 把鼠标经过的两点连成连续擦痕，把哈气定位到待写的歌词区域，并加入旧句回雾时间。 [遮罩](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaMask.ts) · [擦除几何](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaWipe.ts)
- **水珠与聚光**。Folia 用阻尼振子表达玻璃受震时的水珠惯性，用单独的追踪器平滑移动聚光。Ripple 现有水膜折射之外，笔尖水珠改由笔画完成的绝对时间计算，同一时间点可重现。 [水珠惯性](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaDropSpring.ts) · [聚光追踪](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaSpot.ts)
- **设置分组**。Folia 分开处理窗外、玻璃水、写字、退场和画质，町景会验证每个场景的镜头及渲染参数。Ripple 延用各场景独立存储，把回雾、竖写、灯牌点亮与字幕切句分别放进相应设置组。 [雾笺设置](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/NebbiaSettingsPanel.tsx) · [町景设置](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/machi/machiTuning.ts)

这份对照以固定版本源码为准。Ripple 使用自己的字体、几何与渲染代码，雾窗采用二维玻璃遮罩与水珠模型。
