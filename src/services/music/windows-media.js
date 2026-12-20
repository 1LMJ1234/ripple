'use strict';
const path=require('node:path');
const fs=require('node:fs');
const {execFile}=require('node:child_process');
const token=/^[a-f0-9]{64}$/;
const labels=[
  [/spotify/i,'Spotify'],[/applemusic/i,'Apple Music'],[/cloudmusic|neteasemusic/i,'网易云音乐'],
  [/qqmusic|qq\.music/i,'QQ 音乐'],[/kugou/i,'酷狗音乐'],[/kuwo/i,'酷我音乐'],[/migumusic/i,'咪咕音乐'],
  [/tidal/i,'TIDAL'],[/amazonmusic/i,'Amazon Music'],[/deezer/i,'Deezer'],[/foobar2000/i,'foobar2000'],
  [/zunemusic|wmplayer|mediaplayer/i,'Windows 媒体播放器'],[/vlc/i,'VLC'],
  [/msedge|microsoftedge/i,'Microsoft Edge'],[/chrome/i,'Google Chrome'],[/firefox/i,'Firefox']
];
// There is no background process or polling. Run only the bundled, fixed
// command, without passing any renderer text to the PowerShell interpreter.
function query(action,key){
  const exe=path.join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
  const program=fs.readFileSync(path.join(__dirname,'windows-media.ps1'),'utf8');
  return new Promise((resolve,reject)=>{
    execFile(exe,['-MTA','-NoLogo','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',program],{
      windowsHide:true,encoding:'utf8',timeout:8900,maxBuffer:128*1024,
      env:{...process.env,RIPPLE_MEDIA_ACTION:action,RIPPLE_MEDIA_TARGET:key}
    },(error,stdout)=>{
      if(error)return reject(error);
      try{resolve(JSON.parse(stdout.trim()));}catch{reject(new Error('No Windows media response'));}
    });
  });
}
function createWindowsMedia({run=query,platform=process.platform,clock=Date.now}={}){
  let pending=false,expires=0,list=new Map();
  async function request(action='list',key=''){
    if(platform!=='win32')return {ok:false,error:'仅 Windows 支持系统播放器控制'};
    if(pending)return {ok:false,error:'请等待上一次操作完成'};
    if(!['list','play','pause','prev','next'].includes(action))return {ok:false,error:'不支持此操作'};
    if(action!=='list'&&(typeof key!=='string'||!token.test(key)||!list.get(key)?.[action]||clock()>expires)){
      return {ok:false,error:'请刷新后重新选择播放器'};
    }
    pending=true;
    try{
      const data=await run(action,action==='list'?'':key);
      const rows=data.rows.filter(row=>token.test(row.key)&&typeof row.name==='string').slice(0,20).map((row,index)=>{
        const name=labels.find(([re])=>re.test(row.name))?.[1]||
          (row.name.match(/^([a-zA-Z0-9_\u4e00-\u9fff \-]{2,28})(?:\.exe)?$/i)?.[1]||'媒体应用 '+(index+1));
        const unique=row.count===1;
        return {name,key:row.key,duplicate:!unique,playing:row.state==='Playing',
          play:unique&&!!row.play,pause:unique&&!!row.pause,next:unique&&!!row.next,prev:unique&&!!row.prev};
      });
      list=new Map(rows.map(row=>[row.key,row]));
      expires=clock()+120000;
      const target=list.get(key);
      if(data.ok&&['play','pause'].includes(action)&&(!target||target.playing!==(action==='play'))){
        return {ok:false,rows,error:'命令已发送，播放器还未更新状态，请稍后刷新'};
      }
      return {ok:!!data.ok,rows,error:data.ok?'':data.matched?'该播放器未接受命令':'该播放器已退出或有多个会话'};
    }catch{
      return {ok:false,error:'系统媒体服务不可用。请确认此设备支持 Windows 媒体控制。'};
    }finally{pending=false;}
  }
  return {request};
}
module.exports={createWindowsMedia};
