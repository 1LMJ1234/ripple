/* Run via electron tools/qa-stage-view.cjs. Isolated, silent, visual-only fixtures. */
'use strict';
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const catalog=require('../src/stage-catalog');
const tuning=require('../src/stage-tuning');
const model=require('../src/stage-view-model');
const root=path.join(__dirname,'..');
const output=path.join(root,'artifacts','qa-stage-view');
fs.mkdirSync(output,{recursive:true});
app.setPath('userData',fs.mkdtempSync(path.join(output,'profile-')));
app.commandLine.appendSwitch('mute-audio');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const lines=[
  {t:0,text:'雨后的窗台',trans:'A window after the rain'},
  {t:2,text:'灯火穿过回声',trans:'The lights return',romanization:'dēng huǒ chuān guò huí shēng',
    words:[{text:'灯火',startTime:2,endTime:2.7},{text:'穿过回声',startTime:2.8,endTime:4.2}]},
  {t:4.5,text:'翻开这本书'},{t:7,text:'你还记得吗',words:[{text:'你还记得吗',startTime:7,endTime:8.2}]},
  {t:16,text:'灯火穿过回声',trans:'The lights return'},{t:18,text:'翻开这本书'},{t:21,text:'余下的安静'}
];
const snapshot=style=>model.capture({style,generation:9,revision:1,lines,track:{title:'光落下来',artist:'Ripple'},duration:26,
  offset:0,emptyText:'暂无歌词',instrumental:false,theme:{resolved:'dark',accent:'#e6a277',accent2:'#6471bc',rgb:'230,162,119'},
  fonts:{modern:{family:'"Microsoft YaHei UI",sans-serif'}},prefs:{translation:true,lyricHierarchy:'even',stageImpact:1.15,pvStyle:'script'},
  typography:{companions:'translation'},fontSize:100,appearance:'words',
  visual:{lyricFont:'modern',lyricTrans:true,intensity:78,glow:60,spatialDepth:50,musicGlow:70,hue:7,response:80,
    qualityLevel:0,density:72,reduced:false},tuning:tuning.normalize()});
const cases=[[.75,.08],[3.25,.95],[11,.1],[16.91,.9],[21.7,.16]];
function sample(index){
  const [time,crest]=cases[index];
  return {generation:9,revision:1,time,seek:index,paused:false,seeking:false,score:{crest,bass:.4,air:.2,energy:.35,swell:.4,
    voice:.42,groove:{low:.1,mid:.2,high:.1},story:{lead:.3,travel:.4,encore:index===3?.95:0,wake:index===3?.8:0}}};
}
app.whenReady().then(async()=>{
  const report={rows:[],errors:[]};
  const log=message=>fs.appendFileSync(path.join(output,'run-'+process.pid+'.txt'),message+'\n');
  log('start');
  const win=new BrowserWindow({show:false,width:840,height:490,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
  const wc=win.webContents;
  wc.on('console-message',(_e,a,b)=>{const {level,message}=typeof a==='object'?a:{level:a,message:b};if(level===3||level==='error')report.errors.push(message);});
  const evaluate=source=>wc.executeJavaScript(source,true);
  await win.loadFile(path.join(root,'src','stage-view.html'));
  log('loaded '+(await evaluateText()));
  function evaluateText(){return wc.executeJavaScript("JSON.stringify({visible:!document.hidden,stage:typeof StageView,studio:typeof ListeningStudio,style:typeof StageCatalog})");}
  const selected=process.argv.slice(2);
  for(const {id} of catalog.stages){
    if(selected.length&&!selected.includes(id))continue;
    const row={id};report.rows.push(row);log(id);
    try{
      await evaluate('StageView.configure('+JSON.stringify(snapshot(id))+')');
      const frame=i=>evaluate('StageView.frame('+JSON.stringify(sample(i))+');StageView.inspect()');
      let state=await frame(0);
      const until=Date.now()+(state.frames?6000:100);
      while(!state.ready&&!state.error&&Date.now()<until){await sleep(80);state=await frame(0);}
      if(!state.ready||state.error)throw Error(state.error||'not ready');
      for(let i=1;i<cases.length;i++){
        state=await frame(i);
        if(!state.ready||state.error||state.time!==cases[i][0])throw Error(state.error||'wrong clock');
        if(i===1)row.surface=await evaluate(`(()=>{
          const stage=document.querySelector('#performanceStage');
          const text=[...stage.querySelectorAll('.camera-line.current .camera-text,.folio-row[aria-current=true] .folio-line,.picture-line,.book-current .book-verse,.chat-message.current p,.feature-stage')].find(n=>n.getBoundingClientRect().height>0);
          const canvas=[...document.querySelectorAll('canvas')].filter(n=>n.getBoundingClientRect().height>0&&n.width>1);
          if(document.querySelector('audio,video')||window.ripple)throw Error('extra media or app bridge');
          return {text:text?.textContent?.slice(0,80)||'',canvases:canvas.length,index:StageView.inspect().index};
        })()`);
      }
      if(row.surface.index!==1)throw Error('wrong lyric index');
      row.ok=true;
    }catch(e){row.error=e.message;log(id+' '+e.message.slice(0,280));}
  }
  fs.writeFileSync(path.join(output,'stage-view.json'),JSON.stringify(report,null,2));
  const failures=report.rows.filter(r=>!r.ok);
  console.log('projection:',report.rows.length-failures.length,'/',report.rows.length,report.errors.slice(0,4));
  await evaluate('StageView.dispose()');
  win.destroy();app.exit(failures.length||report.errors.length?1:0);
}).catch(error=>{console.error(error);app.exit(1);});
