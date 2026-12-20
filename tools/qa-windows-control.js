'use strict';
const {spawn}=require('node:child_process');
const path=require('node:path');
const fs=require('node:fs');
const crypto=require('node:crypto');

// Operate only a second, muted MediaPlayer created by this test. Do not
// print or store any details for the user's other Windows media sessions.
module.exports=async({evaluate,click,wait,assert,report,root})=>{
  const file=path.join(root,'tools','fixtures','windows-control.ps1');
  const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
  const player=spawn(exe,['-MTA','-NoProfile','-NonInteractive','-WindowStyle','Hidden','-Command',fs.readFileSync(file,'utf8')],{cwd:root,windowsHide:true});
  const hash=crypto.createHash('sha256').update('powershell.exe').digest('hex');
  let text='',errors='';
  player.stdout.on('data',b=>{text+=b.toString()});
  player.stderr.on('data',b=>{errors+=b.toString()});
  const until=async(predicate,label)=>{
    const t=Date.now();
    while(!await predicate()&&Date.now()-t<5900)await wait(90);
    assert(await predicate(),label);
  };
  try{
    await until(()=>text.includes('READY')&&text.includes('Playing'),'a unique muted test transport is active');
    await evaluate('switchView("online")');await wait(400);
    await click('#sourceLibrary');await wait(425);await click('#sourceSystem');
    await wait(175);
    assert(await evaluate('!document.querySelector("#sourceDevices").childElementCount'),'no session is read before the user presses the button');
    const sel=action=>'[data-system-key="'+hash+'"][data-control='+action+']:enabled';
    const exists=action=>evaluate('!!document.querySelector('+JSON.stringify(sel(action))+')');
    await click('[data-devices]');await until(()=>exists('pause'),'only the test player is targeted by hash');
    await click(sel('pause'));await until(()=>exists('play'),'the test player acknowledges the pause');
    player.stdin.write('status\n');await until(()=>text.includes('STATE Paused'),'external player actually paused');
    await click(sel('play'));await until(()=>exists('pause'),'the test player acknowledges resume');
    player.stdin.write('status\n');await until(()=>text.includes('STATE Playing'),'external player actually resumed');
    await click('#sourceClose');
    report.windowsControl={test:'muted WinRT MediaPlayer',pause:true,play:true};
  }finally{
    player.stdin.end();
    await Promise.race([new Promise(r=>player.once('close',r)),wait(1200)]);
    if(player.exitCode===null)player.kill();
    if(errors)console.log('test session status',errors.slice(0,210));
  }
};
