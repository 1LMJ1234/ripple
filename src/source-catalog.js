(function(root) {
  'use strict';
  // Shared by the renderer and main process. A source defines what the user can
  // actually do. Only a main-process adapter can resolve a track into audio.
  const platform = (label, glyph, group, hint, options={}) =>
    Object.freeze({label, glyph, group, hint, ...options});
  const sources=Object.freeze({
    netease:platform('网易云','云','music','搜索网易云音乐',{account:true}),
    qq:platform('QQ 音乐','Q','music','搜索 QQ 音乐',{account:true}),
    kugou:platform('酷狗音乐','K','music','搜索酷狗音乐',{account:true}),
    navidrome:platform('Navidrome','N','private','搜索我的 Navidrome 曲库',{private:true,account:true}),
    audius:platform('Audius','A','music','搜索电子、氛围、独立音乐',{sample:'ambient',info:'创作者开放的完整歌曲'}),
    archive:platform('公共录音','典','music','搜索标有公共领域或 CC0 的录音',{sample:'Chopin',info:'Internet Archive · 历史与古典录音'}),
    commons:platform('维基共享','声','music','搜索古典作品或作曲家',{sample:'贝多芬',info:'Wikimedia Commons · 原始录音'}),
    openverse:platform('Openverse','O','music','搜索独立音乐或风格',{sample:'氛围',info:'开放授权的独立音乐'}),
    jamendo:platform('Jamendo','J','music','搜索独立歌手与乐队',{sample:'piano',setup:true,info:'使用自己的 Client ID'}),
    radio:platform('网络电台','FM','spoken','输入电台、城市、语言或风格',{sample:'jazz',live:true,info:'Radio Browser · 直播'}),
    podcast:platform('播客','播','spoken','搜索中外播客单集',{sample:'故事FM',info:'通过 Apple 播客目录收听公开单集'}),
    feeds:platform('RSS 订阅','订','spoken','在已订阅的播客里找节目',{private:true,setup:true,saved:true,info:'按节目订阅，原站直连'}),
    direct:platform('个人电台','流','spoken','在自己的音频地址中搜索',{private:true,setup:true,saved:true,info:'音频直播或单曲直链'}),
    jellyfin:platform('Jellyfin','J','private','搜索我的 Jellyfin 音乐库',{private:true,setup:true,info:'家庭媒体服务器'}),
    webdav:platform('WebDAV','W','private','搜索已连接目录的音频文件',{private:true,setup:true,info:'NAS 与支持 WebDAV 的网盘'}),
    studio:platform('Ripple 原声','原','music','搜索内置试听曲',{sample:'潮光手记',local:true,info:'原创新曲 · 本机试听'})
  });
  const accounts=Object.keys(sources).filter(k=>sources[k].account);
  const adapters=Object.keys(sources).filter(k=>!sources[k].account);
  const publicSearch=Object.keys(sources).filter(k=>sources[k].account&&!sources[k].private);
  // Default search is an explicit allow-list. Adding an adapter must not
  // send it the user's search terms. Standalone catalogues still get badges.
  const openMusic=Object.freeze(['audius','openverse','commons','archive']);
  const mixed=Object.freeze(['netease','qq','kugou']);
  const trackCatalogs=Object.freeze([...mixed,...openMusic]);
  // The renderer and public adapters must agree on the term that was sent.
  const translations=new Map([
    ['肖邦','Chopin'],['贝多芬','Beethoven'],['莫扎特','Mozart'],['巴赫','Bach'],['德彪西','Debussy'],
    ['李斯特','Liszt'],['维瓦尔第','Vivaldi'],['舒伯特','Schubert'],['柴可夫斯基','Tchaikovsky'],
    ['肖邦夜曲','Chopin Nocturne'],['月光奏鸣曲','Moonlight Sonata'],['致爱丽丝','Für Elise'],
    ['钢琴','piano'],['小提琴','violin'],['大提琴','cello'],['吉他','guitar'],['氛围','ambient'],['氛围音乐','ambient'],
    ['古典','classical'],['古典音乐','classical'],['电子','electronic'],['爵士','jazz'],['爵士乐','jazz'],['摇滚','rock']
  ]);
  const openTerm=term=>translations.get(term)||term;
  const has=id=>typeof id==='string' && Object.hasOwn(sources,id);
  const get=id=>has(id)?sources[id]:null;
  const isAdapter=id=>has(id)&&!sources[id].account;
  const isPrivate=id=>!!get(id)?.private;
  const byKey=key=>Object.fromEntries(Object.entries(sources).map(([id,v])=>[id,v[key]]));
  const portals=Object.freeze({
    apple:{label:'Apple Music',url:q=>'https://music.apple.com/cn/search?term='+encodeURIComponent(q)},
    spotify:{label:'Spotify',url:q=>'https://open.spotify.com/search/'+encodeURIComponent(q)},
    migu:{label:'咪咕音乐',url:q=>'https://music.migu.cn/v3/search?keyword='+encodeURIComponent(q)},
    kuwo:{label:'酷我音乐',url:q=>'https://www.kuwo.cn/search/list?key='+encodeURIComponent(q)}
  });
  const guestSearch=Object.freeze({
    qq:q=>'https://y.qq.com/n/ryqq/search?w='+encodeURIComponent(q),
    netease:q=>'https://music.163.com/#/search/m/?type=1&s='+encodeURIComponent(q),
    kugou:q=>'https://www.kugou.com/yy/html/search.html#searchType=song&searchKeyWord='+encodeURIComponent(q)
  });
  const isExcerpt=(platform,total,actual)=>trackCatalogs.includes(platform)&&Number.isFinite(actual)&&actual>0&&
    Number.isFinite(total)&&total>=45&&actual<total*.72&&total-actual>15;
  // These are catalogue formats, never evidence that a stream is full length.
  // The NetEase adapter supplies the same preference list for every result.
  function searchHint(item,auth){
    const id=item?.platform;
    if(!publicSearch.includes(id)||item.live||item.preview===true)return '';
    if(!auth?.logged){
      if(auth?.credentialPresent)return auth.needsLogin?'需重新登录':'授权未确认';
      if(id==='kugou')return '登录后播放';
    }
    if(id==='netease'||!Array.isArray(item.qualities))return '';
    const formats=item.qualities;
    if(formats.includes('lossless'))return id==='qq'?'曲库最高无损':'最高无损';
    if(formats.includes('high'))return '曲库标注高品质';
    return formats.includes('standard')?'标准音质':'';
  }
  // The renderer keeps result rows alive across account changes. Update only
  // the text owned by the matching provider, without touching the focused row.
  function refreshHints(id,auth,list,items){
    if(!publicSearch.includes(id)||!list||!items?.length)return;
    for(const node of list.querySelectorAll('[data-source-hint]')){
      const item=items[node.closest('[data-online]')?.dataset.online];
      if(item?.platform!==id)continue;
      const hint=searchHint(item,auth),text=hint?' · '+hint:'';
      if(node.textContent!==text)node.textContent=text;
    }
  }
  function emptyHint(id,hasQuery=true){
    switch(id){
      case 'radio':return '没找到匹配的电台，试试城市、语言或风格。';
      case 'podcast':return '没找到匹配的单集，试试节目名或单集标题。';
      case 'feeds':return hasQuery?'这份订阅里没有匹配的单集，试试缩短关键词或切换订阅。':'这份订阅暂无单集，可切换订阅。';
      case 'direct':return hasQuery?'没找到匹配的音频，试试已保存的名称。':'暂无音频，可先添加地址。';
      case 'webdav':return hasQuery?'没找到匹配的音频，试试文件名。':'暂无可浏览的音频，请检查已连接的目录。';
      case 'navidrome':case 'jellyfin':return hasQuery?'曲库中没有匹配的歌曲，试试歌名或歌手。':'曲库中暂无可浏览的歌曲。';
      case 'archive':case 'commons':return '没找到匹配的录音，试试作品名或作曲家。';
      case 'studio':return hasQuery?'没找到匹配的原声，清空关键词后点「浏览」。':'本机原声暂时不可用。';
      default:return '没找到匹配的歌曲，试试歌名或歌手。';
    }
  }
  function destination(id,query) {
    const term=String(query||'').trim().slice(0,150).toWellFormed();
    if(!term||typeof id!=='string')return '';
    if(Object.hasOwn(guestSearch,id))return guestSearch[id](term);
    return Object.hasOwn(portals,id)?portals[id].url(term):'';
  }
  const api={sources,accounts,adapters,publicSearch,openMusic,mixed,trackCatalogs,openTerm,get,has,isAdapter,isPrivate,byKey,portals,destination,isExcerpt,searchHint,refreshHints,emptyHint};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SourceCatalog=api;
})(globalThis);
