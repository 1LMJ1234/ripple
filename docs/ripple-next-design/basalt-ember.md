# 焰息熔谷

在「设置 → 画面 → 场景浏览」搜索「焰息熔谷」。在「环境粒子」选择「凝火鳞屑」可让碎屑从河岸飞出。画面预设「焰息熔谷」可一并应用场景、灯色和粒子。

在「画面 → 效果微调」拖动熔岩速度、冷却壳比例、岩缝光度、热扰动与碎屑数量。速度为零时保留当前河面与碎屑姿态。点击裸露河面可触发一段沿河传播的光纹。岩块、歌词、封面和控件会挡住点击。

## 地形与受光

河道嵌在低于岸线的地形网格中。近岸流速更慢，深灰冷壳之间留有炽热的接缝。夜间冷壳形态和堤岸关系参考了基拉韦厄熔岩记录，场景网格、纹理与预览均由 Ripple 渲染。 [USGS 夜间熔岩河观测](https://www.usgs.gov/media/images/kilauea-volcano-fissure-8-flow-night) · [USGS 河道观测](https://www.usgs.gov/media/images/fissure-8-lava-channel)

岩石的法线、粗糙度与到河面的距离共同决定受光。高温像素写入单独遮罩，与场景深度一起限制热扰动。屏幕空间扰动是对热空气的视觉近似。歌词、侧栏和播放条绘制在其后。

低频缓慢推高流速。中频沿河照亮局部岩缝。高频为新生碎屑补一小段亮光，碎屑随后下落并冷却。低、中、高频复用主播放器的分析结果，较窄的持续频段也能改变其对应材料。只有检测到瞬态才会增加一小批碎屑。暂停播放时仍能看到微弱的自然流动。

## 渲染与验收

低、中、高档共用构图，各使用独立的网格精度。低档关闭热扰动。图形上下文丢失时使用原地形的二维投影，恢复后重新启用三维。鳞屑池上限为 12、28、48，热扰动最多使用一个离屏缓冲。

`npm.cmd test` 验证地形、拾取遮挡、遮光衰减、止动、确定性及对象池上限。`tools/run-next-stage-qa.js` 的 `basalt` 模式在独立 Windows 配置中核对实际安装包、现场调参、图形上下文恢复、场景切换和窗口缩放。可使用 `RIPPLE_BASALT_MUSIC` JSON 数组指向本地音乐样本，设置 `RIPPLE_BASALT_SOAK=1` 后记录至少 60 秒的帧间隔与 GPU 计时。

本机验收用到一个钢琴录音、一个管弦配乐和一个电吉他摇滚录音。`cyber-low`、`cyber-mid`、`cyber-high` 三个合成 WAV 用于逐频段核对。 [Kimiko Ishizaka 演奏的《哥德堡变奏曲》咏叹调，CC0](https://commons.wikimedia.org/wiki/File:Goldberg_Variations_01_Aria.ogg) · [Kevin MacLeod 的《Volatile Reaction》，CC BY 4.0](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400039) · [Kevin MacLeod 的《Big Rock》，CC BY 4.0](https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100305)

在本机 Windows、RTX 3070 Ti Laptop 显卡与 1180 × 780 的可见窗口中，记录了 61 秒摇滚播放。构建验收覆盖实际滑条拖动、50 次场景切换、缩放、最小化恢复和图形上下文恢复。该结果对应这台机器的显卡、窗口与质量档。
