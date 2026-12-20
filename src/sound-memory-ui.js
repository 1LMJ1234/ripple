(() => {
 'use strict';
 const key='ripple-sound-memory';let data=SoundMemoryCore.normalize(),dialog,ready=false;
 try{data=SoundMemoryCore.normalize(JSON.parse(localStorage.getItem(key)||'{}'));}catch{}
 const find=s=>dialog.querySelector(s),track=()=>state.tracks[state.current];
 function notice(message){if(ready)find('#soundMemoryStatus').textContent=message;}
 function commit(next,message){const clean=SoundMemoryCore.normalize(next);try{localStorage.setItem(key,JSON.stringify(clean));}catch{notice('保存失败：现有方案已保留，请检查本地可用空间。');return false;}data=clean;render();notice(message);return true;}
 function render(){if(!ready)return;
  const host=find('#soundSavedProfiles');host.replaceChildren();
  for(const p of data.profiles){const row=document.createElement('div');row.className='sound-profile-row';const name=document.createElement('span');name.textContent=p.name;row.append(name);
   const apply=document.createElement('button');apply.type='button';apply.textContent='应用';apply.dataset.profileApply=p.id;apply.setAttribute('aria-label','应用方案 '+p.name);apply.onclick=()=>{SoundLab.set(p.prefs);notice('已应用 '+p.name+'；可用“对比上一版”恢复。');};
   const remove=document.createElement('button');remove.type='button';remove.textContent='删除';remove.setAttribute('aria-label','删除方案 '+p.name);remove.onclick=()=>commit({...data,profiles:data.profiles.filter(x=>x.id!==p.id)},'已删除方案，当前声音不变。');row.append(apply,remove);host.append(row);
  }
  find('#soundProfileCount').textContent=data.profiles.length+' / 12';selected();
 }
 function selected(){if(!ready)return;const t=track(),saved=data.tracks.some(x=>x.id===String(t?.id));find('#soundTrackName').textContent=t?.title||'还没有选择歌曲';find('#soundTrackSave').disabled=!t;find('#soundTrackRecall').disabled=!saved;find('#soundTrackRemove').disabled=!saved;find('#soundTrackHint').textContent=saved?'已保存专属调音 · 点击应用后生效':'尚未保存 · 只记住声场与音色，不改变设备和左右耳设置';}
 function init(d){if(ready)return;dialog=d;ready=true;
  const compare=document.createElement('button');compare.id='soundCompare';compare.type='button';compare.textContent='对比上一版';compare.disabled=true;compare.onclick=()=>SoundLab.compare();find('#soundLabToggle').before(compare);
  const box=document.createElement('details');box.className='sound-memory';box.innerHTML='<summary>我的听感方案 <span id="soundProfileCount"></span></summary><p>保存设备、左右耳与实验室调音，不包含系统音量或其他音效设置。重名保存会更新原方案。</p><div class="sound-profile-save"><input id="soundProfileName" aria-label="听感方案名称" maxlength="32" placeholder="例如：夜间耳机、桌面音箱"><button id="soundProfileSave" type="button">保存当前</button></div><div id="soundSavedProfiles"></div><section class="sound-track-memory"><h4>这首歌的听感</h4><strong id="soundTrackName"></strong><p id="soundTrackHint"></p><div class="sound-track-actions"><button id="soundTrackSave" type="button">记住当前调音</button><button id="soundTrackRecall" type="button">应用歌曲调音</button><button id="soundTrackRemove" type="button">忘记此曲调音</button></div><p>按需手动应用，不随切歌自动改变声音。最多保存 200 首；满额后可先忘记不再需要的歌曲。</p></section>';
  find('#soundEffectsPage > .sound-preset-groups').before(box);
  const status=document.createElement('p');status.id='soundMemoryStatus';status.setAttribute('role','status');status.setAttribute('aria-live','polite');dialog.append(status);
  find('#soundProfileSave').onclick=()=>{
   const name=find('#soundProfileName').value.trim();if(!name)return notice('先为方案取个名字。');const existing=data.profiles.find(p=>p.name===name);
   if(!existing&&data.profiles.length>=12)return notice('已保存 12 个方案，可用同名更新或先删除一个。');
   const profile={id:existing?.id||crypto.randomUUID(),name,prefs:SoundLab.inspect().prefs};
   commit({...data,profiles:existing?data.profiles.map(p=>p.id===existing.id?profile:p):[...data.profiles,profile]},'已保存 '+name+'。');
  };
  find('#soundTrackSave').onclick=()=>{const t=track();if(!t)return;const id=String(t.id),existing=data.tracks.some(x=>x.id===id);if(!existing&&data.tracks.length>=200)return notice('已保存 200 首，请先忘记不再需要的歌曲调音。');const item={id,title:t.title,effects:SoundMemoryCore.effectSnapshot(SoundLab.inspect().prefs)};commit({...data,tracks:[item,...data.tracks.filter(x=>x.id!==id)]},'已记住这首歌的声场与音色。');};
  find('#soundTrackRecall').onclick=()=>{const item=data.tracks.find(x=>x.id===String(track()?.id));if(!item)return;SoundLab.set(item.effects);notice(SoundLab.inspect().prefs.enabled?'已应用歌曲调音，个人与设备设置保持。':'歌曲调音已载入；启用调音后生效。');};
  find('#soundTrackRemove').onclick=()=>commit({...data,tracks:data.tracks.filter(x=>x.id!==String(track()?.id))},'已忘记此曲调音，当前声音不变。');
  dialog.addEventListener('close',()=>notice(''));render();
 }
 window.SoundMemoryUI={init,selected,notice,inspect:()=>SoundMemoryCore.normalize(data)};
})();
