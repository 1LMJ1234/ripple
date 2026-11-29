# Ripple 8.24 · 队列拼贴中心模糊

参考 [Folia v0.7.17](https://github.com/chthollyphile/folia-major/releases/tag/v0.7.17)，固定提交 `a3574a784cb20972ac85edfd71449b1eb848ea7f`。研究发布说明、Lattice、共用墙面 CSS 与 Bravais 的材质分层；没有运行 Folia 安装包。本模式是按用户要求新增的 Ripple 模式，不把它描述为该提交已有的同名开关。

## 参考到的实现原则

- [wall.css](https://github.com/chthollyphile/folia-major/blob/a3574a784cb20972ac85edfd71449b1eb848ea7f/src/components/wall/wall.css)：海报、选中层、工具层分离，指针不被装饰遮挡；源码特别说明给每张卡片加 backdrop-filter 会增加独立合成层的成本。
- [Lattice.tsx](https://github.com/chthollyphile/folia-major/blob/a3574a784cb20972ac85edfd71449b1eb848ea7f/src/components/app/lattice/Lattice.tsx)：队列显示与真实播放状态分离，视觉偏好独立保存，跨墙交接避免重复叠加遮罩。
- [bravaisSeamLooks.css](https://github.com/chthollyphile/folia-major/blob/a3574a784cb20972ac85edfd71449b1eb848ea7f/src/library/suites/bravais/bravaisSeamLooks.css)：局部材质跟随主题，模糊与前景文字的可读性分开处理。

## 本轮实现

- 队列拼贴新增“清晰原图 / 中心模糊”，默认保持清晰原图。
- 中央区域模糊，向四周平滑衰减；被选中的唱片、歌词、按钮以及导航、筛选、播放栏保持清晰。
- 模糊只有一个局部采样层，位于普通封面之上、选中封面之下。模糊层使用反向相机位移固定在窗口中央；拖动封面墙时不跟着漂移。
- 强度：轻柔 8 px、自然 16 px、浓郁 24 px。范围：小 40%、自然 60%、宽阔 80%。设置只在队列拼贴中显示，保存在本地。
- 减少动态时取消模糊入场动画。离开拼贴或关闭此模式时停止绘制模糊层；不会新建常驻动画循环，也不复制封面 DOM。

入口：进入拼贴，右上设置 → 聆听 → 拼贴氛围 → 中心模糊。若侧栏可见，“场景与氛围”在拼贴中直接进入此分类。

## 验证方法

使用隔离配置与原创棋盘封面进行真实 Chromium 截图对比：中央必须发生像素变化，外缘保持原样，选中封面在开关模糊前后保持原样。原生鼠标拖动验证模糊区域固定，点击验证装饰不拦截操作，重启验证偏好保存。另检查两主题、三种材质、多个窗口、选歌共享封面转场和 5000 首队列。

截图差异与短时间 rAF 采样是本机回归证据，不代表 Folia 的性能或长期 GPU 帧率。
