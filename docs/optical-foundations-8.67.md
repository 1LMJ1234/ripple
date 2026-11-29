# 设计依据与实现边界

参考华为 HarmonyOS 7 官方展示中的光感反馈、光随指动与空间层级，并以 Windows Electron 的 CSS、Canvas、原生顶层浮层和现有 View Transition 引擎实现。本实现不声称与鸿蒙原生渲染一致。

- [HarmonyOS 7 官方介绍](https://consumer.huawei.com/cn/harmonyos-7/)
- [华为设计入门与指南](https://developer.huawei.com/consumer/cn/design/devstart/)
- [华为设计体系](https://developer.huawei.com/consumer/cn/design/)
- [官方背景与内容模糊能力介绍](https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/arkts-blur-effect)

设计选择：材质和布局解耦，正文与玻璃装饰分层，优先保证可读性；毛玻璃提供更稳定的底色，液态玻璃用柔和反射与边缘亮度表现光感，不缩放或扭曲正文。浮层统一依据锚点和实际视口进行边界适配；没有通过大范围提高 z-index 掩盖错位。

原生检查包括三种材质、两种外观、短窗口、150% 缩放，以及浮层、字体、粒子预算、播放控制、唱机和模式切换。新增粒子只有发生交互时才创建，不持续运行背景循环。系统减少动态与舒适模式保留即时反馈。

所有自动检查使用隔离配置与测试素材。手机页面通过本地 HTTP 与视口模拟检查，未宣称在真实手机上穷尽测试。帧率、玻璃观感与系统窗口动画受硬件和操作系统影响。具体报告记录在发布目录的 `release-audit.json`。
