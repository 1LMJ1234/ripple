# Ripple 8.76.4 场景更新

播放带歌词的歌曲，在音乐空间打开「场景舞台」，选择场景后进入「场景设计」。

| 场景 | 可以调整的效果 |
| --- | --- |
| 雾痕旅途 | 「玻璃表面」可选雨窗、凝露和融雪，与都市、海岸、小镇及自定义外景独立搭配。逐笔书写时擦痕透出窗外，凝露在擦痕处变薄，融雪模式有远近雪粒、玻璃边缘的冰晶及慢速水痕。 |
| 末班雨站 | 「站台光线」可选蓝调时刻、深夜。「机位」可选候车灯牌、沿轨低机位。湿轨面有冷暖光泽，站台积水映出实体场景。灯牌主屏显示当前歌词和翻译，底部滚动预告下一句。 |

## Folia 参考

2026-11-07 核对官方最新正式版为 0.7.26，固定提交 `cc6226e`。查阅该版的发布说明及雾笺的凝露、雪粒和白气遮罩实现，以及町景的歌词灯牌、景深和泛光代码。Ripple 的玻璃、站体和材质使用本项目的代码和素材。融雪采用两层雪粒、周期性冰晶和水珠的简化表现。末班雨站保留现有站台世界，用冷暖光线、轨边视角和实体屏分配画面重点。Folia 侧对照来自正式版源码及上游记录。 [正式发布](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.26) · [凝露与外景](https://github.com/chthollyphile/folia-major/pull/977) · [融雪](https://github.com/chthollyphile/folia-major/pull/987) · [遮罩缓存](https://github.com/chthollyphile/folia-major/pull/988) · [町景渲染](https://github.com/chthollyphile/folia-major/pull/999)

## Windows 验证

- 56 组源码测试通过。最终 EXE 在隔离配置下启动，场景专项 19 项与整体验证 33 项通过。专项覆盖玻璃与外景独立选择、双向跳进度、暂停、灯牌预告、设置保存和着色器错误。验证使用合成音频。
- 1920 × 1080 的约 7 秒播放采样中，雾痕旅途约 60 帧/秒，末班雨站约 52 帧/秒。两者的 P95 帧间隔分别为 24.6 ms 和 25.4 ms。8.76.3 的解包基线分别为 18.4 ms 和 18.5 ms，本次短测帧间隔尾部更长。关闭玻璃水量后的 76 帧里，已写完的当前句和水纹贴图均为零次重传。
- 本机截图保存在 `artifacts/visual-audit/folia-0726-after/`，8.76.3 对照在 `artifacts/visual-audit/folia-0726-before/`。运行日志为 `folia-0726-portable-focused.log` 和 `folia-0726-portable-regression.log`。
