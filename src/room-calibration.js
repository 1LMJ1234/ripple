/* All capture starts at a visible user action. Opening this page, choosing a
   tuning profile and revisiting a result never open the microphone. */
window.RoomCalibration = (() => {
  'use strict';
  const A = RoomAcoustics, C = RoomCorrection, engine = RoomAudio;
  const buttons = [];
  const $id = id => document.getElementById(id);
  const q = s => sheet.querySelector(s);
  const all = s => [...sheet.querySelectorAll(s)];
  const say = (text, error = false) => {
    const out = $id('roomStatus');
    out.textContent = text;
    out.classList.toggle('rc-warning',error);
  };
  const labels = {current:'当前声音',dry:'关闭音效的原声',only:'仅房间校正',
    ...Object.fromEntries(Object.entries(A.recipes).map(([k,v]) => [k,v.title]))};
  const failures = {
    permission:'未获麦克风权限。请在系统隐私设置中允许 Ripple 使用麦克风，再重试。',
    inuse:'麦克风正在被占用，关闭其他录音应用后重试。',
    microphone:'未找到所选麦克风，请重新列出设备。',
    muted:'麦克风已静音或没有信号，未播放测试声。请检查输入设备。',
    busy:'正在接歌、直播或试听。请先暂停，再测量。',
    clip:'输入过载，已停止。请调低外放或麦克风增益。',
    noise:'环境声太大，已停止。请保持安静，再测这一点。',
    inconsistent:'两轮结果不一致。请固定麦克风位置，检查降噪设置后重试。',
    weak:'测试声不清晰。检查外放与输入设备，或调近麦克风后重试。',
    incomplete:'收到的声音不完整，已停止。请检查麦克风连接。',
    imbalance:'两侧相差太大，检查声道和麦克风位置后重试。',
    format:'当前设备无法使用同步扫频，请检查系统音频格式。',
    volume:'音量已变化或播放器静音，测试已停止。请先确认音量。',
    stereo:'当前输出不能分别测试左右声道，请使用立体声外放。',
    headphones:'当前输出名称指向耳机。请切到音箱或电脑扬声器，再核对实际外放。',
    device:'音频设备变化。已结束试听和收音，请重新核对外放。',
    interrupted:'播放或窗口状态发生变化，已停止。',
    timer:'睡眠定时已结束，已停止试听与收音。',
    timeout:'等待设备超时，未更改声音。请检查权限后重试。',
    analysis:'未能分析此位置，已释放麦克风。请重试。',
    cancelled:'已停止并释放麦克风，原有方案不变。',
    storage:'本机存储空间不足，未更改已保存的方案。',
    source:'无法读取当前片段，请改用内置样曲。',
    same:'请选择两种不同声音再开始盲听。'
  };
  const failure = error => say(failures[error?.message || error] || '操作未完成，保留上次保存的方案。',true);
  const fmt = (n, unit, digits = 1) => n == null ? '未确定' : n.toFixed(digits) + ' ' + unit;
  const icon = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4v4m0 8v4M20 4v4m0 8v4M8 3H4v1m16 0V3h-4M4 20v1h4m8 0h4v-1M2 12h5l2-5 3 10 3-10 2 5h5"/></svg>';
  let lab, sheet, origin, guard, page = 'setup', stage = 'quick', runs = [], record;
  let working = 0, revision = 0, sessionOpen = false, inputId = '', channel = 'current', verifying = false;
  const external = () => ['speakers','laptop'].includes(engine.describe().type);
  const pressed = (button,value) => button.setAttribute('aria-pressed',String(!!value));
  const show = (id,visible) => { $id(id).hidden = !visible; };

  function entry(place) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = place === 'lab' ? 'ps-lab-link' : place === 'goal' ? 'rc-compact' : 'rc-entry';
    b.setAttribute('aria-haspopup','dialog');
    b.setAttribute('aria-controls','roomCalibration');
    b.innerHTML = (place === 'goal' ? '' : icon) + '<strong>测量房间</strong><small>快速校准或多点测量</small>';
    b.onclick = () => open(b);
    buttons.push(b);
    return b;
  }
  function entries() {
    const status = engine.describe();
    for (const b of buttons) {
      const note = status.enabled ? status.current.seat + ' · ' + status.name : '快速校准或多点测量';
      b.querySelector('small').textContent = note;
      b.title = note;b.toggleAttribute('data-active',status.enabled);
    }
  }
  function drawing() {
    const speaker = (x, tag, dir) => {
      const side = dir * 9;
      return `<g transform="translate(`+x+` 89)" data-channel="`+tag+`">
       <ellipse cx="0" cy="59" rx="39" ry="7" fill="#050e1b" opacity=".21"/>
       <path d="M-22 -16l`+side+` -6h43l`+(-side)+` 6z" fill="#708193"/>
       <path d="M`+(22*dir)+` -16l`+side+` -6v72l`+(-side)+` 7z" fill="#1d2b38"/>
       <rect x="-22" y="-16" width="44" height="73" rx="4" fill="url(#rc-box)" stroke="#e5e5de" stroke-opacity=".29"/>
       <circle r="7" fill="#192835" stroke="#738a97"/><circle r="3.5" fill="#46596c"/>
       <circle cy="29" r="17.5" fill="#14212b" stroke="#93a8ac" stroke-opacity=".7"/>
       <circle cy="29" r="14" fill="url(#rc-cone)"/>
       <circle cy="29" r="6" fill="#182937"/>
       <circle class="rc-indicator" cx="13" cy="50" r="1.8" fill="currentColor"/></g>`;
    };
    const waves = (x, tag) => {
      let arcs = '';
      for (let i = 1; i <= 12; i++) {
        const radius = i * 13;
        arcs += '<ellipse cx="'+x+'" cy="144" rx="'+radius+'" ry="'+radius*.53+'" fill="none" stroke="currentColor" stroke-width="1.2" opacity="'+(.68-i*.042)+'"/>';
      }
      return '<g data-waves="'+tag+'">'+arcs+'</g>';
    };
    return `<svg class="rc-map" viewBox="0 0 480 275" aria-label="左右音箱与拾音位置示意" role="img">
      <defs>
        <linearGradient id="rc-wall" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#202f44"/><stop offset=".55" stop-color="#30495a"/><stop offset="1" stop-color="#6e737b"/></linearGradient>
        <radialGradient id="rc-floor"><stop stop-color="#516c75"/><stop offset="1" stop-color="#1d2c3e"/></radialGradient>
        <linearGradient id="rc-box" x1=".2" x2=".8" y2="1"><stop stop-color="#485c69"/><stop offset="1" stop-color="#172631"/></linearGradient>
        <radialGradient id="rc-cone"><stop stop-color="#82949b"/><stop offset=".54" stop-color="#536674"/><stop offset="1" stop-color="#293945"/></radialGradient>
        <radialGradient id="rc-light"><stop stop-color="#ffcd8d" stop-opacity=".62"/><stop offset="1" stop-color="#edd0a3" stop-opacity="0"/></radialGradient>
        <clipPath id="rc-surface"><path d="M0 275V201L68 135H412L480 201V275Z"/></clipPath>
      </defs>
      <rect width="480" height="275" fill="url(#rc-wall)"/>
      <path d="M0 0H69V138L0 203ZM412 0H480V203L412 138Z" fill="#0f2338" opacity=".62"/>
      <ellipse cx="389" cy="22" rx="165" ry="170" fill="url(#rc-light)"/>
      <g opacity=".2" stroke="#f8ead3" stroke-width="1"><path d="M69 0V138M412 0V138M239 0V137"/><path d="M0 75L69 43H412L480 75"/></g>
      <g clip-path="url(#rc-surface)">
        <rect y="135" width="480" height="140" fill="url(#rc-floor)"/>
        <path d="M0 168H480M0 220H480M114 135L28 275M240 135V275M366 135L452 275" fill="none" stroke="#cedfdc" stroke-opacity=".09"/>
        `+waves(130,'L')+waves(350,'R')+`
      </g>
      <g class="rc-left">`+speaker(130,'L',1)+`</g><g class="rc-right">`+speaker(350,'R',-1)+`</g>
      <g fill="#efeee8" font-size="12" font-family="inherit"><text x="112" y="47">L　左</text><text x="333" y="47">R　右</text></g>
      <path id="roomRays" fill="none" stroke="#e7dfcb" stroke-opacity=".68" stroke-width="1.4" stroke-dasharray="4 5"/>
      <g class="rc-seat" transform="translate(240 218)"><ellipse rx="40" ry="12"/><ellipse rx="28" ry="8"/></g>
      <g class="rc-seat" transform="translate(160 218)"><ellipse rx="40" ry="12"/><ellipse rx="28" ry="8"/></g>
      <g class="rc-seat" transform="translate(320 218)"><ellipse rx="40" ry="12"/><ellipse rx="28" ry="8"/></g>
      <g id="roomPin"><path d="M0 -10V1M-8 -26v5a8 8 0 0 0 16 0v-5M-6 1H6" stroke="#fef9de" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <rect x="-4.5" y="-35" width="9" height="18" rx="4.5" fill="#fff5d6"/></g>
    </svg>`;
  }

  const equipment = `<div class="rc-row"><label for="roomProfile">设备调音</label>
      <select id="roomProfile"><option value="" disabled>选择外放类型</option><option value="speakers">桌面音箱</option><option value="laptop">笔记本扬声器</option></select></div>
    <div class="rc-row"><label for="roomOutput">实际输出</label><select id="roomOutput"></select></div>
    <div class="rc-row"><label for="roomInput">麦克风</label><div class="rc-mic"><select id="roomInput"><option value="">系统默认</option></select>
      <button type="button" id="roomDiscover" title="临时申请麦克风权限以列出设备，随即释放">授权列出</button></div></div>
    <div class="rc-row"><label for="roomLevel">扫频音量</label><select id="roomLevel">
      <option value="-42">很轻 · −42 dBFS</option><option value="-36" selected>轻 · −36 dBFS</option><option value="-30">较清晰 · −30 dBFS</option>
    </select></div>`;
  const setupPage = () => `<section id="roomSetup" class="rc-columns">
    <div class="rc-instructions">
      `+drawing()+`
      <div class="rc-caption"><h3 id="roomPlace"></h3><span id="roomStep"></span></div>
      <p id="roomGuidance"></p>
      <div id="roomProgress" hidden>
        <div class="rc-caption"><span id="roomPhase"></span><output id="roomDb"></output></div>
        <progress id="roomBar" max="1" value="0" aria-label="测量进度"></progress>
      </div>
      <p class="rc-privacy">收音仅在本机分析，测完立即释放。只保留确认保存的测量数据，不保存录音。</p>
    </div>
    <div class="rc-setup-fields">
      <div class="rc-strip" role="group" aria-label="测量方式">
        <button type="button" data-mode="quick">快速校准</button><button type="button" data-mode="pro">专业校准</button>
      </div>
      <p id="roomMethod"></p>
      `+equipment+`
      <label class="rc-check"><input id="roomConsent" type="checkbox"><span>已摘下耳机，确认正在低音量外放</span></label>
      <p class="rc-minor">轻声预检后分左右声道测量。每点约 8 秒，随时可停。</p>
    </div>
  </section>`;
  const curve = `<div class="rc-chart">
    <div class="rc-caption"><h3>相对频响</h3><span id="roomQuality"></span></div>
    <svg id="roomCurve" viewBox="0 0 480 202" role="img" aria-label="麦克风实测与房间校正后的预测频响"></svg>
    <div class="rc-legend"><span>实测</span><span>校正预测</span><span id="roomVerifiedKey" hidden>中心复测</span></div>
    <p class="rc-minor">相对中频的变化。预测只计房间均衡，实际听感还受麦克风、位置与个人音效影响。</p>
  </div>`;
  const tools = [['amount','房间校正'],['width','侧向宽度'],['depth','空间纵深'],['focus','人声聚焦'],['bass','低频支撑']];
  function slider([id,label]) {
    const bass = id === 'bass';
    return '<label class="rc-slider"><span>'+label+'</span><output id="roomValue-'+id+'"></output>'+
      '<input aria-label="'+label+'" data-param="'+id+'" type="range" min="'+(bass?-1.5:0)+'" max="'+(bass?1.5:100)+'" step="'+(bass?.1:1)+'"></label>';
  }
  function profile([id, info]) {
    return '<button type="button" data-voice="'+id+'"><strong>'+info.title+'</strong><small>'+info.hint+'</small></button>';
  }
  const results = () => `<section id="roomResults" hidden class="rc-columns">
    <div class="rc-report">`+curve+`
      <div id="roomFacts"></div>
      <p id="roomAdvice" class="rc-minor"></p>
      <details class="rc-details"><summary>各测点与限制</summary><div id="roomLocations"></div></details>
    </div>
    <div class="rc-tune">
      <label class="rc-row">听音位置<input id="roomSeat" type="text" maxlength="24" placeholder="如书桌、沙发"></label>
      <div class="rc-caption"><h3>听一听</h3><button type="button" id="roomMusic">播放当前曲</button></div>
      <div class="rc-reference" role="group" aria-label="比较基准">
        <button type="button" data-voice="current">当前声音</button>
        <button type="button" data-voice="dry" title="临时旁路音效、均衡器和个人调音">关闭音效</button>
        <button type="button" data-voice="only">仅校正</button>
      </div>
      <div class="rc-presets" role="group" aria-label="试听调音方案">`+Object.entries(A.recipes).map(profile).join('')+`</div>
      <p id="roomHearingNote" class="rc-minor"></p>
      <details class="rc-details" id="roomFine"><summary>调整方案</summary>
        <div>`+tools.map(slider).join('')+`</div>
        <button type="button" id="roomResetVoice">还原本方案</button>
      </details>
      <div class="rc-tools"><button type="button" id="roomBlind">同段盲听</button><button type="button" id="roomVerify">中心复测</button></div>
    </div></section>`;
  const ab = () => `<section id="roomComparison" class="rc-comparison" hidden>
    <h3>同一片段，比较两种声音</h3><p>两种方案随机分配给 A 和 B。试听时可来回切换，结束后回到原曲。</p>
    <div class="rc-compare-form">
      <label class="rc-row">试听来源<select id="roomSource"><option value="song">当前本地曲目</option><option value="sample">内置样曲</option></select></label>
      <label class="rc-row">方案一<select id="roomOne"></select></label>
      <label class="rc-row">方案二<select id="roomTwo"></select></label>
    </div>
    <div id="roomEars" hidden>
      <div class="rc-strip">
        <button type="button" data-ear-choice="0">A</button><button type="button" data-ear-choice="1">B</button>
      </div>
      <div class="rc-tools"><button type="button" id="roomReplay">从片段开头听</button><button type="button" id="roomReveal">揭晓方案</button></div>
    </div>
    <p id="roomCompareNote"></p>
  </section>`;
  function make() {
    sheet = document.createElement('dialog');
    sheet.id = 'roomCalibration';sheet.setAttribute('aria-labelledby','roomTitle');
    sheet.innerHTML = `<header><div><h2 id="roomTitle">外放校准</h2><p id="roomSubtitle"></p></div>
      <button id="roomHistory" type="button">已保存</button>
      <button id="roomClose" type="button" aria-label="关闭外放校准">×</button>
    </header><main>`+setupPage()+results()+ab()+`
    <section id="roomLibrary" hidden><h3>此设备的听音位置</h3><p>选择一条记录试听，保存并启用后才会替换当前声音。</p><div id="roomRecords"></div></section>
    </main><footer><p id="roomStatus" role="status" aria-live="polite"></p>
      <div><button type="button" id="roomCalBack">返回</button><button type="button" id="roomBypass">关闭校正</button>
        <button type="button" id="roomUndo">撤销</button><button class="rc-action" type="button" id="roomAction">开始测量</button></div>
    </footer>`;
    document.body.append(sheet);
  }

  function methods() {
    const pro = stage === 'pro';
    const point = verifying ? 0 : runs.length;
    const position = pro ? [240,160,320][point] : 240;
    const y = pro ? 218 : 181;
    $id('roomRays').setAttribute('d', 'M130 119L'+position+' '+(y-16)+'L350 119');
    $id('roomPin').setAttribute('transform','translate('+position+' '+y+')');
    all('.rc-seat').forEach((el,i) => {
      el.style.display = pro || i === 0 ? '' : 'none';
      el.classList.toggle('rc-current',i === point);
      if (!i) el.setAttribute('transform','translate(240 '+y+')');
    });
    for (const b of all('[data-mode]')) {
      pressed(b, b.dataset.mode === stage);
      b.disabled = !!working || verifying || runs.length > 0;
    }
    $id('roomStep').textContent = verifying ? '复测' : (point + 1)+' / '+(pro ? 3 : 1);
    $id('roomPlace').textContent = verifying ? '复测中心位置' : pro ? A.positionNames[point] : '电脑所在位置';
    $id('roomGuidance').textContent = verifying ? '将麦克风放回第一次测量的位置。此次只验证校正，保留原测量。' :
      pro ? (point ? '保持麦克风高度，在中心点的'+(point === 1 ? '左':'右')+'侧重测。' : '外接麦克风放在常坐位置，与耳朵同高。保持扬声器和音量不变。') :
      '可用电脑内置麦克风。测量前保持周围安静，麦克风附近请勿遮挡。';
    $id('roomMethod').textContent = pro ? '中心与两侧各测一次，提取共同变化。' : '在当前点重复测量，不推断房间尺寸。';
    $id('roomProfile').value = external() ? engine.describe().type : '';
    const locked = !!working || verifying || !!runs.length;
    for (const id of ['roomInput','roomOutput','roomProfile','roomLevel','roomDiscover']) $id(id).disabled = locked;
    if (!state.audioContext?.setSinkId) $id('roomOutput').disabled = true;
    if (!external()) $id('roomDiscover').disabled = true;
    const blocked = engine.describe().phones;
    if (blocked) $id('roomConsent').checked = false;
    $id('roomConsent').disabled = !!working || blocked;
    if (!working) $id('roomAction').textContent = verifying ? '开始复测' : runs.length ? '测量第 '+(point+1)+' 点' : '开始测量';
    show('roomProgress', !!working && working !== 'mic' && working !== 'output');
    if (!working) delete sheet.dataset.phase;
  }
  function optionList(node, items, selected) {
    const chosen = items.some(it => it[1] === selected) ? selected : items[0]?.[1];
    node.replaceChildren(...items.map(([label,id]) => new Option(label,id)));
    node.value = chosen || '';
  }
  function enumerate(list) {
    if (!sheet?.open || working && working !== 'mic') return;
    const seen = list || [];
    for (const [kind,id] of [['audioinput','roomInput'],['audiooutput','roomOutput']]) {
      const name = kind === 'audioinput' ? '输入' : '输出';
      const select = $id(id);
      const options = [['系统默认','']];
      const current = kind === 'audioinput' ? inputId : state.audioContext.sinkId;
      for (const d of seen) {
        if (d.kind === kind && d.deviceId && d.deviceId !== 'default') options.push([d.label || name+' '+options.length, d.deviceId]);
      }
      if (current && !options.some(it => it[1] === current)) options.push(['当前'+name,current]);
      optionList(select,options,current);
    }
  }
  async function reloadDevices() {
    const at = revision;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (!sheet?.open || at !== revision || working) return;
      engine.outputsChanged(devices); enumerate(devices);
    } catch { /* Keep the confirmed system routes. */ }
  }
  function controls() {
    if (!sheet?.open) return;
    const status = engine.describe();
    const measuring = page === 'setup', result = page === 'result', library = page === 'library', ab = page === 'ab';
    show('roomSetup',measuring);show('roomResults',result);show('roomLibrary',library);show('roomComparison',ab);
    show('roomBypass',status.enabled && !working && !ab);
    show('roomUndo',status.undo && !working && !ab);
    show('roomHistory',!working && !ab && !library && !runs.length && !verifying && engine.records().length > 0);
    show('roomCalBack',!working && (!measuring || !!runs.length || verifying));
    $id('roomCalBack').textContent = result ? '重新测量' : runs.length && measuring ? '从头测量' : '返回';
    $id('roomSubtitle').textContent = [SoundLab.status().output,
      status.enabled ? status.current.seat+' · '+status.name : '仅用于外放'].join('  ·  ');
    const action = $id('roomAction');
    action.classList.toggle('rc-stop', !!working && working !== 'output');
    action.textContent = working ? working === 'mic' ? '停止授权' : working === 'ab' ? '结束盲听' :
        working === 'output' ? '切换中' : '停止测量' : library ? '新测量' : result ? '保存并启用' : ab ? '开始盲听' : '开始测量';
    action.disabled = working === 'output' || !working && ((measuring && (!external() || status.phones || !$id('roomConsent').checked)) ||
      result && !Object.hasOwn(A.recipes,channel));
    if (measuring) methods();
  }
  function changePage(next, move = true) {
    page = next;controls();
    const main = q('main');main.scrollTop = 0;
    if (move) window.UiMotion?.content(main);
  }
  function progress({fraction, phase, level}) {
    sheet.dataset.phase = ['noise','check','L','R','L','R','analysis'][phase];
    $id('roomPhase').textContent = ['检测底噪','轻声预检','左声道 · 1/2','右声道 · 1/2','左声道 · 2/2','右声道 · 2/2','分析响应'][phase];
    $id('roomBar').value = fraction;
    $id('roomDb').textContent = phase === 6 ? '已结束收音' : Math.max(-90, Math.round(level))+' dBFS';
  }
  async function capture(enumerateOnly) {
    if (!external() || (!enumerateOnly && !$id('roomConsent').checked) || working) return;
    const session = ++revision;
    working = enumerateOnly ? 'mic' : 'test';
    controls();
    progress({fraction:0,phase:0,level:-100});
    say(enumerateOnly ? '正在获取设备名称，随后释放麦克风。' : '准备校准，按 Esc 可随时停止。');
    $id('roomAction').focus({preventScroll:true});
    const voice = verifying && record.profiles[record.selected];
    const settings = {mic:inputId, level:Number($id('roomLevel').value), enumerate:enumerateOnly, progress,
      verify:verifying ? C.plan(record.result, {amount:voice.amount}) : null,
      expectedInput:verifying ? record.input : runs[0]?.input,
      expectedRoute:verifying ? record.binding : runs[0]?.binding};
    try {
      const result = await engine.start(settings);
      if (session !== revision || !sheet.open) return;
      working = 0;
      lab.refreshOutputs(result.devices);
      enumerate(result.devices);
      if (enumerateOnly) {
        if (engine.describe().phones) failure('headphones');
        else say('麦克风已释放。请选择输入和外放设备。');
        return;
      }
      if (verifying) {
        record.verified = A.combine([result.point],result.processed).measured;
        record.verifiedAmount = voice.amount;
        verifying = false;
        drawResult('中心复测完成。原有音效和设备偏好已保留。');
        return;
      }
      runs.push(result);
      if (stage === 'pro' && runs.length < 3) {
        say('已完成第 '+runs.length+' 点，麦克风已释放。请移动到下一点。');
        return;
      }
      const aggregate = A.combine(runs.map(r => r.point), runs.some(r => r.processed));
      record = {id:'room-'+Date.now(),seat:'听音位 '+(engine.records().length+1),
        date:Date.now(), binding:result.binding, result:aggregate, profiles:A.proposals(aggregate),
        selected:'neutral', input:result.input, level:settings.level, enabled:false};
      runs = [];
      drawResult('已结束收音。选择一套方案试听，保存后才会应用到此外放。');
    } catch (error) {
      if (session !== revision) return;
      if (!enumerateOnly) $id('roomConsent').checked = false;
      if (runs.length === 3 || stage !== 'pro' || ['device','headphones','interrupted'].includes(error.message)) runs = [];
      failure(error);
    } finally {
      if (session === revision) {
        working = 0;controls();
        if (page === 'setup' && hintsNeeded()) $id('roomConsent').focus({preventScroll:true});
      }
    }
  }
  function hintsNeeded() {return !$id('roomConsent').checked && !runs.length;}
  function graph() {
    const r = record.result;
    const settings = record.profiles[record.selected];
    const amount = channel === 'only' ? 100 : settings.amount;
    const predicted = C.predicted(r, C.plan(r, {amount}));
    const verified = record.verifiedAmount === amount && Array.isArray(record.verified) && record.verified.length === A.frequencies.length;
    const x = i => 39 + i * (418 / (A.frequencies.length - 1));
    const y = db => 86 - Math.max(-15,Math.min(15,db)) * 4.65;
    let html = '';
    for (const value of [12,6,0,-6,-12]) {
      html += '<text x="26" y="'+(y(value)+4)+'" text-anchor="end">'+(value>0?'+':'')+value+'</text>'+
        '<path d="M37 '+y(value)+'H463" stroke="currentColor" opacity="'+(value ? .12 : .35)+'" fill="none"/>';
    }
    const path = (data, cls) => {
      const points = data.map((v,i) => v == null || !Number.isFinite(v) ? '' :
        (!i || data[i-1] == null ? 'M':'L') + x(i)+','+y(v)).join('');
      return '<path d="'+points+'" class="rc-'+cls+'"/>';
    };
    html += path(r.measured,'measured') + path(predicted,'predicted');
    if (verified) html += path(record.verified,'rechecked');
    for (const [i,f] of A.frequencies.entries()) {
      if (!(i % 2) || i === 11) html += '<text x="'+x(i)+'" y="184" text-anchor="middle">'+(f>=1000 ? (f/1000)+'k':f)+'</text>';
      if (r.measured[i] != null) {
        html += '<circle cx="'+x(i)+'" cy="'+y(r.measured[i])+'" r="3.5" class="rc-dot" fill="currentColor"><title>'+
          f+' Hz · 实测 '+fmt(r.measured[i],'dB')+' · 预测 '+fmt(predicted[i],'dB')+
          (r.unstable[i] ? ' · 不校正' : '')+'</title></circle>';
      }
    }
    $id('roomCurve').innerHTML = html;
    show('roomVerifiedKey',verified);
  }
  function readings() {
    const r = record.result;
    const peaks = A.frequencies.filter((f,i) => f < 400 && r.correction[i] < -.75);
    const fractions = [
      [peaks.length ? '低频偏强 · Hz' : '低频偏强', peaks.length ? peaks.join(' / ') : '无明显峰值'],
      ['左右电平差', Math.abs(r.offsetDb)<.1 ? '接近一致' : (r.offsetDb > 0 ? '左强 ' : '右强 ')+fmt(Math.abs(r.offsetDb),'dB')],
      ['相对到达差', fmt(Math.abs(r.offsetMs),'ms',2)],
      ['早期反射', fmt(r.reflectionMs,'ms')],
      ['衰减 20 dB', fmt(r.decayMs,'ms',0)],
      ['最小信噪比', fmt(r.snrDb,'dB',0)]
    ];
    $id('roomQuality').textContent = (r.pointCount === 1 ? '单点':'三点')+' · '+ (r.constrained?'保守校正':'重复测量一致');
    const facts = $id('roomFacts');facts.replaceChildren();
    for (const [label,value] of fractions) {
      const cell = document.createElement('p'), reading = document.createElement('strong');
      reading.textContent = value;cell.append(label,reading);facts.append(cell);
    }
    const messages = [];
    if (r.processed) messages.push('麦克风仍有自动处理，已限制校正。');
    if (r.unstable.some(Boolean)) messages.push('已跳过不一致或未覆盖的频段。');
    messages.push(r.timing ? '中心点用于左右对时。' : '保留原有左右时序。');
    if (r.reflectionMs == null || r.decayMs == null) messages.push('信号不足的项目显示为未确定。');
    $id('roomAdvice').textContent = messages.join('');
    const readings = $id('roomLocations');readings.replaceChildren();
    for (const [i,p] of r.positions.entries()) {
      const row = document.createElement('p');
      row.textContent = (r.pointCount === 1 ? '设备位置' : A.positionNames[i])+' · 左减右 '+fmt(p.level,'dB')+' / '+fmt(p.arrival,'ms',2)+' · 底噪 '+fmt(p.noise,'dBFS',0);
      readings.append(row);
    }
    const limits = document.createElement('p');
    limits.textContent = '反射与衰减仅描述拾音位置的响应，不能用来推算房间尺寸。复测时请将麦克风放回首个测点。';
    readings.append(limits);
  }

  function tune(id) {
    if (!record) return;
    try { engine.preview(record, id); }
    catch (error) { failure(error); return; }
    channel = id;
    const editing = Object.hasOwn(A.recipes, id);
    if (editing) record.selected = id;
    for (const button of all('[data-voice]')) pressed(button,button.dataset.voice === id);
    const settings = record.profiles[record.selected];
    const mode = engine.targetProfile() || SoundLab.status().prefs;
    const layers = !!SoundLabCore.plan(SoundLabCore.route(mode,state.audioFx).prefs).layers;
    for (const range of all('[data-param]')) {
      const k = range.dataset.param, v = settings[k];
      range.disabled = (mode.mono || layers) && (k==='depth'||k==='width');
      range.value = String(v);
      range.style.setProperty('--fill', ((v-Number(range.min))/(range.max-range.min)*100)+'%');
      $id('roomValue-'+k).textContent = k === 'bass' ? fmt(v,'dB') : Math.round(v)+'%';
    }
    show('roomFine',editing);
    $id('roomHearingNote').textContent = id === 'dry' ? '已临时旁路音色、个人调音、均衡器与房间校正。' :
      id === 'current' ? '保留既有听感。点选下方方案后可调节强度或保存。' :
      id === 'only' ? '只叠加实测的房间校正，保留个人调音。' :
      mode.mono ? '当前为单声道，侧向和纵深增强暂停。' :
      layers ? '正在试听「'+labels[id]+'」。侧向和纵深由声场分层控制，保留校正与音色调整。' :
      '临时试听「'+labels[id]+'」。离开后恢复，保存只作用于当前外放。';
    graph();
    controls();
  }
  function musicState() {
    if (!sheet?.open) return;
    const local = engine.hasLocal();
    $id('roomMusic').textContent = !audio.paused ? '暂停' : '播放当前曲';
    $id('roomMusic').disabled = audio.paused && !local;
    $id('roomMusic').title = local ? '播放或暂停当前本地歌曲' : '可用同段盲听中的内置样曲试听';
  }
  function drawResult(status) {
    show('roomVerifiedKey',false);$id('roomSeat').value = record.seat;
    changePage('result');
    readings();musicState();tune('current');say(status);
    $id('roomVerify').disabled = false;
  }
  function library() {
    engine.preview();runs = [];
    const list = $id('roomRecords');
    list.replaceChildren();
    const status = engine.describe();
    for (const r of engine.records()) {
      const button = document.createElement('button');
      button.type = 'button';
      const title = document.createElement('strong'), field = document.createElement('span');
      title.textContent = r.seat;
      field.textContent = [r.result.pointCount === 1 ? '快速校准' : '专业校准',labels[r.selected],new Date(r.date).toLocaleDateString('zh-CN')].join(' · ');
      button.append(title,field);
      pressed(button,status.current?.id === r.id);
      button.onclick = () => {
        record = r; drawResult('已载入记录。点「'+labels[r.selected]+'」临时试听。');
      };
      list.append(button);
    }
    if (!list.childElementCount) list.textContent = '尚未保存此设备的测量。';
    changePage('library');say('其他输出设备和耳机的设置保持独立。');
  }
  function setup(check = false) {
    ++revision; working = 0; engine.preview();runs = []; verifying = check;
    if (check) {
      stage = record.result.pointCount === 3 ? 'pro' : 'quick';
      inputId = record.input === 'default' ? '' : record.input || '';
      $id('roomLevel').value = String(record.level || -36);
    }
    $id('roomConsent').checked = false;
    changePage('setup');
    const status = engine.describe();
    say(status.phones ? failures.headphones : !external() ? '先选择音箱或笔记本调音，再确认实际外放。' :
      check ? '将麦克风放回中心，复测时保持相同输出音量。' :
      status.staged ? '保存并启用后才会切换到所选外放调音。' : '选择测量方式，并确认外放音量。', status.phones);
  }
  function comparePage() {
    engine.preview();
    const choices = Object.entries(labels).map(([id,title]) => [title,id]);
    optionList($id('roomOne'),choices,record.selected);
    optionList($id('roomTwo'),choices,'current');
    const source = $id('roomSource'), local = engine.hasLocal();
    source.options[0].disabled = !local;
    source.value = local ? 'song' : 'sample';
    show('roomEars',false);
    $id('roomCompareNote').textContent = '只使用当前已授权的本地文件或内置样曲。';
    changePage('ab');say('选择两种声音，按 A、B 随时切换。');
    q('.rc-compare-form').hidden = false;
  }
  let ear = 0;
  function selectEar(value) {
    ear = value;engine.switchTrial(ear);
    for (const b of all('[data-ear-choice]')) pressed(b, Number(b.dataset.earChoice) === ear);
  }
  async function startBlind() {
    const session = ++revision;
    working = 'ab';controls();
    q('.rc-compare-form').hidden = true;
    say('正在准备同一片段…');
    try {
      const trial = await engine.compare(record, [$id('roomOne').value, $id('roomTwo').value], $id('roomSource').value === 'song');
      if (revision !== session) return;
      show('roomEars',true);
      const choices = all('[data-ear-choice]');
      choices[0].textContent = 'A';choices[1].textContent = 'B';
      selectEar(0);choices[0].focus();
      $id('roomCompareNote').textContent = trial.matched ? '已按该段估算相对响度，仅衰减较响的一方。' :
        '当前音色无法可靠估算响度，可能存在音量差异。';
      say('正在循环 '+Math.round(trial.duration)+' 秒片段。');
    } catch (error) {
      if (session !== revision) return;
      working = 0; q('.rc-compare-form').hidden = false; controls(); failure(error);
    }
  }
  function stop() {
    ++revision;
    engine.cancel();
    working = 0;
    if (page === 'ab') comparePage();
    else { $id('roomConsent').checked = false; controls(); say('已停止并释放麦克风。'); }
  }
  function back() {
    if (working) {stop();return;}
    if (page === 'ab') {drawResult('已退出盲听。');return;}
    if (page === 'setup' && verifying) {verifying = false;drawResult('已返回原测量。');return;}
    if (page === 'library' && record) {drawResult('已返回试听。');return;}
    setup();void reloadDevices();
  }
  function save() {
    const seat = $id('roomSeat').value.trim();
    if (!seat) {say('为这个听音位置起个名字。',true);$id('roomSeat').focus();return;}
    record.seat = seat;
    try {
      engine.confirm(record);
      record = engine.describe().current;
      tune('current');
      say(record.binding.endsWith(':unidentified') ? '已启用。系统默认设备身份不明确，重新连接后需确认。' :
        '已为此外放保存「'+seat+'」，可关闭校正或撤销。');
    } catch (error) {failure(error);}
  }
  function action() {
    if (working) {stop();return;}
    if (page === 'setup') void capture(false);
    else if (page === 'ab') void startBlind();
    else if (page === 'library') setup();
    else save();
  }
  function changed(event) {
    entries();
    if (!sheet?.open) return;
    const {type, code} = event.detail;
    if (type === 'interrupted' || type === 'device') {
      const changed = type === 'device' || code === 'device';
      if (working === 'output') return;
      ++revision; working = 0;runs = [];
      $id('roomConsent').checked = false;
      if (changed) {record = null;inputId = '';setup();void reloadDevices();}
      else if (page === 'ab') comparePage();
      else if (page === 'result') tune('current');
      controls();
      failure(code || 'device');
    } else controls();
  }
  function releaseSession() {
    if (!sessionOpen) return;
    sessionOpen = false;
    guard.disconnect();
    ++revision; working = 0; runs = []; record = null;
    engine.cancel(); engine.stageDevice();
    if (origin?.isConnected) origin.focus({preventScroll:true});
    origin = null;
  }
  function close() {
    if (sheet?.open) sheet.close();
    releaseSession();
  }
  function open(from) {
    if (!lab || sheet.open && sheet.isConnected) return;
    if (!sheet.isConnected) {
      sheet.removeAttribute('open');
      document.body.append(sheet);
    }
    ensureAudioAnalysis();
    lab.stopAudition();lab.cancelRoom();
    window.BlindListening?.stop();window.SoundReference?.stop();
    origin = from || document.activeElement;
    stage = 'quick'; record = null; inputId = '';
    $id('roomLevel').value = '-36';
    $id('roomFine').open = false;
    sheet.showModal();sessionOpen = true;
    guard.observe(sheet,{attributes:true,attributeFilter:['open']});
    guard.observe(document.body,{childList:true});
    setup();
    enumerate(lab.outputList());void reloadDevices();
    q('[data-mode="quick"]').focus({preventScroll:true});
  }
  function install(controller) {
    if (lab) return;
    lab = controller;
    make();
    const field = lab.dialog.querySelector('.sound-output-strip');
    field.after(entry('field'));
    $id('soundDeviceInfo').closest('p').after(entry('device'));
    $id('roomHistory').onclick = library;
    $id('roomAction').onclick = action;
    $id('roomClose').onclick = close;
    $id('roomCalBack').onclick = back;
    $id('roomDiscover').onclick = () => void capture(true);
    $id('roomBypass').onclick = () => {
      try {
        engine.bypass();if(page === 'result') tune('current');if(page === 'library') library();
        say('已关闭房间校正，原有调音不变。');
      } catch (error) {failure(error);}
    };
    $id('roomUndo').onclick = () => {
      try {
        engine.revert();if(page === 'result') tune('current');if(page === 'library') library();
        say('已撤销，恢复上次保存的状态。');
      } catch (error) {failure(error);}
    };
    $id('roomConsent').onchange = controls;
    $id('roomInput').onchange = () => {inputId = $id('roomInput').value;};
    $id('roomProfile').onchange = () => {
      if (working) return;
      engine.stageDevice(lab.calibrationDevice($id('roomProfile').value));
      setup(); void reloadDevices();
    };
    $id('roomOutput').onchange = async () => {
      const next = $id('roomOutput').value;
      const target = $id('soundOutput');
      if (![...target.options].some(o => o.value === next)) {
        const list = [...lab.outputList(),{kind:'audiooutput',deviceId:next,label:$id('roomOutput').selectedOptions[0]?.textContent}];
        lab.refreshOutputs(list);
      }
      target.value = next; working = 'output'; controls();
      const session = ++revision;
      try {await lab.changeOutput();}
      finally {
        if (session !== revision) return;
        working = 0;setup();void reloadDevices();
        if (state.audioContext.sinkId !== next) say('未切换成功，请核对当前输出。',true);
      }
    };
    $id('roomResetVoice').onclick = () => {
      record.profiles[record.selected] = A.proposals(record.result)[record.selected];
      tune(record.selected);
    };
    $id('roomVerify').onclick = () => {setup(true);void reloadDevices();};
    $id('roomMusic').onclick = () => {
      if (!audio.paused) {setPlaybackIntent(false);audio.pause();}
      else if (engine.hasLocal()) {setPlaybackIntent(true,{clearRecovery:true});void playAudio();}
    };
    $id('roomBlind').onclick = comparePage;
    $id('roomReplay').onclick = () => engine.switchTrial(ear, true);
    $id('roomReveal').onclick = () => {
      const ids = engine.reveal();
      if (!ids.length) return;
      const choices = all('[data-ear-choice]');
      choices[0].textContent = 'A · '+labels[ids[0]]; choices[1].textContent = 'B · '+labels[ids[1]];
    };
    for (const b of all('[data-ear-choice]')) b.onclick = () => selectEar(Number(b.dataset.earChoice));
    for (const b of all('[data-mode]')) b.onclick = () => {stage = b.dataset.mode;methods();};
    for (const b of all('[data-voice]')) b.onclick = () => {
      tune(b.dataset.voice);
      say(channel === 'current' ? '已回到原来的声音。' : '临时试听 · '+labels[channel]);
    };
    for (const input of all('[data-param]')) input.oninput = () => {
      if (input.disabled || !record || !Object.hasOwn(A.recipes,channel)) return;
      record.profiles[channel][input.dataset.param] = input.valueAsNumber;
      tune(channel);
    };
    // Also handle a native dialog.close(), loss of the open attribute, or
    // removal by another overlay. Never keep listening behind a closed UI.
    guard = new MutationObserver(() => {
      if (!sheet.open || !sheet.isConnected) releaseSession();
    });
    sheet.addEventListener('close', () => {if (!sheet.open) releaseSession();});
    sheet.addEventListener('cancel', event => {event.preventDefault();working ? stop() : close();});
    sheet.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.isComposing || sheet.querySelector('select:open,[popover]:popover-open')) return;
      if (event.key === 'Tab') trapOverlayFocus(event,sheet);
      if (event.altKey && event.key === 'ArrowLeft') {event.preventDefault();back();}
      if (page === 'ab' && working && !$id('roomEars').hidden && !event.ctrlKey && !event.altKey && /^[ab]$/i.test(event.key)) {
        event.preventDefault();selectEar(event.key.toLowerCase() === 'a' ? 0 : 1);
      }
    });
    for (const name of ['playing','pause','emptied','loadedmetadata']) audio.addEventListener(name,musicState);
    document.addEventListener('ripple:room',changed);
    entries();
  }
  return {open, close, entry, install};
})();
