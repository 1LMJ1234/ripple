# Ripple 音频与后端接入

`index.html` 在 renderer 前加载 `playback-engine.js`。`ensureAudioAnalysis()` 创建现有 `source`/`fxBusIn` 后：

```js
state.playbackEngine = PlaybackEngine.attach({
  audio, context: state.audioContext, source, inputNode: state.fxBusIn,
  getTrack: () => state.tracks[state.current],
  getNextTrack: () => /* 根据队列/循环/随机返回已知下一曲对象，无需切歌 */,
  canAdvance: () => /* AB 循环和本曲结束睡眠关闭时才允许 */,
  commitTrack: (track, transition) => selectTrack(state.tracks.findIndex(t => t.id === track.id), true, { playbackTransition: transition, preserveRadio: true }),
  getEqHeadroomDb: () => /* 对 EQ/音效正向增益的保守余量 dB */,
  onStatus: status => /* UI 展示 status.message/normalization/gainDb */
});
state.playbackEngine.configure({ crossfadeSeconds: 0, gapless: false, normalization: false });
state.playbackEngine.selected(state.tracks[state.current]);
```

注意 attach 已将 source 接入独立轨道 GainNode 后进入现有 fxBusIn，不要再直接 `source.connect(state.fxBusIn)`，否则会产生重复声音。普通 `selectTrack` 完成 audio.src/load 后调用 `engine.selected(track,{transition:options.playbackTransition})`。`audio ended` 先处理 sleep/AB，然后 `if(engine.handlesEnd()) return`。队列/循环/随机改变时 `engine.prepareNext()`。EQ/音效变化时 `engine.applyLoudness()`。窗口关闭 `engine.destroy()`。

引擎普通模式默认保持现有音频元素。等功率交叠仅下一首已获得 url/预载成功才启动，3 dB 相关峰值余量，不宣称无缝。可解码本地双曲 PCM 在同一 AudioContext 时钟按 `currentEnd===nextStart` 调度，音频元素保持歌词/媒体控制的影子时钟；暂停/拖动监听会停源或重建，AB/本曲睡眠阻止跨曲预调度。40 MiB 文件/96 MiB PCM 双曲预算/15 分钟单曲限制失败自动退回普通。模式应标注“本地 PCM 连续调度”，设备/有编码静音的音源不能保证听感无间隙。PCM 模式不做交叠。

`engine.inspect()` 返回模式、缓冲个数/字节、分析状态、已预取曲目 ID、时钟、`gaplessBoundary:{currentEnd,nextStart,differenceMs}`，用于测试。`engine.clock()` 可用于歌词/进度等精确时间；原生 audio.currentTime 仍继续更新。

所有新增 IPC 仅允许主窗口的 index.html 顶层 frame；桌面歌词、Wallpaper iframe、远程页没有权限。

| preload API | 请求/返回 |
| --- | --- |
| `localAudioRead({id,path})` | 只读已导入/曲库恢复路径，`{ok,bytes:Uint8Array,error}`，40 MiB 限制 |
| `loudnessGet(id,fingerprint)` | 命中 `{integratedLufs,gainDb,peak,algorithm,fingerprint,...}` 或 null |
| `loudnessSet(id,fingerprint,record)` | 只允许已导入曲目与受限测量数据；引擎内部使用 |
| `matchGet(id)` | 用户确认结果或 null，优先于任何自动匹配 |
| `matchCandidates({id,title,artist,query?})` | `{candidates:[{platform,id,title,artist,album,duration,coverUrl,version,...}],errors,canceled?}`，需已导入本地曲目 |
| `matchSelect({trackId,platform,songId,pure?})` | `{ok,match,lyricError,canceled?,error?}`，只能选择本次候选；match 已下载封面/歌词、持久化到独立确认存储 |
| `matchCancel(id)` | 失效当前候选查询/提交请求代次，迟到响应不提交 |
| `matchReset(id)` | 清除手动确认并失效任务；renderer 同时删除 track.lyricSongId/matchPlatform/userConfirmed 属性和旧 local-match 缓存，才重新自动匹配 |
| `cacheProtect({trackId,url,coverUrl,platform,songId})` | 每次选曲、封面或 url 更新后调用，quota/清理保护正在使用的文件 |
| `cacheManageStats()` | `{online,offline,categories:{audio,covers,lyrics},protectedFiles,undo:[{token,files,bytes,expiresAt}]}`，文件扫描为统计真相 |
| `cacheManageClean({scope:'online'/'offline'/'all',order:'size'/'time',olderThanDays?,bytes?})` | `{ok,token?,files,bytes,expiresAt?,protectedFiles,stats}`，移到60秒可撤销缓存暂存，单次最大1GiB，原本地媒体不会进入清理目录 |
| `cacheUndo(token)` | `{ok,restored,stats,error?}`，保留较新重下载文件，不覆盖 |
| `cacheAudioGet(id)` | 校验实际音频缓存存在后 `{url,bytes,cachedAt,offline:true}` 或 null；在线取流前优先读取，离线仍可播放 |
| `cacheAudioSave({id,url})` | 仅已验证 `stream://audio/` URL，`{ok,url,bytes,cachedAt,offline,error}`，单曲256MiB/总quota1GiB，120秒超时 |
| `cacheAudioCancel(id)` | 停止下载，并清理本次 partial 文件 |
| `settingsSnapshotRead()` | `{data,version:2,recovered}`，主/备份均无效则 data={}；source 未被清空 |
| `settingsSnapshotWrite(data)` | 2MiB 上限，原子快照+有效旧版备份，用于导入迁移和设置更改后防损坏快照 |
| `runtimeDiagnostics()` | Electron 进程内存/cpu、pendingStreams/cacheWrites/downloads；内存单位KiB，无Cookie/路径 |

本地身份导入使用文件大小与首/中/尾64KiB采样内容 SHA-256，并在 identity store 关联旧版路径 ID，尽量恢复移动后的 ID。已保存旧曲库不批量改写 ID。导入同一内容会获得同一 ID，renderer 导入时应对现有 ID 执行路径更新与去重。采样内容指纹不是声学指纹；修改文件标签/编码内容可能改变识别结果。

纯音乐确认使用 `matchSelect({trackId,pure:true})`，无需伪造在线候选。真实查询候选在取消、重置或新查询时失效；同一歌曲确认和重置写入串行，重置不会被更早的写入覆盖。

`recommendExternal({endpoint,query,limit})` 只在用户主动请求时调用，默认关闭；向用户填入的公网 HTTPS 服务 POST `{query,limit}`。服务应返回 `{recommendations:[{title,artist,genre,reason}]}`，IPC 结果为 `{ok:true,recommendations,checkedAt}` 或 `{ok:false,error,canceled?}`。不发送音频、历史画像、Cookie 或认证头。每次请求限制10秒、256 KiB、30条；禁用 URL 用户密码、局域网地址与重定向，DNS结果检查后固定本次连接地址。`recommendExternalCancel()` 取消当前请求；新的请求也自动替换旧请求。返回内容仅用于本地已知歌曲匹配和展示，不提供虚构音源。

ReplayGain 优先使用 metadata.common 的 gain dB / peak ratio。缺失时仅用户开启均衡才在 Worker 测量；同一时刻一个测量任务，选曲/关闭立即终止，不向网络发送音频。算法是带门限 K 加权、sample peak 加2dB余量，非认证 true-peak / 整专辑分析。增益节点在音效/EQ之前，现有 compressor/主音量保留。
