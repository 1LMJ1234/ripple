'use strict';

const http = require('node:http');
const https = require('node:https');
const dns = require('node:dns');
const net = require('node:net');
const { Readable } = require('node:stream');
const { MusicError, ERROR_CODES, abortError, throwIfAborted } = require('./errors');

const invalid = text => new MusicError(text, {code:ERROR_CODES.INVALID_INPUT});
const unavailable = () => new MusicError('未能连接音源，请检查网络或稍后再试', {
  code:ERROR_CODES.NETWORK_ERROR, retryable:true
});
const deny = () => new MusicError('音源指向了不允许的网络地址', {code:ERROR_CODES.PERMISSION_DENIED});
const userAgent = 'RippleDesktop/8.100 (+https://github.com/1LMJ1234/ripple)';

const blocked = new net.BlockList();
for (const entry of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16',
  '172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16',
  '198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']) {
  const [host, bits] = entry.split('/');
  blocked.addSubnet(host,Number(bits),'ipv4');
}
const blocked6 = new net.BlockList();
for (const entry of ['::/3','4000::/2','8000::/1','2001::/32','2001:db8::/32','2002::/16']) {
  const [host,bits] = entry.split('/');
  blocked6.addSubnet(host,Number(bits),'ipv6');
}
const unbracket = h=>h.replace(/^\[|\]$/g,'').toLowerCase();
function publicIP(ip) {
  const family = net.isIP(ip);
  return family===4 ? !blocked.check(ip,'ipv4') : family===6 && !blocked6.check(ip,'ipv6');
}
function localServer(hostname) {
  const host = unbracket(hostname);
  return host==='localhost' || /^127\.|^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(host) && net.isIP(host)===4
    || (host==='::1'||/^f[cd][0-9a-f]{2}:/.test(host)) && net.isIP(host)===6 || host.endsWith('.local');
}
function endpoint(raw,{owner='',server=false}={}) {
  const text=String(raw||'').trim();
  if(text.length>8192||/[\u0000-\u001f\\]/.test(text))throw invalid('地址格式无效');
  let url;
  try { url=new URL(text); } catch { throw invalid('请填写完整的 HTTP 或 HTTPS 地址'); }
  if(!['http:','https:'].includes(url.protocol) || url.username || url.password || !url.hostname)throw invalid('地址中不能包含账号和密码');
  url.hash='';
  const host=unbracket(url.hostname).replace(/\.$/,'');
  if (server) {
    if (url.search || url.href.length>2048)throw invalid('服务器地址请使用目录路径，去掉查询参数');
    if(url.protocol==='http:' && !localServer(host))throw invalid('公网服务器登录需要 HTTPS，家庭局域网可使用本地地址');
    if (/^169\.254\./.test(host) || host==='0.0.0.0' || host==='::') throw deny();
    url.pathname=url.pathname.replace(/\/+$/,'')+'/';
    return url;
  }
  if(owner && owner===url.origin)return url;
  if(net.isIP(host) ? !publicIP(host) : (!host.includes('.') || /\.(localhost|local|internal|home|lan|onion)$/.test(host)))throw deny();
  return url;
}

// Use exactly the address that was checked. Never make a second DNS lookup
// between validation and connect, including after a redirect.
function safeLookup(secure) {
  return (host,opts,callback) => {
    dns.lookup(host,{all:true,verbatim:false},(error,rows)=>{
      if(error)return callback(error);
      // Windows TUN resolvers can assign synthetic benchmark addresses. Only
      // permit them as DNS replies for TLS names, with certificate checks on.
      const safe=rows.filter(r=>publicIP(r.address) || (
        secure && !net.isIP(host) && /^198\.(18|19)\./.test(r.address)
      )).filter(r=>!opts.family||r.family===opts.family);
      if(!safe.length)return callback(deny());
      if(opts.all)return callback(null,safe);
      callback(null,safe[0].address,safe[0].family);
    });
  };
}
function statusError(status) {
  if(status===401)return new MusicError('账号或访问令牌已失效，请重新连接',{code:ERROR_CODES.LOGIN_REQUIRED,status});
  if(status===403)return new MusicError('此音源未开放当前内容或需要额外授权',{code:ERROR_CODES.PERMISSION_DENIED,status});
  if(status===404||status===410)return new MusicError('节目或音频地址已失效，请刷新列表',{code:ERROR_CODES.NOT_FOUND,status});
  if(status===429)return new MusicError('音源繁忙，请稍后再试',{code:ERROR_CODES.RATE_LIMITED,status,retryable:true});
  return new MusicError('音源暂时无法响应（HTTP '+status+'）',{code:ERROR_CODES.NETWORK_ERROR,status,retryable:status>=500});
}

function openOnce(url,{method='GET',headers={},body,signal,timeout=11000,owner=''}) {
  throwIfAborted(signal);
  const secure=url.protocol==='https:';
  const native=secure?https:http;
  return new Promise((resolve,reject)=>{
    const request=native.request(url,{
      method,agent:false,signal,lookup:owner===url.origin?undefined:safeLookup(secure),
      rejectUnauthorized:true,maxHeaderSize:32768,
      headers:{'User-Agent':userAgent,'Accept-Encoding':'identity',Accept:'*/*',...headers}
    });
    const stop=setTimeout(()=>request.destroy(unavailable()),timeout);
    stop.unref?.();
    request.once('error',error=>{
      clearTimeout(stop);
      reject(signal?.aborted?abortError(signal):error instanceof MusicError?error:unavailable());
    });
    request.once('response',res=>{
      clearTimeout(stop);
      const status=res.statusCode||502,headers=new Headers();
      for(const key of ['content-type','content-length','content-range','accept-ranges','location','content-encoding']){
        const value=res.headers[key]; if(typeof value==='string')headers.set(key,value);
      }
      if([204,205,304].includes(status)||method==='HEAD'){
        res.resume();resolve(new Response(null,{status,headers}));return;
      }
      const stream=Readable.toWeb(res,{strategy:{highWaterMark:192*1024,size:chunk=>chunk.byteLength}});
      resolve(new Response(stream,{status,headers}));
    });
    request.end(body);
  });
}
async function discard(response) {try{await response?.body?.cancel();}catch{}}
async function request(raw,opts={}) {
  let url=endpoint(raw,opts);
  if(opts.owner && url.origin!==opts.owner)throw deny();
  if(!opts.owner && Object.keys(opts.headers||{}).some(k=>/authorization|cookie/i.test(k)))throw deny();
  const end=Date.now()+(opts.timeout||11000);
  for(let n=0;n<=6;n++) {
    const timeout=end-Date.now();
    if(timeout<=0)throw unavailable();
    const res=await openOnce(url,{...opts,timeout});
    if([301,302,303,307,308].includes(res.status)){
      await discard(res);
      if(opts.owner || opts.noRedirect || opts.method && opts.method!=='GET')throw invalid('请填写服务器跳转后的最终地址');
      const to=res.headers.get('location');
      if(!to)throw unavailable();
      let next;
      try{next=endpoint(new URL(to,url));}catch{throw deny();}
      if(url.protocol==='https:' && next.protocol!=='https:')throw deny();
      url=next;
      continue;
    }
    if(!res.ok){await discard(res);throw statusError(res.status);}
    if(res.headers.get('content-encoding') && res.headers.get('content-encoding')!=='identity'){
      await discard(res);throw invalid('音源响应编码暂不兼容');
    }
    // Resolve relative public playlist paths against the final redirect target.
    if(!res.url)Object.defineProperty(res,'url',{value:url.href});
    return res;
  }
  throw unavailable();
}
async function bytes(response,limit){
  if(!response?.body)throw unavailable();
  const tooLarge=()=>invalid('音源列表过大，请缩小目录或搜索范围');
  if(Number(response.headers.get('content-length'))>limit){await discard(response);throw tooLarge();}
  let total=0;
  const chunks=[];
  for await (const chunk of response.body){
    total+=chunk.byteLength;
    if(total>limit)throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,total);
}
function createTransport(fetcher=request){
  async function read(url,options={}){
    const timeout=AbortSignal.timeout(options.timeout||9500);
    const signal=options.signal?AbortSignal.any([options.signal,timeout]):timeout;
    try {
      const res=await fetcher(url,{...options,signal});
      if(!res.ok){await discard(res);throw statusError(res.status);}
      return await bytes(res,options.limit||4*1024*1024);
    } catch (error) {
      if(options.signal?.aborted)throw abortError(options.signal);
      throw error instanceof MusicError?error:unavailable();
    }
  }
  async function text(url,options){return (await read(url,options)).toString('utf8').replace(/^\uFEFF/,'');}
  async function json(url,options){
    const source=await text(url,options);
    try{return JSON.parse(source);}catch{throw new MusicError('音源未返回预期的节目数据');}
  }
  return {read,text,json,request:fetcher};
}
module.exports={createTransport,endpoint,publicIP,localServer,invalid,unavailable,statusError,discard,bytes};
