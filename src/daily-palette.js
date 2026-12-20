/* Shared player clock, no background scheduler. Keep cover pixels in this renderer. */
((root,create)=>{
  const core=create();
  if(typeof module==='object'&&module.exports)module.exports=core;
  else root.DailyPalette=core;
})(globalThis,()=>{
  'use strict';
  const clamp=n=>Math.max(0,Math.min(1,n));
  const hex=(color,fallback)=>/^#[0-9a-f]{6}$/i.test(color)?[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255):fallback;
  function theme(colors){
    return [...hex(colors?.accent,[.26,.68,.94]),...hex(colors?.accent2,[.99,.7,.42])];
  }
  // Twelve hue sectors. Ignore transparent edges, nearly black shadows and white type.
  function palette(pixels,base){
    const bins=Array.from({length:12},(_,i)=>({i,weight:0,color:[0,0,0]}));
    for(let k=0;k<pixels.length;k+=4){
      const r=pixels[k]/255,g=pixels[k+1]/255,b=pixels[k+2]/255;
      const high=Math.max(r,g,b),low=Math.min(r,g,b),chroma=high-low;
      if(pixels[k+3]<100||high<.104||chroma<.052)continue;
      const sector=high===r?(g-b)/chroma:high===g?2+(b-r)/chroma:4+(r-g)/chroma;
      const bin=bins[(12+Math.round(sector*2))%12];
      const weight=chroma*Math.sqrt(chroma)*(1.23-Math.abs(high-.65));
      bin.weight+=weight;
      bin.color[0]+=weight*r;bin.color[1]+=weight*g;bin.color[2]+=weight*b;
    }
    bins.sort((a,b)=>b.weight-a.weight);
    const main=bins[0];
    if(main.weight<.05)return {colors:base,cover:false};
    const accent=bins.find(b=>b.weight>main.weight*.016&&Math.abs(b.i-main.i)>=3&&Math.abs(b.i-main.i)<=9);
    function light(bin){
      const hi=Math.max(...bin.color),lo=Math.min(...bin.color);
      return bin.color.map(c=>.22+.78*(c-lo)/(hi-lo));
    }
    const key=light(main);
    let foil=accent?light(accent):base.slice(3);
    if(!accent&&foil.reduce((d,c,i)=>d+Math.abs(key[i]-c),0)<.62)foil=key.map(c=>1.16-c);
    return {colors:[...key,...foil].map(clamp),cover:true};
  }
  function measure(w,h,dpr,quality,quiet){
    const scale=Math.min(quiet?1.2:1.75,dpr,Math.sqrt((quality<.8?840000:1640000)/(w*h)));
    return [Math.max(1,Math.floor(w*scale)),Math.max(1,Math.floor(h*scale)),scale];
  }
  return {theme,palette,measure};
});
