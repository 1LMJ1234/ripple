(() => {
  'use strict';
  const {clamp,smooth}=NarrativeCore;
  const corners=[[-1,-1],[1,-1],[-1,1],[1,1]];
  const radians=Math.PI/180;
  const segmenter=new Intl.Segmenter(undefined,{granularity:'word'});
  const graphemes=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  const fonts={
    sans:['"Microsoft YaHei UI","Microsoft YaHei","Segoe UI",sans-serif',400],
    serif:['SimSun,"Songti SC",Georgia,serif',700],
    brush:['KaiTi,STKaiti,"Segoe Print",serif',600],
    mono:['Consolas,"Microsoft YaHei",monospace',700]
  };

  function tour(p,base,t,amount,lift=0) {
    const flight=p.cityCameraStyle==='flight',street=1-smooth((base.tilt-28)/25);
    const phase=t*(flight?.205-.145*street:.11-.069*street);
    const tilt=(Math.min(88-base.tilt,8)+Math.min(base.tilt-15,8))*.5*(1-.54*street);
    return {...base,
      yaw:base.yaw+(Math.sin(phase)*(flight?44-25*street:23-11*street)+lift*(4.7-1.8*street))*amount,
      tilt:clamp(base.tilt+Math.sin(phase*.79)*tilt*amount,15,88),
      x:base.x+Math.sin(phase*1.07)*(flight?360-250*street:160-95*street)*amount,
      y:base.y+Math.sin(phase*.65)*(flight?270-190*street:95-46*street)*amount,
      zoom:base.zoom*(1-Math.sin(phase*.92)**2*(flight?.29-.16*street:.13-.06*street)*amount-lift*.087*amount)
    };
  }

  function camera(G,pose) {
    const T=G.T,view=G.camera;
    const bounds=G.cityBounds||{left:-1070,right:1070,top:-1100,bottom:1150};
    const yaw=pose.yaw*radians,angle=pose.tilt*radians;
    const flight=1-smooth((pose.tilt-31)/22);
    const viewOffset=G.viewOffset??=new T.Vector3();
    const point=G.cameraRay??=new T.Vector3();
    const orbit=(G.cameraOrbit??=new T.Vector3()).set(Math.sin(yaw)*Math.cos(angle),Math.sin(angle),Math.cos(yaw)*Math.cos(angle));
    view.fov=43;view.updateProjectionMatrix();
    view.position.copy(orbit);view.lookAt(0,0,0);view.updateMatrixWorld();
    let left=0,right=0,top=0,bottom=0;
    // At a shallow angle the top rays can clear the horizon entirely.
    // Constrain only the overhead pass to the orthophoto footprint.
    if(flight<1)for(const [x,y]of corners){
      point.set(x,y,.5).unproject(view).sub(view.position);
      const distance=-view.position.y/point.y;
      left=Math.min(left,view.position.x+point.x*distance);
      right=Math.max(right,view.position.x+point.x*distance);
      top=Math.min(top,view.position.z+point.z*distance);
      bottom=Math.max(bottom,view.position.z+point.z*distance);
    }
    const limit=Math.min((bounds.right-bounds.left)/(right-left),(bounds.bottom-bounds.top)/(bottom-top));
    const overhead=Math.min(1530*pose.zoom,limit*.97);
    const radius=T.MathUtils.lerp(overhead,1260*pose.zoom,flight);
    const reach=Math.min(575,radius*.48);
    viewOffset.set(
      T.MathUtils.lerp(clamp(pose.x,bounds.left-left*overhead,bounds.right-right*overhead),clamp(pose.x,-reach,reach),flight),
      flight*Math.max(148,398-Math.sin(angle)*radius),
      T.MathUtils.lerp(clamp(pose.y,bounds.top-top*overhead,bounds.bottom-bottom*overhead),clamp(pose.y-195,-reach,reach),flight)
    );
    view.position.copy(orbit).multiplyScalar(radius).add(viewOffset);
    // At the western waterfront a shallow flight sees both tracks and
    // their piers. Manual and overhead views keep the original orbit.
    // A low long-lens view across the Hudson. Keep the skyline off the
    // centre of the image, with room for a long reflection in front.
    const waterfront=flight*smooth((G.cityAuto||0)*1.13)*smooth((57-Math.abs(pose.yaw+102))/23);
    if(waterfront){
      const u=-2368.+pose.x*.18,v=-490.+pose.y*.38;
      const bank=G.bankCamera??=new T.Vector3();
      bank.set(.87462*u+.48481*v,102.+34.*(pose.zoom-1),.48481*u-.87462*v);
      view.position.lerp(bank,waterfront);
      const lens=G.bankAxis??=new T.Vector3();
      const turn=(-108.+(pose.yaw+102.)*.42)*radians;
      lens.set(Math.sin(turn),-.029+.002*(pose.tilt-18),Math.cos(turn)).normalize();
      orbit.lerp(lens,waterfront).normalize();
      viewOffset.copy(view.position).addScaledVector(orbit,-radius);
      view.fov=T.MathUtils.lerp(43,32+8*(pose.zoom-1),waterfront);view.updateProjectionMatrix();
    }
    G.cityDome?.position.copy(view.position);
    view.lookAt(viewOffset);view.updateMatrixWorld();
    G.cityCameraStats={x:viewOffset.x,z:viewOffset.z,angle:pose.tilt,azimuth:pose.yaw,distance:radius,
      footprint:flight>0?null:[viewOffset.x+left*radius,viewOffset.z+top*radius,viewOffset.x+right*radius,viewOffset.z+bottom*radius],bounds};
    return G.cityCameraStats;
  }

  function rowsWithTiming(ctx,rows,line,duration,page,pageCount,offset=0) {
    const source=line?.text||rows.join(' ');
    const ranges=line?ListeningEngine.sweepPlan(line,{t:line.t+duration}).ranges:[];
    const starts=[],ends=[];
    for(const range of ranges){
      for(let i=range.at;i<range.end;i++){
        starts[i]=(range.startTime-line.t)/duration;
        ends[i]=(range.endTime-line.t)/duration;
      }
    }
    let search=offset;
    return rows.map(row=>{
      const width=Math.max(1,ctx.measureText(row).width);
      const rowStart=source.indexOf(row,search);
      if(rowStart>=0)search=rowStart+row.length;
      const boundaries=[...segmenter.segment(row)].map(token=>token.index);
      if(ranges.length&&rowStart>=0){
        boundaries.length=0;
        for(let i=0;i<row.length;i++){
          if(i===0||starts[rowStart+i]!==starts[rowStart+i-1])boundaries.push(i);
        }
      }
      boundaries.push(row.length);
      const stops=[];
      for(let i=0;i<boundaries.length-1;i++){
        const from=clamp(ctx.measureText(row.slice(0,boundaries[i])).width/width);
        const to=Math.max(from,clamp(ctx.measureText(row.slice(0,boundaries[i+1])).width/width));
        const index=rowStart<0?-1:rowStart+boundaries[i];
        const estimated=(page+(index>=0?index/Math.max(1,source.length):from)*.78)/pageCount;
        const onset=starts[index]??estimated;
        // The onset travels inside each shaped word. Keep its final third
        // fully lit, even on a long note with no following lyric.
        const release=onset+.67*((ends[index]??onset)-onset);
        stops.push([from,ink(onset)],[to,ink(release)]);
      }
      if(!stops.length)stops.push([0,'red']);
      return {width,stops};
    });
  }

  function lane(p,index) {
    if(p.cityPosition==='roam')return [0,-1,1][Math.max(0,index)%3];
    return p.cityPosition==='north'?-1:p.cityPosition==='south'?1:0;
  }

  function motion(p,s,fade) {
    if(s.reduced||p.cityMotion==='steady')return 0;
    return (1-smooth(fade))*(p.cityMotion==='drift'?.038:.014);
  }

  function layout(ctx,text,w,h,p){
    const vertical=p.cityLayout==='vertical'&&!ListeningEngine.joinsLetters(text), stagger=p.cityLayout==='stagger';
    const [family,weight]=p.cityFontFamily?[p.cityFontFamily,500]:fonts[p.cityFont]||fonts.sans;
    // Keep the upper sky between the moon and the tower clear of large type.
    const size=Math.min(vertical?65:61,h*(vertical?.083:.061))*p.citySize/100;
    const {left=0,right=1,top=0,bottom=1}=p.inkArea||{};
    const roomW=(right-left)*w,roomH=(bottom-top)*h;
    const line=vertical?Math.min(h*.64,roomH*.91):Math.min(w*(stagger?.58:.72),roomW*(stagger?.76:.92));
    const block=vertical?Math.min(h*.48,roomW*.76):Math.min(h*.43,roomH*.86);
    const fit=(stagger?NarrativeLEDLayout.boardLayout:NarrativeLEDLayout.layout)(ctx,text,line,block,{
      size,min:Math.min(size,vertical?28:34),maxLines:vertical?3:2,weight,family
    });
    return {...fit,vertical,stagger,font:weight+' '+fit.size+'px '+family,secondaryFont:weight+' '+fit.size*.82+'px '+family};
  }

  const ink=t=>'rgb(255,'+Math.round(clamp(t)*238)+',0)';
  let stamp;
  function strokeGlyph(ctx,ch,x,y,font,from,to){
    if(!stamp){stamp=document.createElement('canvas');stamp.width=stamp.height=256;}
    const tile=stamp;
    const g=tile.getContext('2d');
    const cx=128,cy=128;
    g.font=font;g.textAlign='center';g.textBaseline='middle';
    const metrics=g.measureText(ch);
    const left=cx-metrics.actualBoundingBoxLeft,top=cy-metrics.actualBoundingBoxAscent;
    const width=metrics.actualBoundingBoxLeft+metrics.actualBoundingBoxRight;
    const height=metrics.actualBoundingBoxAscent+metrics.actualBoundingBoxDescent;
    const paths=NarrativeHandwriting.penGlyph(ch).strokes;
    g.clearRect(0,0,tile.width,tile.height);
    g.fillStyle=ink(to);g.fillRect(0,0,tile.width,tile.height);
    if(paths.length&&width>0&&height>0){
      const points=paths.flat(),xs=points.map(v=>v[0]),ys=points.map(v=>v[1]);
      const minX=Math.min(...xs),minY=Math.min(...ys);
      const spanX=Math.max(.015,Math.max(...xs)-minX),spanY=Math.max(.015,Math.max(...ys)-minY);
      const lengths=paths.map(path=>path.slice(1).map((b,i)=>Math.hypot(b[0]-path[i][0],b[1]-path[i][1])));
      const total=lengths.flat().reduce((sum,len)=>sum+len,0)+.035*paths.length;
      let step=total;g.lineWidth=Math.max(2,Math.min(width,height)*.34);g.lineCap='round';
      // Paint backwards so intersections light with the first stroke to reach them.
      for(let j=paths.length-1;j>=0;j--){
        const path=paths[j];step-=.035;
        for(let i=path.length-1;i>=1;i--){
          const a=path[i-1],b=path[i],length=lengths[j][i-1];
          const ax=left+(a[0]-minX)/spanX*width,ay=top+(a[1]-minY)/spanY*height;
          const bx=left+(b[0]-minX)/spanX*width,by=top+(b[1]-minY)/spanY*height;
          step-=length;
          const ramp=g.createLinearGradient(ax,ay,bx,by);
          ramp.addColorStop(0,ink(from+(to-from)*step/total));ramp.addColorStop(1,ink(from+(to-from)*(step+length)/total));
          g.strokeStyle=ramp;g.beginPath();g.moveTo(ax,ay);g.lineTo(bx,by);g.stroke();
        }
      }
    }
    g.globalCompositeOperation='destination-in';g.fillStyle='#fff';g.fillText(ch,cx,cy);g.globalCompositeOperation='source-over';
    ctx.drawImage(tile,x-cx,y-cy);
  }

  function paint(ctx,fit,rows,s,p,w,h,page){
    const place=lane(p,s.index),text=s.line?.text||s.trackTitle||'';
    const stroke=p.cityReveal==='stroke'&&!ListeningEngine.joinsLetters(text);
    const ranges=s.line?ListeningEngine.sweepPlan(s.line,{t:s.line.t+s.duration}).ranges:[];
    const schedule=new Map();
    for(const word of ranges){
        const chars=[...graphemes.segment(text.slice(word.at,word.end))];
        chars.forEach(({index},i)=>schedule.set(word.at+index,[
          (word.startTime-s.line.t+(stroke?(word.endTime-word.startTime)*i/chars.length:0))/s.duration,
          (word.startTime-s.line.t+(word.endTime-word.startTime)*(i+1)/chars.length)/s.duration
        ]));
    }
    let offset=0;
    for(const prior of fit.pages.slice(0,page).flat()){
      const found=text.indexOf(prior,offset);
      if(found>=0)offset=found+prior.length;
    }
    const {left=0,right=1,top=0,bottom=1}=p.inkArea||{};
    const roomW=(right-left)*w,roomH=(bottom-top)*h;
    const half=fit.lineHeight*rows.length/2;
    const centerX=fit.vertical?clamp(left*w+roomW*(.54+place*.15),left*w+half,right*w-half):w*(left+right)/2;
    const laneY=h*(place===0?.538:place<0?.207:rows.length>1?.839:.879);
    const centerY=fit.vertical?h*(top+bottom)/2:clamp(laneY,top*h+half,bottom*h-half);
    rows.forEach((row,ri)=>{
      const rowStart=text.indexOf(row,offset);
      offset=Math.max(offset,rowStart+row.length);
      const cross=(ri-(rows.length-1)/2)*fit.lineHeight;
      const xCenter=centerX+(fit.stagger?(ri%2===0?-1:1)*roomW*.086:0);
      const font=fit.stagger&&ri>0?fit.secondaryFont:fit.font;
      ctx.font=font;
      // Measure the sweep with the same spacing as the painted glyphs.
      if('letterSpacing' in ctx){
        ctx.letterSpacing=!fit.vertical&&!stroke&&row.length<10&&/^[\p{Script=Han}，。！？、]+$/u.test(row)
          ? (fit.size*.085)+'px' : '0px';
      }
      if(!fit.vertical&&!stroke){
        const [{width,stops}]=rowsWithTiming(ctx,[row],s.line,s.duration,page,fit.pages.length,Math.max(0,rowStart));
        const x=xCenter-width/2;
        const rtl=ListeningEngine.textDirection(row)==='rtl';
        const gradient=ctx.createLinearGradient(rtl?x+width:x,0,rtl?x:x+width,0);
        for(const [stop,color]of stops)gradient.addColorStop(stop,color);
        ctx.direction=rtl?'rtl':'ltr';ctx.fillStyle=gradient;ctx.fillText(row,xCenter,centerY+cross);return;
      }
      const units=[...graphemes.segment(row)].map(({segment,index})=>{
        const upright=fit.vertical&&/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(segment);
        return {segment,index,upright,advance:upright?fit.size*1.08:ctx.measureText(segment).width};
      });
      const available=fit.vertical?Math.min(h*.76,roomH*.94):Math.min(w*.76,roomW*(fit.stagger?.79:.94));
      const extent=units.reduce((sum,g)=>sum+g.advance,0);
      const scale=Math.min(1,available/Math.max(1,extent));
      let at=-extent/2;
      const rowWords=stroke?[]:[...segmenter.segment(row)];
      for(const unit of units){
        const center=(at+unit.advance/2)*scale;at+=unit.advance;
        if(!unit.segment.trim())continue;
        const index=Math.max(0,rowStart)+unit.index;
        const fraction=index/Math.max(1,text.length);
        const timing=schedule.get(index);
        const fallbackWord=rowWords.find(word=>unit.index>=word.index&&unit.index<word.index+word.segment.length);
        const from=timing?.[0]??(page+(stroke?fraction:(Math.max(0,rowStart)+(fallbackWord?.index??unit.index))/Math.max(1,text.length))*.8)/fit.pages.length;
        const to=timing?.[1]??from+Math.max(.015,unit.segment.length/Math.max(1,text.length)*.8/fit.pages.length);
        ctx.save();
        ctx.translate(fit.vertical?centerX-cross:xCenter+center,fit.vertical?centerY+center:centerY+cross);
        if(fit.vertical&&!unit.upright)ctx.rotate(Math.PI/2);
        ctx.scale(scale,scale);
        if(stroke)strokeGlyph(ctx,unit.segment,0,0,font,from,to);
        else{ctx.fillStyle=ink(from);ctx.fillText(unit.segment,0,0);}
        ctx.restore();
      }
    });
    if('letterSpacing' in ctx)ctx.letterSpacing='0px';
    return place;
  }
  window.NarrativeCityDirection={camera,tour,layout,paint,rowsWithTiming,lane,motion};
})();
