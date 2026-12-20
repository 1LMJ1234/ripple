/* A glyph emits into its local environment. All coordinates are in em.
   Objects have a finite lifetime and no integration history: seeking is exact. */
(function(root){
  'use strict';
  const {sin,cos,PI,sqrt,abs}=Math,clamp=x=>Math.max(0,Math.min(1,x));
  function draw(c,id,a,k,h,n,rand,light,shade){
    const arc=sin(PI*a),s=rand*2-1,V=1+.74*k+.3*h,t=a*V,f=n%2?-1:1;
    const r=(.036+.029*rand+.02*k)*(1-.58*a),base=c.globalAlpha;
    function dot(x,y,r,aspect=1,angle=0){
      c.beginPath();c.ellipse(x,y,r,r*aspect,angle,0,PI*2);c.fill();
    }
    function line(x,y,u,v,w=.028){
      c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=w;c.stroke();
    }
    function curve(x,y,p,q,u,v,w=.023){
      c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(p,q,u,v);c.lineWidth=w;c.stroke();
    }
    function flare(x,y,w){
      dot(x,y,w,.29);dot(x,y,w*.8,.2,PI/2);dot(x,y,w*.32);
    }
    function facet(x,y,len,w,angle){
      c.save();c.translate(x,y);c.rotate(angle);c.beginPath();c.moveTo(-len,0);
      c.lineTo(0,w);c.lineTo(len,0);c.lineTo(0,-w*.55);c.closePath();c.fill();c.restore();
    }
    let x=0,y=0;
    c.fillStyle=c.strokeStyle=n%3===1?shade:light;
    switch(id){
      case 'cyber':{
        // A few climbing, isometric cells. Their steps follow the type.
        x=s*(.19+.55*t);y=-.54-t*(.58+.42*rand);
        x=Math.round(x*13)/13;y=Math.round(y*12)/12;
        facet(x,y,2*r,r,0);c.globalAlpha=.46*base;
        line(x-r*1.7,y,x-r*1.7,y+.17*arc,.027);line(x,y+r,x,y+r+.17*arc,.04);break;
      }
      case 'nebula':{
        x=.66*t*s+.21*sin(a*5+n);y=-.46-(.54+.87*rand)*t;
        const theta=rand*5+5*a;
        flare(x,y,r*(1.55+.8*arc));c.fillStyle=shade;dot(x+.16*cos(theta),y+.09*sin(theta),r*.57);
        c.globalAlpha=.13*base;dot(x,y,r*3.2);break;
      }
      case 'galaxy':{
        const b=2.95*a+rand*4,rad=(.16+a)*V;
        x=rad*cos(b)+.65*t;y=-.59-rad*(.78-.3*sin(b))-.2*x;
        dot(x,y,r, .68,b);c.globalAlpha=.6*base;
        for(let j=1;j<=4;j++){const u=(rad-.021*j)*cos(b-j*.08)+.65*t;
          dot(u,-.59-(rad-.021*j)*(.78-.3*sin(b-j*.08))-.2*u,r*(1-.18*j));}break;
      }
      case 'shockwave':{
        // Hot material follows a magnetic loop and cools on its way back.
        const p=u=>[-.11+f*u*(.6+.53*rand)*V,-.45-sin(PI*u)*(.27+.63*rand)*V];
        const from=p(Math.max(0,a-.19*arc)),end=p(a),middle=p(a-.095*arc);
        curve(...from,...middle,...end,r*.71);dot(...end,r,.65);break;
      }
      case 'aurora':{
        x=.16*s+.48*t+.22*sin(4*a+n*.7);y=-.45-t*(.86+.37*rand);
        const span=.43*arc*V;
        for(let i=0;i<4;i++){c.globalAlpha=base*(.65-i*.13);
          curve(x+i*.047,y,x-.084+i*.045,y-.16,x+.06+i*.04,y-span*(1-.09*i),.039);}
        c.globalAlpha=base;dot(x,y,r*.63);break;
      }
      case 'silk':{
        x=.19*s+t*(.62+.78*rand);y=-.46-.38*t-.25*arc*f;
        const w=r*(.45+.48*arc);
        curve(x-.54*arc,y+.17*f,x-.32*arc,y-.16*f,x,y,w);
        c.globalAlpha=base*.61;curve(x-.56*arc,y+.2*f,x-.27*arc,y-.18*f,x+.18*arc,y+.051,w*.4);break;
      }
      case 'lightsea':{
        x=(.66+.36*rand)*t*f;y=.42+.19*a-.43*arc*rand*V;
        dot(x,y,r,.79);c.globalAlpha=base*.65;
        const u=x-.24*arc*f;
        curve(u,y+.085,u+.16*f,y+.01,x,y,.025);dot(u-.089*f,y+.1,r*.58);break;
      }
      case 'lunar':{
        x=s*(.31+.48*t)+.08*sin(6*a+n);y=.46+.42*a+.08*rand;
        const w=arc*(.072+.16*rand)*V;
        dot(x,y,w,.088);dot(x+.076,y+.071,w*.54,.096);
        if(!n)flare(x,y,r*1.38);break;
      }
      case 'sanctum':{
        x=s*.36+.53*(1-a)*V;y=-.43-(1-a)*(.67+.51*rand)*V;
        c.fillStyle=['#ffe3a7','#acdfe6','#ffb295','#d3b9fc'][n%4];
        facet(x,y,.097*(.7+arc),r*(.46+.55*abs(cos(n+4*a))),-.98);
        c.globalAlpha=base*.46;dot(x+.07,y-.1,r*.52);break;
      }
      case 'orrery':{
        const rot=(.68*a-.38)*PI+.39*s,R=(.23+.27*rand)*V;
        x=sin(rot)*R;y=-.43-cos(rot)*R;
        line(x,y,x+sin(rot)*r*2,y-cos(rot)*r*2,.027);
        c.globalAlpha=.53*base;dot(x-.1*cos(rot),y-.1*sin(rot),r*.44);break;
      }
      case 'singularity':{
        const z=a*a,d=.33*s+.24*t;
        x=d+z*V*1.26;y=-.41-.18*t-(.17+.43*rand)*z*V-.18*arc*f;
        const w=.08*arc+.48*z;
        curve(x-w,y+(.15+.1*f)*arc,x-.28*w,y+.17*z,x,y,r*.5);dot(x,y,r*.85);break;
      }
      case 'argent':{
        x=s*(.14+.61*t);y=-.39-.88*t+.64*a*a+.13*sin(PI*2*a+n)*arc;
        const radius=r*(1.32+.72*arc);
        c.fillStyle='#586578';dot(x,y,radius);
        c.lineWidth=.021;c.beginPath();c.arc(x,y,radius,.06,PI*1.86);c.stroke();
        c.fillStyle=light;dot(x-.27*radius,y-.42*radius,.46*radius,.54,-.52);break;
      }
      case 'magnetar':{
        const h=-.47-(.85+.38*rand)*t;
        x=f*(.16+.36*arc*V)+s*.07;
        curve(x-.135*f,h+.34*arc,x+.12*f*arc,h+.15*arc,x,h,.022);dot(x,h,r,.51,-1);break;
      }
      case 'dusk_beacon':{
        x=-.2*s-.4*t+.09*sin(n+5*a);y=-.46-(.71+.35*rand)*t;
        c.globalAlpha=base*.18;dot(x,y,r*2.8);c.globalAlpha=base;
        dot(x,y,r*.86,1.24,.09*s);
        c.globalAlpha=base*.6;line(x-.15*arc,y,x+.15*arc,y,.014);break;
      }
      case 'alpine_frost':{
        x=.33*s-.39*t+.09*cos(6*a+n);y=-.48-(.62+.57*rand)*V*(1-a);
        for(let i=0;i<3;i++){
          const q=i*PI/3+n+1.98*a;
          line(x-1.68*r*cos(q),y-1.68*r*sin(q),x+1.68*r*cos(q),y+1.68*r*sin(q),.021);
        }break;
      }
      case 'bamboo_dawn':{
        x=-.154+.29*s+.77*t+.21*sin(a*5.4+n);y=-.43-(1-a)*(.52+.57*rand)*V;
        c.save();c.translate(x,y);c.rotate(-.48+.92*sin(a*5.6+n));
        c.scale(1,.54+.46*cos(6*a+n));
        c.beginPath();c.moveTo(-.178,0);c.quadraticCurveTo(.03,-.157,.198,-.031);
        c.quadraticCurveTo(.038,.064,-.178,0);c.fill();c.restore();break;
      }
      case 'tidal':{
        const v=.52*V*(.57+rand);
        x=-.12+s*.17+f*t*.68;y=-.41-3.35*v*a*(1-a);
        dot(x,y,r,.59,Math.atan2(-3.35*v*(1-2*a),f*.68*V));
        dot(x+f*.08,y+.13*arc,r*.42);break;
      }
      case 'reeds':{
        x=.16*s+1.03*t+.24*arc;y=-.43-(.61+.74*rand)*arc-.36*t+.086*sin(a*7+n);
        const p=.73*sin(4*a+n);
        c.save();c.translate(x,y);c.rotate(p);line(-.135,.076,0,0,.014);
        for(let i=-2;i<=2;i++)line(0,0,.092,.047*i,.014);c.restore();break;
      }
    }
    c.globalAlpha=base;
  }
  if(typeof module==='object')module.exports={draw};else root.SceneVerseParticles={draw};
})(typeof window==='object'?window:globalThis);
