'use strict';

// Official public streams, never relayed by a catalogue host. Keep curated IDs
// separate from directory UUIDs so a later search cannot replace a saved URL.
// https://www.cnr.cn/  https://api.radio-browser.info/
// https://www.radioswissclassic.ch/en/reception/internet
// https://www.radioswissjazz.ch/en/reception/internet
const cn='中国 · 中文';
const presets=[
  ['zgzs','CNR-1 中国之声',cn,'新闻 · 综合',['中文','中国','国内','新闻','央广','cnr','news'],[
    'https://ngcdn001.cnr.cn/live/zgzs/index.m3u8',
    'https://satellitepull.cnr.cn/live/wxzgzs/playlist.m3u8'
  ]],
  ['yyzs','CNR-3 音乐之声',cn,'音乐 · 流行',['中文','中国','国内','流行','音乐','央广','cnr','pop'],[
    'https://ngcdn001.cnr.cn/live/yyzs/index.m3u8'
  ]],
  ['rsc','Radio Swiss Classic','瑞士 · 德语','古典音乐',['古典','古典音乐','瑞士','classical','classic'],[
    'https://stream.srg-ssr.ch/srgssr/rsc_de/mp3/128'
  ]],
  ['rsj','Radio Swiss Jazz','瑞士','爵士乐',['爵士','爵士乐','瑞士','jazz'],[
    'https://stream.srg-ssr.ch/srgssr/rsj/mp3/128'
  ]],
  ['jjzs','CNR-2 经济之声',cn,'财经 · 资讯',['中文','中国','国内','财经','经济','央广','cnr'],[
    'https://satellitepull.cnr.cn/live/wxjjzs/playlist.m3u8'
  ]]
];

function matches(query) {
  const term=query.normalize('NFKC').trim().toLowerCase();
  if(!term)return [];
  return presets.filter(([,title,,,tags])=>term==='精选'||tags.includes(term)||title.toLowerCase().includes(term))
    .map(([id,title,artist,album,,urls])=>{
      const lines=urls.map(url=>{
        const hls=url.endsWith('.m3u8');
        return {url,hls,quality:hls?'直播 · HLS · AAC':'直播 · MP3 · 128 kbps'};
      });
      return {uid:'preset:'+id,title,artist,album,duration:0,live:true,quality:lines[0].quality,lines};
    });
}
module.exports={matches};
