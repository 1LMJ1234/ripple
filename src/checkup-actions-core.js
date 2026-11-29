(function (root) {
  'use strict';
  // 曲库体检的批量处理：为每组重复推荐保留曲目并规划移除。
  // 推荐规则（确定性）：时长最长 → 最近添加 → id 字典序。当前播放曲目不可移除。
  function keyOf(group) { return group && typeof group.key === 'string' ? group.key : ''; }

  function keeperFor(group, tracks) {
    const ids = new Set(group?.ids || []);
    const candidates = (Array.isArray(tracks) ? tracks : []).filter((track) => track && ids.has(track.id));
    if (!candidates.length) return null;
    return [...candidates].sort((a, b) => {
      const durationA = Number(a.duration) || 0, durationB = Number(b.duration) || 0;
      if (durationB !== durationA) return durationB - durationA;
      const addedA = Number(a.addedAt) || 0, addedB = Number(b.addedAt) || 0;
      if (addedB !== addedA) return addedB - addedA;
      return String(a.id).localeCompare(String(b.id));
    })[0];
  }

  function plan(group, tracks, protectedIds) {
    const keeper = keeperFor(group, tracks);
    if (!keeper) return { keep: null, remove: [] };
    const protect = protectedIds instanceof Set ? protectedIds : new Set(protectedIds || []);
    const remove = (group.ids || []).filter((id) => id !== keeper.id && !protect.has(id));
    return { keep: keeper, remove };
  }

  function planAll(groups, tracks, protectedIds) {
    const plan2 = Array.isArray(groups) ? groups : [];
    const out = [];
    for (const group of plan2) {
      const result = plan(group, tracks, protectedIds);
      if (result.keep && result.remove.length) out.push({ key: keyOf(group), title: group.title || '', keep: result.keep, remove: result.remove });
    }
    return out;
  }

  const api = { keeperFor, plan, planAll };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CheckupActionsCore = api;
})(typeof window === 'object' ? window : globalThis);
