/* The target of an edit is fixed at the start of the gesture. A later mode
   change, or a different set of mounted controls, cannot redirect its undo. */
((root,make)=>{
  'use strict';
  const api=make();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.TypeSettings=api;
})(typeof window==='object'?window:globalThis,()=>{
  'use strict';
  const fields=Object.freeze({
    size:{label:'字号',min:75,max:150,step:1,unit:'%'},
    letterSpace:{label:'字距',min:0,max:12,step:1,unit:'%'},
    lineSpace:{label:'行距',min:80,max:150,step:1,unit:'%'},
    stroke:{label:'描边',min:0,max:1.5,step:.1,unit:' px'}
  });
  const names={font:'歌词字体',weight:'字重',hierarchy:'主词大小',alignment:'对齐',appearance:'入场动效'};
  const keys=Object.freeze(['font','weight','hierarchy','alignment',...Object.keys(fields)]);
  function bounded(key,value,fallback){
    const rule=fields[key];
    if(value==null||!Number.isFinite(+value))return fallback;
    return Math.max(rule.min,Math.min(rule.max,+value));
  }
  // Old per-face styling is still the fallback until an explicit adjustment.
  function fine(options,legacy){
    return {letterSpace:bounded('letterSpace',options.letterSpace,bounded('letterSpace',legacy?.spacing,0)),
      stroke:bounded('stroke',options.stroke,bounded('stroke',legacy?.stroke,0))};
  }
  function create({prefs,session,face,writeFace,commit,screen,refresh}){
    function binding(key,scope){
      const {local,profile}=scope,group=key==='appearance'?'entrance':'type';
      const lane=local[group]?profile:'global';
      const path='lyrics.'+lane+'.'+key;
      if(local[group]){
        const raw=()=>prefs.modeLyrics?.[profile]||{};
        return {path,read:()=>raw()[key],write:value=>{
          const entry={...raw(),[key]:value};
          if(value===undefined)delete entry[key];
          commit('modeLyrics',{...prefs.modeLyrics,[profile]:entry});
        }};
      }
      if(key==='font')return {path,read:face,write:writeFace};
      if(key==='appearance'){
        return {path,read:()=>JSON.stringify([prefs.appearanceScope,prefs.globalAppearance]),
          encode:value=>JSON.stringify(['all',value]),
          write:raw=>{
            const [scope,value]=JSON.parse(raw);
            prefs.appearanceScope=scope||undefined;
            commit('globalAppearance',value||undefined);refresh();
          }};
      }
      if(key==='alignment'||key==='lineSpace')return {path,read:()=>prefs[key],write:value=>commit(key,value)};
      return {path,read:()=>prefs.commonType?.[key],write:value=>{
        const next={...prefs.commonType,[key]:value};
        if(value===undefined)delete next[key];
        commit('commonType',next);
      }};
    }
    function set(key,value,final=true,scope=screen()){
      if(key!=='appearance'&&!keys.includes(key))return false;
      if(fields[key]){
        value=bounded(key,value);
        if(value==null)return false;
      }
      if(key==='weight'&&value!=null&&![400,500,600,700].includes(value))return false;
      if(key==='font'&&!value&&!scope.local.type)return false;
      const {path,read,write,encode}=binding(key,scope);
      session.apply(path,read,write,encode?encode(value):value,{label:fields[key]?.label||names[key],final});
      return true;
    }
    // Scope and any first-use value are one edit. A later undo must address
    // the same mode and layout even if another editor is now on screen.
    function scope(mode,profile,group,local,seed={}){
      if(group!=='type'&&group!=='entrance')return false;
      const allowed=group==='type'?keys:['appearance','lyricDust'];
      const fields=allowed.filter(key=>Object.hasOwn(seed,key)&&seed[key]!==undefined);
      const pack=(flag,entry)=>JSON.stringify([flag,...fields.map(key=>entry?.[key])]);
      const read=()=>pack(prefs.modeScopes?.[mode]?.[group],prefs.modeLyrics?.[profile]);
      const write=value=>{
        const [flag,...values]=JSON.parse(value);
        const option={...prefs.modeScopes?.[mode]};
        if(flag==null)delete option[group];else option[group]=flag;
        if(fields.length){
          const entry={...prefs.modeLyrics?.[profile]};
          fields.forEach((key,i)=>{
            if(values[i]==null)delete entry[key];else entry[key]=values[i];
          });
          prefs.modeLyrics={...prefs.modeLyrics,[profile]:entry};
        }
        commit('modeScopes',{...prefs.modeScopes,[mode]:option});
      };
      session.apply('lyrics.'+profile+'.scope.'+group,read,write,pack(Boolean(local),seed),
        {label:group==='type'?'字体与排布范围':fields.length?'入场动效':'入场范围',guard:true});
      return true;
    }
    // The comparison sheet previews several properties in isolation. Applying
    // one column is a single edit, bound to the mode that opened that sheet.
    function comparison(scope=screen()){
      return values=>{
        const changes={};
        for(const [key,raw] of Object.entries(values)){
          if(key==='font'&&typeof raw==='string'&&raw)changes.font=raw;
          else if(key==='weight'&&[400,500,600,700].includes(raw))changes.weight=raw;
          else if(['lineSpace','letterSpace','stroke'].includes(key)&&bounded(key,raw)!=null)changes[key]=bounded(key,raw);
        }
        const keys=Object.keys(changes);
        if(!keys.length)return false;
        const name=scope.local.type?scope.profile:'global';
        const entries=keys.map(key=>[key,binding(key,scope)]);
        const read=()=>JSON.stringify(Object.fromEntries(entries.map(([key,field])=>[key,field.read()])));
        const write=serialized=>{
          const next=JSON.parse(serialized);
          if(scope.local.type){
            const mode={...prefs.modeLyrics?.[name]};
            for(const key of keys){
              if(Object.hasOwn(next,key))mode[key]=next[key];
              else delete mode[key];
            }
            commit('modeLyrics',{...prefs.modeLyrics,[name]:mode});
            return;
          }
          const common={...prefs.commonType};
          let changed=false;
          for(const [key,field] of entries){
            if(Object.is(next[key],field.read()))continue;
            if(key==='font'||key==='lineSpace')field.write(next[key]);
            else{
              if(Object.hasOwn(next,key))common[key]=next[key];
              else delete common[key];
              changed=true;
            }
          }
          if(changed)commit('commonType',common);
        };
        session.apply('lyrics.'+name+'.proof',read,write,JSON.stringify(changes),{label:'同句试字'});
        return true;
      };
    }
    return {set,scope,comparison};
  }
  return {fields,keys,create,fine};
});
