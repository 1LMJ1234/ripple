/* One word timeline, six distinct systems of motion. All distances here are em.
 * No animation clocks: the same media time and score produce the same pose. */
(function(root){
  'use strict';
  const engine=typeof module==='object'?require('./listening-engine'):root.ListeningEngine;
  const names=Object.freeze({hanabi:'cinders',pixelport:'keycaps',giltwood:'brush',chronograph:'escapement',murmuration:'wings',marquee:'footlights'});
  const clamp=x=>Math.min(1,Math.max(0,x));
  function ease(t){t=clamp(t);return t*t*(3-2*t);}
  // Let a breath before the refrain lead the lights. A sustained phrase carries
  // farther than a single loud note. Repeated text alone can only open partway.
  function passage(score){
    const c=clamp(score.crest||0),warm=clamp(score.lead??score.story?.lead??0);
    const trail=clamp(score.wake??score.story?.wake??0),hint=clamp(score.reprise||0);
    const body=ease(c*.99)*.81+c*.19;
    return clamp(Math.max(.63*hint,.19*warm,.23*trail,body+.112*warm+.065*trail));
  }
  // Store one release time for each pronounced syllable. Spaces, punctuation,
  // and very short notes don't generate a cloud on their own.
  function accents(items,left,duration){
    const events=[];
    let last=-Infinity;
    for(let i=0;i<items.length;i++){
      const item=items[i],len=item.endTime-item.startTime;
      if(len<.045||!(/[\p{L}\p{N}]/u.test(item.text)))continue;
      const onset=item.startTime,tail=Math.min(left+duration,item.endTime);
      if(tail<=onset||onset-last<.105)continue;
      const hold=ease((len-.29)/.8);
      events.push({i,onset,tail,at:onset+Math.min(.33,len*.57),hold});
      last=onset;
    }
    return events;
  }
  function voicing(p,t){
    // Give consonants a short attack, sustain vowels and release within the
    // provider's word. Silence in a word-level file must stay silent.
    for(const item of p.items){
      if(t<item.startTime)return 0;
      if(t>=item.endTime)continue;
      if(!(/[\p{L}\p{N}]/u.test(item.text)))return 0;
      const part=item.parts?.find(x=>t>=x.startTime&&t<x.endTime)||item;
      if(part===item&&item.parts)return 0;
      const age=t-part.startTime,len=part.endTime-part.startTime;
      return ease(age/Math.min(.094,len*.29))*ease((len-age)/Math.min(.16,len*.33))*
        (1-.34*ease((age-.1)/.35));
    }
    return 0;
  }
  function plan(line,next){
    const sweep=engine.sweepPlan(line,next);
    const {duration,compact,instant}=engine.cuePacing(line,next);
    const events=instant||compact||sweep.ranges.length>100?[]:accents(sweep.ranges,sweep.start,duration);
    return {items:sweep.ranges,events,left:sweep.start,duration,rtl:sweep.direction==='rtl',timed:sweep.timed,
      simple:instant||compact||sweep.ranges.length>100,compact:duration<.8};
  }
  // A single locally timed gesture, attached to the word which cues it.
  function motif(p){
    if(!p||p.simple)return null;
    const text=p.items.map(x=>x.text).join('');
    const match=/(爱|愛|喜欢|喜歡|想你|\b(?:love|heart)\b)|(星|流光|\bstars?\b)|(晚安|入睡|好梦|好夢|\b(?:sleep|goodnight)\b)|(雨|\brain(?:ing)?\b)/iu.exec(text);
    if(!match)return null;
    const item=p.items.find(x=>match.index>=x.at&&match.index<x.end);
    if(!item)return null;
    const left=item.startTime,right=Math.min(left+1.95,p.left+p.duration);
    if(right-left<.36)return null;
    return {name:match[1]?'heart':match[2]?'star':match[3]?'sleep':'rain',left,right};
  }
  function phase(p,t){
    let front=0;
    // A held note holds the focus. Instrumental pauses between words do not
    // become a free-running left-to-right animation.
    for(const item of p.items){
      if(t<item.startTime)break;
      const part=engine.sweepProgress(item,t);
      front+=part;
      if(part<1)break;
    }
    return front;
  }
  function at(id,p,t,score,still){
    const age=t-p.left,front=phase(p,t),count=p.items.length;
    const simple=still||p.simple,short=p.compact;
    const travel=simple?0:1-ease(age/Math.min(.54,p.duration*.34));
    const exit=simple||short?0:ease((age-p.duration+.19)/.19);
    const strength=simple?0:short?.38:1;
    const stop=Math.floor(front);
    // The wheel advances by one tooth and settles. At the theatre, the
    // follow spot crosses the same note continuously, including its sustain.
    const cursor=id==='chronograph'?stop+ease((front-stop)*2.25)-.5:front-.5;
    const lift=score.lift??passage(score),voice=strength*voicing(p,t);
    const sung=p.items[stop],hold=sung?ease((sung.endTime-sung.startTime-.33)/.84)*voice:0;
    return {id,front,count,voice,hold,lift:lift*strength,cursor:Math.max(0,Math.min(count-1,cursor)),travel,exit,strength,
      low:score.low*strength,mid:score.mid*strength,high:score.high*strength,crest:score.crest*strength};
  }
  function pose(s,i){
    const {count,cursor,low,mid,high,crest,travel,exit,strength}=s;
    const u=count>1?i/(count-1):.5;
    const d=i-cursor,focus=Math.exp(-d*d*.96)*strength;
    const fill=clamp(s.front-i);
    const arriving=ease((travel-.36*(1-u))/.64);
    const leaving=exit*(1-.43*u);
    const open=s.lift,ring=focus*s.hold;
    let x=0,y=0,turn=0,scale=1,pitch=0;
    switch(s.id){
      case 'hanabi':{
        // The line rises just before its sparks leave the glyphs.
        const trailing=Math.exp(-Math.abs(d+1.18)*.84)*strength;
        const arch=Math.sin(u*Math.PI);
        x=-(.12+.16*u)*arriving+.05*leaving+.04*trailing*high+open*(u-.5)*.23;
        y=(.38+.23*open)*arriving-.37*leaving-focus*(.08+.087*open+.04*mid)
          -.052*trailing*(1+low)-open*arch*.15-.068*ring;
        turn=(.5-u)*(4.2*arriving-4*open)+trailing*1.6*high;
        scale+=.049*focus+.043*ring+.034*open-.056*arriving;
        break;
      }
      case 'pixelport':{
        // Follow a short staircase, then settle on the common baseline.
        const key=clamp(s.front-i);
        const hop=Math.sin(Math.PI*key)*strength;
        const echo=Math.exp(-((d+1.1)**2)*2.1)*open;
        const pixels=6*arriving-2*leaving-hop*(2.1+2.6*open+mid)-.6*focus*high-1.7*echo-1.18*ring;
        y=Math.round(pixels)/22;
        scale+=hop*(.032+.017*low+.033*open);
        break;
      }
      case 'giltwood':{
        // Each syllable flattens as if pressed into a silk screen.
        const press=ease((s.front-i+.24)/.76)*strength;
        x=(1-u)*.42*arriving-.15*leaving-.17*open*(1-u);
        y=(.08+u*.18)*arriving-.07*leaving+.028*low*press-.03*mid*focus
          -.088*open*press-.051*ring;
        pitch=(38*arriving+(10+12*open)*(strength-press)-8*leaving)*strength;
        turn=-4.1*arriving+high*focus*1.33;
        scale+=focus*(.032+.046*open)+.027*ring;
        break;
      }
      case 'chronograph':{
        const tooth=ease((s.front-i+.14)/.34)*(1-ease((s.front-i-.36)/.38))*strength;
        pitch=(arriving*46-tooth*15-leaving*17)*strength;
        y=.49*arriving-.21*leaving+focus*(.065*low-.078*mid)-.094*tooth;
        x=.042*focus*high;
        turn=focus*(1.9*low+.9*high);
        scale+=focus*(.055+.045*crest);
        break;
      }
      case 'murmuration':{
        // Consecutive feathers follow a displaced curve with different banks.
        const bank=(2*u-1)*.86;
        const path=Math.sin(u*3.7-.42+mid*.7+low*.55);
        const bend=(.23+.12*crest+.072*high)*strength;
        x=arriving*(.64+.6*u)+leaving*.39+high*.045*bank;
        y=-(.84+.58*u)*arriving-.55*leaving-bend*path-.21*focus+.07*bank*low;
        turn=strength*(-13*arriving-7*leaving)+bank*(5*strength+2.3*mid)+focus*2.1*high;
        scale+=.08*focus-.24*arriving-.085*leaving;
        break;
      }
      case 'marquee':{
        // Raise neighbouring syllables into a shared cone, with a firm
        // baseline so the audience can continue reading the rest of the line.
        const lift=Math.exp(-.47*d*d)*strength;
        y=.32*arriving+.14*leaving-lift*(.082+.07*crest+.055*mid)-.021*low;
        x=(u-.5)*(.28*arriving+.13*crest+.12*low);
        scale+=lift*(.105+.08*crest+.042*high)-.13*arriving;
        break;
      }
    }
    return {x,y,turn,pitch,scale,fill,focus,opacity:1-.58*arriving-.42*leaving};
  }
  const api={names,plan,phase,at,pose,motif,passage,voicing};
  if(typeof module==='object')module.exports=api;else root.LyricChoreography=api;
})(typeof window==='object'?window:globalThis);
