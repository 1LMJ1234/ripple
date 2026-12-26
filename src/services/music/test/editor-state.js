'use strict';
const assert=require('node:assert/strict');
const sessions=require('../../../edit-session');
const catalog=require('../../../settings-catalog');
const type=require('../../../type-settings');
const visual=require('../../../visual-settings');
const sound=require('../../../sound-options');
const lab=require('../../../sound-lab-core');
const bar=require('../../../transport-layout');
const {workspaceBounds}=require('../../../ui-motion');

function storage(){
  const entries=new Map();
  return {getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,String(v))};
}

function routes(){
  const store=storage(),session=sessions.create(store);
  assert.equal(session.preferred,'inline');
  session.prefer('full');
  const inline={scope:'stage',route:'inline',detail:true,offset:112};
  session.handoff(inline);
  assert.equal(session.take(),inline);
  assert.equal(session.take(),null);
  assert.equal(sessions.create(store).preferred,'full');
  const all=catalog.available();
  assert.equal(new Set(all.map(x=>x.key)).size,all.length);
  assert.equal(new Set(all.map(x=>x.id)).size,all.length);
  for(const entry of all){
    assert.equal(catalog.resolve(entry.key),entry.id);
    assert.equal(catalog.resolve(entry.id),entry.id);
  }
  for(const group of Object.keys(catalog.sections)){
    const headings=catalog.groups(group,all,catalog.studioSearch.map(a=>a[0]));
    assert.ok(headings.length&&headings.length<=5,group);
  }
  assert.equal(catalog.resolve('interface:#privateListening'),'account:.privacy-shortcut-setting');
  assert.equal(catalog.resolve('audio:.advanced-audio-setting'),'playback:.advanced-audio-setting');
  assert.equal(catalog.resolve('tools:.storage-layout-setting'),'playback:.storage-layout-setting');
  assert.equal(catalog.resolve('interface:.lyric-layout-setting'),'listening:#studioSettings');
  assert.equal(catalog.resolve('listening:#studioSettings|拼贴氛围'),'listening:#spaceSettings');
  assert.equal(catalog.taskId('listening:#studioSettings','拼贴氛围'),'listening:#spaceSettings');
  assert.equal(catalog.taskId('listening:#studioSettings','舞台镜头'),'listening:#studioSettings|舞台镜头');
}
function editors(){
  const store=storage(),session=sessions.create(store);
  const read=(key,fallback)=>store.getItem(key)===null?fallback:+store.getItem(key);
  const state=visual.initial(store,read),log=[];
  const view=visual.create(state,store,session,(k,v)=>log.push([k,v]));
  const copies=[];
  const off=view.subscribe((k,v)=>copies.push([k,v]));
  view.set('material','liquid');
  for(const strength of [100,114,138,140])view.set('matStrength',strength,false);
  session.handoff({route:'full'});
  assert.equal(state.materialLevel,'deep');
  assert.equal(visual.initial(store,read).matStrength,140);
  assert.ok(session.undo());
  assert.deepEqual([state.material,state.matStrength,state.materialLevel],['liquid',100,'balanced']);
  assert.deepEqual(copies,log);
  off();
  view.set('musicGlow',137);
  assert.equal(+store.getItem('ripple-music-glow'),135);
  assert.notDeepEqual(copies,log);
  session.clear();
  const prefs={modeLyrics:{stage:{size:140},standard:{size:103}},commonType:{size:95}};
  const entry={local:{type:true,entrance:false},profile:'stage'};
  let screen=entry;
  const text=type.create({prefs,session,screen:()=>screen,commit:(k,v)=>{prefs[k]=v},refresh(){}});
  text.set('size',125,false,entry);
  screen={local:{type:true},profile:'standard'};
  text.set('size',117,true,entry);
  assert.equal(prefs.modeLyrics.stage.size,117);
  assert.equal(prefs.modeLyrics.standard.size,103);
  assert.ok(session.undo());
  assert.equal(prefs.modeLyrics.stage.size,140);
  assert.ok(!session.undo());
  text.set('appearance','fade',true,entry);
  assert.equal(prefs.globalAppearance,'fade');
  assert.equal(prefs.modeLyrics.stage.appearance,undefined);
  assert.ok(session.undo());
  assert.equal(prefs.globalAppearance,undefined);
  assert.equal(text.set('weight',123),false);
  const useStage=text.comparison(entry);
  screen={local:{type:true},profile:'standard'};
  assert.ok(useStage({font:'kai',weight:600,lineSpace:116,stroke:.8,letterSpace:8}));
  assert.deepEqual(prefs.modeLyrics.stage,{size:140,font:'kai',weight:600,lineSpace:116,stroke:.8,letterSpace:8});
  assert.equal(prefs.modeLyrics.standard.size,103);
  assert.equal(session.peek().key,'lyrics.stage.proof');
  prefs.modeLyrics.stage.size=117;
  assert.ok(session.undo());
  assert.deepEqual(prefs.modeLyrics.stage,{size:117},'one undo keeps unrelated edits');
  assert.equal(session.undo(),false);
  let family='modern';
  const shared=type.create({prefs,session,screen:()=>({local:{type:false}}),
    commit:(k,v)=>{prefs[k]=v},face:()=>family,writeFace:id=>{family=id}});
  const apply=shared.comparison();
  assert.equal(apply({}),false);
  prefs.lineSpace=104;
  apply({font:'wenkai',lineSpace:114,weight:700,stroke:9});
  assert.equal(family,'wenkai');
  assert.equal(prefs.lineSpace,114);
  assert.deepEqual(prefs.commonType,{size:95,weight:700,stroke:1.5});
  assert.ok(session.undo());
  assert.equal(family,'modern');assert.equal(prefs.lineSpace,104);
  assert.deepEqual(prefs.commonType,{size:95});
  assert.equal(session.undo(),false);
}
function scopeEdits(){
  const session=sessions.create(storage());
  const prefs={modeLyrics:{folio_rail:{size:119,appearance:'phrase'}},modeScopes:{stage:{entrance:false,type:true}},
    globalAppearance:'words',appearanceScope:'all'};
  let profile='folio_rail',writes=0;
  const editor=type.create({prefs,session,screen:()=>({profile,local:{type:true,entrance:false}}),
    commit:(key,value)=>{prefs[key]=value;writes++}});
  assert.ok(editor.scope('stage',profile,'entrance',true,{appearance:'stageGlass',size:90}));
  assert.equal(writes,1,'a local effect + scope change is a single persisted edit');
  assert.deepEqual(prefs.modeScopes.stage,{entrance:true,type:true});
  assert.deepEqual(prefs.modeLyrics.folio_rail,{size:119,appearance:'stageGlass'});
  assert.equal(prefs.globalAppearance,'words');
  prefs.modeLyrics.folio_rail.weight=700;
  profile='vinyl';
  assert.ok(session.undo());
  assert.deepEqual(prefs.modeScopes.stage,{entrance:false,type:true});
  assert.deepEqual(prefs.modeLyrics.folio_rail,{size:119,appearance:'phrase',weight:700});
  assert.equal(prefs.modeLyrics.vinyl,undefined);
  assert.equal(session.undo(),false);
  assert.ok(editor.scope('vinyl',profile,'type',true,{size:106,font:'modern',appearance:'fade'}));
  assert.deepEqual(prefs.modeLyrics.vinyl,{size:106,font:'modern'});
  assert.ok(editor.scope('vinyl',profile,'type',false));
  assert.deepEqual(prefs.modeLyrics.vinyl,{size:106,font:'modern'},'shared keeps edits for next time');
  assert.ok(session.undo());
  assert.equal(prefs.modeScopes.vinyl.type,true);
  assert.ok(session.undo());
  assert.equal(prefs.modeScopes.vinyl.type,undefined,'undo restores legacy inheritance');
  assert.equal(prefs.modeLyrics.vinyl?.font,undefined);
  assert.ok(editor.scope('stage','folio_rail','entrance',true,{appearance:'stageTide'}));
  prefs.modeLyrics.folio_rail.appearance='stageDust';
  assert.equal(session.undo(),false,'stale scope edits cannot overwrite a subsequent independent change');
  assert.equal(prefs.modeLyrics.folio_rail.appearance,'stageDust');
  assert.equal(editor.scope('stage','folio_rail','scene',true),false);
}
function devices(){
  const session=sessions.create(storage());
  let params={...lab.defaults,device:'headphones'},fx='off';
  const mix=new Map();
  const edit=sound.bind(session,{read:()=>params,update:patch=>{params={...params,...patch}},
    active:()=>fx,select:id=>{fx=id},mix:id=>mix.get(id)??1,blend:(id,n)=>mix.set(id,n)});
  edit.change('bass',24,'bass',null,false);
  edit.change('bass',56,'bass',null,true);
  assert.ok(!params.enabled);
  assert.ok(session.undo());assert.equal(params.bass,0);
  edit.toggle(true);assert.ok(params.enabled&&params.surround);
  assert.ok(session.undo());assert.ok(!params.enabled&&!params.surround);
  edit.change('bass',32,'bass',null,true);
  params={...params,device:'speakers',bass:32};
  assert.ok(!session.undo());assert.equal(params.bass,32);
  edit.change('bass',37,'bass',null,true);
  params.bass=70;
  assert.ok(!session.undo());assert.equal(params.bass,70);
  const ids=sound.groups.flatMap(([,rows])=>rows.map(r=>r[0]));
  assert.equal(new Set(ids).size,17);
  assert.equal(sound.normalize('__proto__'),'off');
  for(const id of ids){
    const result=sound.describe({...params,surround:true,enabled:true},id,.7);
    assert.equal(result.paused,!!lab.legacyProfiles[id]||['bath','dream'].includes(id));
    assert.equal(result.adjustable,!lab.legacyProfiles[id]);
  }
  edit.choose('vocal');edit.strength(31,true);
  assert.equal(mix.get('vocal'),.31);
  edit.choose('cinema');edit.strength(37,true);
  assert.equal(mix.has('cinema'),false);
  assert.ok(session.undo());assert.equal(fx,'vocal');
  assert.ok(session.undo());assert.equal(mix.get('vocal'),1);
}
function controls(){
  const original=bar.normalize({left:['previous','volumeGroup','volumeGroup','play','legacy'],right:['volumeGroup','next']});
  const order=bar.move(original,'likeButton','right',0);
  assert.equal(order.right[0],'likeButton');
  assert.ok(!original.right.includes('likeButton'));
  const all=Object.keys(bar.names).sort();
  for(const w of [450,748,850,969,970,1160,2480]){
    for(const count of [false,true])for(const density of ['comfortable','compact']){
      const {left,right,more,unit,gap}=bar.fit(order,w,48,count,density);
      assert.ok(unit>=36);
      if(density==='compact')assert.ok(gap<bar.fit(order,w,48,count).gap);
      assert.deepEqual([...left,...right,...more].sort(),all);
      assert.ok(left.includes('previous')&&right.includes('next'));
    }
  }
}
function transitions(){
  const cases=[
    [{left:873,top:99,width:502,height:645},{left:100,top:44,width:1280,height:797}],
    [{left:22,top:78,width:387,height:518},{left:794,top:37,width:490,height:630}],
    [{left:16,top:63.5,width:360.25,height:412.75},{left:23.75,top:44,width:770,height:553}],
    [{left:479,top:68,width:550,height:696},{left:277,top:83,width:438,height:531}]
  ];
  for(const [a,b] of cases){
    const {left,right,top,bottom,dx,dy}=workspaceBounds(a,b);
    assert.ok([left,right,top,bottom].every(n=>n>=0));
    const w=b.width-left-right,h=b.height-top-bottom;
    assert.equal(w,Math.min(a.width,b.width));
    assert.equal(h,Math.min(a.height,b.height));
    assert.equal(b.left+left+dx+w/2,a.left+a.width/2);
    assert.equal(b.top+top+dy+h/2,a.top+a.height/2);
  }
}
module.exports=function editorState(){
  routes();editors();scopeEdits();devices();controls();transitions();
  console.log('[PASS] settings routes, shared edits, scoped undo and transport choices');
};
if(require.main===module)module.exports();
