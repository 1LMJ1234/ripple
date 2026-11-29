'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.41'),version=require('../package.json').version;
assert.equal(version,'8.41.0');
const exe=path.join(root,'dist/release-8.41.0/Ripple-8.41.0-Windows-x64.exe'),bytes=fs.statSync(exe).size,sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const specs=[['release-common','stage-motion-qa.json'],['release-1180','stage-motion-qa.json'],['release-960','stage-motion-qa.json'],['navigation-common','navigation-qa.json'],['polish-960','polish-qa.json'],['integration-common','integration-qa.json']];
const reports=specs.map(([directory,file])=>{const r=JSON.parse(fs.readFileSync(path.join(base,directory,file),'utf8'));assert.equal(r.ok,true,directory);assert.equal(r.errors.length,0,directory);assert(r.checks.every(check=>check.ok),directory);assert.equal(r.package.sha256,sha256,directory);assert.equal(r.package.version,version,directory);return{directory,file,checks:r.checks.length,conditions:r.conditions,sourceFiles:r.package.files,frames:r.frames||null};});
const groups=require('../package.json').scripts.test.split('&&').length,total=reports.reduce((n,r)=>n+r.checks,0);
const manifest={version,bytes,sha256,groups,assertions:total,reports,createdAt:new Date().toISOString()};
fs.writeFileSync(path.join(base,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join(root,'AUDIT-8.41.0.md'),`# Ripple 8.41.0 验收记录

本轮完成 [8.40 性能细节](AUDIT-8.40.0.md) 后，继续按用户要求改进细节动画、增加舞台。最终交付包含两轮内容。实现说明见 [动画与舞台](docs/ripple-redesign/8.41-动画与舞台.md)。

## 最终 EXE 检查

- npm test 全量 ${groups} 组通过：[最终日志](artifacts/qa-8.41/tests-final.log)。新增换句边界连续、三种舞台构图、非法动效偏好回退、自定义关键帧中断、外部取消清理与最后切换意图测试。
- 三档主窗下验证新舞台及动画，追加导航、8.40 功能和独立窗口集成回归，共 ${total} 项断言通过，包含源码一致性检查。无已记录渲染异常。
${reports.map(r=>`- ${r.directory}：${r.conditions.join(' × ')}，${r.checks} 项；启动/重启核对 ${r.sourceFiles} 个运行文件。[报告](artifacts/qa-8.41/${r.directory}/${r.file})。`).join('\n')}

## 核心行为

- 使用合成 WAV 与隔离缓存中的原创时间轴歌词，原生按钮进入“设计舞台 → 舞台构图”，逐一选择聚光独白、双岸回声、潮汐字浪。暖白/暗夜均显示实际时间轴歌词；字浪检查真实的弧线字素布局；邻句节点保持最多五个。
- 暂停后连续改构图，最终镜头收尾；拖动到新时间位置后坐标有限、节点不堆积。三种动效性格的 CSS 与 JS 时长相同，快速切页结束后无旧画面或封面残留。
- 聊天手动滚动取消跟随，点“回到最新”完成一次滚动后释放状态。减少动态保持歌词与固定镜头；快速连续发出视图切换只提交最后一次。
- 导航、曲库长列表、编辑与撤销、关闭释放图表、创作模块首次加载继续回归。HTTP 遥控和原生迷你窗/桌面歌词按钮的暂停、继续、切歌、定位和关闭状态继续验证。
- 页面、抽屉、菜单、封面、按钮与弹窗使用共享动效参数；没有另建播放、歌词或音频处理系统。

## 测量与边界

阶段报告中的 30 帧采样是本机观测，不能证明所有动画或硬件固定帧率。PV、光谱内部渲染算法未重写。8.40 启动中位数为 2629 → 2653 ms，没有达到提示词的 15% 改善目标；本版保留结构性延后加载，不宣称启动提速。

测试为隔离配置、合成音频、原创歌词和受控在线/设备数据。未使用用户日常曲库；没有实体手机网络、声卡插拔、平台登录或所有在线音源实测。普通 LRC 时刻仍为估算。Demucs/AudioSR 保持取消，旧版 EXE 保留。

[Ripple 8.41.0 Windows x64](dist/release-8.41.0/Ripple-8.41.0-Windows-x64.exe)

- 字节数：${bytes}
- SHA-256：${sha256}
- [机器可读验收清单](artifacts/qa-8.41/release-manifest.json)
`);
console.log(JSON.stringify({version,bytes,sha256,total,groups}));
