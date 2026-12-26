/* The stage is a read-only consumer. No media URLs, queue, paths, history or device state. */
(function(root){
  'use strict';
  const pick=(value,keys)=>Object.fromEntries(keys.filter(k=>value?.[k]!==undefined).map(k=>[k,value[k]]));
  const visualKeys=['lyricFont','lyricTrans','intensity','glow','spatialDepth','musicGlow','hue','response','qualityLevel'];
  const preferenceKeys=['lyricHierarchy','translation','auroraPalette','stageImpact','cameraShot','stageMood',
    'cameraStrength','cameraPace','stageParticle','pvImpact','pvStyle','pvFocus','pvLamp','pvFitLyrics','lyricHandoff'];
  const typographyKeys=['size','font','weight','appearance','paint','hierarchy','companions','orientation','paperFocus','spotlight','turn','backdrop'];
  function line(item){
    const entry=pick(item,['t','text','trans','romanization','endTime','duration','timingSource']);
    if(Array.isArray(item.words))entry.words=item.words.map(word=>pick(word,['text','startTime','endTime']));
    return entry;
  }
  function score(value){
    return {...pick(value,['bass','air','energy','voice','swell','crest','phrase']),
      groove:pick(value.groove,['low','mid','high']),story:pick(value.story,['lead','travel','encore','wake'])};
  }
  function sanitizeScene(value){
    return Object.fromEntries(Object.entries(value||{}).filter(([k,v])=>
      !/path|url|src|image|file|custom/i.test(k) && (typeof v==='boolean'||Number.isFinite(v)||
      typeof v==='string'&&/^[A-Za-z0-9_+#:.\-]{1,60}$/.test(v))));
  }
  function copy(lines){return lines.map(line);}
  function capture({style,generation,revision,track,lines,duration,offset,emptyText,instrumental,theme,fonts,
                    prefs,typography,fontSize,appearance,visual,narrative,tuning,coverUrl}){
    const mode=pick(typography,typographyKeys);
    mode.size=fontSize;
    mode.appearance=appearance;
    if(typography?.lyricDust)mode.lyricDust=pick(typography.lyricDust,['kind','direction','life','density','size']);
    return {style,generation,revision,track:track?{title:track.title||'',artist:track.artist||'',coverUrl:coverUrl||''}:null,
      lines,duration,offset,emptyText,instrumental,theme,fonts,tuning,
      prefs:{...pick(prefs,preferenceKeys),stageStyle:style,fontSize,modeLyrics:{stage:mode,[style]:mode}},
      visual:pick(visual,[...visualKeys,'density','reduced','subtitleFont','brightness']),
      narrative:sanitizeScene(narrative)};
  }
  function accepts(current,sample){
    return !!current && sample?.generation===current.generation && sample.revision===current.revision && Number.isFinite(sample.time);
  }
  // Real cues only. A long inter-lyric gap is a candidate, not a musical label.
  function segments(lines,sectionAt) {
    const result=[];
    for(let i=0;i<lines.length;i++){
      const t=Number(lines[i].t);
      if(!Number.isFinite(t))continue;
      result.push({value:t,label:lines[i].text||'无文字',index:i});
      if(lines[i+1]?.t-t>3){
        const middle=lines[i+1].t-1;
        if(sectionAt(i,middle)==='interlude')result.push({value:middle,label:'间奏',index:i,rest:true});
      }
    }
    return result;
  }
  // A manual caption is local to the secondary screen. Changing the
  // placement to "auto" restores every value from the host on the next tick.
  function caption(raw={},key='',value){
    const data={...raw};
    if(key){
      if(key!=='position'&&data.position==='auto')data.position='bottom';
      data[key]=value;
    }
    const position=['bottom','middle','top'].includes(data.position)?data.position:'auto';
    if(position==='auto')return {position,mode:'same',size:100,inset:6};
    const mode=['lyrics','translation','romanization'].includes(data.mode)?data.mode:'same';
    const bound=(n,min,max,step,initial)=>Number.isFinite(n)?Math.max(min,Math.min(max,step*Math.round(n/step))):initial;
    return {position,mode,size:bound(data.size,60,180,5,100),inset:bound(data.inset,2,18,1,6)};
  }
  const api={score,capture,copy,accepts,segments,caption};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.StageViewModel=api;
})(typeof window==='object'?window:globalThis);
