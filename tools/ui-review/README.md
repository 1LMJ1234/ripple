# Ripple 界面回归

从项目根目录运行 `node tools/run-interface-review.cjs matrix wide`。脚本只使用本地的 Electron 开发版和项目中已有的两个 WAV 校准文件。每次在 `work/unified-ui` 新建独立配置目录，测试默认静音，在后台执行。重新启动用例只复用它自己创建的临时配置。无需打包。

`next-stage-qa.json` 记录实际窗口大小、断言和渲染异常，截图保留在同一测试目录。遇到故障优先查看最后一个成功步骤和错误。私有调试配置、原始日志与临时文件不要作为交付内容。

## 选择任务

| 命令中的任务名 | 操作与检查 |
| --- | --- |
| matrix | 原处展开、直达完整设置分别与整页、侧栏、浮窗组合。验证 117% 数值、固定位置、返回焦点与重启 |
| restart-matrix | 从重启恢复，临时改走另一条精调路径，缩窄后再恢复，检查布局与偏好互不覆盖 |
| shortcut-race | 先在精调展开途中按 Esc、换侧或进完整设置，再连续切换和返回。检查最终焦点、编辑范围、预留宽度和残留图层 |
| cover | 比较三档封面，长曲名、长歌词、快调、完整页、撤销和重启 |
| cover-fit | 左右固定快调、三档封面、140% 长句、译文与下一句同时显示时的边界 |
| handoff | 实点歌词精调与返回，在三种设置布局中逐帧查看工具栏、播放栏、文字交接、底板透明度、焦点和数值 |
| cover-motion | 记录快调及三档封面的边界、圆角、动画回调间隔。检查歌词与歌名遮挡、来源文字、同窗换页和 Esc 中途反向。设 `RIPPLE_REVIEW_LONG=yes` 可加测左右两侧开合时的 140% 长句和醒目封面 |
| motion-prefs | 点击快调换边、封面选项和精调。核对三种动效时长、平移与缩放。宽窗记录面板实际宽度、固定边位置及按钮是否被拉伸。用浏览器模拟系统减少动态，验证系统选择优先 |
| personal | 字幕和显示偏好的分组、撤销及持久化 |
| timestamps | 模拟超过一小时和十小时的时长，六种播放方式与曲库小条的时间边界。拖动跨过一小时，再按 Esc 取消 |
| bar、steps | 主菜单、播放栏与自定义顺序。steps 同时支持精调路径演示 |
| compose、inkbox | 字体和排布预览、实际字幕大小、模式切换和字幕避让 |
| entrance | 用带长停顿的逐词歌词校验两处预览。从播放、曲库、舞台打开后核对生效效果、独立范围与撤销 |
| fieldguide、stagelist | 场景与舞台的筛选、预览、选中、对比和返回 |
| stages、scenery、exhibit | 55 个舞台的视口与可测文字边界、31 个场景的首帧和三种展品的指针交互 |
| sleeve | 唱片室跨区快速拖动、松开坐标、Esc 取消与下一次点选，二维和三维唱盘共用落点 |
| spaces、show | 模式切换各帧状态、快速打断和减少动态。拼贴到舞台检查离场区域不可点击且不移动，从带字画布、歌词书或排版舞台回到标准页时检查新旧文字的可见度、输入隔离和退出后的清理。show 采集场景或舞台的无声影像 |
| curves、sound、dialogs | 均衡器预览、精调与撤销，听感目标、设备、声场、工作区内盲听与弹窗 |
| finder、queue、queue-edges | 示例曲库与歌单、查找和返回、重复曲目、排序撤销、多选、分页与长标题 |
| frames、desktop、project、remote | 迷你五版式、桌面歌词、独立副屏预览、本机回环手机尺寸浏览器和隐私权限 |
| workshop、baseline | 歌词草稿与切歌，以及一组固定路径的前后对照截图 |
| layout | 常用设置、各一级分类、长标题、歌词候选、快调与普通弹窗的显示和点击范围 |
| native-ui | 主菜单首次展开的位置、切换时的播放键与封面、侧栏与退出页面起点、页面返回与滚动恢复、减少动效及快速切换 |
| queue-stress | 501 项逐页浏览、中文输入与键盘操作、筛选后删除和撤销、5000 项清空恢复、拼贴中的重复曲目 |

默认窗口为 `wide`。可选 `max`、`tablet`、`small`、`common`、`dpi1` 和 `dpi2`。窗口可能受 Windows 可用桌面区域限制，以 `conditions.actual` 为准。批量截图可能需要较多磁盘空间。测试库和网络结果均使用示例数据，未验证外部账号、物理设备或听感。

命令 `tools/run-layout-qa.js`、`tools/run-native-ui-qa.js`、`tools/run-queue-qa.js` 仍接受原先的程序路径、输出目录和尺寸参数。三个入口分别映射到上表最后三项，保留 1920 × 1080 的 wide 和原报告名。它们与开发版检查共用启动、音频导入和交互实现。直接运行下方开发版命令即可检查当前源码，wide 使用 1480 × 860。发布版校验依赖实际待验包及其资源文件，不能用旧包代替。

## 桌面复测示例

在项目根目录的 PowerShell 中逐组执行。环境变量仅供本进程使用，下方设置应按用例分别清空。

```powershell
node tools/run-interface-review.cjs layout small
node tools/run-interface-review.cjs native-ui common
node tools/run-interface-review.cjs queue-stress dpi2
node tools/run-interface-review.cjs cover max
node tools/run-interface-review.cjs cover-fit small
node tools/run-interface-review.cjs cover-motion dpi2
node tools/run-interface-review.cjs motion-prefs wide
node tools/run-interface-review.cjs matrix small
$env:RIPPLE_REVIEW_DARK = 'yes'
node tools/run-interface-review.cjs restart-matrix wide
$env:RIPPLE_REVIEW_DARK = $null

$env:RIPPLE_REVIEW_DOCK = 'yes'
node tools/run-interface-review.cjs stages max
node tools/run-interface-review.cjs stages small
$env:RIPPLE_REVIEW_DOCK = $null

$env:RIPPLE_REVIEW_LARGE = 'yes'
node tools/run-interface-review.cjs scenery small
$env:RIPPLE_REVIEW_LARGE = $null

$env:RIPPLE_REVIEW_TAKE = 'edit'
$env:RIPPLE_REVIEW_FILM = 'yes'
node tools/run-interface-review.cjs steps wide
$env:RIPPLE_REVIEW_TAKE = $null
$env:RIPPLE_REVIEW_FILM = $null
```

`RIPPLE_REVIEW_TAKE=stage` 可令 show 切换到舞台。录像在测试目录的 film 下保留浏览器实际输出的帧与 capture.json 时间点。测量切换间隔时单独运行 spaces，默认记录新配置首次切换，加 `RIPPLE_REVIEW_WARM=yes` 可先走一遍模式。记录时间包含当前机器的调度开销。加 `RIPPLE_REVIEW_POPULATED=yes` 会在隔离配置中生成含 21 项的队列。用 `RIPPLE_REVIEW_MODES=collage,stage,standard` 检查有当前封面的拼贴进入默认玻璃浮雕时，封面是否留在原位随墙面一起淡出。

在 PowerShell 中检查一条返回路径。将 `chat` 改为 `pv`、`lyric_book`、`hanabi`、`folio_voice` 或 `glass_type` 可切换舞台。动效档位可选 `calm`、`fluid`、`vivid`。用例结束后可关闭这个临时终端。

```powershell
$env:RIPPLE_REVIEW_STAGE_LIST = 'chat'
$env:RIPPLE_REVIEW_MODES = 'stage,standard'
$env:RIPPLE_REVIEW_MOTION_STYLE = 'calm'
node tools/run-interface-review.cjs spaces wide
```

`stages` 检查舞台根节点、可识别的背景画布和可读取的文字范围。设置 `RIPPLE_REVIEW_DOCK=yes` 还会检查快调预览能否跟随当前句、逐词时间是否与原始播放时钟分开。长句同时检查词语和标点。Canvas 内的字、遮挡、透视和字幕的主观可读性仍需结合实图与动态样例判断。检查输出时留意最后一项能否滚入、Esc 是否只关一层、预览是否释放、重启后默认值和已选值是否相符。
