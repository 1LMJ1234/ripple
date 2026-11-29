# 3D 唱机依赖

Three.js 0.186.1（MIT）用于 WebGL 渲染、相机、材质、射线与导出。源码以精确版本保存在开发依赖中，运行包只含 `src/vendor/three.module.js`、`three.core.js`、`OrbitControls.js`、`RoomEnvironment.js` 与完整 [许可证](src/vendor/THREE-LICENSE.txt)。两个附加模块的裸导入改为同目录相对导入；没有外部脚本或 CDN 请求。

`node tools/sync-three-vendor.mjs` 可从已安装的精确版本重新同步。引擎仅在首次进入唱片室时加载；3D 无法运行时保留原平面唱机与共享播放控制。

唱机模型、木纹与默认唱片纹理由本项目程序生成，没有下载第三方模型或品牌资产。模型构建代码在 `src/turntable-3d-model.js`。

参考：[WebGLRenderer](https://threejs.org/docs/pages/WebGLRenderer)、[OrbitControls](https://threejs.org/docs/pages/OrbitControls)、[GLTFExporter](https://threejs.org/docs/pages/GLTFExporter.html)。

## 叙事场景的 Three.js 附加模块

同一精确版本 0.186.1、MIT：GLTFLoader、BufferGeometryUtils、SkeletonUtils 和 Reflector。裸导入及工具依赖改为同目录相对导入，保留原 Three.js 许可证。`tools/sync-three-vendor.mjs` 可重建这些文件。模型与外部地图来源单独记录在 `src/assets/narrative/ASSET_SOURCES.md`；不能把它们视为 Three.js MIT 授权内容。
