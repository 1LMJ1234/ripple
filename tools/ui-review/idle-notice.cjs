'use strict';
module.exports=async({e,go,wait,runJS,call,test,click,snap})=>{
  await go('lyrics');
  await wait(650);
  const idle=()=>runJS(()=>{
    state.autoHide=true;state.focusHideHintShown=false;
    state.lastMouseMove=performance.now()-3550;
    document.activeElement?.blur();updateFocusVisibility();
    return [state.focusHidden,document.querySelector('#toast').classList.contains('show'),document.querySelector('#toastAction').dataset.owner];
  });
  const wake=x=>call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:140});
  await wait(2600);
  const first=await idle();console.log('hint',first);
  test('first idle notice appears',first[0]&&first[1]&&first[2]==='idle');
  await wait(300);await wake(73);await wait(40);
  test('waking immediately releases lyric area',await e("!state.focusHidden&&!document.querySelector('#toast').classList.contains('show')&&getComputedStyle(document.querySelector('#toast')).visibility==='hidden'"));
  await snap('wake',290);
  await idle();await e("toast('演示撤销',{owner:'queue',action:()=>window.__acted=true})");
  await wake(160);await wait(290);
  const again=await idle();
  test('next hint cannot replace actionable toast',again[0]&&again[1]&&again[2]==='queue');
  await wake(204);await wait(220);await click('#toastAction');
  test('undo still works after waking',await e('!!window.__acted'));
};