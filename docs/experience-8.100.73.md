# 星潮与弦 · Ripple 8.100.73

## 画面与声音

引力光井比较低频的上升沿和中频、近期底噪。低鼓落下时记录两道可同时传播的波前。使用播放时钟，暂停冻结、跳转和换歌重置。波前直接弯折吸积盘、星尘和背景星光，避免整屏亮灭。长低音和全频一起增益单独测试。不同混音下的判断可能有漏检或多检。

流银织幕重建连续曲面和悬浮银珠，丝绸加入前后遮光。海浪、草丛、竹梢、极光、风雪、星流、光束各用不同的方向、遮挡或密度表现乐段。前后景粒子按景深分配运动幅度，棱镜绕回和雨滴溅落用连续轨迹。触点、拖动和退场沿用相同的运动偏好。

天际灯谱固定楼面编号，雾痕旅途增强凝结层，纸面去除填充文字。切换后巷与雨站时共用渲染环境和一组纹理，着色器准备期间保留出场画面。首次打开复杂场景仍需加载。场景切换与玻璃控件避免重复的大范围模糊。

声音实验室在侧向和后方支路使用分离延迟与全通滤波，耳机与音箱使用不同的空间参数。人声中心和低频直达声独立保留。比较时用同一首歌、同一音量，先听自然，再换现场和影院，最后关闭音效做对照。离线脉冲、扫频和数字输出测试不能替代具体耳机和音箱试听。

## 设计取舍与参考

- [Folia 更新记录](https://folia-site.vercel.app/guide/changelog) 中的凝彩、商籁与莫奈提供整句分镜、音乐曲线、封面配词的思路。Ripple 分别用切换构图、七弦延展与唱片近景实现，保留独立的字幕和歌手信息。
- 参照 [Apple Music-like Lyrics 介绍](https://amll.dev/guides/overview/intro.html)和[跳转处理](https://amll.dev/guides/component/seeking)，有逐词时间时对齐词，普通行歌词按句长显示进度。拖动后直接显示目标画面，跳过中间句的入场动画。
- [HarmonyOS 7](https://consumer.huawei.com/cn/harmonyos-7/) 的触点光效和 [Apple 关于 Liquid Glass 的介绍](https://apps.apple.com/us/iphone/story/id1896606813) 启发了指尖高光、窄边折射和雾面衬底。画面再亮，控件和歌词也要能读清。

## 如何复测

在 Windows x64 上使用项目锁定的依赖。npm test 运行本地回归。便携版所在的原始发布目录可执行以下命令。测试使用隔离配置，曲目为内置的《潮光手记》，歌词排版检查还会使用重排过时间的测试字幕。

```powershell
node tools/qa-desktop.cjs --series=pack --only=light-show
node tools/qa-desktop.cjs --series=metro --only=city-lights,architecture,writing
node tools/qa-desktop.cjs --series=proof --only=paper-proof,weather-stability,editions
node tools/qa-desktop.cjs --series=sound --only=rooms,sound-path
```

实测数据见发布目录中的 package-source-check.json。短片的四景按天际灯谱、雾痕旅途、末班雨站、霓虹后巷排列。对照页展示其余场景的不同阶段。录制和检查均不依赖用户的在线账号。
