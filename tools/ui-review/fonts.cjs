'use strict';
module.exports=async({theme,go,runJS,e,click,snap,wait,change,test,press,escape})=>{
 await theme(process.env.RIPPLE_REVIEW_THEME||'dark','liquid');
 await go('standard');
 await runJS(()=>{
   state.autoHide=false;
   window.localFontReads=0;
   Object.defineProperty(window,'queryLocalFonts',{configurable:true,value:async()=>{
     window.localFontReads++;
     return [{family:'Consolas'},{family:'Consolas'},{family:'SimSun'},{family:'Georgia'},{family:'Unsafe;\\";}'}];
   }});
   ListeningStudio.openMenu('歌词字体',true);
 });
 await wait(500);
 const fontReport=await runJS(async()=>{
  const loaded=[];
  for(const [id,v] of Object.entries(LYRIC_FONTS)){
    if(!v.bundled)continue;
    const list=await document.fonts.load('400 44px '+v.family,'夜讀海风 彗星 éü Ω 8').catch(()=>[]);
    loaded.push([id,list.map(item=>item.family)]);
  }
  return loaded;
 });
 console.log(JSON.stringify(fontReport));
 test('font faces available offline',fontReport.length>=16&&fontReport.every(a=>a[1].length));
 test('no local read until requested', await e("localFontReads===0"));
 const reveal=async sel=>{await runJS(s=>document.querySelector(s).scrollIntoView({block:'center',behavior:'instant'}),sel);await wait(190)};
 await snap('library',150);
 await reveal('#localFontsButton');await click('#localFontsButton');await wait(330);
 test('one request, families only',await e("localFontReads===1&&document.querySelector('#localFonts select').length===3"));
 await reveal('#localFonts');await snap('families',220);
 await change('#localFonts select','Georgia');
 await wait(170);await snap('preview',160);
 test('trial separate',await e("!localStorage.getItem('ripple-added-lyric-families') && document.querySelector('#localFonts p').style.fontFamily.includes('Georgia')"));
 await click('#localFonts button');await wait(200);
 test('remembers only approved name',await e("localStorage.getItem('ripple-added-lyric-families')===JSON.stringify(['Georgia']) && LYRIC_FONTS[ListeningStudio.quickRead().font].label==='Georgia'"));
 test('choice in editor and captions',await e("[...document.querySelectorAll('#modeLyricFont,#desktopLyricFont,#desktopSubtitleFont,#subtitleFont')].every(s=>[...s.options].filter(o=>o.text==='Georgia').length===1)&&document.querySelectorAll('.type-choice[data-face^=local_]').length===1"));
 test('restores without scanning or changing other names',await e("(()=>{const faces={};LocalLyricFonts.restore(faces);return localFontReads===1&&Object.keys(faces).length===1&&faces[ListeningStudio.quickRead().font]?.label==='Georgia'})()"));
 await reveal('#modeLyricFont');await snap('local',220);
  await runJS(()=>{window.queryLocalFonts=()=>new Promise(resolve=>{window.completeFontList=resolve})});
  await reveal('#localFontsButton');await click('#localFontsButton');await wait(110);
  await runJS(()=>{
    const search=document.querySelector('#localFonts input');
    search.value='ri';search.dispatchEvent(new Event('input'));
    window.completeFontList([{family:'Arial'},{family:'Verdana'}]);
  });
  await wait(130);
  test('filters pending OS list without losing names',await e("document.querySelector('#localFonts select').value==='Arial'&&document.querySelector('#localFonts select').length===1"));
  await click('#localFontsButton');await click('#localFontsButton');await wait(100);
  await click('#localFontsButton');
  await e("window.completeFontList([{family:'Unconfirmed'}])");await wait(120);
  test('late result cannot reopen font menu or persist a name',await e("document.querySelector('#localFonts').hidden&&document.querySelector('#localFonts select').length===0&&localStorage.getItem('ripple-added-lyric-families')===JSON.stringify(['Georgia'])"));
};