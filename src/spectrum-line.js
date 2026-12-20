/* The daily player and the compact transport read the same spectrum.
   Each caller owns its envelope, so visiting a page cannot affect the next. */
(()=>{
  'use strict';
  const taper=Float32Array.from({length:64},(_,i)=>Math.sin(Math.PI*(i+1)/65)**.46);
  function paint(pen,trace,palette,day,lift,space=null){
    const compact=!!space;
    const spread=space?.active?space.width*space.intensity:0;
    const depth=space?.active?space.depth*space.intensity:0;
    const yaw=space?.active?space.yaw:0;
    const w=pen.canvas.width,h=pen.canvas.height,mid=h/2;
    const stroke=compact?1.5:1;
    pen.clearRect(0,0,w,h);
    const ink=pen.createLinearGradient(0,0,w,0);
    function tint(index){
      const tone=i=>Math.round(255*(day?.48*palette[i]:.46+.54*palette[i]));
      return 'rgb('+tone(index)+' '+tone(index+1)+' '+tone(index+2)+')';
    }
    const first=tint(0),second=tint(3);
    ink.addColorStop(0,first);ink.addColorStop(.56+yaw*.22,second);ink.addColorStop(1,first);
    pen.strokeStyle=ink;pen.fillStyle=ink;
    pen.lineJoin='round';pen.lineCap='round';
    let peak=0,point=0;
    // Four translucent contours meet at each end, with the brightest tip
    // marking the strongest audible band. Silence resolves into a fine line.
    for(let row=0;row<4;row++){
      pen.beginPath();
      const scale=1-row*(.205-.08*depth);
      for(let side=1;side>=-1;side-=2){
        let x=side>0?0:w,y=mid;
        if(side>0)pen.moveTo(x,y);
        for(let j=0;j<64;j++){
          const i=side>0?j:63-j;
          const power=trace[i]*.52+(trace[i-1]||0)*.24+(trace[i+1]||0)*.24;
          const length=taper[i]*(power**(1.27-spread*.32))*(mid-6);
          const next=(i+1)*w/65,height=mid-side*length*scale;
          if(length>peak){peak=length;point=next;}
          pen.quadraticCurveTo(x,y,(x+next)*.5,(y+height)*.5);
          x=next;y=height;
        }
        pen.quadraticCurveTo(x,y,side>0?w:0,mid);
      }
      pen.closePath();pen.globalAlpha=.043+.039*spread;pen.fill();
      pen.lineWidth=stroke*(row?1.25:2.25);pen.globalAlpha=row?.25:.78;pen.stroke();
    }
    if(peak>4){
      pen.beginPath();pen.arc(point,mid-peak,stroke*(3.4+lift*1.5),0,Math.PI*2);
      pen.globalAlpha=1;pen.fill();
    }
    pen.globalAlpha=1;
    return peak;
  }
  window.SpectrumLine=Object.freeze({paint});
})();
