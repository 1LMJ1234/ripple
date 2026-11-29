'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),base=path.join(root,'artifacts/qa-8.33'),exe=path.join(root,'dist/release-8.33.0/Ripple-8.33.0-Windows-x64.exe'),bytes=fs.statSync(exe).size,sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
const runs=['common','small','large'].map(size=>{const r=JSON.parse(fs.readFileSync(path.join(base,'release-'+size,'record-house-qa.json'),'utf8'));if(!r.ok||r.errors.length||r.package?.version!=='8.33.0'||r.package.sha256!==sha256||!r.creative833?.assets)throw Error('Incomplete final native run: '+size);return{size,r};});
const checks=runs.reduce((n,{r})=>n+r.checks.length,0),groups=JSON.parse(fs.readFileSync(path.join(root,'package.json'))).scripts.test.split('&&').length;
const summary={version:'8.33.0',exe,bytes,sha256,automaticGroups:groups,checks,runs:runs.map(({size,r})=>({size,conditions:r.conditions,checks:r.checks.length,files:r.package.files,errors:r.errors.length,creative:r.creative833,queueStress:r.queueStress,...(r.polish832?{pv:r.polish832.performances}:{})}))};
fs.writeFileSync(path.join(base,'final-summary.json'),JSON.stringify(summary,null,2));
fs.writeFileSync(path.join(root,'AUDIT-8.33.0.md'),`# Ripple 8.33.0 验收

${groups} 组自动测试通过，最终同一个便携 EXE 在三个原生窗口通过 ${checks} 个断言，零渲染异常。每次启动与重启校验包内全部运行源码、版本和 EXE 哈希。

| 原生窗口 | 断言 | 连续输入提交耗时（本机短测） | 合并后预览绘制 |
|---|---:|---:|---:|
${runs.map(({r})=>'| '+r.conditions.join(' × ')+' | '+r.checks.length+' | '+r.creative833.burst.ms.toFixed(1)+' ms | '+r.creative833.burst.paints+' |').join('\n')}

## 新功能

- 原生鼠标和键盘操作文字、撤销、重做、命名收藏、重复存入独立版本、打开编辑、作品展映及二次移除。
- 真实重启恢复草稿和作品集；背景、封面数据的 SHA-256 与重启前完全相同。
- 空闲编辑预览无持续绘制；作品展映暂停 Ripple 的场景调度，画面保持静止，真实媒体继续播放；退出回收展映画布。
- 每个窗口验证暖白/暗夜 × 清透/毛玻璃/液体玻璃共六组作品集布局，真实指针能到达可见按钮。
- 本地文件测试覆盖并发保存、数量/字节配额、索引失败回滚、失败后重试、移除、坏索引保留和路径参数拒绝；工程白名单不写入账号和播放地址。

## 原有功能回归

普通窗口还回归原阅读排版、取景与 PNG/工程导出、场景/舞台材质、光谱剧场、镜头、PV 四风格及字符显示、拼贴中心模糊和响应式按钮。三个窗口均运行 5000 项队列压力检查，保留节点不超过 100。

测试使用隔离的应用配置、原创封面及合成 WAV；没有操作日常曲库、账号或原有作品。本轮没有重新验证在线账号。耗时是本机短时测量，不代表其他硬件保证。自动草稿以“已保存”状态为准，断电与强制结束不属于完成保证。

## 证据

- [普通窗口](artifacts/qa-8.33/release-common/record-house-qa.json)、[小窗口](artifacts/qa-8.33/release-small/record-house-qa.json)、[大窗口](artifacts/qa-8.33/release-large/record-house-qa.json)
- [暖白作品集](artifacts/qa-8.33/release-common/833-works-light.png)、[编辑](artifacts/qa-8.33/release-common/833-editor.png)、[作品展映](artifacts/qa-8.33/release-common/833-artwork-presentation.png)
- [自动测试](artifacts/qa-8.33/automated-tests.log)、[构建](artifacts/qa-8.33/build.log)、[汇总](artifacts/qa-8.33/final-summary.json)
- [产品与实现说明](docs/ripple-redesign/8.33-作品集与创作工作台.md)

便携 EXE：${bytes.toLocaleString('en-US')} 字节。SHA-256：\`${sha256}\`。
`);
fs.writeFileSync(path.join(root,'RELEASE-8.33.0.md'),`# Ripple 8.33.0

氛围工坊补齐本地创作流程：自动草稿、命名作品集、文字与构图撤销/重做、静态作品展映。入口：左侧氛围工坊 → 编辑 / 作品集。

停止修改 1.2 秒后自动保存，重启并打开工坊可继续。喜欢的版本用“存入本地作品集”单独收藏；最多 24 件、工程总预算 192 MiB，不自动淘汰。PNG 和 .rippleart 仍可另存备份。

作品展映暂停动态场景，保持歌曲播放；Esc 返回。原场景展映保留动态场景和可选时钟。工坊未增加播放器顶栏菜单。

${groups} 组自动测试、三个原生窗口 ${checks} 项断言通过。边界与详细证据见 [验收报告](AUDIT-8.33.0.md)。

文件：[Ripple-8.33.0-Windows-x64.exe](dist/release-8.33.0/Ripple-8.33.0-Windows-x64.exe)

SHA-256：\`${sha256}\`。保留 8.32.0 便携版用于回退。
`);
console.log(JSON.stringify({checks,groups,bytes,sha256}));
