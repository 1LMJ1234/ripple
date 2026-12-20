'use strict';
// Measure CSS foreground against the composited background in the text range.
// The temporary fill override is removed in finally, even after a failed capture.
// These are samples of the selected controls, not a whole-app WCAG audit.
module.exports=async function measureLabels({evaluate,call,wait,assert,report},name){
  const grid=name.includes('grid');
  const labels={
    summary:'.mixed-note',filter:'#onlineStatus [data-result-filter=full]',
    excerptFilter:'#onlineStatus [data-result-filter=clip]',
    verified:grid?'#onlineView .poster-source [data-access=full]':'#onlineList [data-access=full]',
    excerpt:grid?'#onlineView .poster-source [data-access=clip]':'#onlineList [data-access=clip]',
    ...(grid?{title:'#onlineView .browse-poster h3',artist:'#onlineView .browse-poster p'}:
      {login:'#onlineList [data-access=login]'})
  };
  const inspect=selectors=>{
    const brush=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    const positions=[];
    for(const [key,selector] of Object.entries(selectors)){
      const n=Array.from(document.querySelectorAll(selector)).find(e=>{
        const b=e.getBoundingClientRect();
        return b.width>1&&b.top>0&&b.bottom<innerHeight&&getComputedStyle(e).visibility!=='hidden';
      });
      if(!n)continue;
      const style=getComputedStyle(n),range=document.createRange();
      range.selectNodeContents(n);
      const b=range.getBoundingClientRect(),p=n.getBoundingClientRect();
      const x=Math.max(b.left,p.left)+2,y=Math.max(b.top,p.top)+2;
      const right=Math.min(b.right,p.right)-2,bottom=Math.min(b.bottom,p.bottom)-2;
      if(right-x<2||bottom-y<2)continue;
      brush.clearRect(0,0,1,1);
      brush.fillStyle=style.webkitTextFillColor||style.color;
      brush.fillRect(0,0,1,1);
      let opacity=1;
      for(let el=n;el;el=el.parentElement)opacity*=Number(getComputedStyle(el).opacity);
      positions.push({key,x,y,right,bottom,size:parseFloat(style.fontSize),opacity,ink:Array.from(brush.getImageData(0,0,1,1).data)});
    }
    const sheet=document.createElement('style');
    sheet.id='qaLabelFill';sheet.textContent=Object.values(selectors).map(s=>s+', '+s+' *').join(',')+
      '{-webkit-text-fill-color:transparent!important;text-shadow:none!important}';
    document.head.append(sheet);
    return positions;
  };
  const measure=async(positions,data)=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
    const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
    const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(img,0,0);
    const lum=rgb=>rgb.slice(0,3).reduce((sum,v,i)=>{
      const x=v/255;return sum+[.2126,.7152,.0722][i]*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
    },0);
    return positions.map(({key,x,y,right,bottom,size,opacity,ink})=>{
      let low=Infinity,high=0;
      const alpha=opacity*ink[3]/255;
      for(let i=0;i<11;i++)for(let j=0;j<3;j++){
        const a=Math.floor((x+(right-x)*(i+.5)/11)*c.width/innerWidth);
        const b=Math.floor((y+(bottom-y)*(j+.5)/3)*c.height/innerHeight);
        const bg=Array.from(g.getImageData(a,b,1,1).data);
        const paper=lum(bg),text=lum(bg.map((v,k)=>v*(1-alpha)+ink[k]*alpha));
        const ratio=(Math.max(text,paper)+.05)/(Math.min(text,paper)+.05);
        low=Math.min(low,ratio);high=Math.max(high,ratio);
      }
      return {key,size,ink,opacity,low,high};
    });
  };
  let positions,background;
  try{
    positions=await evaluate('('+inspect.toString()+')('+JSON.stringify(labels)+')');
    await wait(160);
    background=(await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data;
  }finally{await evaluate("document.getElementById('qaLabelFill')?.remove();true");}
  const result=await evaluate('('+measure.toString()+')('+JSON.stringify(positions)+','+JSON.stringify(background)+')');
  report.contrast??={};
  report.contrast[name]=result;
  console.log(name,result.map(v=>v.key+' '+v.low.toFixed(2)).join(' / '));
  assert(result.length===Object.keys(labels).length&&result.every(v=>Number.isFinite(v.low)&&v.opacity>.9),
    'sampled real text bounds and composited backgrounds in '+name);
  if(result.some(v=>v.low<4.5))report.boundaries.push('Review lower contrast samples in '+name+': '+result.filter(v=>v.low<4.5).map(v=>v.key).join(', '));
};
