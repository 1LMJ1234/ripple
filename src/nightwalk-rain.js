/* Analytic rainfall for Nightwalk. Every drop owns its fall and splash
   interval. Positions reconstruct exactly when the scene clock jumps. */
(function(root){
  'use strict';
  const wind=t=>.56+.39*Math.sin(t*.79)+.24*Math.sin(t*1.83);
  function spawn(drop,cycle,alley,hash){
    const key=drop.seed+cycle*173.3;
    drop.cycle=cycle;
    drop.x=(hash(key)-.5)*(alley?(drop.roof?12.24:29):(drop.roof?41:49));
    drop.z=drop.roof?(alley?-3.73:-.684)+(hash(key+1)-.5)*.078:
      alley?hash(key+1)*19.4-6.6:hash(key+1)*28.7-13.2;
    drop.drift=(hash(key+2)-.46)*(drop.roof?.15:.86);
    const z=drop.z;
    if(alley){
      drop.floor=z<-.8&&z>-8.8?.09:-.067;
      drop.canopy=!drop.roof&&z< -3.76&&z> -10&&Math.abs(drop.x)<6.35?3.56:0;
    }else{
      drop.floor=z<-.4&&z>-5.6?.592:z>.62&&z<4.1?.019:-.071;
      drop.canopy=!drop.roof&&z<-.8&&z>-5.2&&Math.abs(drop.x)<21.55?4.235:0;
    }
    if(drop.canopy)drop.floor=drop.canopy;
  }
  function sample(drop,t,alley,hash,breeze=wind(t)){
    const height=drop.roof?(alley?3.27:3.43):11.2;
    const seconds=height/drop.speed,life=drop.roof?.146:.105,period=seconds+life;
    const epoch=t+drop.phase*period,cycle=Math.floor(epoch/period),age=epoch-cycle*period;
    if(drop.cycle!==cycle)spawn(drop,cycle,alley,hash);
    const remaining=seconds-age,fall=1-Math.max(remaining,0)/seconds;
    const xTime=remaining>0?t:t+remaining,localWind=remaining>0?breeze:wind(xTime);
    const lateral=drop.drift+localWind*(drop.roof?.17:1);
    drop.worldX=drop.x+fall*lateral+(drop.roof?.03:.133)*Math.sin(drop.phaseWind+xTime*.7);
    drop.worldY=drop.floor+Math.max(remaining,0)*drop.speed;
    drop.slope=lateral/height;
    drop.impact=remaining>0?-1:Math.min(1,-remaining/life);
    return drop;
  }
  function spray(buffer,at,d,part){
    const phase=d.impact,angle=d.phaseWind+part*2.27;
    const reach=(d.roof?.17:.125)*(part===0?1:.71);
    const lift=(d.roof?.124:.086)*(part===0?1:.55);
    if(phase<0||phase>1||at+3>buffer.length)return at;
    buffer[at++]=d.worldX+Math.cos(angle)*phase*reach;
    buffer[at++]=d.floor+.009+4*phase*(1-phase)*lift;
    buffer[at++]=d.z+Math.sin(angle)*phase*reach;
    return at;
  }
  const api={wind,sample,spray};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.NightwalkRain=api;
})(typeof window==='object'?window:globalThis);
