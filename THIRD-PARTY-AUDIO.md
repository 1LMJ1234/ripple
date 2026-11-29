> 历史记录：以下为 8.34 的可选 AI 组件。8.35 已移除相应源码、安装器与运行入口，当前版本不包含或调用这些组件。保留此文档供旧版和既有下载文件追溯。

# 本地音频模型与运行环境

声音实验室通过独立的本机 Python 环境使用下列上游组件，没有把模型权重编进 Electron EXE：

- Demucs 4.0.1：MIT，[上游代码与许可证](https://github.com/facebookresearch/demucs/blob/main/LICENSE)。模型为上游发布的 `htdemucs_6s`；六轨含实验性钢琴/吉他输出。
- AudioSR 0.0.7 代码：MIT，[上游代码与许可证](https://github.com/haoheliu/versatile_audio_super_resolution/blob/main/LICENSE)。
- AudioSR basic 模型卡标示 Apache-2.0：[模型仓库](https://huggingface.co/haoheliu/audiosr_basic)，本轮核对 revision `74a47f49061a1e788e968cc43ad45c0b6243f37d`；[Apache-2.0 全文](https://www.apache.org/licenses/LICENSE-2.0)。
- Python 3.11、PyTorch 2.5.1、torchaudio、torchvision、uv 及其他 Python 依赖的各自许可证保留于它们的独立安装目录或包元数据中。安装脚本使用上游发布物，锁定主要引擎版本；不把这些包视为 Ripple 自有代码。

模型输出可能含估计错误、串音及生成伪影。Ripple 保留原文件，不把生成版本标作原始母带。
