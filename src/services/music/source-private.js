'use strict';

const crypto=require('node:crypto');
const {version}=require('../../../package.json');
const {endpoint,invalid,discard,unavailable}=require('./source-transport');
const {parameters,audioFormat}=require('./source-public');
const {label,webdav,playable}=require('./source-documents');
const {throwIfAborted,MusicError,ERROR_CODES}=require('./errors');

const digest=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,32);
const safeId=value=>typeof value==='string' && /^[A-Za-z0-9-]{1,120}$/.test(value);
function account(input) {
  const server=endpoint(input?.server,{server:true}).href;
  const username=String(input?.username||'').trim();
  const password=typeof input?.password==='string'?input.password:'';
  if(!username||username.length>180||/[\r\n:]/.test(username)||!password||password.length>1024)throw invalid('请填写用户名和密码，网盘可使用应用专用密码');
  return {server,username,password,namespace:digest([input.platform,server,username])};
}
function headersFor(profile) {
  if(profile.platform==='webdav'){
    const value=Buffer.from(profile.username+':'+profile.password).toString('base64');
    return {Authorization:'Basic '+value};
  }
  if(!safeId(profile.deviceId)||profile.token&&!/^[A-Za-z0-9._~-]{1,2048}$/.test(profile.token))throw invalid('请重新连接 Jellyfin');
  return {Authorization:'MediaBrowser Client="Ripple", Device="Desktop", DeviceId="'+profile.deviceId+'", Version="'+version+'"'+
    (profile.token?', Token="'+profile.token+'"':'')};
}
function privateRequest(profile,url,extra={}) {
  const root=new URL(profile.server);
  const target=new URL(url,root);
  if(target.origin!==root.origin||!target.pathname.startsWith(root.pathname)||target.username||target.password||target.hash)
    throw invalid('媒体超出已授权的服务器目录');
  return {url:target.href,options:{...extra,owner:root.origin,noRedirect:true,
    headers:{...headersFor(profile),...extra.headers}}};
}
async function jellyfinConnect(net,input,signal) {
  const {server,username,password,namespace}=account(input);
  const profile={platform:'jellyfin',server,username,namespace,deviceId:crypto.randomUUID()};
  const req=privateRequest(profile,'Users/AuthenticateByName',{
    method:'POST',body:JSON.stringify({Username:username,Pw:password}),
    headers:{'Content-Type':'application/json'},signal,limit:1024*1024
  });
  const auth=await net.json(req.url,req.options);
  if(!auth.AccessToken||!safeId(auth.User?.Id))throw invalid('Jellyfin 未返回可用的账号信息');
  profile.token=auth.AccessToken;
  profile.userId=auth.User.Id;
  profile.namespace=digest([namespace,profile.userId,auth.ServerId||'']);
  headersFor(profile);
  return profile;
}
async function jellyfinLogout(net,profile) {
  const req=privateRequest(profile,'Sessions/Logout',{method:'POST',timeout:4500});
  await discard(await net.request(req.url,req.options));
}
async function jellyfinTracks(net,profile,query,signal) {
  const base=new URL('Items',profile.server);
  const url=parameters(base,{UserId:profile.userId,Recursive:'true',IncludeItemTypes:'Audio',
    SearchTerm:query,Limit:64,Fields:'Album,Artists,AlbumId,MediaSources',EnableUserData:'false'});
  const req=privateRequest(profile,url,{signal});
  const result=await net.json(req.url,req.options);
  if(!Array.isArray(result?.Items))throw unavailable();
  return result.Items.filter(t=>t.Type==='Audio'&&t.Name&&safeId(t.Id)).map(t=>({
    title:t.Name,artist:label(t.Artists)||t.AlbumArtist||'Jellyfin',album:t.Album,
    duration:Math.max(0,Number(t.RunTimeTicks||0)/10000000),
    uid:t.Id,remoteId:t.Id,namespace:profile.namespace,
    artId:safeId(t.AlbumId)?t.AlbumId:t.Id,format:label(t.Container||t.MediaSources?.[0]?.Container,10)
  }));
}

async function listDav(net,profile,url,signal) {
  const query='<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:displayname/><d:resourcetype/></d:prop></d:propfind>';
  const req=privateRequest(profile,url,{method:'PROPFIND',signal,headers:{Depth:'1','Content-Type':'application/xml; charset=utf-8'},body:query});
  return webdav(await net.text(req.url,req.options),url);
}
async function davConnect(net,input,signal){
  const profile={...account(input),platform:'webdav'};
  await listDav(net,profile,profile.server,signal);
  return profile;
}
async function davTracks(net,profile,term,signal){
  const roots=[{url:profile.server,name:'WebDAV'}], tracks=[], seen=new Set();
  let skipped=0;
  const query=term.toLowerCase();
  while(roots.length&&seen.size<16&&tracks.length<100){
    throwIfAborted(signal);
    const batch=roots.splice(0,Math.min(4,16-seen.size)).filter(row=>!seen.has(row.url));
    for(const row of batch)seen.add(row.url);
    const results=await Promise.allSettled(batch.map(row=>listDav(net,profile,row.url,signal)));
    throwIfAborted(signal);
    for(const [i,res] of results.entries()){
      if(res.status==='rejected'){
        if(batch[i].url===profile.server)throw res.reason;
        skipped++;continue;
      }
      if(res.value.length>=400)skipped++;
      for(const entry of res.value){
        if(entry.dir){if(!seen.has(entry.url))roots.push(entry);continue;}
        if(query&&!label([entry.name,batch[i].name]).toLowerCase().includes(query))continue;
        tracks.push({uid:entry.url,media:entry.url,namespace:profile.namespace,title:entry.name.replace(/\.[^.]+$/,''),
          artist:batch[i].name,album:'WebDAV',duration:0,quality:audioFormat(entry.name)||'原文件'});
      }
    }
  }
  return {rows:tracks.slice(0,100),notice:roots.length||skipped||tracks.length>100?'已查看 '+seen.size+' 个目录，结果可能不全。可直接连接更具体的音乐文件夹。':''};
}
function privateMedia(profile,record,kind) {
  if(!profile||record.namespace!==profile.namespace)
    throw new MusicError('这首歌属于另一份曲库，请连接原来的账号',{code:ERROR_CODES.LOGIN_REQUIRED});
  if(profile.platform==='webdav'){
    if(kind!=='audio'||!record.media)throw invalid('WebDAV 资源不可用');
    return {...privateRequest(profile,record.media),quality:record.quality};
  }
  if(!safeId(record.remoteId)||!safeId(record.artId))throw invalid('Jellyfin 曲目编号无效');
  if(kind==='cover')return privateRequest(profile,'Items/'+record.artId+'/Images/Primary?maxWidth=640&quality=85');
  const direct=playable('x.'+record.format)||!record.format;
  const path=direct?'Audio/'+record.remoteId+'/stream?static=true'
    :'Audio/'+record.remoteId+'/stream.mp3?AudioCodec=mp3&AudioBitRate=256000&Static=false';
  return {...privateRequest(profile,path),quality:direct?(audioFormat('x.'+record.format)||'服务器原音'):'MP3 · 服务器转码'};
}
module.exports={digest,jellyfinConnect,jellyfinLogout,jellyfinTracks,davConnect,davTracks,privateMedia};
