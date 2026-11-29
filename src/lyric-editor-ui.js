(() => {
  'use strict';
  // 歌词工坊：粘贴 LRC 或纯文本，跟随播放打点，保存到本机（仅本地歌曲生效）。
  const Core = window.LyricEditorCore;
  if (!Core) return;

  let lines = [];
  let cursor = 0;
  let track = null;
  let clockTimer = 0, returnFocus=null, undo=[], renderedCursor=-1,session=0,saving=false;

  const $ = (id) => document.getElementById(id);
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = (seconds) => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}.${Math.floor((seconds % 1) * 10)}`;
  const now = () => MusicSpace.clock();
  function clock(){clearTimeout(clockTimer);clockTimer=0;if(document.hidden||$('lyricEditorOverlay').hidden||$('lyricEditorSync').hidden)return;$('lyricEditorClock').textContent=fmt(now());clockTimer=setTimeout(clock,200);}

  function showInput() {
    $('lyricEditorSync').hidden = true;
    $('lyricEditorInput').hidden = false;clock();
  }
  function showSync() {
    $('lyricEditorInput').hidden = true;
    $('lyricEditorSync').hidden = false;
    renderLines(true);clock();
  }
  function renderLines(full=false) {
    const html=(line,index)=>'<div class="lyric-editor-line'+(index===cursor?' cursor':'')+'"><span class="time">'+(Number.isFinite(line.t)?fmt(line.t):'--:--.-')+'</span><span>'+esc(line.text)+'</span>'+(index===cursor?'<small>下一句打点</small>':'')+'</div>';
    const list=$('lyricEditorLines');
    if(full||list.children.length!==lines.length)list.innerHTML=lines.map(html).join('');
    else for(const index of new Set([renderedCursor,cursor]))if(index>=0&&index<lines.length)list.children[index].outerHTML=html(lines[index],index);
    renderedCursor=cursor;
    $('lyricEditorUndoStamp').disabled=!undo.length;
    const current = $('lyricEditorLines').querySelector('.cursor');
    if (current) current.scrollIntoView({ block: 'nearest' });
    const stamped = lines.filter((line) => Number.isFinite(line.t)).length;
    $('lyricEditorStatus').textContent = stamped === lines.length
      ? `全部 ${lines.length} 句都已打点，可以保存了`
      : `已打点 ${stamped} / ${lines.length} 句`;
  }
  function stamp() {
    if (cursor >= lines.length) return;
    if($('lyricEditorSync').hidden)return;
    undo.push({index:cursor,previous:lines[cursor].t});
    lines = Core.stamp(lines, cursor, now());
    cursor += 1;
    renderLines();
  }
  function undoStamp() {
    const last=undo.pop();if(!last)return;
    lines=Core.undoStamp(lines,last.index+1,last.previous);cursor=last.index;
    renderLines();
  }
  async function save() {
    if(saving||!track)return;const ticket=session;
    const lrc = Core.serializeLrc(lines, {precise:true});
    if (!lrc) return toast('还没有可保存的时间轴');
    saving=true;$('lyricEditorSave').disabled=true;
    try {
      const savedTrack=track;
      await window.ripple.cacheSet('offline', `manual-lyric:${savedTrack.id}`, { lrc, source: 'manual', savedAt: Date.now() });
      if(ticket!==session)return;
      toast('歌词已保存到本机');
      closeEditor();
      if (state.tracks[state.current]?.id === savedTrack.id) void loadTrackLyrics(savedTrack);
    } catch {
      if(ticket===session)toast('保存失败，请重试');
    }finally{if(ticket===session){saving=false;$('lyricEditorSave').disabled=false;}} 
  }
  function openEditor() {
    track = state.tracks[state.current];
    if (!track) return toast('先选择一首歌');
    if (!track.path) return toast('手打歌词目前只支持本地歌曲');
    session++;saving=false;$('lyricEditorSave').disabled=false;
    returnFocus=document.activeElement;lines = [];undo=[];renderedCursor=-1;
    cursor = 0;
    $('lyricEditorText').value = state.lyrics.length ? Core.serializeLrc(state.lyrics, {precise:true}) : '';
    showInput();
    $('lyricEditorOverlay').hidden = false;
    clock();$('lyricEditorText').focus({preventScroll:true});
  }
  function closeEditor() {
    session++;
    $('lyricEditorOverlay').hidden = true;
    clearTimeout(clockTimer);clockTimer=0;lines=[];undo=[];track=null;renderedCursor=-1;
    $('lyricEditorLines').replaceChildren();$('lyricEditorText').value='';
    if(returnFocus?.isConnected&&returnFocus.getClientRects().length)returnFocus.focus({preventScroll:true});
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (!document.getElementById('lyricEditorOverlay')) return;
    $('lyricEditorOpen').addEventListener('click', openEditor);
    $('lyricEditorClose').addEventListener('click', closeEditor);
    $('lyricEditorOverlay').addEventListener('click', (event) => { if (event.target === $('lyricEditorOverlay')) closeEditor(); });
    $('lyricEditorParse').addEventListener('click', () => {
      const parsed = Core.parseLrc($('lyricEditorText').value, {precise:true});
      if (!parsed.length) return toast('没有解析出歌词行');
      lines = parsed;
      cursor = 0;undo=[];
      showSync();
    });
    $('lyricEditorPlain').addEventListener('click', () => {
      const parsed = Core.parsePlainLines($('lyricEditorText').value);
      if (!parsed.length) return toast('每行写一句歌词，至少一行');
      lines = parsed;
      cursor = 0;undo=[];
      showSync();
    });
    $('lyricEditorStamp').addEventListener('click', stamp);
    $('lyricEditorUndoStamp').addEventListener('click', undoStamp);
    $('lyricEditorSave').addEventListener('click', () => void save());
    $('lyricEditorBackInput').addEventListener('click', showInput);

  });
  document.addEventListener('visibilitychange',clock);
  window.addEventListener('keydown',event=>{
    if($('lyricEditorOverlay').hidden)return;
    event.stopImmediatePropagation();
    if(event.key==='Escape'){event.preventDefault();closeEditor();return;}
    if(event.key==='Tab'){trapOverlayFocus(event,$('lyricEditorOverlay'));return;}
    if(event.isComposing||event.target.closest?.('input,textarea,button,select,[contenteditable=true]'))return;
    if(event.key===' '){event.preventDefault();stamp();}
  },true);
})();
