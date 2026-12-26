/* A lookup owns only its candidate list. A preview owns one row inside it.
   Neither is allowed to modify the selected recording. */
window.TrackMatching=(()=>{
  'use strict';
  const by=id=>document.getElementById(id);
  const current=()=>state.tracks[state.current];
  const node=(tag,text,cls)=>{
    const n=document.createElement(tag);
    if(text!=null)n.textContent=text;
    if(cls)n.className=cls;
    return n;
  };
  function mount(dialog,service){
    const $=s=>dialog.querySelector(s);
    const query=$('#matchQuery'),search=$('#matchSearch'),results=$('#matchCandidates');
    const status=$('#matchCenterStatus'),track=$('#matchingTrack');
    const pure=$('#matchPure'),reset=$('#matchReset'),decision=$('#matchDecision');
    const accept=$('#matchApply'),cancel=$('#matchKeep');
    let id=null,version=0,preview=null,busy='',intent='',saved=false;
    const active=(token)=>dialog.open&&id!=null&&token===version&&current()?.id===id;
    const say=(message,kind='')=>{
      status.textContent=message;
      status.dataset.kind=kind;
    };
    function lock(action){
      busy=action;
      search.disabled=!!busy;
      query.readOnly=busy==='save';
      pure.disabled=reset.disabled=busy==='save';
      for(const b of results.querySelectorAll('button')){
        b.disabled=busy==='save'||b.matches('[data-confirmed] .match-confirm-button');
      }
      results.setAttribute('aria-busy',String(!!busy));
    }
    function decide(action='',restore=false){
      const from=intent==='pure'?pure:reset;
      intent=action;
      pure.hidden=reset.hidden=!!action;
      decision.hidden=accept.hidden=cancel.hidden=!action;
      if(action){
        decision.textContent=action==='reset'?'移除人工确认，重新在线匹配这首歌？':'仅标记当前歌曲，保留原始文件。';
        accept.textContent=action==='reset'?'重新匹配':'确认纯音乐';
        cancel.focus({preventScroll:true});
      }else if(restore)from.focus({preventScroll:true});
    }
    function stopPreview(){
      if(!preview)return;
      const {button,output,operation}=preview;
      preview=null;
      if(operation)void service.netTaskCancel?.(operation).catch(()=>{});
      button.textContent='预览歌词';
      button.setAttribute('aria-expanded','false');
      output.hidden=true;output.textContent='';
      delete output.dataset.previewState;
    }
    function clear(){
      stopPreview();
      results.replaceChildren();
      results.hidden=true;
    }
    function invalidate(){
      if(id==null)return;
      const old=id;
      id=null;++version;
      clear();lock('');decide();
      void service.matchCancel?.(old).catch(()=>{});
    }
    function close(){
      invalidate();
      if(dialog.open)dialog.close();
    }
    function selected(){
      if(id!=null&&id!==current()?.id)close();
    }
    async function open(){
      const song=current();
      if(!song?.path)return toast('请先选择一首本地歌曲');
      if(dialog.open&&id===song.id){query.focus();return;}
      window.SurfaceSystem?.dismissPopovers();
      invalidate();
      id=song.id;saved=!!song.userConfirmed;
      const token=++version;
      decide();lock('');clear();
      query.value=[song.title,song.artist].filter(Boolean).join(' ').slice(0,160);
      track.title=track.textContent=[song.title,song.artist].filter(Boolean).join(' · ');
      say('点“查询候选”后联网查找版本。预览不会替换当前歌词。');
      if(!dialog.open)dialog.showModal();
      query.focus();query.select();
      const match=await service.matchGet(song.id).catch(()=>null);
      if(!active(token)||!match)return;
      saved=true;
      say(match.pure?'当前已确认为纯音乐。':('已确认 '+[match.title,match.artist].filter(Boolean).join(' · ')+'，可离线使用。'),'saved');
    }
    function fill(output,kind,message){
      output.hidden=false;output.dataset.previewState=kind;output.textContent=message;
      const row=output.closest('article');
      const rect=row.getBoundingClientRect(),area=results.getBoundingClientRect();
      if(rect.bottom>area.bottom||rect.top<area.top){
        results.scrollTop+=rect.top-area.top-5;
      }
    }
    async function read(candidate,button,output){
      const toggling=preview?.button===button;
      stopPreview();
      if(toggling||busy||!active(version)||!button.isConnected)return;
      const token=version,operation='match-preview-'+Date.now()+'-'+token;
      const request=preview={button,output,operation};
      button.textContent='取消预览';button.setAttribute('aria-expanded','true');
      fill(output,'loading','正在读取此版本的歌词…');
      const usable=()=>active(token)&&request===preview&&output.isConnected;
      try{
        const result=await service.netLyric({platform:candidate.platform,id:candidate.id},{operationId:operation});
        if(!usable())return;
        if(result?.canceled||/^(?:ABORTED|CANCELED)$/.test(result?.code||'')){
          fill(output,'canceled','已取消预览');return;
        }
        if(result?.error){
          const detail=String(result.error).slice(0,240);
          if(/暂无歌词|没有歌词|无歌词/.test(detail))fill(output,'empty','此版本暂无歌词');
          else fill(output,'error','无法预览，稍后可重试。'+detail);
          return;
        }
        const raw=String(result?.lrc||'').slice(0,100000);
        const timed=parseLrc(raw).map(line=>line.text);
        const lines=timed.length?timed:raw.split(/\r?\n/).map(line=>line.replace(/\[(?:\d{1,2}:\d{2}(?:[.:]\d{1,3})?|(?:ti|ar|al|by|offset|re|ve):[^\]]*)\]/gi,'').trim()).filter(Boolean);
        if(result?.pure||lines.length===1&&/^纯音乐(?:[，,。\s]*请欣赏)?[。.!！\s]*$/.test(lines[0])){
          fill(output,'pure','此版本标记为纯音乐');return;
        }
        if(!lines.length){fill(output,'empty','此版本暂无歌词');return;}
        fill(output,'ready',lines.slice(0,8).map(line=>line.slice(0,240)).join('\n')+(lines.length>8?'\n…':''));
      }catch(error){
        if(usable())fill(output,'error',String(error.message||'预览失败，请重试').slice(0,240));
      }finally{
        if(usable()){
          request.operation='';
          button.textContent='收起预览';
        }
      }
    }
    function row(item,index){
      const article=node('article',null,'match-candidate');
      article.dataset.songId=item.id;
      const platform=PLATFORM_LABELS[item.platform]||'';
      const cover=node('span',platform.slice(0,1)||'♪','match-art');
      cover.setAttribute('aria-hidden','true');
      if(/^https?:\/\//.test(item.coverUrl||'')){
        const image=node('img');
        image.alt='';image.loading='lazy';image.referrerPolicy='no-referrer';
        image.onerror=()=>image.remove();
        image.src=item.coverUrl;cover.append(image);
      }
      const copy=node('div'),caption=node('strong',item.title||'未命名歌曲');
      const detail=[item.artist,item.album].filter(Boolean).join(' · ');
      const extra=[platform,Number(item.duration)>0&&formatTime(Number(item.duration)),item.version].filter(Boolean).join(' · ');
      caption.title=caption.textContent;
      copy.append(caption,node('small',detail),node('small',extra));
      article.title=detail;
      const actions=node('div',null,'match-candidate-actions');
      const inspect=node('button','预览歌词','match-preview-button'),choose=node('button','确认使用','match-confirm-button');
      const output=node('pre',null,'match-lyric-preview');
      output.id='matchPreview'+index;output.hidden=true;output.setAttribute('aria-live','polite');
      inspect.type=choose.type='button';
      inspect.setAttribute('aria-expanded','false');inspect.setAttribute('aria-controls',output.id);
      inspect.addEventListener('click',()=>read(item,inspect,output));
      choose.addEventListener('click',()=>save('match',item,choose));
      actions.append(inspect,choose);
      article.append(cover,copy,actions,output);
      return article;
    }
    function edit(){
      if(busy==='save'||!active(version))return;
      const cancelSearch=busy==='search'||!results.hidden;
      ++version;
      decide();clear();lock('');
      if(cancelSearch)void service.matchCancel?.(id).catch(()=>{});
      say(saved?'已有人工确认。选择新版本并确认后才会替换。':'点“查询候选”后联网查找歌词与封面。');
    }
    async function lookup(){
      const song=current(),text=query.value.trim();
      if(!active(version)||busy)return;
      if(!text){query.focus();say('请输入歌名、歌手或版本。');return;}
      const token=++version;
      decide();clear();lock('search');
      say('正在查询候选…');
      try{
        const data=await service.matchCandidates({id:song.id,title:song.title,artist:song.artist,query:text.slice(0,160)});
        if(!active(token))return;
        const items=data.candidates||[];
        if(!items.length){
          const reason=data.error||Object.values(data.errors||{}).filter(Boolean).join('，');
          say(String(reason||'没有找到此版本，试试只输入歌名。').slice(0,280),reason?'error':'');return;
        }
        results.replaceChildren(...items.map(row));
        results.hidden=false;results.scrollTop=0;
        say('找到 '+items.length+' 个版本，确认后优先于自动匹配。');
        UiMotion.content(results,1);
      }catch(error){
        if(active(token))say(error.message||'查询失败，请重试','error');
      }finally{
        if(active(token))lock('');
      }
    }
    async function save(action,candidate,button){
      const song=current();
      if(!active(version)||busy==='save'||button&&!button.isConnected)return;
      const token=++version;
      decide();stopPreview();lock('save');
      say(action==='reset'?'正在解除人工确认…':'正在保存人工确认…');
      song.matchRevision=(Number(song.matchRevision)||0)+1;
      state.lyricToken++;
      let applied=false;
      try{
        if(action==='reset'){
          // The main process already clears the automatic match cache in
          // this transaction. Do not issue a second delete after a switch.
          await service.matchReset(song.id);
          if(!active(token))return;
          for(const key of ['userConfirmed','lyricSongId','matchPlatform','lastLocalMatchFailure','lastLocalMatchAttemptAt'])delete song[key];
          saved=false;clear();
        }else{
          const result=await service.matchSelect({trackId:song.id,platform:candidate?.platform,songId:candidate?.id,pure:action==='pure'});
          if(!active(token))return;
          if(!result?.ok||!result.match){say(result?.error||'保存失败，请重试','error');return;}
          AdvancedListening.applyMatch(song,result.match);saved=true;
          if(action==='pure')clear();
          for(const row of results.children){
            const chosen=row.contains(button);
            row.toggleAttribute('data-confirmed',chosen);
            row.querySelector('.match-confirm-button').textContent=chosen?'当前版本':'确认使用';
          }
          say(result.lyricError?'封面和版本已保存，此版本暂时没有歌词。':
            action==='pure'?'已确认为纯音乐。':'已确认此版本，可离线使用。','saved');
          AdvancedListening.protect(song);
        }
        applied=true;
        state.lyricToken++;
        persistLibrary();
        await loadTrackLyrics(song);
        if(active(token)&&action==='reset')say('已解除人工确认并重新匹配。');
      }catch(error){
        if(active(token))say(applied?'更新已保存，重新载入歌词失败。':error.message||'保存失败，请重试','error');
      }finally{
        if(active(token)){
          lock('');
          if(dialog===document.activeElement||document.activeElement===document.body){
            (button?.isConnected?button.previousElementSibling:query).focus({preventScroll:true});
          }
        }
      }
    }
    $('.match-query').addEventListener('submit',event=>{event.preventDefault();void lookup()});
    query.addEventListener('input',edit);
    query.addEventListener('keydown',e=>{
      if(e.isComposing||e.keyCode===229)return;
      if(e.key==='Enter'&&e.repeat)e.preventDefault();
      if(e.key==='Escape'){e.preventDefault();close()}
    });
    pure.onclick=()=>decide('pure');
    reset.onclick=()=>decide('reset');
    cancel.onclick=()=>decide('',true);
    accept.onclick=()=>{if(intent)void save(intent)};
    $('#matchingClose').onclick=close;
    dialog.addEventListener('cancel',e=>{
      e.preventDefault();
      if(intent)decide('',true);else close();
    });
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      invalidate();
      query.value=track.title=track.textContent=status.textContent='';
    });
    return {open,close,selected};
  }
  let sheet;
  function init(){
    if(sheet)return;
    sheet=mount(by('matchingDialog'),window.ripple);
    by('matchCorrect').addEventListener('click',sheet.open);
    window.addEventListener('beforeunload',sheet.close);
  }
  return Object.freeze({mount,init,open:()=>sheet?.open(),close:()=>sheet?.close(),selected:()=>sheet?.selected()});
})();
