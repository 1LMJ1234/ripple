# Ripple 8.100.57 · 光潮、声场与音源

## 三分钟上手

1. 正常退出托盘里的旧实例。启动 `dist/release-8.100.57/Ripple-8.100.57-Windows-x64.exe`。本机构建没有代码签名。
2. 点「在线音乐」中的《潮光手记》就能离线播放。回到单曲页，点一下光带。右上角的波纹按钮可以在流动、静止和关闭之间切换。
3. 点「调音 → 声场与环绕」，先选耳机或音箱。「声效与预设」里有 12 种选择。想听声音在空间里的位置，先试「近场录音室」和「私人影院」。对齿音敏感可试「久听舒缓」，听访谈可试「对白清晰」。
4. 回到「声场与环绕」，拖动声场调整方向和纵深。点单个声道可以听短提示音。耳机和音箱分别记住调整。设备按钮切换调音方案，实际的系统输出设备可在「设备与个人听感」中选择。
5. 「试听原声」临时播放内置器乐曲，经过现在的调音。停止试听后，原先播放的普通曲目从原位置继续。原先暂停的曲目仍然暂停。期间手动换歌、停止或离开当前会话时，以新的操作为准。直播会重新连接。
6. 要比较旧版和新版，打开同目录的 `Ripple-8.100.57-guide.html`。试听页包含五份本地音频。用 1、2、3 键切换原声、旧环绕和新环绕。默认降低较响版本的平均电平，可取消匹配。

喜欢雾窗可按 [雾窗手写与场景观景](scene-motion-8.100.56.md) 试写。「末班雨站」「雾痕旅途」与「暮屿灯塔」继续走原有场景渲染器。

## 这轮为什么这样改

检查播放、导航、歌词、特效与线上服务后，我建议保留一套连续播放状态。日常页面先把播放、调音和切换音源做好，场景舞台留给完整叙事。即使只听一首歌，也应当能从封面色、节拍、触摸和光影里感受到这首歌的变化。

- **让声音决定氛围。** [Plexamp](https://www.plex.tv/en-gb/plexamp/) 的背景与主题、[Apple 的 Liquid Glass 材质说明](https://developer.apple.com/videos/play/wwdc2025/219/) 和 [HarmonyOS 7 的光感交互](https://consumer.huawei.com/cn/harmonyos-7/) 提供了设计参考。Ripple 让封面色影响光带，触点决定形变和粒子起点。高光沿播放条边缘移动，标题、歌词与进度不参与折射。视觉上给阅读区域留出平静空间。
- **听感要能比较。** 参考 [Roon 的信号路径](https://help.roonlabs.com/portal/en/kb/articles/signal-path)、[余量管理](https://help.roonlabs.com/portal/en/kb/articles/dsp-engine-headroom-management) 和 [交叉馈送](https://help.roonlabs.com/portal/en/kb/articles/dsp-engine-crossfeed)。旧版把中间信息也送到多路空间定位，听感随频率和相位变化。新版保留中央直达声，在两侧处理纵深。可用同一段原声切换设备和预设。
- **把能搜索、能播放、能遥控分清。** [Music Assistant 的音源分层](https://contributors.music-assistant.io/architecture/providers/) 和 [从播放到出声的路径](https://contributors.music-assistant.io/architecture/playback/) 启发了接入方式。公开目录、家庭服务器、个人地址和账户平台分别解析，只有内部音频进入 Ripple 的效果链。平台限制会直接显示在搜索或播放位置。
- **让现有播放状态继续负责时序。** 本轮检查了 [Folia 参考研究](folia-lyrics-motion-study.md) 及项目内场景和歌词实现。切歌、跳转、排练和手势依赖同一个时间基准。新增画面复用既有播放帧，不再开一个独立播放器管理主队列。

## 在哪里听

「在线音乐 → 音源」按用途选择。想立即听音乐，可从「潮光手记」、Audius 的 `ambient`、公共录音的 `Chopin` 或「此刻的声音」开始。想找播客可搜「故事FM」。综合搜索只查网易云、QQ 音乐和酷狗，私有曲库的搜索词不会转交这些平台。

| 入口 | 方式与使用范围 | 本轮验证 |
| --- | --- | --- |
| Ripple 原声 | 54 秒器乐曲、48 kHz 双声道 FLAC 与 16 段同步文字随包提供 | 断网播放、拖动、试听后恢复 |
| [Audius](https://docs.audius.co/api/) | 只列出[创作者开放串流](https://help.audius.co/product/editing-your-release)的公开曲目，排除锁定、预约、隐藏项目 | `Ambient Snow` 从开头静音段继续播至频谱出现信号 |
| [Internet Archive 公共录音](https://archive.org/advancedsearch.php) | 以条目许可字段筛选公共领域标记及 CC0，排除受限条目及私有文件。元数据可能出错，使用前请看原始条目 | `Nocturne op. 62 (Chopin)` 能解码、时间前进 |
| 网络电台 | 首页点「此刻的声音」直接列出精选。电台页另可按台名、中文、爵士、古典、氛围等词查 [Radio Browser](https://api.radio-browser.info/) | 中国之声跨分片连续播放、暂停重连、插入试听后恢复。另逐个验证了五个精选台 |
| 播客、RSS 订阅 | 通过 [Apple 目录](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/Searching.html) 搜索公开单集。点订阅或提供 [RSS 音频附件](https://podcasters.apple.com/support/823-podcast-requirements) 地址，也能识别部分 Atom 节目 | 「故事FM」从目录及订阅各实际播放一次。节目数量会变 |
| [Jamendo](https://developer.jamendo.com/v3.0/tracks) | 使用个人 Client ID，按平台开放范围串流 | 模拟接口通过。未使用真实密钥 |
| Jellyfin、[WebDAV](https://docs.nextcloud.com/server/stable/developer_manual/client_apis/WebDAV/basic.html) | 填入音乐库根地址和自己的账户。WebDAV 建议使用只读账号或应用密码，直接指向专用音乐目录。保留原有 Navidrome 入口 | 两个新接入均以本机模拟服务器验证请求、登录、读取、播放、定位、断开。未访问个人服务器 |
| 个人电台 | 只填可直接读取的公网 HTTP(S) 音频地址，区分单曲和直播。网页分享链接一般不能直接播放 | 模拟流和地址移除通过。媒体格式仍由运行环境决定 |
| 网易云、QQ 音乐、酷狗 | 保留原来的登录、平台权限和音质选择。短试听会标出，搜索失败时提供官网入口 | 访客搜「起风了」时网易云和酷狗各有 12 个结果，QQ 返回限制。未验证个人会员播放 |
| 咪咕、酷我、Apple Music、Spotify | 从官网入口打开搜索。Windows 可以列出支持系统媒体会话的外部应用，用户点选后可操作对应会话 | 核对官网入口，本机另建静音测试会话验证播放与暂停。未登录订阅平台 |

### 电台和播客

- 「精选」预存五个台的地址，列表无需请求目录，收听需要网络。包括[中央广播电视总台](https://www.cnr.cn/)的中国之声、音乐之声与经济之声，以及 [Radio Swiss Classic](https://www.radioswissclassic.ch/en/reception/internet) 和 [Radio Swiss Jazz](https://www.radioswissjazz.ch/en/reception/internet)。本地不保存直播录音。目录超时或空结果时只列匹配的台并注明原因，拒绝访问、限流或主动取消时保持原始状态。
- 电台播放只显示实时波形、直播状态与本地时钟。暂停就断流和释放分片，继续时接近当前直播点，仍有电台和缓冲延迟。直播期间禁止变速、定位、循环段和书签，回到普通曲目时恢复速度。
- [HLS](https://datatracker.ietf.org/doc/html/rfc8216) 入口支持公开未加密的 AAC 直播。用 [m3u8-parser](https://github.com/videojs/m3u8-parser) 解析列表，用 [mux.js](https://github.com/videojs/mux.js) 从 MPEG-TS 取出音频帧。按时取片，网络暂时失败时同一片最多再试一次。暂不支持 DRM、加密分片、fMP4 和需要登录的直播清单。
- 播客有两行标题、回退 15 秒、前进 30 秒和剩余时间。原站不支持定位时可用范围受限。订阅与个人音频地址合计最多 60 条。WebDAV 单次最多检查 16 个目录、返回 100 条，范围过大会显示缩小目录的提示。

### 平台与账户

通过[系统媒体会话接口](https://learn.microsoft.com/en-us/uwp/api/windows.media.control.globalsystemmediatransportcontrolssessionmanager)控制的是外部应用。歌曲仍由原应用播放，音频不会进入 Ripple 的调音与可视化。系统未上报、指令不支持、同一应用有重名会话或列表已过期时，先切回对应应用或刷新列表。接入 [MusicKit](https://developer.apple.com/musickit/) 和 [Spotify Web Playback SDK](https://developer.spotify.com/business/documentation/web-playback-sdk/tutorials/getting-started) 的应用内订阅播放还涉及开发者凭据、个人授权和相应平台资格，本版保留官网与系统遥控的边界。

公开服务的可用范围、目录和播放条件随网络、版权、地区与平台变化。实测反映本轮样本，不保证之后每首都能播放。

## 听感与工程取舍

旧版将中央和侧向成分一起分配到多个定位节点，又在多个位置为效果预留音量。在同相的人声和测试音上，延迟叠加会改变频响，中央成分有时会明显减弱。本轮选择在 Web Audio 内重建空间支路，沿用既有解码、播放队列、EQ、逐字时间和收藏路径。这样旧歌单与场景可以直接使用同一套新调音。

1. `sound-lab-core.js` 先按左右相同和相异的部分拆成中、侧信号。中央直达，侧向做宽度和深度。3.2 毫秒与 8.4 毫秒的早期反射没有反馈环，低频不跟着做长延时。空间开启时旧的叠加效果让出相同的处理环节。
2. 耳机用两路后方 HRTF 和可调的低频交叉馈送，延迟约 0.25 毫秒。音箱用立体声像，取消耳机的交叉馈送与 HRTF，减弱虚拟反射，让房间本身承担一部分空间感。输入和输出都是立体声，不会增加物理声道。
3. 十段 EQ、设备染色和耳侧调节共同计算音量余量。按实际采样率调用 [getFrequencyResponse](https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode/getFrequencyResponse)，在 129 个频点上测滤波器响应后做一次衰减。电平匹配可关。该估计不包含每首歌的响度分析。
4. `peak-guard.js` 在主音量后使用左右联动的采样峰值保护，约 3 毫秒前瞻，在 48 kHz 下为 144 帧。采样上限 0.966。未做过采样真峰值测量。工作线程不可用时使用对齐延时的软削波后备路径。
5. `sound-reference.js` 保存主播放器的意图，试听曲复用当前效果链。切换时短促淡变，避免同时播放两份音乐。声场界面用 `sound-stage.js` 绘制通道、方向及深度，可在预设间快速试听。

### 可复现的对比

48 kHz 下，用 Electron 的 OfflineAudioContext 运行 8.100.56 与本版「私人影院」。左右输入相同的信号检查中央直达声。音乐段取《潮光手记》24 至 42 秒，先跑 2 秒再截取相同采样位置，下表为试听页均方根匹配前的数据。

| 观测项目 | 8.100.56 耳机 | 本版耳机 | 8.100.56 音箱 | 本版音箱 |
| --- | ---: | ---: | ---: | ---: |
| 1 kHz 中央信号相对输入 | −11.22 dB | −0.12 dB | −11.22 dB | −0.14 dB |
| 谐波组合信号相对输入 | −5.07 dB | −0.11 dB | −5.07 dB | −0.14 dB |
| 18 秒器乐片段 RMS | −15.06 dBFS | −13.44 dBFS | −15.06 dBFS | −13.40 dBFS |

原始器乐片段为 −13.88 dBFS RMS。页面默认把各版本的均方根电平降到同一水平，方便判断人声中心、低频边界和空间尾音。RMS 与 LUFS 代表不同量。以上只能说明软件路径的变化，未测量实际房间、耳机、声卡或个人听感。

## 光影、材质与操作

- `daily-light.js`、`daily-surface.js`、`daily-palette.js` 从封面取色，随音频能量和触摸改变光带。WebGL 2 绘制三层曲面、384 个环境光点和至多三组触摸粒子，每组 48 个。中心留出文字空间。帧循环复用播放页原有调度，交互预算和画布像素有上限，图形能力不足时降级为二维绘制。
- `surface-system.js` 由同一个导航状态决定哪一页参与光照和布局。利用 [CSS 离散过渡](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Properties/transition-behavior) 保留面板退场动画，结束后退出布局。快速往返、层叠关闭、键盘焦点和上次阅读位置均有回归检查。
- `glass-lens.js` 只为可见的播放区生成折射贴图，异步编码后按尺寸保留最近三份，丢弃过期结果。短暂切页时复用光带资源，持续离开播放页后再释放。主动关闭、隐藏窗口和减少动态效果都有独立的节流处理。

## 音源架构与隐私边界

`source-catalog.js` 说明入口能做什么。主进程的 `source-hub.js` 负责连接、查询、订阅、取消和解析。公开及私有服务分别由 `source-public.js` 和 `source-private.js` 适配，`source-documents.js` 解析 XML。读取音频由 `source-streams.js` 检查格式、处理 Range 和复用预读取的首段。直播另由 `source-hls.js` 检查清单与分片。新增适配器在渲染端只使用本地媒体地址和条目编号，外部播放页链接另行展示。队列与歌词仍由原播放器管理。

- 公网请求检查目标、DNS 结果与重定向，禁止 HTTPS 降级。家庭服务器需明确配置，公网登录要求 HTTPS。本地地址可以用 HTTP，凭据会经过局域网，建议优先 HTTPS。
- 新增音源用 Electron 的 safeStorage 加密保存配置与恢复记录，文件位于用户数据目录的 `auth/sources-v1.bin`。加密不可用时不降级为明文。主进程暂存最多 900 个解析记录，已播放或主动加入队列的项目最多保留 2400 份恢复记录，不包含完整音频。移除连接会清理相应的读取器和恢复信息。断开本机连接不等于在服务端撤销令牌。
- 搜索和播放分别处理取消，同一订阅或地址被移除只终止对应连接。联网测试使用临时配置，输出静音并检查解码结果。对个人服务器的测试用本机受控样本。

### 本机构建验收说明

本机从便携程序运行 65 组场景条件，共计 2567 条已通过的断言。另有 180 项自动测试。354 个运行时文件与解包源码逐一核对。两处小窗的时序问题单独重测，汇总时每个场景条件只计一次。

- 820 × 620、150% 缩放的「暮屿灯塔」首次在 2.7 秒内未观察到水纹结束。相同 EXE 加上外部观测后连续三次通过，记录到的消退时间约 1.53、1.55 和 1.54 秒。没有延长测试时限。首次未达时限的原因仍不确定。
- 早期版本的按钮测试在 PNG 传回后才看粒子，可能晚于短粒子寿命。改为在绘制时检查三类粒子，并保留传图前后两次结果。复测三次均有每类 11 个粒子，PNG 截图和传输约 450、465、624 毫秒，随后三类均已消退。
- 单曲光带在三档缩放下各采样约 1.54 秒，绘制频率约 59.7、59.8、59.7 Hz。退出绘制、暂停、静止、关闭及系统减少动态效果分别检查。以上为应用内提交统计，实际显示速度还受设备、显示器和桌面合成影响。
- 在 1180 × 780、100% 缩放、60 帧上限、超高质量下逐个播放 31 个场景。每项稳定后采样约 2.45 秒。每秒提交次数的中位数 60.0，最低 55.8（焰息熔谷）。最慢场景的帧间隔第 95 百分位是 27 毫秒。短测未覆盖所有设备和长时温度变化。

#### 导航响应

同一台电脑、1180 × 780、100% 缩放、播放同一首内置原声。比较 8.100.57 内部首个打包版本与最终版本。从点击事件到第二次 requestAnimationFrame 各测三次，取中位数。这一指标包含页面改动后的调度延迟，不等于整个过场动画时长或显示器响应时间。

| 操作 | 本轮优化前 | 最终包 |
| --- | ---: | ---: |
| 进入在线音乐 | 143.2 ms | 44.8 ms |
| 返回正在播放 | 136.8 ms | 35.2 ms |
| 打开声音实验室 | 58.1 ms | 32.4 ms |
| 打开全部音源 | 49.6 ms | 33.8 ms |
| 关闭全部音源 | 41.1 ms | 24.1 ms |

## 本机复核

使用 Node 24，按项目锁文件安装依赖。本轮在 Windows 上以 Electron 37.10.3 验证。普通开发无需每次重新安装依赖或打包。已有 8.100.57 便携程序时，可直接执行下面的界面检查。

```powershell
npm.cmd test
npm.cmd run build
$exe = 'dist/release-8.100.57/Ripple-8.100.57-Windows-x64.exe'
$env:RIPPLE_NATIVE_QA = 'background'
foreach ($mode in 'catalog','daily','daily-fallback','flow','sound-path','beacon','writing') {
  node tools/run-next-stage-qa.js $exe "artifacts/review/$mode" dpi1 $mode
  if ($LASTEXITCODE) { throw "Failed $mode" }
}
```

- 尺寸参数 `dpi1`、`common`、`dpi2` 分别覆盖 1180 × 780 下的 100%、150%、200% 缩放。`small` 覆盖 820 × 620 下的 150% 缩放。使用不同的输出目录，避免复用上次运行的临时配置。
- `catalog` 在本机启动临时 Jellyfin 与 WebDAV 模拟服务，验证连接、搜索、待播、播放、定位、断开与私有词条隔离。`daily-fallback` 在禁用 WebGL 的运行环境检查替代绘制。`flow` 检查快速切页、五类面板、滚动与焦点。`sound-path` 检查设备记忆、拖动、试听及输出保护。`audio-routes`、`audio-lab`、`audio-memory` 分别复测音频路由、样本处理和个人方案保存。
- 仅在联网时运行 `catalog-live` 与 `stations`。前者检查四类节目与电台，使用实际音频的时间和非静音频谱判定播放，另检查直播跨分片、重连、临时插入试听及变速恢复。后者从首页卡片进入五台精选，逐台检查连续信号。`windows-control` 只在 Windows 检查专门建立的受控会话。
- 发布目录内的 `package-source-check.json` 列出每项打包验证、断言数量和运行时源码核对数量。`SHA256SUMS.txt` 覆盖程序、预览、试听页、源码压缩包和检查记录。校验摘要可用于核对文件是否一致，无法代替发行商签名。

### 复现界面图册

发布目录中的 `Ripple-8.100.57-scenes.html` 收录 31 个场景和 14 张操作图。打开图册后点分类，点任一画面查看大图与手势说明。左右方向键切换，Esc 返回。同目录下可打开 `Ripple-8.100.57-preview.mp4` 观看 54 秒 Windows 实机演示。视频原声与屏幕分段同步，省略鼠标、临时提示和观景时的退出按钮。视频为 60 fps 编码，实际绘制频率随镜头而变。

重新制作图册需保留对应截图。在同一台机器上使用同一 EXE 运行 `previews`、`daily`、`catalog`、`catalog-live`、`sound-path`、`writing`、`pv-focus`、`beacon` 的 `dpi1` 验收，目录统一命名为 `artifacts/gallery-dpi1-模式名`。然后用 `node tools/build-visual-guide.cjs artifacts/gallery` 生成。程序从 PATH 中查找 FFmpeg，也可在命令末尾指定它的完整路径。会先核对每组验收通过且程序摘要一致，再内嵌图像。图册的图片无需网络。

### 复现音乐与对比页

`node tools/compose-tidal-notes.cjs artifacts/audio-reference` 可从合成参数重新生成原始 WAV。应用实际读取 `src/assets/audio/tidal-notes.flac`。若要重建对比页，先从 8.100.56 源码包中取出 `src/sound-lab-core.js`，再配置 FFmpeg。

```powershell
$baseline = 'artifacts/baseline-56/src/sound-lab-core.js'
$ffmpeg = (Get-Command ffmpeg.exe -ErrorAction Stop).Source
& 'node_modules/electron/dist/electron.exe' tools/render-sound-comparison.cjs $baseline artifacts/sound-comparison $ffmpeg
node tools/build-listening-guide.cjs artifacts/sound-comparison
```

渲染工具校验旧版声场文件摘要，禁止把任意脚本当作基线。对比页生成工具另核对当前原声、核心、峰值保护和各段音频摘要。试听 HTML 内含音频，不请求网络。

### 避免发布目录再次积压

用 PowerShell 7 运行 `./tools/clean-history.ps1` 只预览。显式加上 `-Apply` 才会移除当前版本的 `win-unpacked` 副本。工具只读调用本机 7-Zip，按便携包内文件顺序解码，逐一匹配路径、数量、字节数和 SHA-256。目录多出文件、文件内容不同、包含重解析点或正在使用时停止。请在打包验收结束之后执行。旧版本、便携程序、影音、开发工具、移动端、用户数据和 QA 证据都在清理范围之外。没有检测到打包缓存中的 7-Zip 时，可用 `-SevenZipPath` 指定已安装的 7-Zip 程序。
