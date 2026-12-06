# Folia 歌词呈现、排布与转场研究

研究日期为 2026 年 12 月 2 日。范围以 Folia 正式版 `v0.8.2`、提交 `2ac1f6262d2f9f342217ea7a0b3df5bf63c9f72b` 的 **18 种内置歌词样式**为准。参数、组合与边界行为以该版本源码和官方指南核对。虚拟机观察另列版本与测试范围。Folium 模组可以额外注册样式，数量随安装内容变化。 [正式版][release] · [内置清单][modes] · [官方参数手册][guide]

## 1. 一句歌词是怎样出现的

1. **先确定唱到哪儿。** 本地同名歌词、内嵌词、服务端词或匹配结果先被整理到歌曲时间轴。LRC 一般只给句起点，增强 LRC、YRC、QRC、KRC 与部分 TTML 等可携带细到词或字的时间。相同一首歌换样式时，样式重读同一个播放位置。 [播放与歌词][playback]
2. **把扫亮和构图分开。** 真逐词数据以原词的开始和结束时间为准，词间停顿可以留白。只有行时间时，可以在当前句的时间窗口里估算扫亮，仍要标明它是估算。折行保留原文顺序，扫亮从上一视觉行末尾接到下一视觉行开头。合字、组合音标、表情等依字素处理，标点和连接空白参与排版。 [字素时间][grapheme] · [折行修正][wrap]
3. **给行入场、持续和退场各留时间。** Folia 的公共提示将 `< 100 ms`、`100–< 180 ms` 和其余句子区分。极短句选即时显字、无行转场，短句用压缩的入退场窗口。实际怎样表现仍由各样式消费时序提示。停留时间应由句长和下一次切换共同决定，尤其是快速应答。 [行时序提示][hints]
4. **区分歌词事件和音乐事件。** 文字是否出现跟歌词时间走，背景或机位的节奏反应可以参考鼓点、人声和强弱。智能动感属于全局设置，再由各样式选择效果。桌面端的分析能力有 WebGPU 条件，并有只用已分析结果的选项。间奏和纯音乐需要自己的画面时间线，花火的段落编排是明确的例子。 [官方设置][settings] · [花火分镜][hanabi]

## 2. 全部 18 种内置样式

表中「入场与交接」说明一个模式内部如何显字、换句或换镜。整套样式之间的过场见第 4 节。样式 ID 可与正式版注册表逐一核对。 [内置清单][modes] · [官方参数手册][guide]

| 样式与 ID | 歌词排布 | 入场与交接 | 可提炼的设计手法 |
| --- | --- | --- | --- |
| 静止 `still` | 当前主句占稳定区域，视觉重心固定 | 按时间更新正文，最少动效 | 为高密歌词、减少动态和低负载提供基线。 [模式入口][still] |
| 流光 `classic` | 当前句与后续句形成行栈，可选自适应或旧式排布 | 逐字素扫亮，字体可轻微旋转和呼吸，主句交接带动行栈 | 固定阅读轴，再让扫字承担主要节奏。 [模式入口][classic] |
| 心象 `cadenza` | 词组拆为分散文字块，先测量大小再评估位置和碰撞 | 随当前内容突出词组，前后块用空间和层次区分 | 用少量主词撑起留白，密集时回到连续阅读。 [词组位置][cadenza] |
| 云阶 `partita` | 沿阅读方向排列错开的列和行，引导线可选 | 文本沿结构推进，错位范围随参数变化 | 保住阅读顺序，再用列差表现段落层级。 [列排版][partita] |
| 浮名 `fume` | 全曲进入报刊式版面，正文窄栏和跨栏标题共存 | 阅读视野跟随当前语句，字块按其所在版面出现和停留 | 先定版再运镜，避免每换一句都重排全页。 [报刊布局][fume] |
| 莫奈 `monet` | 实测行高组织已唱、当前和后续行，封面、肖像与背景各有位置 | 主句换位推动行轨，背景和封面拥有独立交接节奏 | 锁住主句阅读锚点，让背景慢一点交接。 [行轨编排][monet] |
| 群唱 `cappella` | 头像与消息气泡形成角色对答，可用表情 | 语句按时间进入，一句内可按字素推进 | 角色通过排布辨识，同时守住歌词时间顺序。 [显字时序][cappella] |
| 倾诉 `tilt` | 句内拆成语段，保留其在原文中的位置关系 | 语段回对逐词时序，配合文字的呼吸与旋转 | 在停顿处组织文句，避免动效切断词义。 [模式入口][tilt] |
| 回环 `claddagh` | 文字按实测字宽沿倾斜弧线排开，前后层有景深 | 环轨把新句送到焦点，旧句退向侧后方 | 焦点比轨道更重要，长句应优先留可读弧段。 [弧线排版][claddagh] |
| 镜台 `diorama` | 歌词锚点布置在三维点云空间，近处单位优先参与绘制 | 镜头穿行于文字和粒子间，转场跟随局部场景 | 用镜头改变阅读层次，近焦仍须稳定。 [空间布局][diorama] |
| 时计 `pendolo` | 主句和邻句沿机械弧面分布，按行块高度分配角度 | 换句时盘面转到新锚点，可由节奏叠加机械反应 | 先给主句和邻句留角度，再驱动盘面。 [弧面几何][pendolo] |
| 商籁 `sonnet` | 主角、次主角、陪衬和装饰构成平面字块，支持分镜 | 文字焦点与镜头有各自的进度，在镜头边界交接 | 先给词组角色，再给可预测的镜头目标。 [文字角色][sonnet] · [转场][sonnet-transition] |
| 凝彩 `tempera` | 大色块、网点、图像和反色文字共享版面 | 滑移、定向进入、摆入或盖印，镜头亦可平移 | 文字入场和版面移动用同一方向，减少视觉争夺。 [入场][tempera] · [转场][tempera-transition] |
| 绘光 `lumiere` | 以段落和镜头组织大字与辅助信息，各段有构图和取景 | 段落边界两侧分别算退场与入场，含拉焦类过渡 | 让镜头服务段落变化，给新段首句留阅读时间。 [段落转场][lumiere] |
| 花火 `hanabi` | 把歌词段和较长间奏安排进同一分镜序列 | 有上升、闪切和绽放一类过场，入场时长受段长约束 | 为前奏、间奏和长空档单独写画面，歌词回来时恢复阅读焦点。 [分镜编排][hanabi] · [转场][hanabi-transition] |
| 雾笺 `nebbia` | 文字像留在玻璃上的字迹，旧痕迹、湿痕和照明分层 | 笔迹随时序写入、消退，用局部遮罩改变可见性 | 先确保字迹可读，再让雨雾经过字面。 [模式入口][nebbia] |
| 町景 `machi` | 歌词进入三维布景中的屏幕或词牌 | 词牌纹理承担当前句与旧句，场景灯光可以独立响应 | 让字属于场景表面，同时预留画面外字幕。 [词牌绘制][machi] |
| 隐喻 `metaphor` | 关键词组、墨色形态、半调和线稿一同构图 | 随段落或节拍变换机位，有可选的智能动感，纯音乐也有画面变化 | 关键词负责阅读，墨色和颗粒负责段落情绪。 [模式入口][metaphor] · [发布记录][release729] |

## 3. 歌词怎么组合

| 使用场合 | 有依据的组合 | 排布时要做的决定 |
| --- | --- | --- |
| 主歌词舞台 | 当前句单独呈现，或加前后文、词组、分栏、气泡、空间邻句。支持哪些由样式决定 | 先分配主视线和上下文，再确定每层的字号、宽度、对齐及进退场 |
| 共享底部字幕 | 一到三行。首行可为当前原文、译文或罗马音，后续槽可为下一句、译文或罗马音。默认配置为译文，具备下一段预览开关。 [字幕组合源码][subtitles] | 每一行独立取内容。缺少译文或罗马音时，根据开关显示后续提示或留空。关闭共享字幕时，仍可能看见样式自己的字幕 |
| 桌面遥控歌词 | 一组或两组。大字行选原文、译文、罗马音，小字行选自动、译文、罗马音、原文或隐藏。默认一组原文大字加自动小字。 [遥控行规则][remote] | 两组可安排当前与邻句，并分别选择附行。窄浮窗先保证大字行容纳空间 |
| 跨语种或合唱 | 原文加译文、原文加罗马音、罗马音主读加原文，或当前原文＋译文＋下一句。同步的人声对答可由样式用左右或上下角色表现 | 对齐同一歌词条目的时间与内容。双语长行独立换行，双人发声按有据的轨道编排，避免把翻译误当第二个人声 |
| 场景内嵌文字 | 玻璃笔迹、站牌或屏幕是构图的一部分，可另外使用共享字幕 | 同一主句若在场景和字幕都出现，让其中一处承担主要阅读。以字幕保住背光、缩窗和翻译场景的可读性 |

歌词样式、背景、主题、主歌词与字幕排布是可组合的层。正式版内置背景 ID 共六个，对应通用、隐现、莫奈、漫游、Sora 与 URL 嵌入。模式可能有自己的背景或字幕构图。随机样式从勾选的池里按曲选取，尽量避免连续重复，仍保留各模式的参数。它与一首歌内的镜头变化属于不同层级。 [背景清单][modes] · [官方设置][settings] · [官方参数手册][guide]

### 参数怎样搭配

- 日常跟唱用稳定的当前句锚点，留一行低权重预告，词内主要靠颜色或明度推进。缩窄时先收掉装饰和预告，再缩正文。
- 译文阅读保留两块独立的文本宽度。原文负责跟拍，译文可以整句进入。没有逐词数据的译文沿用行时间，缺少翻译时由预告开关决定后续行为。
- 展示型排演先写段落板式，再定文字入场和镜头方向。扑面盖印、拉焦或闪白适合作为段落标点。密集换句仍维持较小位移和稳定视线。
- 场景模式优先控制正文字重、局部对比和阅读方向。背景漂移、光照、粒子及镜头震动使用各自的强度，并通过减少动态档位降级。[官方参数手册][guide]

## 4. 过场怎样衔接

| 层级 | 常见触发 | Folia 实现观察 |
| --- | --- | --- |
| 字词 | 词内进度、语段停顿 | 逐字扫亮、分组入场或立即可读。过快时优先确保正文出现。 [字素时间][grapheme] · [行时序][hints] |
| 句子 | 下句到来、密集回答、重入当前句 | 行栈让位、气泡追加、弧面转到新主句、笔迹在局部换层。固定阅读锚比让整屏移动更重要 |
| 句组与段落 | 主副歌、桥段、前奏、间奏 | 商籁按镜头边界处理旧段与新段，绘光有拉焦式衔接，花火把间奏列入分镜，凝彩可用形状或机位接续。 [商籁][sonnet-transition] · [绘光][lumiere] · [花火][hanabi-transition] · [凝彩][tempera-transition] |
| 手动切换整套样式 | 用户改模式、下一首抽到新模式 | 正式版支持旧层保留，新层准备首帧后启动交接。没有显式准备需求的样式可直接开始，显式准备有 1.5 秒等待上限。源码的柔焦默认包含轻放大、模糊和透明度交接，离场约 360 毫秒，入场约 520 毫秒。 [样式切换][style] · [柔焦参数][softfocus] |
| 背景与换歌 | 封面解码、背景类型切换、整套样式同时变化 | 背景有自己的首帧与最长约 1 秒等待逻辑。随样式一起变更的背景可与样式同时开始交接。绘制顺序让新层盖到旧层之上。 [背景切换][background] |
| 播放位置不连续 | 暂停、拖动、向后跳、缓冲、重复 | 歌词依当前媒体时间求值，交接需要允许中断。验证应分别检查当前句、正在扫的词、旧画面层和字幕。源实现存在持有等待层、跟随已有切换进度及退场兜底。 [层过渡][layers] |

商籁的边界效果包括短模糊、单色错切感和透明度变化。绘光具体分为熄灯、闪白和拉焦，段间空档参与计算时长。花火则把上升、闪切与绽放分给段落。三者的设计共同点是能用时间和段落位置重算镜头，复播时可以回到一致的状态。 [商籁][sonnet-transition] · [绘光][lumiere] · [花火][hanabi-transition]

**整套过场的验收重点**是旧层等待至新内容可用、切换可被下一次操作打断、慢资源有超时回退。样式不同可以有不同镜头语言，但播放状态、歌词位置与字幕来源要继续跟随歌曲。

## 5. 转成 Ripple 自己的设计

Ripple 当前已有 [歌词排演](../src/lyric-layout-stage.js)、[歌词渲染](../src/lyric-presentation.js)、[舞台设置](../src/listening-studio.js)、[播放时间轴](../src/listening-engine.js)、[场景歌词快照](../src/narrative-core.js) 和 [桌面歌词](../src/desktop-lyrics.js)。前几轮已梳理过 [v0.7.27 的逐模式实现](folia-0.7.27-study.md) 与 [v0.7.29 的本地对照](folia-0.7.29-study.md)。下面是结合这些现有入口得出的设计建议。

| 优先级 | Ripple 可以用的手法 | 可见的验收结果 |
| --- | --- | --- |
| 1 | 把样式切换和歌词换句分成两条过渡。画面新层与文本排版就绪后再交接，并用统一的媒体时间采样两层 | 同一瞬间连续切三次样式，最后一次生效。歌曲进度不跳，当前句可读，等待中的旧层会回收 |
| 2 | 保住一条阅读轴，再选择是否加邻句、译文或罗马音。短句优先用短位移与淡变，密集句直接交接 | 中文、拉丁词、组合音标和长译文遇到缩窗时，顺序保持，两层文本不重叠 |
| 3 | 末班雨站给站牌分配新旧两份有界内容，换句在亮度低点交接。雾痕旅途先在实测文字区让湿痕减淡，附行交给底部字幕 | 雨和玻璃质感连续，主句清晰。译文不挤占笔迹位置，向后拖立即出现正确歌词 |
| 4 | 用 Ripple 的现有场景灯光、封面晕染和纸面词排安排前奏、主句、段落转念与间奏。逐曲保存演出偏好和字幕组合 | 暖白唱片馆的颜色与触感贯穿模式。轻动效配置仍保留完整歌词层级与基本转场状态 |

### 建议对照样本

- 以一首含前奏、长句、两句快速应答、间奏与末句后空档的合成音轨为基线。为行级、逐词和无时间纯文本分别保存同一份原句。扩展样本加中文、罗马音、长译文、复合字素与同时间戳对唱。
- 在相同时间点测试顺播、暂停、逐词跳转、向后拖动、切换样式、窗口缩窄和减少动态。将歌词索引、时间与屏幕画面一起比对。
- 验证雨站与雾窗的前景文字、共享字幕和背景可独立切换。对没有逐词时序、译文或罗马音的样本检查回退。每次切换结束应能回到一个稳定画面。

## 6. 虚拟机观察记录

- **环境和版本**　QEMU 的 Alpine Linux 虚拟机，Chromium 158。社区 Web 页的发布弹窗显示 `v0.7.29`。正式版的源码核对固定在 `v0.8.2`。 [Folia 社区版](https://folia-ce.cn/) · [正式版][release]
- **真实播放**　此前在同一虚拟机方案中，用本地导入的 24 秒合成曲《Paper Lantern》验证了逐行歌词。样本含 5.60 秒与 5.92 秒相邻短句。当前报告中的逐词、复杂排版与短句规则另依据正式版相关源码。
- **歌词实验台**　本轮打开「外观 → 歌词动画样式」，在同一界面确认 18 种内置项以及「随机」入口。实验台提供 `Sample` 与 `Live` 预览入口，背景、歌词动画和字幕各自有调节入口。逐个切换 18 种样式后，播放页样式标签均更新为所选名称，样本预览仍在运行。进入字幕页选择三行后，三个行槽均显示。页面还提供独立的和声字幕开关与背景设置。该轮确认选择、预览状态和可配置项，细到逐帧的效果以正式版源码条目为依据。
- **验证范围**　虚拟机使用社区 Web 版，桌面遥控窗口、WebGPU 音频分析和正式版的逐帧转场效果以源码和官方资料为依据。渲染帧率、所有参数组合及桌面设备差异另需专项实测。

## 7. Ripple 已落地的做法

Ripple 用自有的暖白纸面、灯牌、雾窗和舞台构图承接这些规则。下面是同一份测试歌词在实际播放器里可操作的组合。

| 要解决的问题 | Ripple 的做法 | 如何查看 |
| --- | --- | --- |
| 排演中对照样例与真实播放 | 样本和实况使用同一套舞台渲染。样本有独立的播放头，实况读取正在播放的词句。确认应用后保留歌曲和播放位置 | 在歌词排演中切换「样本／当前曲」，预览后选择「应用到舞台」 |
| 每首歌需要不同的画面 | 按歌曲从勾选池选取。候选多于一种时避开刚用过的样式，拖进度保持当前样式。已记住的舞台和字幕在歌曲再次播放时优先应用 | 在「随机排演」中开启「按歌曲轮换」并选候选，也可点「为本曲换一种」 |
| 一条字幕同时承担跟唱、理解和预告 | 场景字幕可用一至三行。首行可选原文、译文或罗马音，后续行可选译文、罗马音或下一句，每种角色只出现一次。常用组合包括原文＋译文、罗马音＋译文和原文＋译文＋下一句。缺少辅助歌词时可开启下一句补位 | 「场景设计 → 底部字幕 → 显示内容 → 自定义每行」 |
| 同一个时间点有多条独立原文 | 共享字幕可单独展示同一时间戳的其他原文，下一句到来时跟随词轨交接。内容来自歌词文件里的独立条目 | 在底部字幕开启「同起原文」 |
| 乐句结束，画面却一直挂着末句 | PV 舞台用同一媒体时间轴识别前奏、间奏和尾奏。只有逐词结束时间明确并且空档足够长时，才判为间奏或尾奏。段落内让字光和粒子缓慢收敛，倒拖回歌词时重新采样当前字句 | 在逐词歌词中拖过前奏、间奏和最后一句，开启减少动态后再比较 |

Windows Electron 实测包含真实音频导入、快速换句、样式轮换、760 像素窄窗、逐曲保存后切走再返回、PV 反向拖动与减少动态。雨站样本在窄窗内按罗马音、译文、下一句的顺序排版，同起原文独立显示，下一句出现时及时消失。排演回归覆盖全部 11 套 Ripple 自有歌词版式、样本时钟、实况应用和关闭时资源清理。

## 8. 8.100.31 的歌词呈现

| 从 Folia 学到的手法 | 在 Ripple 中的呈现 |
| --- | --- |
| 商籁、绘光和花火把字的角色、段落与音乐空档分开安排。 [商籁][sonnet] · [绘光][lumiere] · [花火][hanabi] | **留光分镜**把当前行留在同一块纸面上，邻句退到旁边。根据时间和句尾标点划分阅读段落，通过词组显字、主词着色和细微焦点移动交接。识别间奏和尾奏时使用真实逐词结束时间，换到行级歌词时仍可按段落阅读。 |
| 群唱用位置和显字时机建立对答。 [群唱][cappella] | **合唱信笺**读取同一时间戳下两条不同原文，两条各用自己的逐词数据和附行。宽窗并列、窄窗上下排。连续的问答用位置区别，歌词文件里的独立时间线决定是否同时显示。 |
| 版式等候首帧，换句仍跟媒体时间走。 [样式切换][style] | 切换排演时，旧版式保留自身字形、排版和扫亮。经过新一句或拖动进度时，仍用同一媒体时间刷新新旧层。连续切换会回收已退出的层，减少动态时即刻交接。 |
| 桌面歌词把主要阅读行和补充行分别配置。 [遥控行规则][remote] | 桌面歌词的「自定义大小字分组」支持一组本句或两组本句与下句。每组分别选择原文、译文或罗马音。缺少主要语言时优先回退原文。紧凑窗口让出下一句附行，本句译文和罗马音使用整句出场。 |

「设计舞台 → 排演预览」的样本可直接查看合唱和段落空档，也可切到当前曲。Windows 实测覆盖同起原文各自扫亮、密集短句、长句换行、间奏与尾奏、倒拖、连续换样式、桌面歌词保存以及减少动态。

## 9. 让镜头在唱词前回位

Folia 的花火为段落空档安排独立镜头，绘光的入场和退场长度受两侧段落约束。Ripple 沿用现有的歌词时间轴，用写明的词尾和下一句起点判断可展开的区间。同起的歌词有一条缺少结束时间时，镜头保持阅读构图。 [花火分镜][hanabi] · [绘光转场][lumiere]

在「设置 → 画面 → 智能场景导演」开启后，末班雨站在长间奏拉开取景，雾痕旅途在车窗边缘增加暖光。两者都在下一句进入前收回。只有按行计时的歌词仍可为场景换景提供段落边界，固定机位和舒适动效会保留各自的运动限制。

普通沉浸场景复用歌曲的慢能量包络。导演先积累稳定的变化，再等段落交界。安静、跟随音乐和充满活力默认至少驻留 42、34 和 24 秒的歌曲时间。每首歌可以保持当前搭配，也可以排除当前类型。手动选景和歌曲绑定优先，离开一首带临时搭配的歌时回到此前的默认画面。

## 10. 舞台实时调光和歌词焦点

这一轮对照用户提供的《歌词视觉与粒子动效·逐帧拆解报告》。第 5–6 页的长音和阅读轨道、第 7–8 页的粒子分层，以及附录中 P、T 两组画面的焦点交接，对应 Ripple 的三处实现。

| 观察 | Ripple 8.100.37 |
| --- | --- |
| 长音中的字形位置稳定，亮区沿词内移动 | PV 先测量完整词形，结合纸面宽度换行。以真实词起止驱动扫亮。常用扫亮样式下，只有逐行信息的歌词整句呈现。译文保持稳定，完整原文可由屏幕阅读器读取。 |
| 旧句退开时，新句先获得清晰的读区 | 相邻句可短暂交叠，新句始终更醒目。密集短句和跳播直接定位。段落留白之后，当前句独占文字焦点。 |
| 微尘、短光尾与主灯各自承担不同作用 | 光色在整个播放页延展。微尘低对比并保留密度上限，真正跨到有留白或重音的新句时最多发出三条短光尾。拖动或切歌会清除上一段的轨迹。 |

「设计舞台 → 灯光与粒子」可在当前舞台直接试听和调光。末班雨站、雾痕旅途、霓虹后巷和天际灯谱的「场景设计」保留各自的雨量、景深、字迹或灯牌等参数。连续拖动期间刷新画面，保存按场景归属。

## 11. 持续调节和整页光线

8.100.38 继续对照报告第 2–6 页、第 11 页与附录 P、T 帧。PV 的光场填满播放视图，歌词测量范围退到控件和字幕以内。打开微调时，歌词让出设置面板的空间，预览保持清晰。连续拖动直接用新参数绘制，整页交叠只用于样式或歌曲切换。

「设计舞台 → 舞台镜头」提供字幅、镜头节奏、幅度和粒子密度。歌曲暂停时，字幅和粒子仍可调。镜头节奏在切句时生效。「灯光与粒子」里可继续调整光效、辉光、色相等参数。场景设计使用各场景自己的灯光、镜头、雨量和玻璃属性，快速拖动时每一帧按最新输入绘制。

末尾带括号的短语在叠句样式中排列成较小的副行，保留原词与原始时间点。逐词歌词的亮色在稳定文字上推进。只有测得真实人声空档时，才在下一句前提前最多 150 毫秒发出短尾光，亮度在新句开始后收敛。对于只有逐行时间的歌词，明显较长的行距可在切句时引发短尾光。跳播和减少动态保留文字可读性与真实扫亮。

## 12. PV 的光照与粒子分层

8.100.41 依据逐帧报告第 7–8 页，把整页光线、常驻微尘和歌词触发的亮点分别处理。暖主光与冷反光从不同方向扩散。光的柔边由小纹理缓存承担，色相变化时才重新生成。光线铺过整个播放器，字区沿用独立的测量和亮字时序。

远处微尘慢而柔，中层保留较清楚的小点，少量靠近镜头的光点移动较快。根据歌词、翻译和操作区的位置渐退。每一帧最多 43 个背景光点。只有可识别的真实主词起点可以发出局部细光，每次最多 8 点。唱词之间的已知空档可保留最多三条短尾光，时间跨越由媒体时钟决定。

固定镜头、粒子密度和减少动态分别控制构图、装饰和动感。暂停保留当前亮字进度，切歌与跳播清理之前的事件。

## 13. PV 的合唱与短句交接

8.100.42 把同一时刻的两条不同原文放入独立的阅读区域。自动适配开启时，宽窗并排，窄窗上下叠放。两条原文分别保留自己的词时间和亮色进度，翻译顺序跟随原文。重复的歌词记录只占一个位置。

下一句开始时，当前两条同时交接。只有两条都有真实的结束时间，才用较晚的句尾计算人声留白和短尾光。歌词跳播后立刻按目标时间呈现，减少动态时继续显示真实扫亮。

## 14. PV 的错时合唱

8.100.43 根据不同原文的实际词段识别错时合唱，需要至少 180 毫秒的重叠唱词。句中停顿不计入重叠时长。先起的一条会在第二条入场前移出位置，随后各自扫亮。一条唱完后淡出，另一条继续按原时间唱完并逐步回到中间。两条都有明确的时间时，用较晚的一条判断段落留白。

PV 自动适配在宽窗分两栏、窄窗分上下两行，翻译区预留双行空间。局部细光跟随触发它的声部，两个声部共用同一粒子上限。「合唱信笺」也按这组时序提升或放下声部。跳播直接呈现目标时刻的唱词，减少动态时使用稳定构图和真实扫亮。

## 15. PV 的副歌词组合

8.100.44 把现有的副歌词选项接入 PV。原文使用舞台的逐词时间，译文和罗马音分别读取各自的歌词字段。下一句在独立附行提示，合唱横排时每条附行对准对应声部。窄窗把同类附行上下排，设置面板打开时字幕和原文一起让出空间。

字幕带按歌曲可用的语言预留高度，在进入合唱或遇到缺译文的一句时稳定主词位置。顺播换句使用短暂淡入与小幅移动，时间跟随播放头。快速短句收起预告，拖动与减少动态即时显示目标字幕。

## 16. 拖动时预览唱词

8.100.45 让文字舞台在拖动主进度条时按滑块位置绘制歌词，逐词高亮仍使用原词时间。真实媒体时钟继续负责声音、灯光节奏和全局播放状态。舞台用贴近滑块的小时间标提示这段预览，轨道上的细刻线对应实际播放点。

浮动歌词卡按帧跟随指针，主进度条与迷你播放器共用同一时间映射。松手提交一次跳转，Esc 和指针取消回到实际位置。重新选曲后，原来那首的拖动目标随之清理。

[release]: https://github.com/chthollyphile/folia-major/releases/tag/v0.8.2
[release729]: https://github.com/chthollyphile/folia-major/releases/tag/v0.7.29
[modes]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/types/visualizerModes.ts
[guide]: https://github.com/chthollyphile/folia-site/blob/master/docs/guide/lyrics-animation-tuning.md
[playback]: https://github.com/chthollyphile/folia-site/blob/master/docs/guide/playback-and-lyrics.md
[settings]: https://github.com/chthollyphile/folia-site/blob/master/docs/guide/settings.md
[grapheme]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/utils/lyrics/graphemeTiming.ts
[wrap]: https://github.com/chthollyphile/folia-major/pull/1263
[hints]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/utils/lyrics/renderHints.ts
[subtitles]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/utils/lyrics/subtitleOverlayLayout.ts
[remote]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/utils/remoteLyricLayout.ts
[style]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/styleTransition/VisualizerStyleTransition.tsx
[softfocus]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/styleTransition/softFocus.ts
[background]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/styleTransition/VisualizerBackgroundTransition.tsx
[layers]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/styleTransition/layerTransition.ts
[still]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/still/entry.tsx
[classic]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/classic/entry.tsx
[cadenza]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/cadenza/cadenzaPlacements.ts
[partita]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/partita/partitaLayout.ts
[fume]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/fume/fumeArticleLayout.ts
[monet]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/monet/monetRailLayout.ts
[cappella]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/cappella/cappellaReveal.ts
[tilt]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/tilt/entry.tsx
[claddagh]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/claddagh/claddaghLayout.ts
[diorama]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/diorama/dioramaSceneLayout.ts
[pendolo]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/pendolo/pendoloGeometry.ts
[sonnet]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/sonnet/sonnetTypographyRoles.ts
[sonnet-transition]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/sonnet/sonnetTransitions.ts
[tempera]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/tempera/temperaEnterStyles.ts
[tempera-transition]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/tempera/temperaTransitions.ts
[lumiere]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/lumiere/lumiereTransitions.ts
[hanabi]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/hanabi/hanabiProgram.ts
[hanabi-transition]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/hanabi/hanabiTransitions.ts
[nebbia]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/nebbia/entry.tsx
[machi]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/machi/engine/lyricScreen.ts
[metaphor]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/components/visualizer/metaphor/entry.tsx
