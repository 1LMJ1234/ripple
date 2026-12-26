'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Element {
  constructor(){this.children=[];this.listeners={};this.dataset={};this.style={};this.hidden=false;this.textContent='';this.classes=new Set();this.classList={contains:x=>this.classes.has(x),remove:(...xs)=>xs.forEach(x=>this.classes.delete(x)),toggle:(x,on)=>on?this.classes.add(x):this.classes.delete(x)};}
  addEventListener(name,fn){(this.listeners[name]||=[]).push(fn);}setAttribute(k,v){(this.attributes??={})[k]=String(v);}getAttribute(k){return this.attributes?.[k]??null;}append(n){this.children.push(n);}replaceChildren(...ns){this.children=ns;}querySelector(){return new Element();}querySelectorAll(){return this.children;}getAnimations(){return [];}remove(){}
  fire(name,event={type:name,target:this,currentTarget:this,detail:0}){return this.listeners[name]?.[0]?.(event);}
}
async function main(){
  const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Element());return nodes.get(id);},responses=[],cacheReads=[],cacheWrites=[];
  const context={console,Set,Map,Math,String,Number,JSON,Array,btoa:s=>Buffer.from(s).toString('base64'),setTimeout,clearTimeout,navigator:{onLine:true},
    state:{tracks:[],current:-1,playQueue:[],liked:new Set(),comfortMotion:true,mine:{qq:{generation:1,uin:'A',playlists:[{id:'same',name:'A private',count:1}]}}},
    document:{hidden:false,body:{classList:{contains:()=>false}},querySelectorAll:()=>[],createElement:()=>new Element(),addEventListener(){}},
    $:get,escapeHtml:s=>String(s),PLATFORM_LABELS:{qq:'QQ'},audio:{paused:true,addEventListener(){}},cacheEpoch:()=>1,
    runScopedCacheMutation:(_scope,_epoch,fn)=>Promise.resolve(fn()),persistLibrary(){},queuedTrackFromOnline:item=>({...item,id:item.platform+':'+item.id}),
    ripple:{playlistTracks:()=>new Promise(r=>responses.push(r)),netTaskCancel:()=>Promise.resolve(),cacheGet:async(_scope,key)=>{cacheReads.push(key);return key==='playlist:qq:same'?{result:{tracks:[{id:'old-A-secret'}]}}:null;},cacheSet:async(_scope,key,value)=>cacheWrites.push({key,value})},
    matchMedia:()=>({matches:false})};
  context.window=context;context.appendTrackRecord=t=>{context.state.tracks.push(t);return context.state.tracks.length-1;};
  vm.createContext(context);vm.runInContext(fs.readFileSync(require.resolve('../../../record-room.js'),'utf8'),context);
  const {artwork}=context.RecordArt;
  const entry={id:'test-1',title:'夜曲'},cover=artwork(entry);
  assert(cover.startsWith('data:image/svg+xml;base64,'));
  assert.equal(artwork({...entry,queueEntryId:'another'}),cover,'Copies of a song share a sleeve');
  assert.equal(artwork({...entry,coverUrl:'file:///album.jpg'}),'file:///album.jpg','Embedded artwork always wins');
  assert.equal(entry.coverUrl,undefined,'A generated image stays out of the media library');
  const untrusted=artwork({title:'<script>not artwork</script>'});
  assert(!Buffer.from(untrusted.split(',')[1],'base64').toString().includes('<script>'));
  const series=Array.from({length:180},(_,i)=>artwork({id:'album-'+i}));
  assert(new Set(series).size>170,'Different songs can be told apart on a dense wall');
  assert.equal(artwork(entry),cover,'A sleeve is stable after cache eviction');
  context.RecordRoom.init(get('#vinylRoom'));context.RecordRoom.refresh();get('#rackFilter').fire('change',{target:{value:'playlists'}});
  const remote=()=>get('#recordShelf').children.find(e=>e.dataset.record?.startsWith('remote:'));
  const a=remote().fire('click');assert.equal(responses.length,1);
  context.state.mine.qq={generation:2,uin:'B',playlists:[{id:'same',name:'B private',count:1}]};context.RecordRoom.refresh();const b=remote().fire('click');
  responses[1]({tracks:[{id:'B-only',title:'B private track',artist:'B'}]});await b;
  responses[0]({tracks:[{id:'A-only',title:'A private track',artist:'A'}]});await a;
  assert.equal(context.state.tracks.length,1);assert.equal(context.state.tracks[0].id,'qq:B-only');assert(context.RecordRoom.inspect().picked.includes(':B:'));assert.equal(cacheWrites.length,1);assert.equal(cacheWrites[0].key,'rack:qq:B:same');
  context.state.mine.qq={generation:3,uin:'C',playlists:[{id:'same',name:'C private',count:1}]};context.navigator.onLine=false;context.RecordRoom.refresh();await remote().fire('click');
  assert.deepEqual(cacheReads,['rack:qq:C:same']);assert.equal(context.state.tracks.length,1);assert.match(get('#rackStatus').textContent,/没有本机快照/);
  context.navigator.onLine=true;const leaving=remote().fire('click');context.RecordRoom.leave();responses[2]({tracks:[{id:'C-late',title:'Late hidden reply'}]});await leaving;
  assert.equal(context.state.tracks.length,1);assert.equal(context.RecordRoom.inspect().pendingTimers,0);
  // A title can find the whole record. Keep existing queue entries and reject
  // an insert atomically if all eligible tracks will not fit.
  const first={id:'first',title:'遇见',artist:'歌手',album:'唱片'},second={...first,id:'second',title:'夜雨１２'},third={...first,id:'third',sourceUnavailable:true};
  context.state.tracks=[first,second,third];context.state.current=0;
  const slot={trackId:'first',queueEntryId:'old'};
  context.state.playQueue=[slot];context.MAX_PLAY_QUEUE_TRACKS=1;
  context.replacePlayQueue=items=>{context.state.playQueue=items;};
  get('#rackFilter').fire('change',{target:{value:'albums'}});
  get('#rackSearch').fire('input',{target:{value:'歌手  夜雨12'}});
  assert.equal(get('#recordShelf').children.length,1);
  await get('#recordShelf').children[0].fire('click');
  assert(get('#recordTracks').children[1].classes.has('rack-match'));
  get('#recordNext').fire('click');
  assert.equal(context.state.playQueue.length,1);assert.equal(context.state.playQueue[0],slot);
  assert.match(get('#pickedStatus').textContent,/剩余位置不够/);
  context.MAX_PLAY_QUEUE_TRACKS=2;get('#recordNext').fire('click');
  assert.equal(context.state.playQueue.length,2);assert.equal(context.state.playQueue[0],'second');
  assert.equal(context.state.playQueue[1],slot);assert.equal(context.state.current,0);
  assert.match(get('#rackStatus').textContent,/1 首排在待播队列开头/);
  console.log('[PASS] Record rack ignores late account and hidden-view replies; private snapshots are scoped to the verified account identity');
}
module.exports=main;
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1;});
