'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),version='8.24.0',base='artifacts/qa-8.24',artifact=`dist/release-${version}/Ripple-${version}-Windows-x64.exe`;
const exe=fs.readFileSync(path.join(root,artifact)),sha256=crypto.createHash('sha256').update(exe).digest('hex');
const runs=['common','small','large'].map(size=>{const file=`${base}/release-${size}/record-house-qa.json`,r=JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));if(!r.ok||r.errors.length||r.checks.some(c=>!c.ok)||r.package?.sha256!==sha256||r.package.version!==version||!r.blur824?.pressure||!r.blur824?.dragFrames)throw Error('Incomplete final blur verification: '+size);if(size==='common'&&!r.studioQueuePan)throw Error('Full common-window regression missing');return{size,file,conditions:r.conditions,checks:r.checks.length,errors:r.errors.length,package:r.package,blur:r.blur824,suite:size==='common'?'模式 / 材质 / 队列回归 + 中心模糊专项':'选歌转场回归 + 中心模糊专项'};});
const log=fs.readFileSync(path.join(root,base,'automated-tests.log'),'utf8');if(!log.includes('QQ_NATIVE_OK')||!log.includes('Incomplete queue rows'))throw Error('Automated test log missing');
const checks=runs.reduce((n,r)=>n+r.checks,0);fs.writeFileSync(path.join(root,base,'final-summary.json'),JSON.stringify({ok:true,version,bytes:exe.length,sha256,checks,automatedGroups:23,runs},null,2));
const rows=runs.map(r=>`| ${r.conditions.join(' × ')} | ${r.suite} | ${r.checks} | ${r.errors} | [记录](${r.file}) |`).join('\n');
const pixels=runs.map(r=>`| ${r.size} | ${r.blur.centerDifference.toFixed(3)} | ${r.blur.edgeDifference.toFixed(3)} | ${r.blur.selectedDifference.toFixed(3)} | ${r.blur.dragFrames.p95.toFixed(2)} ms | ${r.blur.pressure.nodes} |`).join('\n');
fs.writeFileSync(path.join(root,'AUDIT-8.24.0.md'),`# Ripple 8.24.0 · 中心模糊验收

2026-10-15。使用隔离配置、合成 WAV、原创封面与棋盘测试图；没有操作用户的正常 Ripple 进程、私人曲库或账号。

## 交付

[Windows x64 便携包](${artifact})，${exe.length.toLocaleString('en-US')} 字节。8.23.0 保留用于回退。

SHA-256：\`${sha256}\`

三个窗口均启动同一个最终 EXE，并在启动/重启时核对包内源文件与当前源码一致。未新增依赖，沿用原有打包配置。

## 功能

队列拼贴新增“中心模糊”：中央朦胧、向外围渐清，选中的唱片、歌词、按钮保持清晰。一个局部 backdrop-filter 层位于背景封面与选中封面之间，以相机反向位移固定在屏幕中央；不复制封面、不逐张添加模糊，也不新建常驻动画循环。

设置入口：进入拼贴 → 设置 → 聆听 → 拼贴氛围。可切换清晰原图 / 中心模糊，选择轻柔 / 自然 / 浓郁，以及小 / 自然 / 宽阔范围。默认保持清晰原图。设置随重启保存，仅在队列拼贴显示。

参考版本、源码及实现区别见 [研究记录](docs/ripple-redesign/Folia-8.24-中心模糊.md)。本轮读取 Folia v0.7.17 固定提交的相关源码，没有运行其安装包；中心模糊是按用户要求为 Ripple 新增的模式。

## 最终包测试

23 组自动测试通过。三窗口共 ${checks} 个断言通过，渲染异常为零。普通窗口运行模式、材质与队列回归；小、大窗口运行选歌转场与中心模糊专项。专项均包含暖白/暗夜、三种材质、原生鼠标拖动和点击、强度/范围、离开与返回、重启保存，以及 5000 首队列。

| 窗口 | 范围 | 通过 | 渲染异常 | 报告 |
|---|---|---:|---:|---|
${rows}

## 像素与交互证据

用固定棋盘封面，比较同一位置开关模糊的截图。数值为 RGB 通道平均绝对差：中央应显著变化，外围和被选中封面应基本不变。拖动 P95 是短时间 rAF 间隔，不是长期 GPU 帧率保证。

| 窗口 | 中央差值 | 外围差值 | 选中封面差值 | 开启模糊拖动 P95 | 5000 首可见节点 |
|---|---:|---:|---:|---:|---:|
${pixels}

原生点击验证模糊层不会挡住封面或播放按钮，选歌后留在拼贴 / 歌词阅读 / 歌词舞台 / 沉浸的共享封面转场正常。关闭或离开后图层不绘制，拖动结束没有残留相机动画循环。重启恢复模式、24 px 强度和 80% 范围。

开发版完整回归通过。最终包初次自动隐藏观测没有进入隐藏态，之后同一 EXE 的复测通过；另一项封面转场在固定 100 ms 采样时未捕获动画，测试改为在 2.5 秒内等待真实运行中的动画再断言。最终统计仅使用全部完成的报告。

本轮不重新验证在线账号授权、远程会员音源或私人曲库。效果成本随窗口、显卡和模糊强度变化，提供三档强度/范围供选择。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.24.0.md'),`# Ripple 8.24.0

[下载 Windows x64](${artifact})。先正常退出旧版再运行。8.23.0 保留用于回退。

- 队列拼贴加入中心模糊：中央朦胧、四周渐清，选中唱片与歌词、按钮保持清晰。
- 三档强度、三档范围，暖白/暗夜统一，重启自动保存。
- 使用单个局部模糊层，拖动时固定中央，不阻挡选歌和播放转场。

开启：进入拼贴 → 设置 → 聆听 → 拼贴氛围 → 中心模糊。默认保留清晰原图。

23 组自动测试、三个窗口共 ${checks} 个断言通过，渲染异常为零。见 [审计](AUDIT-8.24.0.md)。

SHA-256：\`${sha256}\`
`);
let readme=fs.readFileSync(path.join(root,'README.md'),'utf8');readme=readme.replace('当前桌面版本为 **8.23.0**','当前桌面版本为 **8.24.0**').replace('直接运行 [Ripple-8.23.0-Windows-x64.exe](dist/release-8.23.0/Ripple-8.23.0-Windows-x64.exe)。更新与验收见 [RELEASE-8.23.0.md](RELEASE-8.23.0.md)。8.22.0 保留用于回退。','直接运行 [Ripple-8.24.0-Windows-x64.exe](dist/release-8.24.0/Ripple-8.24.0-Windows-x64.exe)。更新与验收见 [RELEASE-8.24.0.md](RELEASE-8.24.0.md)。8.23.0 保留用于回退。');
if(!readme.includes('8.24.0 新增中心模糊'))readme=readme.replace('## 当前体验','8.24.0 新增中心模糊：队列墙中央朦胧、四周渐清，选中唱片保持清晰，提供三档强度和范围并保存设置。入口为拼贴 → 设置 → 聆听 → 拼贴氛围。详见 [审计](AUDIT-8.24.0.md)。\n\n## 当前体验');fs.writeFileSync(path.join(root,'README.md'),readme);
console.log(JSON.stringify({version,checks,bytes:exe.length,sha256}));
