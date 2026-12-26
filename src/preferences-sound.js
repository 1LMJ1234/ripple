/* Goal, effect and device pages subscribe to the same lab. Rendering a
   page or changing the filter never sends an audio command. */
(()=>{
  'use strict';
  const by=id=>document.getElementById(id);
  const make=(name,cls='',text='')=>{
    const node=document.createElement(name);
    if(cls)node.className=cls;
    if(text)node.textContent=text;
    return node;
  };
  const button=(name,fn)=>{
    const node=make('button','',name);
    node.type='button';node.addEventListener('click',fn);
    return node;
  };
  const value=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
  const pressed=(node,flag)=>{
    if(node.getAttribute('aria-pressed')!==String(flag))node.setAttribute('aria-pressed',String(flag));
  };
  const move=(event)=>UiTransportMenus.moveChoice(event,event.currentTarget);
  const direct=(label,target)=>button(label,e=>UiLayout.openDestination('audio:'+target,{focusFrom:e.currentTarget}));
  const choices=[
    ['人声','人声突出','vocalFocus'],
    ['低音','低频厚度','bass'],
    ['空间','环绕强度','intensity']
  ];
  function hearing(edit){
    const root=by('hearingGoals'),page=root.parentElement;
    page.classList.add('ps-page');
    const stage=make('div','ps-listen'),tone=make('div','tone-settings'),tools=make('div','ps-destinations');
    root.before(stage);
    stage.append(root,tone,tools);
    root.setAttribute('role','group');
    root.setAttribute('aria-label','调节目标');
    root.addEventListener('keydown',move);
    const info=make('span','tone-device'),row=make('div','tone-row');
    const diagram=ToneDiagram.mount();
    const presentation=make('div','tone-presentation');
    presentation.append(diagram.box);
    tone.append(presentation);
    // The drawing follows the selected value even while processing is off.
    const paths=[
      'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5.5 11.5v.8a6.5 6.5 0 0 0 13 0v-.8M12 19v3m-3 0h6',
      'M3 10v4m4-9v14m5-17v20m5-16v12m4-8v4',
      'M5 7a8 8 0 0 0 0 10m14-10a8 8 0 0 1 0 10M8 9a4.5 4.5 0 0 0 0 6m8-6a4.5 4.5 0 0 1 0 6M10.5 12a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0'
    ];
    let current=0;
    const toggle=button('',()=>edit.toggle(current===2));
    toggle.className='ps-power';
    const details=button('',e=>UiLayout.openDestination(current===2?'audio:#soundFieldPage':'audio:#soundEffectsPage',{focusFrom:e.currentTarget}));
    details.setAttribute('aria-haspopup','dialog');
    row.append(info,toggle,details);
    const hint=make('small','ps-hint');
    const entries=choices.map(([name,label,key],i)=>{
      let gesture;
      const b=button('',()=>{
        const changed=current!==i;
        current=i;
        sync(SoundLab.status());
        if(changed)UiMotion.content(row);
        tone.scrollIntoView({block:'nearest',behavior:'instant'});
        if(b.matches(':focus-visible'))input.focus({preventScroll:true});
      });
      b.dataset.hearing=key;
      b.setAttribute('aria-controls','goal-'+key);
      const input=RangeEditor.mount(tone,{id:'goal-'+key,key,owner:'sound',value:0,
        spec:{label,min:0,max:100},commit:(n,final)=>{
          edit.change(key,n,label,gesture,final);
          if(final)gesture=null;
        }});
      input.onpointerdown=()=>{gesture={}};
      input.onpointercancel=()=>{gesture=null;EditSession.finish()};
      input.onblur=()=>{gesture=null};
      const icon=make('span','tone-icon');
      icon.setAttribute('aria-hidden','true');
      icon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="'+paths[i]+'"/></svg>';
      const level=make('small');
      const copy=make('span','tone-name');
      copy.append(make('strong','',name),make('span','',label));
      b.append(icon,copy,level);root.append(b);
      return {b,input,key,level};
    });
    tone.append(row,hint);
    for(const [name,help,target] of [
      ['均衡器','音色预设与十段频率','.eq-setting'],
      ['听音设备','耳机、音箱与校准','#soundPersonalPage'],
      ['音效','混响、现场与细节','#audioFxSwitch']
    ]){
      const b=direct('',target);
      b.append(make('strong','',name),make('small','',help));tools.append(b);
    }
    if (window.RoomCalibration) tools.append(RoomCalibration.entry('goal'));
    function sync({prefs,profile,output}){
      const space=current===2,mono=space&&prefs.mono;
      const on=prefs.enabled&&(!space||prefs.surround)&&!mono;
      entries.forEach(({b,input,key,level},i)=>{
        pressed(b,current===i);
        input.parentElement.hidden=current!==i;
        value(level,prefs[key]+'%');
        RangeEditor.reflect(input,prefs[key]);
      });
      diagram.sync(current,prefs[choices[current][2]]);
      const caption=space?'环绕':'调音';
      toggle.disabled=mono;
      toggle.setAttribute('aria-label',space?'环绕开关':'听感处理总开关');
      toggle.title=space?'只切换环绕效果':'切换实验室整体调音';
      pressed(toggle,on);
      value(toggle,mono?'单声道':caption+(on?'已开':'已关'));
      value(details,space?'声场微调':'音色微调');
      value(info,profile+'调音 · '+output);info.title=info.textContent;
      const text=mono?'当前为单声道，可在听音设备中切换。':
        !on?'调整的数值会保留，开启'+(space?'环绕':'实验室调音')+'后生效。':
        space&&prefs.intensity===0?'强度为零，当前没有环绕效果。':'';
      hint.hidden=!text;value(hint,text);
    }
    return sync;
  }
  function labLanding(){
    const open=by('soundLabOpen'),page=open.closest('.setting');
    page.classList.add('ps-page');
    const area=make('div','ps-readout'),list=make('div','ps-lab-links');
    page.querySelector('label').textContent='当前听感';
    const note=page.querySelector('.setting-help');
    note.textContent='耳机和音箱分别记忆。切换声场会保留音色和均衡器设置。';
    const entries=[
      ['声场与环绕','聚焦人声、调乐器纵深和低频','#soundFieldPage','M3 12c0-7 18-7 18 0s-18 7-18 0M7 12c0-4 10-4 10 0s-10 4-10 0M12 12h.1'],
      ['音色与预设','试听音色、微调频段和保存听感方案','#soundEffectsPage','M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4'],
      ['设备与听感','更换输出、调整平衡和左右耳增益','#soundPersonalPage','M4 15v-4a8 8 0 0 1 16 0v4M4 13h4v7H6a2 2 0 0 1-2-2zM20 13h-4v7h2a2 2 0 0 0 2-2z'],
      ['环绕盲听','用同一片段比较原声与环绕','#blindOpen','M7 4v16M17 4v16M3 12h8M13 9h8']
    ];
    const readings=['调音状态','设备调音','当前输出'].map(key=>{
      const cell=make('div'),text=make('strong');
      cell.append(make('span','',key),text);area.append(cell);return text;
    });
    entries.forEach(([label,hint,target,d],i)=>{
      const b=i?button('',e=>UiLayout.openDestination('audio:'+target,{focusFrom:e.currentTarget})):open;
      b.className='ps-lab-link';
      b.setAttribute('aria-controls',target.slice(1));
      b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+d+'"/></svg>';
      b.setAttribute('aria-haspopup','dialog');
      b.append(make('strong','',label),make('small','',hint));list.append(b);
    });
    if (window.RoomCalibration) list.append(RoomCalibration.entry('lab'));
    note.before(area);page.append(list);
    return ({prefs,profile,output})=>{
      value(readings[0],!prefs.enabled?'已关闭':prefs.mono?'单声道':prefs.surround?'环绕 '+prefs.intensity+'%':'已开启');
      value(readings[1],profile);
      value(readings[2],output);
      readings[2].title=output;
    };
  }
  function effects(edit){
    const box=by('audioFxSwitch'),page=box.closest('.setting');
    page.classList.add('ps-page','ps-fx');
    let last=state.audioFx,filter=-1;
    const adjust=make('div','tone-settings'),row=make('div','tone-row');
    const status=make('strong','ps-current'),note=make('small','ps-hint');
    status.setAttribute('aria-live','polite');
    const off=button('关闭音效',()=>edit.choose('off'));
    off.dataset.fx='off';
    const restore=button('',()=>edit.choose(last));
    const field=direct('声场微调','#soundFieldPage'),lab=direct('音色精调','#soundEffectsPage');
    row.append(status,restore,off,field,lab);adjust.append(row,note);
    const input=RangeEditor.mount(adjust,{id:'effectStrength',key:'effectStrength',owner:'sound',value:100,
      spec:{label:'音效强度',min:0,max:100},commit:edit.strength});
    const filters=make('div','fx-filters'),list=make('div','ps-effects');
    box.append(adjust,filters,list);
    filters.setAttribute('role','group');filters.setAttribute('aria-label','按听感筛选音效');
    filters.addEventListener('keydown',move);list.addEventListener('keydown',move);
    const choices=new Map();
    const sections=SoundOptions.groups.map(([label,rows])=>{
      const section=make('section','ps-effect-group');
      section.append(make('h4','',label));
      for(const [id,name,help] of rows){
        const b=button('',()=>{
          edit.choose(id);
          if(!b.matches(':focus-visible'))adjust.scrollIntoView({block:'nearest',behavior:'instant'});
        });
        b.dataset.fx=id;
        b.append(make('strong','',name),make('small','',help));
        choices.set(id,b);section.append(b);
      }
      list.append(section);
      return section;
    });
    ['全部',...SoundOptions.groups.map(([name])=>name)].forEach((name,i)=>{
      const b=button(name,()=>{
        if(filter===i-1)return;
        filter=i-1;
        for(const item of filters.children)pressed(item,item===b);
        sections.forEach((node,index)=>{node.hidden=filter!==-1&&index!==filter});
        UiMotion.content(list);
      });
      pressed(b,i===0);filters.append(b);
    });
    let selected;
    return ({prefs})=>{
      const view=SoundOptions.describe(prefs,state.audioFx,fxMixValue(state.audioFx));
      if(selected!==view.fx){
        for(const [id,b] of choices){
          b.classList.toggle('active',id===view.fx);
          pressed(b,id===view.fx);
        }
        selected=view.fx;
        if(!view.off)last=view.fx;
        if(box.getClientRects().length)UiMotion.content(adjust);
      }
      value(status,view.off?'未启用音效':view.name+(view.paused?' · 暂停':''));
      off.hidden=view.off;restore.hidden=!view.off||last==='off';
      value(restore,'恢复'+SoundOptions.names[last]);
      field.hidden=!view.spatial&&!view.paused;lab.hidden=!field.hidden;
      input.parentElement.hidden=!view.adjustable;
      if(view.adjustable){
        const label=view.paused?'预存强度':'音效强度';
        value(input.previousElementSibling,label);input.setAttribute('aria-label',label);
        RangeEditor.reflect(input,view.amount);
      }
      note.hidden=view.adjustable&&!view.paused;
      value(note,view.note);
    };
  }
  function lab(){
    const host=by('soundLab');
    const field=by('soundFieldPage'),personal=by('soundPersonalPage');
    // Keep SoundStage's SVG and every bound device or preset element alive.
    const seat=make('div','ps-orbit');
    const mix=by('soundFieldMix'),room=field.querySelector('.sound-spatial-room');
    mix.before(seat);seat.append(room,mix);
    const audition=field.querySelector('.sound-auditions');
    const caption=make('h4','ps-heading','声道试听');audition.before(caption);
    const route=make('section','ps-output');
    const out=by('soundOutput').parentElement,refresh=by('soundOutputRefresh');
    out.before(route);route.append(out,refresh,by('soundOutputNote'),by('soundDeviceInfo'));
    const devices=personal.querySelector('select[data-sound=device]').parentElement;
    const tune=make('section','ps-device');
    devices.before(tune);
    tune.append(devices,...personal.querySelectorAll(':scope > .sound-slider, :scope > .sound-check'));
    host.classList.add('ps-lab');
  }
  function install(){
    if(!by('hearingGoals')||!by('soundLabOpen')||!by('equalizerPlot'))return;
    const edit=SoundOptions.bind(EditSession,{
      read:()=>SoundLab.status().prefs,update:SoundLab.set,
      active:()=>state.audioFx,select:setAudioFx,mix:fxMixValue,blend:setFxMix
    });
    const views=[hearing(edit),labLanding(),effects(edit)];
    NoiseControls.mountFull();lab();
    let previous;
    function sync(){
      const info=SoundLab.status(),p=info.prefs;
      const signature=[state.audioFx,fxMixValue(state.audioFx),info.output,p.device,
        p.mono,p.enabled,p.surround,p.intensity,p.vocalFocus,p.bass];
      if(previous&&previous.every((v,i)=>signature[i]===v))return;
      previous=signature;
      for(const view of views)view(info);
    }
    window.SoundPreferences={sync,choose:edit.choose};
    sync();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();

