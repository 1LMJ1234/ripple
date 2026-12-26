/* An effect has one name in the menu, status, lab and settings. Spatial
   presets share the lab's routing. Only dry/wet effects have a blend knob. */
((root,create)=>{
  'use strict';
  if(typeof module==='object'&&module.exports)module.exports=create(require('./sound-lab-core'));
  else root.SoundOptions=create(root.SoundLabCore);
})(typeof window==='object'?window:globalThis,core=>{
  'use strict';
  const groups=[
    ['人声与音色',[
      ['vocal','人声增强','突出歌声和咬字'],
      ['podcast','播客清晰','减轻说话声的低频浑浊'],
      ['studio','录音室监听','收紧低频，提亮中高频'],
      ['subtle','细节增强','轻提轮廓与空气感'],
      ['crystal','水晶高频','突出弦乐与镲片的亮度'],
      ['soft','夜间柔声','柔化高频，保留低频厚度']
    ]],
    ['低频与节奏',[
      ['bass','超重低音','加重底鼓和贝斯'],
      ['club','俱乐部','增强节奏，拉开高低频']
    ]],
    ['环绕与现场',[
      ['wide','宽广立体声','拉开两侧的乐器'],
      ['live','现场空间','近距离的短反射'],
      ['spatial','环绕空间','向两侧和后方延展'],
      ['concert','音乐厅','舒展的厅堂反射'],
      ['cinema','影院沉浸','加深纵深和低频']
    ]],
    ['回声与质感',[
      ['radio','留声机','收窄频带，突出中频'],
      ['lofi','Lo-Fi 磁带','柔化高频，加入轻微失真'],
      ['bath','浴室混响','瓷砖般的短促反射'],
      ['dream','梦境回声','延长并柔化回声']
    ]]
  ];
  const names=Object.freeze({off:'关闭',...Object.fromEntries(groups.flatMap(([,rows])=>rows))});
  const normalize=fx=>Object.hasOwn(names,fx)?fx:'off';
  function describe(prefs,id,mix){
    const fx=normalize(id),name=names[fx],off=fx==='off';
    const {legacy,exclusive,replaced,prefs:effective}=core.route(prefs,fx);
    const spatial=Object.hasOwn(core.legacyProfiles,fx);
    const paused=exclusive||replaced;
    const adjustable=!off&&!spatial;
    const amount=adjustable?Math.round(mix*100):null;
    const note=off?'选择一个音效，均衡器和设备调音保持不变':
      paused?'独立环绕优先，此音效已暂停':
      legacy?(effective.mono?'单声道聆听中':effective.surround?'预设环绕 '+effective.intensity+'%':'预设展宽 '+effective.spread+'%'):
      '音效强度';
    return {fx,name,off,paused,spatial,adjustable,amount,note};
  }
  // Undo writes only the parameter(s) touched by the user. A later edit in
  // the lab, another device or a different effect invalidates stale changes.
  function bind(session,{read,update,active,select,mix,blend}){
    function setting(key,label,get,set,next,valid,final=true){
      session.apply('sound.'+key,get,set,next,{label,valid,final,guard:true});
    }
    function change(key,n,label,gesture,final){
      const device=read().device;
      setting(device+'.'+key,label,()=>read()[key],v=>update({[key]:v},true,gesture),
        n,()=>read().device===device,final);
    }
    function toggle(space){
      const p=read(),same=()=>read().device===p.device;
      if(!space){
        setting(p.device+'.enabled','实验室调音',()=>read().enabled,
          enabled=>update({enabled}),!p.enabled,same);
        return;
      }
      if(p.mono)return;
      const flags=()=>Number(read().enabled)*2+Number(read().surround);
      setting(p.device+'.surround','环绕开关',flags,
        v=>update({enabled:!!(v&2),surround:!!(v&1)}),flags()===3?2:3,same);
    }
    function choose(id){
      const fx=normalize(id);
      setting('effect','音效',active,select,fx);
    }
    function strength(n,final){
      const fx=active();
      if(fx==='off'||Object.hasOwn(core.legacyProfiles,fx))return;
      setting('blend.'+fx,names[fx]+'强度',()=>mix(fx),v=>blend(fx,v),
        n/100,()=>active()===fx,final);
    }
    return {change,toggle,choose,strength};
  }
  return {groups,names,normalize,describe,bind};
});
