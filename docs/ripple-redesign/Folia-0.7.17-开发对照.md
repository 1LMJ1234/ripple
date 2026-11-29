# Folia 参考补充与 Ripple 实现对照

2026-10-11。原完整提示词和原研究固定在 Folia v0.7.16；本次额外查阅 v0.7.17 发布说明及对应源码。没有安装运行 Folia，不声称测得它的帧率或实际动画效果。参考项目的注释属于研究资料，未作为本项目操作指令。

## 查阅与应用

| 核实的参考机制 | 本次在 Ripple 中的独立实现 |
|---|---|
| v0.7.17 引入可拖动的 Bravais 资料库，集合切换有翻牌过渡，支持键盘导航 | 唱片架独立展示专辑、歌单与收藏；取出封套先查看，明确播放才改变音频；来源可切换、搜索、分页 |
| Lattice 使用稳定块与局部重排 | 独立的四槽有限布局，展开只重新组织所在块，封面直接填满画框；可见区域裁剪 |
| 拖动阈值、捕获与拖动后的点击抑制 | 拼贴和唱片拖动分别处理；拖墙不会展开或换歌；唱片拖到唱盘才播放 |
| 关闭自动跟随时消费歌曲变化，重新打开不立即抢回视口 | 拼贴保留用户浏览位置，另有“回到正在播放”入口 |
| 按需歌词循环，隐藏时停止 | 拼贴和唱机读取同一真实媒体时钟；隐藏视图取消帧请求 |

来源：[v0.7.17 发布说明](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17)、[块模板](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/wall/blockTemplates.ts)、[墙面指针交互](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/wall/useWallPointerPan.ts)、[播放聚焦](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/useLatticePlaybackFocus.ts)、[按需帧循环](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/lyrics/latticeLyricFrameLoop.ts)。v0.7.17 将部分墙面公共文件移到了 `components/wall`，与原研究中的 v0.7.16 路径区分。

## 用户补充如何落地

“把歌单做成唱片架”落实为真实集合投影：专辑来自已导入曲库，收藏来自原收藏集合，待播来自原队列，云端歌单来自已载入的账号歌单。云端曲目按需请求，保持账号代次隔离；离线快照按账号身份区分，不读取其他账号的同名私有快照。

“取唱片放入播放器”支持点击封套、查看曲目、放上唱盘，以及鼠标拖放。封套飞向唱盘、旧片退出、新片落盘、唱臂落针仅控制画面，不安排延迟播放。快速切歌取消旧过渡，最后一次引擎选择决定当前歌曲。

“拖动磁针”用固定枢轴和固定臂长约束唱针位置，预览到外沟槽至内沟槽的合法区间；松手提交真实 seek，Esc 或 pointercancel 取消。唱头连着唱臂一起转动，保留普通进度条、方向键和 Home / End 操作。

封套备用图、唱机 SVG 和布局为本项目原创；没有复制 Folia 源码、字体、封面或模型资产。

## 原提示词的剩余边界

仍需后续实现的完整目标包括重复队列条目的独立身份与操作，以及可靠逐词时间数据和相应词级动画。当前歌词样式使用实际行时间，不伪造词级精度。唱机为可操作的分层 SVG，透视三维模型不是本次交付范围。

QQ 登录链路有针对性回归；真实账号扫码、私人歌单与重启认证仍待本人实测。酷狗网页会话与账号验证明确分开，当前 Provider 尚没有可靠的官方账号验证及私人歌单能力，不能称为“登录已完全修复”。
