/* Two ordered WebGL2 draws share the Canvas meadow's coordinates and wind.
   Textured flower heads and analytic ribbons are interleaved in depth order.
   The dark bank in front consists of instances of a single quadratic strip. */
(() => {
  'use strict';
  const vertexSource=`#version 300 es
    precision highp float;
    layout(location=0) in vec2 a_position;
    layout(location=1) in vec2 a_uv;
    layout(location=2) in vec4 a_tint;
    layout(location=3) in vec2 a_arc;
    layout(location=4) in vec2 a_sample;
    uniform vec3 u_pixel;
    uniform vec3 u_wind;
    out vec2 v_uv;
    out vec4 v_tint;
    void main(){
      vec2 pos = a_position;
      v_uv = a_uv;
      float alpha = a_tint.a;
      if (a_sample.y != 0.0) {
        float t = a_sample.x;
        float sway = sin(u_wind.x - a_arc.x) * u_wind.y + a_uv.y;
        vec2 tangent = vec2(sway * (.62 + .76*t), -1.72 + 1.44*t);
        float d = a_sample.y * (.5 / u_pixel.z + a_arc.y);
        pos += a_uv.x*t*vec2(sway*(.62+.38*t), -1.72+.72*t);
        pos += normalize(vec2(-tangent.y,tangent.x)) * d;
        v_uv = vec2(-a_arc.y,d);
        alpha *= u_wind.z;
      }
      gl_Position = vec4(pos*u_pixel.xy+vec2(-1,1),0,1);
      if (v_uv.x <= 0.0) v_uv *= u_pixel.z;
      v_tint = vec4(a_tint.rgb * alpha, alpha);
    }`;
  const fragmentSource=`#version 300 es
    precision highp float;
    in vec2 v_uv;
    in vec4 v_tint;
    uniform sampler2D u_atlas;
    out vec4 pixel;
    void main(){
      // Positive u selects the atlas. Otherwise u holds the negative
      // half-width and v the signed distance from a ribbon centreline.
      if (v_uv.x > 0.0) {
        pixel = v_tint * texture(u_atlas, v_uv, -1.45);
      } else {
        float span = -v_uv.x;
        float coverage = clamp(span + 0.5 - abs(v_uv.y), 0.0, min(1.0, span * 2.0));
        pixel = v_tint * coverage;
      }
    }`;
  // Compile lazily. The first frames, unavailable adapters and driver resets
  // all use the same Canvas projection. Normal playback never waits for a
  // completion query when the parallel compiler is available.
  function create(surface,halo) {
    // A document canvas respects this window's webPreferences.webgl. In
    // Chromium, OffscreenCanvas may still return a context when it is off.
    // Keep the canvas detached and use offscreen buffers for 2D plates only.
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=4;
    let gl,parallel,program,batch;
    let state='idle',reason='',losses=0,restores=0,links=0;
    function lost(event) {
      event.preventDefault();
      losses++;
      state='lost';
      reason='context lost';
      batch=program=parallel=null;
    }
    function restored() {
      restores++;
      state='idle';
      reason='';
    }
    function dispose() {
      canvas.removeEventListener?.('webglcontextlost',lost);
      canvas.removeEventListener?.('webglcontextrestored',restored);
      if(gl&&!gl.isContextLost()){
        batch?.destroy();
        if(program)gl.deleteProgram(program);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      }
      batch=program=parallel=gl=null;
      canvas.width=canvas.height=1;
    }
    function fail(error) {
      if(gl?.isContextLost())return null;
      reason=String(error?.message||error);
      state='fallback';
      dispose();
      return null;
    }
    function prepare(){
      if(state!=='idle')return;
      try {
        if(!gl) {
          gl=canvas.getContext('webgl2',{
            alpha:true,premultipliedAlpha:true,depth:false,stencil:false,
            antialias:false,failIfMajorPerformanceCaveat:true
          });
          if(!gl)throw Error('WebGL2 unavailable');
          canvas.addEventListener('webglcontextlost',lost);
          canvas.addEventListener('webglcontextrestored',restored);
        }
        parallel=gl.getExtension('KHR_parallel_shader_compile');
        program=gl.createProgram();
        for(const [kind,code]of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
          const shader=gl.createShader(kind);
          gl.shaderSource(shader,code);gl.compileShader(shader);
          gl.attachShader(program,shader);gl.deleteShader(shader);
        }
        gl.linkProgram(program);
        links++;
        state='linking';
      }catch(error){fail(error);}
    }
    function begin(ctx,w,h,quality,plumes) {
      try {
        prepare();
        if(!gl||gl.isContextLost()||state==='lost')return null;
        if(state==='linking') {
          if(parallel&&!gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR))return null;
          if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program)||'Reed shader link');
          batch=createBatch(gl,program,canvas,surface,halo);
          state='ready';
        }
        if(!batch)return null;
        batch.begin(ctx,w,h,quality,plumes);
        return batch;
      }catch(error){return fail(error);}
    }
    function destroy(){state='closed';dispose();}
    const inspect=()=>({state,reason,links,losses,restores,...batch?.inspect()});
    return {begin,prepare,fail,destroy,inspect};
  }

  function createBatch(gl,program,canvas,surface,halo){
    const vbo=gl.createBuffer(),atlas=gl.createTexture();
    let halfPixel=.5,frames=0,bankUploads=0,atlasUploads=0;
    // Main pass packs CSS xy, uv or ribbon distances, and normalized RGBA8.
    gl.useProgram(program);
    const scale=gl.getUniformLocation(program,'u_pixel');
    gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
    for(let i=0;i<3;i++)gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0,2,gl.FLOAT,false,20,0);
    gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,8);
    gl.vertexAttribPointer(2,4,gl.UNSIGNED_BYTE,true,20,16);
    gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    const windLoc=gl.getUniformLocation(program,'u_wind');
    // A static curve and one record per stem. Resize or a change of
    // density invalidates this buffer. Gusts only need three uniforms.
    const bank=gl.createVertexArray(),grass=gl.createBuffer(),points=gl.createBuffer(),steps=10;
    gl.bindVertexArray(bank);
    gl.bindBuffer(gl.ARRAY_BUFFER,grass);
    for(let i=0;i<4;i++){
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,i===2?4:2,gl.FLOAT,false,40,[0,8,16,32][i]);
      gl.vertexAttribDivisor(i,1);
    }
    const curve=[];
    for(let i=0;i<=steps;i++)curve.push(i/steps,-1,i/steps,1);
    gl.bindBuffer(gl.ARRAY_BUFFER,points);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(curve),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(4);gl.vertexAttribPointer(4,2,gl.FLOAT,false,8,0);
    gl.bindVertexArray(null);
    let clumps=null,count=0;
    function banks(bands){
      if(bands===clumps)return;
      count=bands.reduce((n,b)=>n+b.length,0);
      const packed=new Float32Array(count*10);
      let i=0;
      for(let k=0;k<bands.length;k++){
        const colour=[[33,31,31,217],[172,109,51,107],[63,53,42,210],[255,196,109,88]][k];
        for(const stem of bands[k]){
          packed[i++]=stem.x;packed[i++]=stem.y;packed[i++]=stem.length;packed[i++]=stem.lean;
          for(const b of colour)packed[i++]=b/255;
          packed[i++]=stem.depth+stem.side;packed[i++]=.26+k*.16;
        }
      }
      gl.bindBuffer(gl.ARRAY_BUFFER,grass);
      gl.bufferData(gl.ARRAY_BUFFER,packed,gl.STATIC_DRAW);
      clumps=bands;bankUploads++;
    }
    let positions=new Float32Array(120000*5),bytes=new Uint8Array(positions.buffer);
    let n=0,red,green,blue,a,origin=null;
    function ink(r,g,b,alpha){
      red=Math.min(255,r);green=Math.min(255,g);blue=Math.min(255,b);a=Math.min(255,Math.max(0,Math.round(255*alpha)));
    }
    function vertex(x,y,u=-16,v=0){
      const i=n*5,t=i*4+16;
      positions[i]=x;positions[i+1]=y;positions[i+2]=u;positions[i+3]=v;
      bytes[t]=red;bytes[t+1]=green;bytes[t+2]=blue;bytes[t+3]=a;
      n++;
    }
    function reserve(){
      // At most 14 stalk segments, 5 leaves with 9 sections and 5
      // glints, plus a plume, mist and shade. Grow before the whole plant.
      if(n+768<positions.length/5)return;
      const prev=positions;positions=new Float32Array(prev.length*2);positions.set(prev);bytes=new Uint8Array(positions.buffer);
    }
    function segment(x,y,xx,yy,width){
      const dx=xx-x,dy=yy-y,half=width*.5,span=half+halfPixel,inv=span/Math.sqrt(dx*dx+dy*dy+.00001);
      const tx=dy*inv,ty=-dx*inv;
      vertex(x+tx,y+ty,-half,span);vertex(x-tx,y-ty,-half,-span);vertex(xx+tx,yy+ty,-half,span);
      vertex(x-tx,y-ty,-half,-span);vertex(xx+tx,yy+ty,-half,span);vertex(xx-tx,yy-ty,-half,-span);
    }
    function stalk(base,middle,tip,w,r,g,b,opacity){
      reserve();
      ink(r,g,b,opacity);
      let x=base.x,y=base.y;
      const qx=middle.x*2-(tip.x+x)*.5,qy=middle.y*2-(tip.y+y)*.5;
      const steps=base.d<7?14:8;
      for(let i=1;i<=steps;i++){
        const t=i/steps,s=1-t,xx=s*s*base.x+2*t*s*qx+t*t*tip.x,yy=s*s*base.y+2*t*s*qy+t*t*tip.y;
        segment(x,y,xx,yy,w);x=xx;y=yy;
      }
    }
    function leaf(blade,steps,lit,rim,back,edge,opacity){
      if(rim)lit>.67?ink(164,112,52,opacity):ink(120,84,45,opacity);
      else back>.27?ink(85,70,43,opacity):ink(50,47,38,opacity);
      let x=blade[0],y=blade[1],s=0,u=0;
      for(let k=3;k<=steps*3;k+=3){
        const xx=blade[k],yy=blade[k+1],ww=blade[k+2];
        const j=Math.min(k+3,steps*3),dx=blade[j]-x,dy=blade[j+1]-y;
        const slope=Math.max(.09,Math.abs(dx)/Math.sqrt(dx*dx+dy*dy+.000001));
        const ss=ww+halfPixel/slope,uu=ww*slope;
        if(k===3)s=halfPixel/slope;
        vertex(x,y-s,-u,-u-halfPixel);vertex(x,y+s,-u,u+halfPixel);vertex(xx,yy-ss,-uu,-uu-halfPixel);
        vertex(xx,yy-ss,-uu,-uu-halfPixel);vertex(xx,yy+ss,-uu,uu+halfPixel);vertex(x,y+s,-u,u+halfPixel);
        x=xx;y=yy;s=ss;u=uu;
      }
      if(!edge)return;
      rim?ink(255,215,125,opacity*155/255):ink(255,182,85,opacity*66/255);
      for(let k=3;k<=steps*3;k+=3)segment(blade[k-3],blade[k-2]-blade[k-1]*.74,blade[k],blade[k+1]-blade[k+2]*.74,edge);
    }
    function head(k,tip,dx,dy,len,breadth,opacity){
      if(!(len>1e-4))return;
      const cs=-dy/len,sn=dx/len;
      const lx=tip.x-cs*breadth*.5,ly=tip.y-sn*breadth*.5,rx=tip.x+cs*breadth*.5,ry=tip.y+sn*breadth*.5;
      const x=(k%3*112+5)/512,y=(Math.floor(k/3)*264+6)/1024,r=x+102/512,b=y+252/1024;
      ink(255,255,255,opacity);
      vertex(lx+dx,ly+dy,x,y);vertex(rx+dx,ry+dy,r,y);vertex(lx-sn,ly+cs,x,b);
      vertex(lx-sn,ly+cs,x,b);vertex(rx+dx,ry+dy,r,y);vertex(rx-sn,ry+cs,r,b);
    }
    function mist(x,y,r,opacity){
      const u=352/512,v=16/1024,s=502/512,t=166/1024;
      ink(255,255,255,opacity);
      vertex(x-r,y-r,u,v);vertex(x+r,y-r,s,v);vertex(x-r,y+r,u,t);
      vertex(x-r,y+r,u,t);vertex(x+r,y-r,s,v);vertex(x+r,y+r,s,t);
    }

    function begin(ctx,w,h,quality,plumes) {
      // Match the receiving surface at high DPI. Large monitors retain
      // their full layout but cap the intermediate texture's memory.
      const pixels=quality===2?5242880:quality===1?3145728:2073600;
      const ratio=Math.min((ctx.canvas?.width||w)/w,(ctx.canvas?.height||h)/h,
        4096/w,4096/h,Math.sqrt(pixels/(w*h)));
      const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
      if(width!==canvas.width||height!==canvas.height){
        canvas.width=width;canvas.height=height;
        if(gl.drawingBufferWidth!==width||gl.drawingBufferHeight!==height)throw Error('Reed surface size');
      }
      halfPixel=.5/ratio;
      gl.viewport(0,0,width,height);
      gl.uniform3f(scale,2/w,-2/h,ratio);
      if(origin!==plumes){
        const c=surface(512,1024),ctx=c.getContext('2d');
        for(let i=0;i<9;i++)ctx.drawImage(plumes[i],i%3*112+5,Math.floor(i/3)*264+6);
        halo(ctx,427,91,75,[[0,'#ffdf9957'],[.4,'#ffc47734'],[1,'#ffae5b00']]);
        gl.bindTexture(gl.TEXTURE_2D,atlas);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAX_LEVEL,3);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);
        gl.generateMipmap(gl.TEXTURE_2D);
        origin=plumes;atlasUploads++;
        c.width=c.height=1;
      }
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);n=0;
    }
    function finish(ctx,w,h,ground,flow,wind,alpha){
      banks(ground);
      // The foreground gradient sits between the plumes and the low bank.
      reserve();
      ink(18,15,23,0);
      vertex(0,h*.67);vertex(w,h*.67);
      ink(16,19,29,alpha*206/255);
      vertex(0,h);vertex(0,h);vertex(w,h);
      ink(18,15,23,0);vertex(w,h*.67);
      gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
      gl.bufferData(gl.ARRAY_BUFFER,positions,gl.STREAM_DRAW,0,n*5);
      const timer=window.SceneGpuTiming,query=timer?.begin(gl,'苇原 · 穗影与近岸');
      try {
        gl.drawArrays(gl.TRIANGLES,0,n);
        gl.uniform3f(windLoc,flow,.12*wind,alpha);
        gl.bindVertexArray(bank);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,curve.length/2,count);
      } finally {
        gl.bindVertexArray(null);
        timer?.end(query);
      }
      if(gl.isContextLost())throw Error('Reed context lost');
      ctx.globalAlpha=1;
      ctx.drawImage(canvas,0,0,w,h);
      frames++;
    }
    function destroy(){
      gl.deleteVertexArray(bank);gl.deleteBuffer(grass);gl.deleteBuffer(points);
      gl.deleteBuffer(vbo);gl.deleteTexture(atlas);
    }
    const inspect=()=>({
      frames,vertices:n,capacity:positions.length/5,instances:count,bankUploads,atlasUploads,
      width:canvas.width,height:canvas.height
    });
    return {begin,stalk,leaf,head,mist,finish,destroy,inspect};
  }
  window.ReedBatch=Object.freeze({create});
})();
