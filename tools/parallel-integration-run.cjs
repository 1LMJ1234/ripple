'use strict';
// Run from the Ripple root. The only child launched at a time is one isolated test.
const fs=require('node:fs');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
const {root,context,snapshot,observe,changed,read,write,now,unique,hash,validate}=require('./parallel-integration-proof.cjs');
const base=path.join(root,'outputs','Ripple-并行优化-联测');
const home=path.join(root,'work','parallel-integration-79','runner');
const lanes=['queue','modes','scenes','bridges'];
function options(args) {
  let only=lanes, repeat=1;
  for(const arg of args) {
    if(arg.startsWith('--only=')) only=[...new Set(arg.slice(7).split(','))];
    else if(arg==='--repeat=2') repeat=2;
    else throw Error('用法 node tools/parallel-integration-run.cjs [--only=queue,modes,scenes,bridges] [--repeat=2]');
  }
  if(!only.every(l=>lanes.includes(l)))throw Error('未知路径，可选 '+lanes.join(', '));
  return {only,repeat};
}
async function runChild(lane,id,dir) {
  const env={...process.env, RPI_RUN_ID:id,RPI_BRIDGES:lane==='bridges'?'1':'0'};
  for (const k of Object.keys(env)) if (/^(?:ELECTRON_RUN_AS_NODE$|NODE_OPTIONS$|RIPPLE_)/i.test(k)) delete env[k];
  const entry='parallel-integration-'+(lane==='bridges'?'queue':lane)+'.cjs';
  const fd=fs.openSync(path.join(dir,id+'.log'),'wx');
  try {
    const child=spawn(process.execPath,[path.join(__dirname,entry)],
      {env,cwd:root,windowsHide:true,stdio:['ignore',fd,fd]});
    return await new Promise((resolve,reject)=>{
      child.once('error',reject);
      child.once('close',(code,signal)=>resolve({code,signal}));
    });
  } finally {fs.closeSync(fd);}
}
async function attempt(lane,id,dir) {
  const stop=observe();
  const a=snapshot(lane);
  const start=now();
  console.log(start,lane,id);
  let child;
  try {child=await runChild(lane,id,dir);} catch(err){child={code:2,error:err.message};}
  const end=now();
  const b=snapshot(lane);
  await wait(80);
  const changes=stop(a,b);
  const edits=[...new Set([...changes.touched,...changes.changed])];
  changes.primaryChanges=edits.filter(k=>a.main.includes(k)||b.main.includes(k));
  changes.primarySha256=a.primarySha256;
  changes.otherChanges=edits.filter(k=>!changes.primaryChanges.includes(k));
  write(path.join(dir,id+'-before.json'),a);
  write(path.join(dir,id+'-after.json'),b);
  const folder=path.join(base,lane,id);
  let result,problem='';
  try {
    result=read(path.join(folder,'result.json'));
    problem=validate(result,child.code);
    if(!fs.statSync(path.join(folder,'report.md')).size)problem='缺少报告';
  } catch(err) { problem=err.message; }
  const missing=Object.keys(a.files).filter(k=>a.files[k].sha256===null);
  if(missing.length)problem='入口依赖缺失 '+missing.join(', ');
  const passed=result?.checks?.filter?.(c=>c.ok).length||0;
  const count=result?.checks?.length||0;
  console.log(lane,passed+'/'+count,problem||(!changes.stable?'检测到并发写入':child.code===1?'发现断言失败':'已完成'));
  return {lane,id,start,end,elapsedMs:Date.parse(end)-Date.parse(start),...child,problem,passed,count,
    ...changes,files:Object.keys(a.files).length,sha256:a.sha256,sourceSha256:a.sourceSha256,
    images:fs.existsSync(folder)?fs.readdirSync(folder).filter(n=>/^[\w.-]+\.png$/i.test(n)):[],
    resultHash:result?hash(fs.readFileSync(path.join(folder,'result.json'))):null};
}
async function run(args){
  if(process.cwd()!==root) throw Error('请从 '+root+' 运行');
  const {only,repeat}=options(args);
  fs.mkdirSync(home,{recursive:true});
  const session=unique();
  const lock=path.join(home,'running.lock');
  let fd;
  try {fd=fs.openSync(lock,'wx');} catch(err) {
    if(err.code==='EEXIST')throw Error('联测队列忙，请检查 '+lock+' 中的运行编号和进程号');
    throw err;
  }
  try {
    fs.writeFileSync(fd,JSON.stringify({session,pid:process.pid,at:now()}));
    const dir=path.join(base,'runs',session);
    fs.mkdirSync(path.dirname(dir),{recursive:true}); fs.mkdirSync(dir);
    const start=context(), attempts=[], final=[];
    write(path.join(dir,'checkout-start.json'),start);
    for(let round=1;round<=repeat;round++){
      for(const lane of only) {
        let record;
        for(let n=1;n<=2;n++){
          const id=session+'-'+lane+'-'+round+'-'+n;
          record=await attempt(lane,id,dir);
          record.round=round;
          attempts.push(record);
          if(record.stable)break;
          if(n===1)await wait(500);
        }
        final.push(record);
      }
    }
    const exit=context();
    write(path.join(dir,'checkout-end.json'),exit);
    for(const lane of only) {
      const latest=snapshot(lane);
      write(path.join(dir,lane+'-end.json'),latest);
      for(const a of attempts.filter(a=>a.lane===lane)){
        const after=read(path.join(dir,a.id+'-after.json'));
        a.since=changed(after,latest);
        a.primarySince=a.since.filter(k=>after.main.includes(k)||latest.main.includes(k));
      }
    }
    const invalid=final.some(a=>a.problem||a.primaryChanges.length);
    const failed=final.some(a=>a.code===1);
    const drift=final.some(a=>a.since.length||!a.stable)||start.head!==exit.head;
    const run={session,only,repeat,start,exit,attempts,selected:final.map(a=>a.id),
      exitCode:invalid?2:failed?1:drift?3:0};
    write(path.join(dir,'run.json'),run);
    require('./parallel-integration-report.cjs').render(dir,run);
    console.log('结果索引',path.join(dir,'index.html'));
    const audit=require('./parallel-integration-check.cjs').verify(dir);
    write(path.join(dir,'audit.json'),audit);
    console.log('文件与链接校验',audit);
    return run.exitCode;
  } finally {fs.closeSync(fd);fs.unlinkSync(lock);}
}
if(require.main===module)run(process.argv.slice(2)).then(code=>process.exitCode=code)
  .catch(err=>{console.error(err);process.exitCode=2;});
module.exports={options};