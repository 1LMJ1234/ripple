/* Lyric poses live in type units. One sustained passage can bend a line,
   one note can only move its own neighbourhood. No wall-clock effects. */
(function(root){
  'use strict';
  const lyric=typeof module==='object'?require('./lyric-choreography'):root.LyricChoreography;
  const profiles={
    sun_gate:['开扉','门隙暮光','#ffdb95','#ffa070',1.84],
    ferro_tide:['磁峰','黑金液滴','#ffdfac','#b4c5dc',1.16],
    rain_court:['池纹','瓦檐落雨','#ffdc9c','#b8e1e2',1.43],
    glass_chimes:['琴摆','七彩色散','#e2ffff','#ffe0a9',1.64],
    paper_hill:['上坡','纸窗灯火','#ffe6a7','#c7dcff',1.58],
    night_radio:['刻度','铜针余辉','#ffcc88','#e4c7aa',1.28],
    forest_glow:['菌褶','林间流萤','#fff2ae','#c7ecbb',2.36],
    fogged_car:['消雾','玻璃水珠','#d6f3ff','#ffdcac',1.86],
    city_lights:['河岸','楼窗倒影','#ffe4bb','#b2cded',1.7],
    rain_platform:['站台','列车尾灯','#ffeba7','#abc8ed',1.23],
    neon_alley:['折影','巷口霓光','#ffcaed','#95ebff',1.84],
    hanabi:['升空','焰火与星点','#ffe2b9','#ff9493',1.64],
    pixelport:['跃格','像素云团','#ffe2af','#9be3ff',1.41],
    giltwood:['薄箔','金箔纸片','#ffedb3','#e7b166',1.93],
    murmuration:['翼尖','飞羽','#ffe8cc','#c7e4f3',1.72],
    chronograph:['轮齿','月相弧线','#ffe3a8','#c8deef',1.36],
    marquee:['提幕','帷幕反光','#ffd098','#ff9199',1.54],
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
    reeds:['风痕','苇絮','#ffe4aa','#fff6de',2.44],
    sleeve_exhibit:['沿台','纸面反光','#ffe1b4','#adc5d8',1.33],
    metal_tide:['压印','铜边亮线','#acd9ea','#e8b98a',1.12],
    sand_garden:['刻痕','细砂落笔','#ffe0a9','#e9d6ba',1.52]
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
      case 'sun_gate':
        x=(u-.5)*(.46*enter+.114*k);y=-.072*bow*fan-.085*arch*k+.14*enter;
        angle=(1-2*u)*(29*enter+6*hit);z=.049*held;break;
      case 'ferro_tide':
        y=-.153*bow*fan-.079*low*f+.042*echo;z=.083*hit+.027*echo;
        x=-.083*d*f*fan;angle=-18*enter;break;
      case 'rain_court':
        y=-.23*enter+.047*hit*fan-.059*echo;turn=2.36*sin(3.5*d)*f*fan;
        x=.049*echo-.029*bow;break;
      case 'glass_chimes':
        x=.098*sin(PI*d)*f*fan;turn=6.01*(bow-echo)*fan;
        angle=11*bow+23*enter;y=-.085*held-.042*hit;break;
      case 'paper_hill':
        x=-.19*enter+.061*echo;y=(.49-u)*.095*k+.14*enter-.083*bow*fan;
        turn=-5*enter+1.34*echo;skew=1.36*hit;break;
      case 'night_radio':
        x=.08*(hit-echo)*fan;skew=2.7*hit+3.4*enter;
        y=-.052*held+.021*bow;z=.043*hit;break;
      case 'forest_glow':
        y=-.091*bow*fan-.11*held+.137*enter;x=.056*sin(4.34*u+s.front*.62)*k;
        turn=1.8*echo-3.7*enter;z=.042*hit;break;
      case 'fogged_car':
        y=.059*enter+.04*hit-.06*echo*fan;angle=23*enter-5.4*bow;
        x=.078*(echo-bow);z=.023*held;break;
      case 'city_lights':
        y=-.112*arch*k-.04*hit*fan+.127*enter;x=-.079*enter-.045*echo;
        skew=2.05*(echo-hit);break;
      case 'rain_platform':
        x=-.205*enter+.041*bow*fan;turn=-1.79*enter;
        y=.094*enter-.036*hit+.023*echo;angle=17*enter;break;
      case 'neon_alley':
        x=-.057*d*f;y=.081*echo-.038*bow*fan;
        angle=-23*enter;skew=3.1*bow-2.73*echo;break;
      case 'hanabi':
        x=.081*echo*(2*u-1);y=.216*enter-.113*bow*fan-.064*arch*k;
        z=.055*hit;turn=-2.8*echo;break;
      case 'pixelport':
        y=(Math.round(enter*6)-Math.round(3.1*bow*fan)-Math.round(2*echo))*.032;
        x=-.024*Math.round(5*enter);z=.033*held;break;
      case 'giltwood':
        y=-.071*held-.047*bow+.15*enter;angle=21*enter-8.4*f;
        turn=2.52*echo-2.68*bow*fan;break;
      case 'murmuration':
        x=.047*bow*fan+.059*echo;turn=4.1*sin(PI*d)*f*fan;
        y=-.087*arch*k+.185*enter-.105*bow*fan;break;
      case 'chronograph':
        x=.045*(stroke-bow)*f;y=.073*enter-.052*bow-.021*echo;
        turn=-11*enter+2.78*bow*fan;angle=-15*enter;break;
      case 'marquee':
        y=.149*enter-.071*bow*fan-.053*held;z=.045*hit*fan;
        x=(.5-u)*(.194*enter+.063*echo);break;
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
      case 'sleeve_exhibit':
        x=-.21*enter+.064*echo*fan;y=.036*enter-.035*held;
        angle=-11*enter+2.7*bow;z=.028*hit;break;
      case 'metal_tide':
        angle=16*enter-4.4*bow*fan;y=-.026*f+.011*echo;
        z=.027*bow*fan;skew=.92*held;break;
      case 'sand_garden':
        y=.074*enter-.032*bow*fan+.031*hit;z=-.036*held-.014*echo;
        x=.024*sin(u*PI*3)*bow*fan;break;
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
