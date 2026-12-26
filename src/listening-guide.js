/* First-use introduction. Playback starts only on explicit selection. */
(() => {
  'use strict';
  const key='ripple-listening-guide-v1';
  const pages=[
    {tag:'01 / 试一首歌',title:'从潮声开始',kind:'space',caption:'潮光手记',sub:'RIPPLE ORIGINAL',action:'播放原声',
      copy:'用一段 54 秒的原创器乐听听 Ripple。内置无损音频，离线也能播放。',
      notes:[['指尖的光','在封面边轻轻划过，让光粒沿着手势散开。'],['换个空间','点「音乐空间」切到沉浸、歌词舞台或唱片室，音乐会接着播放。']]},
    {tag:'02 / 找音乐',title:'一次搜，三家选',kind:'browse',caption:'一起搜',sub:'ONLINE MUSIC',action:'打开一起搜',
      copy:'输入歌名或歌手，按回车同时搜索网易云、QQ 音乐和酷狗。点平台名就能筛选。',
      notes:[['整曲还是试听','点「核时长」确认播放范围。遇到「需登录」可直接连接自己的账号。'],['也可以听本地音乐','把音频文件拖进窗口，或在本地曲库中导入文件夹。']]},
    {tag:'03 / 调声音',title:'听见远近和方向',kind:'settings',caption:'声场与环绕',sub:'SOUND LAB',action:'打开声音实验室',
      copy:'自然让人声靠近，现场向两侧展开，影院强调纵深。单曲页右上角的箭头可以快速切换。',
      notes:[['保留喜欢的音色','快选声场会保留音色和均衡器。耳机和音箱可分别保存设置。'],['试试拖动','在声场图上左右拖动改变朝向，上下拖动调整纵深。']]},
    {tag:'04 / 看光影',title:'让光随乐句起伏',kind:'listen',caption:'粒子消散',sub:'LIGHT & MOTION',action:'预览消散',
      copy:'在单曲页点波纹图标，切换流动、静止和关闭。音乐段落和封面会改变光影，画面不会改动音色。',
      notes:[['试一试关窗动效','预览会自动回到播放器，按 Esc 可提前结束。关闭到托盘沿用你的设置。'],['随时回来看','在设置的「使用介绍」里重新打开这些页面。']]}
  ];
  const details=[
    ['空格键播放或暂停，左右方向键切歌，上下方向键调音量。Alt + 1 至 6 可切换音乐空间。','在歌词阅读中点击某句可以跳到对应时刻。在唱片室里，可以拖动唱针调整进度。'],
    ['「已核整曲」表示音频实际时长与平台标注相符。平台明确提供的片段或明显短于歌曲的音频会标为「试听」。可用音质和播放权限由平台决定。','在「更多音源」中可以找到电台、播客、私人曲库和其他音乐。选「浏览布局」可以改为网格或拼贴。'],
    ['点击声道名称可单独试听短音。用「对比上一版」来回比较最近一次调整，或点击「调音已开」暂时停用实验室调音。','在「设备与听感」中可以选择输出设备、分别调节左右耳，并设置单声道聆听。单声道下会停用环绕。'],
    ['在「画面 → 进场与布局」调整进场动画和播放栏疏密。舒适动效、系统减少动态效果或特效强度为零时，关窗会跳过粒子动画。','「歌词与舞台 → 沉浸字幕」提供字号、行距、字影和辅助信息。鼠标移开可让控制栏收起。']
  ];
  function illustration(page){
    const art=page.kind==='browse'?'<div class="guide-sleeves" aria-hidden="true">'+
      ['tide','evening','coast'].map((id,index)=>'<img src="'+(index===1?'assets/beacon-evening.jpg':RecordArt.artwork({id}))+'" alt="" draggable="false">').join('')+'</div>':
      page.kind==='settings'?'<div class="guide-space" aria-hidden="true">'+['natural','stage','cinema'].map(id=>
        '<span data-guide-room="'+id+'">'+SoundStage.roomMark(id)+'</span>').join('')+'</div>':
      '<div class="guide-lights" aria-hidden="true">'+Array.from({length:21},(_,i)=>
        '<i style="--x:'+(4+i*37%92)+'%;--y:'+(5+i*13%54)+'%;--n:'+i+'"></i>').join('')+'</div>';
    return art+'<div class="guide-feature"><small>'+page.sub+'</small><b>'+page.caption+
      '</b><button type="button" id="guideTry">'+page.action+'<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M3 10h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>';
  }
  function tryFeature(kind){
    close();closePanel();
    if(kind==='space')void SourceBrowser.original();
    else if(kind==='browse'){switchView('online');void SourceBrowser.pick('mix');}
    else if(kind==='settings')void SoundLab.open();
    else if(!motionAllowed())toast('当前已减少动态效果，关闭窗口时会跳过动画');
    else requestAnimationFrame(()=>void WindowMotion.previewExit());
  }
  let prefs={seen:false,everyLaunch:false},dialog,step=0,previousFocus=null,timer=0,autoCancelled=false;
  try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved&&typeof saved==='object')prefs={seen:saved.seen===true,everyLaunch:saved.everyLaunch===true};}catch{}
  function save(){try{localStorage.setItem(key,JSON.stringify(prefs));return true;}catch{return false;}}
  function updatePreference(value){prefs.everyLaunch=value;save();document.querySelectorAll('[data-guide-repeat]').forEach(n=>n.checked=value);}
  function render(){
    const page=pages[step];dialog.querySelector('.guide-tag').textContent=page.tag;dialog.querySelector('#guideTitle').textContent=page.title;dialog.querySelector('.guide-copy').textContent=page.copy;
    const preview=dialog.querySelector('.guide-preview');preview.dataset.kind=page.kind;
    preview.innerHTML=illustration(page);preview.removeAttribute('aria-hidden');
    preview.querySelector('#guideTry').onclick=()=>tryFeature(page.kind);
    const notes=dialog.querySelector('.guide-notes');notes.replaceChildren();for(const[title,copy]of page.notes){const item=document.createElement('div'),h=document.createElement('strong'),p=document.createElement('p');h.textContent=title;p.textContent=copy;item.append(h,p);notes.append(item);}
    const extra=document.createElement('details');extra.className='guide-details';const summary=document.createElement('summary');summary.textContent='展开详细说明与操作示例';extra.append(summary);for(const copy of details[step]){const p=document.createElement('p');p.textContent=copy;extra.append(p);}notes.append(extra);
    dialog.querySelector('.guide-content').scrollTop=0;
    const dots=dialog.querySelector('.guide-steps');
    if(!dots.childElementCount)pages.forEach((p,i)=>{
      const b=document.createElement('button');
      b.type='button';b.textContent=String(i+1).padStart(2,'0');
      b.setAttribute('aria-label','第 '+(i+1)+' 页 · '+p.title);b.onclick=()=>{step=i;render();};dots.append(b);
    });
    Array.from(dots.children).forEach((b,i)=>b.setAttribute('aria-current',String(i===step)));
    dialog.querySelector('#guidePrevious').disabled=step===0;dialog.querySelector('#guideNext').textContent=step===pages.length-1?'开始聆听':'下一步';
    if(typeof motionAllowed==='function'&&motionAllowed())dialog.querySelector('.guide-body').animate([{opacity:.5,translate:'0 7px'},{opacity:1,translate:'0 0'}],{duration:230,easing:'cubic-bezier(.2,.7,.2,1)'});
  }
  function open(){autoCancelled=true;if(dialog.open)return;clearTimeout(timer);previousFocus=document.activeElement;step=0;render();dialog.showModal();dialog.querySelector('#guideNext').focus({preventScroll:true});}
  function close(){if(!dialog.open)return;prefs.seen=true;save();dialog.close();if(previousFocus?.isConnected&&previousFocus.getClientRects().length)previousFocus.focus({preventScroll:true});}
  function install(){
    dialog=document.createElement('dialog');dialog.id='listeningGuide';dialog.setAttribute('aria-labelledby','guideTitle');dialog.innerHTML='<header><span>RIPPLE / 欢迎聆听</span><button class="icon-button" type="button" id="guideClose" aria-label="关闭使用介绍">×</button></header><div class="guide-body"><div class="guide-preview" aria-hidden="true"></div><div class="guide-content"><small class="guide-tag"></small><h2 id="guideTitle" aria-live="polite"></h2><p class="guide-copy"></p><div class="guide-notes"></div></div></div><footer><label class="guide-repeat"><input type="checkbox" data-guide-repeat>每次启动时显示</label><nav class="guide-steps" aria-label="介绍进度"></nav><div class="guide-actions"><button class="secondary-button" id="guidePrevious" type="button">上一步</button><button class="primary-button" id="guideNext" type="button">下一步</button></div></footer>';
    document.body.append(dialog);dialog.querySelector('[data-guide-repeat]').checked=prefs.everyLaunch;
    dialog.querySelector('[data-guide-repeat]').onchange=e=>updatePreference(e.target.checked);
    dialog.querySelector('#guideClose').onclick=close;dialog.querySelector('#guidePrevious').onclick=()=>{if(step>0){step--;render();}};
    dialog.querySelector('#guideNext').onclick=()=>{if(step<pages.length-1){step++;render();}else close();};
    dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
    window.addEventListener('keydown',e=>{if(dialog.open&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();}},true);
    dialog.addEventListener('keydown',e=>{if(e.key==='Tab')trapOverlayFocus(e,dialog);e.stopPropagation();});
    const section=document.createElement('section');section.id='listeningGuideSetting';section.className='setting';section.dataset.panelSection='tools';section.dataset.psPage='help';
    section.innerHTML='<div class="ps-action"><div class="ps-copy"><h3>播放器导览</h3><p class="setting-note">查看找歌、调整声场和切换画面的操作。</p></div><button type="button" class="secondary-button" id="reopenListeningGuide">重新查看介绍</button></div><label class="guide-repeat"><input type="checkbox" data-guide-repeat><span class="ps-label">每次启动时显示介绍</span></label>';
    section.classList.toggle('panel-section-hidden',state.panelTab!=='tools');section.querySelector('button').onclick=open;section.querySelector('input').checked=prefs.everyLaunch;section.querySelector('input').onchange=e=>updatePreference(e.target.checked);document.getElementById('effectPanel').append(section);
    window.ListeningGuide={open,close,inspect:()=>({...prefs,step,open:dialog.open})};
    UiLayout.tabChanged(state.panelTab);
    const ready=async()=>{observer.disconnect();let context;try{context=await ripple.launchContext();}catch{return;}await window.EntryMotion?.finished;if(!autoCancelled&&context.showWelcome&&(!prefs.seen||prefs.everyLaunch))timer=setTimeout(open,250);};
    const observer=new MutationObserver(()=>{if(!document.body.classList.contains('app-booting'))void ready();});
    if(document.body.classList.contains('app-booting'))observer.observe(document.body,{attributes:true,attributeFilter:['class']});else void ready();
  }
  document.addEventListener('DOMContentLoaded',install,{once:true});
})();
