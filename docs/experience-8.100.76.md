# 歌词、粒子与乐段

参考了 Folia 的[歌词动画视觉效果器](https://folia-site.vercel.app/developer/visualizer)、[歌词动画参数说明](https://github.com/chthollyphile/folia-site/blob/master/docs/guide/lyrics-animation-tuning.md)和[调谐发布记录](https://github.com/chthollyphile/folia-major/releases/tag/v0.8.3)。Ripple 采用自己的词时、分频与绘制代码，吸收了逐字节奏、角色反应与副歌强化彼此分工的思路。没有打包 Folia 的代码或素材。

## 实现取舍

- 同一份时间轴驱动字面填色、长音、像素猫口型和粒子起点。每个发音片段在自己所在的字上释放火星、星点或金箔。上一句仅保留短时的数字坐标，跳播和切歌时清空。遇到超短句或不合适的字号，优先保证阅读。
- 在歌词重复段前逐渐抬起景物。单靠重复文本只能打开部分场景。持续的音乐变化更明显，音量瞬时起伏不直接改变整屏亮度。一次性强音有时不会被视为高潮，也无法保证每首歌的主副歌都被准确识别。
- 渡口用天空和水面的一致映射。夜航用夕阳、月亮、银河和多层楼窗错开过渡。长卷用朱日、山谷、江河和飞鹤拉开构图。声音配置保持独立。
- 天台和渡船按当前控制栏高度提前留出空间，长句行内也给倾斜的字角预留边距。
- 进入场景菜单时准备字体和图层，夜航分步绘制城市并复用两档画幅，长卷分批恢复后台绘制的图层。空闲时抽样准备首帧。快速点选时只留两层，前景首帧未完成时让上一景继续覆盖。首次打开舞台仍需程序初始化，大图上传、系统负载与字库会影响帧间隔。

## 复验

1. 使用 npm test 运行单元检查。生成菜单预览可用 node node_modules/electron/cli.js tools/render-illustrations.cjs。
2. 打包后用 node tools/qa-desktop.cjs --series=pack --only=light-show 进行实播与受控对照。另用 metro 和 flow 两个不同目录分别运行 city-lights 和 interface-flow。重复测试时更换目录名。
3. 将 RIPPLE_FFMPEG 设为可用的编码器路径，RIPPLE_ART_REEL 设为 1，执行 node tools/qa-desktop.cjs --series=reel --only=pulse-reel。录屏包含原声和两次切景。保留 RIPPLE_FFMPEG，运行 node tools/build-music-tour.cjs metro pack 生成离线对照页。
4. 三个场景的五幅歌词对照图使用同一合成词时和播放时刻，分别改变音乐特征。额外检测字间空隙、长音发射、跨行余粒、回拖清除、暂停与舒适动效。真实录制独立于这些受控数据。
