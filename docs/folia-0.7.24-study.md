# Folia 0.7.24 研读与 Ripple 场景整改

研读日期：2026-11-02。固定版本：`v0.7.24`，提交 `adf862150830a8acf635d83b03814e5ce6110e0b`。本次实际阅读了下列源码；未把旧版 README 视频当成 0.7.24 实机演示，也未将程序无异常当成视觉验收通过。

## 先纠正方向

Ripple 当前四个场景没有达到用户要求的真实感，不能标为完成。增加几何数量、亮度、模糊半径不能单独解决这个问题。需要分别检查素材、空间尺度、光的来源、材质、镜头和歌词介质。

当前排期：用户已要求富士山与涩谷先暂缓；优先接入纽约真实地景。曼哈顿中城真实建筑与官方航拍已接入，数据范围、年代、渲染限制及实机记录见 [纽约地景说明](new-york-geography.md)。这代表数据接入通过，不代表照片级真实感验收完成。

Folia 的「町景」是便利店、加油站、城寨酒吧三座微缩街景，并非实景涩谷或纽约模型。学习它的摄像、材质和组织方式，不能用微缩风格代替本项目已经确定的写实要求。

## 实际读到的实现

| 部分 | 固定版本源码 | 机制与 Ripple 的差距 |
| --- | --- | --- |
| 笔顺 | [nebbiaStrokes.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaStrokes.ts)、[构建插件](https://github.com/chthollyphile/folia-major/blob/v0.7.24/dev/nebbia/nebbiaStrokesPlugin.mjs) | 优先读 AnimCJK 的真实笔画中线，缺字才猜字体骨架。Ripple 原实现全部追踪字体骨架，复杂汉字存在碎片、倒序和重复描画。 |
| 手的动作 | [nebbiaGlyphs.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaGlyphs.ts)、[nebbiaInk.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaInk.ts) | 以弧长控制笔尖，笔间停顿，字与笔画的小幅稳定变形，复杂字收细；笔尖推水、笔尾积水、沿笔画挂珠。随机量绑定字句，不能每帧重新随机导致抖动。 |
| 整曲构图 | [nebbiaLayout.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaLayout.ts)、[nebbiaCompositions.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaCompositions.ts) | 根据仍在玻璃上留存的句子选空位，构图考虑阅读顺序、快慢句、字号和相邻占用；不是每句在同一矩形里居中换文字。 |
| 回雾与擦除 | [nebbiaMask.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaMask.ts) | 写痕、回雾、哈气、手指抹除、水珠拖痕分别管理；旧句清晰度和旧句水珠寿命不同。Ripple 原来只有两句线性淡出，缺乏湿玻璃的时间层次。 |
| 玻璃光学 | [nebbiaShaders.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaShaders.ts)、[nebbiaSceneGlsl.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/nebbiaSceneGlsl.ts) | 未擦区域是失焦外景与更宽的散射光；擦痕揭开外景，仍有水膜；水珠法线折射外景并接收车厢光，聚光跟着写字位置。雾不是灰白覆盖层，字也不是黑墨。 |
| LED 介质 | [lyricScreen.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/machi/engine/lyricScreen.ts) | 三张缓存贴图准备当前、下一与旧行；逐字推进由 uniform 驱动，避免整图每帧重绘；RGB 子像素、像素缝、扫描带和斜视玻璃反射共同表达屏幕。小到看不清像素时淡掉网格，避免摩尔纹；控制峰值避免辉光吞字。 |
| 镜头 | [camera.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/machi/engine/camera.ts)、[lens.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/machi/engine/lens.ts)、[lensPass.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/machi/engine/fx/lensPass.ts) | 构图、环绕阻尼、对焦距离与后期景深分开；按相机深度算失焦，光圈与清晰范围影响不同参数。整屏 CSS blur 不能代替景深。 |
| 性能 | [quality.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/machi/engine/quality.ts)、[createNebbiaRuntime.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/visualizer/nebbia/createNebbiaRuntime.ts) | 雾后外景可低分辨率预渲染；持续高帧时逐项降低昂贵效果；暂停停止连续循环，跳进度仍补一帧；销毁纹理、事件与观察器；异步重排用 token 作废旧任务。 |
| 连贯导航 | [wallFlight.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/app/lattice/wallFlight.ts)、[useLatticeWallHandoff.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.24/src/components/app/lattice/useLatticeWallHandoff.ts) | 封面转场有交接协议：准备目标、匹配源位置、飞行期间由载体替代原卡、落地后显露目标。两个界面同时淡入淡出不等于同一对象连续运动。 |

## 四个场景分别怎样验收

### 富士山：现场感

固定观察点与真实地形尺度。树根接岸，树枝随风但不整团旋转；湖面需要与山、天空一致的反射与粗糙度。远山的空气透视不能以整山模糊代替。太阳方向、云层亮侧、地面阴影、山体受光面必须一致。季节改变同一棵树的叶片与地表状态，不能换四个漂浮模型。歌词使用安静、略慢的留白节奏，不能挡山顶和主树冠。

### 涩谷：真实街口里的歌词屏

根据用户参考照片核对 QFRONT、109、街口开口和道路消失方向。PLATEAU 的有年代地理楼体是基础，不能宣传为当前街区 1:1。近景原图压到 128 像素会失去现实尺度；优先提升主街屏及相邻立面的有效分辨率。屏幕应贴建筑立面且不相交，曲面屏遵从建筑曲率；屏光需要影响周边地面和墙面。街灯保留暖冷层次，不能所有立面自发光。歌词按屏幕刷新节奏接力，保留观看主屏的清晰焦点。

### 雾窗：人的手指在湿玻璃上写

先看得出浓雾玻璃，再看得出手指擦开的笔画。写痕的颜色来自窗外透光，不能涂黑或涂白。弧长推进、落笔减速与提笔间隔应明显；不同句子用稳定种子排在不同空位，旧句慢慢回雾。笔尖高光和水珠要随书写处移动，不能整句统一发光。窗外须有远近失焦层次；实拍静态外景只是一种素材，不能说成可自由环绕的三维城市。

### 纽约式俯瞰：城市本身亮出歌词

先读到高密度街区、纵横街谷、屋顶高差和真实夜间照明，再读到窗灯组成的歌词。未唱区域也保留可辨认的楼面，不能黑底点阵。字的灯光附着在建筑，不应随相机转动漂移成 HUD。主城市地标、密度与通透感须由画面对照验证，不能只用“Manhattan”作为变量名。

## 改动与验收纪律

1. 单次先改一项可看见的机制，保留改前、改后同一歌词时间的画面。
2. 测真实中文笔顺、英文不断词、短句、长句、快句、无歌词、翻译、回拖与换歌。
3. 1440×900 与较小窗口检查，所有主题下保证字形、菜单和播放栏不遮挡主场景。
4. 记录帧时分位数、纹理数、绘制次数与上下文释放；“无异常”只能证明运行通过。
5. 视觉未通过的四景继续标为研发状态，不靠打包或抬版本表示完成。

## 参考代码和数据的边界

Folia 仓库采用 AGPL-3.0。本次源码留在 `artifacts/reference` 用于研读，不混进 Ripple 运行包。Ripple 的改动独立编写。手写笔顺直接取 AnimCJK 上游数据，并单独保存其 Arphic Public License、来源、处理方式与修改日期；它不是从 Folia 拷贝来的运行模块。

更新说明：[Folia 0.7.24 Rainy Update](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.24)。
