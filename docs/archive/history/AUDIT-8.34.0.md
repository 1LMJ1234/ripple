# Ripple 8.34.0 · 声音实验室验收

最终同一个 Windows x64 便携 EXE 通过 28 组自动测试和 1604 项原生断言，零渲染异常。三个窗口尺寸与独立 AI 端到端运行均校验包内全部运行源码、版本及 EXE 哈希；不是仅运行开发目录。

| 原生运行 | 尺寸 | 断言 | 异常 |
|---|---|---:|---:|
| common | 1440 × 900 | 589 | 0 |
| small | 820 × 720 | 347 | 0 |
| large | 2560 × 1368 | 347 | 0 |
| ai-smoke | 1440 × 900 | 321 | 0 |

## 实际音频检验

- 原生 OfflineAudioContext 绘制样本确认旁路误差小于 1e-6，五个 HRTF Panner 实际输出非零音频；单声道折叠左右一致；设备及左右耳滤波输出有限有效。
- 连续 100 次声场微调复用同一套图，节点数受限；旁路淡出后 HRTF、滤波与仪表节点全部释放。关闭、暂停及离开仪表页停止额外绘制。
- 真实默认输出设备切换成功，原歌曲和音量不变；没有测试实体六声道音箱输出、蓝牙编解码器或设备拔插。
- 暖白/暗夜 × 清透/毛玻璃/液体玻璃，在普通、小、大窗口验证可点击区域和窗口边界。
- 最终 EXE 实际启动独立 Python 环境检查，实际生成六条 Demucs WAV，实际试听并返回原歌曲，实际完成 AudioSR 48 kHz 生成，并验证取消自己的任务。
- 实际模型推理期间暂停动态绘制，真实媒体继续推进；完成后恢复原有视觉策略。

## 独立的真实模型样本

本机 GPU 为 NVIDIA RTX 3070 Ti Laptop 8 GiB。六轨分离测试处理 8 秒原创合成 WAV，耗时 5.3 秒，输出六条 44.1 kHz 双声道 WAV。16 kHz 双声道的 3 秒原创低带宽样本经 AudioSR 生成 48 kHz / PCM24 双声道 WAV，耗时 70.8 秒。

逐声道 RMS 与输入重采样基准的相对误差为 0.133%、0.183%；保持时长和声道数。频谱显示与单纯插值不同的高频生成。此测量不是原始细节恢复证明，也不是分离准确率或听感提升评价。默认试听 24 步；长曲 50 步没有整首长期性能保证。

权重、环境和处理均为本机执行；首次需要下载模型。AudioSR 原版权重 6,178,189,563 字节，SHA-256 核对为 8a3506b9619ed32435ce2c115604750c7bddb5ad8502be7b1a3131bde878aa01。Python 依赖检查没有冲突。

## 回归与范围

普通窗口同时回归歌词舞台、PV 四风格与字符效果、拼贴中心模糊、响应式按键、作品集与重启草稿恢复。新音效默认旁路，不替换原播放引擎。原曲、账号、音源登录、曲库数据没有被清理或迁移；本轮没有重新测试在线登录。测试使用隔离配置和原创/合成媒体。

最初失败安装目录的批量清理被自动审批以“策略阻止”拦截，未重试删除；保留该目录不影响有效的 dist/RippleAI 环境。

## 证据

- 普通窗口（历史路径未保留：`artifacts/qa-8.34/release-common/record-house-qa.json`）、小窗口（历史路径未保留：`artifacts/qa-8.34/release-small/record-house-qa.json`）、大窗口（历史路径未保留：`artifacts/qa-8.34/release-large/record-house-qa.json`）、原生 AI 完整流程（历史路径未保留：`artifacts/qa-8.34/release-ai-smoke/record-house-qa.json`）
- [实际模型检验](../../../artifacts/audio-ai/physical-validation.json)、28 组自动测试（历史路径未保留：`artifacts/qa-8.34/automated-tests-final.log`）、构建日志（历史路径未保留：`artifacts/qa-8.34/build-final.log`）
- 暗夜声场（历史路径未保留：`artifacts/qa-8.34/release-common/834-field-dark.png`）、暖白声场（历史路径未保留：`artifacts/qa-8.34/release-common/834-field-light.png`）、实际 AI 音轨（历史路径未保留：`artifacts/qa-8.34/release-ai-smoke/834-ai-real-stems.png`）、实际超分结果（历史路径未保留：`artifacts/qa-8.34/release-ai-smoke/834-ai-superres-complete.png`）
- [实现说明与边界](../../ripple-redesign/8.34-声音实验室.md)、[上游组件](../../../THIRD-PARTY-AUDIO.md)、汇总（历史路径未保留：`artifacts/qa-8.34/final-summary.json`）

EXE：94,833,208 字节。SHA-256：`68492caa6c82a7db580ab9924b8ff84b95b5e7d1242ea6009d97df87e94e1b44`。
