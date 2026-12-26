(() => {
  'use strict';
  const $=s=>document.querySelector(s);
  let version='',ensuringStudio=false;
  function ensureStudio(){
    const section=$('#studioSettings');
    if(ensuringStudio||!ListeningStudio.ready||state.panelTab!=='listening'||section.classList.contains('settings-pane-hidden')||ListeningStudio.inspect().menuOpen)return;
    ensuringStudio=true;try{ListeningStudio.openMenu();}finally{ensuringStudio=false;}
  }
  function syncPrivacy(){
    const button=$('#accountPrivateQuick'),active=ExperienceTools.privateMode();
    const title=active?'关闭私密听歌':'开启私密听歌';
    if(button.getAttribute('aria-pressed')!==String(active))button.setAttribute('aria-pressed',String(active));
    if(button.textContent!==title)button.textContent=title;
  }
  function notice(){
    const kind=NavCore.announcement(version,localStorage.getItem('ripple-seen-version'));
    if(!kind)return;
    const card=document.createElement('section');card.id='versionNotice';card.className='version-notice';card.setAttribute('aria-label','本次更新');
    const title=document.createElement('strong');title.textContent=kind==='welcome'?'欢迎来到 Ripple':'本次更新 · '+version;
    const copy=document.createElement('p');copy.textContent=kind==='welcome'?'导入音乐 · 挑选歌词舞台 · 调整个人听感':'按钮随触点亮起，切歌和收藏各有自己的光迹。';
    const go=document.createElement('button');go.type='button';go.className='secondary-button';go.textContent='看看设置';
    go.onclick=()=>kind==='welcome'?UiLayout.openDestination('audio:.sound-lab-setting'):UiLayout.openDestination('visual:.material-layout-setting');
    const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭本次更新');close.onclick=()=>{try{localStorage.setItem('ripple-seen-version',version);card.remove();}catch{toast('更新提示暂时无法保存关闭状态');}};
    card.append(title,copy,go,close);$('#libraryDiscovery').append(card);
  }
  function init(){
    $('#sidebarSettings').onclick=event=>UiWorkflow.resume(event.currentTarget);
    const fallback=document.createElement('button');fallback.id='globalSettings';fallback.type='button';fallback.className='secondary-button';fallback.textContent='设置';fallback.setAttribute('aria-label','打开设置');fallback.title='打开设置 · 移动鼠标可唤回其他控制';fallback.onclick=()=>UiWorkflow.resume(fallback);document.body.append(fallback);
    $('#accountPrivateQuick').onclick=()=>ExperienceTools.setPrivate(!ExperienceTools.privateMode());
    NavTerms.apply();
    const lift=node=>{if(node.matches?.('.scene-card,.theme,.ambient-preset-grid button,.playlist-card,.quick-card'))node.classList.add('lift-hover');for(const child of node.querySelectorAll?.('.scene-card,.theme,.ambient-preset-grid button,.playlist-card,.quick-card')||[])child.classList.add('lift-hover');};lift(document.body);
    new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)lift(node);}).observe($('#mineView'),{childList:true,subtree:true});
    document.addEventListener('ripple:privacy-changed',syncPrivacy);
    void ripple.appVersion().then(value=>{version=value;notice();}).catch(()=>{});syncPrivacy();
  }
  window.NavUI={sync:syncPrivacy,ensureStudio};document.addEventListener('DOMContentLoaded',init,{once:true});
})();
