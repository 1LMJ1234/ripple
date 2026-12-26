/* Four independent gains. An absent override keeps the established stage settings. */
(function (root) {
  'use strict';
  const labels = Object.freeze({motion:'动效强度',camera:'镜头幅度',light:'光效强度',particles:'粒子密度'});
  const keys = Object.keys(labels);
  function normalize(input, base = {}) {
    return Object.fromEntries(keys.map(k => [k, Number.isFinite(input?.[k])
      ? Math.max(0,Math.min(1.5,input[k])) : base[k] ?? 1]));
  }
  function settings(style,prefs,song) {
    const base=normalize(prefs.stageTuning?.[style]);
    return song?.style===style ? normalize(song.tuning,base) : base;
  }
  function fields(id) {
    if(root.FeatureStage?.has(id))return root.FeatureStage.controls?.(id) || keys;
    if(root.TypeStageField?.supports(id)||['aurora','pv','prism','halo'].includes(id))return keys;
    if(['letterpress','lyric_book','lyric_paper'].includes(id))return ['motion','camera','light'];
    if(id==='bound_book')return ['motion','light'];
    if(['hanabi','giltwood','marquee','murmuration','chronograph','pixelport'].includes(id))return ['motion','light','particles'];
    if(['city_lights','rain_platform','neon_alley','fogged_car'].includes(id))return ['motion','light'];
    if(id.startsWith('folio_')||id==='chat')return ['motion'];
    return ['motion','camera'];
  }
  const api = {labels,normalize,settings,fields};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.StageTuning=api;
})(typeof window==='object'?window:globalThis);
