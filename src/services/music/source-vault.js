'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {invalid}=require('./source-transport');

// Only the main process knows passwords, feed URLs and signed media links.
// Credentials are replaced atomically after the server has accepted them.
function createVault(file,safeStorage) {
  const empty=()=>({version:1,profiles:{},saved:[],pins:[]});
  let data=empty(), locked=false;
  const encrypted=()=>safeStorage?.isEncryptionAvailable()===true;
  if(file && fs.existsSync(file)){
    try {
      if(!encrypted()||fs.statSync(file).size>24*1024*1024)throw Error();
      const parsed=JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
      if(parsed.version!==1||!Array.isArray(parsed.saved)||!Array.isArray(parsed.pins)||!parsed.profiles)throw Error();
      data=parsed;
    } catch { locked=true; }
  }
  function writable(){
    if(locked)throw invalid('此设备无法解开原音源配置。请使用原来的系统账号打开。');
    if(!file||!encrypted())throw invalid('系统加密当前不可用，未保存任何连接信息');
  }
  function save(next) {
    writable();
    const temp=file+'.'+randomUUID()+'.tmp';
    try {
      const serialized=JSON.stringify(next);
      if(Buffer.byteLength(serialized)>12*1024*1024)throw Error('Quota');
      const ciphertext=safeStorage.encryptString(serialized);
      fs.mkdirSync(path.dirname(file),{recursive:true});
      fs.writeFileSync(temp,ciphertext,{flag:'wx',mode:0o600});
      fs.renameSync(temp,file);
      data=next;
    } catch {
      try{fs.unlinkSync(temp);}catch{}
      throw invalid('无法保存加密音源，请检查磁盘空间');
    }
  }
  function profile(platform){return data.profiles[platform];}
  function storeProfile(platform,value){
    const profiles={...data.profiles};
    const prior=profiles[platform];
    if(value)profiles[platform]=value;
    else delete profiles[platform];
    save({...data,profiles,pins:prior?.namespace===value?.namespace&&value
      ?data.pins:data.pins.filter(x=>x.platform!==platform)});
  }
  function remember(entry) {
    const saved=data.saved.filter(old=>old.id!==entry.id);
    if(saved.length>=60)throw invalid('已保存 60 个订阅或地址，请先移除一个');
    const changed=data.saved.some(old=>old.id===entry.id&&old.live!==entry.live);
    save({...data,saved:[entry,...saved],pins:changed?data.pins.filter(item=>item.ownerId!==entry.id):data.pins});
  }
  function forget(id) {
    save({...data,saved:data.saved.filter(x=>x.id!==id),pins:data.pins.filter(x=>x.ownerId!==id)});
  }
  function pin(item) {
    if(!item||item.platform==='studio')return true;
    if(!encrypted()||locked||!file)return false;
    const same=data.pins.find(x=>x.id===item.id);
    if(same&&JSON.stringify(same)===JSON.stringify(item))return true;
    // No global search history. Only retain the opaque resolver for played
    // or explicitly queued items, including after a clean app restart.
    const pins=[item,...data.pins.filter(x=>x.id!==item.id)].slice(0,2400);
    try{save({...data,pins});return true;}catch{return false;}
  }
  return {
    profile, storeProfile, remember, forget, writable, pin,
    find:id=>data.pins.find(r=>r.id===id),
    list:()=>data.saved.slice(), locked:()=>locked||!encrypted()
  };
}
module.exports={createVault};
