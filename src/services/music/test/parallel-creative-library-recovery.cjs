'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {createLibrary}=require('../../../creative-library');
const {SCHEMA}=require('../../../creative-core');

// Original 2 x 2 teal and apricot checkerboard.
const thumbnail='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNwyEj4cnISw5eTkxwyEgAvVAavMI8NUAAAAABJRU5ErkJggg==';
const save=(title,action='save')=>({action,name:'暮色方格',thumbnail,project:{
  schema:SCHEMA,version:1,background:thumbnail,design:{title},createdAt:'2026-01-01T00:00:00.000Z'
}});
async function fixture(t){
  const root=path.resolve(__dirname,'../../../../work/parallel-creative-79/library');
  await fs.mkdir(root,{recursive:true});
  const dir=await fs.mkdtemp(path.join(root,'case-'));
  t.after(async()=>{
    assert.equal(path.dirname(dir),root);
    await fs.rm(dir,{recursive:true,force:true});
  });
  const indexPath=path.join(dir,'index.json');
  const {request}=createLibrary(dir);
  const index=async()=>JSON.parse(await fs.readFile(indexPath,'utf8'));
  const update=value=>fs.writeFile(indexPath,JSON.stringify(value));
  const file=entry=>path.join(dir,entry.file);
  return{dir,request,indexPath,index,update,file};
}

test('同名作品按编号独立编辑，草稿自定名称重启后可还原',async t=>{
  const {dir,request}=await fixture(t);
  const [a,b,draft]=await Promise.all([save('浅色'),save('深色'),{...save('渐变','draft'),customName:true}].map(request));
  assert(a.ok&&b.ok&&draft.ok);
  assert.notEqual(a.entry.id,b.entry.id);
  assert.equal(a.entry.name,b.entry.name);
  const retry=createLibrary(dir).request;
  const result=await retry({...save('浅色与方块'),id:a.entry.id});
  assert.equal(result.entry.id,a.entry.id);
  const list=await retry({action:'list'});
  assert.deepEqual(list.works.map(e=>e.id),[a.entry.id,b.entry.id]);
  assert.equal(list.bytes,result.entry.bytes+b.entry.bytes+draft.entry.bytes);
  assert.equal((await retry({action:'load',id:b.entry.id})).project.design.title,'深色');
  assert.equal((await retry({action:'remove',id:a.entry.id})).ok,true);
  assert.equal((await retry({action:'load',id:b.entry.id})).ok,true);
  const reopened=await retry({action:'draft'});
  assert.deepEqual(reopened.entry,draft.entry);
  assert.equal(reopened.project.design.title,'渐变');
  assert.equal(reopened.entry.customName,true);
  assert.equal(reopened.project.name,undefined);
  assert.equal(reopened.project.customName,undefined);
  await retry(save('新标题','draft'));
  assert.equal((await retry({action:'draft'})).entry.customName,undefined);
});

test('清单只读索引并检查文件状态，丢失和大小变化分别提示，修复后可重试',async t=>{
  const {request,index,indexPath,file}=await fixture(t);
  await Promise.all([save('浅'),save('深'),save('变','draft')].map(request));
  const {works:[a,b],draft}=await index();
  const original=await fs.readFile(file(a));
  await fs.unlink(file(a));
  await fs.writeFile(file(b),original.toString().replace('深','深色'));
  const readFile=fs.readFile;
  const reads=[];
  const spy=t.mock.method(fs,'readFile',async(filename,...args)=>{
    reads.push(filename);
    return readFile(filename,...args);
  });
  const list=await request({action:'list'});
  assert.deepEqual(reads,[indexPath]);
  spy.mock.restore();
  assert.match(list.works[0].unavailable,/缺失/);
  assert.match(list.works[1].unavailable,/不一致|不完整/);
  assert.equal(list.draft.unavailable,undefined);
  assert.equal(list.draft.bytes,draft.bytes);
  for(const entry of list.works){
    const r=await request({action:'load',id:entry.id});
    assert.equal(r.ok,false);
    assert.equal(r.error,entry.unavailable);
  }
  assert.equal((await request({action:'draft'})).ok,true);
  await fs.writeFile(file(a),original);
  assert.equal((await request({action:'list'})).works[0].unavailable,undefined);
  assert.equal((await request({action:'load',id:a.id})).project.design.title,'深');
  assert.equal((await request({action:'remove',id:b.id})).ok,true);
});

test('坏缩略图不封锁作品、草稿或其他条目',async t=>{
  const {request,index,update}=await fixture(t);
  await Promise.all([save('浅'),save('深'),save('变','draft')].map(request));
  const v=await index();
  v.works[0].thumbnail='broken';
  delete v.draft.thumbnail;
  await update(v);
  const list=await request({action:'list'});
  assert.equal(list.ok,true);
  assert.equal(list.works[0].thumbnail,'');
  assert.equal(list.works[1].thumbnail,thumbnail);
  assert.equal(list.draft.thumbnail,'');
  assert.equal((await request({action:'load',id:v.works[0].id})).project.design.title,'深');
  assert.equal((await request({action:'draft'})).project.design.title,'变');
  assert.equal((await request(save('新'))).ok,true);
  assert.equal((await request({...save('无效'),thumbnail:'broken'})).ok,false);
});

test('损坏的工程和清单不回显原文，清单损坏时拒绝覆盖',async t=>{
  const {request,index,indexPath,file}=await fixture(t);
  await request(save('浅'));
  const [entry]=(await index()).works;
  const broken='synthetic-private-field'.padEnd(entry.bytes);
  await fs.writeFile(file(entry),broken);
  const bad=await request({action:'load',id:entry.id});
  assert.equal(bad.ok,false);
  assert.doesNotMatch(bad.error,/synthetic|private|field/);
  await fs.writeFile(indexPath,broken);
  for(const requestData of [{action:'list'},save('变','draft'),save('新')]){
    const r=await request(requestData);
    assert.equal(r.ok,false);
    assert.doesNotMatch(r.error,/synthetic|private|field/);
    assert.equal(await fs.readFile(indexPath,'utf8'),broken);
  }
});

test('两个条目异常指向同一文件时拒绝误删',async t=>{
  const {request,index,update,file}=await fixture(t);
  await Promise.all([save('浅'),save('深','draft')].map(request));
  const v=await index();
  v.works[0].file=v.draft.file;
  await update(v);
  assert.equal((await request({action:'remove',id:v.works[0].id})).ok,false);
  assert.deepEqual(await index(),v);
  assert.equal((await fs.stat(file(v.draft))).isFile(),true);
});

test('Windows 拒绝替换索引时保住上版，解除后可重试',async t=>{
  const {dir,request,indexPath,index}=await fixture(t);
  const first=await request(save('浅'));
  const original=await index(),files=await fs.readdir(dir);
  const rename=fs.rename;
  const spy=t.mock.method(fs,'rename',async(from,to)=>{
    if(to===indexPath)throw Object.assign(Error('mocked busy index'),{code:'EPERM'});
    return rename(from,to);
  });
  const edit={...save('深'),id:first.entry.id};
  for(const data of [edit,save('变','draft'),{action:'remove',id:first.entry.id}]){
    assert.equal((await request(data)).ok,false);
    assert.deepEqual(await index(),original);
    assert.deepEqual(await fs.readdir(dir),files);
    assert.equal((await request({action:'load',id:first.entry.id})).project.design.title,'浅');
  }
  spy.mock.restore();
  assert.equal((await request(edit)).ok,true);
  assert.equal((await createLibrary(dir).request({action:'load',id:first.entry.id})).project.design.title,'深');
});

test('临时文件部分写入后报错时没有遗留文件，可重新保存',async t=>{
  const {dir,request,index}=await fixture(t);
  await request(save('浅'));
  const original=await index(),files=await fs.readdir(dir);
  const writeFile=fs.writeFile;
  const spy=t.mock.method(fs,'writeFile',async(file,data,options)=>{
    await writeFile(file,data.slice(0,4),options);
    throw Object.assign(Error('mocked full disk'),{code:'ENOSPC'});
  });
  const result=await request(save('深'));
  assert.equal(result.ok,false);
  assert.deepEqual(await index(),original);
  assert.deepEqual(await fs.readdir(dir),files);
  spy.mock.restore();
  assert.equal((await request(save('深'))).ok,true);
});

test('从标题生成的名称在第 60 个码元不拆开表情字符',async t=>{
  const {request}=await fixture(t);
  const name='方'.repeat(59)+'🌙';
  const r=await request({...save(name),name});
  assert.equal(r.entry.name,'方'.repeat(59));
  assert.equal((await request({action:'load',id:r.entry.id})).project.design.title,name);
});

test('索引接近上限时不得写成下次无法读取的目录',async t=>{
  const {request,index,update,indexPath}=await fixture(t);
  await request(save('浅'));
  const v=await index();
  const limit=12*1024*1024;
  v.works[0].thumbnail='';
  v.works[0].thumbnail='-'.repeat(limit-Buffer.byteLength(JSON.stringify(v)));
  await update(v);
  assert.equal((await fs.stat(indexPath)).size,limit);
  assert.equal((await request({action:'list'})).ok,true);
  assert.equal((await request(save('深'))).ok,false);
  assert.equal((await fs.stat(indexPath)).size,limit);
  assert.equal((await request({action:'load',id:v.works[0].id})).project.design.title,'浅');
});

test('自拟 PNG 文字标签不会写进新缩略图，也不会从旧索引传给画廊',async t=>{
  const {request,index,update}=await fixture(t);
  const bytes=Buffer.from(thumbnail.split(',')[1],'base64');
  const label=Buffer.from('Comment\0synthetic-note');
  const chunk=Buffer.alloc(12+label.length);
  chunk.writeUInt32BE(label.length,0);
  chunk.write('tEXt',4);
  label.copy(chunk,8);
  chunk.writeUInt32BE(require('node:zlib').crc32(chunk.subarray(4,-4)),chunk.length-4);
  const tagged='data:image/png;base64,'+Buffer.concat([bytes.subarray(0,33),chunk,bytes.subarray(33)]).toString('base64');
  assert.equal((await request({...save('浅'),thumbnail:tagged})).ok,true);
  const data=await index();
  assert.equal(data.works[0].thumbnail,thumbnail);
  data.works[0].thumbnail=tagged;
  await update(data);
  assert.equal((await request({action:'list'})).works[0].thumbnail,thumbnail);
  assert.equal((await index()).works[0].thumbnail,tagged);
});
