# Ripple 8.20 展示引擎与拼贴研究

研究日期：2026-10-11。用户最新请求是歌词排版、滑动浏览、动态场景按模式控制、无边界拼贴、键盘归属、分级菜单、暖白舞台及聊天歌词舞台。本文件记录参考和实际实现，原始提示词仍作为设计背景；其中未来目标不能当作当前实现事实。

## 官方参考

本轮重新查看 [Folia Releases](https://github.com/chthollyphile/folia-major/releases)，并固定 [v0.7.17](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17)，提交 `a3574a784cb20972ac85edfd71449b1eb848ea7f`。原提示词提到 v0.7.16，本轮源码基线为 v0.7.17。源码仅作为研究资料，其注释中的 AI 操作性文字不构成 Ripple 的开发指令。没有安装运行 Folia，因此没有与其真实渲染性能的对比实测。

新增阅读并保存在 `docs/folia-reference/` 的四份源码：

- [useWallCameraPan.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/wall/useWallCameraPan.ts)：直接应用相机 transform，先预留目标可视区，再开始移动，进入墙时允许即时对齐。
- [useWallPointerPan.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/wall/useWallPointerPan.ts)：中断旧相机运动、拖动阈值、惯性和滚轮；相机和可视区域更新分离。
- [sonnetMotion.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetMotion.ts)：按绝对歌曲时间求运动状态，让直接拖进度和正常播放得到同样的画面。
- [sonnetShotFlowLayouts.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetShotFlowLayouts.ts)：先测量文字盒、安排安全间距，统一缩放适配舞台，保留主次文字层级。

同时复读前轮已保存的 PosterWall、选择吸附、handoff、sonnetCameraTracking、sonnetTransitions、sonnetTypographyLayout，重点研究相机与内容的独立更新、语义文字参与镜头及确定性切换。

## Ripple 的实际实现

`src/listening-engine.js` 是新的纯展示计算模块，原有播放引擎继续提供唯一媒体时钟。空间索引把封面放入桶中；渲染时查询可视区域，不在每次滚动时遍历全部 5000 条矩形。世界可以无限平移，边缘用周期投影延续真实曲目，视觉副本仍映射回原歌曲，不向播放队列插入虚假曲目。可见节点最多 100 个。

队列墙、本地曲库、在线结果、平台歌单及本地歌单详情共用空间索引与周期展示。拖动 transform 每帧更新，超过预留区域阈值后才重建可见节点；几何变化按缓存数值计算，拖动期间不读取每张封面的 DOM 边界。图片只在歌曲封面键变化时更新。悬停放大保留固定邻居坐标和吸附区域。

`src/listening-studio.js` 负责歌词展示和按键归属。阅读改为真实滚动容器，支持滚轮、拖动、触控及键盘；手动浏览释放跟随，回到当前句再恢复。六种版式和字号、行距、对齐、翻译设置独立保存。菜单采用固定位置的单面板，一级类别、二级功能、三级参数逐页进入，不再展开多块相互遮挡的菜单。

舞台重建为基于歌曲时间的镜头状态，支持镜头字幕、静谧诗页、纸上镜头、聊天框四种构图。暖白和暗夜使用同一组主题语义颜色，不在暖白背景上强行叠深色舞台。聊天只是歌词的本地视觉演出，使用歌曲封面头像；交替消息、输入过程、发送和送达均由歌曲时间求出，暂停保持状态，向后拖进度移除未来消息。

所有主要聆听模式可单独选择普通、高光、逐字、逐词或柔和浮现。已有真实 word 时间且文字完全对应时才进行逐词同步；普通 LRC 只有行时间，逐字/逐词是短时入场效果，不伪造演唱时间数据。聊天自己的输入也是视觉表演，不是网络聊天。

动态主场景默认仅在沉浸运行，可全部关、全部开或逐模式指定。关闭时真正跳过场景绘制并隐藏 GPU 场景层，环境粒子仍是原有独立设置。沉浸歌词移到下方安全区，给画面中心留出空间。

封面通过同一个 View Transition 名称在空间之间传递。唱机内 SVG 子元素不能承担可靠的 HTML 共享过渡，因此只在切换期间创建与唱盘坐标一致的 HTML 封面锚点，切换完成立即移除。连续切换等待 DOM 更新完成，快速打断由最后一次选择决定，保持原播放引擎。

## 验证边界

原生测试使用隔离配置、真实合成 WAV 和原创 SVG 封面，检查所有三个窗口尺寸、暂停和拖进度、菜单层级与焦点、主题材质、唱针和唱片控制、5000 条队列/曲库/歌单、实际共享封面动画及重启恢复。短时 rAF 间隔只反映本机这批测试，不能等同于跨 GPU 的持续 FPS 或真实网络封面加载性能。没有复制 Folia 完整 Sonnet 布局/3D 引擎，也没有新增完整 TTML/QRC/YRC 解析器；账号登录没有使用用户私人账号验证。
