# Ripple

Ripple 是 Windows 沉浸式音乐播放器。当前桌面源码版本 **8.100.45**。

[下载 Windows x64 便携版](https://github.com/1LMJ1234/ripple/releases/latest)。运行前先正常退出托盘中的 Ripple 实例。

- [AI 开发总交接](AI_DEVELOPMENT_PROMPT.md) 汇总产品入口、源码位置、设计约定和验收命令。
- [总更新日志](CHANGELOG.md) 收录版本记录。[历史审计归档](docs/archive/history/INDEX.md) · [移动端说明](mobile/README.md)
- 「在线」可连接 Navidrome 私有曲库，支持搜索、封面、同步歌词和混合待播队列。[连接与取流说明](docs/folia-audio-source-study.md#navidrome-私有曲库)

## 开发

`npm.cmd ci` 从锁文件安装依赖。`npm.cmd start` 启动源码版。`npm.cmd test` 运行测试。`npm.cmd run build` 构建便携版。扩展验收入口和环境说明见开发总交接。

素材、模型和音频依赖见 [3D 声明](THIRD-PARTY-3D.md) 和 [历史音频模型声明](THIRD-PARTY-AUDIO.md)。
