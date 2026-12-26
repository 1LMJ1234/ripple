(() => {
  'use strict';

  const core = window.BasaltCore;
  const shaders = window.BasaltShaders;
  const motion = core.createMotion();
  const overlay = core.createMotion();
  const projected = [];
  let surface = null, gpu = null, plate = null, plateKey = '', poster = null;
  let latest = null, mode = '', fallbackReason = '', staticFrame = '', visibleRiver = [], riverAspect = 0;
  const geometryCache = new Array(3);
  let buildHandle = 0, buildLevel = -1, buildJob = null;

  function cancelBuild() {
    if (buildHandle) cancelIdleCallback(buildHandle);
    buildHandle = 0;
    buildLevel = -1;
    buildJob = null;
  }

  function buildSlice(deadline) {
    buildHandle = 0;
    let result;
    for (let i=0;i<3;i++) {
      result=buildJob.step();
      if (result || deadline.timeRemaining()<4) break;
    }
    if (!result) {
      buildHandle=requestIdleCallback(buildSlice,{timeout:65});
      return;
    }
    geometryCache[buildLevel]=result;
    cancelBuild();
  }

  function geometry(level) {
    if (geometryCache[level]) return geometryCache[level];
    if (buildLevel === level) return null;
    cancelBuild();
    buildLevel=level;
    buildJob=core.meshJob(level);
    buildHandle=requestIdleCallback(buildSlice,{timeout:65});
    return null;
  }

  function program(gl, vertex, fragment) {
    const handle = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(handle, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(handle);
    return { handle, bindings: null };
  }

  function makeMesh(gl, vertices, indices) {
    const vao = gl.createVertexArray(), vertex = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertex);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    for (const [index, size, offset] of [[0,3,0],[1,3,12],[2,1,24]]) {
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 28, offset);
    }
    const element = indices ? gl.createBuffer() : null;
    if (element) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, element);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    }
    return { vao, vertex, element, count: indices?.length ?? vertices.length / 7 };
  }

  function releaseMesh(gl, mesh) {
    gl.deleteVertexArray(mesh.vao);
    gl.deleteBuffer(mesh.vertex);
    if (mesh.element) gl.deleteBuffer(mesh.element);
  }

  function makeTarget(gl, w, h) {
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    function texture(attachment, storage, format, type, filter) {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, storage, w, h, 0, format, type, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_2D, tex, 0);
      return tex;
    }
    const color = texture(gl.COLOR_ATTACHMENT0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    const mask = texture(gl.COLOR_ATTACHMENT1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR);
    const depth = texture(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.NEAREST);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, textures: [color, mask, depth], w, h, ready };
  }

  function createGPU(gl) {
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const programs = {
      sky: program(gl, shaders.fullscreen, shaders.sky),
      land: program(gl, shaders.landscapeVertex, shaders.landscape),
      composite: program(gl, shaders.fullscreen, shaders.composite),
      flakes: program(gl, shaders.flakeVertex, shaders.flake)
    };
    const full = gl.createVertexArray();
    let meshes = [], instances = null, target = null, quality = -1, ready = false, heat = false, postFailed = false, error = '';
    let triangles = 0, draws = 0, size = [0,0];

    function link() {
      if (ready) return true;
      if (error || gl.isContextLost()) return false;
      if (parallel && Object.values(programs).some(p => !gl.getProgramParameter(p.handle, parallel.COMPLETION_STATUS_KHR))) return false;
      for (const p of Object.values(programs)) {
        if (!gl.getProgramParameter(p.handle, gl.LINK_STATUS)) {
          error = gl.getProgramInfoLog(p.handle) || '熔谷材质链接失败';
          return false;
        }
        p.bindings = new Map();
      }
      ready = true;
      return true;
    }

    function loadMesh(level, data) {
      for (const m of meshes) releaseMesh(gl, m);
      const {terrain:ground,river,rocks}=data;
      meshes = [makeMesh(gl, ground.vertices, ground.indices),makeMesh(gl, rocks),
        makeMesh(gl, river.vertices, river.indices),makeMesh(gl, core.flakeMesh())];
      if (!instances) instances = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferData(gl.ARRAY_BUFFER, motion.instances.byteLength, gl.DYNAMIC_DRAW);
      for (let i=3; i<=5; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, (i-3)*12);
        gl.vertexAttribDivisor(i, 1);
      }
      gl.bindVertexArray(null);
      quality = level;
      triangles = (meshes[0].count + meshes[1].count + meshes[2].count)/3;
    }

    function releaseTarget() {
      if (!target) return;
      gl.deleteFramebuffer(target.fbo);
      target.textures.forEach(tex => gl.deleteTexture(tex));
      target = null;
    }

    function uniform(p, name) {
      if (!p.bindings.has(name)) p.bindings.set(name, gl.getUniformLocation(p.handle, name));
      return p.bindings.get(name);
    }
    const set = (p, name, number) => gl.uniform1f(uniform(p, name), number);

    function setCamera(p, aspect) {
      for (const [key, vector] of [['uEye',core.view.eye],['uForward',core.view.forward],['uRight',core.view.right],['uUp',core.view.up]]) {
        gl.uniform3fv(uniform(p, key), vector);
      }
      gl.uniform2f(uniform(p, 'uLens'), core.view.focal / aspect, core.view.focal);
    }

    function fullscreen() {
      gl.bindVertexArray(full);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      draws++;
    }

    function draw(p, state, count, instanceData) {
      const level = Math.max(0, Math.min(2, p.quality | 0));
      const prepared = level===quality ? null : geometry(level);
      if (!link() || (!prepared && quality<0)) return false;
      const effects = Math.max(0, Math.min(2, p.effectsQuality ?? level) | 0);
      const scale = Math.min(devicePixelRatio || 1, [1,1.15,1.35][level],
        [850,1260,1730][level] / p.width, [580,820,1120][level] / p.height);
      const w = Math.max(2, Math.round(p.width * scale)), h = Math.max(2, Math.round(p.height * scale));
      const canvas = gl.canvas, aspect = p.width/p.height;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (size[0]!==w || size[1]!==h) size=[w,h];
      if (prepared) loadMesh(level,prepared);
      heat = !postFailed && effects > 0 && !p.reduced && p.heat > 0;
      const tw=Math.max(2,Math.round(w*.86)), th=Math.max(2,Math.round(h*.86));
      if (heat && (target?.w !== tw || target?.h !== th)) {
        releaseTarget();
        target = makeTarget(gl,tw,th);
        if (!target.ready) { postFailed = true; heat = false; releaseTarget(); }
      }
      if (!heat) releaseTarget();
      draws = 0;
      const timer = window.SceneGpuTiming;
      const query = timer?.begin(gl, '熔谷 · 岩层与河道');
      try {
        gl.bindFramebuffer(gl.FRAMEBUFFER, heat ? target.fbo : null);
        gl.drawBuffers(heat ? [gl.COLOR_ATTACHMENT0,gl.COLOR_ATTACHMENT1] : [gl.BACK]);
        gl.viewport(0,0,heat?tw:w,heat?th:h);
        // Only the heat pass owns its depth texture. Its camera and geometry
        // are fixed between mesh/lens changes. The flakes use the main buffer.
        const travel=p.story?.travel||0;
        const reuseDepth = heat && target.quality === quality && target.aspect === aspect && target.travel===travel;
        gl.depthMask(!reuseDepth);
        gl.clearColor(0,0,0,1);
        gl.clear(gl.COLOR_BUFFER_BIT | (reuseDepth ? 0 : gl.DEPTH_BUFFER_BIT));
        gl.disable(gl.CULL_FACE);
        gl.disable(gl.BLEND);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const land = programs.land;
        gl.useProgram(land.handle);
        setCamera(land,aspect);
        set(land,'uFlow',state.flow);
        set(land,'uCrest',p.crest||0);
        gl.uniform4f(uniform(land,'uFork'),p.story?.lead||0,travel,p.story?.encore||0,p.story?.wake||0);
        set(land,'uCrust',p.crust);
        set(land,'uSeams',p.seams);
        const {wind=0,fine=0,bank=0}=p.current||{};
        set(land,'uShear',wind);
        gl.uniform2f(uniform(land,'uFurnace'),bank,fine);
        set(land,'uIntensity',.69+.31*p.intensity);
        set(land,'uFine',[.72,.92,1][level]);
        const pulse = state.pulse;
        gl.uniform3f(uniform(land,'uPulse'),pulse?.d || 0,pulse?.x || 0,pulse ? state.time-pulse.born : 4);
        for (let i=0;i<3;i++) {
          const mesh = meshes[i];
          set(land,'uRiver',i === 2 ? 1 : 0);
          gl.bindVertexArray(mesh.vao);
          if (mesh.element) gl.drawElements(gl.TRIANGLES,mesh.count,gl.UNSIGNED_SHORT,0);
          else gl.drawArrays(gl.TRIANGLES,0,mesh.count);
          draws++;
        }
        // At far depth the sky shader only shades gaps in the silhouette.
        const sky = programs.sky;
        gl.useProgram(sky.handle);
        set(sky,'uTime',state.time);
        set(sky,'uCrest',p.crest||0);
        set(sky,'uAspect',aspect);
        fullscreen();
        if (heat) {
          target.quality = quality;
          target.aspect = aspect;target.travel=travel;
          gl.depthMask(true);
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);
          gl.drawBuffers([gl.BACK]);
          gl.viewport(0,0,w,h);
          gl.depthFunc(gl.ALWAYS);
          const post = programs.composite;
          gl.useProgram(post.handle);
          for (const [i, name] of ['uColor','uHeatMask','uDepth'].entries()) {
            gl.activeTexture(gl.TEXTURE0+i);
            gl.bindTexture(gl.TEXTURE_2D,target.textures[i]);
            gl.uniform1i(uniform(post,name),i);
          }
          set(post,'uTime',state.time+fine*.91);
          set(post,'uAspect',aspect);
          set(post,'uHeat',p.heat);
          fullscreen();
          gl.depthFunc(gl.LEQUAL);
        }
        if (count) {
          const flakes = programs.flakes, mesh = meshes[3];
          gl.useProgram(flakes.handle);
          setCamera(flakes,aspect);
          gl.bindVertexArray(mesh.vao);
          gl.bindBuffer(gl.ARRAY_BUFFER,instances);
          gl.bufferSubData(gl.ARRAY_BUFFER,0,instanceData,0,count*9);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.count,count);
          draws++;
        }
      } finally {
        gl.disable(gl.BLEND);
        gl.depthMask(true);
        gl.depthFunc(gl.LEQUAL);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        timer?.end(query);
      }
      return true;
    }

    function dispose() {
      for (const p of Object.values(programs)) gl.deleteProgram(p.handle);
      meshes.forEach(mesh => releaseMesh(gl,mesh));
      if (instances) gl.deleteBuffer(instances);
      gl.deleteVertexArray(full);
      releaseTarget();
      meshes = [];
    }
    return { draw, link, dispose, releaseTarget, inspect: () => ({ ready, error, quality, triangles, draws, heat, size,
      programs: Object.keys(programs).length, framebuffer: Number(Boolean(target)) }) };
  }

  function prepare(gl) {
    if (!gl || gl.isContextLost()) return false;
    try {
      if (surface !== gl) {
        gpu?.dispose();
        surface = gl;
        gpu = createGPU(gl);
        fallbackReason = '';
      }
      return gpu.link();
    } catch (error) {
      fallbackReason=String(error.message||error);
      return false;
    }
  }

  function sky(ctx,w,h) {
    const dark = ctx.createLinearGradient(0,0,0,h);
    dark.addColorStop(0,'#141b2c');dark.addColorStop(.49,'#332d3b');dark.addColorStop(1,'#131722');
    ctx.fillStyle=dark;ctx.fillRect(0,0,w,h);
  }

  function rasterPlate(width,height,crust,seams,intensity,geometry) {
    const scale=Math.min(1,950/width,630/height), w=Math.ceil(width*scale), h=Math.ceil(height*scale);
    if (!plate) plate=document.createElement('canvas');
    plate.width=w;plate.height=h;
    const ctx=plate.getContext('2d'), aspect=width/height, ordered=[];
    sky(ctx,w,h);
    [geometry.terrain,{vertices:geometry.rocks},geometry.river].forEach(({vertices,indices},layer) => {
      const positions=[];
      for (let k=0;k<vertices.length;k+=7) {
        const p=core.project(vertices[k],vertices[k+1],vertices[k+2],aspect);
        positions.push([p[0]*w,p[1]*h,p[2]]);
      }
      const count=indices?.length ?? positions.length, rock=layer!==2;
      for (let i=0;i<count;i+=3) {
        const a=indices?indices[i]:i, b=indices?indices[i+1]:i+1, c=indices?indices[i+2]:i+2;
        const verts=[positions[a],positions[b],positions[c]];
        if (verts.some(p=>p[2]<.22) || verts.every(p=>p[0]<0) || verts.every(p=>p[0]>w)
          || verts.every(p=>p[1]<0) || verts.every(p=>p[1]>h)) continue;
        const at=a*7, x=vertices[at], y=vertices[at+1], d=-vertices[at+2];
        const depth=(verts[0][2]+verts[1][2]+verts[2][2])/3, fog=Math.min(.64,depth*.0075);
        const normal=vertices[at+3]*-.53+vertices[at+4]*.7-vertices[at+5]*.28;
        const texture=.68+.32*core.hash(Math.floor(d*2.4)*147+Math.floor(x*2.1));
        const cool=(18+Math.max(0,normal)*30)*texture*(.61+.39*vertices[at+6]);
        const warm=core.spillAt(x,y,d)*(normal<.1?16:31);
        const crack=texture<.78?warm*seams*.46:0;
        const light=(warm+crack)*(.68+.32*intensity);
        const edge=Math.abs(x-core.channel(d))/core.channelWidth(d);
        const hot=0.20+(1-Math.min(1,edge))*.32+texture*.26;
        const dry=core.hash(Math.floor(d*1.8)+Math.floor((x-core.channel(d))*3.5)*75)<crust*.54;
        const red=rock?cool+light*1.66:dry?31+hot*36:82+hot*158;
        const green=rock?cool*1.07+light*.68:dry?25+hot*15:17+hot*87;
        const blue=rock?cool*1.28+light*.37:dry?30+hot*12:10+hot*21;
        ordered.push({ verts, depth, color:`rgb(${Math.round(red*(1-fog)+35*fog)} ${Math.round(green*(1-fog)+39*fog)} ${Math.round(blue*(1-fog)+56*fog)})` });
      }
    });
    ordered.sort((a,b)=>b.depth-a.depth);
    ctx.lineJoin='round';ctx.lineWidth=.55;
    for (const { verts,color } of ordered) {
      ctx.beginPath();ctx.moveTo(verts[0][0],verts[0][1]);ctx.lineTo(verts[1][0],verts[1][1]);ctx.lineTo(verts[2][0],verts[2][1]);ctx.closePath();
      ctx.fillStyle=color;ctx.strokeStyle=color;ctx.fill();ctx.stroke();
    }
    if (aspect!==riverAspect) {
      riverAspect=aspect;
      visibleRiver=[];
      for(let d=3;d<=30;d+=.65){
        const p=core.project(core.channel(d),core.lavaHeight(d),-d,aspect);
        if(core.riverHit(p[0],p[1],aspect,geometry.rocks))visibleRiver.push({d,x:p[0],y:p[1]});
      }
    }
    return plate;
  }

  function waiting(ctx,p) {
    if (!poster) {
      poster=new Image();
      poster.src='assets/scene-previews/basalt_ember.png';
    }
    if (poster.naturalWidth) ctx.drawImage(poster,0,0,p.width,p.height);
    else sky(ctx,p.width,p.height);
  }

  function packVisible(data,count,p) {
    if (!p.safeRects?.length) return count;
    let used=0;
    for (let i=0;i<count;i++) {
      const at=i*9;
      core.project(data[at],data[at+1],data[at+2],p.width/p.height,projected);
      const x=projected[0]*p.width,y=projected[1]*p.height;
      if (projected[2]<=0 || p.safeRects.some(r=>x>=r.x&&x<=r.right&&y>=r.y&&y<=r.bottom)) continue;
      if (i!==used) data.copyWithin(used*9,at,at+9);
      used++;
    }
    return used;
  }

  function drawFlakes2D(ctx,p,state,instanceData,count) {
    for (let i=0;i<count;i++) {
      const at=i*9;
      core.project(instanceData[at],instanceData[at+1],instanceData[at+2],p.width/p.height,projected);
      if (projected[2] <= 0) continue;
      const scale=Math.max(.7,instanceData[at+5]*p.height/projected[2]*.7);
      const angle=instanceData[at+3], heat=instanceData[at+6]*(.38+.62*Math.abs(Math.cos(angle)));
      ctx.save();ctx.translate(projected[0]*p.width,projected[1]*p.height);
      ctx.rotate(angle);ctx.scale(scale,scale*(.31+.69*Math.abs(Math.sin(instanceData[at+4]+angle))));
      ctx.globalAlpha=instanceData[at+7]*Math.min(1.0,p.intensity);
      ctx.fillStyle=`rgb(${Math.round(63+184*heat)} ${Math.round(49+120*heat)} ${Math.round(49+19*heat)})`;
      ctx.beginPath();ctx.moveTo(-.92,.31);ctx.lineTo(-.51,-.55);ctx.lineTo(.67,-.33);ctx.lineTo(1,.18);ctx.lineTo(.21,.64);ctx.closePath();ctx.fill();
      if (heat > .2) {
        ctx.strokeStyle=`rgba(255,192,102,${Math.min(1,heat*.86)})`;
        ctx.lineWidth=.16;ctx.beginPath();ctx.moveTo(-.51,-.55);ctx.lineTo(.67,-.33);ctx.lineTo(1,.18);ctx.stroke();
      }
      ctx.restore();
    }
  }

  function fallback(ctx,p,state,data,count) {
    const crust=Math.round(p.crust*12)/12;
    const seams=Math.round(p.seams*10)/10, intensity=Math.round(p.intensity*12)/12;
    const key=[p.width,p.height,crust,seams,intensity].join(':');
    const mesh=geometry(0);
    if (mesh && (!plate || key!==plateKey)) { rasterPlate(p.width,p.height,crust,seams,intensity,mesh);plateKey=key; }
    if (plate) {
      ctx.drawImage(plate,0,0,p.width,p.height);
      const flow=state.flow;
      for(let i=1;i<visibleRiver.length;i++){
        const a=visibleRiver[i-1], b=visibleRiver[i];
        if(b.d-a.d>.8)continue;
        const parcel=Math.sin(b.d*2.39+flow)*Math.sin(b.d*3.82-flow*.74-(p.current?.wind||0));
        const brightness=(.32+.31*parcel+.86*(p.crest||0))*.54*p.intensity;
        if(brightness<.025)continue;
        ctx.strokeStyle=`rgba(255,174,69,${brightness})`;
        ctx.lineWidth=Math.max(.8,3-b.d*.07)*(1+5*(p.crest||0));
        const rise=p.story?.travel||0,merge=p.story?.encore||0;
        const size=p.height/(11+b.d),channel=rise*clamp(1.31-Math.abs(5.4-b.d)/3.8);
        if(channel>.01){
          ctx.lineWidth=.54*size*channel;
          ctx.strokeStyle='#181723';
          ctx.beginPath();ctx.moveTo(a.x*p.width,a.y*p.height);ctx.lineTo(b.x*p.width,b.y*p.height);ctx.stroke();
          ctx.strokeStyle='rgba(255,161,61,'+(.48+.39*merge)+')';
          ctx.lineWidth=size*.33*rise;
          for(const sign of [-1,1]){
            const offset=sign*channel*size;
            ctx.beginPath();ctx.moveTo(a.x*p.width+offset,a.y*p.height);ctx.lineTo(b.x*p.width+offset,b.y*p.height);ctx.stroke();
          }
        }else{
          ctx.beginPath();ctx.moveTo(a.x*p.width,a.y*p.height);ctx.lineTo(b.x*p.width,b.y*p.height);ctx.stroke();
        }
      }
    }
    else waiting(ctx,p);
    if (state.pulse && !p.reduced) {
      const { x,d,born }=state.pulse, age=state.time-born;
      core.project(x,core.lavaHeight(d),-d,p.width/p.height,projected);
      const px=p.width*projected[0],py=p.height*projected[1],r=Math.min(46,6+age*22);
      const g=ctx.createRadialGradient(px,py,0,px,py,r);
      g.addColorStop(0,`rgba(255,156,58,${Math.sin(age/2.6*Math.PI)*.28})`);g.addColorStop(1,'rgba(255,128,29,0)');
      ctx.fillStyle=g;ctx.fillRect(px-r,py-r,r*2,r*2);
    }
    drawFlakes2D(ctx,p,state,data,count);
    mode=plate?'canvas':'loading';
  }

  function render(ctx,input,gl) {
    const p={pace:.68,crust:.72,seams:.75,heat:.65,intensity:1,...input};
    latest=p;
    const state=motion.step(p);
    const count=packVisible(motion.instances,state.count,p);
    if (!fallbackReason && gl && !gl.isContextLost()) {
      try {
        const still = !count && (p.reduced || p.pace===0)
          ? [p.width,p.height,devicePixelRatio,p.quality,p.effectsQuality,p.crust,p.seams,p.heat,p.intensity,p.reduced,state.time,state.flow].join(':') : '';
        if (mode==='webgl' && still && staticFrame===still) {
          ctx.drawImage(gl.canvas,0,0,p.width,p.height);
          return;
        }
        if (prepare(gl) && gpu.draw(p,state,count,motion.instances)) {
          mode='webgl';
          staticFrame=gpu.inspect().quality===p.quality ? still : '';
          ctx.drawImage(gl.canvas,0,0,p.width,p.height);
          return;
        }
        if (!fallbackReason && !gpu?.inspect().error) {
          waiting(ctx,p);
          mode='loading';
          return;
        }
      } catch (error) { fallbackReason=String(error.message||error); }
    }
    fallback(ctx,p,state,motion.instances,count);
  }

  function interact(x,y,now) {
    if (!latest || latest.reduced || !(latest.pace>0) || !latest.intensity) return false;
    const {width,height,safeRects}=latest, aspect=width/height;
    const rocks=geometryCache[mode==='webgl'?gpu?.inspect().quality:0]?.rocks;
    const pick=(u,v)=>safeRects?.some(r=>u*width>=r.x&&u*width<=r.right&&v*height>=r.y&&v*height<=r.bottom)
      ?null:core.riverHit(u,v,aspect,rocks);
    let hit;
    if (Number.isFinite(x+y)) hit=pick(x/width,y/height);
    else for (const d of [10,12,15,18,24,27]) {
      const [u,v]=core.project(core.channel(d),core.lavaHeight(d),-d,aspect);
      hit=pick(u,v);
      if (hit) break;
    }
    return motion.interact(hit,now,false);
  }

  function renderParticles(ctx,p) {
    const state=overlay.step({...p,pace:.68});
    drawFlakes2D(ctx,p,state,overlay.instances,packVisible(overlay.instances,state.count,p));
  }

  function release() {
    gpu?.dispose();gpu=null;surface=null;fallbackReason='';staticFrame='';
  }
  function suspend() {
    motion.suspend();overlay.suspend();cancelBuild();gpu?.releaseTarget();latest=null;staticFrame='';
  }
  function destroy() {
    suspend();release();
    if (plate) plate.width=plate.height=1;
    plate=null;plateKey='';poster=null;visibleRiver=[];riverAspect=0;geometryCache.fill(null);mode='';
  }
  window.BasaltScene={prepare,render,renderParticles,interact,suspend,release,destroy,
    frameReady:()=>mode==='webgl'||mode==='canvas'&&Boolean(plate)||Boolean(poster?.naturalWidth),
    inspect:()=>({mode,fallbackReason,...gpu?.inspect(),sceneClock:motion.info.time,flow:motion.info.flow,particles:motion.info.count,
      spawned:motion.info.staged,peak:motion.info.peak,pulse:motion.info.pulse?{...motion.info.pulse}:null,
      bands:[motion.info.low,motion.info.mid,motion.info.high],pool:core.BUDGETS[2],raf:0})};
})();
