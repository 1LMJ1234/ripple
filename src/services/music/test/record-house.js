'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {layout,needle,progressForPoint,C,P,L}=require('../../../record-geometry');
const {migrateTrack,migratePreferences}=require('../../../source-migration');
const {scopedCookies,pickCookie}=require('../credential-cookies');
const {createQQProvider}=require('../qq');
const {createKugouProvider}=require('../kugou');
const {createMusicService}=require('..');
const {createAuthSessionManager}=require('../../auth-session');
const {EventEmitter}=require('node:events');
const os=require('node:os'),path=require('node:path');
const tick=()=>new Promise(r=>setImmediate(r));
async function main(){
  for(const count of [0,1,2,4,31,5000])for(const expanded of [-1,0,count-1]){
    const cells=layout(count,expanded);assert.equal(cells.length,count);assert.deepEqual(layout(count,expanded),cells);
    const blocks=new Map();for(const c of cells){assert(Number.isFinite(c.x)&&Number.isFinite(c.y)&&c.width>0&&c.height>0);if(!blocks.has(c.block))blocks.set(c.block,[]);blocks.get(c.block).push(c);}
    for(const block of blocks.values())for(let a=0;a<block.length;a++)for(let b=a+1;b<block.length;b++){const p=block[a],q=block[b];assert(p.x+p.width<=q.x||q.x+q.width<=p.x||p.y+p.height<=q.y||q.y+q.height<=p.y);}
  }
  for(let i=0;i<=1000;i++){const p=i/1000,q=needle(p);assert(Math.abs(Math.hypot(q.x-P.x,q.y-P.y)-L)<1e-8);assert(Math.abs(Math.hypot(q.x-C.x,q.y-C.y)-q.radius)<1e-8);assert(Math.abs(progressForPoint(q.x,q.y)-p)<1e-7);}
  console.log('[PASS] 5000-entry deterministic non-overlapping blocks and 1001 mechanically constrained needle round trips');
  const old={id:'q:1',source:'qishui',title:'old',url:'https://removed.invalid/file',coverUrl:'file:///cover.png'};
  const unavailable=migrateTrack(old);assert.equal(unavailable.sourceUnavailable,true);assert.equal(unavailable.url,'');assert.deepEqual(migrateTrack(unavailable),unavailable);assert.equal(old.url,'https://removed.invalid/file');
  const local=migrateTrack({...old,path:'C:\\Music\\a #2.wav'});assert.equal(local.sourceUnavailable,false);assert.equal(local.url,'file:///C:/Music/a%20%232.wav');assert.equal(local.coverUrl,old.coverUrl);
  const values=new Map([['ripple-online-source','qishui'],['ripple-mine-cache',JSON.stringify({qishui:{logged:true},qq:{logged:true}})],['ripple-play-queue','["q:1"]']]);
  const storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};migratePreferences(storage);migratePreferences(storage);assert.equal(values.get('ripple-online-source'),'all');assert.equal(JSON.parse(values.get('ripple-mine-cache')).qq.logged,true);assert.equal(values.get('ripple-play-queue'),'["q:1"]');
  console.log('[PASS] Removed-source migration is idempotent and preserves records, files, artwork, queue and other accounts');
  const cookies=[{name:'uin',value:'expired',domain:'.qq.com',expirationDate:1},{name:'uin',value:'foreign',domain:'.evilqq.com'},{name:'uin',value:'wide',domain:'.qq.com'},{name:'uin',value:'narrow',domain:'y.qq.com',hostOnly:true},{name:'uin',value:'wrong-path',domain:'y.qq.com',path:'/private'}];
  const scoped=scopedCookies(cookies,'https://y.qq.com/');assert.equal(pickCookie(scoped,['uin']).value,'narrow');assert.deepEqual(scopedCookies([...cookies].reverse(),'https://y.qq.com/'),scoped);
  const qqCookies=[{name:'uin',value:'o123456',domain:'.qq.com'},{name:'p_skey',value:'key',domain:'.qq.com'},{name:'qqmusic_key',value:'music-key',domain:'.qq.com'}];
  const provider=createQQProvider({getCookies:async()=>qqCookies,http:{fetchJson:async()=>({code:0,music_key:'renewed',musicuin:'123456'}),request:async()=>new Response(JSON.stringify({code:0,req_0:{code:500},req_1:{code:0,data:{map_userinfo:{123456:{nick:'Nonmember'}}}}}),{status:200})}});
  const status=await provider.authStatus();assert.equal(status.logged,true);assert.equal(status.vip,false);assert.equal(status.vipUnavailable,true);assert.equal(status.needsLogin,false);
  const kugou=createKugouProvider({getCookies:async()=>[{name:'userid',value:'123',domain:'.kugou.com'},{name:'token',value:'key',domain:'.kugou.com'}],http:{}});const mine=await kugou.myPlaylists();assert.equal(mine.logged,false);assert.equal(mine.credentialPresent,true);assert.equal(mine.verificationUnavailable,true);assert.match(mine.message,/暂无法验证/);
  console.log('[PASS] Cookie scope and identity are independent of array order; QQ nonmember identity succeeds without VIP; Kugou preserves unverified session in playlists');
  const renderer=fs.readFileSync(require.resolve('../../../renderer.js'),'utf8');
  let replies=[];const cached=new Map();
  const context={state:{mine:{loaded:false,loading:false},authFlow:{statuses:{}}},navigator:{onLine:true},window:{ripple:{myPlaylists:()=>new Promise(r=>replies.push(r))}},localStorage:{getItem:k=>cached.get(k),setItem:(k,v)=>cached.set(k,v)},MINE_IDS:{qq:'Qq',netease:'Netease',kugou:'Kugou'},mineRequestGeneration:0,renderMinePlatform:()=>{},updatePersonalDock:()=>{},updateAccountRow:(p,i)=>context.state.authFlow.statuses[p]=i,toast:()=>{},AUTH_PLATFORM_LABELS:{qq:'QQ'},$:(selector)=>({textContent:'',classList:{contains:()=>false}})};
  const released=[];
  context.PlaylistWorkspace={accountLeft:platform=>released.push(platform)};
  context.streamPreflight={platform:'qq'};context.cancelStreamPreflight=()=>{context.streamPreflight=null;};
  vm.createContext(context);vm.runInContext(renderer.slice(renderer.indexOf('function cloudPlaylistsVisible('),renderer.indexOf('function renderMinePlatform(')),context);vm.runInContext(renderer.slice(renderer.indexOf('function handleAuthChanged('),renderer.indexOf('async function checkPlatformLogin(')),context);
  const a=context.loadMyPlaylists(true);await tick();context.handleAuthChanged({platform:'qq',generation:1,logged:true,uin:'B'});assert.equal(context.streamPreflight,null);const b=context.loadMyPlaylists(true);await tick();
  replies[1]({qq:{logged:true,uin:'B',playlists:[{id:'B-list'}]}});await b;replies[0]({qq:{logged:true,uin:'A',playlists:[{id:'A-list'}]}});await a;assert.equal(context.state.mine.qq.uin,'B');assert.equal(context.state.mine.qq.playlists[0].id,'B-list');
  context.handleAuthChanged({platform:'qq',generation:2,logged:false,sessionReady:false});assert.equal(context.state.mine.qq.playlists.length,0);assert(!JSON.parse(cached.get('ripple-mine-cache')).qq);
  assert.deepEqual(released,['qq','qq'],'identity change and logout both release the prior detail');
  console.log('[PASS] Late A playlists cannot overwrite B; logout removes only this account cache');
  const service=createMusicService({cacheDir:fs.mkdtempSync(path.join(os.tmpdir(),'ripple-removed-source-')),getCookies:async()=>[],fileUrlFor:f=>f,fetchImpl:async()=>{throw Error('No network expected');}});
  const rejected=await service.search({query:'old link',source:'qishui'});assert.match(rejected.error,/来源已移除/);assert.equal(service.providers.qishui,undefined);assert.equal((await service.authStatus('qishui')).logged,false);service.disposeCaches();
  const cookieEvents=new EventEmitter();
  class LoginWindow extends EventEmitter {
    constructor(){super();this.dead=false;this.webContents=new EventEmitter();Object.assign(this.webContents,{setUserAgent(){},setWindowOpenHandler(){},getURL:()=>'',session:{}});}
    isDestroyed(){return this.dead;}isMinimized(){return false;}restore(){}show(){}focus(){}setTitle(){}loadURL(){return Promise.resolve();}close(){this.dead=true;this.emit('closed');}
  }
  const ses={cookies:cookieEvents,setUserAgent(){},setPermissionRequestHandler(){},flushStorageData(){}};
  let resolveVerification;const verification=new Promise(r=>resolveVerification=r);
  const manager=createAuthSessionManager({session:{fromPartition:()=>ses},BrowserWindow:LoginWindow,configs:{qq:{name:'QQ',partition:'persist:test',url:'https://y.qq.com/',hosts:['qq.com'],authCookies:['qm_keyst','uin']}},getUserAgent:()=>'',getAuthStatus:()=>verification,isInternalCookieChange:(_p,c)=>c.name==='qm_keyst'&&c.value==='internal-renewal'});
  await manager.start('qq');const pending=manager.verify('qq');await tick();cookieEvents.emit('changed',{}, {name:'qm_keyst',value:'internal-renewal'});assert.equal((await manager.start('qq')).generation,0);
  cookieEvents.emit('changed',{}, {name:'uin',value:'new-user'});resolveVerification({logged:true,verified:true});assert.equal((await pending).logged,false);manager.close('qq');await tick();
  console.log('[PASS] Removed-source IPC rejects requests without providers; internal credential renewal does not supersede itself, while external account changes do');
  await require('./record-room')();
}
main().catch(e=>{console.error(e);process.exitCode=1;});
