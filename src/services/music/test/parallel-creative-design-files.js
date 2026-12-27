'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {crc32,deflateSync}=require('node:zlib');
const C=require('../../../creative-core'),F=require('../../../creative-files');
const work=path.resolve(__dirname,'../../../../work/parallel-creative-79/design');
const prefix='data:image/png;base64,';
function chunk(type,payload=Buffer.alloc(0)){
  const bytes=Buffer.alloc(payload.length+12);
  bytes.writeUInt32BE(payload.length);
  bytes.write(type,4);
  payload.copy(bytes,8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
  return bytes;
}
// A tiny four-color tile, authored here. No system image library or user artwork.
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const header=Buffer.alloc(13);header.writeUInt32BE(2);header.writeUInt32BE(2,4);header[8]=8;header[9]=2;
const pixels=deflateSync(Buffer.from([0,34,85,102,51,119,153,0,238,221,170,255,225,135]));
const tile=Buffer.concat([signature,chunk('IHDR',header),chunk('IDAT',pixels),chunk('IEND')]);
const uri=b=>prefix+b.toString('base64');
const privateTag=Buffer.from('author\0C:/Users/fictional/private-000');
const tagged=Buffer.concat([tile.subarray(0,33),...['tEXt','iTXt','zTXt','eXIf'].map(key=>chunk(key,privateTag)),tile.subarray(33)]);
const project={schema:C.SCHEMA,version:1,createdAt:'2026-01-01T00:00:00.000Z',background:uri(tile),cover:uri(tile),
  design:{title:'蓝港边的回声',quote:'风吹开远山\n点亮一盏灯',subtitle:'一月',note:'给你',shade:17,zoom:162,panX:12,panY:91,showCredit:true}};
const badCRC=Buffer.from(tile);badCRC[41]^=1;
const badSize=Buffer.from(tile);badSize.writeUInt32BE(0xffffffff,33);
const badImage=[tile.subarray(0,33),tile.subarray(0,-1),badSize,badCRC,Buffer.concat([tile,privateTag])];
for(const b of badImage)assert.throws(()=>F.decodeProject(JSON.stringify({...project,background:uri(b)})));
for(const design of [undefined,null,[],1,'text'])assert.throws(()=>F.encodeProject({...project,design}));
const secret=privateTag.toString();
const dirty={...project,background:uri(tagged),cover:uri(tagged),createdAt:secret,trackUrl:secret,
  account:{name:secret},design:{...project.design,filePath:secret,account:secret}};
for(const saved of [F.encodeProject(dirty),JSON.stringify(F.decodeProject(JSON.stringify(dirty)))]){
  const clean=JSON.parse(saved);
  assert.equal(clean.createdAt,'');
  assert.equal(saved.includes('private-000'),false);
  assert.equal(clean.background,uri(tile));assert.equal(clean.cover,uri(tile));
}
assert.deepEqual(F.pngBytes(uri(tagged)),tile);
// Fit by JS characters but exceed the 26 MiB UTF-8 limit with authored Chinese text.
const image=prefix+'A'.repeat(13*1024*1024-520);
const nearLimit={...project,background:image,cover:image,design:{title:'夜'.repeat(90),quote:'空'.repeat(240)}};
const characters=JSON.stringify({...nearLimit,design:C.normalize(nearLimit.design)}).length;
assert(characters<C.MAX_FILE&&characters+2*(90+240)>C.MAX_FILE);
assert.throws(()=>C.serialize(nearLimit),/过大/);
let count=0;
for(const template of ['quiet','lyric','sleeve'])for(const format of Object.keys(C.FORMATS))for(const position of ['left','center','right']){
  const raw={...project,design:{...project.design,format,template,position}};
  const restored=F.decodeProject('\uFEFF'+F.encodeProject(raw));
  assert.deepEqual(restored,C.project(raw));
  assert.deepEqual(F.decodeProject(F.encodeProject(restored)),restored);
  count++;
}
const ctx={measureText:text=>({width:Array.from(text).length})};
assert.deepEqual(C.wrap(ctx,'甲\r\n乙\r丙',3,3),['甲','乙','丙']);
assert.deepEqual(C.wrap(ctx,'a👩‍🚀bc',4,1),['a…']);
assert.deepEqual(C.wrap(ctx,'a👩‍🚀',2,2),['a…']);
assert.deepEqual(C.wrap(ctx,'ab\n',2,1),['ab']);
assert.equal(C.normalize({title:'甲'.repeat(89)+'🌇'}).title,'甲'.repeat(89));
assert.equal(C.normalize({title:'甲'.repeat(88)+'👩‍🚀'}).title,'甲'.repeat(88));
assert.equal(C.normalize({title:'甲'.repeat(88)+'🌇'}).title,'甲'.repeat(88)+'🌇');
assert.throws(()=>C.crop(0,30,720,1280,{}));
for(const [w,h] of Object.values(C.FORMATS))for(const [sw,sh] of [[1,1],[1920,949],[793,1900],[3000,101]])for(const pan of [0,100]){
  const rect=C.crop(sw,sh,w,h,{panX:pan,panY:pan});
  assert(rect.width>0&&rect.height>0&&rect.x>=0&&rect.y>=0);
  assert(rect.x+rect.width<=sw+1e-8&&rect.y+rect.height<=sh+1e-8);
}
const coverA={src:'A'},coverB={src:'B'},history=C.history({title:'甲'},4,coverA);
history.push({title:'甲'},'',1,coverB);
assert.equal(history.inspect().undo,1);
history.push({title:'乙'},'title',20);
history.push({title:'甲'},'title',40);
assert.equal(history.inspect().undo,1);
assert.equal(history.attachment(),coverB);
assert.equal(history.move(-1).title,'甲');assert.equal(history.attachment(),coverA);
history.move(1);assert.equal(history.attachment(),coverB);
history.move(-1);history.push({title:'丙'},'',50,null);
assert.equal(history.attachment(),null);assert.equal(history.inspect().redo,0);
assert.equal(history.move(-1).title,'甲');assert.equal(history.attachment(),coverA);
console.log('[PASS]',count,'portable design round trips, hidden metadata filtering, graphemes, crop bounds and undo with covers');
async function disk(){
  fs.mkdirSync(work,{recursive:true});
  const dir=fs.mkdtempSync(path.join(work,'files-'));
  const name=path.join(dir,'测试'),openName=name+'.rippleart';
  let selected=name,opened=openName;
  const transfer=F.createTransfers({documents:()=>dir,chooseSave:async()=>({filePath:selected}),chooseOpen:async()=>({filePaths:[opened]})});
  for(const [kind,data,ext] of [['project',project,'.rippleart'],['png',uri(tagged),'.png']]){
    selected=name;
    fs.writeFileSync(name+ext,'previous');
    const blocked=await transfer.save({kind,data});
    assert.equal(blocked.ok,false);assert.match(blocked.error,/已存在/);
    assert.equal(fs.readFileSync(name+ext,'utf8'),'previous');
    selected=name+ext;
    const before=fs.readdirSync(dir),rename=fs.promises.rename;
    for(const code of ['EPERM','EEXIST']){
      fs.promises.rename=async(from,to)=>{
        if(to===selected)throw Object.assign(Error('simulated busy destination'),{code});
        return rename(from,to);
      };
      try{assert.equal((await transfer.save({kind,data})).ok,false);}
      finally{fs.promises.rename=rename;}
      assert.equal(fs.readFileSync(selected,'utf8'),'previous');
      assert.deepEqual(fs.readdirSync(dir),before);
    }
    const writeFile=fs.promises.writeFile;
    fs.promises.writeFile=async(file,value,options)=>{
      await writeFile(file,value.slice(0,3),options);
      throw Object.assign(Error('simulated full disk'),{code:'ENOSPC'});
    };
    try{assert.equal((await transfer.save({kind,data})).ok,false);}
    finally{fs.promises.writeFile=writeFile;}
    assert.equal(fs.readFileSync(selected,'utf8'),'previous');
    assert.deepEqual(fs.readdirSync(dir),before);
    assert.equal((await transfer.save({kind,data})).ok,true);
  }
  assert.deepEqual(fs.readFileSync(name+'.png'),tile);
  opened=path.join(dir,'bad.rippleart');
  fs.writeFileSync(opened,JSON.stringify({...project,cover:uri(badCRC)}));
  const failed=await transfer.open();
  assert.equal(failed.ok,false);assert.equal(failed.project,undefined);assert.match(failed.error,/当前画面已保留/);
  opened=openName;
  assert.deepEqual((await transfer.open()).project,C.project(project));
  console.log('[PASS] Inferred extensions, failed renames and partial writes preserve existing files, explicit saves succeed, malformed cover fails then valid file reopens');
}
disk().catch(error=>{console.error(error);process.exitCode=1;});
