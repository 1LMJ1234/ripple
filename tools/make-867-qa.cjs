const fs=require('fs'),s=fs.readFileSync('artifacts/visual-audit/composition-866-verify.js','utf8');
fs.writeFileSync('artifacts/visual-audit/optical-867-verify.js',s.slice(0,s.indexOf("  const dir=path.join(__dirname,'composition-866')"))+String.raw`
  const dir=path.join(__dirname,'optical-867');fs.mkdirSync(dir,{recursive:true});
  await app.ev('ripple.windowAction("focus");state.autoHide=false;');
  for(const [width,height,deviceScaleFactor]of [[1440,900,1],[1024,768,1],[1180,620,1],[1707,912,1.5]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor,mobile:false});
    for(const theme of ['light','dark'])for(const material of ['default','frosted','liquid']){
      await app.ev('Appearance.set('+JSON.stringify(theme)+');applyMaterial('+JSON.stringify(material)+');UiLayout.openDestination("visual:.material-layout-setting")');await wait(350);
      const v=await app.ev('(()=>{const p=document.getElementById("effectPanel"),r=p.getBoundingClientRect(),s=getComputedStyle(p),b=document.getElementById("closePanel"),q=b.getBoundingClientRect(),h=document.elementFromPoint(q.x+q.width/2,q.y+q.height/2);return{inside:r.x>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,fill:s.backgroundImage,color:s.color,blur:s.backdropFilter,button:h===b||b.contains(h),reflection:getComputedStyle(p,"::after").backdropFilter}})()');
      check('Material preserves geometry and controls '+[width,height,theme,material].join('-'),v.inside&&v.button&&(material==='default'?v.blur==='none':v.blur.includes('blur'))&&v.reflection==='none',v);
      await app.ev('document.querySelector("#settingsDestinations > summary").click()');await wait(240);
      const menu=await app.ev('(()=>{const n=document.querySelector(".settings-jump-nav"),r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),inside:r.x>=10&&r.right<=innerWidth-10&&r.y>=10&&r.bottom<=innerHeight-10,scroll:n.scrollHeight>=n.clientHeight}})()');check('Section menu stays in the viewport '+[width,height,theme,material].join('-'),menu.open&&menu.inside,menu);
      if(width===1440){const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,theme+'-'+material+'.png'),Buffer.from(shot.data,'base64'));}
      await app.ev('document.getElementById("settingsDestinations").open=false;closePanel()');
    }
  }
  const particles=await app.ev('(async()=>{ParticleMotes.clear();ParticleMotes.orbit({x:400,y:300,width:80,height:40});ParticleMotes.dismiss({x:500,y:200,width:300,height:220});const active=ParticleMotes.inspect();await new Promise(r=>setTimeout(r,1600));return{active,idle:ParticleMotes.inspect().motes,pending:SurfaceSystem.inspect().pending}})()');check('Orbit and dismissal share a bounded, idle-stopping particle engine',particles.active.families.orbit>0&&particles.active.families.dismiss>0&&particles.active.motes<=1280&&particles.idle===0&&!particles.pending,particles);
  await app.ev('UiLayout.openDestination("audio:.eq-setting");document.getElementById("settingsSearchToggle").click()');await wait(350);
  const finder=await app.ev('(()=>{const n=document.getElementById("settingsFinder"),r=n.getBoundingClientRect();return{open:n.matches(":popover-open"),height:r.height,inside:r.x>=10&&r.right<=innerWidth-10&&r.bottom<=innerHeight-10}})()');check('Settings finder measures correctly before entering the top layer',finder.open&&finder.height>100&&finder.inside,finder);
  fs.writeFileSync(path.join(__dirname,'optical-867-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});
`);
