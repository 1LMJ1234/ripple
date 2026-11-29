'use strict';
const assert=require('node:assert/strict');
const L=require('../../../narrative-led-layout'),B=require('../../../narrative-building-lights');
const ctx={font:'',measureText(text){const size=Number(this.font.match(/([\d.]+)px/)?.[1]||20);return{width:Array.from(text).reduce((n,ch)=>n+(/[\u3400-\u9fff]/.test(ch)?size:size*.57),0)};}};
for(const text of ['霓虹映在雨后的街道','The city holds a thousand stories in every window tonight.','超长歌词，'.repeat(100),'Antidisestablishmentarianism'.repeat(15)]){
 const fit=L.layout(ctx,text,900,390,{size:120,min:50,maxLines:3});assert(fit.size>=50);assert(fit.pages.every(p=>p.length<=3));ctx.font=`500 ${fit.size}px sans-serif`;assert(fit.pages.flat().every(row=>ctx.measureText(row).width<=900+.001));assert.equal(fit.pages.flat().join('').replace(/\s/g,''),text.replace(/\s/g,''),'All lyric content survives pagination');
 assert.equal(L.pageAt(fit.pages.length,-2,6),0);assert.equal(L.pageAt(fit.pages.length,100,6),fit.pages.length-1);assert.equal(L.pageAt(fit.pages.length,1,6),L.pageAt(fit.pages.length,1,6),'Seek recreates the same page');
}
const pixels=new Uint8ClampedArray(16*16*4);for(let y=0;y<16;y++)for(let x=0;x<8;x++)pixels[(y*16+x)*4]=255;
const headline='夜色落下，灯光沿着街道慢慢亮起'.repeat(2);
const fit=L.boardLayout(ctx,headline,680,270,{size:118,min:40,weight:650,family:'serif'});
assert(fit.pages[0].length>=2&&fit.pages[0].length<=3);
assert(!fit.pages.flat().some(row=>row.startsWith('，')));
const args={width:800,top:108,bottom:378,family:'serif',weight:650,source:headline,direction:()=> 'ltr'};
const center=L.boardRows(ctx,fit,0,{...args,style:'center'});
const stagger=L.boardRows(ctx,fit,0,{...args,style:'stagger'});
assert(center.every(row=>Math.abs(row.left+row.width/2-400)<.001));
assert(stagger[0].left< center[0].left&&stagger[1].font!==stagger[0].font);
const pageStarts=L.pageStarts({pages:[['A'],['BC']]},'A BC',[{at:0,end:1,startTime:5,endTime:5.15},{at:2,end:4,startTime:8,endTime:9}],5,6);
assert.deepEqual(pageStarts,[0,3],'Long lyrics switch pages at the first sung word on that page');
const stops=[];
ctx.createLinearGradient=()=>({addColorStop(at,color){stops.push({at,color});}});
ctx.font='650 50px serif';
L.boardRamp(ctx,{text:'BC',offset:2,left:0,width:57,rtl:false},[{at:2,end:4,startTime:8,endTime:9}],5,6,2,4);
assert.equal(stops[0].color,'rgb(255,126,147)');
assert.equal(stops.at(-1).color,'rgb(255,147,168)');
const buildings=[{min:[-1,0,-.1],max:[-.4,1,.1]},{min:[.4,0,-.1],max:[1,1,.1]}];
const lights=B.sample(buildings,pixels,16,16,(x,y,z)=>({x,y:z,depth:1}));assert.equal(lights.length,2);assert.equal(lights[0],255);assert.equal(lights[1],0);assert.deepEqual([...B.sample(buildings,pixels,16,16,()=>({x:0,y:0,depth:-1}))],[0,0],'Objects behind the camera never light');
console.log('[PASS] complete bilingual LED pages, media-time paging, whole-building brightness');
