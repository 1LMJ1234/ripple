(function(root){
  'use strict';
  // Keep version labels such as (Live); metadata matching has other rules.
  const fold=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}]+/gu,'');
  const terms=query=>[...new Set(String(query??'').normalize('NFKC').trim().split(/\s+/u).map(fold).filter(Boolean))];
  // Many rows in a single index build share artist, album and genre. Fold
  // those fields once per synchronous pass. Never retain a title, typed
  // query, or song metadata in a long-lived cache.
  const separator='\u0001';
  let metadata;
  function text(fields){
    if (fields.length<4) return fields.map(fold).join(separator);
    if (!metadata) {
      metadata=new Map();
      queueMicrotask(()=>{metadata=null;});
    }
    const values=[fold(fields[0])];
    for (let i=1;i<fields.length;i++) {
      const key=String(fields[i]??'');
      let value=metadata.get(key);
      if (value===undefined) {
        value=fold(key);
        if (metadata.size<1024 && key.length<=160) metadata.set(key,value);
      }
      values.push(value);
    }
    return values.join(separator);
  }
  function matches(indexed,queryTerms){
    for (let i=0;i<queryTerms.length;i++) {
      if (!indexed.includes(queryTerms[i])) return false;
    }
    return true;
  }
  const api={fold,terms,text,matches};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.LibrarySearch=api;
})(typeof window==='object'?window:globalThis);
