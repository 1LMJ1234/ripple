/* The server profile belongs to the main process. This window retains
   public connection state only, separate from a pending replacement. */
window.NavidromeAccount=(()=>{
  'use strict';
  const by=id=>document.getElementById(id);
  let profile={connected:false},revision=0,dialog,form,origin;
  let action='',confirm=false;
  function update({connected,username,server}){
    profile=connected?{connected:true,username,server}:{connected:false};
    by('navidromeAccount').classList.toggle('connected',!!connected);
    by('navidromeAccountAction').textContent=connected?'管理':'连接';
    by('navidromeAccountStatus').textContent=connected?'已连接 · '+username:'自托管音乐曲库';
    if(dialog.open){
      by('navidromeContext').textContent=connected?'已连接 · '+username:'连接私人曲库';
      by('navidromeDisconnect').hidden=!connected;
    }
    window.SourceBrowser?.sync();
  }
  function status(text='',kind=''){
    const node=by('navidromeFormStatus');
    node.dataset.kind=kind;
    node.textContent=text;
  }
  function ready(){
    status(profile.connected?'可以连接其他账号，成功后替换现有连接。':'连接后，账号信息将加密保存在此设备。');
  }
  function busy(name=''){
    action=name;
    form.setAttribute('aria-busy',String(!!name));
    for(const input of form.elements)if(input instanceof HTMLInputElement)input.readOnly=!!name||confirm;
    by('navidromeConnect').disabled=by('navidromeDisconnect').disabled=!!name;
    by('navidromeBack').disabled=by('navidromeClose').disabled=name==='disconnect';
    by('navidromeCancel').hidden=!confirm&&name!=='verify';
    by('navidromeCancel').disabled=name==='disconnect';
    by('navidromeCancel').textContent=name==='verify'?'取消验证':'取消';
    by('navidromeConnect').hidden=confirm;
    by('navidromeDisconnect').textContent=confirm?'确认断开':'断开连接';
  }
  function cancelVerify(){
    const token=++revision;
    by('navidromePassword').value='';
    busy();
    status('已取消验证。');
    void window.ripple.navidromeCancel().then(result=>{
      if(token!==revision)return;
      // The ping may have completed just before the cancellation IPC.
      if(profile.username!==result.username||profile.server!==result.server){
        update(result);
        if(dialog.open){populate();status('服务器已在取消前完成连接。')}
      }
    }).catch(()=>{if(token===revision)void refresh()});
  }
  function dismiss(){
    if(action==='disconnect')return;
    if(action==='verify')cancelVerify();
    by('navidromePassword').value='';
    confirm=false;busy();
    if(dialog.open)dialog.close();
  }
  function cancel(){
    if(confirm){confirm=false;busy();ready();by('navidromeDisconnect').focus();return;}
    if(action==='verify'){cancelVerify();by('navidromePassword').focus();return;}
    dismiss();
  }
  function populate(){
    by('navidromeServer').value=profile.server||'';
    by('navidromeUser').value=profile.username||'';
    by('navidromePassword').value='';
    by('navidromeDisconnect').hidden=!profile.connected;
    by('navidromeContext').textContent=profile.connected?'已连接 · '+profile.username:'连接私人曲库';
    ready();
  }
  function open(){
    if(dialog.open)return;
    origin=document.activeElement;
    by('navidromeBack').hidden=!by('sourceDialog').open;
    confirm=false;busy();populate();
    dialog.showModal();
    form.scrollTop=0;
    by('navidromeServer').focus({preventScroll:true});
  }
  async function refresh(){
    const token=revision;
    try{
      const result=await window.ripple.navidromeStatus();
      if(token!==revision)return;
      update(result);
      if(dialog.open&&!by('navidromeServer').value&&!by('navidromeUser').value&&!by('navidromePassword').value)populate();
      if(!result.connected&&state.onlineSource==='navidrome')selectOnlineSource('all',{empty:true});
    }catch{ /* A failed status check must not replace the active source. */ }
  }
  async function submit(event){
    event.preventDefault();
    if(action||confirm)return;
    const token=++revision;
    busy('verify');
    status('正在验证服务器与账号…');
    by('navidromeCancel').focus({preventScroll:true});
    const password=by('navidromePassword');
    try{
      const pending=window.ripple.navidromeConnect({
        server:by('navidromeServer').value,username:by('navidromeUser').value,password:password.value
      });
      password.value='';
      const result=await pending;
      if(token!==revision)return;
      if(result.error){status(result.error,'error');return;}
      update(result);
      busy();dismiss();
      if(by('sourceDialog').open)by('sourceDialog').close();
      selectOnlineSource('navidrome',{empty:true});
      if(state.activeView!=='online')switchView('online');
      OnlineWorkspace.focusSearch();
    }catch{
      if(token===revision)status('无法连接，请检查服务器地址后重试。','error');
    }finally{
      if(token===revision){
        password.value='';busy();
        if(dialog.open)password.focus();
      }
    }
  }
  async function disconnect(){
    if(action)return;
    if(!confirm){
      confirm=true;busy();
      status('断开后会移除此设备上保存的账号。');
      by('navidromeCancel').focus({preventScroll:true});return;
    }
    const token=++revision;
    busy('disconnect');
    status('正在断开连接…');
    try{
      const result=await window.ripple.navidromeDisconnect();
      if(token!==revision)return;
      if(result.error){status(result.error,'error');return;}
      update(result);
      if(state.onlineSource==='navidrome')selectOnlineSource('all',{empty:true});
      busy();dismiss();
    }catch{
      status('无法断开连接，请重试。','error');
    }finally{
      confirm=false;busy();
    }
  }
  function init(){
    if(dialog)return;
    dialog=by('navidromeDialog');
    form=by('navidromeForm');
    by('navidromeAccount').onclick=open;
    by('navidromeClose').onclick=by('navidromeBack').onclick=dismiss;
    by('navidromeCancel').onclick=cancel;
    by('navidromeDisconnect').onclick=disconnect;
    dialog.addEventListener('cancel',e=>{e.preventDefault();cancel()});
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      if(action==='verify')cancelVerify();
      form.reset();
      if(document.activeElement===document.body&&origin?.isConnected)origin.focus({preventScroll:true});
      origin=null;
    });
    form.addEventListener('submit',submit);
    void refresh();
  }
  return {init,open,get connected(){return profile.connected}};
})();
