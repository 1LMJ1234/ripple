'use strict';
// Reproduce a renderer ordering bug against the actual release ref and working
// tree functions in memory. No filesystem cache, external search or app startup.
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {root,now,hash,unique,write}=require('./parallel-integration-proof.cjs');
const release='9d9b956b5c5e81fb78c5bdd45ab25dc27d885818';
const get=(version,file)=>version==='current'?fs.readFileSync(path.join(root,file),'utf8'):
  execFileSync('git',['show',version+':'+file],{cwd:root,windowsHide:true,encoding:'utf8',maxBuffer:4*1024*1024});
function source(version) {
  const entry=get(version,'src/renderer.js'), editor=get(version,'src/lyric-editor-core.js');
  const select=['parseLrc','looksInstrumental','hasFreshLocalMatchFailure','loadTrackLyrics',
    'performLocalTrackMatch','autoMatchLocalTrack','warmLocalMatches'];
  const functions=select.map(name=>{
    const found=entry.match(new RegExp('^(?:async )?function '+name+'\\([^\\n]*\\{[\\s\\S]*?^\\}', 'm'));
    assert(found,'未找到目标函数 '+name);
    return {name,code:found[0],line:entry.slice(0,found.index).split('\n').length};
  });
  const ttl=entry.match(/^const LOCAL_MATCH_NEGATIVE_TTL = [^;]+;/m)?.[0];
  assert(ttl);
  const script=ttl+'\n'+functions.map(f=>f.code).join('\n');
  const sha=s=>hash(s.replace(/\r\n/g,'\n'));
  return {script,editor,meta:{version,at:now(),renderer:sha(entry),editor:sha(editor),selected:sha(script),
    functions:functions.map(f=>({name:f.name,line:f.line,sha256:sha(f.code)}))}};
}
async function test(input,scenario) {
  const manual={lrc:'[00:00.000]画面校验甲\n[00:04.250]画面校验乙',source:'manual'};
  const track={id:'local-one',title:'岸边静稿',artist:'自拟素材',path:'synthetic.wav'};
  const state={tracks:[track],current:0,lyricToken:0,lyrics:[],pendingTrackEnrichment:track.id,localMatchJobs:new Map()};
  const calls=[],events=[];
  const value=()=>state.lyrics.map(l=>l.text).join('/');
  const bridge={
    cacheGet:async(scope,key)=>scope==='offline'&&key==='manual-lyric:local-one'?manual:null,
    matchGet:async()=>null,netTaskCancel:async()=>null,
    netSearch:async({source})=>{calls.push(source);throw Error('offline fixture');}
  };
  const sandbox=vm.createContext({state,ripple:bridge,
    navigator:{onLine:false},setTimeout,cacheEpoch:()=>1,isCacheEpochCurrent:()=>true,
    setLyrics:(lines,reason)=>{state.lyrics=lines;events.push({reason,count:lines.length,token:state.lyricToken});}
  });
  vm.runInContext('globalThis.window=globalThis;\n'+input.editor+'\n'+input.script,sandbox,{timeout:2000});
  if(scenario==='recent')track.matchFailedAt=Date.now();
  if(scenario==='warm-first')await sandbox.warmLocalMatches();
  await sandbox.loadTrackLyrics(track);
  const before=value();
  assert.equal(before,'画面校验甲/画面校验乙');
  if(scenario==='new-token'){
    const warm=sandbox.warmLocalMatches();
    await sandbox.loadTrackLyrics(track);
    await warm;
  }else if(['recent','manual-first'].includes(scenario))await sandbox.warmLocalMatches();
  const after=value(),cacheValid=(await bridge.cacheGet('offline','manual-lyric:local-one')).lrc===manual.lrc;
  await sandbox.loadTrackLyrics(track);
  assert.equal(value(),before);
  if(input.meta.version==='current'||scenario==='recent'||scenario==='no-warm')assert.equal(calls.length,0);
  return {scenario,calls,events,cacheValid,before,after,reloaded:value(),retained:before===after};
}
async function checkStartup(input){
  const track={id:'offline-stub',title:'本地样本',artist:'独立测试',path:'sample.wav'};
  const state={tracks:[track,{...track,id:'not-selected'}],current:0,lyricToken:0,lyrics:[],
    localMatchJobs:new Map(),pendingTrackEnrichment:track.id};
  let mode='empty',resolveCache;
  const calls=[];
  const bridge={
    cacheGet:async(_scope,key)=>{
      if(key!=='manual-lyric:'+track.id)return null;
      if(mode==='slow')return new Promise(resolve=>{resolveCache=resolve;});
      return mode==='manual'?{lrc:'[00:00.500]保留样本'}:null;
    },
    matchGet:async()=>null,
    netSearch:async({query})=>{calls.push(query);throw Error('mock unavailable');}
  };
  const sandbox=vm.createContext({state,ripple:bridge,SourceCatalog:{has:()=>false},
    navigator:{onLine:true},setTimeout,cacheEpoch:()=>1,isCacheEpochCurrent:()=>true,
    setLyrics:(lines,reason)=>{state.lyrics=lines;state.lyricEmptyReason=reason;}
  });
  vm.runInContext('globalThis.window=globalThis;\n'+input.editor+'\n'+input.script,sandbox,{timeout:2000});
  await sandbox.warmLocalMatches();
  assert.equal(state.lyricEmptyReason,'deferred');
  assert.equal(state.pendingTrackEnrichment,track.id);
  assert.equal(calls.length,0,'startup does not query the current or adjacent tracks');
  await sandbox.loadTrackLyrics(track);
  assert.equal(calls.length,1,'foreground matching remains available');
  assert.equal(state.pendingTrackEnrichment,'');
  mode='manual';state.pendingTrackEnrichment=track.id;
  await sandbox.warmLocalMatches();
  assert.equal(state.lyrics[0].text,'保留样本');
  assert.equal(state.pendingTrackEnrichment,'');
  mode='slow';state.pendingTrackEnrichment=track.id;state.lyrics=[];
  const older=sandbox.warmLocalMatches();
  state.current=1;state.lyricToken++;
  state.lyrics=[{text:'已切歌'}];
  resolveCache({lrc:'[00:00.000]上首歌曲'});
  await older;
  assert.equal(state.lyrics[0].text,'已切歌');
  assert.equal(calls.length,1);
}
async function main(){
  assert.equal(process.cwd(),root);
  const inputs=[source(release),source('current')];
  const dir=path.join(root,'outputs','Ripple-并行优化-联测','replay',unique());
  fs.mkdirSync(path.dirname(dir),{recursive:true});fs.mkdirSync(dir);
  const cases={'no-warm':'只读本地手工歌词',recent:'近期失败记录仍有效，跳过预匹配',
    'warm-first':'模拟失败先到，随后载入手工歌词','new-token':'重读操作更新令牌，使旧回包失效','manual-first':'已显示手工歌词，再收到预匹配失败'};
  await checkStartup(inputs[1]);
  const results=[];
  for(const item of inputs){
    const samples=[];
    for(const key of Object.keys(cases))samples.push(await test(item,key));
    results.push({source:item.meta,samples});
  }
  const last=source('current').meta;
  const steady=last.renderer===inputs[1].meta.renderer&&last.editor===inputs[1].meta.editor;
  const same=inputs[0].meta.selected===inputs[1].meta.selected;
  const rows=Object.keys(cases).map((key,i)=>[cases[key],...results.map(result=>{
    const record=result.samples[i];
    return record.retained?'保留 2 行':'显示 0 行';
  })]);
  write(path.join(dir,'result.json'),{release,steady,same,results,last});
  const md=['# 手工歌词与离线预匹配的时序对照','',now(),'',
    '使用 Git 提交 '+release+' 和工作区内各自的渲染函数、歌词解析器。只读提取到内存，逐一改变执行顺序。模拟缓存返回同一份两行原文，模拟检索在本地抛出离线错误。未运行真实搜索或读写个人数据。','',
    '| 操作顺序 | 8.100.79 发布基线 | 当前工作区 |','|---|---|---|',
    ...rows.map(row=>'| '+row.join(' | ')+' |'),'',
    '两版目标函数摘要相同的判断为 '+same+'，本轮工作区文件保持稳定的判断为 '+steady+'。每组重读原缓存都恢复两行。','',
    '这个对照验证调用时序，触发频率需要以实际库和启动顺序为准。完整界面路径另见六模式和工坊联测。','',
    '从项目根目录运行 node tools/parallel-integration-replay.cjs 可重新检查。退出码 1 表示仍可复现，2 表示对照条件不成立。','',
    '[函数摘要、行号和显示事件](result.json)',''];
  fs.writeFileSync(path.join(dir,'report.md'),md.join('\n'),{flag:'wx'});
  console.log(dir, {steady,same});console.table(rows);
  process.exitCode=!steady?2:results[1].samples.some(r=>!r.retained)?1:0;
}
main().catch(e=>{console.error(e);process.exitCode=2;});