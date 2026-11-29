'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.21.0',base=path.join(root,'artifacts/qa-8.21');
const relativeExe=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`,exe=path.join(root,relativeExe),bytes=fs.statSync(exe).size,sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const runs=['common','small','large'].map(size=>{
  const relative=`artifacts/qa-8.21/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,relative),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||!r.studioSheetPan||r.stage821?.length!==16)throw Error('Final EXE regression incomplete: '+size);
  if(size==='common'&&!r.checks.some(c=>c.ok&&c.name.startsWith('Needle previews a mechanically valid target')))throw Error('Full mechanical regression is missing');
  return{size,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,package:r.package,queue:r.studioQueuePan,library:r.studioLibraryPan,sheet:r.studioSheetPan,stage:r.stage821,animations:r.studioHandoffs,materials:r.materialInventory.length,buttons:r.buttonInventory.reduce((n,g)=>n+g.buttons.length,0),report:relative};
});
const testLog=fs.readFileSync(path.join(base,'automated-tests-final.log'),'utf8');if(!testLog.includes('QQ_NATIVE_OK')||!testLog.includes('deterministic staggered glow/clear entry'))throw Error('Unit log incomplete');
const summary={ok:true,version,bytes,sha256,checks:runs.reduce((n,r)=>n+r.checks,0),automatedGroups:23,runs,boundaries:['Isolated profiles, synthetic WAV, original SVG covers and fixture lyrics.','Short local RAF sampling; not sustained GPU FPS or a Folia benchmark.','Source clock and cancellation are tested; real private account authorization and remote member tracks were not reverified.']};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
const rows=runs.map(r=>`| ${r.size} | ${r.conditions.join(' × ')} | ${r.checks} | ${r.errors} | [报告](${r.report}) |`).join('\n');
const perf=runs.flatMap(r=>[['队列',r.queue],['本地曲库',r.library],['本地歌单',r.sheet]].map(([name,p])=>`| ${r.size} · ${name} | ${p.entries} | ${p.nodes} | ${p.reads} | ${p.frames} | ${p.p95.toFixed(2)} ms |`)).join('\n');
const audit=`# Ripple ${version} 功能、界面与交付审计

2026-10-11。针对同一个最终便携 EXE 的检查；测试使用隔离配置、合成 WAV、原创封面和测试歌词，未操作用户正常进程、私人曲库或账号。

## 交付

[Windows EXE](${relativeExe})，${bytes.toLocaleString('en-US')} 字节。SHA-256：

\`${sha256}\`

保留 8.20.0 及更早历史包。沿用未签名配置，依赖版本未变。

## 逐项完成

按“截图故障→拼贴交互→菜单与选项归属→封面切换→舞台→歌词排版与入场→唱机→音源加载→清理和审计”的依赖顺序完成。具体修改、参考源码和实现边界见 [任务排序与研究](docs/ripple-redesign/Folia-8.21-逐项重设计与实现.md)。

- 截图复现：一个队列条目只生成一个封面节点；多条目周期展示也只展开一个物理封面。未展开项没有整套播放按钮，紧贴封面没有边框/圆角。中英混排歌词逐字入场保持横排。
- 菜单：音乐空间仅六个模式；右侧新增“聆听”。分类下仅显示一个内容区，参数逐级进入、有返回路径。阅读、镜头和队列聚焦只在适用模式出现；歌词入场可按模式或所有模式统一。沉浸播放去向有正确的选项值与持久化。
- 舞台：八种构图在两种主题和三个窗口逐一检查内容安全范围。聊天外层无框、歌曲封面头像、输入与送达状态由媒体时钟决定；暂停不漂移，后退无未来消息。新增镜头静止/舒缓/舒展设置。
- 阅读：八种版式具有实际不同的字体/间距/对齐/边饰；扇形随当前句形成弧线，手动滚动可暂停跟随。滚轮、拖动、方向键和回到当前句在真实窗口验证。
- 歌词出现：逐字以透明度和模糊从无到清晰；高光每字依次入场再退去，不永久整行发光；新增浮升、雾散。短句切换清除旧 span，Unicode 分词缓存有上限。
- 唱机：SVG 机身随主题变成香槟/石墨金属，封面铺满唱盘，纹路减弱；机身播放/切歌/音量控制继续操作原音频实例。完整常规窗口回归验证取片、拖放、换歌、唱针预览/提交/取消与快速切歌收敛。
- 音源加载：真实待请求歌曲封面、轨道与呼吸动效；保留真实请求 busy 状态、取消与失败文案，没有虚构加载百分比。
- 一镜到底：五个目的地的共享封面动画确实处于运行中；快速打断后快照释放，保持同一个播放引擎。沉浸音量按键不呼出菜单或播放栏。
- 清理：移除两个重复旧舞台渲染路径及临时升级脚本；保留当前播放、曲库、账号与历史发布资料。未以大规模删除 CSS 或重写播放引擎替代有证据的清理。

## 最终 EXE 回归

| 窗口 | 尺寸 | 通过断言 | 渲染异常 | 原始记录 |
|---|---|---:|---:|---|
${rows}

合计 ${summary.checks} 条原生断言。常规窗口包含完整唱片机械与播放回归，小/大窗口包含展示、菜单、键盘、拖动、主题、重启及本版新增检查。每次启动和重启逐个比较实际包内 ${runs[0].package.files} 个源码/资源文件与工作区 SHA-256。三个报告的 EXE 哈希和版本均一致。

23 组自动测试通过：[日志](artifacts/qa-8.21/automated-tests-final.log)。构建完成：[日志](artifacts/qa-8.21/build-final.log)。[机器可读汇总](artifacts/qa-8.21/final-summary.json)。

## 5000 条目拖动样本

| 窗口 / 页面 | 条目 | 可见节点 | 封面边界读取 | rAF 样本 | 间隔 P95 |
|---|---:|---:|---:|---:|---:|
${perf}

测试将真实鼠标事件送入 Chromium，检查相机确实移动、拖动期间不测量每张封面的 DOM 边界、可见节点不超过 100、惯性最终停止。这是本机短时 rAF 间隔，不能等同持续 FPS、网络封面解码性能或跨 GPU 流畅度。

## 按钮与材质

每个窗口检查暖白/暗夜 × 清透/毛玻璃/液体玻璃六种组合，记录可见 button/summary 的文字、背景、字体、圆角、尺寸和禁用状态。菜单目标、悬停背景、焦点轮廓、禁用外观及实际鼠标命中有断言。检查覆盖当前测试时可见的按钮及经过的功能，没有逐一触发所有私人账号或外部网络按钮。

## 可查看截图

- [单曲队列](artifacts/qa-8.21/release-common/821-single-queue.png)
- [紧贴封面与单张聚焦](artifacts/qa-8.21/release-common/821-seamless-queue.png)
- [暖白场景设置](artifacts/qa-8.21/release-common/821-light-scene-settings.png)
- [扇形歌词](artifacts/qa-8.21/release-common/821-fan-reading.png)
- [镜头字幕](artifacts/qa-8.21/release-large/821-light-kinetic.png)
- [聊天舞台](artifacts/qa-8.21/release-common/light-chat-delivered.png)
- [音源加载](artifacts/qa-8.21/release-small/821-source-loading.png)

## 仍有的边界

Folia 官方源码研究已记录，但未安装运行 Folia 或逐帧验证抖音视频；本版是自有 CSS 3D 文字舞台，不声称完整复现 Sonnet 语义镜头。普通 LRC 的逐字/逐词属于入场效果，已有真实词时间时才采用逐词同步，未增加完整 TTML/QRC/YRC 解析器。聊天是歌词演出。QQ/酷狗私人授权、会员音源与私人歌单未用用户账号重新端到端验证。依赖未变，本轮未重做生产依赖安全审计。
`;
fs.writeFileSync(path.join(root,`AUDIT-${version}.md`),audit);
fs.writeFileSync(path.join(root,`RELEASE-${version}.md`),`# Ripple ${version}\n\n本版优先修复截图中的重复展开队列、逐字歌词竖排和暖白设置材质错配。重整右侧分级设置，音乐空间只选模式，隐藏当前模式无效的参数。\n\n歌词阅读增加扇形与杂志，共八种版式；镜头舞台重做纵深文字层，共八种构图并可调镜头幅度。聊天无外框，歌词入场改为逐字清晰及高光依次消退。沉浸封面与选歌按钮重新定位，唱机材质跟随主题，音源请求使用目标歌曲封面动效。\n\n[运行 Windows EXE](${relativeExe})。先正常退出旧版，避免单实例机制复用旧窗口。8.20.0 保留回退。\n\n23 组自动测试、三种窗口共 ${summary.checks} 条原生断言通过。查看 [逐项任务](docs/ripple-redesign/Folia-8.21-逐项重设计与实现.md) 和 [功能、性能与界面审计](AUDIT-${version}.md)。\n\n普通 LRC 的逐字/逐词是入场动画；Folia 完整引擎、真实私人账号和跨 GPU 持续性能没有在本轮复现或验证。\n`);
console.log(JSON.stringify({version,checks:summary.checks,bytes,sha256}));
