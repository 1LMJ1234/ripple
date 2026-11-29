'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.26.0',base='artifacts/qa-8.26',artifact=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`;
const exe=fs.readFileSync(path.join(root,artifact)),sha256=crypto.createHash('sha256').update(exe).digest('hex');
const runs=['common','small','large'].map(size=>{
  const file=`${base}/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
  if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||r.creative826?.outputs?.length!==4||!r.blur825?.pressure)throw Error('Incomplete final verification: '+size);
  if(size==='common'&&!r.studioQueuePan)throw Error('Common-window regression missing');
  for(const image of r.creative826.outputs){const fileName=`826-${image.template}-${image.format}.png`,b=fs.readFileSync(path.join(root,base,'release-'+size,fileName));if(b.readUInt32BE(16)!==image.width||b.readUInt32BE(20)!==image.height||b.length!==image.bytes)throw Error('Invalid output image '+fileName);}
  return{size,file,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,package:r.package,creative:r.creative826,blur:r.blur825};
});
const log=fs.readFileSync(path.join(root,base,'automated-tests.log'),'utf8');if(!log.includes('QQ_NATIVE_OK')||!log.includes('real PNG/project disk round-trip'))throw Error('Automated tests incomplete');
const checks=runs.reduce((n,r)=>n+r.checks,0);fs.writeFileSync(path.join(root,base,'final-summary.json'),JSON.stringify({ok:true,version,bytes:exe.length,sha256,checks,automatedGroups:24,runs},null,2));
const rows=runs.map(r=>`| ${r.conditions.join(' × ')} | ${r.checks} | ${r.errors} | [记录](${r.file}) |`).join('\n');
const outputRows=runs[0].creative.outputs.map(p=>`| ${p.template} / ${p.format} | ${p.width} × ${p.height} | ${p.bytes.toLocaleString('en-US')} | [PNG](${base}/release-common/826-${p.template}-${p.format}.png) |`).join('\n');
const blurRows=runs.map(r=>`| ${r.size} | ${r.blur.gradient.map(v=>v.toFixed(2)).join(' / ')} | ${r.blur.selectedDifference.toFixed(3)} | ${r.blur.drag.p95.toFixed(2)} ms | ${r.blur.pressure.nodes} |`).join('\n');
fs.writeFileSync(path.join(root,'AUDIT-8.26.0.md'),`# Ripple 8.26.0 · 桌面氛围与轻创作验收

2026-10-17。按用户选择的“桌面氛围与轻创作”方向，交付氛围工坊与留白展映。功能定位及后续排序见 [设计说明](docs/ripple-redesign/8.26-桌面氛围与轻创作.md)。

## 最终包

[Windows x64 便携包](${artifact})，${exe.length.toLocaleString('en-US')} 字节。8.25.0 保留用于回退。

SHA-256：\`${sha256}\`

三个窗口运行同一个最终 EXE，启动和重启均核对其 ${runs[0].package.files} 个运行时文件与工作区一致。没有新增依赖。测试使用独立配置、合成 WAV 与原创封面，不操作用户的正常进程、私人曲库或账号。

## 已实现

- 侧栏与操作中心新增氛围工坊；小窗口入口收成带文字提示的图标。
- 当前真实场景的干净取景，制作留白壁纸、歌词画笺和封面海报。
- 四种输出尺寸；文字、字体、对齐、明暗、衬底、缩放与取景；图标留白参考仅用于预览。
- PNG 导出与可编辑静态工程读写；导入先校验、解码，再替换作品。取消与失败保留当前内容。
- 留白展映只保留场景、可选时钟与短句；音乐暂停时仍能运行，Esc 结束并返回原模式。
- 编辑时暂停 Ripple 的后台场景与 GPU 绘制；预览按需重绘，退出后恢复原引擎。工坊按键不穿透到播放、拼贴和歌词舞台。

## 最终 EXE 验证

24 组自动测试通过，三个窗口共 ${checks} 个断言通过，渲染异常为零。普通窗口运行既有模式、材质、队列回归，以及新工坊、展映和中心模糊专项；小、大窗口运行新功能与中心模糊专项。

| 窗口 | 通过 | 渲染异常 | 报告 |
|---|---:|---:|---|
${rows}

新功能使用原生鼠标与键盘检查入口、输入、四种构图尺寸、暖白/暗夜与三种材质、窗口边界、展映、Esc、音频连续性、歌曲/队列/音量保持及取景权限。取景前检查所有播放器控件确已隐藏，并目视检查实际 PNG，避免把播放器一同拍入。最终修正版增加 SVG 封面两处颜色像素检查，确认没有明确宽高的矢量封面会完整栅格化，而不是仅检查图片是否存在。

使用最终包的实际取景图，在 Chromium 内按实际绘图代码编码 PNG，再通过主进程共用的文件服务写盘并读回工程。下面列出普通窗口产物，其余两个窗口也各自生成并核对四张图片。

| 构图 | 尺寸 | 文件字节 | 图片 |
|---|---|---:|---|
${outputRows}

[可编辑工程](${base}/release-common/826-editable.rippleart)、[工坊截图](${base}/release-common/826-workshop-open.png)、[竖版编辑截图](${base}/release-common/826-portrait-editor.png)、[留白展映截图](${base}/release-common/826-quiet-presentation.png)。

文件测试注入所选路径，调用与真实主进程相同的读写服务，覆盖原子写入、项目往返、取消、无效版本、超大图像、损坏工程和读写失败。Windows 系统保存/打开对话框的人工选路操作没有自动化；不会把注入路径描述成已点击该原生对话框。

## 既有焦点效果回归

工坊关闭后继续运行清晰中心测试，确认新暂停策略不会遗留到播放空间。中心、近、中、外的像素差应逐渐增加，选中封面保持清晰；检查实际点击、拖动、快速改选、取消、减少动态、模式切换、重启保存和 5000 首队列。

| 窗口 | 中心 / 近 / 中 / 外像素差 | 选中封面差 | 拖动 rAF P95 | 5000 首可见封面 |
|---|---|---:|---:|---:|
${blurRows}

rAF 间隔是本机短时间回归数据，不代表长期 GPU 帧率。5000 首仅保留最多 100 个可见封面，滤镜仍为一层，焦点与相机在静止后停止各自的动画循环。

## 边界

导出的是静态画面，工程保存定格图与排版，不包含可演算的场景模型或视频。取景最大边 1920，导出尺寸不等于场景按该尺寸重新渲染。文字草稿仅在当前进程保留，跨重启继续需保存工程。

留白展映发生在当前 Ripple 窗口内；没有更改系统壁纸、屏保或外部 Wallpaper Engine。可用封面以本地缓存和数据图片为主，未取得封面时保留纯场景/文字创作。第三方网页壁纸运行时及视频壁纸恢复没有在本轮独立做完整专项；不声称所有第三方脚本随编辑暂停。

没有重新验证在线平台账号、会员音源或私人曲库。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.26.0.md'),`# Ripple 8.26.0

[下载 Windows x64](${artifact})。先正常退出旧版再运行。8.25.0 保留用于回退。

- 氛围工坊：取景真实场景，制作桌面壁纸、歌词画笺、封面海报，支持四种尺寸与构图微调。
- 导出 PNG 或保存可编辑静态工程，工程重新打开后可继续调整。
- 留白展映：当前窗口保留动态氛围、时钟与短句，音乐暂停时仍可运行，Esc 返回。
- 编辑时暂停 Ripple 场景绘制，输入与导航按键归属工坊；原歌曲、队列和音量保持。

入口：侧栏“氛围工坊”，或操作中心搜索“壁纸 / 工坊 / 创作”。展映入口在工坊底部。

24 组自动测试、三个窗口共 ${checks} 个断言通过，渲染异常为零。见 [验收报告](AUDIT-8.26.0.md)。

后续候选按优先级列在 [桌面氛围与轻创作](docs/ripple-redesign/8.26-桌面氛围与轻创作.md)。短循环视频、场景分镜和独立悬窗尚未实现。

SHA-256：\`${sha256}\`
`);
console.log(JSON.stringify({ok:true,version,bytes:exe.length,sha256,checks,runs:runs.map(r=>({size:r.size,checks:r.checks,images:r.creative.outputs.length}))},null,2));
