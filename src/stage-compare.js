/* The two views consume one sampled clock. Auditioning never seeks the player. */
(()=>{
  'use strict';
  const studio=window.ListeningStudio;
  const create=(tag,cls,text)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    return n;
  };
  function button(name,label,click){
    const n=create('button','',label);
    n.type='button';n.dataset.stageAction=name;n.onclick=click;return n;
  }
  const selection=(label,cls)=>{
    const node=create('select',cls);
    node.setAttribute('aria-label',label);
    return node;
  };
  function list(select,style,group='all'){
    select.replaceChildren();
    const groups=StageCatalog.groups.filter(item=>item.id!=='all'&&(group==='all'||item.id===group));
    const active=StageCatalog.find(style);
    if(!groups.some(g=>g.id===active.group))select.add(new Option('已选 · '+active.label,style));
    for(const entry of groups){
      const opt=create('optgroup');
      opt.label=entry.label;
      for(const stage of StageCatalog.list(entry.id))opt.append(new Option(stage.label,stage.id));
      select.append(opt);
    }
    select.value=style;
  }
  function controls(host,style,draft,update){
    host.replaceChildren();
    for(const key of StageTuning.fields(style)){
      const row=create('label'),label=create('span','',StageTuning.labels[key]),value=create('output'),input=create('input');
      Object.assign(input,{type:'range',min:0,max:150,step:5,value:Math.round(draft[key]*100)});
      input.dataset.stageGain=key;
      input.setAttribute('aria-label',StageTuning.labels[key]);
      const paint=()=>{
        value.value=input.value+'%';
        input.setAttribute('aria-valuetext',value.value);
        input.style.setProperty('--range-progress',input.valueAsNumber/1.5+'%');
      };
      input.oninput=()=>{draft[key]=input.valueAsNumber/100;paint();update();};
      row.append(label,input,value);host.append(row);paint();
    }
    if(!host.childElementCount)host.append(create('small','','这款舞台以固定版式演出'));
  }
  function scope(){
    const label=create('label','stage-scope');
    const check=create('input');check.type='checkbox';
    label.append(check,document.createTextNode('仅此歌'));
    return {label,check};
  }
  function surface(host,label,rerender){
    const frame=create('iframe','stage-view-frame');
    frame.title=label;frame.tabIndex=-1;frame.inert=true;
    frame.setAttribute('aria-hidden','true');
    const note=create('span','stage-view-note','准备画面…');
    const shell=create('div','stage-render-surface');
    shell.append(frame,note);host.append(shell);
    let api=null,key='',closed=false;
    frame.onload=()=>{
      if(closed)return;
      api=frame.contentWindow.StageView;
      if(!api){note.textContent='预览尚未就绪';return;}
      rerender();
    };
    frame.src='stage-view.html';
    const size=()=>{
      const width=shell.clientWidth,height=shell.clientHeight;
      if(!width||!height)return;
      // Match layout breakpoints on both sides, with a bounded real raster.
      const scale=Math.min(1,width/760);
      frame.style.width=width/scale+'px';
      frame.style.height=height/scale+'px';
      frame.style.transform='scale('+scale+')';
      rerender();
    };
    const observer=new ResizeObserver(size);observer.observe(shell);
    return {
      shell,
      show(stamp,style,tuning,sample){
        if(!api||closed)return;
        const next=stamp+'|'+style+'|'+JSON.stringify(tuning);
        if(key!==next){
          key=next;
          api.configure(studio.stageSnapshot(style,{compare:true,tuning}));
        }
        const ok=api.frame(sample);
        note.hidden=ok;
        if(!ok)note.textContent=api.inspect().error?'当前画面暂不可用':'准备画面…';
      },
      dispose(){
        closed=true;observer.disconnect();frame.onload=null;
        api?.dispose();api=null;frame.remove();shell.remove();
      }
    };
  }
  function mount(host,{openFull,close,embedded=false,session={}}){
    const box=create('div','stage-quick');
    const top=create('div','stage-quick-heading'),title=create('strong'),preview=create('div','stage-thumbnail');
    const settings=create('div','stage-gains'),foot=create('div','stage-compare-actions'),song=scope();
    const stamp=()=>studio.stageStamp();
    const style=()=>document.body.dataset.studioStage||'aurora';
    let active=style(),draft=studio.tuningFor(active),generation=state.trackSelectionGeneration,dirty=false;
    const same=()=>session.generation===generation&&session.style===active;
    if(same()&&session.draft){
      draft={...session.draft};dirty=!!session.dirty;song.check.checked=!!session.song;
      if(dirty)studio.previewTuning(draft);
    }
    function remember(){
      Object.assign(session,{generation,style:active,draft:{...draft},dirty,song:song.check.checked});
    }
    song.check.onchange=remember;
    let raf=0,done=false,last=-Infinity;
    const trigger=()=>{last=-Infinity;};
    const thumbnail=surface(preview,'当前舞台缩略图',trigger);
    const change=()=>{
      dirty=true;remember();studio.previewTuning(draft);trigger();
    };
    function fill(){
      title.textContent=StageCatalog.find(active).label;
      song.check.disabled=!state.tracks[state.current];
      controls(settings,active,draft,change);
    }
    function reset(){draft=StageTuning.normalize();fill();change();}
    function save(){
      if(generation!==state.trackSelectionGeneration||active!==style())return;
      dirty=false;
      session.draft=null;studio.commitStage(active,draft,song.check.checked);
      close?.();
    }
    function leave(){
      if(dirty){dirty=false;studio.previewTuning(null);}
    }
    const summary=button('library','全部舞台',()=>{leave();openFull();});
    const apply=button('apply','应用',save);
    const cancel=button('cancel','取消',()=>{session.draft=null;leave();close?.();});
    top.append(preview,title);if(!embedded)top.append(summary);
    foot.append(button('reset','还原本舞台',reset),button('output','投到副屏',()=>{leave();close?.();StageOutput.open();}),song.label,cancel,apply);
    box.append(top,settings,foot);host.replaceChildren(box);
    fill();
    function refresh(now){
      if(done)return;
      raf=requestAnimationFrame(refresh);
      if(document.hidden||now-last<100)return;
      last=now;
      if(generation!==state.trackSelectionGeneration||style()!==active){
        leave();session.draft=null;generation=state.trackSelectionGeneration;active=style();
        draft=studio.tuningFor(active);song.check.checked=false;fill();
      }
      thumbnail.show(stamp(),active,draft,studio.stageTick());
    }
    raf=requestAnimationFrame(refresh);
    return ()=>{done=true;cancelAnimationFrame(raf);thumbnail.dispose();leave();box.remove();};
  }
  let remembered={group:'all',alternate:'marquee'};
  function compare(host,candidate){
    const startStyle=()=>studio.stageSnapshot()?.style||'folio_still';
    const initial=startStyle();
    const alternate=StageCatalog.find(candidate)&&candidate!==initial?candidate:remembered.alternate;
    let ids=[initial,alternate===initial?'folio_still':alternate];
    if(ids[0]===ids[1])ids[1]='marquee';
    let gains=ids.map(id=>studio.tuningFor(id)),active=0,last=-Infinity,raf=0,done=false,stamp='',generation=-1,revision=-1;
    let frozen=null,manual=null,current=null,single=false,slow=0,budget=false,clipVersion=0;
    const set=create('div','stage-comparison');
    const header=create('div','stage-compare-actions'),title=create('strong','','同一句对比');
    const group=selection('舞台分类','stage-group');
    for(const entry of StageCatalog.groups)group.add(new Option(entry.label,entry.id));
    group.value=remembered.group;
    const swap=button('swap','交换左右',()=>{
      ids.reverse();gains.reverse();active=1-active;
      sync();request();
    });
    header.append(title,group,swap);
    const selectors=create('div','stage-selectors'),views=create('div','stage-view-grid');
    const slots=[null,null],sides=['左侧','右侧'];
    const select=sides.map((name,i)=>{
      const side=create('div','stage-compare-choice');
      const pick=selection(name+'舞台','stage-choice');
      const activate=button('side-'+i,name,()=>choose(i));
      pick.onchange=()=>{
        ids[i]=pick.value;gains[i]=studio.tuningFor(ids[i]);
        choose(i);
      };
      side.append(activate,pick);selectors.append(side);return pick;
    });
    const transport=create('div','stage-compare-actions');
    const lock=button('hold','固定一句',()=>{
      if(manual||frozen){frozen=manual=null;}
      else frozen=current||studio.stageTick();
      syncTime();request();
    });
    const fragments=selection('手选副歌或间奏片段','stage-segments');
    const again=button('repeat','重看本句',()=>{
      const cue=current||studio.stageTick(),pos=ListeningEngine.indexAt(state.lyrics,cue.time);
      const at=state.lyrics[pos]?.t;
      if(Number.isFinite(at))playClip(at);
    });
    const time=create('output','stage-view-time');
    transport.append(lock,again,fragments,time);
    const tip=create('small','stage-compare-tip');
    const body=create('div','stage-compare-panel'),gainsBox=create('div','stage-gains');
    const edit=create('div','stage-compare-actions');
    const name=create('strong');
    const reset=button('reset','还原本舞台',()=>{gains[active]=StageTuning.normalize();sync();request();});
    edit.append(name,reset);
    const footer=create('div','stage-compare-actions'),song=scope();
    const cancel=button('cancel','取消',()=>closePanel());
    footer.append(song.label,cancel);
    const applications=sides.map((label,i)=>{
      const apply=button('apply-'+i,'应用'+label,()=>{
        if(generation!==state.trackSelectionGeneration)return;
        remembered={alternate:ids[1-i],group:group.value};
        if(studio.commitStage(ids[i],gains[i],song.check.checked))closePanel();
      });
      footer.append(apply);return apply;
    });
    body.append(edit,gainsBox);
    set.append(header,selectors,views,transport,tip,body,footer);
    host.append(set);
    function request(){last=-Infinity;}
    function syncTime(){
      lock.textContent=manual||frozen?'跟随播放':'固定一句';
      lock.setAttribute('aria-pressed',String(!!(manual||frozen)));
      if(!manual&&!frozen)fragments.value='';
    }
    function choose(i){
      if(single&&current&&!manual&&!frozen){frozen=current;syncTime();}
      active=i;sync();request();
    }
    function sync(){
      for(let i=0;i<2;i++){
        list(select[i],ids[i],group.value);
        select[i].previousElementSibling.setAttribute('aria-pressed',String(i===active));
        applications[i].title='应用'+StageCatalog.find(ids[i]).label;
      }
      name.textContent=sides[active]+' · '+StageCatalog.find(ids[active]).label;
      controls(gainsBox,ids[active],gains[active],request);
      syncSurfaces();
    }
    function syncSurfaces(){
      single=views.clientWidth<650||budget;
      views.classList.toggle('stage-single',single);
      for(let i=0;i<2;i++){
        if(single&&active!==i){slots[i]?.dispose();slots[i]=null;continue;}
        if(!slots[i])slots[i]=surface(views,sides[i]+'歌词舞台',request);
        slots[i].shell.style.order=i;
        slots[i].shell.dataset.side=i;
        slots[i].shell.classList.toggle('compared-active',active===i);
      }
      tip.textContent=(single?'点左侧或右侧轮看同一时刻。':'')+
        (state.lyrics.length?'可手选副歌所在句，重看只改变画面。':'当前歌曲暂无歌词，预览沿用歌曲进度。');
    }
    function playClip(start){
      const index=ListeningEngine.indexAt(state.lyrics,start);
      const next=state.lyrics[index+1]?.t;
      manual={start,at:performance.now(),end:next>start?next:start+4,score:current?.score};
      frozen=null;clipVersion++;syncTime();request();
    }
    fragments.onchange=()=>{
      if(fragments.value===''){manual=frozen=null;syncTime();request();}
      else playClip(Number(fragments.value));
    };
    function syncSong(sample){
      const changed=generation!==sample.generation;
      generation=sample.generation;revision=sample.revision;manual=frozen=null;
      if(changed){
        ids[0]=startStyle();
        gains=ids.map(id=>studio.tuningFor(id));song.check.checked=false;
      }
      song.check.disabled=!state.tracks[state.current];
      fragments.replaceChildren(new Option('手选片段',''));
      const cues=StageViewModel.segments(state.lyrics,(i,t)=>studio.stageLyricSection(state.lyrics,i,t,audio.duration).section);
      for(const part of cues){
        fragments.add(new Option(format(part.value)+' · '+part.label,String(part.value)));
      }
      again.disabled=fragments.disabled=!cues.length;
      syncTime();sync();
    }
    function format(t){
      const s=Math.max(0,Math.floor(t));
      return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0');
    }
    function refresh(now){
      if(done)return;
      raf=requestAnimationFrame(refresh);
      if(document.hidden||now-last<42)return;
      last=now;
      const sample=studio.stageTick();
      if(generation!==sample.generation||revision!==sample.revision)syncSong(sample);
      if(manual){
        const elapsed=(now-manual.at)/1000;
        const span=manual.end-manual.start;
        current={...sample,time:manual.start+Math.max(0,elapsed)%span,paused:false,seeking:false,
          seek:'clip-'+clipVersion+'-'+Math.floor(elapsed/span),score:manual.score||sample.score};
      }else current=frozen?{...frozen,paused:true,seeking:false}:sample;
      const begin=performance.now();
      stamp=studio.stageStamp();
      for(let i=0;i<2;i++)slots[i]?.show(stamp,ids[i],gains[i],current);
      time.value=format(current.time);
      slow=performance.now()-begin>28?slow+1:Math.max(0,slow-1);
      if(!single&&slow>=5){budget=true;syncSurfaces();}
    }
    group.onchange=()=>{remembered.group=group.value;sync();};
    const observer=new ResizeObserver(()=>{syncSurfaces();request();});
    observer.observe(views);
    refresh(performance.now());
    return ()=>{
      done=true;observer.disconnect();cancelAnimationFrame(raf);
      slots.forEach(slot=>slot?.dispose());set.remove();
    };
  }
  window.StageQuick={mount,surface,compare};
})();
