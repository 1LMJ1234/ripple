# Ripple 8.77.1

雾痕旅途改用带柔边的水珠高度图。水珠受重力下滑并留下逐渐变细的水膜。歌词作为擦开水雾的区域透出窗外，笔画保留柔边。都市外景的清晰层和模糊层使用连续横向取样，循环移过窗口中央时仍能接上。

在「雾痕旅途 → 场景设计 → 歌词排版」可以选择「大小错落」或「统一字号」。默认排版放大短句，长句会缩小并分行。句内也会放大一个词或词组，连续歌词错开摆放。构图沿用 Ripple 的播放时间与笔顺，采用 Folia 雾笺的主词和错落构图思路。 [Folia 0.7.26 雾笺构图源码](https://github.com/chthollyphile/folia-major/blob/v0.7.26/src/components/visualizer/nebbia/nebbiaCompositions.ts)

关闭窗口只执行一次粒子退场。最小化时保持退场后的页面，窗口还原后再复原界面。

56 组源码测试及最终 EXE 的 27 项专项通过。用 2560×1368 画面查看城市横移至半周期的效果，未观察到原先的竖缝。通过实际按钮关闭与最小化，逐帧记录页面透明度，并验证真实还原。窗口验证覆盖本机 Electron 的退场交接。 [最终便携包日志](artifacts/visual-audit/glass-handoff-portable-final.log)
