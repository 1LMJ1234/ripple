(function(root){
  'use strict';
  // Keep version labels such as (Live); metadata matching has other rules.
  const fold=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}]+/gu,'');
  const terms=query=>[...new Set(String(query??'').normalize('NFKC').trim().split(/\s+/u).map(fold).filter(Boolean))];
  const text=fields=>fields.map(fold).join('\u0001');
  const matches=(indexed,queryTerms)=>queryTerms.every(term=>indexed.includes(term));
  const api={fold,terms,text,matches};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.LibrarySearch=api;
})(typeof window==='object'?window:globalThis);
