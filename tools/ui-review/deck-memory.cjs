'use strict';
// Runs with the same fresh, muted Electron profile across real app restarts.
module.exports=async function deckMemory({test,go,runJS,click,call,wait,snap,start,stop,report}){
  const list=report.deckPresets=[];
  async function state(){
    return runJS(()=>{
      const d=RecordPlayer3D.inspect();
      const active=[...document.querySelectorAll('[data-camera-preset][aria-pressed=true]')];
      return {
        mode:d.mode,shown:active.map(b=>b.dataset.cameraPreset).join(','),
        available:[...document.querySelectorAll('[data-camera-preset]')].filter(b=>{
          const r=b.getBoundingClientRect();
          return r.width>0&&r.height>0&&!b.disabled&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
        }).length,
        ready:d.ready&&d.sceneOpacity===1&&!d.morphing,
        saved:localStorage.getItem('ripple-deck-camera'), view:localStorage.getItem('ripple-deck-view'),
        camera:d.camera,picture:document.querySelector('#vinylRoom').hasAttribute('data-picture-disc'),
        reading:MusicSpace.style,theme:Appearance.resolved,pin:document.getElementById('duetPin').ariaPressed
      };
    });
  }
  async function settle(name,condition){
    const deadline=Date.now()+18000;
    let s;
    do{
      s=await state();
      if(condition(s)){
        console.log(name,JSON.stringify(s));
        list.push({name,...s});
        test(name,true);
        return s;
      }
      await wait(112);
    }while(Date.now()<deadline);
    console.log('unsettled',name,s);
    test(name,false);
  }
  const ready=(shown,saved=shown)=>s=>s.ready&&s.available===4&&s.shown===shown&&s.saved===saved;
  const distance=(a,b)=>Math.hypot(...a.camera.map((v,i)=>v-b.camera[i]));
  const width=async(w,h)=>{
    await call('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:w<900?1.5:1,mobile:false});
    await wait(560);
  };
  const restart=async()=>{
    await stop();
    await start();
    await wait(620);
    await go('vinyl');
  };
  await go('vinyl');
  const initial=await settle('Older profile starts on the whole cabinet without writing a new preference',ready('hero',null));
  await click('#deckPressing');await wait(130);
  const positions={};
  for(const label of ['Top','Front','Hero','Needle']){
    await click('#deck3d'+label);
    const id=label.toLowerCase();
    positions[id]=await settle(label+' selects and saves its own camera',ready(id));
  }
  test('Four physically different poses',Object.values(positions).every((a,i,all)=>all.every((b,j)=>i===j||distance(a,b)>.025)));
  await snap('macro-picked',115);
  await go('lyrics');
  await runJS(()=>{
    ListeningStudio.setReadingStyle('turnscale');
    PlaybackPreferences.set('autoHide',true);
    PlaybackPreferences.set('autoHide',false);
  });
  await go('vinyl');
  const again=await settle('Leaving and returning restores the lens',ready('needle'));
  test('Moving between modes preserves the actual close-up',distance(again,positions.needle)<.001);
  await width(820,620);
  const narrow=await settle('All four lenses stay clickable in the small room',ready('needle'));
  test('Small window preserves the stylus framing',distance(narrow,positions.needle)<.001);
  await click('#deckView2d');
  await settle('Planar mode leaves the last 3D preset alone',s=>s.mode==='2d'&&s.saved==='needle'&&s.view==='2d'&&!s.ready);
  await restart();
  const flat=await settle('Restart respects a previously selected 2D view',s=>s.mode==='2d'&&s.view==='2d'&&s.saved==='needle');
  test('Picture disc, reading layout and fixed controls survive a restart',flat.picture!==initial.picture&&flat.reading==='turnscale'&&flat.pin==='true');
  await click('#deckView3d');
  const restored=await settle('Opening 3D after restart restores the stylus',ready('needle'));
  test('The restored camera is the macro, not just a selected button',distance(restored,positions.needle)<.001);
  test('Returning to the saved lens keeps its light theme',restored.theme===initial.theme&&initial.theme==='light');
  await snap('macro-restored',100);
  await click('#deck3dFront');
  const front=await settle('Low angle chosen before temporary orbit',ready('front'));
  const plate=await runJS(()=>{
    const r=document.getElementById('turntable3dCanvas').getBoundingClientRect();
    return{x:Math.round(r.x+r.width*.22),y:Math.round(r.y+r.height*.18)};
  });
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',...plate,button:'none'});
  await call('Input.dispatchMouseEvent',{type:'mouseWheel',...plate,deltaX:0,deltaY:-140});
  const manual=await settle('Wheel zoom is temporary and does not overwrite the lens',s=>ready('','front')(s)&&distance(s,front)>.001);
  await width(820,620);
  const resize=await settle('Resizing keeps the free orbit',ready('','front'));
  test('A temporary zoom is not reset to the nearest preset',distance(manual,resize)<.001);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...plate,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=6;i++){
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:plate.x+6*i,y:plate.y-3*i,button:'left',buttons:1});
    await wait(27);
  }
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:plate.x+36,y:plate.y-18,button:'left',buttons:0,clickCount:1});
  await settle('Dragging the camera keeps the explicit choice on disk',s=>ready('','front')(s)&&distance(s,resize)>.02);
  await go('standard');await go('vinyl');
  await settle('Free orbit stays available in this session',s=>ready('','front')(s)&&distance(s,front)>.001);
  await restart();
  const after=await settle('Restart restores the last clicked camera after a free orbit',ready('front'));
  test('Low angle survives a full quit and reopen',distance(after,positions.front)<.001);
  await snap('low-restored',130);
  await runJS(()=>localStorage.setItem('ripple-deck-camera','unknown-view'));
  await restart();
  const legacy=await settle('Unknown old value falls back without writing until a click',ready('hero','unknown-view'));
  test('Legacy fallback is the original wide lens',distance(legacy,initial)<.001);
  await click('#deck3dTop');
  await settle('A new explicit choice replaces a legacy placeholder',ready('top'));
};
