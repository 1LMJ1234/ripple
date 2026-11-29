'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.36'),exe=path.join(root,'dist/release-8.36.0/Ripple-8.36.0-Windows-x64.exe'),bytes=fs.statSync(exe).size,hash=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const runs=['common','small','large'].map(size=>{const r=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));if(!r.ok||r.errors.length||r.package?.version!=='8.36.0'||r.package.sha256!==hash||!r.sound835||!r.sound836||!r.creative833)throw Error('Incomplete/stale native report '+size);return{size,r};});
const log=fs.readFileSync(path.join(base,'tests.log'),'utf8');if(!log.includes('[PASS] Sound parameter migration')||/\b(?:ERR!|FAIL)\b/.test(log))throw Error('Automatic tests incomplete');
const groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).scripts.test.split('&&').length,checks=runs.reduce((n,{r})=>n+r.checks.length,0),sound=runs[0].r.sound835.rendered;
const summary={version:'8.36.0',exe,bytes,sha256:hash,automaticGroups:groups,checks,runs:runs.map(({size,r})=>({size,conditions:r.conditions,checks:r.checks.length,files:r.package.files,errors:r.errors.length,sound:r.sound835,memory:r.sound836,creative:r.creative833,...(r.polish832?{pv:r.polish832.performances}:{})}))};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
fs.writeFileSync(path.join(root,'AUDIT-8.36.0.md'),`# Ripple 8.36.0 · 环绕与声效验收

最终同一 EXE 通过 ${groups} 组自动测试、${checks} 项原生断言，零渲染异常。启动与重启均核对包内全部运行文件、版本与 EXE 哈希。

| 窗口 | 尺寸 | 断言 | 渲染异常 |
|---|---|---:|---:|
${runs.map(({size,r})=>'| '+size+' | '+r.conditions.join(' × ')+' | '+r.checks.length+' | '+r.errors.length+' |').join('\n')}

## 本轮听歌改进

新增最多 12 个命名听感方案，可重名更新、应用和删除；保存设备、左右耳与实验室调音。新增最多 200 首歌曲的手动调音记忆，只恢复声场与音色，不替换设备、左右耳或旁路。切歌不自动改变声音。一键对比上一版 / 返回调整后在真实 DSP 参数间切换。

连续 100 次滑块调节合并为一次存储写入，实时音频参数继续立即平滑生效。关闭与页面离开刷新待存储设置；保存方案失败时保留原数据并提示。方案名称按文本呈现。原生重启验证方案与歌曲记忆。

## 实际音频

- OfflineAudioContext：旁路最大样本误差 ${sound.bypass.error}；五个实际 HRTF Panner 产生有效音频。
- 六项新增声效均实际改变测试样本；极端组合含双耳全部 +6 dB，输出有限、测试峰值 ${sound.extreme.peak.toFixed(6)}。这不是对所有音源的削波保证，原链安全压缩器继续启用。
- 夜间模式测试正弦弱/强段 RMS 比：原调音 ${(sound.dynamicDry.loud/sound.dynamicDry.quiet).toFixed(3)} → 夜间 ${(sound.dynamicNight.loud/sound.dynamicNight.quiet).toFixed(3)}，实测缩小动态差异。
- 脉冲测试中，反射路径确实产生额外衰减尾音；单声道折叠左右误差 < 1e-6，展宽保留单声道中心。
- 逐声道试听实际输出前左、前右、中置和低频的波形，左右方向能量关系及中心一致性通过；UI 短音自动结束，关闭或切页停止源。
- 0 / 100 宽度的后置扬声器始终在后，图形和 DSP 共用几何。朝向为手动参数，没有假冒头部追踪。
- 连续 100 次参数微调复用同一组节点；仪表离开、关闭时停调度，旁路 250 ms 后整组 DSP 释放。默认输出设备实际切换，原歌曲和用户音量保持。

## 功能和外观

八个预设均通过真实指针点击，且保留设备、左右耳和声道平衡。三个分类支持方向键导航而不串到全局快进。三个窗口 × 两种明暗 × 三种材质 × 三个页面验证无横向溢出、标题操作和分类按钮可达；重启保留扩展设置且不会重新启用已关闭处理。

三个窗口回归听感保存、歌曲记忆、真实波形处理、声场资源释放，以及工坊完整草稿、作品集和原生重启。全部使用隔离配置与原创/合成音频素材。本轮未重新测量 PV 帧性能或在线账号登录。

当前包不含三个 AI 运行模块，preload 无 AI 方法，界面无 AI 安装入口，渲染器无 AI 暂停钩子。旧模型缓存、处理结果、用户原曲与导出保留，当前版本不访问旧模型目录。

## 范围

仅为 Ripple 内音乐的双声道虚拟环绕，不是系统所有应用声音或实体六声道声卡输出。Boom 3D 仅参考官方产品交互和声效分类，没有运行、反编译或复刻其专有算法。未做主观听感等效评估、设备拔插、蓝牙编解码器或真实 5.1 音箱验证。帧性能和样本检验不保证所有机器、歌曲都没有卡顿。

## 证据

- [普通窗口](artifacts/qa-8.36/release-common/record-house-qa.json)、[小窗口](artifacts/qa-8.36/release-small/record-house-qa.json)、[大窗口](artifacts/qa-8.36/release-large/record-house-qa.json)
- [汇总](artifacts/qa-8.36/final-summary.json)、[自动测试](artifacts/qa-8.36/tests.log)、[构建](artifacts/qa-8.36/build.log)
- [暖白声场](artifacts/qa-8.36/release-common/835-field-light.png)、[暗夜预设](artifacts/qa-8.36/release-common/835-effects-dark.png)
- [实现说明](docs/ripple-redesign/8.36-环绕声与声效.md)、[Boom 官方功能参考](https://www.globaldelight.com/boom/features/)

EXE：${bytes.toLocaleString('en-US')} 字节。SHA-256：\`${hash}\`。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.36.0.md'),`# Ripple 8.36.0

新增我的听感方案（最多 12 个）、歌曲调音记忆（最多 200 首，手动应用）、调音前后一键对比；实时滑块调节合并本地存储写入。切歌不自动改声音，歌曲记忆不覆盖设备、左右耳或旁路。

继续保留 8.35 的 AI 功能移除：不再提供 Demucs 六轨分离与 AudioSR 超分。旧模型缓存与处理结果保留但不使用，原曲和导出文件不变。运行新版无需 Python、显卡模型或额外下载。

参考 Boom 3D 的声效分类和虚拟扬声器交互，独立实现：

- 5.1 耳机虚拟环绕：修正前后角度，支持强度混合、声场宽度、后方、中置、LFE 和手动朝向，六个声道可短音试听。
- 8 种预设：录音室、影院、音乐厅、人声、夜间、电子、原声、开阔立体声；保留个人与设备调音。
- 6 种可组合声效：空间反射、清晰度、低频厚度、温润、立体声展开、夜间动态。
- 三栏分类，暖白/暗夜与玻璃材质统一；参数平滑切换，旁路释放资源，隐藏页不绘制仪表。

入口：设置 → 声音 → 声音实验室；操作中心可搜索“环绕 / 低音 / 夜间”。只处理 Ripple 内的音乐，最终双声道输出。不是 Boom 专有算法，也不是系统级声音驱动。

${groups} 组自动测试、${checks} 项原生断言通过，零渲染异常；样本、窗口、性能和验证边界见 [验收](AUDIT-8.36.0.md)。氛围工坊和作品集继续保留。

文件：[Ripple-8.36.0-Windows-x64.exe](dist/release-8.36.0/Ripple-8.36.0-Windows-x64.exe)。启动前正常退出旧版，避免单实例复用旧窗口。

SHA-256：\`${hash}\`。
`);
console.log(JSON.stringify({groups,checks,bytes,sha256:hash},null,2));
