# Ripple 8.78.0

雾痕旅途的「窗外地点」新增潮汐水族箱。水面光束、浮泡、水母和水草组成窗外层，雨窗、凝露、融雪仍可独立搭配。末班雨站的「灯光晕染」可调强度，拉到零时跳过泛光绘制。

三个空间场景的「字幕」按钮直达底部字幕设置。可单独显示当前句或译文，也可搭配下一句，最多三行。字幕支持字号和透明底板。有逐词时间的歌词会高亮正在演唱的词，暂停和跳转也跟随播放时间。各场景分别保存设置。

启动光环加入交错的冷暖光丝，最小化时光弧沿窗口边缘收向底部，退出时光带沿退场边缘扫过。切歌、切换场景和更改舞台设置时会出现局部光轨。

参考了 Folia 0.7.27 的底部字幕布局与雾笺水族箱。Ripple 使用自己的场景绘制、字幕实现和粒子。 [Folia 0.7.27](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.27) · [底部字幕布局源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/utils/lyrics/subtitleOverlayLayout.ts) · [雾笺水族箱源码](https://github.com/chthollyphile/folia-major/blob/v0.7.27/src/components/visualizer/nebbia/nebbiaAquarium.ts)

56 组源码测试与最终 Windows x64 EXE 的 39 项专项通过。隔离配置验证了场景和玻璃独立切换、字幕行数与跳转同步、晕染开关、切歌粒子、实际关闭与最小化，以及还原后的清理。启动光丝截图使用同一渲染器的应用内预览。 [便携版验证日志](artifacts/visual-audit/stage-light-portable-final.log)
