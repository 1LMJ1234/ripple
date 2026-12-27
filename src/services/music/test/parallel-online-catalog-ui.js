'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const {test}=require('node:test');
const C=require('../../../source-catalog');
const M=require('../../../music-search-core');

const result=(platform,extra={})=>({
  platform,id:'1',title:'测试曲',duration:180,qualities:['standard','high','lossless'],...extra
});

test('catalogue stays explicit and duration evidence wins over formats',()=>{
  assert.deepEqual(C.mixed,['netease','qq','kugou']);
  assert.deepEqual(C.openMusic,['audius','openverse','commons','archive']);
  assert.equal(Object.keys(C.sources).length,16);
  assert.equal(Object.keys(C.portals).length,4);
  const item=result('qq');
  assert.equal(M.access(item),'pending');
  assert.equal(M.access(item,{},{duration:180}),'full');
  assert.equal(M.access(item,{},{duration:30}),'clip');
  assert.equal(M.access(item,{},{duration:150}),'uncertain');
  assert.equal(M.access(item,{},{failed:true,code:'VIP_REQUIRED'}),'restricted');
  assert.equal(M.access(result('radio',{live:true})),null);
  assert.equal(M.access(result('audius')),'catalog');
  assert.equal(M.access(result('qq',{preview:true})),'clip');
  assert.equal(C.searchHint(result('qq',{preview:true}),{logged:true}),'');
  assert.equal(C.searchHint(result('netease'),{logged:true}),'');
  assert.equal(C.searchHint(result('qq',{qualities:['unrecognized']})),'');
  assert.equal(C.searchHint(result('qq')),'曲库最高无损');
});

test('saved sessions and stale row hints track each platform independently',()=>{
  const item=result('kugou');
  assert.equal(C.searchHint(item,{}),'登录后播放');
  assert.equal(C.searchHint(item,{credentialPresent:true,portalOnly:true}),'授权未确认');
  assert.equal(C.searchHint(item,{credentialPresent:true,needsLogin:true}),'需重新登录');
  assert.equal(C.searchHint(item,{logged:true}),'最高无损');
  const nodes=[0,1,2].map(index=>({
    textContent:'旧提示',closest:()=>({dataset:{online:String(index)}})
  }));
  const list={querySelectorAll:()=>nodes},rows=[result('qq'),item];
  C.refreshHints('kugou',{logged:true},list,rows);
  assert.deepEqual(nodes.map(n=>n.textContent),['旧提示',' · 最高无损','旧提示']);
  C.refreshHints('kugou',{credentialPresent:true,verificationUnavailable:true},list,rows);
  assert.equal(nodes[1].textContent,' · 授权未确认');
  C.refreshHints('kugou',{},list,rows);
  assert.equal(nodes[1].textContent,' · 登录后播放');
  C.refreshHints('kugou',{logged:true},list,[rows[0],result('kugou',{preview:true})]);
  assert.equal(nodes[1].textContent,'');
});

test('empty copy distinguishes searches, subscriptions, private browsing and radio',()=>{
  for(const platform of [...Object.keys(C.sources),'mix','__proto__']){
    for(const hasQuery of [true,false]) {
      const text=C.emptyHint(platform,hasQuery);
      assert.ok(typeof text==='string'&&text.length>4&&!/[<>]/.test(text));
    }
  }
  assert.match(C.emptyHint('radio'),/电台.*城市/);
  assert.match(C.emptyHint('podcast'),/单集/);
  assert.match(C.emptyHint('feeds'),/单集.*切换订阅/);
  assert.doesNotMatch(C.emptyHint('feeds',false),/关键词/);
  assert.match(C.emptyHint('direct'),/名称/);
  assert.match(C.emptyHint('webdav',false),/目录/);
  assert.match(C.emptyHint('jellyfin'),/曲库/);
  assert.match(C.emptyHint('archive'),/录音/);
  assert.match(C.emptyHint('studio'),/原声/);
});

function discovery(){
  let time=500,allowed=true,observer;
  const handlers={},state={playing:false,intensity:80};
  const box={addEventListener(name,fn){handlers[name]=fn;}};
  const scene={},ctx={clearRect(){},setTransform(){},beginPath(){},ellipse(){},stroke(){},fillRect(){},
    createRadialGradient(){return {addColorStop(){}};}};
  const canvas={getContext:()=>ctx,parentElement:{contains:node=>node===scene},
    getBoundingClientRect:()=>({left:100,top:30,width:310,height:105})};
  const env={window:{},state,devicePixelRatio:1.5,audio:{paused:false},SoundLab:{visual:()=>({})},
    motionAllowed:()=>allowed,performance:{now:()=>time},document:{addEventListener(){}},
    IntersectionObserver:class{constructor(fn){observer=fn;}observe(){}unobserve(){}disconnect(){}}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../../../source-light'),'utf8'),env);
  const light=env.window.SourceLight;
  light.init(box);
  light.resize(canvas,310,105,193.75,.39);
  return {light,state,canvas,
    move:(target=scene,clientX=230)=>handlers.pointermove({type:'pointermove',target,clientX,clientY:125}),
    tick:(n=1,visible=true)=>{for(let i=0;i<n;i++)light.frame(time+=40,visible);},
    leave:()=>handlers.pointerleave({}),motion:value=>{allowed=value;},
    intersect:value=>observer([{target:canvas,isIntersecting:value,intersectionRatio:Number(value)}])
  };
}

test('moving from the original strip to a sibling releases the paused canvas',()=>{
  const {light,move,tick}=discovery();
  move();tick(5);
  assert.ok(light.inspect().painted&&light.inspect().waves);
  move({});tick(60);
  assert.equal(light.inspect().painted,false);
  const idle=light.inspect().count;
  tick(10);
  assert.equal(light.inspect().count,idle);
  move(undefined,500);tick();
  assert.equal(light.inspect().waves,0);
});
test('a tab change before the first frame drops touch residue',()=>{
  const {light,move,leave,tick,motion}=discovery();
  move();leave();tick(1,false);
  assert.equal(light.inspect().waves,0);
  tick();assert.equal(light.inspect().painted,false);
  move();tick();motion(false);tick();
  assert.equal(light.inspect().waves,0);
  assert.equal(light.inspect().painted,false);
});
test('offscreen originals stop painting even during playback and resume on return',()=>{
  const {light,state,intersect,tick}=discovery();
  state.playing=true;tick(4);
  assert.ok(light.inspect().painted);
  intersect(false);tick(10);
  const idle=light.inspect().count;
  tick(10);assert.equal(light.inspect().count,idle);
  assert.equal(light.inspect().painted,false);
  intersect(true);tick();
  assert.ok(light.inspect().painted&&light.inspect().count>idle);
});
