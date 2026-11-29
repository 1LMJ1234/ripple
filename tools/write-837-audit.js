'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const base='artifacts/qa-8.37',exe='dist/release-8.37.0/Ripple-8.37.0-Windows-x64.exe';
const hash=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const runs=['common','small','large'].map(size=>{
 const r=JSON.parse(fs.readFileSync(`${base}/release-${size}/record-house-qa.json`));
 if(!r.ok||r.errors.length||r.package?.sha256!==hash||r.package.version!=='8.37.0'||!r.queue837||!r.sound836)throw Error('Unverified release '+size);
 return {size,checks:r.checks.length,files:r.package.files,stress:r.queueStress};
});
const summary={version:'8.37.0',exe,bytes:fs.statSync(exe).size,sha256:hash,runs};
fs.writeFileSync(`${base}/final-summary.json`,JSON.stringify(summary,null,2));
fs.writeFileSync('AUDIT-8.37.0.md',`# Ripple 8.37.0 验收\n\n最终安装包 ${summary.bytes} 字节。SHA256：\n\n\`${hash}\`\n\n三个独立资料目录验证同一安装包，启动及重启时与当前运行源码逐文件核验；每次 ${runs[0].files} 个运行文件。\n\n${runs.map(r=>`- ${r.size}：${r.checks} 项检查通过。`).join('\n')}\n\n30 组自动测试通过，日志见 artifacts/qa-8.37/tests.log。原生验收覆盖队列排序、移除、清空、撤销/重做、搜索、播放推进后清理记录、重启、暖白与暗夜布局；恢复保持当前歌曲与播放状态。还回归听感方案保存、歌曲记忆、对比、存储失败提示，以及实际 Web Audio 环绕和声效测试。\n\n5000 项拼贴队列压力检查限制可见节点数量；这不代表所有用户音源及设备都达到固定帧率。本轮没有重测全部 PV 动画或平台账号登录。音频使用合成 WAV，测试音量静音，未进行主观音质评价。\n\n早期检查调用了旧菜单选择器而失败，后续使用当前版本声音与队列验收路径；第一轮截图发现暖白队列页签暗底问题，修正后重新打包并完成以上最终验收。旧试验报告保留，交付依据仅为 release-common / release-small / release-large。\n`);
fs.writeFileSync('RELEASE-8.37.0.md',`# Ripple 8.37.0\n\n- 待播放队列新增 20 步撤销和重做，覆盖排序、插入、移除及清空。搜索后也可恢复完整队列。\n- 恢复不切歌、不改变播放状态；选曲或自动播放下一首后清除旧记录，重启不保留撤销历史。\n- 按钮放在队列内部，最近播放页隐藏；修复暖白队列页签暗底与文字辨识度。\n- 仅保存有限的歌曲编号快照，不复制音频和封面，不新增定时器或额外存储写入。\n\n安装包：[Ripple 8.37.0](${exe})。运行前正常退出旧版，避免单实例机制复用旧窗口。\n\n验收：[AUDIT-8.37.0.md](AUDIT-8.37.0.md)。后续音乐体验方向见 [设计记录](docs/ripple-redesign/8.37-听歌队列恢复.md)，尚未实现的方向不计入本版功能。\n`);
console.log(summary);
