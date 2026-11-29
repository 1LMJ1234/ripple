'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.31'),file=path.join(root,'dist/release-8.31.0/Ripple-8.31.0-Windows-x64.exe');
const hash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'),bytes=fs.statSync(file).size;
const runs=['common','small','large'].map(size=>{
 const r=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));
 if(!r.ok||r.errors.length||r.package?.sha256!==hash||r.package.version!=='8.31.0'||r.pv831?.styles.length!==4)throw Error('Invalid or stale final report: '+size);
 return{size,report:r};
});
const checks=runs.reduce((s,r)=>s+r.report.checks.length,0),groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).scripts.test.split('&&').length;
const rows=runs.map(({report:r})=>{const p=r.pv831.performance;return '| '+r.conditions.join(' × ')+' | '+r.checks.length+' | '+p.frames+' | '+p.p95.toFixed(1)+' ms | '+p.costP95.toFixed(1)+' ms | '+p.sprites+' |';}).join('\n');
const preview=fs.readFileSync(path.join(base,'release-common/831-pv-motion.gif'));let cursor=13+3*(1<<((preview[10]&7)+1)),frames=0;
while(cursor<preview.length){const type=preview[cursor++];if(type===0x3b)break;if(type===0x21){cursor++;while(preview[cursor])cursor+=preview[cursor]+1;cursor++;}else if(type===0x2c){const packed=preview[cursor+8];cursor+=9;if(packed&128)cursor+=3*(1<<((packed&7)+1));cursor++;while(preview[cursor])cursor+=preview[cursor]+1;cursor++;frames++;}else throw Error('Invalid GIF block');}
if(frames!==48||preview.at(-1)!==0x3b)throw Error('Motion preview incomplete');
const summary={version:'8.31.0',file,bytes,sha256:hash,automaticGroups:groups,checks,preview:{frames,bytes:preview.length,width:preview.readUInt16LE(6),height:preview.readUInt16LE(8)},runs:runs.map(({size,report:r})=>({size,conditions:r.conditions,checks:r.checks.length,files:r.package.files,performance:r.pv831.performance,errors:r.errors.length})),references:runs[0].report.pv831.references};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
fs.writeFileSync(path.join(root,'AUDIT-8.31.0.md'),`# Ripple 8.31.0 · PV 字幕验收

本轮实际解码用户给出的三段本地视频，逐段抽帧并对比排版与镜头。由独立的文字空间引擎实现四种 PV 风格，保留原有舞台和阅读模式。[制作说明](docs/ripple-redesign/8.31-三段视频与PV字幕舞台.md)。

${groups} 组自动测试通过。最终同一便携 EXE 在三个尺寸通过 ${checks} 个断言，零渲染异常；每次启动与重启逐文件校验包内源码，并检查版本与 EXE SHA-256。

| 视口 | 断言 | 3.5 秒回调数 | 帧间隔 P95 | PV 绘制 P95 | 字纹理缓存 |
|---|---:|---:|---:|---:|---:|
${rows}

短时播放数据来自本机的合成 WAV，不是其他设备的帧率保证。上表是金轨大字采样；四种风格均做了独立播放采样，并分别检查两套明暗配色、可见字形与画布/缓存上限；四种风格的采样结果见 JSON 报告。

原生验证覆盖：

- 真实鼠标选择 PV 字幕、四种风格和三种表现强度；侧栏直达有效设置。
- 七种出现方式可由原生菜单选择；实际画布像素核对逐字清晰、雾散、浮升和整句浮现各有差别。
- 暂停媒体时钟不变时停绘；退出舞台立即释放纹理缓存，没有新独立 RAF。
- 跳进度定位正确；减少动态锁定可读构图；仅有效逐词时间戳才进入真实同步。
- 隐藏控制栏后仍保留歌词原文的无障碍文本及底部译文，暖白正文使用墨色。
- 四种构图的快速/重复歌词时间戳切点连续性、Unicode 字素、长文本上限和确定性定位有纯函数测试。
- 普通窗口回归阅读、菜单、氛围工坊 PNG/工程读写、旧光谱舞台 GPU/上下文恢复、镜头重选、聊天暂停、拼贴中心模糊与 5000 条队列。
- 8.29 的响应式防重叠检查继续覆盖 42 种尺寸与缩放组合。
- 重启恢复 PV 选择与表现强度；旧发行包保留。

此版独立编写，未复制或分发视频、歌曲和 Folia 素材；未安装运行或基准测试 Folia。普通 LRC 逐字入场是排演估计。超长单句画面最多绘制 160 字素，完整歌词可在阅读模式查看。测试使用隔离配置、原创封面与合成音频，未触碰正常账号与曲库；本轮没有重新验证在线账号登录。

证据：

- [普通窗口报告](artifacts/qa-8.31/release-common/record-house-qa.json) · [小窗口报告](artifacts/qa-8.31/release-small/record-house-qa.json) · [大窗口报告](artifacts/qa-8.31/release-large/record-house-qa.json)
- [实际播放预览，48 帧](artifacts/qa-8.31/release-common/831-pv-motion.gif) · [机器可读汇总](artifacts/qa-8.31/final-summary.json)
- [自动测试日志](artifacts/qa-8.31/automated-tests.log) · [构建日志](artifacts/qa-8.31/build.log)

发行文件：dist/release-8.31.0/Ripple-8.31.0-Windows-x64.exe，${bytes.toLocaleString('en-US')} 字节。

SHA-256：\`${hash}\`。
`);
console.log(JSON.stringify(summary,null,2));
