/* Lyric poses live in type units. One sustained passage can bend a line,
   one note can only move its own neighbourhood. No wall-clock effects. */
(function(root){
  'use strict';
  const lyric=typeof module==='object'?require('./lyric-choreography'):root.LyricChoreography;
  const profiles={
    cyber:['阶峰','晶格','#c7c6ff','#92dfff',1.08],
    nebula:['云隙','双星','#f7d1ea','#c1c8ff',2.08],
    galaxy:['旋臂','星链','#ffe0ae','#b5dbff',1.92],
    shockwave:['日沿','焰舌','#ffdc99','#ff905a',1.35],
    aurora:['光褶','极光帘','#bfffea','#90d6ff',1.88],
    silk:['翻绸','经纬丝','#ffe1b5','#ffa799',1.56],
    lightsea:['涌波','碎浪','#ffebca','#a4edff',1.24],
    lunar:['月弧','粼光','#ffebc5','#d3ceff',1.94],
    sanctum:['拱顶','彩窗尘','#ffebc9','#b9e6ff',2.28],
    orrery:['擒纵','铂屑','#ffdfa6','#eeefff',1.53],
    singularity:['潮汐锁定','透镜弧','#ffe1ae','#b3d6ff',1.82],
    argent:['折光','银珠','#d1eaff','#fbe6ce',1.55],
    magnetar:['磁偏','离子束','#aafaff','#b2b6ff',1.58],
    dusk_beacon:['逐灯','渡灯','#ffe1a5','#ffd189',2.16],
    alpine_frost:['雪脊','冰棱','#caebff','#fcfdff',2.24],
    bamboo_dawn:['梢影','竹叶','#ecffba','#b7dfa5',2.22],
    tidal:['潮线','飞沫','#bdf7ff','#fff0cb',1.32],
    reeds:['风痕','苇絮','#ffe4aa','#fff6de',2.44]
  };
  const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
  const {sin,cos,PI,exp}=Math;
  function pose(id,s,i){
    const n=Math.max(1,s.count-1),u=i/n,d=i-s.cursor,f=exp(-d*d*.93);
    const step=s.front-i,hit=f*s.voice,held=s.hold*f,k=s.lift,arch=sin(PI*u),stroke=ease(step);
    const bow=sin(PI*stroke),air=s.high,mid=s.mid,low=s.low;
    const enter=ease((s.travel-.3*(1-u))/.7),tail=s.exit;
    const fan=1+.78*k,echo=exp(-((d+1.32)**2)*.69);
    let x=0,y=0,z=0,turn=0,angle=0,skew=0;
    switch(id){
      case 'cyber':
        y=-(Math.round(4*bow)+Math.round(1.4*echo))*fan*.028+.19*enter;
        skew=-6*bow;z=hit*.042;break;
      case 'nebula':
        x=(.5-u)*(.43*enter-.12*k); y=.27*enter-.12*f*fan-.069*held-.06*arch*k;
        angle=22*enter-7*echo;z=.066*hit;break;
      case 'galaxy':
        x=.102*sin(1.64*d)*f*fan;y=.1*cos(PI*u)*k-.134*hit*fan;
        turn=3.4*(1-2*u)*k-5*enter+2.5*echo;z=.058*bow;break;
      case 'shockwave':
        y=-.136*bow*fan-.081*k*arch+.09*enter;
        skew=-6*hit+3*echo;z=.079*hit+.036*held;break;
      case 'aurora':
        y=-.082*sin(5.1*u+.71*s.front)*k-.097*f*fan+.22*enter;
        angle=18*cos(u*5.1)*enter-11*f;skew=3*(hit+mid*f);break;
      case 'silk':
        turn=3.5*sin(PI*u*2)*k+2.7*echo;
        angle=29*enter-19*bow*fan; y=.098*sin(1.77*d)*f*fan-.043*arch*k;
        x=(enter-.2*k)*.15*(1-u);break;
      case 'lightsea':
        y=.25*enter-(.12*f-.042*echo)*fan-.066*held;
        turn=-4.5*d*f*fan;skew=-1.9*echo;break;
      case 'lunar':
        y=.076*enter-.137*arch*k-.052*hit-.05*held;
        turn=1.85*(2*u-1)*k;z=.046*hit;break;
      case 'sanctum':
        y=.3*enter-.146*arch*k-.091*f;angle=24*enter;z=.035*hit;
        x=(u-.5)*(.27*enter+.15*k);break;
      case 'orrery':
        turn=-12*enter+4.4*bow-2.4*echo;
        y=.078*bow-.063*echo*fan-.072*arch*k;angle=34*enter-14*hit;break;
      case 'singularity':
        x=-.13*d*f*fan;y=(.123*bow-.088*echo)*fan-.04*held;
        turn=4.2*d*f*fan;z=.056*echo-.04*hit;break;
      case 'argent':
        skew=5.8*(echo-bow)*fan;angle=31*enter-13*echo;
        y=.106*(echo-bow)*fan-.064*held;z=.044*bow;break;
      case 'magnetar':
        y=.1*f*fan*sin(PI*(.5+d*.68))-.126*echo*fan;
        turn=(i%2?-1:1)*3.1*bow*fan;skew=3.25*hit;break;
      case 'dusk_beacon':
        angle=-24*enter+10*bow; y=.075*enter-f*(.076+.081*k)-held*.045;
        x=-.15*enter;z=.056*hit+.024*echo;break;
      case 'alpine_frost':
        y=-.26*enter+.047*bow-.087*k*(1-Math.abs(2*u-1))-.049*echo;
        turn=5.1*enter*(1-2*u)+2.5*bow;angle=-16*enter;break;
      case 'bamboo_dawn':
        x=.114*bow*fan-.059*echo;
        turn=-8*enter+5.5*bow*fan-3.3*echo;y=-.082*hit-.054*k*arch;break;
      case 'tidal':
        x=.085*(echo-f)*fan;y=.13*enter+(.079*echo-.128*bow)*fan;
        angle=11*echo-24*enter;z=.045*held;break;
      case 'reeds':
        x=.113*hit*fan+.041*k*arch;skew=-6*bow*fan-1.74*mid*f;
        y=.098*enter-.061*echo*fan-.05*held;turn=-3.5*hit;break;
    }
    const gain=s.strength;
    return {x:x*gain,y:(y-.027*mid*f-.019*low*echo-.056*tail)*gain,
      z:(z+.014*air*hit)*gain,turn:turn*gain,angle:angle*gain,skew:skew*gain,
      ink:Math.max(0,Math.min(.96,(.47*hit+.29*bow+.22*held+.18*f*k+.16*stroke)*gain))};
  }
  function score(id,plan,time,music,still=false){
    const g=music.groove||{};
    return lyric.at(id,plan,time,{low:g.low||0,mid:g.mid||0,high:g.high||0,crest:music.crest||0,
      lift:lyric.passage(music)},still);
  }
  const api={profiles,pose,score};
  if(typeof module==='object')module.exports=api;else root.SceneVerseScore=api;
})(typeof window==='object'?window:globalThis);
