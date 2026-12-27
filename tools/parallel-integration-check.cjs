'use strict';
// Read-only consistency audit. No renderer, current account or network needed.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const p=require('./parallel-integration-proof.cjs');
const {options}=require('./parallel-integration-run.cjs');
const base=path.join(p.root,'outputs','Ripple-并行优化-联测');
function selfCheck(){
  assert.throws(()=>options(['--only=../x']));
  assert.throws(()=>options(['--repeat=20']));
  assert.deepEqual(options(['--only=modes,scenes,modes','--repeat=2']),{only:['modes','scenes'],repeat:2});
  const mk=sha256=>({files:{'src/renderer.js':{sha256}}});
  assert.deepEqual(p.changed(mk('a'),mk('b')),['src/renderer.js']);
  assert.deepEqual(p.changed(mk('a'),mk('a')),[]);
  assert.deepEqual(p.changed(mk('a'),{files:{}}),['src/renderer.js']);
  const test=ok=>({checks:[{name:'检查',ok}],issues:[],limitations:[]});
  assert(p.validate(null,0));
  assert(p.validate(test(false),0));
  assert(p.validate({...test(true),failure:{step:'timeout'}},1));
  assert(p.validate(test(true),1));
  assert.equal(p.validate(test(true),0),'');
  assert.equal(p.validate(test(false),1),'');
}
function verify(dir){
  const r=p.read(path.join(dir,'run.json'));
  assert.equal(path.basename(dir),r.session);
  const files=new Set(),links=new Set();
  const html=fs.readFileSync(path.join(dir,'index.html'),'utf8');
  for(const [,href] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)){
    if(href.startsWith('#')){
      assert(html.includes('id="'+href.slice(1)+'"'),href);continue;
    }
    const target=path.resolve(dir,href);
    assert(target.startsWith(base+path.sep),target);
    assert(fs.statSync(target).isFile(),target);
    links.add(target);
  }
  let valid=0,failed=0,screens=0;
  for(const attempt of r.attempts){
    const {lane,id,problem}=attempt;
    const a=p.read(path.join(dir,id+'-before.json'));
    const b=p.read(path.join(dir,id+'-after.json'));
    const c=p.read(path.join(dir,lane+'-end.json'));
    assert.deepEqual(p.changed(a,b),attempt.changed);
    assert.deepEqual(p.changed(b,c),attempt.since);
    for(const m of [a,b,c]){
      assert.equal(p.hash(JSON.stringify(Object.keys(m.files).sort().map(k=>[k,m.files[k].sha256]))),m.sha256);
      assert.equal(p.hash(JSON.stringify(m.main.map(k=>[k,m.files[k].sha256]))),m.primarySha256);
      Object.keys(m.files).forEach(f=>files.add(f));
    }
    if(!r.selected.includes(id))continue;
    const out=path.join(base,lane,id);
    if(problem){console.warn(id,problem);continue;}
    const file=path.join(out,'result.json'),result=p.read(file);
    assert.equal(p.hash(fs.readFileSync(file)),attempt.resultHash);
    assert(!p.validate(result,attempt.code));
    assert.equal(attempt.count,result.checks.length);
    assert.equal(attempt.passed,result.checks.filter(c=>c.ok).length);
    for(const pic of attempt.images) {
      const f=path.join(out,pic),raw=fs.readFileSync(f);
      assert(links.has(f));
      assert.equal(raw.readUInt32BE(0),0x89504e47);
      assert(raw.readUInt32BE(16)>10 && raw.readUInt32BE(20)>10);
      screens++;
    }
    assert(attempt.images.length>0,'Missing capture '+lane);
    if(!attempt.primaryChanges.length&&!attempt.primarySince.length){
      valid+=attempt.count;failed+=attempt.count-attempt.passed;
    }
  }
  for(let i=1;i<r.attempts.length;i++) assert(r.attempts[i-1].end<=r.attempts[i].start,'Overlap');
  assert.equal(r.selected.length,r.repeat*r.only.length);
  return {session:r.session,files:files.size,links:links.size,screens,checks:valid,failed,runExit:r.exitCode};
}
if(require.main===module) {
  selfCheck();
  const name=process.argv[2];
  if(name){
    if(!/^[\w-]+$/.test(name))throw Error('请传入运行编号');
    console.log(verify(path.join(base,'runs',name)));
  } else console.log('分组参数、摘要对照与失败判定自检通过');
}
module.exports={verify};