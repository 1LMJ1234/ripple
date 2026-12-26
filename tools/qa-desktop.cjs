'use strict';
// Isolated Windows desktop checks. Never rebuild or replace a delivered file.
// npm run test:desktop -- --list [--live] [--dev] [--only=gallery,render]
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const pkg=require('../package.json'),root=path.resolve(__dirname,'..');
const output=path.resolve(root,pkg.build.directories.output.replaceAll('${version}',pkg.version));
const qa=path.join(root,'artifacts','qa-'+pkg.version);
const cases={
  'settings-page':['dpi1','small','dpi2'],
  'stage-library':['dpi1'],
  'stage-output':['dpi1','small'],
  'night-visual':['dpi1','small'],
  'feature-stage':['dpi1','small'],
  'settings-route':['dpi1','small','dpi2'],
  'lyric-library':['dpi1','small'],
  'stage-compare':['dpi1','small'],
  'blind-room':['dpi1','small'],
  'daily-picks':['dpi1','small','wide','dpi2'],'light-show':['dpi1'],'weather-stability':['wide','dpi2'],'paper-proof':['wide','small'],editions:['wide','small'],'interface-flow':['wide','small','dpi2'],vinyl:['dpi1','small'],'vinyl-fallback':['dpi1'],
  welcome:['dpi1','small'],'mixed-search':['dpi1','small','dpi2'],
  'browse-player':['dpi1','small','wide','dpi2'],'held-seek':['dpi1'],
  'exit-motion':['dpi1','small'],rooms:['dpi1','small','dpi2'],
  daily:['dpi1','small','dpi2'],'daily-fallback':['dpi1'],
  passages:['dpi1','small'],'passages-fallback':['dpi1'],
  'coast-light':['dpi1','small'],'coast-light-fallback':['dpi1'],
  beacon:['dpi1','small'],'beacon-fallback':['dpi1'],
  catalog:['dpi1','small'],'sound-path':['dpi1','small'],
  'audio-lab':['dpi1'],'audio-memory':['dpi1'],'audio-routes':['dpi1'],
  flow:['dpi1','small'],gallery:['dpi1'],'alpine-motion':['dpi1'],
  'reed-field':['dpi1','dpi2'],'reed-field-fallback':['dpi1'],
  writing:['dpi1'],particles:['dpi1'],'artwork-continuity':['dpi1'],
  'live-quiet':['dpi1','small'],'first-open':['dpi1'],
  render:['dpi1']
};
const live={'picks-live':['dpi1'],'mixed-live':['dpi1','small'],'versions-live':['dpi1'],'catalog-live':['dpi1'],'long-listen':['dpi1'],stations:['dpi1']};
// Longer visual captures and profiling are opt-in. Exclude them from
// ordinary regressions to avoid skewing the timing of adjacent runs.
const visual={fields:['dpi1'],bamboo:['dpi1'],'tidal-preview':['dpi1'],architecture:['dpi1'],'pulse-reel':['dpi1'],'city-lights':['dpi1'],previews:['dpi1'],'scene-motion':['dpi1'],'space-preview':['dpi1'],'dissolve-reel':['dpi1']};
function plan(args){
  const known=new Set(['--dev','--live','--list']);
  for(const arg of args)if(!known.has(arg)&&!/^--(?:series|only)=[\w,-]+$/.test(arg))throw Error('Unexpected option '+arg);
  const defaults=args.includes('--live')?{...cases,...live}:cases;
  const requested=args.find(a=>a.startsWith('--only='))?.slice(7).split(',')||Object.keys(defaults);
  const tables={...defaults,...visual};
  const steps=[];
  for(const id of new Set(requested)){
    if(id==='paint-comparison'){
      // Three pairs of cold profiles. Reverse the middle pair to reduce order effects.
      for(const [n,cpuPainting] of [false,true,true,false,false,true].entries()){
        const suffix=String(n+1)+(cpuPainting?'-cpu':'-auto');
        steps.push({mode:'first-open',size:'dpi1',key:'dpi1-first-open-'+suffix,live:false,cpuPainting});
      }
      continue;
    }
    if(!Object.hasOwn(tables,id))throw Error(Object.hasOwn(live,id)?'Add --live for '+id:'Unknown check '+id);
    for(const size of tables[id]){
      for(const mode of id==='render'?['render-default','render-shared','render-restored']:[id])
        steps.push({mode,size,key:size+'-'+mode,live:Object.hasOwn(live,id)});
    }
  }
  return steps;
}
function run(args){
  const steps=plan(args);
  if(args.includes('--list')){
    console.log(steps.map(s=>s.key+(s.live?' [network]':'')).join('\n'));
    return;
  }
  const dev=args.includes('--dev');
  if(steps.some(s=>['pulse-reel','space-preview','dissolve-reel'].includes(s.mode))&&
      (!process.env.RIPPLE_FFMPEG||!fs.existsSync(process.env.RIPPLE_FFMPEG)))
    throw Error('Set RIPPLE_FFMPEG to a local FFmpeg executable before recording');
  const exe=dev?path.join(root,'node_modules/electron/dist/electron.exe'):path.join(output,'Ripple-'+pkg.version+'-Windows-x64.exe');
  const series=args.find(a=>a.startsWith('--series='))?.slice(9)||'run-'+Date.now();
  if(!/^[a-z0-9][\w-]{0,47}$/i.test(series))throw Error('Invalid series name');
  const digest=crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
  const base=path.join(qa,series+'-'),record=base+'desktop.json';
  const summary={version:pkg.version,portable:!dev,sha256:digest,results:[]};
  fs.mkdirSync(qa,{recursive:true});
  for(const target of [record,...steps.map(s=>base+s.key)])
    if(fs.existsSync(target))throw Error('Use a new --series. Existing data at '+target);
  fs.writeFileSync(record,JSON.stringify(summary,null,2),{flag:'wx'});
  const env={...process.env,RIPPLE_NATIVE_QA:'background'};
  delete env.ELECTRON_RUN_AS_NODE;
  let archive;
  for(const step of steps){
    const dir=base+step.key,started=Date.now();
    const params=[path.join(root,'tools','run-next-stage-qa.js'),exe,dir,step.size,step.mode];
    if(typeof step.cpuPainting==='boolean'){
      fs.mkdirSync(dir);
      const profile=path.join(dir,'profile');
      fs.mkdirSync(profile);
      fs.writeFileSync(path.join(profile,'interface-rendering.json'),JSON.stringify({cpuPainting:step.cpuPainting}),{flag:'wx'});
    }
    if(step.mode.startsWith('render-'))params.push(base+'dpi1-render-default/profile');
    console.log('RUN '+step.key);
    const result=spawnSync(process.execPath,params,{cwd:root,env,windowsHide:true,stdio:'inherit'});
    let error='',count=0;
    try{
      if(result.error)throw result.error;
      const r=JSON.parse(fs.readFileSync(path.join(dir,'next-stage-qa.json'),'utf8'));
      count=r.checks.length;
      if(result.status!==0||!r.ok||!count||r.rendererErrors?.length||r.uncaught?.length)
        throw Error(r.error||'Native check failed');
      if(typeof step.cpuPainting==='boolean'){
        const p=r.interfacePainting;
        if(!p||p.external||p.startup!==step.cpuPainting||p.cpuPainting!==step.cpuPainting)
          throw Error('The expected isolated painting preference did not take effect');
      }
      if(!dev){
        archive??=r.packagedSource.archiveSha256;
        if(r.packagedSource.exeSha256!==digest||r.packagedSource.archiveSha256!==archive)
          throw Error('Unexpected portable or archive');
      }
    }catch(e){error=e.message.split('\n')[0].slice(0,240);}
    const item={...step,ok:!error,checks:count,ms:Date.now()-started};
    if(error){item.error=error;process.exitCode=1;}
    summary.results.push(item);
    fs.writeFileSync(record,JSON.stringify(summary,null,2)+'\n');
    if(result.signal)throw Error('Interrupted '+step.key);
  }
  console.log('Completed '+steps.length+' checks. Failures '+summary.results.filter(r=>!r.ok).length);
}
if(require.main===module)run(process.argv.slice(2));
module.exports={plan};
