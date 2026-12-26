'use strict';
// This exercise uses only the fresh Electron profile allocated by ui-review.
module.exports=async function preferenceReturn({test,go,wait,runJS,snap,click,press,call,start,stop,page,close,report}){
  const audit=report.preferences=[];
  const width=async w=>{
    await call('Emulation.setDeviceMetricsOverride',{width:w,height:w>1000?860:620,deviceScaleFactor:w>1000?1:1.5,mobile:false});
    await wait(570);
  };
  const settle=async()=>require('./workspace-settled.cjs')(runJS);
  const boot=async()=>{
    await stop();
    await start();
    await wait(550);
    await width(1480);
  };
  const state=async(name,expect)=>{
    const s=await runJS(()=>({
      appearance:Appearance.preference, theme:document.documentElement.dataset.theme,
      saved:localStorage.getItem('ripple-theme-preference'),palette:localStorage.getItem('ripple-theme'),
      layout:document.getElementById('settingsLayout').value,
      shown:document.getElementById('effectPanel').dataset.settingsLayout,
      selected:document.querySelector('[data-appearance][aria-pressed=true]')?.dataset.appearance,
    }));
    console.log(name,JSON.stringify(s));
    audit.push({name,...s});
    test(name,s.selected===s.appearance&&Object.entries(expect).every(([k,v])=>s[k]===v));
  };
  const choose=async name=>{
    await page('visual:.material-layout-setting');await settle();
    await click('[data-appearance='+name+']');await wait(210);
  };
  const picker=async(name,open,expected)=>{
    const result=await runJS(()=>{
      const sel=document.querySelector('#settingsLayout');
      const rect=n=>{
        const {x,y,width,height}=n.getBoundingClientRect();
        return {x,y,width,height};
      };
      const list=[...document.querySelectorAll('select:not([multiple],[size]:not([size="1"]))')];
      const conflicts=list.filter(n=>getComputedStyle(n).appearance!=='base-select'||
        getComputedStyle(n,'::picker(select)').appearance!=='base-select').map(n=>n.id||n.dataset.tool);
      return {
        host:rect(sel),options:[...sel.options].map(rect),open:sel.matches(':open'),
        conflicts,total:list.length,innerWidth,innerHeight,choice:sel.value,
        clipped:sel.scrollWidth>sel.clientWidth+1,
      };
    });
    console.log(name,JSON.stringify(result));
    audit.push({name,...result});
    const {host,options,conflicts,innerWidth,innerHeight}=result;
    test(name+' uses the shared menu',result.total>20&&!conflicts.length&&result.open===open&&result.choice===expected);
    if(!open)return;
    test(name+' fits each unfolded menu item',host.width>0&&!result.clipped&&options.length===3&&
      options.every((r,i)=>r.width>90&&r.height>=36&&r.x>=0&&r.x+r.width<=innerWidth+1&&
        r.y>=0&&r.y+r.height<=innerHeight+1&&(!i||r.y>=options[i-1].y+options[i-1].height-1)));
  };
  const openLayout=async()=>{await click('#settingsLayout');await wait(290)};
  const enter=async()=>{await press('Enter','Enter',13);await settle()};
  // The shared fixture has already selected a lighting palette. Recreate a
  // first launch with no previous preference. No global storage is cleared.
  await runJS(()=>{
    localStorage.removeItem('ripple-theme');localStorage.removeItem('ripple-theme-preference');
  });
  await boot();
  await state('Clean launch uses light and writes no palette keys',{appearance:'light',theme:'light',saved:null,palette:null});
  await choose('light');
  await state('Clicking the current default counts as an explicit choice',{saved:'light',theme:'light',palette:null});
  await close();
  await runJS(()=>applyTheme('reeds'));
  await boot();
  await state('An explicit light choice survives an ambient palette',{saved:'light',theme:'light',palette:'reeds'});
  await page('visual:#entryLayoutSettings');await settle();
  await openLayout();await picker('wide',true,'page');await snap('layout-wide',80);
  await press('End','End',35);await enter();
  await state('Keyboard chooses the floating sheet',{layout:'float',shown:'float'});
  await width(760);await settle();
  await state('Narrow page leaves the preferred floating layout intact',{layout:'float',shown:'page'});
  await openLayout();await picker('narrow',true,'float');await snap('layout-narrow',80);
  await press('ArrowUp','ArrowUp',38);await enter();
  await state('Side panel choice survives the narrow window',{layout:'side',shown:'page'});
  await width(1480);await settle();
  await state('Side panel returns as soon as it fits',{layout:'side',shown:'side'});
  await openLayout();await picker('side',true,'side');
  await press('Escape','Escape',27);await settle();
  await picker('escape',false,'side');
  await choose('dark');
  await boot();
  await state('Explicit dark appearance and side panel survive restart',{appearance:'dark',theme:'dark',saved:'dark',layout:'side',palette:'reeds'});
  await choose('system');
  await boot();
  for(const value of ['dark','light']){
    await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value}]});
    await wait(290);
    await state('Follow the system through '+value,{appearance:'system',theme:value,saved:'system',palette:'reeds'});
  }
  await runJS(()=>localStorage.removeItem('ripple-theme-preference'));
  await boot();
  await state('A historical palette alone remains dark without changing its value',{saved:null,appearance:'dark',theme:'dark',palette:'reeds'});
  await choose('dark');
  await state('Explicitly keeping historical dark persists the choice',{saved:'dark',palette:'reeds'});
  await runJS(()=>{localStorage.removeItem('ripple-theme');localStorage.removeItem('ripple-theme-preference')});
  await boot();
  await runJS(()=>applyTheme('reeds'));
  await boot();
  await state('First palette alone on a new installation preserves light',{appearance:'light',theme:'light',saved:'light',palette:'reeds'});
  await go('lyrics');
  await click('#duetTuneLyrics');await settle();
  await picker('reader',false,'side');
  await click('#playerTuning select[data-tool=reading-layout]');
  await wait(185);
  await press('End','End',35);await press('Enter','Enter',13);
  test('Last reading layout can be selected',await runJS(()=>MusicSpace.style==='turnscale'));
};