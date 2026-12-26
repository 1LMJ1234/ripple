'use strict';
const assert=require('node:assert/strict'),C=require('../../../smart-playlist-core');
// UI favorites are stored by id. An old imported track.liked value must not
// override an explicit unlike. Keep the metadata fallback for standalone use.
const catalog=[{id:'a',liked:true},{id:'b',liked:false},{id:'c'}],hearts={match:{liked:true}};
assert.deepEqual(C.select(catalog,hearts),[catalog[0]]);
assert.deepEqual(C.select(catalog,hearts,new Set(['b','c'])),[catalog[1],catalog[2]]);
assert.deepEqual(C.select(catalog,hearts,new Set()),[]);
assert.deepEqual(C.select(catalog,{...hearts,limit:1},new Set(['c']))[0],catalog[2]);
// normalizeRules: null / non-array input
assert.deepEqual(C.normalizeRules(null),[]);
assert.deepEqual(C.normalizeRules('x'),[]);
assert.deepEqual(C.normalizeRules([null,42,{},{id:''},{id:'   '},{id:'x'.repeat(61)},{id:'ok'}]),[{id:'ok',name:'未命名歌单',match:{text:'',artist:'',genre:'',liked:false,sources:[]},limit:100}]);
// normalizeRules: hard cap of 20 rules, deterministic order
const many=Array.from({length:30},(_,i)=>({id:'r'+i,name:' 歌单 '+i }));
const norm=C.normalizeRules(many);
assert.equal(norm.length,20);
assert.equal(norm[0].id,'r0');assert.equal(norm[19].id,'r19');assert.equal(norm[19].name,'歌单 19');
// normalizeRules: name trimming + 40 cap, limit validation and defaults
const named=C.normalizeRules([{id:'a',name:'  '+('好'.repeat(50))+'  '},{id:'b',name:' 两侧空格 ',limit:501},{id:'c',limit:12.5}]);
assert.equal(named[0].name,'好'.repeat(40));assert.equal(named[0].limit,100);
assert.equal(named[1].name,'两侧空格');assert.equal(named[1].limit,100);
assert.equal(named[2].name,'未命名歌单');assert.equal(named[2].limit,100);
// normalizeRules: match fields sanitized (text/artist/genre trim + 80 cap, liked boolean, sources subset)
const m=C.normalizeRules([{id:'m',name:'M',match:{text:'  流行  ',artist:['坏'],genre:null,liked:'yes',sources:['netease','qq','bogus','local','netease',7]}}])[0].match;
assert.equal(m.text,'流行');assert.equal(m.artist,'');assert.equal(m.genre,'');assert.equal(m.liked,false);
assert.deepEqual(m.sources,['netease','qq','local']);
const long=C.normalizeRules([{id:'L',match:{text:'a'.repeat(90)}}])[0].match;
assert.equal(long.text,'a'.repeat(80));
// matches: empty conditions match every object track; non-object track never matches
const all={id:'all',match:{text:'',artist:'',genre:'',liked:false,sources:[]},limit:100};
const anyTrack={id:'t',title:'夜航',artist:'Ripple 乐队',album:'海',genre:'Pop',liked:false,source:'netease',path:'C:/m.flac'};
assert(C.matches(anyTrack,all));
for(const bad of [null,undefined,42,'track',[]])assert(!C.matches(bad,all));
// matches: text hits title or album, case-insensitive, trimmed, substring containment
assert(C.matches(anyTrack,{match:{text:'夜航'}}));
assert(C.matches(anyTrack,{match:{text:'  NIGHT '}})===false);
assert(C.matches({title:'Night Flight',album:'海'},{match:{text:'flight'}}));
assert(C.matches({title:'x',album:'Midnight'},{match:{text:' night '}}));
assert(!C.matches({title:'Night',album:'x'},{match:{text:'nightfall'}}));
assert(!C.matches({title:'夜航'},{match:{text:'missing'}}));
// matches: artist field only
assert(C.matches(anyTrack,{match:{artist:'ripple'}}));
assert(!C.matches(anyTrack,{match:{artist:'海'}}));
// matches: genre as string and as array, case-insensitive per item
assert(C.matches(anyTrack,{match:{genre:'pop'}}));
assert(C.matches({genre:['Rock','Jazz Fusion']},{match:{genre:' jazz '}}));
assert(!C.matches({genre:['Rock','Jazz Fusion']},{match:{genre:'pop'}}));
assert(!C.matches({genre:undefined},{match:{genre:'pop'}}));
// matches: liked condition
assert(C.matches({liked:true},{match:{liked:true}}));
assert(!C.matches({liked:false},{match:{liked:true}}));
assert(C.matches({liked:false},{match:{liked:false}}),'liked:false is treated as no condition');
// matches: sources condition, local归类 for undefined / 'local' / unknown sources
const local={match:{sources:['local']}};
assert(C.matches({source:'local'},local));
assert(C.matches({source:undefined},local));
assert(C.matches({},local));
assert(!C.matches({source:'netease'},local));
const online={match:{sources:['netease','qq']}};
assert(C.matches({source:'netease'},online));
assert(C.matches({source:'qq'},online));
assert(!C.matches({source:undefined},online));
assert(!C.matches({source:'kugou'},online));
// matches: all conditions combine with AND
const strict={match:{text:'海',artist:'ripple',genre:'pop',liked:true,sources:['netease']}};
assert(!C.matches(anyTrack,strict),'liked:false fails the combined rule');
const liked={...anyTrack,liked:true};
assert(C.matches(liked,strict));
assert(!C.matches({...anyTrack,genre:'Rock'},strict));
assert(!C.matches({...anyTrack,source:'kugou'},strict));
// select: preserves input order, applies limit cap, non-array input
const lib=[
 {id:'1',title:'夜航',artist:'A',genre:'Pop',liked:true,source:'netease'},
 {id:'2',title:'海风',artist:'B',genre:'rock',liked:false,source:'local'},
 {id:'3',title:'夜航（Live）',artist:'A2',genre:['Pop','Live'],liked:true,source:undefined},
 {id:'4',title:'别的',artist:'C',genre:'Jazz',liked:true,source:'qq'},
 {id:'5',title:'夜航 X',artist:'D',genre:'pop',liked:true,source:'kugou'}
];
assert.deepEqual(C.select(lib,{match:{text:'夜航'},limit:500}).map(t=>t.id),['1','3','5']);
assert.deepEqual(C.select(lib,{match:{liked:true,genre:'pop'},limit:2}).map(t=>t.id),['1','3']);
assert.deepEqual(C.select(lib,{match:{},limit:100}).map(t=>t.id),['1','2','3','4','5']);
assert.deepEqual(C.select(lib,{match:{sources:['local']},limit:100}).map(t=>t.id),['2','3']);
assert.deepEqual(C.select('nope',{match:{}}),[]);
assert.deepEqual(C.select(null,{match:{}}),[]);
assert.deepEqual(C.select(lib,undefined).map(t=>t.id),['1','2','3','4','5']);
// select: invalid limit falls back to default 100
const big=Array.from({length:150},(_,i)=>({id:String(i),title:'T'+i}));
assert.equal(C.select(big,{match:{},limit:-1}).length,100);
// select: does not mutate input tracks and rules
const track={id:'9',title:'夜航',liked:true,source:'netease',genre:'pop'};
const rule={id:'r',match:{text:' 夜航 ',liked:true,sources:['netease']},limit:10};
assert.deepEqual(C.select([track],rule),[track]);
assert.equal(rule.match.text,' 夜航 ');
assert.equal(C.select([track],rule).length,1);
console.log('Smart playlist: normalizeRules sanitization, match semantics and ordered bounded select passed');
