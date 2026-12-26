/* Static setting rows own their controls. The view switch is shared by
   playback and system pages. Account status comes from the session data. */
(()=>{
  'use strict';
  const panel=document.getElementById('effectPanel');
  if(!panel)return;
  const by=id=>document.getElementById(id);
  function levels(){
    const key='ripple-settings-expert';
    const switches=[];
    function choose(pro,save=false){
      if(save)try{localStorage.setItem(key,JSON.stringify(pro))}catch{}
      panel.dataset.expert=String(pro);
      for(const group of switches){
        group.firstElementChild.setAttribute('aria-pressed',String(!pro));
        group.lastElementChild.setAttribute('aria-pressed',String(pro));
      }
      for(const controls of panel.querySelectorAll('#advancedPerformance,#managedCacheTools'))controls.open=pro;
    }
    for(const heading of panel.querySelectorAll('[data-ps-page] > .ps-section:not(.account-card *)')){
      const group=document.createElement('div');
      group.className='expert-switch';
      group.setAttribute('role','group');
      group.setAttribute('aria-label','设置视图');
      group.innerHTML='<button type="button">普通</button><button type="button">专业</button>';
      group.firstElementChild.onclick=()=>choose(false,true);
      group.lastElementChild.onclick=()=>choose(true,true);
      // moveChoice returns false for Tab, activation and Alt+Left. DOM0
      // would cancel those keys, preventing the normal settings shortcuts.
      group.addEventListener('keydown',event=>UiTransportMenus.moveChoice(event,group));
      heading.append(group);switches.push(group);
    }
    let pro=false;
    try{pro=localStorage.getItem(key)==='true'}catch{}
    choose(pro);
  }
  const accountKey=info=>String(info?.uin||info?.userId||info?.uid||info?.accountId||'');
  function syncLabel(id,auth){
    const mine=state.mine,info=mine[id];
    if(!auth?.logged)return '';
    if(mine.loading)return '正在同步歌单…';
    if(!info||!info.logged||!accountKey(auth)||accountKey(auth)!==accountKey(info))
      return mine.syncResults?.[id]==='error'?'同步暂不可用':'等待同步歌单';
    const total=info.playlists?.length||0,result=mine.syncResults?.[id];
    if(info.error||info.cached||result==='error')return '同步暂不可用'+(total?' · 本机保留 '+total+' 个歌单':'');
    if(result==='ok')return total?'已同步 '+total+' 个歌单':'已同步 · 暂无歌单';
    return total?'本机缓存 '+total+' 个歌单':'等待同步歌单';
  }
  function accountView(){
    const box=panel.querySelector('.account-card');
    const more=box.querySelector('.service-list'),tag=more.querySelector('summary');
    const summary=box.querySelector('.account-summary');
    const main=box.querySelector('.ps-services'),rows=[...box.querySelectorAll('[data-service]')];
    const sync=by('syncAccountLists');
    sync.onclick=()=>{if(!state.mine.loading)void loadMyPlaylists(true)};
    function accounts(){
      let hidden=0,connected=0;
      for(const row of rows){
        const id=row.dataset.service,auth=state.authFlow.statuses[id],logged=!!auth?.logged;
        const pending=AUTH_CONNECTING_PHASES.has(auth?.phase);
        const attention=auth?.phase==='error'||auth?.credentialPresent&&!logged;
        const slot=logged||pending||attention?main:more;
        if(slot===more)hidden++;
        if(logged)connected++;
        const login=by(id+'Login'),logout=by(id+'Logout');
        const current=document.activeElement;
        if(row.parentElement!==slot){
          slot.append(row);
          if(row.contains(current)){
            if(slot===more&&!more.open)tag.focus({preventScroll:true});
            else current.focus({preventScroll:true});
          }
        }
        row.toggleAttribute('data-connected',logged);
        const badge=row.querySelector('.ps-sync');
        const message=syncLabel(id,auth);
        badge.hidden=!message;badge.textContent=message;
        const name=AUTH_PLATFORM_LABELS[id];
        login.textContent=logged?'管理账号':pending?'继续登录':attention?'重新登录':id==='kugou'?'连接账号':'登录';
        login.setAttribute('aria-label',name+' · '+login.textContent);
        OnlineWorkspace.account(id,auth,message,login.textContent,pending);
        logout.hidden=!(logged||auth?.credentialPresent||auth?.sessionReady);
        logout.textContent=logged?'退出':'清除会话';
        logout.setAttribute('aria-label',name+' · '+logout.textContent);
      }
      summary.textContent=connected?'已连接 '+connected+' 个音乐平台':hidden===rows.length?'尚未连接音乐平台':'平台连接';
      tag.textContent='连接音乐平台（'+hidden+'）';
      more.hidden=!hidden;
      sync.hidden=!connected;
      sync.disabled=!!state.mine.loading;
      sync.textContent=state.mine.loading?'同步中…':'同步歌单';
    }
    window.SystemPreferences={accounts};
    accounts();
  }
  function install(){
    levels();
    accountView();
    by('privacyRemote').onclick=e=>UiLayout.openDestination('tools:.remote-control-setting',{focusFrom:e.currentTarget});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});
  else install();
})();
