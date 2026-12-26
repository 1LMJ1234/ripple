'use strict';
// Opt in with RIPPLE_EXHIBIT_INPUT=1 on the isolated desktop light-show job.
// Feed the player's real pointer handlers and pause/resume the bundled song.
module.exports=async({ev,assert,report,capture,wait})=>{
  const data=report.exhibits={};
  const art=report.exhibitCover=await ev(`(async()=>{
    const c=document.createElement('canvas');c.width=640;c.height=400;
    const g=c.getContext('2d'),A=ExhibitScenes,id='sleeve_exhibit';
    const frame=(track,isCurrent)=>A.render(g,id,{width:640,height:400,now:0,track,isCurrent,reduced:true});
    let consumed=false;
    const until=async fn=>{
      const finish=performance.now()+2000;
      while(!fn()&&performance.now()<finish)await new Promise(requestAnimationFrame);
    };
    try{
      frame({id:'old-pressing'},()=>{consumed=true;return false});
      await until(()=>consumed);
      const staleRejected=consumed&&!A.inspect().cover;
      await until(()=>{frame({id:'new-pressing'},()=>true);return A.inspect().cover;});
      const fallback=A.inspect().cover&&A.inspect().track==='new-pressing';
      const picture=document.createElement('canvas');picture.width=400;picture.height=200;
      const p=picture.getContext('2d');p.fillStyle='#c75027';p.fillRect(0,0,400,200);
      const track={id:'new-pressing',coverUrl:picture.toDataURL()};
      await until(()=>{frame(track,()=>true);return A.inspect().cover;});
      g.globalCompositeOperation='screen';g.globalAlpha=.57;
      frame(track,()=>true);
      const {face,cover}=A.inspect();
      const color=v=>{
        const [a,b,,d]=face;
        return Array.from(g.getImageData(a[0]+.5*(b[0]-a[0])+v*(d[0]-a[0]),a[1]+.5*(b[1]-a[1])+v*(d[1]-a[1]),1,1).data);
      };
      const sample={staleRejected,fallback,cover,center:color(.5),margin:color(.12),
        restored:g.globalCompositeOperation==='screen'&&Math.abs(g.globalAlpha-.57)<.001};
      const sand=now=>A.render(g,'sand_garden',{width:640,height:400,now,quality:0});
      sand(50);A.interact('sand_garden',null,null,72);sand(62);sand(82);
      sample.pending=A.inspect().touch;sand(2100);sample.expired=!A.inspect().touch;
      return sample;
    }finally{A.suspend();}
  })()`);
  assert(art.staleRejected&&art.fallback&&art.cover,'stale art cannot publish and a missing cover gets a real RecordArt print');
  assert(art.center[0]>150&&art.center[1]<135&&art.margin[0]<100&&art.restored,'non-square print has margins and isolates its canvas state');
  assert(art.pending&&art.expired,'contact survives a lagging animation timestamp and expires on schedule');
  await ev(`(()=>{
    showSceneOnly(false);state.autoHide=false;
    setLyrics([{t:0,text:'微光落在海面',trans:'Light on the sea'},{t:95,text:'潮声回到岸边'}]);
    state.lyricIndex=-2;updateLyricsDisplay(audio.currentTime,0);
    const read=()=>ExhibitScenes.inspect(),host=document.querySelector('#playerView');
    const point=()=>read().scaleCenter||read().face.reduce((p,v)=>[p[0]+v[0]/4,p[1]+v[1]/4],[0,0]);
    const send=(kind,x,y,node=host)=>node.dispatchEvent(new PointerEvent(kind,{bubbles:true,cancelable:true,pointerId:779,
      pointerType:'mouse',isPrimary:true,clientX:x,clientY:y,button:0,detail:1}));
    const drag=(end,delta,target=host)=>{
      send('pointerdown',332,175,target);send('pointermove',332+delta,178,target);
      const moving=read().drag;send(end,332+delta,178,target);return moving;
    };
    window.__ex={read,point,send,drag,reset:()=>!document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',cancelable:true,bubbles:true}))};
    return true;
  })()`);
  for(const id of ['sleeve_exhibit','metal_tide','sand_garden']){
    const detail=data[id]={};
    await ev(`(()=>{const item=SceneRegistry.byId.get('${id}');applyTheme(item.theme,false);
      setScene(item.id,false,false);setAtmosphere(item.atmosphere,false,false);
      requestVisualPreview();return true})()`);
    await wait(850);
    const end=Date.now()+8000;
    while(await ev('SceneTransitions.status().snapshot')&&Date.now()<end)await wait(100);
    const initial=detail.initial=await ev('__ex.read()');
    assert(initial.id===id&&initial.frames>=2&&initial.face?.length===4,'player draws '+id);
    await capture('caption-'+id);
    const protectedInput=await ev(`(()=>{
      const {read,point,send,drag}=__ex,node=document.querySelector('#focusLyric');
      const a=point();
      send('click',...a,node);
      return !drag('pointerup',74,node)&&!drag('pointerup',2)&&!read().touch&&!read().drag;
    })()`);
    assert(protectedInput,'lyrics and sub-threshold gestures stay outside '+id);
    await ev("__ex.send('click',...__ex.point())");
    await wait(280);
    const hit=detail.hit=await ev('__ex.read()');
    assert(id==='sleeve_exhibit'?Math.abs(hit.yaw)>.16:hit.touch,'projected subject accepts local click in '+id);
    if(id==='metal_tide')assert(hit.plates>=350&&hit.plates<=800&&hit.contact>0&&hit.contact<hit.plates,'only a finite wave of scales moves');
    if(id==='sand_garden')assert(hit.grains>0&&hit.grains<=17500&&hit.shift>0,'the bed moves within its particle budget');
    await capture('contact-'+id);
    if(id==='metal_tide'){
      await wait(1850);
      assert(await ev('!__ex.read().touch&&!__ex.read().contact'),'contact wave ends without recurrence');
    }
    assert(await ev("__ex.drag('pointercancel',86)&&!__ex.read().drag"),'drag cancellation releases '+id);
    const songTime=await ev('audio.currentTime');
    assert(await ev("__ex.drag('pointerup',122)&&!__ex.read().drag"),'pointer release commits '+id);
    await wait(370);
    detail.rotated=await ev('__ex.read().yaw');
    assert(Math.abs(detail.rotated-hit.yaw)>.16&&await ev('!audio.paused&&audio.currentTime>'+songTime),'drag changes the local view while playback advances in '+id);
    assert(await ev('__ex.reset()'),'Home resets '+id);
    await wait(600);
    assert(await ev('Math.abs(__ex.read().yaw)<.03&&!__ex.read().touch'),'camera eases home in '+id);
    await ev('state.comfortMotion=true;requestVisualPreview();true');await wait(220);
    const calmTime=await ev("__ex.send('click',...__ex.point());__ex.read().time");
    await wait(260);
    const calm=detail.calm=await ev('__ex.read()');
    assert(calm.time===calmTime&&(id==='sleeve_exhibit'?Math.abs(calm.yaw)>.1:calm.marker),'comfortable motion still shows a selected point in '+id);
    await ev('ExhibitScenes.reset();state.comfortMotion=false;requestVisualPreview();true');
    await wait(170);
    await ev('togglePlay()');await wait(250);
    const stopped=await ev('audio.paused&&__ex.read().time');await wait(250);
    assert(stopped!==false&&stopped===await ev('__ex.read().time'),'pause holds the clock in '+id);
    await ev('togglePlay()');await wait(250);
    assert(await ev('!audio.paused&&__ex.read().time>'+stopped),'resume advances '+id);
  }
  await ev("setScene('cyber',false,false);delete window.__ex;true");
  assert(await ev('!ExhibitScenes.inspect().id'),'leaving the exhibition drops its textures and simulation');
};
