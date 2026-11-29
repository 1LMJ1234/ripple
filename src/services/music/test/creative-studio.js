'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const C=require('../../../creative-core'),F=require('../../../creative-files');
const {createLibrary}=require('../../../creative-library');
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF1sAAAAASUVORK5CYII=';
const project={schema:C.SCHEMA,version:1,background:png,cover:png,design:{template:'lyric',format:'portrait',quote:'夜色与风\n都在此刻',zoom:150},createdAt:new Date().toISOString(),trackUrl:'https://private.example/token',account:{cookie:'secret'}};
assert.equal(C.normalize({zoom:Infinity,shade:-10,panX:900,title:'x'.repeat(300),format:'bad'}).zoom,100);
assert.equal(C.normalize({shade:-10}).shade,0);assert.equal(C.normalize({panX:900}).panX,100);assert.equal(C.normalize({title:'x'.repeat(300)}).title.length,90);
for(const [w,h]of Object.values(C.FORMATS))for(const zoom of [100,180])for(const panX of [0,100])for(const panY of [0,100]){
  const c=C.crop(1440,848,w,h,{zoom,panX,panY});assert(c.x>=0&&c.y>=0&&c.x+c.width<=1440.000001&&c.y+c.height<=848.000001);assert(Math.abs(c.width/c.height-w/h)<.00001);
}
const ctx={measureText:t=>({width:[...t].length*10})};assert(C.wrap(ctx,'夜色 与风 music',50,2).length<=2);assert.equal(C.wrap(ctx,'一二三\n四五六',100,3).length,2);
assert(!C.serialize(project).includes('secret'));assert(!C.serialize(project).includes('private.example'));assert.equal(F.decodeProject(F.encodeProject(project)).design.quote,project.design.quote);
const h=C.history({title:'初稿'},4);h.push({title:'一'},'title',1000);h.push({title:'一二'},'title',1100);assert.equal(h.inspect().undo,1);assert.equal(h.move(-1).title,'初稿');assert.equal(h.move(1).title,'一二');h.push({title:'三',shade:40},'shade',1200);assert.equal(h.move(-1).title,'一二');h.push({title:'新分支'},'title',2000);assert.equal(h.inspect().redo,0);for(let i=0;i<100;i++)h.push({title:String(i)});assert.equal(h.inspect().entries,4);assert.equal(h.move(-1).title,'98');
for(const bad of [{...project,version:2},{...project,background:'file:///C:/private.png'},{...project,cover:'data:image/svg+xml,<svg/>'},{...project,background:'x'.repeat(C.MAX_IMAGE+1)}])assert.throws(()=>F.encodeProject(bad));
const oversized=Buffer.from(png.split(',')[1],'base64');oversized.writeUInt32BE(9000,16);assert.throws(()=>F.pngBytes('data:image/png;base64,'+oversized.toString('base64')));
(async()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ripple-creative-test-'));let saveTarget=path.join(dir,'picture'),openTarget='',cancel=false,saveCalls=0;
  const t=F.createTransfers({documents:()=>dir,chooseSave:async()=>{saveCalls++;return cancel?{canceled:true}:{canceled:false,filePath:saveTarget};},chooseOpen:async()=>cancel?{canceled:true}:{canceled:false,filePaths:[openTarget]}});
  try{
    assert((await t.save({kind:'png',data:png})).ok);assert(fs.readFileSync(saveTarget+'.png').equals(F.pngBytes(png)));
    saveTarget=path.join(dir,'editable');assert((await t.save({kind:'project',data:project})).ok);openTarget=saveTarget+'.rippleart';assert.deepEqual((await t.open()).project,F.decodeProject(F.encodeProject(project)));
    const before=fs.readdirSync(dir),calls=saveCalls;assert(!(await t.save({kind:'png',data:'bad'})).ok);assert.equal(saveCalls,calls);
    cancel=true;assert((await t.save({kind:'png',data:png})).canceled);assert((await t.open()).canceled);assert.deepEqual(fs.readdirSync(dir),before);
    cancel=false;openTarget=path.join(dir,'broken.rippleart');fs.writeFileSync(openTarget,'{broken');assert(!(await t.open()).ok);
    openTarget=dir;assert(!(await t.open()).ok);
    saveTarget=path.join(dir,'absent','image');assert(!(await t.save({kind:'png',data:png})).ok);
    const libraryDir=path.join(dir,'works'),library=createLibrary(libraryDir,{limit:2});
    assert.deepEqual((await library.request({action:'list'})).works,[]);
    const request={project,thumbnail:png,name:'桌面之外 <script>'};
    const [first,second]=await Promise.all([library.request({action:'save',...request}),library.request({action:'save',...request,name:'第二幅'})]);
    assert(first.ok&&second.ok);assert(!(await library.request({action:'save',...request})).ok);
    const list=await createLibrary(libraryDir).request({action:'list'});assert.equal(list.works.length,2);assert(!JSON.stringify(list).includes('background'));assert(!JSON.stringify(list).includes('private.example'));assert.equal(list.works[1].name,request.name);
    assert.equal((await library.request({action:'load',id:first.entry.id})).project.design.quote,project.design.quote);
    assert(!(await library.request({action:'load',id:'../../private'})).ok);assert(!(await library.request({action:'remove',id:'../../private'})).ok);
    const validIndex=fs.readFileSync(path.join(libraryDir,'index.json'),'utf8');
    const {atomicWriteFile}=require('../cache');let fail=true;
    const unreliable=createLibrary(libraryDir,{write:async(file,data)=>{if(file.endsWith('index.json')&&fail){fail=false;throw Object.assign(Error('Full'),{code:'ENOSPC'});}return atomicWriteFile(file,data);}});
    const count=fs.readdirSync(libraryDir).length;
    assert(!(await unreliable.request({action:'save',...request,id:first.entry.id,name:'不能提交'})).ok);assert.equal(fs.readFileSync(path.join(libraryDir,'index.json'),'utf8'),validIndex);assert.equal(fs.readdirSync(libraryDir).length,count);
    assert((await unreliable.request({action:'save',...request,id:first.entry.id,name:'重新保存'})).ok);assert.equal(fs.readdirSync(libraryDir).length,count);
    const quota=createLibrary(libraryDir,{maxBytes:1});assert(!(await quota.request({action:'draft',...request})).ok);
    await Promise.all(['第一版','最终草稿'].map(title=>library.request({action:'draft',...request,project:{...project,design:{...project.design,title}}})));
    assert.equal((await createLibrary(libraryDir).request({action:'draft'})).project.design.title,'最终草稿');
    assert((await library.request({action:'remove',id:first.entry.id})).ok);assert.equal((await library.request({action:'list'})).works.length,1);assert(!(await library.request({action:'load',id:first.entry.id})).ok);
    const beforeInvalid=fs.readFileSync(path.join(libraryDir,'index.json'),'utf8');assert(!(await library.request({action:'draft',...request,project:{...project,background:'bad'}})).ok);assert.equal(fs.readFileSync(path.join(libraryDir,'index.json'),'utf8'),beforeInvalid);
    fs.writeFileSync(path.join(libraryDir,'index.json'),'{broken');assert(!(await library.request({action:'list'})).ok);assert(!(await library.request({action:'draft',...request})).ok);assert.equal(fs.readFileSync(path.join(libraryDir,'index.json'),'utf8'),'{broken');
    for(const file of fs.readdirSync(libraryDir))fs.unlinkSync(path.join(libraryDir,file));fs.rmdirSync(libraryDir);
    console.log('[PASS] Creative crop bounds, Unicode wrapping, portable project validation, credential exclusion, real PNG/project disk round-trip, cancellation and write/read failures');
    console.log('[PASS] Bounded edit history, local artwork restart, concurrent commits, quota, traversal rejection, failed index rollback, retry, deletion and corrupt-index preservation');
  }finally{for(const file of fs.readdirSync(dir))fs.unlinkSync(path.join(dir,file));fs.rmdirSync(dir);}
})().catch(error=>{console.error(error);process.exitCode=1;});
