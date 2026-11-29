'use strict';
exports.run=async({evaluate,click,capture,assert,wait,report})=>{
 await evaluate('CreativeStudio.close();closePanel();SoundLab.close();SoundLab.open();');await wait(200);
 await click('#soundLab [data-sound-tab="effects"]');
 await evaluate('document.querySelector("#soundProfileName").value="耳机 <b>暖声</b>";SoundLab.set({enabled:true,bass:34,left:[0,2,0,0,0,0],device:"headphones"});');
 await click('#soundProfileSave');
 assert(await evaluate('SoundMemoryUI.inspect().profiles.length===1&&document.querySelector(".sound-profile-row>span").textContent==="耳机 <b>暖声</b>"&&!document.querySelector(".sound-profile-row b")'),'Named sound profile saves safely through native UI');
 await evaluate('document.querySelector("#soundProfileName").value="临时方案";');await click('#soundProfileSave');await click('[aria-label="删除方案 临时方案"]');assert(await evaluate('SoundMemoryUI.inspect().profiles.length===1'),'Deleting a named profile preserves other profiles and current settings');await evaluate('document.querySelector("#soundProfileName").value="耳机 <b>暖声</b>";');
 await evaluate('SoundLab.set({bass:55});');await click('#soundProfileSave');assert(await evaluate('SoundMemoryUI.inspect().profiles.length===1&&SoundMemoryUI.inspect().profiles[0].prefs.bass===55'),'Saving same profile name updates without duplication');
 await evaluate('SoundLab.set({bass:0,device:"laptop",left:[0,0,0,0,0,0]});');await click('[data-profile-apply]');
 assert(await evaluate('SoundLab.inspect().prefs.bass===55&&SoundLab.inspect().prefs.device==="headphones"&&SoundLab.inspect().prefs.left[1]===2'),'Profile restores complete laboratory and personal sound');
 await click('#soundTrackSave');await click('#soundTrackRemove');assert(await evaluate('SoundMemoryUI.inspect().tracks.length===0&&document.querySelector("#soundTrackRecall").disabled'),'Forgetting a song memory disables recall without touching the track');await click('#soundTrackSave');await evaluate('SoundLab.set({bass:0,device:"laptop",left:[0,0,0,0,0,0],enabled:false});');await click('#soundTrackRecall');
 assert(await evaluate('SoundLab.inspect().prefs.bass===55&&SoundLab.inspect().prefs.device==="laptop"&&SoundLab.inspect().prefs.left[1]===0&&!SoundLab.inspect().prefs.enabled'),'Song recall preserves device, ears and bypass state');
 await wait(500);await evaluate('SoundLab.set({bass:12});');await wait(500);await evaluate('SoundLab.set({bass:72});');await click('#soundCompare');assert(await evaluate('SoundLab.inspect().prefs.bass===12'),'One action compares the previous actual processing parameters');await click('#soundCompare');assert(await evaluate('SoundLab.inspect().prefs.bass===72'),'Comparison returns to adjusted settings');
 const writes=await evaluate('(async()=>{SoundLab.flush();const before=SoundLab.inspect().writes;for(let i=0;i<100;i++)SoundLab.set({bass:i});const during=SoundLab.inspect().writes;await new Promise(r=>setTimeout(r,180));return{before,during,after:SoundLab.inspect().writes};})()');
 assert(writes.before===writes.during&&writes.after===writes.before+1,'One hundred slider changes coalesce into one storage write',writes);
 const failure=await evaluate('(()=>{const old=Storage.prototype.setItem,before=JSON.stringify(SoundMemoryUI.inspect());try{Storage.prototype.setItem=function(k,v){if(k==="ripple-sound-memory")throw new DOMException("full","QuotaExceededError");return old.call(this,k,v);};document.querySelector("#soundProfileName").value="无法保存";document.querySelector("#soundProfileSave").click();return{kept:JSON.stringify(SoundMemoryUI.inspect())===before,message:document.querySelector("#soundMemoryStatus").textContent};}finally{Storage.prototype.setItem=old;}})()');
 assert(failure.kept&&failure.message.includes('失败'),'Storage failure preserves previous saved profiles and reports failure',failure);
 await evaluate('document.querySelector("#soundProfileName").value="耳机 <b>暖声</b>";');
 await capture('836-saved-listening');
 const selected=await evaluate('(async()=>{const i=state.current,other=state.tracks.findIndex((t,n)=>n!==i);const before=SoundLab.inspect().prefs.bass;if(other<0)return false;selectTrack(other,false);const same=SoundLab.inspect().prefs.bass===before;selectTrack(i,true);await playAudio();return same&&SoundLab.inspect().prefs.bass===before;})()');
 assert(selected,'Real track changes do not silently apply saved song effects');
 await click('#soundLabClose');assert(await evaluate('!SoundLab.inspect().pendingSave'),'Closing flushes pending sound preferences');
 report.sound836={writes,profileCount:await evaluate('SoundMemoryUI.inspect().profiles.length'),trackCount:await evaluate('SoundMemoryUI.inspect().tracks.length')};
 await evaluate('ListeningStudio.set("fontSize",120);');
};
exports.restart=async({evaluate,assert})=>{
 assert(await evaluate('SoundMemoryUI.inspect().profiles.some(p=>p.name==="耳机 <b>暖声</b>"&&p.prefs.bass===55)&&SoundMemoryUI.inspect().tracks.length===1'),'Native restart restores named and per-song listening memories');
};
