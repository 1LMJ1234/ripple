# Ripple 8.39.0 验收

安装包 94882254 字节，SHA256：

`59ee53077aba34acc2f397b6262ddfa9ffa419b6b50c302ce037e54d79f71897`

38 组全量自动测试通过，日志：artifacts/qa-8.39/tests-release.log。

最终交付使用同一个 EXE，三个独立 profile，均完成原生重启与逐文件源码比对（每次 157 个运行文件），零渲染异常：

- common：554 项检查。焦点换句 30 次探针最大 1.10 ms，均值 0.76 ms；演出帧间隔 P95 6.40 ms，超过 50 ms 的长任务 0 次。
- 1180：554 项检查。焦点换句 30 次探针最大 1.10 ms，均值 0.75 ms；演出帧间隔 P95 5.50 ms，超过 50 ms 的长任务 0 次。
- 960：554 项检查。焦点换句 30 次探针最大 1.60 ms，均值 0.85 ms；演出帧间隔 P95 4.40 ms，超过 50 ms 的长任务 0 次。

## 覆盖

- 与 8.38 包内 HTML 对照，158 个原设置控件 ID 全部存在。29 个设置目标逐项揭示并检查显示。
- 暖白/暗夜，播放、曲库、在线、歌单、歌词舞台的设置入口，5 个分类截图；原入口返回焦点。
- 六项快捷操作实际调用旧设置；桌面歌词与迷你播放器为真实原生窗口；托盘开关实际 IPC。
- 旧 interface 备份/歌词收藏目标迁移，更新卡首启出现、关闭持久化、重启不再出现；纯逻辑另测升级与降级排序。
- 来源筛选、网格/拼贴/列表切换与菜单，窄窗列表最小高度；足迹、智能歌单、体检指令调用真实既有面板。
- 20 次快速页面切换、快速切句、最多一个旧句 DOM、有限动画回收与减少动态。合成 WAV 实际播放，导航保持歌曲、播放状态及音量。

## 证据与边界

最终依据为 artifacts/qa-8.39/final-common、final-1180、final-960。目录中其他 source/release 报告属于迭代过程，不作为最终验收。同步更新探针与短时演出帧间隔分别记录，浏览器 Long Tasks API 只统计超过 50 ms 的任务。不能据此证明没有 >16 ms 任务或保证每帧 <16 ms；未宣称启动提速 15%，未验证平台账号登录，未实现后续新功能池。

## 设置目标清单

- 声音 / 声音实验室：`.sound-lab-setting`
- 声音 / 连续播放：`.advanced-audio-setting`
- 声音 / 音效：`#audioFxSwitch`
- 声音 / 均衡器：`.eq-setting`
- 声音 / 白噪音：`.noise-setting`
- 声音 / 听歌工具：`#listeningTools`
- 画面 / 推荐方案：`.preset-setting`
- 画面 / 动态场景：`.scenes`
- 画面 / 光效主题：`.themes`
- 画面 / 我的氛围：`.personal-atmospheres-setting`
- 画面 / 环境粒子：`.atmosphere-setting`
- 画面 / 自选壁纸：`#chooseWallpaper`
- 画面 / Wallpaper：`.wallpaper-engine-setting`
- 画面 / 材质动效：`.material-layout-setting`
- 画面 / 基础响应：`.visual-basics-setting`
- 画面 / 效果微调：`.tune-setting`
- 歌词与舞台 / 歌词与舞台：`#studioSettings`
- 歌词与舞台 / 歌词排布：`.lyric-layout-setting`
- 工具与集成 / 系统集成：`.integration-setting`
- 工具与集成 / 手机遥控：`.remote-control-setting`
- 工具与集成 / 桌面歌词：`.desktop-lyrics-setting`
- 工具与集成 / 体验开关：`.toggles-setting`
- 工具与集成 / 存储：`.storage-layout-setting`
- 工具与集成 / 备份：`.backup-setting`
- 工具与集成 / 性能：`.performance-card`
- 工具与集成 / 匹配离线：`.advanced-track-setting`
- 工具与集成 / 单曲隐私：`.experience-settings`
- 账号 / 平台账号：`.account-card`
- 账号 / 私密听歌：`.privacy-shortcut-setting`
