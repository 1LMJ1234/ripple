'use strict';
module.exports=async function choices({theme,go,e,wait,click,press,runJS,test,snap,escape,over,rect,send,call,report}){
 await call('Network.enable');
 await call('Network.setBlockedURLs',{urls:['http://*','https://*']});
 await theme(process.env.RIPPLE_REVIEW_THEME||'light',process.env.RIPPLE_REVIEW_MAT||'liquid');
 await go('immersive');
 await wait(300);
 await e("PlayerTuning.open('lyrics',document.querySelector('#duetTuneLyrics'))");
 await wait(480);
 const field='#playerTuning select[data-tool=font]',entry='#playerTuning select[data-tool=appearance]';
 const status=async sel=>runJS(sel=>{
  const d=document.querySelector(sel),opt=d.querySelector('option:checked'),r=d.getBoundingClientRect(),or=opt.getBoundingClientRect(),p=getComputedStyle(d,'::picker(select)');
  return {support:CSS.supports('appearance:base-select'),appearance:getComputedStyle(d).appearance,drop:p.appearance,width:p.width,value:d.value,open:d.matches(':open'),focus:document.activeElement?.tagName,area:[r.x,r.y,r.width,r.height].map(Math.round),row:[or.x,or.y,or.width,or.height].map(Math.round),count:d.options.length,proof:document.querySelector('.qt-verse')?.style.fontFamily,page:!document.querySelector('#playerTuning').hidden}
 },sel);
 const placement=async (name,selector)=>{
   const pos=await runJS(sel=>{
     const el=document.querySelector(sel),current=el.selectedOptions[0],row=current.getBoundingClientRect();
     const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::picker(select)');
     const first=el.options[0].getBoundingClientRect(),h=parseFloat(p.height);
     const panel=document.querySelector('.qt-proof').getBoundingClientRect();
     const bar=document.querySelector('#playerView .transport').getBoundingClientRect();
     const bottom=row.top<r.top?r.top-6:r.bottom+6+h;
     return {control:[r.top,r.bottom],active:[row.top,row.bottom],first:first.y,picker:[bottom-h,bottom],row:row.height,
       min:panel.bottom,max:bar.top,area:p.positionArea,tries:p.positionTryFallbacks,order:p.positionTryOrder};
   },selector);
   (report.placement??={})[name]=pos;
   test(name+' options stay between the live sample and visible player',pos.picker[0]>=pos.min-1&&pos.picker[1]<=pos.max+1);
   test(name+' keeps at least three whole options',pos.row>=36&&pos.picker[1]-pos.picker[0]>=pos.row*3+12);
   console.log('choice fit',name,JSON.stringify(pos));
 };
 const base=await status(field);
 console.log('base',JSON.stringify(base));
 await snap('tuning',150);
 test('trigger and top layer use the same picker',base.appearance==='base-select'&&base.drop===base.appearance);
 await click(field);await wait(220);console.log('opened',JSON.stringify(await status(field)));
 const expanded=await status(field);
 test('long font list attached and inside the window',expanded.open&&expanded.count>=25&&Math.abs(parseFloat(expanded.width)-expanded.area[2])<=1&&expanded.row[3]>=36);
 await placement('font',field);await snap('font',100);
 await press('ArrowDown','ArrowDown',40);console.log('browsed',JSON.stringify(await status(field)));
 const beforeEscape=await status(field);
 test('browsing previews fonts without change',beforeEscape.value===base.value&&beforeEscape.proof!==base.proof);
 await snap('browse',120);await escape();await wait(170);
 const back=await status(field);
 test('Escape returns to trigger with unchanged preview',back.value===base.value&&back.proof===base.proof&&!back.open&&back.focus==='SELECT'&&back.page);
 await click(field);await wait(150);await over(field+' option:nth-child(3)');await wait(130);
 let overState=await status(field);test('pointer trial visible but uncommitted',overState.proof!==base.proof&&overState.value===base.value);
 await press('End','End',35);await snap('font-end',130);
  test('End previews last font even above a resting pointer',await e("document.querySelector('.qt-proof small').textContent.includes(document.querySelector('select[data-tool=font] option:last-child').textContent)"));
  await press('Enter','Enter',13);await wait(180);
 test('keyboard can commit the final item',await e("document.querySelector('"+field+"').selectedIndex==="+(base.count-1)));
 await click(entry);await wait(200);console.log('short',JSON.stringify(await status(entry)));await placement('effect',entry);await snap('entrance',130);
 test('new shared entrances present', (await status(entry)).open&&(await status(entry)).count>=12);await escape();
 await wait(250);
 test('Escape leaves tuning open', (await status(field)).page);
};
