'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
// No HTTP listener or browser credential storage: calls stay inside the main process.
function createQQNative({directory,safeStorage,handleRequest}){
  let saved={secret:crypto.randomBytes(32).toString('hex'),cookie:''},generation=0,qr='',loaded=false;
  const filename=path.join(directory,'qq-native-session.bin');
  function load(){if(loaded)return;loaded=true;try{if(safeStorage.isEncryptionAvailable()){const value=JSON.parse(safeStorage.decryptString(fs.readFileSync(filename)));if(/^[a-f0-9]{64}$/.test(value.secret)&&typeof value.cookie==='string')saved=value;}}catch{}}
  function persist(){if(!safeStorage.isEncryptionAvailable())return;fs.mkdirSync(directory,{recursive:true});const tmp=filename+'.tmp';fs.writeFileSync(tmp,safeStorage.encryptString(JSON.stringify(saved)));fs.renameSync(tmp,filename);}
  async function call(route,params={},signal){load();const epoch=generation;if(signal?.aborted)throw new Error('请求已取消');const url=new URL(route,'https://ripple-qq.internal');for(const[key,value]of Object.entries(params))if(value!==undefined&&value!=='')url.searchParams.set(key,String(value));
    const handle=handleRequest||require('@yakult-green-tea/qq-music-api/serverless').handleRequest;
    let response;try{response=await handle(new Request(url,{headers:saved.cookie?{Cookie:saved.cookie}:{}}),{QQ_SESSION_SECRET:saved.secret});}catch{const error=new Error('QQ 音乐服务暂不可用，请稍后重试');error.code='NETWORK_ERROR';error.retryable=true;throw error;}
    if(epoch!==generation||signal?.aborted)throw new Error('账号会话已变更，请重试');const body=await response.json();if(response.status>=400){const error=new Error('QQ 音乐'+(response.status===401?'需要重新授权':'服务暂不可用，请稍后重试'));error.code=response.status===401?'LOGIN_REQUIRED':'NETWORK_ERROR';error.retryable=response.status!==401;throw error;}return body;
  }
  async function start(){load();++generation;if(qr){const prior=qr;qr='';await call('/login/qr/cancel',{key:prior}).catch(()=>{});}const epoch=generation,key=await call('/login/qr/key',{channel:'wechat'});if(epoch!==generation)throw new Error('扫码会话已取消');qr=key.data?.unikey||'';if(!qr)throw new Error('QQ 音乐未返回二维码');const result=await call('/login/qr/create',{key:qr});return{image:result.data?.qrimg||'',message:'使用微信扫描，确认登录 QQ 音乐'};}
  async function check(){if(!qr)return{code:800,message:'二维码已关闭'};const epoch=generation,key=qr,result=await call('/login/qr/check',{key});if(epoch!==generation||qr!==key)return{code:800,message:'二维码已取消'};
    if(result.code===803&&/^qqmusic_session=[A-Za-z0-9._~-]+$/.test(result.cookie||'')){saved.cookie=result.cookie;qr='';persist();return{code:803,message:'扫码授权成功'};}
    return{code:Number(result.code)||800,message:result.code===802?'已扫描，请在手机确认':result.code===801?'等待微信扫码':'二维码已过期，请重新获取'};
  }
  async function cancel(){const key=qr;qr='';++generation;if(key)await call('/login/qr/cancel',{key}).catch(()=>{});return true;}
  async function status(){load();if(!saved.cookie)return null;try{const data=await call('/login/status'),p=data.data?.profile;if(!p)return{logged:false,verified:false,needsLogin:true,credentialPresent:true,message:'扫码授权已失效，请重新连接'};const id=String(p.str_musicid||p.musicid||p.uin||'');if(!id)return{logged:false,verificationUnavailable:true,credentialPresent:true,message:'QQ 音乐未返回账号身份'};return{logged:true,verified:true,uin:id,nickname:p.nickname||p.nick||p.info?.nick||'',sessionReady:true,credentialPresent:true,authMethod:'native-wechat'};}catch(error){return{logged:false,verificationUnavailable:error.code!=='LOGIN_REQUIRED',needsLogin:error.code==='LOGIN_REQUIRED',credentialPresent:true,message:error.message,code:error.code||'NETWORK_ERROR'};}}
  function hasSession(){load();return Boolean(saved.cookie);}
  async function logout(){await cancel();saved.cookie='';++generation;persist();return true;}
  return{start,check,cancel,status,call,hasSession,logout,inspect:()=>({generation,qrPending:Boolean(qr),session:hasSession(),encrypted:safeStorage.isEncryptionAvailable()})};
}
module.exports={createQQNative};
