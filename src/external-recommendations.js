(() => {
  'use strict';
  let generation = 0;
  const key = 'ripple-recommend-endpoint';
  const normalize = value => String(value || '').toLowerCase().replace(/[\s·.,，。()（）\-_]/g, '');
  function init() {
    const endpoint = $('#recommendEndpoint'); endpoint.value = localStorage.getItem(key) || '';
    endpoint.addEventListener('change', () => {
      localStorage.setItem(key, endpoint.value.trim().slice(0,2048));
      window.AdvancedListening.saveSnapshot();
    });
    $('#recommendRequest').addEventListener('click', request);
    $('#recommendCancel').addEventListener('click', () => {
      generation++; window.ripple.recommendExternalCancel();
      $('#recommendRequest').disabled = false; $('#recommendStatus').textContent = '已取消；继续使用本地电台';
    });
  }
  async function request() {
    const endpoint = $('#recommendEndpoint').value.trim(), query = $('#recommendQuery').value.trim();
    if (!endpoint || !query) return toast('填写推荐服务地址和本次想听的内容后再请求');
    const token = ++generation;
    $('#recommendRequest').disabled = true; $('#recommendResults').replaceChildren();
    $('#recommendStatus').textContent = '只向你填写的服务发送本次文本；正在请求…';
    try {
      const result = await window.ripple.recommendExternal({ endpoint, query, limit: 12 });
      if (token !== generation) return;
      if (!result.ok) { $('#recommendStatus').textContent = `${result.error || '服务暂不可用'}；本地电台仍可使用`; return; }
      for (const item of result.recommendations) {
        const row = document.createElement('article'); row.className = 'external-recommend-row';
        const text = document.createElement('div'), title = document.createElement('strong'), reason = document.createElement('small');
        title.textContent = `${item.title} · ${item.artist}`; reason.textContent = item.reason || item.genre || '外部服务建议'; text.append(title,reason);
        const index = state.tracks.findIndex(track => normalize(track.title) === normalize(item.title)
          && (!item.artist || normalize(track.artist).includes(normalize(item.artist))));
        const button = document.createElement('button'); button.className = 'secondary-button subtle';
        button.textContent = index >= 0 ? '播放曲库版本' : '搜索歌曲';
        button.addEventListener('click', () => {
          if (index >= 0) { openPlayDestination(); selectTrack(index,true); }
          else { const query = `${item.title} ${item.artist}`.trim(); switchView('online'); $('#onlineSearch').value = query; runOnlineSearch(query); }
        }); row.append(text,button); $('#recommendResults').append(row);
      }
      $('#recommendStatus').textContent = result.recommendations.length
        ? `收到 ${result.recommendations.length} 条服务建议；点击后才播放或搜索，平台播放权限另行核验`
        : '服务没有返回歌曲；继续使用本地电台';
    } catch (error) { if (token === generation) $('#recommendStatus').textContent = `${error.message || '请求失败'}；可以重试或使用本地电台`; }
    finally { if (token === generation) $('#recommendRequest').disabled = false; }
  }
  window.ExternalRecommendations = { init };
})();
