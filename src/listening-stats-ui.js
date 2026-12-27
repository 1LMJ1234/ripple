(() => {
  'use strict';
  // 听歌足迹：本机收听记录（localStorage，上限 2000 条），私密听歌不记录。
  const Core = window.ListeningStatsCore;
  const KEY = 'ripple-listening-log';
  if (!Core) return;

  function readEvents() {
    try {
      const value = localStorage.getItem(KEY);
      if (value === null) return [];
      const raw = JSON.parse(value);
      if (!Array.isArray(raw?.events)) return null;
      return Core.normalize(raw).events;
    } catch { return null; } // 读取失败不能视为空记录，否则下一次写入会覆盖原数据。
  }
  function writeEvents(events) {
    try { localStorage.setItem(KEY, JSON.stringify(Core.normalize({ events })));return true; } catch { return false; }
  }
  function record(track) {
    if (!track?.id || typeof track.id !== 'string' || !window.ExperienceTools?.canRecord?.()) return;
    const t = Date.now(), events = readEvents();
    if (!events) return render(null);
    const next = Core.append(events, { id: track.id, title: track.title, artist: track.artist, t });
    if (next !== events && writeEvents(next)) render(next);
  }
  function scheduleMidnight() {
    const now = Date.now(), next = new Date(now);
    next.setHours(24, 0, 0, 0);
    setTimeout(() => {
      scheduleMidnight();
      render();
    }, next.getTime() - now);
  }
  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }
  const get = id => document.getElementById(id);
  let selected='',shown=[];
  function rankings(all){
    const stats=selected ? Core.aggregate(shown.filter(e=>Core.dayKey(e.t)===selected),{days:1})
      : all || Core.aggregate(shown,{days:1});
    get('statsRange').textContent=selected?selected+' · '+stats.total+' 次播放':'全部记录 · 选择一天查看当天收听排行';
    get('statsAllDays').hidden=!selected;
    const tracks=get('statsTopTracks');
    const focused=tracks.contains(document.activeElement) && document.activeElement.dataset.trackId;
    tracks.innerHTML=stats.topTracks.length?stats.topTracks.map((t,i)=>
      `<button class="stats-row" type="button" data-track-id="${esc(t.id)}"><span class="stats-rank">${String(i+1).padStart(2,'0')}</span><span class="stats-name" title="${esc([t.title,t.artist].filter(Boolean).join(' · '))}"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span><span class="stats-count">${t.count} 次</span></button>`).join('')
      :'<p class="studio-note">'+(selected?'当天没有收听记录。':'播放歌曲后会在这里显示排行。')+'</p>';
    const lookup=queueTrackLookup();
    const rows=Array.from(tracks.querySelectorAll('[data-track-id]'));
    for(const row of rows){
      row.firstElementChild.after(CollectionConsole.jacket(lookup.get(row.dataset.trackId)));
    }
    if(focused)(rows.find(row=>row.dataset.trackId===focused)||rows[0]||get('statsBack')).focus({preventScroll:true});
    get('statsTopArtists').innerHTML=stats.topArtists.length?stats.topArtists.map((a,i)=>
      `<div class="stats-row"><span class="stats-rank">${String(i+1).padStart(2,'0')}</span><span class="stats-name" title="${esc(a.artist)}"><strong>${esc(a.artist)}</strong></span><span class="stats-count">${a.count} 次</span></div>`).join('')
      :'<p class="studio-note">还没有歌手记录。</p>';
  }
  function selectDay(day){
    selected=selected===day?'':day;
    for(const button of get('statsCharts').querySelectorAll('button')){
      button.setAttribute('aria-pressed',String(button.dataset.day===selected));
    }
    rankings();
    if(selected)get('statsRange').parentElement.scrollIntoView({block:'nearest',behavior:motionAllowed()?'smooth':'instant'});
  }
  function dates(id,days,bars){
    const grid=get(id),batch=document.createDocumentFragment();
    const max=Math.max(1,...days.map(d=>d.count));
    const focused=grid.contains(document.activeElement) && document.activeElement.dataset.day;
    const target=days.find(d=>d.day===focused) || days.find(d=>d.day===selected) || days.at(-1);
    for(const {day,count} of days){
      const button=document.createElement('button');
      button.type='button';
      button.dataset.day=day;
      button.title=day+' · '+count+' 次';
      button.setAttribute('aria-label',button.title);
      button.setAttribute('aria-pressed',String(day===selected));
      button.setAttribute('aria-controls','statsTopTracks statsTopArtists');
      button.tabIndex=day===target.day?0:-1;
      if(bars){
        button.className='stats-bar';
        const bar=document.createElement('i'),label=document.createElement('span');
        bar.hidden=count===0;
        // 与 .stats-bar i 的上限一致，先为日期和间距留出 25px，再按次数缩放。
        bar.style.height=`calc((100% - 25px) * ${count/max})`;
        label.textContent=day.slice(5).replace('-','/');
        button.append(bar,label);
      }else{
        const level=count?Math.min(4,1+Math.floor(count/max*4)):0;
        button.className='heat-cell level-'+level;
      }
      batch.append(button);
    }
    grid.replaceChildren(batch);
    if(focused)grid.querySelector('[tabindex="0"]').focus({preventScroll:true});
  }
  function render(events=readEvents()){
    const visible=get('statsStudio')?.hidden===false;
    const stats=Core.aggregate(events,{days:visible?84:7});
    const sum=days=>days.reduce((n,d)=>n+d.count,0);
    const current=sum(stats.days.slice(-7));
    const badge=get('quickStatsMeta');
    if(badge)badge.textContent=!events?'本机统计暂时无法读取':stats.total
      ? `累计 ${stats.total} 次 · 近 7 天 ${current} 次`:'最近 14 天的收听曲线';
    if(!visible)return;
    shown=events||[];
    const calendar=stats.days;
    if(!events || (selected&&!calendar.some(cell=>cell.day===selected)))selected='';
    const from=calendar[0].day,to=calendar.at(-1).day;
    const shortDate=day=>day.slice(from.slice(0,4)===to.slice(0,4)?5:0).replaceAll('-','/');
    get('statsSpan').textContent=shortDate(from)+' – '+shortDate(to);
    const fortnight=calendar.slice(-14);
    const before=sum(fortnight.slice(0,7));
    const change=before?Math.round((current-before)/before*100):null;
    const summary=change===null?'近 7 天':'近 7 天 · '+(change>0?'+':'')+change+'%';
    get('statsSummary').innerHTML=[
      [stats.total,'累计收听次数'],[stats.uniqueTracks,'听过的歌曲'],[stats.uniqueArtists,'听过的歌手'],
      [current,summary,'近 7 天 '+current+' 次，前 7 天 '+before+' 次']
    ].map(([value,label,detail])=>`<div class="stats-summary-card" title="${detail||label}"><strong>${value}</strong><small>${label}</small></div>`).join('');
    get('statsClear').disabled=!shown.length;
    dates('statsBars',fortnight,true);
    dates('statsHeatmap',calendar,false);
    rankings(stats);
    if(!events)get('statsRange').textContent='本机统计暂时无法读取，已保留原记录。';
  }
  function installCharts(){
    const charts=get('statsCharts');
    charts.addEventListener('focusin',event=>{
      const button=event.target.closest('button[data-day]');
      if(!button)return;
      for(const other of button.parentElement.children)other.tabIndex=other===button?0:-1;
    });
    charts.addEventListener('click',event=>{
      const button=event.target.closest('button[data-day]');
      if(button)selectDay(button.dataset.day);
    });
    charts.addEventListener('keydown',event=>{
      const button=event.target.closest('button[data-day]');
      if(!button||event.ctrlKey||event.altKey||event.metaKey||event.isComposing)return;
      const group=button.parentElement,items=Array.from(group.children);
      if(group.id==='statsHeatmap')BrowseMenu.step(event,items,7,'column');
      else BrowseMenu.step(event,items);
    });
    get('statsAllDays').onclick=()=>{
      const old=selected;
      selectDay('');
      charts.querySelector('#statsHeatmap [data-day="'+old+'"]')?.focus({preventScroll:true});
    };
  }

  document.addEventListener('DOMContentLoaded', () => {
    const studio = document.getElementById('statsStudio');
    if (!studio) return;
    installCharts();
    studio.addEventListener('ripple:studio-hide',()=>{
      selected='';shown=[];
      for(const id of ['statsSummary','statsBars','statsHeatmap','statsTopTracks','statsTopArtists','statsRange'])get(id).replaceChildren();
    });
    FeatureStudios.register(studio,'quickStats','statsBack',render);
    document.getElementById('statsClear').addEventListener('click', () => {
      const snapshot = readEvents();
      if (!snapshot) return toast('本机统计暂时无法读取');
      if (!snapshot.length) return toast('还没有可清空的统计');
      if(!writeEvents([]))return toast('本机统计暂时无法清空');
      selected='';render([]);
      toast('听歌统计已清空', {
        actionLabel: '撤销',
        action: () => {
          const current=readEvents();
          if(!current||!writeEvents([...snapshot,...current]))return toast('本机统计暂时无法恢复');
          render();
        },
      });
    });
    document.getElementById('statsTopTracks').addEventListener('click', (event) => {
      const row = event.target.closest('[data-track-id]');
      if (!row) return;
      const index = state.tracks.findIndex((track) => track?.id === row.dataset.trackId);
      if (index < 0) return toast('这首歌已不在曲库中');
      if (state.tracks[index].sourceUnavailable) return toast('来源已移除，收听记录已保留');
      switchView('player');
      selectTrack(index, true);
    });
    render();
    scheduleMidnight();
  });

  window.ListeningStatsUI = { record, updateBadge: () => render() };
})();
