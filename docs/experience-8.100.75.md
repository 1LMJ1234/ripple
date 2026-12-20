# 三个场景的取舍与复验

## 从公开资料到 Ripple 的设计

- [Folia 发布说明](https://github.com/chthollyphile/folia-major/releases/tag/v0.8.3) 介绍了「调谐」里的像素角色、歌词和关键词动作。Ripple 把角色放在天台，歌词先按选择的字体测量，字号合适时再制成逐句复用的点阵字形。星、心、雨和睡意只由本机歌词时间触发，快句、长段和舒适动效走简化显示。
- [Folia 体验页](https://foliapro.cn/) 的「花火」和逐字动效启发了渡口。Ripple 的烟花有上升段、重力和余烬，水面采样同一帧天空，副歌改变焰火展开的层数。字旁微光受当前音节位置约束。
- [Folia 更新记录](https://folia-site.vercel.app/guide/changelog) 对「商籁」的介绍提到线条与填色依次铺开。金箔长卷用这一思路组织山形、云纹、鹤翼和唱词下的金线。三个场景均使用 Ripple 自绘的图形、独立的歌词动作和现有音乐分析，未引入 Folia 的代码或素材。

## 技术边界

三景都读取播放器的媒体时间、低中高频、乐段和手势。声音设置由听众控制。切换场景时沿用两层交接，后台线程可提前在画布上绘制渡口、屏风等复杂底图。后台能力不可用时，播放器仍能在本地直接绘制。首次使用时的字体和纹理准备可能带来短暂停顿，实际表现会随设备改变。

## 复验方法

1. 执行 npm test，检查注册表、缩略图、字时、歌词关键词、跨语言文字和简化动效。源码包包含渲染程序和预览图。如需重绘预览，安装桌面开发依赖后在项目根目录执行 node node_modules/electron/cli.js tools/render-illustrations.cjs。
2. 运行 node tools/qa-desktop.cjs --series=demo75 --only=interface-flow,light-show,city-lights。在独立资料目录中覆盖小窗、宽窗和高分屏，检查长句、译文和播放不中断。针对六种场景歌词，额外核对低中高频分别变化时的画面、固定输入重绘、暂停、跳转与舒适动效。
3. 设置 RIPPLE_ART_REEL=1 和 RIPPLE_FFMPEG 为本机编码器路径，再执行 node tools/qa-desktop.cjs --series=film75 --only=pulse-reel。分三段依次播放，每景 16 秒。录像使用内置歌曲的真实音频信号。对照图则固定时间、单独改变音乐参数，方便查看构图差异。
4. 便携包目录中的 package-source-check.json 记录了实测值与摘要。单次设备结果不能保证所有设备、所有歌词和所有歌曲都呈现相同效果。
