# Ripple 8.23 · 空间镜头与队列筛选

## 参考与边界

研究版本：[Folia v0.7.17](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17)，固定提交 `a3574a784cb20972ac85edfd71449b1eb848ea7f`。

发布说明把 Bravais 海报墙、键盘导航、直接输入过滤、播放后留在原处和平滑滚轮作为主要变化。本轮读取发布说明及固定提交的源代码，没有运行 Folia 安装包，也没有观看抖音视频；不宣称像素或帧率一致。

- [useBravaisKeyboard.ts](https://github.com/chthollyphile/folia-major/blob/a3574a784cb20972ac85edfd71449b1eb848ea7f/src/library/suites/bravais/useBravaisKeyboard.ts)：窗口交互状态和输入焦点优先，输入法组合期间不接管。
- [useBravaisCollectionFilter.ts](https://github.com/chthollyphile/folia-major/blob/a3574a784cb20972ac85edfd71449b1eb848ea7f/src/library/suites/bravais/useBravaisCollectionFilter.ts)：浏览过滤与集合本身分离，组合期间保留已提交查询。
- [sonnetShotFlowLayouts.ts](https://github.com/chthollyphile/folia-major/blob/a3574a784cb20972ac85edfd71449b1eb848ea7f/src/components/visualizer/sonnet/sonnetShotFlowLayouts.ts)：不同构图保持各自身份，文字时间顺序与阅读顺序一致，实际尺寸受安全区域约束。

本地参考文件位于 `docs/folia-reference/`，键盘与筛选参考保留 `823-` 前缀，分镜布局使用去重后的 `sonnetShotFlowLayouts.ts`。未把 Folia 的 React/Pixi 渲染器或完整分镜系统移植到 Ripple；在原有媒体时钟和持久节点相机上扩展。

## 实施顺序

1. 舞台与阅读保持独立。舞台增加横移长镜、星轨漫游；邻句共存，相机以媒体时间穿过句界。增加利落、自然、绵长节奏，短句自动缩短过渡窗口。保留减弱动态、暂停静止、回拖确定性。
2. 队列拼贴增加直接输入筛选和搜索信息条。匹配歌曲、歌手、专辑，支持多个词、大小写及全角归一化。中文输入完成后再更新。回车进入首张结果，方向键选歌，Esc 清除并恢复先前相机和选中项。筛选不删除、不重排真实队列。
3. 稳定海报的尺寸、标题、操作按钮和封面不再每次平移或刷新重复写入 DOM。保留百个以内可见节点和原有空间索引。筛选播放仍使用真实曲目索引与原来的六种跳转去向。
   周期场的末行以现有曲目封面补齐，各物理位置有独立实例标识；不增加真实队列项目，也不会同时展开多个副本。单曲队列仍只放一张封面。展开信息固定于封面内部，去掉旧版垂直位移冲突。
4. 阅读增加双语对照、编号诗笺、交错叙事，共十一种版式。原文与译文有稳定的独立节点；窄窗口双语上下排列。版式菜单提供缩略预览，仍支持手动滚动、恢复跟随、字号和行距。
5. 运行纯数学与功能回归；使用隔离配置启动真实 Electron/最终便携 EXE，检查两主题、三窗口、新交互、五千项队列和原有模式。

## 操作

- 歌词舞台 → 设计舞台：选择横移长镜 / 星轨漫游，或进入镜头节奏。
- 歌词阅读 → 歌词设计 → 版式：十一种版式预览。
- 队列拼贴：直接输入文字或点击左下搜索；Enter 进入匹配封面，Esc 清除。此空间字母键用于搜索，空格播放 / 暂停，方向键浏览。输入框、滑块、弹窗优先接管自己的按键。
- “选歌后”仍可选择留在拼贴、标准、沉浸、舞台、阅读、唱片室。

搜索仅筛选当前播放队列；本地曲库与歌单已有独立搜索入口，不冒称本轮为其增加直接输入筛选。
