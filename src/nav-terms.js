(() => {
  'use strict';
  const terms={spaceMenu:'音乐空间：选择标准、沉浸、歌词舞台或唱片室等播放视图',roomBack:'音乐库：浏览本地音乐、在线音乐和歌单',immersiveChoose:'选一张唱片：打开当前待播队列墙',personalAtmosphereName:'氛围方案：保存场景、配色和粒子的画面搭配',soundProfileName:'听感方案：保存声音实验室与设备调音',panelSectionTitle:'设置分类 · 声音与设备、歌词与舞台、场景与外观、播放与曲库、账号与隐私、系统与性能'};
  window.NavTerms={apply(){for(const[id,title]of Object.entries(terms)){const node=document.getElementById(id);if(node)node.title=title;}},terms};
})();
