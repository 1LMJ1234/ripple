'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.40'),version=require('../package.json').version;
assert.equal(version,'8.40.0');
const exe=path.join(root,'dist/release-8.40.0/Ripple-8.40.0-Windows-x64.exe'),bytes=fs.statSync(exe).size,sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const read=(dir,file='polish-qa.json')=>JSON.parse(fs.readFileSync(path.join(base,dir,file),'utf8'));
const specs=[['release-common'],['release-1180'],['release-960'],['navigation-common','navigation-qa.json'],['integration-common','integration-qa.json']];
const reports=specs.map(([dir,file])=>{
 const r=read(dir,file);assert.equal(r.ok,true,dir);assert.equal(r.errors.length,0,dir);assert(r.checks.every(row=>row.ok),dir);
 assert.equal(r.package.version,version,dir);assert.equal(r.package.sha256,sha256,dir);
 return{directory:dir,file:file||'polish-qa.json',checks:r.checks.length,sourceFiles:r.package.files,conditions:r.conditions,listCost:r.listCost||null};
});
const samples=prefix=>Array.from({length:3},(_,i)=>{const r=read(prefix+(i+1));assert.equal(r.ok,true);assert(Number.isFinite(r.startup.shellMs)&&r.startup.shellMs>0);return{shellMs:r.startup.shellMs,domReadyMs:r.startup.domReadyMs};});
const baseline=samples('baseline-final-'),optimized=samples('optimized-');
const median=(rows,key)=>rows.map(row=>row[key]).sort((a,b)=>a-b)[1];
const startup={baselineVersion:'8.39.1',currentVersion:version,baseline,optimized,baselineMedianMs:median(baseline,'shellMs'),optimizedMedianMs:median(optimized,'shellMs')};
startup.changePercent=Math.round((startup.optimizedMedianMs/startup.baselineMedianMs-1)*1000)/10;
const groups=require('../package.json').scripts.test.split('&&').length,total=reports.reduce((sum,r)=>sum+r.checks,0);
const manifest={version,bytes,sha256,exe:path.relative(root,exe).replaceAll('\\','/'),groups,assertions:total,reports,startup,createdAt:new Date().toISOString()};
fs.writeFileSync(path.join(base,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join(root,'AUDIT-8.40.0.md'),`# Ripple 8.40.0 验收记录

本次为性能与精细打磨的一批交付，范围见 [实现说明](docs/ripple-redesign/8.40-性能与精细打磨.md)。

## 最终包验证

- 全量 npm test：${groups} 组通过，[最终日志](artifacts/qa-8.40/tests-final.log)。新增确定的分页边界、有序依赖加载、并发合并、失败重试及打点精确撤销测试。
- 打包后的 EXE 在三种主窗尺寸验证新增功能，并回归导航、手机遥控、迷你窗和桌面歌词。共 ${total} 项断言通过，包含源码一致性检查；各报告无已记录渲染异常。
${reports.map(r=>`- ${r.directory}：${r.conditions.join(' × ')}，${r.checks} 项；启动和重启各核对 ${r.sourceFiles} 个运行源码文件。[报告](artifacts/qa-8.40/${r.directory}/${r.file})。`).join('\n')}

## 行为检查

- 原生在线列表注入 423 条测试数据，首批只创建 120 行；真实点击追加 60 行，方向键到下一批，滚动追加，末项索引与标题正确，换查询后旧 DOM 释放。原有媒体继续播放。
- 暖白与暗夜下截图检查在线、曲库、歌单、听歌足迹、曲库体检、遥控设置、歌词工坊、设备页和标准/唱片/舞台/沉浸模式。新增检查播放栏在窗口范围内；检查元信息字号与菜单可达。
- 500 行歌词编辑：打点保留其他行 DOM，撤销清回刚打点的行，空格打点不暂停音乐，Tab 限定编辑面板，Esc 关闭释放内容；模拟文档隐藏后时钟无文本更新。
- 关闭足迹或打开其他功能页释放图表；重新打开重建，没有删除原统计数据。
- 创作脚本未在初始脚本列表中；首次打开加载真实编辑器，关闭先于加载完成时不弹出旧请求，入口与命令各保持一个。关闭后预览工作停止。
- 设备变化事件使用受控枚举结果测试真实界面监听，打开的输出下拉更新，原输出值与音乐保持。没有切换实体声卡或测试物理插拔。
- 沿用 8.39.1 的实际 HTTP 请求和原生独立窗口验证，确认暂停、继续、切歌、定位、关闭状态与透明桌面歌词仍工作。

## 启动与性能边界

对 8.39.1 便携包与最终 8.40.0 便携包各运行三次，使用新隔离配置、1440 × 900 主窗。记录应用既有“界面准备完成”指标；旧版 ${baseline.map(r=>r.shellMs).join(' / ')} ms，新版 ${optimized.map(r=>r.shellMs).join(' / ')} ms。中位数 ${startup.baselineMedianMs} → ${startup.optimizedMedianMs} ms，变化 ${startup.changePercent}%。这是本机观测值，包含磁盘缓存、渲染和系统调度影响，不能单独归因于按需加载，也不能保证其他机器同幅改善。

已从首屏移走约 35 KB 的创作脚本与编辑器 DOM；没有延迟 PV、场景或音频引擎，未把提示词的所有启动模块改造视为完成。在线列表首次 DOM 更新耗时仅作为报告中的同步探针记录，不等于端到端帧时；不宣称所有操作固定 60 FPS 或每帧小于 16 ms。

## 测试范围与交付

测试使用隔离 profile、合成 WAV、原生 Electron 窗口和受控在线/设备列表。未修改日常账号或曲库，未实测平台账号登录、实体手机 Wi-Fi、防火墙、所有音源或声卡兼容性。睡前模式、M3U 导入、本地自建歌单等后续功能池尚未实现；Demucs/AudioSR 继续取消，旧版交付保留。

[Ripple 8.40.0 Windows x64](dist/release-8.40.0/Ripple-8.40.0-Windows-x64.exe)

- 字节数：${bytes}
- SHA-256：${sha256}
- [机器可读清单](artifacts/qa-8.40/release-manifest.json)
`);
console.log(JSON.stringify({version,bytes,sha256,total,groups,startup}));
