'use strict';
// Full renderer, real preload. Only the IPC peers are simulated, no network listener.
// Entry: node tools/parallel-integration-run.cjs --only=bridges
const fs=require('node:fs');
const path=require('node:path');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const time=()=>new Date().toISOString();
module.exports=async function exercise({win,output,ipcMain,ev,click,key,type,until,blocked,errors}){
  const wc=win.webContents;
  const result={startedAt:time(),checks:[],issues:[],metrics:{},snapshots:[],trace:[],screenshots:[],errors,blocked,
    limitations:['实际加载 index.html、preload.js 和渲染模块。点歌与状态通过进程内 IPC 模拟，未启动 HTTP 服务、扫码或连接手机。',
      '内存缓存使用两条自拟搜索结果。全程禁网，不涉及真实搜索服务或账号。选择曲目仅用隔离的 45 秒合成测试信号。',
      '工坊通过应用入口打开，修改和草稿确认走键鼠事件。队列重排与私密开关由渲染端接口触发。']};
  const write=(name,bytes)=>fs.writeFileSync(path.join(output,name),bytes,{flag:'wx'});
  const snap=async file=>{
    const frame=await wc.capturePage();
    if(frame.isEmpty())throw Error('Empty capture '+file);
    write(file,frame.toPNG()); result.screenshots.push(file);
  };
  const log=(action,data={})=>result.trace.push({at:time(),action,...data});
  const check=(name,ok,detail,issue)=>{
    console.log(ok?'PASS':'FAIL',name,detail);
    result.checks.push({name,ok:!!ok,detail});
    if(!ok)result.issues.push({title:name,severity:'P1',actual:detail,...issue});
  };
  let enabled=false,packet={},releaseOld;
  const reads=[];
  const handle=(channel,fn)=>{ipcMain.removeHandler(channel);ipcMain.handle(channel,fn);};
  const status=()=>({enabled,sessionId:enabled?'simulated':'',url:'',qr:'',clients:0});
  handle('remoteControl:status',status);
  handle('remoteControl:enable',()=>{enabled=true;log('建立内存会话');return status();});
  handle('remoteControl:disable',()=>{enabled=false;log('结束内存会话');return status();});
  ipcMain.on('remoteControl:state',(_,p)=>{
    packet={at:time(),private:p.private,shared:!!p.share?.allowQueue,
      queue:p.share?.queue?.map(({title,key})=>({title,key}))||[],
      lyrics:!!p.share?.allowLyrics,cover:!!p.share?.allowCover};
    result.snapshots.push(packet);
  });
  const waitFor=async(predicate,why)=>{
    const end=Date.now()+6500;
    while(!predicate()){
      if(Date.now()>end)throw Error('等待超时 '+why);
      await sleep(40);
    }
  };
  const view=async label=>{
    const v=await ev(()=>({
      id:state.tracks[state.current]?.id,generation:state.trackSelectionGeneration,
      slots:state.playQueue.map(i=>i.queueEntryId),entry:state.currentQueueEntryId,
      trackIds:state.playQueue.map(i=>i.trackId),media:audio.currentSrc.split('/').pop(),
      dialog:document.querySelector('#workshopExit').open,
      editor:document.querySelector('#lyricEditorOverlay').open,
      focus:document.activeElement?.id,private:ExperienceTools.privateMode(),
      draft:JSON.parse(localStorage.getItem(LyricWorkshopCore.key('slot-0'))||'null'),
      lyrics:state.lyrics.map(l=>l.text),events:window.queueEvidence.slice()
    }));
    log(label,v);return v;
  };
  const pick=async key=>{log('遥控点歌',{key});wc.send('remoteControl:pick',key);await sleep(180);};
  const step='选中微澜 00，依次加入 01、02、01。开启模拟遥控并允许队列。打开本地歌词工坊，修改当前曲目后点歌第二个 01。';
  const owner='遥控与隐私组、歌词工坊组';
  try{
    await ev(()=>{
      selectTrack(state.tracks.findIndex(t=>t.id==='slot-0'),false);
      replacePlayQueue(['slot-1','slot-2','slot-1']);
      document.getElementById('remoteToggle').click();
    });
    await until(()=>document.getElementById('remoteShare').hidden===false &&
      document.getElementById('remoteToggle').disabled===false && state.lyrics[0]?.text==='离线行 slot-0');
    await waitFor(()=>enabled&&packet.at,'模拟连接');
    const initial=await view('默认连接');
    check('连接后队列、歌词与封面默认关闭',!packet.shared&&!packet.queue.length&&!packet.lyrics&&!packet.cover&&
      await ev(()=>['allowQueue','allowCover','allowLyrics'].every(id=>!document.getElementById(id).checked)),
      '开放队列 '+packet.shared+'，待播 '+packet.queue.length+'，歌词 '+packet.lyrics+'，封面 '+packet.cover,
      {owner:'遥控与隐私组',steps:'新配置加入三项，开启模拟遥控。',expected:'三项授权都关闭。',suggestion:'核对 remote-control.js 的 setupSharing 和 applyStatus。'});
    await ev(()=>document.getElementById('allowQueue').click());
    await waitFor(()=>packet.queue.length===3,'三项共享');
    const first=packet.queue;
    check('同曲两次入队可单独选取',new Set(first.map(t=>t.key)).size===3&&
      first.map(t=>t.title).join('/')==='微澜 01/微澜 02/微澜 01',
      first.map(t=>t.key+' '+t.title).join(' → '),
      {owner:'曲库与队列组、遥控与隐私组',steps:step,expected:'两个 01 的标识不同，次序保持。',suggestion:'检查 queue-view.js 的 normalizeSlots 与 remote-control.js 的 share。'});
    await ev(()=>LyricWorkshop.open());
    await until(()=>document.getElementById('lyricEditorText').getClientRects().length>0);
    await click('#lyricEditorText');
    await key('a',65,2);
    const text='[00:01.012]窗边试灯\n[00:02.345][00:07.890]纸上试光\n尚未打点的自拟行';
    await type(text);
    await click('#lyricEditorParse');
    await pick(first[2].key);
    await until(()=>document.getElementById('workshopExit').open);
    const pending=await view('工坊拦下首次点歌');
    await snap('01-draft.png');
    check('未决定草稿去留时保持曲目和队列',pending.editor&&pending.dialog&&pending.id===initial.id&&
      pending.generation===initial.generation&&pending.slots.join()===initial.slots.join(),
      '选中 '+pending.id+'，待播 '+pending.slots.length+'，确认框焦点 '+pending.focus,
      {owner,steps:step,expected:'工坊等待决定，点歌尚未消费队列。',suggestion:'核对 LyricWorkshop.deferSwitch 前后对当前条目的读取。'});
    await click('#draftContinue');
    const cancelled=await view('继续编辑');
    check('继续编辑取消切歌并保留工坊',cancelled.editor&&!cancelled.dialog&&cancelled.id===initial.id&&
      cancelled.slots.join()===initial.slots.join(),'工坊 '+cancelled.editor+'，待播 '+cancelled.slots.length+'，焦点 '+cancelled.focus,
      {owner,steps:step+'选择继续编辑。',expected:'未消费队列，仍可编辑。',suggestion:'复核 lyric-editor-ui.js 的 choose 和 deferSwitch。'});
    await pick(first[2].key);
    await until(()=>document.getElementById('workshopExit').open);
    await ev(()=>enqueueTrackNext(state.tracks.find(t=>t.id==='slot-4')));
    await waitFor(()=>packet.queue.length===4,'队列已更新');
    await click('#draftSave',380);
    const after=await view('插播后确认保存');
    check('确认时重新校验已变更的队列',after.generation===initial.generation&&after.id===initial.id&&
      after.trackIds.join()==='slot-4,slot-1,slot-2,slot-1'&&!after.editor,
      '保存后 '+after.id+'，待播 '+after.trackIds.join(' → '),
      {owner,steps:step+'等待期间插播 04，保存草稿。',expected:'旧请求失效，留在 00，待播四项完整。',suggestion:'在 remote-control.js 的 pick 回调里按最新映射重新核对条目标识。'});
    check('草稿保留重复时间标签、未打点行和毫秒精度',after.draft?.text===text&&
      after.draft?.lines?.map(l=>l.t).join()==='1.012,2.345,7.89'&&after.lyrics.join()===initial.lyrics.join(),
      '解析 '+after.draft?.lines?.map(l=>l.t).join(' / ')+' 秒，保留原文 '+(after.draft?.text===text)+'，正式首行 '+after.lyrics[0],
      {owner:'歌词工坊组',steps:step+'输入测试文本并解析时间轴，保存草稿。',expected:'三个时间点与完整原文保留，正式歌词不变。',suggestion:'核对 lyric-workshop-core.js 的 compile、restore 和工坊草稿写入。'});
    const old=packet.queue[3].key;
    await ev(()=>{LyricWorkshop.open();document.getElementById('lyricEditorBackInput').click();});
    await until(()=>document.getElementById('lyricEditorText').value.includes('尚未打点'));
    await click('#lyricEditorText');await type('新');
    await pick(old);
    await until(()=>document.getElementById('workshopExit').open);
    await ev(()=>ExperienceTools.setPrivate(true,false));
    await waitFor(()=>packet.private,'私密模式');
    const hidden=packet;
    await click('#draftSave');
    await pick(old);
    const priv=await view('私密时保存并再次点旧项');
    check('私密听歌阻断待确认和重发的点歌',priv.private&&!hidden.shared&&hidden.queue.length===0&&
      priv.generation===initial.generation&&priv.slots.join()===after.slots.join(),
      '私密 '+priv.private+'，可见待播 '+hidden.queue.length+'，当前 '+priv.id+'，本机待播 '+priv.slots.length,
      {owner,steps:step+'确认前切到私密，保存后重发旧项。',expected:'共享队列消失，两个请求均不切歌。',suggestion:'检查 experience-tools.js 的 privacy-changed 通知与 remote-control.js 的同步清空顺序。'});
    await ev(()=>ExperienceTools.setPrivate(false,false));
    await waitFor(()=>!packet.private&&packet.queue.length===4,'退出私密');
    await pick(old);
    const stale=await view('退出私密重发旧项');
    const current=packet.queue[3].key;
    check('退出私密后旧标识仍失效',current!==old&&stale.generation===initial.generation&&stale.slots.join()===priv.slots.join(),
      old+' → '+current+'，当前 '+stale.id,{owner,steps:step+'退出私密后再重发先前点歌。',expected:'仅新列表可点歌。',suggestion:'核对 remote-control.js 的 resetSharing、epoch 和 items。'});
    await pick(current);
    await until(()=>state.tracks[state.current]?.id==='slot-1'&&audio.currentTime>0);
    const actual=await view('从新列表选第二个重复项');
    check('有效点歌只消费选中的第二个重复项',actual.entry===stale.slots[3]&&actual.slots.join()===stale.slots.slice(0,3).join()&&
      actual.generation===initial.generation+1&&actual.media==='slot-1.wav',
      '当前 '+actual.id+'，剩余 '+actual.trackIds.join(' → ')+'，切歌 '+(actual.generation-initial.generation)+' 次',
      {owner:'遥控与隐私组、曲库与队列组',steps:step+'结束编辑，刷新列表，选中最后的 01。',expected:'只消费最后一个 01。',suggestion:'对照 remote-control.js 的 items 与 renderer.js 的 playQueueEntry。'});
    await ev(()=>document.getElementById('remoteToggle').click());
    await waitFor(()=>!enabled&&!packet.shared,'断开模拟遥控');
    await ev(()=>{selectOnlineSource('netease',{empty:true});return true;});
    // Resolve an older cache lookup after a more recent query has drawn.
    const q1='岸边旧稿',q2='岸边新稿';
    const slow=new Promise(resolve=>{releaseOld=resolve;});
    handle('cache:get',async(_,scope,k)=>{
      if(scope!=='online'||!k.startsWith('search:netease:'))return null;
      const q=k.slice('search:netease:'.length);
      reads.push(q);log('查询隔离缓存',{q});
      if(q===q1)await slow;
      log('返回隔离缓存',{q});
      return {cachedAt:Date.now(),result:{netease:[{platform:'netease',id:q===q1?'201':'202',
        title:q,artist:'模拟项目',album:'隔离缓存',duration:45}]}};
    });
    await click('#duetFind');
    await type(q1);
    check('本地检索不触发在线查询',!reads.length&&!blocked.includes('net:search')&&
      await ev(()=>document.getElementById('musicFinder').open),
      '缓存检索 '+reads.length+' 次，在线请求 '+blocked.filter(x=>x==='net:search').length+' 次',
      {owner:'曲库与搜索组、在线组',steps:'仅向全局搜索框输入自拟词。',expected:'没有在线查询。',suggestion:'检查 music-finder.js 的 input 事件是否触发了在线入口。'});
    await click('#musicFinder [data-finder-action=online]',380);
    await waitFor(()=>reads.includes(q1),'显式查询');
    await click('#onlineSearch');await key('a',65,2);await type(q2);
    const edited=await ev(()=>({query:document.getElementById('onlineSearch').value,
      busy:state.onlineLoading,rows:state.onlineRows.length}));
    log('改词待提交',edited);
    check('修改查询时撤销旧任务，等待显式提交',!edited.busy&&!edited.rows&&edited.query===q2&&reads.join()===q1,
      '已提交 '+reads.join()+'，草稿 '+edited.query+'，加载中 '+edited.busy,
      {owner:'在线组',steps:'显式查询旧稿，返回前改成新稿，暂不提交。',expected:'撤销旧请求，新稿不自动提交。',suggestion:'检查 online-workspace.js 的 input 以及 renderer.js 的 cancelOnlineQuery。'});
    await ev(()=>{document.getElementById('onlineQuery').requestSubmit();});
    await until(q=>!state.onlineLoading&&state.onlineRows[0]?.title===q,q2);
    releaseOld();
    await sleep(550);
    const final=await ev(()=>({titles:state.onlineRows.map(t=>t.title),label:document.getElementById('onlineStatus').textContent,
      active:state.tracks[state.current].id,time:audio.currentTime,busy:state.onlineLoading,queue:state.playQueue.map(t=>t.queueEntryId)}));
    log('旧结果返回后',final);
    await snap('02-search.png');
    check('旧查询迟到不覆盖新结果或打断播放',reads.join()===[q1,q2].join()&&final.titles.join()===q2&&
      final.active===actual.id&&final.queue.join()===actual.slots.join()&&!final.busy&&final.time>0,
      '顺序 '+reads.join(' → ')+'，最终 '+final.titles.join()+'，曲目 '+final.active+'，进度 '+final.time.toFixed(3)+' s',
      {owner:'在线组、播放组',steps:'离线缓存先查询旧稿再提交新稿，先回新稿，再回旧稿。',expected:'只保留新稿，当前曲目与待播不变。',suggestion:'核对 renderer.js 的 runOnlineSearch 在每次 await 后校验 onlineSeq。'});
    // Independent control for the start-up case. Keep the selection, token,
    // queue and draft unchanged. Only the negative match cache expires.
    let requests=0;
    const manual='[00:00.000]原文保留测试\n[00:20.000]下一段自拟行';
    handle('cache:get',(_,scope,k)=>scope==='offline'&&k==='manual-lyric:slot-0'?{lrc:manual,source:'manual'}:null);
    handle('net:search',async()=>{
      requests++;log('仅模拟预匹配空响应');
      await sleep(65);
      return {errors:{netease:'离线测试'}};
    });
    await ev(()=>{
      switchView('player',{transition:false});
      selectTrack(state.tracks.findIndex(t=>t.id==='slot-0'),false);
    });
    await until(()=>state.lyrics[0]?.text==='原文保留测试');
    await ev(()=>warmLocalMatches().then(()=>true));
    const before=await view('有近期失败记录，预匹配跳过');
    if (requests!==0||before.lyrics.length!==2) throw Error('对照组不满足预匹配条件');
    const paint=()=>ev(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
    await paint();await snap('03-manual-before.png');
    const flow=await ev(async()=>{
      const track=state.tracks[state.current];
      if(!state.tracks.slice(0,4).includes(track))throw Error('样本未在预匹配范围内');
      delete track.matchFailedAt;
      const token=state.lyricToken;
      await warmLocalMatches();
      const value=await ripple.cacheGet('offline','manual-lyric:'+track.id);
      return {token,beforeReload:state.lyricToken,stored:value.lrc};
    });
    await paint();await snap('04-manual-after.png');
    const lost=await view('清除失败记录后触发相同预匹配');
    await ev(()=>loadTrackLyrics(state.tracks[state.current]).then(()=>true));
    const restored=await view('重新加载本曲手工歌词');
    log('预匹配对照',{...flow,requests});
    if(before.id!==lost.id||before.generation!==lost.generation||flow.stored!==manual||
      restored.lyrics.join()!==before.lyrics.join())throw Error('预匹配对照中选曲或缓存发生意外变化');
    check('已显示手工歌词时后台不再检索或覆盖',requests===0&&before.lyrics.join()===lost.lyrics.join(),
      '曲目 '+lost.id+'，模拟查询 '+requests+' 次，手工歌词 '+before.lyrics.length+' → '+lost.lyrics.length+
      ' 行，缓存未变，重载后 '+restored.lyrics.length+' 行',
      {owner:'歌词工坊与在线匹配组（共享入口）',title:'后台预匹配清空已显示的手工歌词',
      steps:'将有手工歌词、无匹配编号的本地曲目放在前四首并选中。先保留近期匹配失败记录作为对照，再移除该记录，在同一曲目调用启动用的 warmLocalMatches，模拟离线错误。',
      expected:'预匹配不能替换该曲的手工歌词，失败后仍显示两行。',
      suggestion:'在 src/renderer.js 的 warmLocalMatches 跳过当前曲和已确认的手工版本。将后台缓存更新与 autoMatchLocalTrack 的前台 setLyrics 分开。'});
    result.limitations.push('预匹配对照直接调用真实 warmLocalMatches，模拟错误回包并重读原缓存。此项控制时序，不推断自然启动时的复现概率。');
    check('隔离会话无额外设备、网络请求和脚本异常',!blocked.length&&!errors.length,
      '拦截 '+blocked.join()+'，渲染错误 '+errors.length,{owner:'联测组',steps:'完整复跑 bridges。',expected:'无额外调用或脚本异常。',suggestion:'按 result.json 内 errors、blocked 定位触发点。'});
  }catch(error){
    result.error=String(error.stack||error);console.error(result.error);
    await snap('diagnostic.png').catch(()=>{});
  }finally{releaseOld?.();}
  result.metrics={messages:result.snapshots.length,cacheReads:reads.length};
  result.endedAt=time();
  const code=result.error?2:result.issues.length?1:0;
  write('result.json',JSON.stringify(result,null,2));
  write('report.md',['# 遥控点歌、工坊草稿与离线搜索','',result.startedAt+' → '+result.endedAt,'',
    '复跑命令为 ' + String.fromCharCode(96)+'node tools/parallel-integration-run.cjs --only=bridges'+String.fromCharCode(96)+'。',
    '',step+'随后依次继续编辑、改变队列、启用私密再退出，最后反向送达两条离线缓存。','',
    '[查看逐步事件、条目标识和缓存顺序](result.json)','',
    ...result.checks.map(c=>'- '+(c.ok?'通过':'失败')+' · '+c.name+'　'+c.detail),
    ...result.issues.flatMap(i=>['','## '+i.title,'',i.owner,'',i.steps,'','预期为'+i.expected,'','实际为'+i.actual,'',i.suggestion]),
    ...(result.error?['','## 工具异常','','~~~',result.error,'~~~']:[]),
    '','## 隔离范围','',...result.limitations.map(x=>'- '+x),'',...result.screenshots.map(f=>'['+f+']('+f+')  '),''].join('\n'));
  return code;
};