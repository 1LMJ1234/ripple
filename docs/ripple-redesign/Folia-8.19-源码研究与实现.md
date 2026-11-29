# Folia 源码研究与 Ripple 8.19

本轮参考固定版本 [Folia v0.7.17](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17)，对应提交 `a3574a784cb20972ac85edfd71449b1eb848ea7f`。原提示词的 v0.7.16 是此前基线，本轮明确使用后续版本。通过 GitHub tree/blob API 读取指定版本文件，研究快照在 `docs/folia-reference/`，不打进应用。

## 实际研读内容

| 原文件 | 机制 | Ripple 中采用的设计 |
|---|---|---|
| [PosterWall.tsx](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/PosterWall.tsx) | 镜头 transform 与可见条目更新分开，按帧合并；可见区域裁剪 | 固定海报场、translate3d 镜头、单 RAF、分段可见节点更新；拖动不反复测量海报 |
| [useLatticePosterSelection.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/useLatticePosterSelection.ts) | 显式选中状态 | 使用稳定歌曲键，悬停意图延迟、保留区和真实指针位移解锁 |
| [useLatticeWallHandoff.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/useLatticeWallHandoff.ts) | 交接前先对齐镜头，交接过程按会话和阶段稳定 | 切回墙面先就位当前封面；一份可取消的视图过渡，以封面作为共享视觉锚点 |
| [sonnetTransitions.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetTransitions.ts) | 场景进入／退出由媒体时间计算，跳转结果确定 | 字素入场、行进度和轻微镜头平移由现有媒体时钟计算，暂停／跳转不依赖墙钟重播动画 |
| [sonnetCameraTracking.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetCameraTracking.ts) | 语义目标与装饰分开，真实词时间用于镜头插值 | 阅读与舞台分开；有真实词时间才显示词进度，LRC 只做装饰入场 |
| [sonnetTypographyLayout.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetTypographyLayout.ts) | 字素、分句和排版角色 | 中文按字素显示，复杂连写脚本保留整句；长句缩小并可滚动 |

另读 `latticeModel.ts` 和 `bravaisReflowMotion.ts`。v0.7.17 发布说明中的保留原视图、当前海报暂停／继续、平滑滚轮、将浏览设置收起等，与此次用户请求相符。

## 独立实现与验收边界

没有安装运行 Folia，本轮不声称复现 Folia 的完整摄影机、3D 翻牌、语义分句、性能或所有舞台效果。Ripple 使用自己的暖白／暗夜界面、SVG 唱机、现有歌词和播放引擎。视图间的连续切换采用 Chromium View Transition 的封面位置与尺寸过渡，并保留可中断和减少动态效果的路径。

歌词舞台采用三个行构图、字素入场、真实行进度、封面与余韵层。歌词阅读是独立页面，阅读、诗页、演出是三种正文布局，均能滚动查看和点击定位。普通 LRC 不提供真实词时间，装饰入场不能被当作逐词跟唱。

原生验收使用隔离配置、合成 WAV 和原创测试封面。它能验证真实媒体、点击／拖动／键盘、布局、资源和异常；不能替代用户正常曲库、真实账号或不同 GPU 的实际体验。最终证据见 `AUDIT-8.19.0.md`。
