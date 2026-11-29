const fs=require('fs');
const original=fs.readFileSync('artifacts/visual-audit/composition-866-verify.js','utf8');
const prefix=original.slice(0,original.indexOf("  const dir=path.join(__dirname,'composition-866')"));
fs.writeFileSync('artifacts/visual-audit/immersive-8661-verify.js',prefix+String.raw`
  const dir=path.join(__dirname,'immersive-8661');fs.mkdirSync(dir,{recursive:true});
  await app.ev('ripple.windowAction("focus");switchView("player");MusicSpace.setMode("immersive");state.autoHide=false;state.lyrics=[];document.getElementById("libraryCount").textContent="1378";ListeningStudio.set("scenePolicy","off");');
  for(const [width,height]of [[2560,1368],[1440,900],[1024,768],[1180,620]]){
    await app.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
    for(const theme of ['light','dark']){
      await app.ev('Appearance.set('+JSON.stringify(theme)+');setFocusHidden(false);document.getElementById("focusLyric").classList.add("has-text");document.getElementById("focusLyricMain").innerHTML="<span class=lyric-unit>Cause I really wanna stay at your house</span>";document.getElementById("focusLyricTrans").textContent="因为我真心希望，我能永远停留在你的港湾啊";document.getElementById("focusLyricNext").textContent="I could not wait for you to come clear the cupboards";document.getElementById("focusLyric").style.setProperty("--lyric-scale","2");');await wait(450);
      const result=await app.ev('(()=>{const r=id=>document.getElementById(id).getBoundingClientRect(),l=r("focusLyric"),c=r("coverWrap"),t=document.querySelector(".transport").getBoundingClientRect(),n=document.querySelector(".nav-item[data-view=library] > span:not(.nav-icon):not(.nav-count)"),rgb=s=>s.match(/[\\d.]+/g).slice(0,3).map(Number),lum=a=>a.map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0),ink=getComputedStyle(document.querySelector("#focusLyricMain .lyric-unit")).color,paper=getComputedStyle(document.getElementById("focusLyric")).backgroundColor,a=lum(rgb(ink)),b=lum(rgb(paper));return{contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05),ink,paper,clear:l.bottom<=t.top-12&&c.bottom<=t.top-12,apart:l.left>=c.right+12,inside:l.right<=innerWidth&&l.top>=140,nav:n.scrollWidth<=n.clientWidth+1,navWidths:[n.scrollWidth,n.clientWidth],height:l.height}})()');
      check('Readable lyrics and separated controls '+width+'x'+height+' '+theme,result.contrast>=4.5&&result.clear&&result.apart&&result.inside&&result.nav,result);
      const shot=await app.call('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(dir,width+'-'+height+'-'+theme+'.png'),Buffer.from(shot.data,'base64'));
    }
  }
  fs.writeFileSync(path.join(__dirname,'immersive-8661-verify.json'),JSON.stringify({packaged,results},null,2));console.log('SUMMARY '+JSON.stringify({total:results.length,failed:results.filter(r=>!r.ok).length}));try{await app.ev('ripple.windowAction("close")')}catch{}app.close();await wait(1200);child.kill();process.exitCode=results.every(r=>r.ok)?0:1;
})().catch(e=>{console.error(e);process.exitCode=1;});
`);
