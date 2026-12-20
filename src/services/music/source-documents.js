'use strict';
const sax=require('sax');
const {endpoint,invalid}=require('./source-transport');

function label(str,length=260){
  if(Array.isArray(str))str=str.filter(Boolean).join(' · ');
  return String(str??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,length).toWellFormed();
}
function seconds(value) {
  const values=String(value||'').split(':');
  if(values.length>3 || values.some(s=>!/^\d+(?:\.\d{1,4})?$/.test(s)))return 0;
  const n=values.reduce((total,s)=>total*60+Number(s),0);
  return Number.isFinite(n)&&n>0&&n<604800?n:0;
}
function urlOf(raw,base) {
  if(typeof raw!=='string'||!raw.trim())return '';
  try{return endpoint(new URL(raw.trim(),base)).href;}catch{return '';}
}
const playable = name=>/\.(mp3|ogg|oga|opus|m4a|wav|flac|aac|webm|mp4)$/i.test(name);
const localName=name=>name.toLowerCase().split(':').at(-1);
function parseXml(xml, {open,close}) {
  if(!xml || /<!\s*(DOCTYPE|ENTITY)/i.test(xml))throw invalid('仅接受不含外部实体的 RSS、Atom 或 WebDAV 列表');
  const parser=sax.parser(true,{position:false,strictEntities:true});
  const stack=[];
  let count=0;
  parser.onopentag=node=>{
    if(stack.length>=48 || ++count>130000 || Object.keys(node.attributes).length>100)throw invalid('列表结构过于复杂');
    const attrs=Object.create(null);
    for(const [k,v] of Object.entries(node.attributes))attrs[localName(k)]=String(v).slice(0,8192);
    const entry={key:localName(node.name),attrs,depth:stack.length,tag:node.name.toLowerCase(),text:''};
    stack.push(entry);
    open(entry);
  };
  parser.ontext=parser.oncdata=value=>{
    const node=stack.at(-1);
    if(node&&node.text.length<8192)node.text+=value.slice(0,8192-node.text.length);
  };
  parser.onclosetag=()=>{const e=stack.pop();e.text=e.text.trim();close(e);};
  try{parser.write(xml).close();}catch(error){
    if(error?.name==='MusicError')throw error;
    throw invalid('订阅或目录格式无法识别，请确认填写的是列表地址');
  }
}
function episodes(xml,base) {
  let show='',item=null,art='',isFeed=false;
  const tracks=[],seen=new Set();
  parseXml(xml,{
    open({key,attrs,depth}){
      if(['rss','feed','rdf'].includes(key)&&depth===0)isFeed=true;
      if(!isFeed)return;
      if((key==='item'||key==='entry')&&!item)item={depth};
      if(key==='image'&&attrs.href) {
        if(item)item.cover=urlOf(attrs.href,base);
        else art=urlOf(attrs.href,base);
      }
      if(item&&(key==='enclosure'||key==='content'&&attrs.url||key==='link'&&attrs.rel==='enclosure')){
        const media=urlOf(attrs.url||attrs.href,base);
        if(media&&(!attrs.type||/^audio\/|^application\/(ogg|octet-stream)/i.test(attrs.type))&&!item.media)item.media=media;
      }
    },
    close({key,text,depth,tag}){
      if(!item){
        if(key==='title'&&!show&&depth<4)show=label(text,140);
        if((key==='logo'||key==='url')&&!art)art=urlOf(text,base);
        return;
      }
      if(key==='title'&&depth===item.depth+1)item.title=label(text);
      if(key==='duration'&&(!item.duration||tag==='itunes:duration'))item.duration=seconds(text);
      if(key==='guid'||key==='id')item.uid=label(text,512);
      if((key==='entry'||key==='item')&&depth===item.depth){
        if(item.title&&item.media&&!seen.has(item.media)&&tracks.length<128){
          seen.add(item.media);
          tracks.push({title:item.title,artist:show,album:'RSS',duration:item.duration||0,
            media:item.media,cover:item.cover||art,uid:item.uid||item.media});
        }
        item=null;
      }
    }
  });
  if(!isFeed)throw invalid('请填写播客的 RSS 或 Atom 订阅地址');
  return {title:show,tracks};
}
function webdav(xml,base) {
  const root=new URL(base);
  const paths=[],seen=new Set();
  let row=null,prop=null,valid=false;
  parseXml(xml,{
    open({key}){
      if(key==='multistatus')valid=true;
      if(key==='response')row={};
      if(!row)return;
      if(key==='propstat')prop={};
      if(key==='collection'&&prop)prop.dir=true;
    },
    close({key,text}){
      if(!row)return;
      if(key==='href'&&!prop&&!row.href)row.href=text;
      if(prop&&key==='displayname')prop.title=label(text);
      if(key==='status'&&prop)prop.ok=/\b2\d\d\b/.test(text);
      if(key==='propstat'){if(prop?.ok)Object.assign(row,prop);prop=null;}
      if(key!=='response')return;
      const item=row;row=prop=null;
      if(!item?.ok||!item.href||paths.length>=400)return;
      try{
        const url=new URL(item.href,root);
        if(url.origin!==root.origin||url.username||url.password||url.search||url.hash||!url.pathname.startsWith(root.pathname))return;
        const segment=decodeURIComponent(url.pathname.slice(root.pathname.length).replace(/\/$/,''));
        if(!segment||segment==='.'||segment==='..'||/[\/\\\u0000-\u001f]|%(?:2e|2f|5c)/i.test(segment)||seen.has(segment))return;
        if(!item.dir&&!playable(segment))return;
        if(item.dir)url.pathname=url.pathname.replace(/\/+$/,'')+'/';
        seen.add(segment);
        paths.push({url:url.href,name:item.title||label(segment),dir:!!item.dir});
      }catch{}
    }
  });
  if(!valid)throw invalid('请确认这是 WebDAV 音乐文件夹地址');
  return paths;
}
module.exports={label,seconds,playable,urlOf,episodes,webdav};
