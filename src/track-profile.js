// The open profile follows the selected song. Scroll and bookmark edits
// belong to a particular selection, even if that title occurs again.
(() => {
  'use strict';
  let sheet, song=-1, pane='info', offsets={info:0,marks:0};
  const get=id=>document.getElementById(id);
  const songNow=()=>state.tracks[state.current];
  const scroller=()=>get('trackDetailOverlay').querySelector('.track-detail-body');
  function select(name,animate=true){
    const next=name==='marks'&&!songNow()?.live?'marks':'info';
    const changed=next!==pane;
    if(changed)offsets[pane]=scroller().scrollTop;
    pane=next;
    const marks=pane==='marks';
    for(const [button,on] of [[get('detailInfo'),!marks],[get('detailMarks'),marks]]){
      button.setAttribute('aria-selected',String(on));
      button.tabIndex=on?0:-1;
    }
    get('detailFacts').hidden=marks;
    get('bookmarkListSection').hidden=!marks||!!window.SegmentBookmarks?.editorOpen();
    if(changed){
      scroller().scrollTop=offsets[next];
      if(animate)UiMotion.content(scroller(),marks?1:-1);
    }
  }
  function init(){
    sheet=ToolDialog.create('trackDetailOverlay',{
      closeButton:'#trackDetailClose',fallback:'#coverWrap',
      back:()=>SegmentBookmarks.editorOpen()?SegmentBookmarks.closeEditor():close(),
      onClose:()=>window.SegmentBookmarks?.closeEditor(false)
    });
    get('detailInfo').onclick=()=>select('info');
    get('detailMarks').onclick=()=>select('marks');
    get('detailTabs').onkeydown=event=>{
      if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)||songNow()?.live)return;
      event.preventDefault();
      const marks=event.key==='End'||(event.key!=='Home'&&pane==='info');
      select(marks?'marks':'info');
      get(marks?'detailMarks':'detailInfo').focus({preventScroll:true});
    };
    get('trackDetailLike').onclick=()=>toggleLike();
    for(const name of ['trackDetailArtist','trackDetailSearchArtist','trackDetailSearchTitle']){
      get(name).onclick=()=>related(name==='trackDetailSearchTitle'?'title':'artist');
    }
    get('trackDetailOfficial').onclick=()=>{
      const url=songNow()?.pageUrl;
      if(url)window.ripple.openPage(url);
    };
  }
  function open(name='info'){
    if(!songNow())return toast('先选择一首音乐');
    if(sheet.visible()){if(!SegmentBookmarks.editorOpen())select(name);return;}
    const origin=document.activeElement;
    SurfaceSystem.dismissPopovers();
    const cover=get('coverWrap');
    const from=origin===cover&&cover.getClientRects().length?
      UiMotion.captureArtwork({node:cover.querySelector('.cover-art'),frame:cover}):null;
    sheet.open(origin,()=>{
      scroller().scrollTop=0;
      offsets={info:0,marks:0};
      render();
      select(name,false);
      const art=get('trackDetailCover');
      if(from)void UiMotion.moveArtwork(from,{node:art,frame:art},UiMotion.timing('artwork'));
    });
  }
  function close(){sheet?.close();}
  function related(kind){
    const track=songNow();
    if(!track)return toast('先选择一首音乐');
    const query=kind==='artist'?track.artist:track.title;
    if(!query)return;
    MusicFinder.related(query,track.source,sheet.visible());
  }
  function render(){
    const track=songNow();
    if(!track)return close();
    if(song!==state.trackSelectionGeneration){
      song=state.trackSelectionGeneration;
      offsets={info:0,marks:0};
      scroller().scrollTop=0;
      get('trackDetailOverlay').querySelector('.track-detail-hero').scrollTop=0;
    }
    const source=PLATFORM_LABELS[track.source]||(track.path?'本地音乐':track.source||'在线音乐');
    get('trackDetailTitle').textContent=track.title||'未命名';
    get('trackDetailArtist').textContent=track.artist||'未知歌手';
    get('trackDetailArtist').disabled=!track.artist;
    get('trackDetailLike').setAttribute('aria-label',state.liked.has(track.id)?'取消收藏':'收藏');
    get('trackDetailArtist').title=SourceBrowser.terminology(track).artistAction;
    const meta=[
      ...SourceBrowser.detail(track,source,trackGenres(track)),
      ['时长',track.live?'直播':track.duration?formatTime(track.duration):'未知'],
      ['来源',source],['音质',track.streamQuality||(track.source?'由平台实际音源决定':'本地原始文件')]
    ];
    if(track.bpm)meta.push(['节奏识别',track.bpm+' BPM'+(track.musicalKey?' · '+track.musicalKey:'')]);
    if(track.audioProfile){
      const tone={low:'低频主导',high:'高频主导'}[track.audioProfile.dominant]||'中频主导';
      meta.push(['能量画像',tone+' · '+Math.round(track.audioProfile.energy*100)+'%']);
    }
    if(track.recognition?.confidence){
      const origin=track.recognition.source;
      const method=origin==='embedded-tags'?'内嵌标签':['online-metadata-match','online-acoustic-metadata-match'].includes(origin)?'在线元数据匹配':'文件名识别';
      meta.push(['识别可信度',Math.round(track.recognition.confidence*100)+'% · '+method]);
    }
    if(track.path)meta.push(['本地文件',track.path]);
    get('trackDetailMeta').replaceChildren(...meta.map(([label,value])=>{
      const pair=document.createElement('div'),key=document.createElement('dt'),text=document.createElement('dd');
      key.textContent=label;text.textContent=value||'未知';text.title=text.textContent;
      pair.append(key,text);
      return pair;
    }));
    setPlaybackCover(get('trackDetailCover'),track);
    const like=get('trackDetailLike'),liked=state.liked.has(track.id);
    like.querySelector('span').textContent=liked?'已收藏':'收藏';
    like.setAttribute('aria-pressed',String(liked));
    get('trackDetailSearchArtist').disabled=!track.artist;
    get('trackDetailSearchTitle').disabled=!track.title;
    get('trackDetailOfficial').hidden=!track.pageUrl;
    get('detailMarks').hidden=!!track.live;
    select(pane,false);
    window.SegmentBookmarks?.render();
  }
  window.TrackProfile=Object.freeze({init,open,close,render,related});
})();
