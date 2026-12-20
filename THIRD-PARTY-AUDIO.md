# Ripple 原声与音频组件

## 8.100.57

《潮光手记》由本项目的 `tools/compose-tidal-notes.cjs` 合成并编排。使用固定随机种子和合成乐器，生成 48 kHz 双声道 PCM。程序内含 54 秒 FLAC 和自带的定时文字。试听页的片段、波形取样和 Windows 实机预览均使用这份作品。试听页比较不同版本的数字声场处理，不含外部曲库录音。

播放服务使用 [sax](https://github.com/isaacs/sax-js) 解析 RSS、Atom 和 WebDAV 目录，使用 [m3u8-parser](https://github.com/videojs/m3u8-parser) 和 [mux.js](https://github.com/videojs/mux.js) 读取公开的 AAC 直播。新增依赖和传递依赖的原许可证文本保存在 [source-notices.txt](src/source-notices.txt)，随应用打包。版本见 `package-lock.json`。

曲目与台站的在线播放权限由对应发布方提供。搜索结果不代表允许再发布。本地连接信息和授权不随应用或源码包分发。

## 旧版记录

> 历史记录：以下为 8.34 的可选 AI 组件。8.35 已移除相应源码、安装器与运行入口，当前版本不包含或调用这些组件。保留此文档供旧版和既有下载文件追溯。

### 本地音频模型与运行环境

声音实验室通过独立的本机 Python 环境使用下列上游组件，没有把模型权重编进 Electron EXE：

- Demucs 4.0.1：MIT，[上游代码与许可证](https://github.com/facebookresearch/demucs/blob/main/LICENSE)。模型为上游发布的 `htdemucs_6s`；六轨含实验性钢琴/吉他输出。
- AudioSR 0.0.7 代码：MIT，[上游代码与许可证](https://github.com/haoheliu/versatile_audio_super_resolution/blob/main/LICENSE)。
- AudioSR basic 模型卡标示 Apache-2.0：[模型仓库](https://huggingface.co/haoheliu/audiosr_basic)，本轮核对 revision `74a47f49061a1e788e968cc43ad45c0b6243f37d`；[Apache-2.0 全文](https://www.apache.org/licenses/LICENSE-2.0)。
- Python 3.11、PyTorch 2.5.1、torchaudio、torchvision、uv 及其他 Python 依赖的各自许可证保留于它们的独立安装目录或包元数据中。安装脚本使用上游发布物，锁定主要引擎版本；不把这些包视为 Ripple 自有代码。

模型输出可能含估计错误、串音及生成伪影。Ripple 保留原文件，不把生成版本标作原始母带。
