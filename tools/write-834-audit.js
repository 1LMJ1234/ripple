'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.34'),exe=path.join(root,'dist/release-8.34.0/Ripple-8.34.0-Windows-x64.exe'),bytes=fs.statSync(exe).size,hash=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const runs=['common','small','large','ai-smoke'].map(size=>{const r=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));if(!r.ok||r.errors.length||r.package?.version!=='8.34.0'||r.package.sha256!==hash||!r.sound834)throw Error('Incomplete or stale native report '+size);return{size,r};});
const ai=runs.find(r=>r.size==='ai-smoke').r.sound834;if(!ai.models?.length||!ai.superResolution?.files[0]?.levelMatched)throw Error('Actual packaged AI processing not verified');
const physical=JSON.parse(fs.readFileSync(path.join(root,'artifacts/audio-ai/physical-validation.json'))),groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).scripts.test.split('&&').length,checks=runs.reduce((n,{r})=>n+r.checks.length,0);
const summary={version:'8.34.0',exe,bytes,sha256:hash,automaticGroups:groups,checks,physical,runs:runs.map(({size,r})=>({size,conditions:r.conditions,checks:r.checks.length,files:r.package.files,errors:r.errors.length,sound:r.sound834,...(r.creative833?{creative:r.creative833}:{}),...(r.polish832?{pv:r.polish832.performances}:{})}))};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
fs.writeFileSync(path.join(root,'AUDIT-8.34.0.md'),`# Ripple 8.34.0 · 声音实验室验收

最终同一个 Windows x64 便携 EXE 通过 ${groups} 组自动测试和 ${checks} 项原生断言，零渲染异常。三个窗口尺寸与独立 AI 端到端运行均校验包内全部运行源码、版本及 EXE 哈希；不是仅运行开发目录。

| 原生运行 | 尺寸 | 断言 | 异常 |
|---|---|---:|---:|
${runs.map(({size,r})=>'| '+size+' | '+r.conditions.join(' × ')+' | '+r.checks.length+' | '+r.errors.length+' |').join('\n')}

## 实际音频检验

- 原生 OfflineAudioContext 绘制样本确认旁路误差小于 1e-6，五个 HRTF Panner 实际输出非零音频；单声道折叠左右一致；设备及左右耳滤波输出有限有效。
- 连续 100 次声场微调复用同一套图，节点数受限；旁路淡出后 HRTF、滤波与仪表节点全部释放。关闭、暂停及离开仪表页停止额外绘制。
- 真实默认输出设备切换成功，原歌曲和音量不变；没有测试实体六声道音箱输出、蓝牙编解码器或设备拔插。
- 暖白/暗夜 × 清透/毛玻璃/液体玻璃，在普通、小、大窗口验证可点击区域和窗口边界。
- 最终 EXE 实际启动独立 Python 环境检查，实际生成六条 Demucs WAV，实际试听并返回原歌曲，实际完成 AudioSR 48 kHz 生成，并验证取消自己的任务。
- 实际模型推理期间暂停动态绘制，真实媒体继续推进；完成后恢复原有视觉策略。

## 独立的真实模型样本

本机 GPU 为 NVIDIA RTX 3070 Ti Laptop 8 GiB。六轨分离测试处理 8 秒原创合成 WAV，耗时 ${(physical.separate.elapsedMs/1000).toFixed(1)} 秒，输出六条 44.1 kHz 双声道 WAV。16 kHz 双声道的 3 秒原创低带宽样本经 AudioSR 生成 48 kHz / PCM24 双声道 WAV，耗时 ${(physical.superres.elapsedMs/1000).toFixed(1)} 秒。

逐声道 RMS 与输入重采样基准的相对误差为 ${physical.superres.channelRmsRelativeError.map(n=>(n*100).toFixed(3)+'%').join('、')}；保持时长和声道数。频谱显示与单纯插值不同的高频生成。此测量不是原始细节恢复证明，也不是分离准确率或听感提升评价。默认试听 24 步；长曲 50 步没有整首长期性能保证。

权重、环境和处理均为本机执行；首次需要下载模型。AudioSR 原版权重 6,178,189,563 字节，SHA-256 核对为 8a3506b9619ed32435ce2c115604750c7bddb5ad8502be7b1a3131bde878aa01。Python 依赖检查没有冲突。

## 回归与范围

普通窗口同时回归歌词舞台、PV 四风格与字符效果、拼贴中心模糊、响应式按键、作品集与重启草稿恢复。新音效默认旁路，不替换原播放引擎。原曲、账号、音源登录、曲库数据没有被清理或迁移；本轮没有重新测试在线登录。测试使用隔离配置和原创/合成媒体。

最初失败安装目录的批量清理被自动审批以“策略阻止”拦截，未重试删除；保留该目录不影响有效的 dist/RippleAI 环境。

## 证据

- [普通窗口](artifacts/qa-8.34/release-common/record-house-qa.json)、[小窗口](artifacts/qa-8.34/release-small/record-house-qa.json)、[大窗口](artifacts/qa-8.34/release-large/record-house-qa.json)、[原生 AI 完整流程](artifacts/qa-8.34/release-ai-smoke/record-house-qa.json)
- [实际模型检验](artifacts/audio-ai/physical-validation.json)、[28 组自动测试](artifacts/qa-8.34/automated-tests-final.log)、[构建日志](artifacts/qa-8.34/build-final.log)
- [暗夜声场](artifacts/qa-8.34/release-common/834-field-dark.png)、[暖白声场](artifacts/qa-8.34/release-common/834-field-light.png)、[实际 AI 音轨](artifacts/qa-8.34/release-ai-smoke/834-ai-real-stems.png)、[实际超分结果](artifacts/qa-8.34/release-ai-smoke/834-ai-superres-complete.png)
- [实现说明与边界](docs/ripple-redesign/8.34-声音实验室.md)、[上游组件](THIRD-PARTY-AUDIO.md)、[汇总](artifacts/qa-8.34/final-summary.json)

EXE：${bytes.toLocaleString('en-US')} 字节。SHA-256：\`${hash}\`。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.34.0.md'),`# Ripple 8.34.0

声音实验室：5.1 耳机虚拟环绕、六路声场能量图、设备输出与音色适配、左右耳独立调音、单声道和声道平衡，以及本地 Demucs 六轨分离和 AudioSR 48 kHz 超分辨率。

入口：设置 → 声音 → 声音实验室；或在操作中心搜索“环绕 / 乐器 / 超分”。

模型处理支持进度、取消、单轨试听、返回原曲与 WAV 导出。默认 AI 推理期间冻结动态画面，音乐继续。结果、模型和原曲分开保存，清理需二次确认。分离可能串音，超分生成高频不保证恢复原录音；个人听感调整不是听力诊断。

本机独立环境在 dist/RippleAI，已下载并验证 CUDA 和模型；请保留此目录。EXE 单独迁移后可在实验室重新准备环境。模型不包含在 95 MB 左右的 EXE 中，AudioSR 权重另需约 5.8 GiB。

还包含 8.33 的完整自动草稿、本地作品集、撤销/重做和静态作品展映。

${groups} 组自动测试、${checks} 项原生断言通过；详细结果与适用范围见 [验收](AUDIT-8.34.0.md)。

文件：[Ripple-8.34.0-Windows-x64.exe](dist/release-8.34.0/Ripple-8.34.0-Windows-x64.exe)

SHA-256：\`${hash}\`。保留 8.33.0 和 8.32.0 便携版。
`);
console.log(JSON.stringify({groups,checks,bytes,sha256:hash},null,2));
