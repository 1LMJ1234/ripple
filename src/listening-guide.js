/* First-use introduction. One local preference; no changes to playback. */
(() => {
  'use strict';
  const key='ripple-listening-guide-v1';
  const pages=[
    {tag:'01 / 设计思路',title:'让音乐成为空间',copy:'封面、文字与光影围绕正在听的歌展开。常用操作留在眼前，细节设置按用途收好。',kind:'space',notes:[['声音始终连贯','切换界面继续播放，不必重新开始。'],['界面为内容让路','沉浸字幕融入场景，移动鼠标可找回控制。']]},
    {tag:'02 / 浏览与播放',title:'找到音乐，再选择聆听方式',copy:'从左侧进入曲库、在线音乐或歌单；点歌播放后，在“音乐空间”选择适合此刻的视图。',kind:'browse',notes:[['拼贴选歌','在封面墙浏览与聚焦，选歌后的去向可在设置中调整。'],['一处播放控制','底部切歌、进度与音量；唱片室将常用控制融入唱机。']]},
    {tag:'03 / 交互逻辑',title:'先选类别，再调细节',copy:'右侧设置按声音、画面、歌词与舞台、工具、账号分类。二级选项在同一面板切换，路径清晰，随时返回。',kind:'settings',notes:[['选中状态保持一致','金色标记和小框表示当前选择；箭头表示还有下一级。'],['键盘各有所属','输入框负责文字，滑块负责微调；歌词阅读支持滚动。Esc 返回或收起菜单。']]},
    {tag:'04 / 开始聆听',title:'按你的习惯，慢慢调好',copy:'设置中的“使用介绍”随时可重新打开。你也可以让它在每次启动时出现。',kind:'listen',notes:[['轻松掌控','空格播放或暂停；Alt + 1…6 切换音乐空间。'],['舒适优先','画面设置可调粒子密度与材质，减少动态会停用装饰运动。']]}
  ];
  const details=[
    ['界面分为三层：左侧负责找音乐和进入工具；中央展示当前聆听内容；右侧设置负责调整声音、画面和歌词。同一首歌在不同空间中继续播放，模式切换不会重新载入音源。','沉浸画面保留原始背景，不再强行压暗下半屏。默认字影只衬托字形；遇到特别明亮的场景，可在“歌词与舞台 → 沉浸字幕”选择墨色文字，或开启局部柔光。'],
    ['标准：集中查看封面和播放信息。沉浸：为场景留白，鼠标离开后可自动隐藏控制。歌词阅读：滚动浏览整首歌词，点击句子从对应位置播放。歌词舞台：让镜头、文字与歌曲时间同步。','唱片室：从架上选择唱片，再放上唱机；唱针可以调整进度。队列拼贴：拖动封面墙、聚焦歌曲；在“空间与交互”中设定选歌后留在拼贴还是进入其他视图。'],
    ['设置先选择上方分类，再使用“切换项目”定位内容。聆听设计内部保留分类按钮；进入更深选项后，点击路径中的前一级或按左方向键返回。带箭头的条目进入下一层，带勾选和金色底色的是当前选择。','输入框优先输入文字，滑块优先微调数值；歌词阅读中的上下键用于滚动，封面墙中的方向键用于选歌。普通聆听时空格播放 / 暂停、左右切歌、上下调音量。Alt + 1…6 切换空间；Esc 按层返回，不会同时关闭多层。'],
    ['“歌词与舞台 → 沉浸字幕”可调整并列 / 居中 / 紧凑布局、字影、文字颜色、字号、行距、封面与辅助信息。隐藏封面后，字幕自动使用腾出的空间；短窗口会收起下一句以避免拥挤。','“画面 → 进场与布局”可选汇聚粒子或轻柔进场，调整时长、数量和播放栏疏密；预览只演示画面，不改变播放。点击或按键可随时结束进场。每页都有“恢复本页默认”，不会重置你的歌单或其他设置。']
  ];
  let prefs={seen:false,everyLaunch:false},dialog,step=0,previousFocus=null,timer=0,autoCancelled=false;
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved&&typeof saved==='object')prefs={seen:saved.seen===true,everyLaunch:saved.everyLaunch===true};}catch{}
  function save(){try{localStorage.setItem(key,JSON.stringify(prefs));return true;}catch{return false;}}
  function updatePreference(value){prefs.everyLaunch=value;save();document.querySelectorAll('[data-guide-repeat]').forEach(n=>n.checked=value);}
  function render(){
    const page=pages[step];dialog.querySelector('.guide-tag').textContent=page.tag;dialog.querySelector('#guideTitle').textContent=page.title;dialog.querySelector('.guide-copy').textContent=page.copy;
    const preview=dialog.querySelector('.guide-preview');preview.dataset.kind=page.kind;
    preview.innerHTML='<div class="guide-orbit"><i></i><i></i><i></i></div><div class="guide-scene"><span>R</span><div><b>听见，每一刻</b><small>声音 · 文字 · 光影</small><em></em></div></div><div class="guide-menu-demo"><span>声音</span><span class="chosen">画面 ✓</span><span>歌词 ›</span></div>';
    const notes=dialog.querySelector('.guide-notes');notes.replaceChildren();for(const[title,copy]of page.notes){const item=document.createElement('div'),h=document.createElement('strong'),p=document.createElement('p');h.textContent=title;p.textContent=copy;item.append(h,p);notes.append(item);}
    const extra=document.createElement('details');extra.className='guide-details';const summary=document.createElement('summary');summary.textContent='展开详细说明与操作示例';extra.append(summary);for(const copy of details[step]){const p=document.createElement('p');p.textContent=copy;extra.append(p);}notes.append(extra);
    dialog.querySelector('.guide-content').scrollTop=0;
    const dots=dialog.querySelector('.guide-steps');dots.replaceChildren();pages.forEach((p,i)=>{const b=document.createElement('button');b.type='button';b.textContent=String(i+1).padStart(2,'0');b.setAttribute('aria-label','第 '+(i+1)+' 页：'+p.title);b.setAttribute('aria-current',String(i===step));b.onclick=()=>{step=i;render();};dots.append(b);});
    dialog.querySelector('#guidePrevious').disabled=step===0;dialog.querySelector('#guideNext').textContent=step===pages.length-1?'开始聆听':'下一步';
    if(typeof motionAllowed==='function'&&motionAllowed())dialog.querySelector('.guide-body').animate([{opacity:.5,translate:'0 7px'},{opacity:1,translate:'0 0'}],{duration:230,easing:'cubic-bezier(.2,.7,.2,1)'});
  }
  function open(){autoCancelled=true;if(dialog.open)return;clearTimeout(timer);previousFocus=document.activeElement;step=0;render();dialog.showModal();dialog.querySelector('#guideNext').focus({preventScroll:true});}
  function close(){if(!dialog.open)return;prefs.seen=true;save();dialog.close();if(previousFocus?.isConnected&&previousFocus.getClientRects().length)previousFocus.focus({preventScroll:true});}
  function install(){
    dialog=document.createElement('dialog');dialog.id='listeningGuide';dialog.setAttribute('aria-labelledby','guideTitle');dialog.innerHTML='<header><span>RIPPLE / 欢迎聆听</span><button class="icon-button" type="button" id="guideClose" aria-label="关闭使用介绍">×</button></header><div class="guide-body"><div class="guide-preview" aria-hidden="true"></div><div class="guide-content"><small class="guide-tag"></small><h2 id="guideTitle"></h2><p class="guide-copy"></p><div class="guide-notes"></div></div></div><footer><label class="guide-repeat"><input type="checkbox" data-guide-repeat>每次启动时显示</label><nav class="guide-steps" aria-label="介绍进度"></nav><div class="guide-actions"><button class="secondary-button" id="guidePrevious" type="button">上一步</button><button class="primary-button" id="guideNext" type="button">下一步</button></div></footer>';
    document.body.append(dialog);dialog.querySelector('[data-guide-repeat]').checked=prefs.everyLaunch;
    dialog.querySelector('[data-guide-repeat]').onchange=e=>updatePreference(e.target.checked);
    dialog.querySelector('#guideClose').onclick=close;dialog.querySelector('#guidePrevious').onclick=()=>{if(step>0){step--;render();}};
    dialog.querySelector('#guideNext').onclick=()=>{if(step<pages.length-1){step++;render();}else close();};
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    window.addEventListener('keydown',e=>{if(dialog.open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}},true);
    dialog.addEventListener('keydown',e=>{if(e.key==='Tab')trapOverlayFocus(e,dialog);e.stopPropagation();});
    const section=document.createElement('section');section.id='listeningGuideSetting';section.className='setting';section.dataset.panelSection='tools';section.innerHTML='<h3>使用介绍</h3><p class="setting-note">设计思路、空间选择与交互逻辑，随时回顾。</p><button type="button" class="secondary-button" id="reopenListeningGuide">重新查看介绍</button><label class="guide-repeat"><input type="checkbox" data-guide-repeat>每次启动时显示介绍</label>';
    section.classList.toggle('panel-section-hidden',state.panelTab!=='tools');section.querySelector('button').onclick=open;section.querySelector('input').checked=prefs.everyLaunch;section.querySelector('input').onchange=e=>updatePreference(e.target.checked);document.getElementById('effectPanel').append(section);
    window.ListeningGuide={open,close,inspect:()=>({...prefs,step,open:dialog.open})};
    UiLayout.tabChanged(state.panelTab);
    const ready=async()=>{observer.disconnect();let context;try{context=await ripple.launchContext();}catch{return;}await window.EntryMotion?.finished;if(!autoCancelled&&context.showWelcome&&(!prefs.seen||prefs.everyLaunch))timer=setTimeout(open,250);};
    const observer=new MutationObserver(()=>{if(!document.body.classList.contains('app-booting'))void ready();});
    if(document.body.classList.contains('app-booting'))observer.observe(document.body,{attributes:true,attributeFilter:['class']});else void ready();
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
