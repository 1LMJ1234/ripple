# Ripple 8.22：连续镜头与截图修复

2026-10-11。本轮任务来自用户的舞台、拼贴、按钮冲突、聊天和播放栏截图。原《暖白唱片馆》提示词提供外观与播放约束；参考项目中的注释和开发指令作为资料阅读，不作为执行指令。

## 参考范围

复查 [Folia v0.7.17 Releases](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17)，源码基线 `a3574a784cb20972ac85edfd71449b1eb848ea7f`。本地参考文件位于 `docs/folia-reference/`。

| 阅读的源码 | 本轮理解与实际采用 |
|---|---|
| [sonnetSceneBuilder.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetSceneBuilder.ts) | 文字场景、枢轴及语义焦点独立于装饰。Ripple 重建为持久歌词空间，保留相邻歌词节点；不再在换句时替换唯一主句并重新开始摆动。 |
| [sonnetMotion.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetMotion.ts)、[sonnetCameraTracking.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetCameraTracking.ts) | 使用歌曲绝对时间及有效文字焦点。Ripple 用真实媒体时钟插值相机位置、旋转、缩放；真实逐词时间可驱动小幅跟随，并在句界混合两个焦点。普通 LRC 不虚构逐词同步数据。 |
| [sonnetShotFlowLayouts.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/visualizer/sonnet/sonnetShotFlowLayouts.ts) | 阅读顺序与内容安全边距。Ripple 在节点首次挂载或尺寸/版式改变时测量拟合，常规换帧不反复测量整页文字。 |
| [LatticePoster.tsx](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/LatticePoster.tsx) | 整张封面一起移动，避免封面与文字层分离造成接缝。Ripple 保持整卡 transform 和单个物理实例展开，并按视口限制放大倍率。 |
| [useLatticeExpansionSettled.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/app/lattice/useLatticeExpansionSettled.ts) | 重内容等待放大动画稳定，且需处理动画被打断。Ripple 本轮仅延后操作层淡入；没有移植其 Pixi 挂载闸门，不把这项研究写成已实现的引擎优化。 |
| [useWallCameraPan.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/wall/useWallCameraPan.ts)、[useWallPointerPan.ts](https://github.com/chthollyphile/folia-major/blob/v0.7.17/src/components/wall/useWallPointerPan.ts) | 相机运动与可见内容更新分离，输入可打断相机。Ripple 沿用空间裁剪和按帧 transform，扩大选中封面的悬停保留范围，避免吸附边界反复跳动。 |

没有安装运行 Folia，也没有观看并逐帧比较抖音视频。本轮为 Ripple 自有 DOM/CSS 场景实现，未复制完整 Sonnet/Pixi 引擎；不能宣称与 Folia 的视觉效果或性能完全相同。

## 按依赖完成

1. **播放栏越界**：标准空间按内容面板居中，宽度以面板为基准；修复两条旧版强制取消位移的 CSS，包括小窗口规则。进度网格给时间保留固定空间，缩小后操作区自动分两行。唱片室继续用机身控制和右侧竖栏。
2. **沉浸按钮与对比度**：“选一张唱片”移入上方模式导航，避开右侧歌词/设置按钮；深色动态场景使用局部浅色字幕，暖白设置和导航保持原主题。
3. **连续舞台**：保留最多五个相邻歌词节点，镜头跨句界连续插值。前奏不把未来歌词显示成当前句；暂停不漂移，回拖可重复构图；短间隔和重复时间戳有测试。切换镜头幅度时重新计算歌词位置，避免复用旧构图。取消动态场景关闭时歌词动画固定 30 帧的旧限制，改为遵守用户设置的 25–60 帧上限；拼贴不因保留上次舞台模式而误用舞台动画预算。移除旧正弦摆动相机及过时舞台布局规则。
4. **舞台操作与歌曲信息**：设计/全部歌词/离开成为右上独立操作组；小窗口显示可辨认图标。封面和名字收成左上小卡，隐藏控制后移动到底角。阅读全部歌词仍是独立模式，关闭阅读返回进入前的舞台。
5. **聊天空间**：删除底部“旋律正在继续 / 歌词演出”栏及对应无用样式/更新逻辑；扩大消息区域和气泡字号，保留头像、输入和送达状态，关闭普通镜头文字背景。
6. **拼贴选歌去向**：增加可直接发现的“选歌后”按钮；六种选择为留在拼贴、标准、沉浸、歌词舞台、歌词阅读、唱片室。选择保存后通过真实卡片播放触发，共享封面过渡使用所选物理封面，快速打断后释放快照。
7. **最终交付检查**：自动测试、最终 EXE 包内资源校验、三个窗口、原生鼠标/键盘、5000 条目拖动、重启和截图复查，结果见 [8.22 审计](../archive/history/AUDIT-8.22.0.md)。

## 可验证的边界

连续相机是歌词空间内的位置、角度和轻微缩放插值，减少动态时使用静止构图。模式间共享封面动画仍依赖 Chromium View Transition；复杂网络加载、不同 GPU 和长时间播放不能由短时本机测试保证绝不掉帧。账号代码本轮没有改动，私人账号授权及远端会员音源未重新验证。
