'use strict';
module.exports=async({evaluate:ev,assert,wait,seek,capture,report})=>{
 const song=require('../src/assets/audio/tidal-notes.json');
 const lines=[...song,...song].map(({text},i)=>({text,t:.12+.32*i}));
 await ev(`(async()=>{await EntryMotion.finished;Appearance.set('dark');
    setPlaybackIntent(false);audio.pause();await ListeningDesign.go('stage');
    const t=state.tracks[state.current];
    Object.assign(t,{title:'潮光手记',artist:'Ripple',coverUrl:new URL('assets/beacon-evening.jpg',location.href).href});
    setLyrics(${JSON.stringify(lines)},'');requestVisualPreview();})()`);
 const inspect=`(()=>{
  const book=document.querySelector('.bound-book:not(.book-prepared):not(.book-edition-outgoing)');
  const current=book?.querySelector('.book-text-row.book-current .book-verse');
  if(!current)return {};
  const r=current.getBoundingClientRect(),page=book.getBoundingClientRect();
  return {text:current.textContent,style:book.dataset.print,
    shown:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight,
    left:page.left,right:innerWidth-page.right,top:page.top,bottom:innerHeight-page.bottom,
    filler:!!book.querySelector('.book-prose'),columns:book.querySelectorAll('.book-leaf').length};
 })()`;
 report.prints={};
 for(const [id,n] of [['lyric_book',2],['lyric_paper',3]]){
   await ev("ListeningStudio.chooseScenicStage('"+id+"')");
   await wait(760);
   await ev("setLyrics("+JSON.stringify(lines)+",'');requestVisualPreview();true");
   const observations=[];
   for(const index of [0,5,8,11,16]){
    await seek(lines[index].t+.16);
    // The calibration fixture's asynchronous metadata marks it instrumental.
    // Install the timed text after that transition, before sampling the DOM.
    if(index===0){
      await wait(440);
      await ev("setLyrics("+JSON.stringify(lines)+",'');requestVisualPreview();true");
    }
    await wait(240);
    const s=await ev(inspect);

    observations.push(s);
    if(index===5||index===11)await capture(id+'-'+index);
    console.log(id,index,s.text,Math.round(s.top),Math.round(s.bottom));
    assert(s.style===id&&s.columns===n&&s.shown&&s.text===lines[index].text,'current lyrics after seek '+id+' '+index);
    assert(!s.filler&&Math.min(s.left,s.top,s.right,s.bottom)>0,'full paper and only the song '+id+' '+index);
   }
   report.prints[id]=observations;
 }
};