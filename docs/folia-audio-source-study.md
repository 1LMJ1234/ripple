# Folia 多平台音源研究

以 Folia v0.8.2、提交 `2ac1f6262d2f9f342217ea7a0b3df5bf63c9f72b` 为准。研究覆盖公开的音源协议、取流路由、权限、音质、试听和跨平台歌曲对应。平台侧行为依据固定版本的公开文档和代码核对。 [Folia v0.8.2][release] · [音源清单][sources] · [Omni 设计说明][omni]

## Folia 怎样从目录找到音频

1. **搜索得到带来源的歌曲。** 搜索、歌单和专辑都产生含平台与平台曲目 ID 的记录。联网曲目的身份由来源类型、平台和媒体 ID 决定。常规播放下，切换浏览平台后，混合队列仍按每首歌自身的来源播放。 [Omni 路由与身份][omni] · [混合队列变更][queue]
2. **平台提供自己的播放能力。** Folium 2 把搜索、账号、取流、歌词等注册成独立能力。安装包随附网易云、QQ 音乐、酷狗、波点、汽水、飞牛、Apple Music、Spotify、YouTube Music，并带默认停用的洛雪模组。宿主按可用能力与账号状态判断能做什么。声明为「只用于匹配」的来源可参与歌词或元数据匹配，不能播放该来源的曲目。 [音源模组协议][source-api] · [固定版本音源清单][sources]
3. **播放请求交给原平台。** Omni 用歌曲来源查找适配器，读取该平台实际能区分的音质档位，把全局偏好转换到不高于它的最近可用档位。取流返回媒体地址，部分外部播放器使用自己的播放会话。QQ 与酷狗桌面会话由主进程持有，账号状态按平台管理。 [播放、音质与会话][omni]
4. **试听与整曲进入不同的处理路径。** 平台给出试听标记时，界面在真正开始播放时告知；如提供试听起点，歌词时钟会加上相应偏移。试听片段跳过整曲缓存和需要完整音频的分析。缓存也会检查明显短于目录时长的旧副本，避免下次误播同一段试听。 [播放、试听和缓存][omni]
5. **跨平台替代需要明确动作。** Folia 转存平台歌单时，可以询问目标平台能否指出对应歌曲。对应能力要求平台给出精确关系；普通歌词或元数据匹配走另一条通道。在已核对的 v0.8.2 里，转存歌单的对应关系和混合队列的逐曲取流分别属于不同功能。 [对应歌曲协议][source-api] · [对应歌曲实现][counterparts]

## 不同音源怎样交付给播放器

| 音源 | 音频与播放状态从哪里来 |
| --- | --- |
| 常规在线音源 | 平台适配器根据曲目 ID、账号权限和可用音质返回媒体地址，宿主的播放时钟驱动歌词。 [Omni 设计说明][omni] |
| Apple Music | Windows 和 macOS 的独立 WebView 加载 Apple Music，由官方会话处理登录和受保护的播放。Folia 向伴侣程序发命令，读取会话的播放位置。 [Apple Music 模组说明][apple] |
| Spotify | 桌面音源有自己的音频运行时，也支持以 Soloist 播放。Soloist 接管时，歌词跟随外部会话的时钟。 [Spotify 模组说明][spotify] |
| Navidrome | 使用自托管服务器的 Subsonic API。从搜索结果取得服务器曲目 ID，再用它请求音频、封面和同步歌词。 [Folia 的 Navidrome 入口][folia-navidrome] · [Navidrome API 兼容表][navidrome] |

## Ripple 的实现

Ripple 已由 [在线服务门面](../src/services/music/index.js) 统一接入网易云、QQ 音乐和酷狗。搜索保留平台及曲目 ID，取流按原平台调用，验证后的临时地址按平台、曲目与请求音质短时复用。账号变化会失效该平台缓存。主进程维护取消与超时，界面可以逐步显示连接、验证和缓冲状态。在线专辑图、歌词和后续播放也沿用曲目自身的平台身份。

三家公开平台在点播或刷新失败后可「查找其他平台」。只有主动打开才查询其余两个平台。候选要求规范化后的曲名和歌手署名相符、时长差在 3 秒内，且专辑里明确标出的现场、伴奏等版本提示相容。同专辑优先，每个平台最多展示两项。平台、歌手、专辑和时长一起显示，便于挑选。

这些结果来自目录信息，属于可供选择的候选版本。点选之后才向目标平台请求播放，成功后以目标平台的歌曲身份进入播放器。候选页面不会预先取流或改写队列。关闭提示、换歌或开始新的取流会取消先前的查询，单个平台搜索失败时仍可使用另一个平台的候选。平台授权与账号限制继续由各自的取流入口处理。

### Navidrome 私有曲库

在「在线音乐 → 音源与账号」点 Navidrome，填写服务器地址、用户名和密码。Ripple 先用 `ping` 验证，成功后由系统凭据加密保存。连接后可选 Navidrome 单独搜索，输入只发往当前服务器。公开搜索保留不同平台的独立曲目结果，切换离开私有曲库时会清空搜索框。

搜索只取目录数据。点播后，主进程按同一个曲目 ID 获取音频和同步歌词，并通过流式协议转发 Range 请求。播放器只接收不含凭据的应用内地址。不同服务器或账号即使给出相同的曲目 ID，也在 Ripple 保持不同歌曲身份。音频使用服务器为客户端提供的版本，同步歌词进入 Ripple 已有的全屏歌词和场景舞台。 [Subsonic 搜索、取流与认证][subsonic] · [按歌曲 ID 获取歌词][lyrics]

## 验证范围

在 QEMU 的 Alpine Linux 虚拟机里打开 Folia 社区 Web 版，确认首页单独显示网易云和本地文件夹入口，搜索字段独立于来源切换。桌面正式版的多平台能力、账号状态与音质规则以 v0.8.2 公开资料核对。 [Folia 社区 Web 版](https://folia-ce.cn/) · [Folia v0.8.2][release]

Ripple 自动测试覆盖同名翻唱、现场或混音版本、时长偏差、重复条目、局部网络失败和取消。原生 Electron 用平台回包夹具和本地合成 WAV，验证点击候选前继续播放原曲、确认后按候选平台和 ID 取流。

Navidrome v0.65.0 在本机测试库验证了带路径的地址、搜索、音频 Range、封面与同名 LRC。测试账号和歌曲均为独立验收数据。Apple Music、Spotify 等服务的真实账号播放以官方会话或平台自身权限为准，本轮观察范围是 Folia 公开资料。

[release]: https://github.com/chthollyphile/folia-major/releases/tag/v0.8.2
[sources]: https://github.com/chthollyphile/folia-major/tree/v0.8.2/sources
[omni]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/services/onlineMusic/README.md
[queue]: https://github.com/chthollyphile/folia-major/pull/981
[source-api]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/docs/folium/sources.md
[counterparts]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/services/onlineMusic/songCounterparts.ts
[apple]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/sources/appleMusic/README.md
[spotify]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/sources/spotify/README.md
[folia-navidrome]: https://github.com/chthollyphile/folia-major/blob/v0.8.2/src/services/navidromeService.ts
[navidrome]: https://www.navidrome.org/docs/developers/subsonic-api/
[subsonic]: https://www.subsonic.org/pages/api.jsp
[lyrics]: https://opensubsonic.github.io/docs/endpoints/getlyricsbysongid/
