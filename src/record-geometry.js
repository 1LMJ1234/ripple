(function(root) {
  'use strict';
  const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
  function layout(count, expanded = -1, viewportWidth = 0) {
    const result=[];
    const columns=viewportWidth?Math.max(1,Math.ceil((viewportWidth-32)/600)):2;
    const scale=viewportWidth?Math.max(.45,(viewportWidth-32-(columns-1)*20)/(columns*536)):1;
    for(let block=0;block<Math.ceil(count/4);block++) {
      const x=(block%columns)*(viewportWidth?536*scale+20:568), y=Math.floor(block/columns)*(viewportWidth?496*scale+20:530);
      const local=expanded>=block*4&&expanded<block*4+4 ? expanded%4 : -1;
      const mirrored=block%3===1;
      const base=[{x:0,y:0,width:220,height:220},{x:236,y:0,width:300,height:220},{x:0,y:236,width:300,height:260},{x:316,y:236,width:220,height:260}];
      let small=0;
      for(let slot=0;slot<4 && block*4+slot<count;slot++) {
        const rect=local<0?base[slot]:slot===local?{x:0,y:0,width:536,height:286}:{x:small++*184,y:302,width:168,height:194};
        result.push({index:block*4+slot,block,x:x+(mirrored&&local<0?536-rect.x-rect.width:rect.x)*scale,y:y+rect.y*scale,width:rect.width*scale,height:rect.height*scale});
      }
    }
    return result;
  }
  // Stylus sits at the intersection of the groove circle and the circle
  // around the fixed pivot. The arm length never changes during a seek.
  const C={x:270,y:240}, P={x:510,y:70}, L=280;
  function needle(progress) {
    const radius=180-clamp(progress,0,1)*95, dx=P.x-C.x,dy=P.y-C.y,d=Math.hypot(dx,dy);
    const a=(radius*radius-L*L+d*d)/(2*d),h=Math.sqrt(Math.max(0,radius*radius-a*a));
    const x=C.x+a*dx/d,y=C.y+a*dy/d;
    const candidates=[{x:x-h*dy/d,y:y+h*dx/d},{x:x+h*dy/d,y:y-h*dx/d}];
    const q=candidates.sort((a,b)=>b.x-a.x)[0];
    return {...q,angle:Math.atan2(q.y-P.y,q.x-P.x),radius};
  }
  function progressForPoint(x,y) {
    const angle=Math.atan2(y-P.y,x-P.x);
    let lo=0,hi=1;
    const increasing=needle(1).angle>needle(0).angle;
    for(let i=0;i<36;i++) { const mid=(lo+hi)/2; if((needle(mid).angle<angle)===increasing)lo=mid;else hi=mid; }
    return clamp((lo+hi)/2,0,1);
  }
  const api={layout,needle,progressForPoint,C,P,L};
  if(typeof module!=='undefined')module.exports=api;else root.RecordGeometry=api;
})(typeof window!=='undefined'?window:globalThis);
