# Ripple 8.100.74 设计与复验

## 哪些内容应该一直留在眼前

看实拍时发现，收起播放器控件后，画面上偶尔只剩一个设置按钮。反过来，打开控件时又找不到当前场景名。现在让播放状态、场景名和换景箭头在控件显示时一起出现，观景时一起让出画面。侧栏默认仍然展开，窄栏状态由听众选择并记住。

- [Spotify 桌面端](https://newsroom.spotify.com/2023-06-20/spotify-desktop-experience-redesign-your-library-now-playing-views-customize/) 给了分配曲库和正在播放区域的思路。Ripple 收窄的是导航区，避免占用歌词空间。推荐页用首曲和短曲列消化不同数量的歌曲。
- [Apple 材质指南](https://developer.apple.com/design/human-interface-guidelines/materials) 与 [Windows Acrylic](https://learn.microsoft.com/en-us/windows/apps/design/style/acrylic) 用于判断玻璃应该放在哪一层。此前浅色主题把整幅场景压到很低的不透明度。现在保留完整场景亮度，让顶栏、播放控制和自动配色歌词各自解决局部对比度。
- 参考 [HarmonyOS 7](https://consumer.huawei.com/cn/harmonyos-7/) 的光影反馈，唱片封面上的高光围绕鼠标接触处移动。连续移动只在绘制帧更新一次。参考 [W3C 指针目标尺寸](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) 调整窄栏按钮和换景箭头的可点范围，实测还会检查它们与唱片入口、观景工具的间距。

## 场景首先要跟得上音乐

[Folia 的版本记录](https://folia-site.vercel.app/guide/changelog) 提供了歌词与场景联动的参考。保留 Ripple 的独立设计和原有 25 景。低鼓触发黑洞周围的扭曲，流银的变化由曲面与倒影表达。夜景靠暖窗与水面体现距离，雨站和后巷用立体招牌与湿地面的视差。雾窗保留手写数据和笔顺，缩短字形数据、着色器与字体之间的串行等待。画面不写入音色。

对照 [MDN 的异步着色器编译说明](https://developer.mozilla.org/en-US/docs/Web/API/KHR_parallel_shader_compile) 与 [web.dev 动画性能建议](https://web.dev/articles/animations-guide)，按需准备着色器，合并黑洞积分循环，缩短第一次进场时等待程序链接的时间。新画面尚未就绪时保持旧画面，正常准备好后立即交接，超时仍能释放过渡资源。

## 怎样理解数字

- 本机开发环境以独立配置进入小窗，每约 90 毫秒检查一次「引力光井」是否激活。修改前 5 次分别为 8391、5063、5146、5532、5221 毫秒，修改后 4 次为 1856、1903、1967、2331 毫秒。排除跨越代码修改的一次。中位数从 5221 降至 1935 毫秒。这测的是特定场景的首次激活，受显卡、缓存和并行任务影响，不能视为整机启动或平均帧率。
- 初次打包的四景连切出现了画布尚未就绪、过渡图已消失的窗口。首次采样有 21 次未覆盖记录。修复后重新打包，检查时同时要求播放器控件保持隐藏。采样计数不等同于导出视频帧数。
- 手机遥控的旧实现随机挑选端口。占用第二次启动的候选端口可重现启动失败。现在让操作系统在绑定时分配空闲端口，并在本机连续重启五次，逐次核对分享地址和状态接口。这项测试不涵盖不同路由器或手机的互联。
- 桌面测试采用隔离配置、内置曲目和受控曲库数据，未读写听众正在使用的播放队列。推荐页测试验证布局与操作，不代表平台实时版权、会员权益或服务可用性。
- 复查可执行 npm test，桌面测试使用 node tools/qa-desktop.cjs --series=review74 --only=interface-flow,daily-picks,browse-player,light-show,city-lights,writing,paper-proof,weather-stability。录制需另设 RIPPLE_RAIN_REEL=1 与 RIPPLE_FFMPEG 路径，单独运行 pulse-reel。详细结果见便携包同目录的 package-source-check.json。
