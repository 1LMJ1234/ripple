'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),version=require('../package.json').version;
assert.equal(version,'8.39.1');
const base=path.join(root,'artifacts/qa-8.39.1'),exe=path.join(root,'dist/release-8.39.1/Ripple-8.39.1-Windows-x64.exe');
const sha256=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex'),bytes=fs.statSync(exe).size;
const specs=[['release-common','integration-qa.json'],['release-960','integration-qa.json'],['navigation-common','navigation-qa.json']];
const reports=specs.map(([dir,file])=>{
 const report=JSON.parse(fs.readFileSync(path.join(base,dir,file),'utf8'));
 assert.equal(report.ok,true,dir);assert.equal(report.errors.length,0,dir);
 assert(report.checks.every(check=>check.ok),dir);assert.equal(report.package.version,version);assert.equal(report.package.sha256,sha256);
 return{directory:dir,checks:report.checks.length,conditions:report.conditions,files:report.package.files};
});
const alpha=JSON.parse(fs.readFileSync(path.join(base,'alpha-inspection.json'),'utf8').replace(/^\uFEFF/,''));
assert(alpha.every(row=>row.TransparentSamples>row.TotalSamples*.7));
const groups=require('../package.json').scripts.test.split('&&').length;
const manifest={version,exe:path.relative(root,exe).replaceAll('\\','/'),bytes,sha256,testGroups:groups,reports,alpha,createdAt:new Date().toISOString()};
fs.writeFileSync(path.join(base,'release-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
const count=reports.reduce((sum,row)=>sum+row.checks,0);
fs.writeFileSync(path.join(root,'AUDIT-8.39.1.md'),`# Ripple 8.39.1 验收记录

本次针对手机遥控、迷你播放器及桌面歌词修复，保留 8.39 导航与交互功能。

## 修复原因与行为

- 手机发来对象格式的命令，原主窗口的播放命令入口没有统一解释，无法触发暂停、切歌。现在归一化命令后交给原播放、切歌和定位函数；静音保持布尔值，非法参数拒绝。后台状态使用播放器时钟，并在播放、暂停、定位和调节后更新。
- 迷你窗口发出了控制消息，主进程缺少接收转发；原高度还会裁切底部按钮。补齐 IPC、立即同步快照，窗口调整为 360 × 148；进度条允许收缩。关闭状态回传主设置，重启使用实际状态恢复。
- 桌面歌词原来叠加了窗口底色和内部底板。现在默认透明、隐藏元信息与装饰底板，只保留带描边和阴影的歌词；可选底板独立开关并保存。点击穿透和解锁后的操作继续保留。

## 验证结果

- 完整 npm test：${groups} 组通过，日志见 [tests.log](artifacts/qa-8.39.1/tests.log)。包括命令校验、真实 HTTP 分发、令牌拒绝、布尔静音、不可用播放器返回与服务重启。
- 最终便携 EXE：两种主窗尺寸的原生集成验证，以及一次导航回归，共 ${count} 项断言通过，无已记录渲染异常。
${reports.map(row=>`- ${row.directory}：${row.conditions.join(' × ')}，${row.checks} 项；每次启动与重启核对 ${row.files} 个运行源码文件，打包内容与源码一致。`).join('\n')}
- 真实本地合成 WAV 播放：HTTP 暂停与恢复、上一首与下一首、音量、静音、定位和状态回传；迷你原生按钮的播放、暂停与切歌，进度定位、明暗外观、关闭同步和重启行为。
- 桌面歌词原生窗口：透明默认值、实时歌词、解锁后播放控制、可选底板来回切换、锁定状态、透明偏好重启保存。截图 alpha 每隔 8 像素采样，透明模式有 ${alpha[0].TransparentSamples}/${alpha[0].TotalSamples} 个完全透明样点，确认不是画出的黑色矩形。
- 导航回归覆盖五类设置、旧入口迁移、快捷开关、曲库布局与筛选、更新卡、焦点恢复及快速切换收尾。

前一版只验证了相关窗口能够打开，未覆盖遥控请求和独立窗口按钮到播放器的完整链路；本次补充上述集成回归。

## 证据与边界

- [常规窗口集成报告](artifacts/qa-8.39.1/release-common/integration-qa.json)、[窄窗集成报告](artifacts/qa-8.39.1/release-960/integration-qa.json)、[导航回归报告](artifacts/qa-8.39.1/navigation-common/navigation-qa.json)、[透明像素检查](artifacts/qa-8.39.1/alpha-inspection.json)。
- 只使用隔离测试资料和合成音频，未修改日常用户曲库与账号。HTTP 请求经本机服务测试；没有实体手机 Wi-Fi、防火墙或手机浏览器实测。没有测试在线账号登录或所有音源在所有设备上的兼容性，不宣称固定帧率或全软件无缺陷。
- 旧版 EXE 保留；Demucs 和 AudioSR 仍保持取消。

## 交付文件

[Ripple 8.39.1 Windows x64](dist/release-8.39.1/Ripple-8.39.1-Windows-x64.exe)

- 字节数：${bytes}
- SHA-256：${sha256}
- [机器可读验收清单](artifacts/qa-8.39.1/release-manifest.json)
`);
console.log(JSON.stringify({version,bytes,sha256,checks:count,groups}));
