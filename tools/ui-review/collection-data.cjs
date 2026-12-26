'use strict';
module.exports = async function create({ runJS, socket, count = 89, playlists = 9 }) {
  const ws = socket();
  const net = [];
  const record = (ev) => {
    const { method, params } = JSON.parse(ev.data);
    if (method === 'Network.requestWillBeSent' && /^https?:/.test(params.request.url)) net.push(params.type);
  };
  ws.addEventListener('message', record);
  const prepare = function (total, playlists) {
    const [a, b] = state.tracks.slice();
    const tracks = [a, b];
    const names = [
      '日落之后',
      '潮汐之间',
      '雾气穿过长廊',
      '晚风吹过栈桥',
      '北方的松林',
      '向海而去',
      '下一班渡轮',
      '风里的海棠',
      '离岸四公里',
      '纸船',
      '手心的光',
      '星海流转',
      '没有回程的列车',
      '在河畔等一场雨',
      '漫长的假日',
      '空旷的车站',
      '逆风而行',
      '月落时分',
    ];
    const artists = ['沈屿', '南弦', '回南天乐队', '樱枝', '南风与树', '许原', '夜航电台', '米洛'];
    const lists = [
      '暮色来信',
      '海岸线',
      '灯塔在望',
      '透明的清晨',
      '有光的地方',
      '慢拍四季',
      '第七个夏天',
      '傍晚六点',
      '远山',
      '风与水',
      '湖畔手记',
      '慢速人生',
    ];
    const covers = lists.map((name, i) => {
      if (!i) return a.coverUrl;
      const art = document.createElement('canvas');
      art.width = art.height = 324;
      const p = art.getContext('2d'),
        tau = Math.PI * 2;
      let seed = 271 * i + 49;
      const random = () => (seed = Math.imul(48271, seed) >>> 0) / 4294967296;
      const [top, bottom, light, ink] = [
        [],
        ['#275e76', '#b6dcd0', '#f7d8bc', '#f0eee0'],
        ['#ddccc0', '#ce5343', '#ffebb3', '#342937'],
        ['#043e37', '#aac285', '#e4f6dd', '#ffffff'],
        ['#2b2952', '#c889ab', '#f4b383', '#ffe0cf'],
        ['#e8decb', '#9d985e', '#eb6e3d', '#23312a'],
        ['#144953', '#22678a', '#ffd57b', '#feeccd'],
        ['#2c2132', '#90464d', '#f8905a', '#fff4cd'],
        ['#c7d3d7', '#9aacb6', '#f7f2eb', '#253146'],
        ['#3f2762', '#805596', '#fd90b6', '#ffe7b2'],
        ['#e2dac4', '#77a2a5', '#f2904c', '#1b393c'],
        ['#551c31', '#c05174', '#fff3b0', '#fdf9e8'],
      ][i];
      const grad = p.createLinearGradient(0, 0, 60, 324);
      grad.addColorStop(0, top);
      grad.addColorStop(1, bottom);
      p.fillStyle = grad;
      p.fillRect(0, 0, 324, 324);
      const x = 65 + random() * 190,
        y = 112 + random() * 55;
      p.fillStyle = light;
      p.beginPath();
      p.arc(x, y, 17 + random() * 45, 0, tau);
      p.fill();
      if (i % 3 === 1) {
        for (let l = 0; l < 14; l++) {
          p.globalAlpha = 0.1 + l * 0.049;
          p.fillStyle = l % 3 ? top : '#1a1928';
          p.beginPath();
          p.moveTo(-1, 330);
          for (let j = -1; j < 332; j += 3)
            p.lineTo(
              j,
              167 + 11 * l + Math.sin(j / 47 + i + l * 0.3) * 17 + Math.cos(j / 19 + i) * 2 + random() * 4
            );
          p.lineTo(333, 330);
          p.fill();
        }
        for (let n = 0; n < 230; n++) {
          p.globalAlpha = 0.06 + random() * 0.26;
          p.fillStyle = light;
          p.fillRect(x - 40 + random() * 80, 188 + random() * 138, random() * 14, 1);
        }
      } else if (i % 3 === 2) {
        for (let n = 0; n < 48; n++) {
          p.fillStyle = n % 2 ? ink : bottom;
          p.globalAlpha = 0.25 + random() * 0.35;
          const h = 8 + random() * 140;
          p.fillRect(random() * 324, 324 - h, random() * 25 + 3, h);
        }
        p.globalAlpha = 0.9;
        p.fillStyle = ink;
        p.fillRect(x - 3, 115, 6, 190);
        p.fillRect(x - 9, 125, 18, 9);
        p.fillRect(x - 7, 112, 14, 13);
        p.fillStyle = light;
        p.fillRect(x - 5, 116, 10, 5);
      } else {
        p.translate(x, 226);
        p.rotate(i / 5);
        for (let n = 0; n < 42; n++) {
          p.globalAlpha = 0.12 + random() * 0.44;
          p.fillStyle = n % 4 ? ink : light;
          p.rotate(tau / 42);
          p.beginPath();
          p.ellipse(0, -93 + random() * 50, 11 + random() * 9, 40 + random() * 60, 0, 0, tau);
          p.fill();
        }
        p.resetTransform();
      }
      p.globalAlpha = 1;
      p.fillStyle = ink;
      p.font = '500 25px SimSun';
      p.fillText(name, 21, 47);
      p.globalAlpha = 0.65;
      p.font = '13px Georgia';
      p.fillText('R I P P L E    /    ' + ('0' + (i + 1)).slice(-2), 22, 69);
      for (let n = 0; n < 5500; n++) {
        p.globalAlpha = random() * 0.095;
        p.fillStyle = n % 2 ? '#000' : '#fff';
        p.fillRect(random() * 324, random() * 324, 1, 1);
      }
      return art.toDataURL('image/jpeg', 0.91);
    });
    b.coverUrl = covers[1];
    for (let i = 2; i < total; i++) {
      const pos = i % lists.length;
      const title =
        names[i % names.length] +
        (['', ' · 河岸现场', ' · 乐器版', ' · 雨季录音', ' · 黄昏重奏'][Math.floor(i / names.length)] || '') +
        (i > 15 ? ' · 暮色' : '');
      tracks.push({
        ...a,
        id: 'fixture_file_' + i,
        artist: artists[(i * 17) % artists.length],
        title,
        album: lists[pos],
        duration: 127 + ((i * 23) % 211),
        year: 2014 + pos,
        coverUrl: covers[pos],
      });
    }
    state.tracks = tracks;
    persistLibrary();
    renderTrackList();
    const sets = Array.from({ length: playlists }, (_, n) => ({
      id: 'demo_' + n,
      name:
        [
          '暮色列车',
          '暖色的晚风',
          '暮色里的第一颗星',
          '晴天的长途旅行',
          '日落收音机',
          '暮色与海岸线',
          '安静听雨',
          '在路上',
          '夜色如歌',
        ][n] || '暮色 · ' + (n + 1),
      createdAt: Date.now() - n * 4800,
      items: tracks
        .slice(n, n + 35 - (n % 4) * 7)
        .map(({ id, title, artist, album, duration }) => ({ id, title, artist, album, duration })),
    }));
    localStorage.setItem('ripple-local-playlists', JSON.stringify({ version: 1, playlists: sets }));
    LocalPlaylistsUI.render();
    window.__probe = { mine: 0, online: [], discovery: 0 };
    loadMyPlaylists = async () => {
      __probe.mine++;
    };
    runOnlineSearch = async (query) => {
      __probe.online.push(query);
    };
    state.mine.loaded = false;
    state.mine.loading = false;
  };
  await runJS(prepare, count, playlists);
  return {
    net,
    close() {
      ws.removeEventListener('message', record);
    },
  };
};
