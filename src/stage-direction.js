/* Original Ripple choreography. All paths use the existing absolute media clock. */
(function(root){
  'use strict';
  const engine=typeof module!=='undefined'?require('./listening-engine'):root.ListeningEngine;
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n)),smooth=n=>{n=clamp(n);return n*n*n*(n*(n*6-15)+10);};
  const shots=['follow','dolly','sweep','arc','focus','auto'];
  function choose(line,index){
    const text=line?.text||'';
    if(text.length>38)return 'focus';
    if(/[!！]/u.test(text))return 'dolly';
    return ['sweep','arc','dolly','focus'][Math.max(0,index)%4];
  }
  function camera(lines,time,width,height,style,strength=.65,reduced=false,pace=.65,shot='follow'){
    const pose=engine.stageCamera(lines,time,width,height,style,strength,reduced,pace);
    const selected=shot==='auto'?choose(lines[pose.to],pose.to):shots.includes(shot)?shot:'follow';
    const amp=clamp(strength,0,1.3),p=pose.mix,bell=Math.sin(Math.PI*p)**2;
    const result={...pose,shot:selected,requested:shot,focus:0,travel:bell};
    if(reduced||!amp||pose.from===pose.to||selected==='follow')return result;
    const a=engine.stageAnchor(pose.from,width,height,style,strength),b=engine.stageAnchor(pose.to,width,height,style,strength);
    const dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy)||1;
    if(selected==='dolly')result.scale=1-bell*.24*amp;
    if(selected==='sweep'){
      result.x+=width*.13*amp*bell*(pose.to%2?1:-1);
      result.angle+=Math.sin(2*Math.PI*p)*1.8*amp*bell;
    }
    if(selected==='arc'){
      const lift=Math.min(width,height)*.18*amp*bell*(pose.to%2?1:-1);
      result.x+=-dy/length*lift;result.y+=dx/length*lift;
      result.angle+=Math.sin(2*Math.PI*p)*5*amp*bell;result.scale=1-bell*.12*amp;
    }
    if(selected==='focus'){result.focus=bell;result.scale=1-bell*.045*amp;}
    return result;
  }
  function glyphs(count,style,width,height,index=0){
    count=Math.max(0,count|0);if(!count)return [];
    const columns=Math.min(style==='stairs'?8:14,count),rows=Math.ceil(count/columns);
    const cell=width/(columns+2),row=height/(rows+1);
    return Array.from({length:count},(_,i)=>{
      const c=i%columns,r=Math.floor(i/columns),n=Math.min(columns,count-r*columns),t=n===1?.5:c/(n-1);
      let x=width*.12+t*width*.76,y=(r+1)*row,angle=0;
      if(style==='scatter'){x+=Math.sin((i+index*7)*1.71)*cell*.14;y+=Math.sin((i+index*3)*2.19)*row*.2;angle=Math.sin(i*1.9+index)*11;}
      if(style==='stairs'){x=width*.14+t*width*.67+(r%2)*width*.055;y+=(t-.5)*Math.min(row*.6,height*.22);}
      if(style==='wave'){const phase=t*Math.PI*1.4+index*.4;x=width*.1+t*width*.8;y+=Math.sin(phase)*Math.min(row*.33,height*.17);angle=Math.cos(phase)*9;}
      if(style==='dial'){const arc=(t-.5)*1.3;x=width*.5+Math.sin(arc)*width*.63;y+=(Math.cos(arc)-.86)*Math.min(height*.45,row*.65);angle=arc*18;}
      return{x,y,angle};
    });
  }
  function mood(lines){
    const text=lines.map(l=>l.text||'').join(' ').slice(0,16000);
    const themes=[{id:'rain',label:'雨夜来信',re:/雨|夜|月|孤|泪|rain|night|lonely/giu,palette:'boreal',hues:[210,275]},
      {id:'dawn',label:'日光回声',re:/阳|光|暖|夏|笑|sun|warm|shine/giu,palette:'sunset',hues:[28,345]},
      {id:'sky',label:'远空漫游',re:/海|风|天|星|飞|sky|star|fly|ocean/giu,palette:'iris',hues:[185,255]}];
    let best=null,score=0;for(const theme of themes){const n=[...text.matchAll(theme.re)].length;if(n>score){score=n;best=theme;}}
    return best?{id:best.id,label:best.label,palette:best.palette,hues:best.hues,evidence:score}:{id:'cover',label:'留白原色',palette:'cover',hues:[160,280],evidence:0};
  }
  // Interruptions retarget from the displayed pose. A seek can snap directly
  // to the media position, even while a setting change is still animating.
  function retarget(){
    let key='',from=null,visible=null,began=0;
    return{step(target,nextKey,now,quiet=false,snap=false){
      if(!visible||quiet||snap){key=nextKey;from=null;visible={...target};return visible;}
      if(nextKey!==key){key=nextKey;from={...visible};began=now;}
      const mix=from?smooth((now-began)/650):1,out={...target};
      if(from)for(const name of ['x','y','angle','scale'])out[name]=from[name]+(target[name]-from[name])*mix;
      if(mix>=1)from=null;visible=out;return out;
    },get active(){return !!from;},reset(){key='';from=null;visible=null;}};
  }
  const api={shots,camera,glyphs,mood,retarget,smooth};if(typeof module!=='undefined')module.exports=api;else root.StageDirection=api;
})(typeof window!=='undefined'?window:globalThis);
