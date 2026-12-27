/* Loaded with the editor. The draft, gallery and export paths stay in
   CreativeStudio. A section switch never replaces a field or its selection. */
(() => {
  'use strict';
  const sections=[
    ['picture','画面'],['layout','构图'],['text','文字'],['works','保存']
  ];
  const templates=[
    ['quiet','留白壁纸','用短句点缀风景'],
    ['lyric','歌词画笺','让歌词成为主角'],
    ['sleeve','封面海报','加入当前歌曲封面']
  ];
  function create(){
    const dialog=document.createElement('dialog');
    dialog.id='creativeStudio';
    dialog.setAttribute('aria-labelledby','creativeHeading');
    dialog.innerHTML=`
      <header class="creative-header">
        <h2 id="creativeHeading">氛围工坊</h2>
        <div class="creative-draft-state">
          <span id="creativeDraftStatus" role="status" aria-live="polite">本机草稿</span>
          <button id="creativeDraftRetry" type="button" hidden>重试保存</button>
        </div>
        <div class="creative-history" role="group" aria-label="文字与构图历史">
          <button id="creativeUndo" type="button" title="撤销文字与构图" aria-label="撤销文字与构图">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4 3 9l5 5M4 9h10a5.5 5.5 0 0 1 0 11h-4"/></svg>
          </button>
          <button id="creativeRedo" type="button" title="重做文字与构图" aria-label="重做文字与构图">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 4 5 5-5 5M20 9H10a5.5 5.5 0 0 0 0 11h4"/></svg>
          </button>
        </div>
        <button id="creativeGalleryToggle" type="button" aria-pressed="false" aria-controls="creativeGallery">作品集</button>
        <button id="creativeImport" type="button">打开工程</button>
        <button id="creativeClose" type="button" aria-label="关闭氛围工坊">×</button>
      </header>
      <section id="creativeGallery" aria-label="本地作品集" hidden>
        <header><h3>本地作品集</h3><p id="creativeLibraryInfo" role="status"></p></header>
        <div id="creativeWorks"></div>
      </section>
      <div class="creative-body">
        <section id="creativeStage" aria-label="作品预览">
          <div class="creative-space">
            <div class="creative-preview-wrap">
              <canvas id="creativePreview" aria-label="氛围作品画面" aria-describedby="creativePanHelp"></canvas>
              <div class="creative-guides" hidden></div>
            </div>
          </div>
          <p id="creativeSource"></p>
          <p id="creativeTruncation" role="status" hidden></p>
        </section>
        <aside class="creative-controls" aria-label="构图与文字设置">
          <div role="tablist" aria-label="编辑项目">
            ${sections.map(([id,name])=>`<button role="tab" type="button" id="art-tab-${id}" data-studio-tab="${id}" aria-controls="art-${id}">${name}</button>`).join('')}
          </div>
          <section id="art-picture" role="tabpanel" aria-labelledby="art-tab-picture">
            <div class="creative-templates">
              ${templates.map(([id,name,note])=>`
                <button type="button" data-template="${id}">
                  <canvas aria-hidden="true"></canvas><span>${name}<small>${note}</small></span>
                </button>`).join('')}
            </div>
            <button id="creativeCapture" type="button" class="creative-wide">重新取景</button>
          </section>
          <section id="art-layout" role="tabpanel" aria-labelledby="art-tab-layout" hidden>
            <label>输出比例
              <select data-design="format" aria-label="作品输出尺寸">
                <option value="desktop">桌面 · 1920 × 1080</option><option value="wide">宽屏 · 2560 × 1440</option>
                <option value="portrait">竖版 · 1080 × 1920</option><option value="square">方形 · 1080 × 1080</option>
              </select>
            </label>
            <div class="creative-pair">
              <label>文字位置<select data-design="position"><option value="left">左侧</option><option value="center">居中</option><option value="right">右侧</option></select></label>
              <label>文字明暗<select data-design="tone"><option value="dark">浅色文字</option><option value="light">深色文字</option></select></label>
            </div>
            <label class="creative-check">图标留白参考<input id="creativeGuideToggle" type="checkbox" aria-describedby="creativeGuideNote"></label>
            <p id="creativeGuideNote" hidden>左侧为桌面图标留白，参考线不会导出</p>
            <details>
              <summary>取景微调</summary>
              <p id="creativePanHelp">画面超出边框时可拖动取景，按 Esc 取消本次拖动。</p>
              ${[['zoom','缩放',100,180],['panX','水平取景',0,100],['panY','垂直取景',0,100],['shade','衬底强度',0,80]]
                .map(([id,label,min,max])=>`<label>${label}<output data-for="${id}"></output><input aria-label="${label}" type="range" min="${min}" max="${max}" data-design="${id}"></label>`).join('')}
            </details>
          </section>
          <section id="art-text" role="tabpanel" aria-labelledby="art-tab-text" hidden>
            <button id="creativeFillSong" type="button" class="creative-wide">带入当前歌曲与歌词</button>
            <label>标题<textarea id="creativeTitle" rows="2" maxlength="90" data-design="title"></textarea></label>
            <label hidden>歌词或短句<textarea id="creativeQuote" rows="3" maxlength="240" data-design="quote"></textarea></label>
            <label>副标题<input maxlength="150" data-design="subtitle"></label>
            <label>落款<input maxlength="120" data-design="note" placeholder="日期、地点，或留空"></label>
            <label>字体<select data-design="font"><option value="serif">书页 · 衬线</option><option value="sans">清简 · 无衬线</option></select></label>
            <label class="creative-check">显示 Ripple 小标<input type="checkbox" data-design="showCredit"></label>
          </section>
          <section id="art-works" role="tabpanel" aria-labelledby="art-tab-works" hidden>
            <label>作品名称<input id="creativeWorkName" maxlength="60" placeholder="留空时使用标题或短句"></label>
            <button id="creativeKeep" type="button" class="creative-wide">存入本地作品集</button>
            <button id="creativeArtworkPresent" type="button" class="creative-wide" data-needs-image>展映这幅作品</button>
            <p>自动草稿只保留最后一次编辑。存入作品集可随时回到这一版。</p>
            <details>
              <summary>场景展映设置</summary>
              <label class="creative-check">显示时钟<input id="creativeDeskClock" type="checkbox"></label>
              <label>展映短句<input id="creativeDeskNote" maxlength="80"></label>
              <p>场景随播放变化，作品保持定格。按 Esc 退出展映。</p>
            </details>
          </section>
        </aside>
      </div>
      <footer>
        <span id="creativeStatus" role="status" aria-live="polite"></span>
        <button id="creativePresent" type="button">场景展映</button>
        <button id="creativeSaveProject" type="button" data-needs-image>保存工程</button>
        <button id="creativeExport" type="button" class="creative-primary" data-needs-image>导出 PNG</button>
      </footer>`;
    const host=document.createElement('section');
    host.id='creativeDesk';host.hidden=true;
    host.setAttribute('aria-label','留白展映');
    host.innerHTML=`
      <canvas id="creativeDeskArt" aria-label="正在展映的作品" hidden></canvas>
      <div class="creative-desk-caption">
        <div id="creativeClock"><time id="creativeClockTime"></time><span id="creativeClockDate"></span></div>
        <p id="creativeDeskCaption"></p>
      </div>
      <div class="creative-desk-tools">
        <span id="creativeDeskMode">窗口展映 · Esc 返回</span>
        <button id="creativeDeskMake" type="button">取景创作</button><button id="creativeDeskExit" type="button">结束展映</button>
      </div>`;
    document.body.append(dialog,host);

    const tabs=Array.from(dialog.querySelectorAll('[data-studio-tab]'));
    const pages=Array.from(dialog.querySelectorAll('[role=tabpanel]'));
    let current=-1;
    function select(id,focus=false){
      const index=tabs.findIndex(t=>t.dataset.studioTab===id);
      if(index<0)return;
      const old=current;current=index;
      tabs.forEach((tab,i)=>{
        tab.tabIndex=index===i?0:-1;
        tab.setAttribute('aria-selected',String(index===i));
        pages[i].hidden=index!==i;
      });
      if(focus)tabs[index].focus({preventScroll:true});
      if(old!==-1&&old!==current)UiMotion.content(pages[index],Math.sign(index-old));
    }
    tabs.forEach(tab=>tab.onclick=()=>select(tab.dataset.studioTab,true));
    function step(e){
        if(!tabs.includes(e.target))return false;
        const step={ArrowLeft:-1,ArrowRight:1,Home:-current,End:tabs.length-1-current}[e.key];
        if(step===undefined||e.altKey||e.ctrlKey||e.metaKey)return;
        e.stopPropagation();e.preventDefault();
        select(tabs[(current+step+tabs.length)%tabs.length].dataset.studioTab,true);
        return true;
    }
    select('picture');
    const guide=dialog.querySelector('#creativeGuideToggle');
    guide.onchange=()=>{
      for(const node of dialog.querySelectorAll('.creative-guides,#creativeGuideNote'))node.hidden=!guide.checked;
    };
    return {dialog,select,step,active:()=>tabs[current].dataset.studioTab};
  }
  window.CreativeLayout={create};
})();
