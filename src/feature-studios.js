(() => {
  'use strict';
  // 功能面板共用：打开时隐藏曲库主体并收起其他面板，关闭时还原。
  function hide(studio){if(!studio.hidden){studio.hidden=true;studio.dispatchEvent(new Event('ripple:studio-hide'));}}
  function open(studio) {
    if (typeof saveViewScroll === 'function') saveViewScroll('library');
    for (const id of ['aiRadioStudio', 'statsStudio', 'smartStudio', 'checkupStudio']) {
      const el = document.getElementById(id);
      if (el) { if(el===studio)el.hidden=false;else hide(el); }
    }
    const dock = document.querySelector('.personal-dock');
    if (dock) dock.hidden = true;
    document.getElementById('libraryList').hidden = true;
    const explorer=document.querySelector('.library-explorer');if(explorer)explorer.hidden=true;
    document.getElementById('librarySheet').hidden = true;
    const notice=document.getElementById('versionNotice');if(notice)notice.hidden=true;
    if (typeof requestAnimationFrame === 'function' && typeof restoreViewScroll === 'function') {
      requestAnimationFrame(() => restoreViewScroll('library'));
    }
  }
  function close(studio) {
    if (typeof saveViewScroll === 'function') saveViewScroll('library');
    hide(studio);
    document.getElementById('libraryList').hidden = false;
    const explorer=document.querySelector('.library-explorer');if(explorer)explorer.hidden=false;
    const dock = document.querySelector('.personal-dock');
    if (dock) dock.hidden = false;
    const notice=document.getElementById('versionNotice');if(notice)notice.hidden=false;
    if (typeof requestAnimationFrame === 'function' && typeof restoreViewScroll === 'function') {
      requestAnimationFrame(() => restoreViewScroll('library'));
    }
  }
  window.FeatureStudios = { open, close };
})();
