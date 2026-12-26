'use strict';
const assert=require('node:assert/strict'),C=require('../../../stage-catalog'),D=require('../../../stage-direction');
const Folio=require('../../../lyric-layout-stage'),Typography=require('../../../lyric-presentation');
const Engine=require('../../../listening-engine');
const tuning=require('../../../stage-tuning'),view=require('../../../stage-view-model');
const oldIds=`hanabi pixelport giltwood murmuration chronograph marquee lyric_book lyric_paper bound_book city_lights fogged_car rain_platform neon_alley
  folio_contact folio_arcade folio_cut folio_still folio_glow folio_steps folio_press folio_rail folio_voice folio_scatter folio_ensemble folio_loop folio_clock folio_paint folio_frames
  prism halo letterpress pv aurora spotlight duet wave scatter stairs dial kinetic orbit ribbon horizon dusk poem cinema panorama constellation chat`.split(/\s+/);
const newIds=['longtake','arena_live','glass_type','movable_type','darkroom','facade','piano_action','tide_reef','signal_valley','silk_veil'];
assert.equal(oldIds.length,49);
assert.deepEqual(C.stages.map(s=>s.id).sort(),[...oldIds,...newIds].sort());
const saved={stageTuning:{pv:{light:0,particles:1.4,camera:1.1}}};
assert.deepEqual(tuning.settings('pv',saved,{style:'pv',tuning:{camera:0}}),{light:0,particles:1.4,camera:0,motion:1});
assert.equal(tuning.settings('pv',saved,{style:'halo',tuning:{camera:0}}).camera,1.1);
assert.equal(tuning.normalize({light:Infinity,camera:5}).camera,1.5);
assert.deepEqual(tuning.fields('folio_still'),['motion']);
const packet=view.capture({generation:3,revision:7,style:'pv',track:{id:'secret',path:'secret',url:'secret',title:'曲名'},
  prefs:{songStages:{secret:1}},narrative:{fogPath:'secret'},visual:{device:'secret'},typography:{weight:600},
  lines:view.copy([{text:'唱词',t:4,origin:'secret',words:[{text:'唱词',startTime:4,endTime:4.5,path:'secret'}]}])});
assert.equal(JSON.stringify(packet).includes('secret'),false);
assert.equal(view.accepts(packet,{generation:3,revision:7,time:4}),true);
assert.equal(view.accepts(packet,{generation:2,revision:7,time:4}),false);
assert.equal(view.accepts(packet,{generation:3,revision:6,time:4}),false);
assert.deepEqual(view.segments([{t:0,text:'起'},{t:9,text:'落'}],()=> 'interlude').map(x=>x.label),['起','间奏','落']);
console.log('[PASS] 55 retained and 4 added stages, isolated tuning, private projection fields and stale clocks');
const ids=C.stages.map(s=>s.id);assert.equal(new Set(ids).size,ids.length);
const grouped=C.groups.filter(g=>g.id!=='all').flatMap(g=>C.list(g.id).map(s=>s.id));
assert.deepEqual([...grouped].sort(),[...ids].sort(),'Category filters preserve every existing stage exactly once');
assert.deepEqual(C.list('unknown'),[]);assert.equal(C.find('__proto__'),null);
assert.deepEqual(C.normalizePool(['folio_glow','removed','folio_glow','rain_platform']),['folio_glow','rain_platform']);
assert.deepEqual(C.normalizePool([]),[]);
assert.equal(C.drawFromPool(['folio_glow','rain_platform'],'folio_glow',()=>0),'rain_platform');
assert.equal(C.drawFromPool(['folio_glow'],'folio_glow',()=>0),'folio_glow');
assert.equal(C.drawFromPool([],'folio_glow',()=>0),null);
for(const stage of C.list('folio')){
 assert(Folio.has(stage.id));
 assert.equal(Folio.plan(stage.id,9,14).filter(row=>row.role==='current').length,1);
 assert.deepEqual(Folio.plan(stage.id,-1,14),[]);
 assert(Folio.plan(stage.id,13,14).every(row=>row.index<14));
}
assert.deepEqual(Folio.plan('folio_press',9,14).map(row=>row.index),[8,9,10,11,12,13]);
assert.equal(Folio.plan('folio_press',9,14)[0].headline,true);
assert.equal(Folio.defaultMotion('folio_glow'),'words');
assert.deepEqual(Typography.subtitleRows('triple',{current:'原文',next:'下句'}),['current','next']);
assert.deepEqual(Typography.subtitleRows('current-translation',{current:'原文',translation:'Translation',next:'下句'}),['current','translation']);
assert.deepEqual(Typography.subtitleRows('translation-current',{current:'原文',translation:'Translation'}),['translation','current']);
assert.deepEqual(Typography.subtitleRows('translation',{translation:' ',next:'即将演唱'},true),['next']);
assert.deepEqual(Typography.subtitleRows('translation',{next:'即将演唱'},false),[]);
assert.deepEqual(Typography.subtitleRows('off',{next:'即将演唱'},true),[]);
const three=Typography.resizeSubtitleSlots('current-reading',3);
assert.equal(three,'rows:current+romanization+translation');
assert.equal(Typography.setSubtitleSlot(three,0,'romanization'),'rows:romanization+next+translation');
assert.equal(Typography.setSubtitleSlot(three,1,'translation'),'rows:current+translation+romanization');
assert.equal(Typography.resizeSubtitleSlots(three,1),'rows:current');
assert.equal(Typography.customSubtitleRoles('rows:next+translation'),null);
assert.equal(Typography.customSubtitleRoles('rows:current+current'),null);
assert.equal(Typography.hasSceneSubtitleLayout('pairs'),false);
assert.deepEqual(Typography.subtitleRows(three,{current:'雨',romanization:'ame',translation:'Rain',next:'雪'},true),['current','romanization','translation']);
assert.deepEqual(Typography.subtitleRows(three,{current:'雨',translation:'Rain',next:'雪'},true),['current','next','translation']);
assert.deepEqual(Typography.subtitleRows('rows:current+romanization+next',{current:'雨',next:'雪'},true),['current','next']);
assert.deepEqual(Typography.subtitleRows('translation',{next:'雪'},true),['next']);
const original={original:'夜车停靠',translation:'The train stops',romanization:'yè chē tíng kào'};
const upcoming={original:'让灯再亮一会',translation:'Leave the light on',romanization:'ràng dēng zài liàng'};
const desktopProfile={count:2,large:'romanization',small:'original',nextLarge:'translation',nextSmall:'romanization'};
const groups=Typography.desktopGroups(desktopProfile,original,upcoming);
assert.equal(groups.current.primary.text,original.romanization);
assert.equal(groups.current.companion.text,original.original);
assert.equal(groups.next.primary.text,upcoming.translation);
assert.equal(groups.next.companion.text,upcoming.romanization);
const fallbackGroup=Typography.desktopGroups({count:1,large:'translation',small:'auto'},
  {original:'雨',romanization:'yǔ'},upcoming);
assert.equal(fallbackGroup.current.primary.role,'original','missing translation falls back to the original');
assert.equal(fallbackGroup.current.companion.role,'romanization');
assert.equal(fallbackGroup.next,null);
assert.equal(Typography.desktopGroups({small:'original'},original,upcoming).current.companion,null,'the same text appears once');
assert.equal(Typography.desktopGroups(desktopProfile,null,upcoming).current.primary,null);
const preview=Typography.desktopGroups(desktopProfile,null,upcoming,true);
assert.equal(preview.preview,true);
assert.equal(preview.current.primary.text,upcoming.romanization);
assert.equal(preview.next,null);
assert.deepEqual(Typography.desktopGroupProfile({count:99,large:'off',small:'invented'}),Typography.desktopGroupProfile());
const duet=[
 {t:1,text:' દૂર',words:[{endTime:2.4}]},
 {t:1,text:' distant ',words:[{endTime:3.2}]},
 {t:1,text:'distant',words:[{endTime:2.1}]},
 {t:1,text:'Is the light still on?',words:[{endTime:2.4}]},
 {t:8.5,text:'There it is!'},
 {t:8.57,text:'Look!'},
 {t:8.65,text:'There.'},
 {t:11,text:'The window wakes.'},
 {t:13,text:'Let the street stay quiet.'},
 {t:22,text:'One last step.'}
];
assert.equal(Engine.indexAt(duet,1),3);
assert.deepEqual(Engine.cuePeers(duet,3),[0,2]);
assert.deepEqual(Engine.cuePeers(duet,3,1),[2]);
assert.deepEqual(Engine.cuePeers(duet,4),[]);
assert.equal(Engine.cueTail(duet,3),duet[1],'rests wait for the last authored simultaneous line to end');
const chapters=Folio.chapters(duet);
assert.deepEqual(chapters,Folio.chapters(duet));
assert.equal(chapters[0],chapters[3],'simultaneous lyrics stay together at the chapter boundary');
assert.equal(chapters[4].chapter,0,'the later of the authored endings prevents an early timed break');
assert.equal(chapters[5].chapter,chapters[6].chapter,'rapid replies share one chapter');
assert.equal(chapters[7].opening,true);
assert.equal(chapters[7].before,6);
assert.equal(chapters[7].after,8);
assert.equal(Folio.chapters([{t:1,text:'one',words:[{endTime:2}]},{t:9,text:'two'}])[1].chapter,1,'an authored long gap opens a chapter');
const font=Typography.fontStack('"Ripple Paper Serif", "SimSun", serif');
assert(font.startsWith('"Ripple Paper Serif", "SimSun"')&&font.includes('"Yu Mincho"')&&font.endsWith(', serif'));
assert.equal(font.match(/SimSun/g).length,1);
const wordBoxes=[{width:140,height:56},{width:76,height:32},{width:109,height:38},{width:82,height:46}];
const positions=Folio.scatterPlacement(wordBoxes,510,220);
assert.equal(positions.length,wordBoxes.length);
assert.equal(positions.filter(p=>p.lead).length,1);
assert.deepEqual(positions,Folio.scatterPlacement(wordBoxes,510,220));
for(const [i,a] of positions.entries()){
 assert(a.x>=0&&a.y>=0&&a.x+a.width<=510&&a.y+a.height<=220);
 assert(positions.slice(i+1).every(b=>a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y));
}
assert.deepEqual(Folio.scatterPlacement(wordBoxes,72,90),[]);
const arc=Folio.arcPlacement([19,24,42,24,19],280,42);
assert(Math.abs(arc[2].angle)<1e-8);
assert(arc.every((point,i)=>!i||point.x>arc[i-1].x));
assert(arc[0].y>arc[2].y&&arc[4].y>arc[2].y);
assert.deepEqual(Folio.arcPlacement([240,240],280,42),[]);
const lineHeights=[26,40,84,43,22],wheel=Folio.clockPlacement(lineHeights,2,600,360);
assert.equal(wheel[2].y,0);
assert(wheel.every((point,i)=>!i||point.y-wheel[i-1].y>(lineHeights[i]+lineHeights[i-1])/2));
assert.deepEqual(Folio.clockPlacement(lineHeights,2,300,110),[]);
assert(Folio.paintFrame(0,0,2,false,'left').x<0);
assert(Folio.paintFrame(0,0,2,false,'stamp').scale>1);
assert.deepEqual(Folio.paintFrame(0,0,.08,false,'stamp'),Folio.paintFrame(0,0,2,true,'stamp'));
assert.equal(Folio.paintFrame(0,.14,.2,false,'stamp').alpha,1);
const lines=Array.from({length:100},(_,i)=>({t:i*.14,text:'原创时间轴歌词 '+i}));
for(const style of ['prism','halo','letterpress'])for(const [w,h]of [[600,330],[1400,650]])for(const shot of D.shots){
 for(const boundary of [.14,4.2,8.4]){
  const a=D.camera(lines,boundary-1e-7,w,h,style,.65,false,.65,shot),b=D.camera(lines,boundary+1e-7,w,h,style,.65,false,.65,shot);
  assert(Math.hypot(a.x-b.x,a.y-b.y)<.01,style+' '+shot+' retains continuity through dense lyrics');
  assert(Math.abs(a.scale-b.scale)<1e-4);
 }
 for(const t of [0,.21,5,12.7]){const p=D.camera(lines,t,w,h,style,.65,true,.65,shot);assert.equal(p.from,p.to);assert.equal(p.scale,1);assert(['x','y','angle'].every(k=>Number.isFinite(p[k])));}
}
console.log('[PASS] Stage library filters retain all stages, invalid IDs do not collide with prototypes, and new camera paths remain continuous with dense lyrics');
