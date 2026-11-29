# Ripple 8.39 导航直观化、动画与新一批功能开发提示词

编写日期：2026-10-24。源码基线：本项目 `package.json` **8.38.0**（本文件所述功能**均未实现**）。

使用方式：把本文件全文交给能够编辑本项目、运行 Electron、执行隔离截图与 `npm test` 的开发 AI。按批次实现：每批完成源码、交互与验收后再进入下一批。不要用假数据或截图代替真实功能；执行前先核实源码接口仍然存在。

项目路径：`E:\HuaweiMoveData\Users\ASUS\Documents\1`。

## 0. 必须遵守的既有约定

1. **不创建第二套系统**：播放、歌词、音频图、队列、方案存储、统计都已有唯一实现，新功能只挂接既有状态（`src/renderer.js` 的 `state`、`window.ripple` IPC、`localStorage` 键、`ListeningStudio`/`MusicSpace`/`SoundLab` API）。
2. **主题**：所有新 UI 使用 `src/record-house.css` 的语义变量（`--ink-rgb/--paper-rgb/--accent-rgb/--bg-*/--state-*/--border-subtle`），明暗主题自动适配；禁止硬编码暗色主题的浅色文字（8.38 修复过这类对比度 bug）。
3. **动画**：只动 `transform/opacity/filter`；一切时间状态来自媒体时钟（`MusicSpace.clock()`），不新增自累加计时器；`reduced()`（prefers-reduced-motion 与舒适动效）必须关闭装饰性运动但保留正确时间高亮；动画循环在视图隐藏或 `document.hidden` 时取消（参考 `listening-studio.js` 的 `animating()` 门控与 Folia 研究文档 `docs/ripple-redesign/Folia-队列拼贴与歌词动画-研究与实现方案.md` §5.4）。
4. **纯逻辑与测试**：可计算的规则写成 UMD 核心模块（风格照 `src/sound-memory-core.js`），配 `src/services/music/test/*.js` 套件并追加进 `package.json` 的 test 链；防坏输入、有上限、输出确定。
5. **验证**：每批跑全量 `npm test`；用 `artifacts/visual-audit/capture.js` 的隔离 profile + `--remote-debugging-port` 模式截图主要视图（暗/暖白两套）；核心逻辑做端到端探针。升版到 **8.39.0**（`package.json` version 与 `build.directories.output` 同步改），写 `RELEASE-8.39.0.md`。

## 1. 现状核实（2026-10-24，8.38.0 实测）

### 1.1 入口分布与问题

| 问题 | 现状（文件锚点） |
| --- | --- |
| 设置入口只有一个 | 仅播放页右上角 `#openPanel`（`src/index.html` header-actions）。曲库/在线/歌单/歌词舞台视图没有固定设置入口；操作中心（Ctrl+Shift+P）可达但新用户发现不了 |
| 设置面板六个一级标签语义重叠 | `#panelTabs`：光效/环境/声音/界面/账号/聆听。"光效"与"环境"都管视觉；"界面"已成杂物区（系统集成、手机遥控、听歌工具、存储、备份、性能、匹配离线、单曲隐私都在其中，见 `src/ui-layout.js` 的 `definitions.interface`） |
| 面板三层嵌套 | 一级 tab → 二级胶囊导航（`ui-layout.js` `definitions`）→ `details` 折叠分组（`group()`），新功能藏在第三层 |
| 曲库页三个区域都在做"入口" | 顶栏按钮（播放当前分类/曲库体检/导入音乐/浏览布局/分类与筛选）→ `.personal-dock` 六张卡（我的歌单/每日30首/我喜欢/音乐电台/听歌足迹/智能歌单）→ `.library-facet` 七个分类 chips + `.library-source` 五个来源 chips。职责交叉、视觉重量相同 |
| 播放页面包屑术语不透明 | `ui-layout.js` room-toolbar：音乐库/单曲/拼贴/音乐空间▾/选一张唱片↗。"音乐空间""聆听设计""氛围方案""听感方案""场景"等概念相近，无解释 |
| 新功能可发现性差 | 8.38 新增的听歌足迹/智能歌单/曲库体检/歌词工坊/托盘/迷你窗/手机遥控没有出现在操作中心（`executeCommand` 只有 mini-player 一条），没有版本更新引导 |
| 应用无可见版本号 | 8.38 已加 `#appVersionBadge`（设置面板 eyebrow）与 brand 悬停提示，继续保留 |

### 1.2 可复用的既有机制（不要重造）

- 面板导航与分组：`src/ui-layout.js` `definitions`、`group()`、`reveal()`、面板内搜索按钮（已存在）。
- 操作中心：`src/renderer.js` `executeCommand()`；各功能脚本用 `command.dataset.command/keywords` 向 `#commandList` 追加条目（参考 `sound-lab.js` 末尾的做法）。
- 曲库增量渲染：`state.libraryRenderLimit` + `appendLibraryTrackRows`。
- 导出与文件：`export:m3u` IPC（8.38）；PNG 导出参考氛围工坊 `creative-studio.js` 的导出管线。
- 定时关闭 `#sleepTimer`、白噪音 `noiseQuick`、音效 `setAudioFx`、主题 `Appearance.set`。
- 版本号：`window.ripple.appVersion()`（8.38 已有 IPC）。

## 2. 批次一：导航与菜单直观化

### 2.1 侧栏常驻设置入口

- `.sidebar` 底部（"本地分析"提示之上）加一个 `secondary-button` "设置"，所有视图可见，点击 `openPanel()`。歌词舞台/唱片馆模式下侧栏变体（`body[data-view="player"]` 的覆盖规则）也要生效；`aria-label="打开设置"`。
- 键盘路径：加入侧栏 Tab 顺序，`focus-visible` 走全局既有样式。

### 2.2 设置面板重组：六个标签 → 五个

把 `#panelTabs` 改为：**声音 · 画面 · 歌词与舞台 · 工具与集成 · 账号**。迁移映射（改 `index.html` 的 `data-panel-tab` 与 `ui-layout.js` 的 `definitions`，section 元素的 `data-panel-section` 属性同步）：

| 新标签 | 收入的 section（现属） |
| --- | --- |
| 声音 | 声音实验室、连续播放、音效、均衡器、白噪音（原"声音"）+ 听歌工具（原"界面"）+ 推荐偏好（原"账号"的推荐多样性，如移动成本低则移动，否则留账号） |
| 画面 | 推荐方案、动态场景、光效主题、我的氛围、基础响应、效果微调（原"光效"）+ 环境粒子、自选壁纸、Wallpaper（原"环境"）+ 材质动效（原"界面"） |
| 歌词与舞台 | 原"聆听"整组（聆听设计/舞台样式/舞台配色）+ 歌词布局、歌词字号、翻译开关（现在分散在聆听与界面，集中到一处） |
| 工具与集成 | 系统集成、手机遥控（原"界面"）+ 桌面歌词入口卡（新增，见 2.5）+ 存储、备份、性能、匹配离线、单曲隐私（原"界面"） |
| 账号 | 平台账号（不变）+ 私密听歌（从"单曲隐私"拆出的开关在此也放一个快捷项） |

- 每个标签内 section 顺序按使用频率：最高频在前；每个二级分区默认展开第一组。
- "界面"标签移除；旧 `data-panel-tab` 值不留死链（`ui-workflow.js` 记忆的 `destination:` 条目同步改名）。

### 2.3 面板顶部"常用开关"行

面板标题下方加一行快捷开关（小 pill，直接绑定既有状态，不新建存储）：桌面歌词、歌词舞台、迷你悬浮播放器、系统托盘、私密听歌、逐词着色。各自复用既有 toggle 逻辑（`#desktopLyricsToggle`、`toggleLyricStage`、`IntegrationUI.toggleMini`、`setCloseToTray`、`#privateListening`、`ListeningStudio.set('globalAppearance','words')`），状态变化与原入口双向同步。

### 2.4 曲库页入口整合

- `.personal-dock` 六卡分两组：**听歌**（我的歌单、每日 30 首、我喜欢、音乐电台）与**工具**（听歌足迹、智能歌单、曲库体检）。分组用两个小标题（`.eyebrow` 级别），卡片样式不变。
- 顶栏：**"浏览布局"与"分类与筛选"合并为一个"视图"下拉**（两个菜单内容都保留，作为该下拉的两个分区）；"曲库体检"保留独立按钮；"播放当前分类"与"导入音乐"保留。
- `.library-facet` 与 `.library-source` 合并为一行：分类 chips 在左，来源收为行尾一个小下拉（当前来源名 + 展开五项），不减少任何能力。
- 窄窗口（≤1100px）行为保持既有响应式断点，合并后逐档截图验证 1440/1180/960。

### 2.5 术语、更新引导与操作中心

- 新建 `src/nav-terms.js`：集中定义术语表（音乐空间=播放视图集合、拼贴=队列墙、唱片室=黑胶唱机视图、氛围方案=画面搭配、听感方案=声音调音…），面包屑按钮与面板标题挂 `title` 提示；不改既有函数名与 data 属性。
- **版本更新卡**：启动时比较 `appVersion()` 与 `localStorage['ripple-seen-version']`；若不同且是升级，在曲库页个人音乐坞上方显示一张可关闭的"本次更新"卡（列 2–4 条新功能 + 直达按钮），关闭后写入当前版本。首次安装也显示（列核心功能三项）。
- 操作中心补条目：听歌足迹、智能歌单、曲库体检、歌词工坊、手机遥控、系统集成（`dataset.command` 新增对应分支；歌单/体检跳转用 `FeatureStudios.open`，工坊打开 `#lyricEditorOpen.click()` 的等价函数）。

### 2.6 验收（批次一）

- 每个视图（播放/曲库/在线/歌单/歌词舞台）截图确认设置入口可见可达。
- 5 标签逐一截图，确认 8.38 所有 section 都能在新结构中找到（列清单核对，不允许丢失）。
- 曲库页 1440/1180/960 三档截图；更新卡首启出现、可关闭、重启不再出现。

## 3. 批次二：动画优化

原则重申：可中断、最后一步有效、transform/opacity/filter only、隐藏停帧、reduced-motion 降级。所有新曲线使用既有 `--spring` 与 180–420ms 区间（研究文档建议：整句过渡 180–240ms/8–12px、卡片错峰 20–30ms 且总延迟 ≤240ms）。

1. **视图切换过渡**：`.view` 目前是瞬切（`styles.css` `.view`）。加 200ms 交叉淡入 + 8px 上移，切换可中断（新目标立即接管，旧过渡不再写样式）；`inert`/`aria-hidden` 语义不变。
2. **曲库与在线列表入场**：首次渲染与搜索刷新时行级 stagger（15ms，总延迟上限 240ms）；超过 60 行跳过 stagger（直接显示）；搜索过滤不重播动画。
3. **沉浸焦点歌词换句过渡**：`#focusLyricMain` 换行目前瞬换文本。加旧句淡出（120ms、6px 下移）+ 新句淡入（200ms、8px 上移）；快速切句以最后一次为准，旧 DOM 不堆积（复用 `listening-studio.js` 的 effectStamp 会话思路）；翻译行同步过渡。
4. **卡片 hover 一致化**：把 `quick-card` 已有的 `translateY(-2px)+border 提亮` 统一应用到 `.scene-card/.theme/.ambient-preset-grid button/.playlist-card/.quick-card/.platform-connect-card`；一个共享 class（如 `ui-polish.css` 的 `.lift-hover`），不逐个复制。
5. **弹层统一**：sleep/noise/菜单/迷你窗等 popover 打开统一 180ms `--spring` + 4px 缩放淡入；Esc 关闭已有，补关閉方向过渡（120ms 淡出，不阻塞交互）。
6. **歌词阅读页滚动跟随**：`readingFrame` 的滚动已有 420ms ease-out；把同曲线应用到手动滚动回中（"回到当前句"），并允许用户滚动期间立即打断（已有 follow 机制，补打断动画回调清理）。
7. **帧预算护栏**：批次完成后在 `RIPPLE_STARTUP_METRICS=1` 与 Performance 面板核对：切句过渡期间无 >16ms 长任务；`animating()` 在无动画需求时返回 false（rAF 归零）。

## 4. 批次三：性能与质感优化

1. **启动加载**：先用 `RIPPLE_STARTUP_METRICS=1` 取基线；把非首屏模块（`creative-studio.js`、`atelier-scenes.js`、`scene-cinema.js`、`pv-stage.js`、`optical-scenes.js` 等）延后到首次使用或 `requestIdleCallback` 加载（保持全局脚本依赖顺序，改动最小化）；启动回归必须过 `ui-navigation`/`ui-motion` 套件。目标：`STARTUP_READY_MS` 下降 ≥15% 且功能无缺失。
2. **字号下限扫尾**：全量 `grep` `font-size:\s*[0-8]px`，列表、空状态、badge 提到 ≥10px（7px 的 `.source-tag` 等逐个处理），逐页截图防溢出。
3. **在线列表大数据**：搜索结果 >120 行时分批渲染（复用 `libraryRenderLimit` 模式），滚动追加；封面懒加载已有。
4. **暖白主题逐页审查**：在线/歌单/体检/手机遥控卡/歌词工坊在 light 主题截图，修补对比度不足项进 `ui-polish.css`。
5. **轻量清理**：歌词工坊与统计面板关闭时清空大 DOM（打点行列表、柱状图），保持上限常量。

## 5. 批次四：新功能（第一波）

按性价比排序，每项写明入口、复用与边界：

1. **睡前模式一键**：设置 → 声音 + 操作中心加"睡前模式"开关。组合既有能力：定时关闭（30 分钟）+ 白噪（细雨/粉噪，独立放松）+ 夜间动态 + 音量渐弱 10 分钟。实现为一个预设动作，不新建定时器；再次点击全部还原；与"我的氛围"互不覆盖（还原快照）。
2. **重复歌曲一键清理**：曲库体检报告的每组重复加"保留推荐"按钮（无损 > 有损、时长最长、最近添加），确认后移除其余（复用曲库移除 + toast 撤销链路），保留选择记忆 `localStorage['ripple-checkup-keep']`（上限 200 对）。不改本地文件，只动曲库记录。
3. **自定义 EQ 预设**：均衡器面板加"我的"区：保存/命名/覆盖/删除当前十段（≤12 个，存 settings snapshot 或 localStorage）；预设 chips 与固定预设同级展示；切歌不自动应用。
4. **M3U 导入**：拖入或选择 `.m3u8`（上限 500 条）→ 解析 `file://` URI 与 URL → 本地路径匹配曲库（复用导入管线），不匹配的 http(s) 条目按来源探测生成在线队列条目；完成后 toast 汇总并可一键播放。入口：曲库"导入音乐"旁的小按钮 + 全局拖放已有流程扩展。
5. **全局搜索面板**：`Ctrl+K` 从"曲库搜索"升级为全局面板：本地曲库、账号歌单、在线（回车才发网络请求）、功能命令四个分区；复用 `LibrarySearch.terms` 与操作中心过滤；Esc 关闭，方向键选择。
6. **听歌报告卡片导出**：听歌足迹页加"导出本月卡片"：用既有数据渲染一张 1200×1600 PNG（本周/上周、Top3、连续天数），复用氛围工坊导出管线保存；离线可生成；不联网。
7. **音频设备变更提示**：`navigator.mediaDevices.devicechange` → toast"音频设备已变化" + 设置 → 声音输出下拉刷新并标记当前设备；不自动切换。
8. **听歌足迹月度热力图**：近 12 周按天热力格（纯 DOM 网格，同 stats-bars 风格），点击某天列出当日歌曲。

## 6. 批次五：新功能（追加池，按性价比排序）

已核实的缺口：**本地自建歌单不存在**（`state.mine[platform].playlists` 全部来自平台账号，本地只有"我喜欢"）；**倍速播放无入口**（`audio.playbackRate` 只在 mediaSession 位置上报里被读取）；**系统通知未使用**。

1. **本地自建歌单系统**（大项，优先做）
   - 存储：`localStorage['ripple-local-playlists']`（≤50 个歌单、每个 ≤1000 条；条目存 track id + 标题/歌手快照，防止原曲移除后空白）。
   - 入口：①"我的歌单"视图顶部新增"本地歌单"区（平台区之上），含"新建歌单"；②歌曲行"更多"菜单（songActionMenu）加"添加到歌单…"子菜单（列出歌单 + 新建）；③队列抽屉加"存为歌单"；④智能歌单结果一键存为歌单。
   - 歌单详情：重命名、删除（确认）、歌曲移除与拖拽排序（复用队列 `bindQueueReorderRow` 拖拽模式）、播放全部（`replacePlayQueue`）、导出 M3U（复用 `export:m3u`）。
   - 边界：不与账号歌单混淆，徽标区分"本地"；原曲从曲库删除后条目显示快照并标"已失效"；测试覆盖存储上限与失效条目渲染。
2. **队列保存为歌单**（小）：接上一项，队列抽屉按钮 → 命名 → 存入；不影响 20 步撤销语义。
3. **倍速播放**（小）：传输条或听歌工具加 0.75/1.0/1.25/1.5/2.0 档；`audio.playbackRate` + `preservesPitch=true`；歌词与桌面歌词读同一媒体时钟（`clock()` 基于 currentTime 则自动正确，需实测缓冲 PCM 路径的 `playback-engine` 时钟是否随 rate 走，若不自适应必须在引擎内折算）；在线流路径逐平台验证。
4. **切歌系统通知**（小）：`new Notification()`（Windows 通知中心），标题/歌手/封面，点击聚焦主窗口；设置 → 工具与集成 开关（默认关）；私密听歌不发。
5. **歌曲标签系统**（中）：手动标签（≤8 个/首、全局 ≤64 个），存曲库记录 `track.tags`；曲库 facet 加"标签"分组；智能歌单规则 `match` 加 `tags` 条件（扩展 `smart-playlist-core` + 测试）；支持多选批量打标。
6. **批量歌词与封面补全**（中）：曲库体检页加"批量补全"——对缺封面/无歌词曲目复用 `match-candidates` 与 `library-import-tasks` 后台任务框架（进度、取消、节流），完成 toast 汇总。
7. **路径重定位向导**（中）：体检"来源不可用"入口 → 选旧根目录与新根目录 → 前缀替换预览（逐条校验存在）→ 批量重映射曲库记录，支持撤销；不改磁盘文件。
8. **今日时间线**（小）：听歌足迹页"今天/昨天"按时间倒序列出播放事件（stats events 已有 `t`），点击跳歌。
9. **智能歌单规则分享**（小）：规则行"分享"→ 复制 JSON 到剪贴板/存文件；导入粘贴校验（`normalizeRules` 已防御，需补去重与上限）。
10. **歌词舞台录制**（中）：舞台加"录制"按钮，`MediaRecorder` + `captureStream` 导出 WebM（复用保存对话框模式）；默认只录画面不录音频（在按钮提示中明确版权边界）；录制时降低叠加 UI；reduced-motion 无影响。
11. **快捷键自定义**（中，低优先）：快捷键面板每项"按下录制"改绑，存 `localStorage`，冲突检测与恢复默认。
12. **Last.fm / ListenBrainz scrobble**（大，可选实验）：需账号授权与网络写入；明确边界——第三方服务、独立开关、私密听歌绝不发送；只有在前 11 项完成后再做。

批次五与批次四相互独立，可按版本拆分交付；每项完成即写进 RELEASE，不积攒。

## 7. 交付

- 版本 8.39.0；`RELEASE-8.39.0.md` 按既有格式写更新与边界；AUDIT 文档记录截图与检查。
- 每批独立可发布：批次一（导航）与批次二（动画）合并为一个版本也可接受，批次三/四/五可顺延到 8.40+。
- 新增纯逻辑模块（更新卡判定、M3U 解析、本地歌单存储、标签规则、保留推荐选择器、热力图聚合）各自配测试套件并加入 test 链。

## 8. 边界（明确不做）

- 不引入前端框架、打包器或运行时依赖；不新增第二套播放/歌词/统计/存储实现。
- 不做开机自启（便携版登录项指向临时解压目录，是坑）；不动 CSP；不复制 Folia 或任何第三方的源码与资产。
- 推算逐字继续标注"估算"；不伪造词级精度、副歌识别或节奏响应依据。
