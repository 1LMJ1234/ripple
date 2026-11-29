'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.23.0',base='artifacts/qa-8.23';
const artifact=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`,exe=fs.readFileSync(path.join(root,artifact)),sha256=crypto.createHash('sha256').update(exe).digest('hex');
const runs=['common','small','large'].map(size=>{
  const file=`${base}/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||r.reading823?.length!==6||r.cameraPerformance823?.length!==2||!r.studioSheetPan||!r.cameraPerformance822)throw Error('Incomplete final executable verification: '+size);
  return {size,file,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,package:r.package,queue:r.studioQueuePan,library:r.studioLibraryPan,sheet:r.studioSheetPan,camera:r.cameraPerformance823,materials:r.materialInventory.length,reading:r.reading823};
});
const log=fs.readFileSync(path.join(root,base,'automated-tests-final.log'),'utf8');if(!log.includes('QQ_NATIVE_OK')||!log.includes('Horizontal and constellation camera paths'))throw Error('Incomplete automated test log');
const checks=runs.reduce((n,r)=>n+r.checks,0),summary={ok:true,version,bytes:exe.length,sha256,checks,automatedGroups:23,runs};
fs.writeFileSync(path.join(root,base,'final-summary.json'),JSON.stringify(summary,null,2));
const rows=runs.map(r=>`| ${r.conditions.join(' × ')} | ${r.checks} | ${r.errors} | [记录](${r.file}) |`).join('\n');
const cameras=runs.flatMap(r=>r.camera.map(c=>`| ${r.size} · ${c.style} | ${c.count} | ${c.p95.toFixed(2)} ms | ${c.nodes} | ${c.jump.toFixed(2)} px |`)).join('\n');
const pans=runs.flatMap(r=>[['队列',r.queue],['曲库',r.library],['歌单',r.sheet]].map(([l,p])=>`| ${r.size} · ${l} | ${p.entries} | ${p.nodes} | ${p.reads} | ${p.p95.toFixed(2)} ms |`)).join('\n');
fs.writeFileSync(path.join(root,'AUDIT-8.23.0.md'),`# Ripple 8.23.0 审计

2026-10-15。测试采用隔离配置、合成 WAV、原创 SVG 封面和测试歌词，没有操作用户正在使用的 Ripple 进程或私人曲库。

## 交付与核对

[Windows 便携包](${artifact})，${exe.length.toLocaleString('en-US')} 字节。

SHA-256：\`${sha256}\`

三种窗口均测试此同一 EXE；启动和重启时核对 ASAR 中的源文件与工作区内容。8.22.0 保留用于回退。没有新增依赖，沿用现有未签名便携包配置。

## 功能结果

- 歌词舞台新增横移长镜和星轨漫游，共十种风格。三个镜头节奏以真实媒体时钟驱动，短句自动限制过渡窗口；最多保留五个相邻歌词节点。跨句、暂停、回拖均可复现构图。
- 队列拼贴可直接输入筛选歌曲、歌手、专辑。支持多词、全角归一化、中文输入组合保护；Enter 聚焦结果、方向键选择、Esc 清除并恢复浏览位置。过滤不改真实播放队列。原生点击验证筛选后的曲目使用真实索引播放，并按留在拼贴设置保留结果。
- 海报的内容和几何属性仅在变化时写入；连续五次无变化刷新没有海报内容或几何 DOM 写入。保持空间索引、惯性和最多一百个可见节点。
- 独立歌词阅读共十一种版式，新增双语对照、编号诗笺、交错叙事；菜单有排版预览。小窗口双语上下排列，保留手动滚动、恢复跟随、翻译、字号及行距。
- 修复筛选零结果时复用旧布局导致的异常；修复歌词逐字入场中拖动进度后原句留下半显示状态。
- 补齐周期封面墙的末行空位，单曲队列保持唯一封面；修复展开卡片的旧位移样式导致标题和按钮裁切。
- 单曲队列按可用区域设置封面尺寸和聚焦高度，避免小窗口的封面播放按钮被筛选条或全局播放栏挡住；保留六种播放去向的原生点击回归。

## 最终包回归

23 组自动测试通过；三个窗口共 ${checks} 个断言通过，渲染异常为零。覆盖暖白/暗夜、三种材质、播放栏六模式、原有舞台/阅读、六种选歌去向、共享封面过渡、键盘、输入法、唱片室与五千项队列/曲库/歌单拖动。

| 窗口 | 通过断言 | 渲染异常 | 原始报告 |
|---|---:|---:|---|
${rows}

## 新镜头实际播放采样

每个镜头使用实际合成 WAV 播放约 2.2 秒，设定 60 帧上限。下表是舞台更新调用间隔和相邻采样位移；不是显卡帧率，也不是长期性能保证。

| 窗口 / 镜头 | 更新次数 | P95 更新间隔 | 最大节点 | 最大相邻位移 |
|---|---:|---:|---:|---:|
${cameras}

## 原生拖动回归

| 窗口 / 场景 | 条目 | 可见节点 | 封面布局读取 | rAF P95 |
|---|---:|---:|---:|---:|
${pans}

## 边界

研究了 Folia v0.7.17 发布说明和固定提交的相关源码，没有运行 Folia 或观看抖音视频，没有移植其完整 Sonnet/Pixi 引擎。参考与实现映射见 [研究记录](docs/ripple-redesign/Folia-8.23-空间镜头与队列筛选.md)。

本轮没有重新验证私人 QQ/网易云等平台授权或远程会员音源。搜索新增范围是当前播放队列；曲库与歌单保留原有独立搜索。普通 LRC 没有逐词时间时仍使用入场动画，不伪造逐词同步。

开发阶段曾用过不适用于现有菜单的旧版 QA 入口，其隐藏菜单命中失败不计入上述最终结果；另一个开发测试捕获的零结果异常已修复并在最终包重测。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.23.0.md'),`# Ripple 8.23.0

[下载 Windows x64](${artifact})。先正常退出旧版再运行，避免单实例机制复用旧窗口。8.22.0 保留用于回退。

- 舞台：新增横移长镜、星轨漫游，以及利落 / 自然 / 绵长三档镜头节奏。
- 拼贴：直接输入搜索，Enter 聚焦结果，Esc 清除并回到原浏览位置；减少稳定封面的重复 DOM 更新。
- 歌词阅读：新增双语对照、编号诗笺、交错叙事，共十一种版式，附排版预览。
- 修复零结果筛选异常和逐字入场中跳进度后的残留。

新增选项位于“设计舞台”和“歌词设计 → 版式”；舞台与阅读继续保持独立。

23 组自动测试、三个窗口共 ${checks} 个断言通过，渲染异常为零。性能与测试边界见 [审计](AUDIT-8.23.0.md)。

SHA-256：\`${sha256}\`
`);
console.log(JSON.stringify({version,checks,bytes:exe.length,sha256}));
const readmePath=path.join(root,'README.md');let readme=fs.readFileSync(readmePath,'utf8');
readme=readme.replace('当前桌面版本为 **8.22.0**','当前桌面版本为 **8.23.0**');
readme=readme.replace('直接运行 [Ripple-8.22.0-Windows-x64.exe](dist/release-8.22.0/Ripple-8.22.0-Windows-x64.exe)。更新与验收见 [RELEASE-8.22.0.md](RELEASE-8.22.0.md)。8.21.0 保留用于回退。','直接运行 [Ripple-8.23.0-Windows-x64.exe](dist/release-8.23.0/Ripple-8.23.0-Windows-x64.exe)。更新与验收见 [RELEASE-8.23.0.md](RELEASE-8.23.0.md)。8.22.0 保留用于回退。');
if(!readme.includes('8.23.0 新增横移'))readme=readme.replace('## 当前体验','8.23.0 新增横移长镜、星轨漫游和三档镜头节奏；队列墙加入直接输入筛选、输入法保护与浏览位置恢复，并补齐末行空位。阅读新增双语对照、编号诗笺、交错叙事，共十一种版式与排版预览。修复逐字入场中跳进度后的残留及展开封面裁切。详见 [审计](AUDIT-8.23.0.md)。\n\n## 当前体验');
fs.writeFileSync(readmePath,readme);
