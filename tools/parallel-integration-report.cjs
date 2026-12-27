'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {read,hash}=require('./parallel-integration-proof.cjs');
const names={queue:'本地搜索与连续切歌',modes:'六模式、精调与阅读',scenes:'舞台与副屏预演',bridges:'点歌、草稿与搜索时序'};
const desc={queue:'1480 × 860 · 48 首合成曲目',modes:'820 × 620 · 150% 设备缩放',scenes:'真实预演窗口 · 双渲染器',bridges:'内存 IPC · 故意延迟旧缓存'};
function esc(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');}
function local(iso){return new Date(iso).toLocaleString('sv-SE',{hour12:false});}
function status(a){
  return a.problem?'工具中断':a.primaryChanges.length?'主测文件变更':a.primarySince.length?'结束后变化':
    (a.code===1?'断言失败':'通过')+(!a.stable||a.since.length?'（其他文件有改写）':'');
}
const link=(url,title)=>'<a href="'+esc(url)+'">'+esc(title)+'</a>';
const info=(k,v)=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>';
function render(dir,run){
  const selected=run.attempts.filter(a=>run.selected.includes(a.id));
  const base=path.resolve(dir,'../..');
  const defects=[], entries=[],notes=[];
  for (const a of selected){
    const resultFile=path.join(base,a.lane,a.id,'result.json');
    const result=a.resultHash&&fs.existsSync(resultFile)?read(resultFile):{};
    const folder='../../'+a.lane+'/'+a.id+'/';
    const label=names[a.lane]+(run.repeat>1?' · 第 '+a.round+' 次':'');
    const current=!a.problem&&!a.primaryChanges.length&&!a.primarySince.length;
    if(current&&(!a.stable||a.since.length)){
      notes.push({label,detail:'主测文件稳定，以下其他依赖有改写。结果限于该次加载的组合。'+[...new Set([...a.otherChanges,...a.since])].join('、')});
    }
    // Each lane owns its operation details.
    const checks=result.checks||[];
    const failures=checks.filter(c=>!c.ok);
    if(current){
      for(const issue of result.issues||[])defects.push({...issue,id:a.id,lane:a.lane,round:a.round,folder,label});
      for (const c of failures) {
        if(!result.issues?.length)notes.push({label,detail:c.name+'　'+c.detail});
      }
    } else notes.push({label,detail:a.problem||'依赖变化，先复跑再定性。'+[...new Set([...a.touched,...a.changed,...a.since])].join('、')});
    entries.push({a,folder,current,label,result,failures});
    if(a.resultHash&&hash(fs.readFileSync(resultFile))!==a.resultHash)throw Error('原始证据已变化 '+a.id);
  }
  defects.sort((a,b)=>String(a.severity).localeCompare(b.severity)||String(a.owner).localeCompare(b.owner,'zh'));
  const groups=new Map();
  for(const item of defects) {
    // Two independent paths exercise the same failure. Preserve both records.
    const manual=['modes','bridges'].includes(item.lane)&&item.title.includes('手工歌词')&&item.suggestion?.includes('warmLocalMatches');
    if(manual)Object.assign(item,{owner:'歌词工坊与在线匹配组（共享入口）',severity:'P2',
      title:'离线预匹配失败后，已显示的手工歌词消失',key:'warmLocalMatches'});
    const key=manual?item.key:JSON.stringify([item.lane,item.owner,item.title]);
    const group=groups.get(key)||[];
    group.push(item);groups.set(key,group);
  }
  const confirmed=[...groups.values()];
  const valid=entries.filter(e=>e.current);
  const count=valid.reduce((n,e)=>n+e.a.count,0), passed=valid.reduce((n,e)=>n+e.a.passed,0);
  const summary=[run.exitCode===0?'已完成':run.exitCode===1?'有未通过项':run.exitCode===2?'验证不完整':'需按最新源码复核',
    '有效路径 '+valid.length+' / '+entries.length,'通过 '+passed+' / '+count+' 项','记录 '+confirmed.length+' 项问题或观察'].join('　·　');
  const style='body{margin:auto;max-width:1120px;padding:3vw 4vw 8vw;background:#f5f6f3;color:#1b3035;font:16px/1.7 "Microsoft YaHei UI",sans-serif}h1,h2,h3,p{margin:0 0 .55em}h1{font-size:clamp(26px,4vw,42px);letter-spacing:-.03em}h2{font-size:23px;margin-top:1.6em}b,summary{font-weight:600}nav{display:flex;flex-wrap:wrap;gap:1em}a{color:#006965;text-underline-offset:4px}article,header,section{background:white;border:1px solid #dfe6e3;border-radius:15px;padding:22px;margin:14px 0}header{background:#103d43;color:#f5fffc}header a{color:#94eadd}small,code,dt{color:#516a70}header small{color:#b0d9d7}small{font-size:14px}code{font-family:Consolas,monospace}details,dd{overflow-wrap:anywhere}summary{cursor:pointer}dl{display:grid;grid-template-columns:5em 1fr;gap:6px}dd{margin:0}aside{display:flex;gap:12px;overflow-x:auto;padding:12px 0}img{max-height:150px;max-width:300px;display:block;border:1px solid #aaa;border-radius:6px}.bad{color:#a43119}.good{color:#007363}.issue{border-left:4px solid #c46039}li{padding:4px}ul{padding-left:1.35em}section{overflow-wrap:anywhere}.meta{display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px}summary:focus-visible,a:focus-visible{outline:3px solid #d15f00}';
  const html=['<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">',
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\' file:; style-src \'unsafe-inline\'">',
    '<title>Ripple · 并行优化联测</title><style>'+style+'</style><body>',
    '<header><small>RIPPLE　/　10　　'+esc(run.start.version)+'　　'+esc(local(run.start.at))+' 至 '+esc(local(run.exit.at))+'（本机）</small>',
    '<h1>跨组回归与性能记录</h1><p>'+esc(summary)+'</p>',
    '<nav>'+link('#issues','问题与责任组')+link('#runs','操作证据')+link('#audit','源码与复跑')+link('run.json','运行清单')+'</nav></header>',
    '<h2 id="issues">问题与责任组</h2>'];
  const md=['# Ripple 第 10 组联测','',summary,'',local(run.start.at)+' 至 '+local(run.exit.at)+'（本机），版本 '+run.start.version+'，提交 '+run.start.head+'。','',
    '[离线图文索引](index.html) · [执行清单](run.json)','', '## 问题与责任组',''];
  if(!confirmed.length){
    const detail=valid.length===entries.length&&passed===count?'本次有效检查中没有复现功能缺陷。':'尚无可归类的问题。未完成的检查不能计入通过。';
    html.push('<section>'+detail+'</section>');md.push(detail,'');
  }
  for(const list of confirmed) {
    const issue=list[0];
    const n=valid.filter(e=>issue.key==='warmLocalMatches'?['bridges','modes'].includes(e.a.lane):e.a.lane===issue.lane).length;
    const tag=issue.severity+' · '+issue.owner+' · '+list.length+' / '+n+' 次检查有记录';
    const cause=issue.key==='warmLocalMatches'?'当前曲目与磁盘缓存均未丢失。后台任务在匹配失败时调用 setLyrics 清空了显示。优先按显示故障排查。':'';
    html.push('<article class="issue"><small>'+esc(tag)+'</small><h3>'+esc(issue.title)+'</h3><dl>',
      ...[...new Set(list.map(t=>t.steps))].map(s=>info('复现',s)),info('预期',issue.expected),...list.map(t=>info(t.lane+' '+t.round,t.actual)),cause?info('影响',cause):'',info('修复建议',issue.suggestion),
      '</dl><nav>',...list.map(t=>link(t.folder+'report.md',t.label)),link('#'+issue.id,'查看现场')+'</nav></article>');
    md.push('### '+issue.title,'',tag,'',...[...new Set(list.map(t=>t.steps))].map(s=>'- '+s),'','预期为'+issue.expected,'',
      ...list.map(t=>'- '+t.label+' 实测为'+t.actual+' [记录]('+t.folder+'result.json)'),'',
      cause,'','建议 '+issue.suggestion,'');
  }
  for (const item of notes){
    html.push('<section><b>'+esc(item.label)+'</b><br>'+esc(item.detail)+'</section>');
    md.push('- '+item.label+'　'+item.detail,'');
  }
  html.push('<h2 id="runs">操作与原始证据</h2>');
  md.push('## 各路径实测','');
  for(const {a,folder,current,label,result} of entries){
    const detail=status(a)+' · '+a.passed+' / '+a.count+' 项 · '+(a.elapsedMs/1000).toFixed(1)+' s';
    html.push('<article id="'+a.id+'"><div class="meta"><small>'+esc(desc[a.lane])+'</small><b class="'+
      (current&&a.code===0?'good':'bad')+'">'+esc(detail)+'</b></div><h3>'+esc(label)+'</h3>',
      '<small>'+esc(local(a.start))+' 至 '+esc(local(a.end))+'　·　'+a.files+' 个文件　·　'+a.sourceSha256.slice(0,16)+'</small><nav>',
      ...(a.resultHash?[link(folder+'report.md','分项报告'),link(folder+'result.json','原始数据')]:[]),
      link(a.id+'-before.json','运行前摘要'),link(a.id+'-after.json','运行后摘要'),link(a.id+'.log','进程日志'),'</nav>');
    if (result.metrics?.switches?.length && a.lane==='scenes') {
      const sw=result.metrics.switches;
      html.push('<p>主窗切换同步耗时依次为 '+esc(sw.map(x=>x.sync).join(' / '))+' ms。副屏观察到新景的耗时为 '+
        esc(sw.map(x=>x.remote??'未见').join(' / '))+' ms。两项均非实体显示器帧率。</p>');
    }
    if(a.images.length) html.push('<aside>',...a.images.map(n=>'<a href="'+folder+n+'"><img loading="lazy" alt="'+esc(n)+'" src="'+folder+n+'"></a>'),'</aside>');
    html.push('<details'+(a.code!==0?' open':'')+'><summary>逐项检查与测量边界</summary><ul>',
      ...(result.checks||[]).map(c=>'<li><b class="'+(c.ok?'good':'bad')+'">'+(c.ok?'通过':'失败')+'</b> '+esc(c.name)+'<br><small>'+esc(typeof c.detail==='string'?c.detail:JSON.stringify(c.detail))+'</small></li>'),
      '</ul>',...(result.limitations||[]).map(v=>'<p>'+esc(v)+'</p>'),'</details></article>');
    md.push('### '+label,'',detail+'。'+(a.resultHash?'[分项报告]('+folder+'report.md) · [原始数据]('+folder+'result.json) · ':'')+
      '[前摘要]('+a.id+'-before.json) · [后摘要]('+a.id+'-after.json) · [日志]('+a.id+'.log)','');
  }
  html.push('<h2 id="audit">源码记录与复跑</h2><section>');
  const guide=['在 项目根目录 运行 node tools/parallel-integration-run.cjs，或双击 tools\\parallel-integration-run.cmd。可追加 --only=queue,modes,scenes,bridges 选择其中一项或多项，--repeat=2 连跑两轮。',
    '内容摘要覆盖各窗口 HTML、其引用的脚本、样式和显式列出的动态依赖。只校验相关代码，未遍历字体、图册和用户数据。有效路径按每次独立计数，重复两轮的检查数会累加。',
    '前后 SHA-256 不同、修改时间变化或监听到写入会自动重跑一次。最后再次核对内容。主测文件见摘要 main 列表，发生变更的路径不计入有效检查。其他依赖的改写单独列明，不能据此断言整套源码已冻结。',
    '退出码 0 表示有效检查通过，1 表示断言失败，2 表示工具异常或运行中主测文件仍在改写，3 表示存在其余变更。性能观察与功能断言分列。',
    '测试使用隔离 Electron、模拟桥接和合成数据。未测正式主进程、实体副屏、真实设备、现场听感或在线授权。界面截图只记录当时行为。'];
  for(const p of guide)html.push('<p>'+esc(p)+'</p>');
  for(const a of run.attempts.filter(a=>!run.selected.includes(a.id)))html.push('<p>已排除并重跑 '+link(a.id+'-before.json',a.id)+'，期间写入 '+esc([...new Set([...a.changed,...a.touched])].join('、'))+'</p>');
  html.push('<code>'+esc(run.start.branch)+' · '+esc(run.start.head)+'</code><nav>',link('checkout-start.json','起始工作区'),link('checkout-end.json','结束工作区'),link('report.md','文字报告'),'</nav></section></body></html>');
  md.push('## 复跑与边界','',guide.join('\n\n'),'');
  fs.writeFileSync(path.join(dir,'index.html'),html.join('\n'),{flag:'wx'});
  fs.writeFileSync(path.join(dir,'report.md'),md.join('\n'),{flag:'wx'});
}
module.exports={render};