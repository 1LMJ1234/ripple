'use strict';
const path=require('node:path');
const http=require('node:http');
const fs=require('node:fs');
const root=path.resolve(__dirname,'../../../..');
const user='Ripple-Lab', password='fixture-only-73', token='Jelly-QA-Token-021';
const xmlRow=(href,title='',folder=false)=>'<d:response><d:href>'+href+'</d:href><d:propstat><d:prop>'+
 (title?'<d:displayname>'+title+'</d:displayname>':'')+
 '<d:resourcetype>'+(folder?'<d:collection/>':'')+'</d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>';

async function startServer(){
  const tone=fs.readFileSync(path.join(root,'tools/fixtures/audio/tone.wav'));
  const picture=fs.readFileSync(path.join(root,'src/assets/beacon-evening.jpg'));
  const log=[];
  const server=http.createServer(async(req,res)=>{
    const url=new URL(req.url,'http://test.invalid/');
    const command=req.method+' '+url.pathname;
    const auth=req.headers.authorization||'';
    let body='';
    for await(const part of req)body+=part;
    log.push({command,auth:!!auth,range:req.headers.range,search:url.searchParams.get('SearchTerm')});
    const send=(code,value='',type='text/plain')=>{
      res.writeHead(code,{'Content-Type':type});
      res.end(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value));
    };
    const media=()=>{
      const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
      const start=m?Number(m[1]):0,end=m?.[2]?Math.min(tone.length-1,+m[2]):tone.length-1;
      if(start>end)return send(416);
      res.writeHead(m?206:200,{'Accept-Ranges':'bytes','Content-Type':'audio/wav',
        'Content-Length':end-start+1,...(m?{'Content-Range':'bytes '+start+'-'+end+'/'+tone.length}:{})});
      res.end(tone.subarray(start,end+1));
    };
    if(url.pathname.startsWith('/drive/')){
      if(auth!=='Basic '+Buffer.from(user+':'+password).toString('base64'))return send(401);
      if(req.method==='PROPFIND'&&req.headers.depth==='1'&&body.includes('propfind')){
        const folder=url.pathname==='/drive/';
        const list=folder?
          xmlRow('/drive/','根目录',true)+xmlRow('/drive/Piano/','钢琴',true)+xmlRow('/drive/Cover.jpg')+
          xmlRow('https://example.org/drive/cross.wav')+xmlRow('/unrelated/test.wav')+xmlRow('/drive/a%2Fb.wav')+xmlRow('/drive/%252e%252e.wav'):
          xmlRow('/drive/Piano/Evening%20light.wav')+xmlRow('/drive/Piano/Evening%20light.wav');
        return send(207,'<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">'+list+'</d:multistatus>','application/xml');
      }
      if(command==='GET /drive/Piano/Evening%20light.wav')return media();
    }
    if(command==='POST /jelly/Users/AuthenticateByName'){
      const data=JSON.parse(body);
      if(!auth.startsWith('MediaBrowser ')||data.Username!==user||data.Pw!==password)return send(401);
      return send(200,{AccessToken:token,User:{Id:'me-7'},ServerId:'server-1'});
    }
    if(url.pathname.startsWith('/jelly/')){
      if(!auth.includes('Token="'+token+'"'))return send(401);
      if(command==='GET /jelly/Items'){
        if(url.searchParams.get('UserId')!=='me-7')return send(403);
        return send(200,{Items:[{Id:'song-7',Type:'Audio',Name:'月照海岸',Container:'wav',AlbumId:'album-1',Artists:['Ripple'],Album:'家庭曲库',RunTimeTicks:80000000},
          {Id:'movie',Type:'Movie',Name:'ignored'},{Id:'../outside',Type:'Audio',Name:'ignored'}]});
      }
      if(command==='GET /jelly/Audio/song-7/stream'&&url.searchParams.get('static')==='true')return media();
      if(command==='GET /jelly/Items/album-1/Images/Primary')return send(200,picture,'image/jpeg');
      if(command==='POST /jelly/Sessions/Logout')return send(204);
    }
    if(url.pathname.startsWith('/redirect/')){
      res.writeHead(302,{Location:'/destination/'});return res.end();
    }
    send(404);
  });
  await new Promise((yes,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',yes);});
  const base='http://127.0.0.1:'+server.address().port+'/';
  const credentials=platform=>({platform,server:base+(platform==='jellyfin'?'jelly':'drive')+'/',username:user,password});
  return {log,credentials,tone,picture,base,password,token,close:()=>new Promise(yes=>{server.close(yes);server.closeAllConnections();})};
}
module.exports={startServer};
