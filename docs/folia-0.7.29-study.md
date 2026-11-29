# Folia v0.7.29 歌词实现对照

研读范围是正式 tag `v0.7.29`（`4c4c3c3`）及已有的 v0.7.27 对照。正式版在原有 17 种模式之外增加了「隐喻」，也更新了桌面遥控的双句布局与行级 TTML 的折行扫亮。Ripple 采用自己的舞台、材质和实现。 [正式发布](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.29) · [模式注册表](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/types/visualizerModes.ts) · [v0.7.27 对照](folia-0.7.27-study.md)

| Folia 模式 | 研读的机制 | Ripple 中的对应位置 |
| --- | --- | --- |
| 静止 | 固定主句、稳定的文本区域 | 静读 |
| 流光 | 主次行层级，扫亮单元沿原字序推进 | 流光唱词、普通播放、桌面歌词 |
| 心象 | 先量词组，再选避让的位置 | 词岛 |
| 云阶 | 顺读向安排大小不同的列 | 分栏云阶 |
| 浮名 | 固定版次、跨栏主标题、列宽约束 | 夜报、旋律日报 |
| 莫奈 | 用行高布局前后句。背景独立接收封面与色彩交接 | 墨轨。标准、沉浸、阅读、唱片室、拼贴和文字排演的封面晕染 |
| 群唱 | 有时间的气泡和分侧编排 | 合唱信笺、聊天框舞台 |
| 倾诉 | 语段在原句中的偏移决定出现顺序 | 分节独白 |
| 回环 | 用字宽计算沿弧的间隔 | 回音字环 |
| 镜台 | 可见窗口附近的歌词单位参与运镜 | 镜头字幕、横移长镜、棱光航道 |
| 时计 | 主句锚定，相邻行按实测高度分隔 | 摆轮诗行 |
| 商籁 | 按词组长度和演唱时间决定主次强调 | 分节独白、分组入场 |
| 凝彩 | 定方向入场和盖印，短句缩短过渡 | 凝彩字印 |
| 绘光 | 分段构图和媒体时间上的机位 | PV 字幕、歌词舞台 |
| 花火 | 歌词段与间奏共同组成镜头时间线 | 光谱剧场、文字舞台前奏 |
| 雾笺 | 笔迹、旧字迹、湿痕和局部照明分层 | 雾痕旅途玻璃遮罩 |
| 町景 | 词牌中的字形纹理和离场层归场景所有 | 末班雨站与霓虹后巷的灯牌、天际灯谱的建筑灯字 |
| 隐喻 | 词组角色、低频墨色变化、半调纹理 | 分节独白的分级字形与墨色背景 |

## 本次实现

- **入场与时钟**　词内位置按字素计算，保留真实逐词区间与词间停顿，完整排版保留连接文字和标点。播放共用同一歌词索引，短句压缩入场，倒拖清理旧句。行级文本沿折行后的原字序估算扫亮。手打歌词保留增强 LRC 的毫秒数据，网易云返回的 YRC 与罗马音分轨进入现有取词、缓存和播放流程。 [Folia 字素时序](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/utils/lyrics/graphemeTiming.ts) · [行级折行修正](https://github.com/chthollyphile/folia-major/pull/1263)
- **背景与光照**　封面低分辨率烘焙到两层画面，切歌时按当前混合进度接续，轻微位移跟随播放。纸本继续使用纸面光与镜头，雾窗、灯牌和楼窗保留各自的遮罩，底部字幕跟随同一个时间轴。 [Folia 背景漂移](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/components/visualizer/backgrounds/monet/monetBackgroundDrift.ts) · [色彩交接](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/components/visualizer/backgrounds/useBlendedColors.ts) · [词牌纹理](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/components/visualizer/machi/engine/lyricScreen.ts)
- **字形与构图**　保留共用字体，各文字模式可设字形和字重。日文、韩文使用相应的字体回退，纸面仍可沿用版式字体。分节独白用演唱的词组选择主词，长灯牌在实测字宽内平衡相邻行。 [Folia 字体栈](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/utils/fontStacks.ts) · [字组角色](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/components/visualizer/sonnet/sonnetTypographyRoles.ts) · [隐喻编排](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/components/visualizer/metaphor/metaphorLayout.ts)
- **桌面及字幕**　桌面可选双句各带译文，短浮窗优先容纳主句。带罗马音的原句可作为独立排版，场景字幕可选择相同内容。桌面播放事件校准浮窗时钟，等待缓冲时停止推算。 [Folia 遥控窗口排布](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/utils/remoteLyricLayout.ts) · [字幕行组织](https://github.com/chthollyphile/folia-major/blob/v0.7.29/src/utils/lyrics/subtitleOverlayLayout.ts)
