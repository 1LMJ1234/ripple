(function(root) {
  'use strict';

  const TAU = Math.PI * 2;
  const budgets = [12, 28, 48];
  const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(x) ? x : lo));
  const mix = (a, b, amount) => a + (b - a) * amount;
  const smooth = (a, b, value) => {
    const x = clamp((value - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
  const add = (a, b) => a.map((v, i) => v + b[i]);
  const sub = (a, b) => a.map((v, i) => v - b[i]);
  const scale = (v, m) => v.map(x => x * m);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = v => scale(v, 1 / (Math.hypot(...v) || 1));
  function hash(seed) {
    const n = Math.imul(seed | 0, 0x45d9f3b);
    const b = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    return ((b ^ (b >>> 16)) >>> 0) / 4294967296;
  }
  function noise(x, y) {
    const a = Math.floor(x), b = Math.floor(y), s = smooth(0, 1, x - a), t = smooth(0, 1, y - b);
    const key = a * 727 + b * 1699 + 3159;
    return mix(mix(hash(key), hash(key + 727), s), mix(hash(key + 1699), hash(key + 2426), s), t);
  }

  const eye = [0, 2.24, 5.6];
  const forward = unit([.025, -.042, -1]);
  const right = unit(cross(forward, [0, 1, 0]));
  const up = cross(right, forward);
  const view = {eye, forward, right, up, focal:1.61};
  const sun = unit([-.57, .71, -.42]);
  const path = d => .62 * Math.sin(d * .25) - .035 * Math.max(0, d) + .08;
  const pathWidth = d => 1.43 - .44 * smooth(2, 26, d);

  function ground(x, d) {
    const shoulder = smooth(.80, 4.5, Math.abs(x - path(d)));
    const slope = .034 * d + .08 * Math.sin(d * .43);
    const floor = .10 * (noise(x * .55, d * .44) - .5);
    const bank=smooth(3.4,13.3,Math.abs(x-path(d))) *
      (.3+.85*noise(x*.09+6.9,d*.08)+.58*noise(x*.19,d*.14));
    return slope + floor + shoulder * (.095 + noise(x * .27 + 6.7, d * .30) * .42) + bank;
  }
  function project(point, aspect, out = []) {
    const diff = sub(point, eye), depth = dot(diff, forward);
    out[0] = .5 + view.focal * dot(diff, right) / (2 * aspect * depth);
    out[1] = .5 - view.focal * dot(diff, up) / (2 * depth);
    out[2] = depth;
    return out;
  }
  function pickGround(u, v, aspect) {
    if (!(u >= 0 && u <= 1 && v >= .39 && v < 1)) return null;
    const ray = unit(add(forward, add(scale(right, (u * 2 - 1) * aspect / view.focal),
      scale(up, (1 - v * 2) / view.focal))));
    let last = 0;
    for (let t = 1; t <= 38; t += .62) {
      const x = eye[0] + ray[0] * t, d = -eye[2] - ray[2] * t;
      if (eye[1] + ray[1] * t <= ground(x,d)) {
        if (Math.abs(x) > 14 || d > 30) return null;
        const distance = (last + t) * .5;
        return {x:eye[0] + ray[0] * distance, z:eye[2] + ray[2] * distance};
      }
      last = t;
    }
    return null;
  }

  function trees() {
    const anchors = [
      [-2.49,-.65,8.1,.122,-.53], [-2.92,.60,7.58,.103,.32],
      [ 2.78,1.05,8.30,.145,-.48], [ 3.41,2.78,7.18,.088,-.93],
      [-1.94,3.28,7.11,.080,.38], [-4.40,4.13,8.88,.097,.88],
      [ 2.02,6.90,7.37,.091,.45], [-2.21,7.20,7.90,.084,.36],
      [ 2.75,9.30,7.37,.068,-.60], [-2.11,11.3,6.27,.070,.48],
      [-5.86,5.59,7.43,.078,-.93], [6.20,4.46,7.94,.092,.84],
      [-8.63,7.49,8.24,.078,1.19], [7.89,7.86,8.82,.088,-.84],
      [8.91,9.95,8.54,.093,-.91], [10.09,12.91,7.22,.071,.59],
      [-10.17,12.8,7.75,.073,1.15]
    ];
    const make = ([x,d,h,r,lean], seed) => ({x,d,h,r,lean,seed,
      bend:(hash(seed + 4) - .32) * .85, y:ground(x,d) - .014, tier:0});
    const result = anchors.map((anchor, i) => make(anchor, 4421 + i * 129));
    for (let i = 0; i < 230 && result.length < 128; i++) {
      const seed = i * 89 + 453;
      const d = 1.5 + hash(seed) ** .76 * 38;
      const side = i % 2 ? -1 : 1;
      const x = path(d) + side * (pathWidth(d) + .70 + hash(seed + 3) ** 1.27 * (5 + d * .25));
      if (result.some(tree => (tree.x - x) ** 2 + (tree.d - d) ** 2 < .35)) continue;
      const tree = make([x,d,5.9 + hash(seed + 4) * 2.8,.044 + hash(seed + 5) * .051,(hash(seed + 6) - .5) * 1.66], seed);
      tree.tier = result.length < 44 ? 0 : result.length < 86 ? 1 : 2;
      result.push(tree);
    }
    return result;
  }
  const forest = trees();

  function stoneLayout() {
    const stones = [];
    for (let i = 0; i < 58; i++) {
      const seed = 901 + i * 111, d = -2.9 + 34 * (i / 57) ** 1.13;
      const center = path(d), width = pathWidth(d), rx = .36 + hash(seed + 1) * .62;
      stones.push({x:center + (hash(seed + 2) - .5) * width * .92,d,rx,rz:.24 + hash(seed + 3) * .39,
        top:.065 + hash(seed + 4) * .11, seed, pave:true});
      if (i % 3 === 0) {
        const sign = i % 2 ? 1 : -1;
        stones.push({x:center + sign * (width + .21 + hash(seed + 8) * .82),d:d + .18,
          rx:.21 + hash(seed + 5) * .43,rz:.27 + hash(seed + 6) * .35,top:.13 + hash(seed + 7) * .22,seed:seed + 4,pave:false});
      }
    }
    return stones;
  }
  const stones = stoneLayout();

  function culm(tree, height) {
    const t = clamp(height / tree.h);
    return [tree.x + tree.lean * t * t, tree.y + height, -tree.d - tree.bend * t * t];
  }
  function sprouts(tree, count) {
    const tips = [];
    for (let i = 0; i < count; i++) {
      const seed = tree.seed + 1000 + i * 37;
      const elevation = tree.h * (.47 + (i + hash(seed) * .75) * .45 / count);
      const towardPath = tree.x > path(tree.d) ? Math.PI : 0;
      const turn = (i % 3 === 1 ? towardPath + (hash(seed + 1) - .5) * 1.9 : hash(seed + 1) * TAU);
      const length = (.85 + hash(seed + 2) * 1.25) * (tree.d < 8 ? 1.04 : .93);
      const from = culm(tree,elevation);
      const across = [Math.cos(turn),0,Math.sin(turn)];
      const to = add(from,[across[0] * length,.18 + hash(seed + 3) * .88,across[2] * length]);
      tips.push({from,to,across,seed});
    }
    return tips;
  }

  function meshJob(quality) {
    const tier = clamp(quality | 0, 0, 2), vertices = [], indices = [];
    const stats = {stems:0, nodes:0, branches:0, leaves:0, grasses:0, ferns:0, stones:0, ground:0};
    const visibleForest = forest.filter(t => t.tier <= tier);
    const n = [10, 13, 17][tier];
    const tasks = [];
    function vertex(p, normal, material, anchor) {
      const i = vertices.length / 14;
      vertices.push(...p, ...normal, ...material, ...anchor);
      return i;
    }
    function strip(previous, row, closed = false) {
      const sides = closed ? row.length : row.length - 1;
      for (let i = 0; i < sides; i++) {
        const j = (i + 1) % row.length;
        indices.push(previous[i],row[i],previous[j],previous[j],row[i],row[j]);
      }
    }
    function contact(x, d) {
      let cover = 0;
      for (const item of visibleForest) {
        const dx = (item.x - x) * 1.24, dz = item.d - d;
        const radius = item.r * 4.4 + .33;
        if (Math.abs(dx) >= radius || Math.abs(dz) >= radius) continue;
        cover = Math.max(cover,1 - smooth(.055, radius * radius, dx * dx + dz * dz));
      }
      for (const item of stones) {
        const dx = (item.x - x) / (item.rx * 1.14), dz = (item.d - d) / (item.rz * 1.15);
        if (Math.abs(dx) >= 1 || Math.abs(dz) >= 1) continue;
        cover = Math.max(cover,.70 * (1 - smooth(.35, 1, dx * dx + dz * dz)));
      }
      return cover;
    }
    const stationary = [0,0,0,0];
    // Integrate shadows from the visible culms only once. The feather grows
    // with the height of the occluder, keeping distant branches soft.
    function shadeAt(x,d,y) {
      let opacity=0;
      const horizontal=Math.hypot(sun[0],sun[2]);
      for(const tree of visibleForest){
        const dx=tree.x-x,dz=d-tree.d;
        const travel=(dx*sun[0]+dz*sun[2])/horizontal;
        if(travel<0||travel>9)continue;
        const height=travel*sun[1]/horizontal+y-tree.y;
        if(height<0||height>tree.h)continue;
        const lateral=Math.abs(dx*sun[2]-dz*sun[0])/horizontal;
        const width=.19+tree.r+.088*height;
        if(lateral<width)opacity=Math.max(opacity,(1-smooth(.018,width,lateral))*(1-.57*height/tree.h));
      }
      return opacity;
    }
    const depthRows = [39,47,56][tier], columns = [34,42,50][tier];
    let previous;
    for (let j = 0; j <= depthRows; j++) tasks.push(() => {
      const d = -4.34 + (j / depthRows) ** 1.37 * 47;
      const row = [];
      for (let i = 0; i <= columns; i++) {
        const s = 2 * (i / columns) - 1, x = Math.sign(s) * Math.abs(s) ** 1.42 * 19;
        const normal = unit([ground(x-.09,d)-ground(x+.09,d),.18,ground(x,d+.09)-ground(x,d-.09)]);
        const y=ground(x,d);
        row.push(vertex([x,y,-d],normal,[0,shadeAt(x,d,y),1,contact(x,d)],stationary));
      }
      if (previous) strip(previous,row);
      previous = row;
      stats.ground += row.length;
    });
    for (const stone of stones) tasks.push(() => {
      const {x,d,rx,rz,top,seed} = stone;
      const count = d < 12 ? 10 : 6, theta = hash(seed+5) * TAU;
      const bottom = ground(x,d) - .047;
      const corners = Array.from({length:count}, (_, i) => {
        const a = i / count * TAU, trace = .82 + hash(seed + i + 19) * .31;
        const u = Math.cos(a) * rx * trace, v = Math.sin(a) * rz * trace;
        return [u * Math.cos(theta)-v * Math.sin(theta),u * Math.sin(theta)+v * Math.cos(theta)];
      });
      const rank = hash(seed + 21), surface = [3,rank,1,stone.pave ? .78 : .44];
      let ring;
      const rows=d<12?[[.89,0],[1,.43],[.969,.73],[.79,1]]:[[.89,0],[1,.44],[.80,1]];
      for (const [shrink,y] of rows) {
        const row = corners.map(([u,v],i) => vertex([x+u*shrink,bottom+top*y+(hash(seed+i+25)-.5)*.078,-d+v*shrink],
          unit([u/rx,y>.9 ? 1.85 : y>.6?.81:.24,v/rz]),surface,stationary));
        if (ring) strip(ring,row,true);
        ring = row;
      }
      const center = vertex([x+rx*.19,bottom+top+.010,-d-.019],[0,1,0],surface,stationary);
      for (let i = 0; i < count; i++) indices.push(center,ring[i],ring[(i+1)%count]);
      stats.stones++;
    });
    for (const tree of visibleForest) tasks.push(() => {
      const near = tree.d < 7;
      const sides = near ? n : tree.d < 20 ? [8,10,12][tier] : [5,6,7][tier];
      const nodeCount = Math.round(tree.h * (near ? 1.54 : 1.31));
      const nodeHeight = tree.h / nodeCount, variation = hash(tree.seed + 13);
      const root = [tree.x,-tree.d,tree.y,tree.h];
      let ring;
      for (let joint = 0; joint < nodeCount; joint++) {
        const offset = joint * nodeHeight;
        for (const [bump,fraction,band] of [[1.07,0,.48],[1.16,.027,.92],[1.02,.061,.24],[1,.96,0]]) {
          const height = offset + fraction * nodeHeight;
          const center = culm(tree,height);
          const r = tree.r * bump * (1 - .66 * height / tree.h);
          const row = [];
          for (let i = 0; i < sides; i++) {
            const angle = (i + .27) * TAU / sides, x = Math.cos(angle), z = Math.sin(angle);
            const radius = r * (1 + .045 * Math.cos(3 * angle + joint * .41));
            row.push(vertex([center[0]+x*radius,center[1],center[2]+z*radius],
              unit([x,.02 + band * .20,z]),[1,variation,1,band],root));
          }
          if (ring) strip(ring,row,true);
          ring = row;
        }
      }
      stats.stems++;
      stats.nodes += nodeCount;
      const sprigs = sprouts(tree,near ? 7 : (tree.d < 18 ? 5 : 3));
      function twig(from,to,width,tip,shade) {
        const direction = unit(sub(to,from)), sideways = unit(cross(direction,[0,1,0])), above = unit(cross(sideways,direction));
        const row = (p, radius) => [above,sideways,scale(above,-1),scale(sideways,-1)].map(normal =>
          vertex(add(p,scale(normal,radius)),normal,[1,shade,1,0],root));
        strip(row(from,width),row(to,tip),true);
        stats.branches++;
      }
      for (const {from,to,across,seed} of sprigs) {
        const delta = sub(to,from);
        const middle = add(from,add(scale(delta,.52),[0,.075,0]));
        twig(from,middle,.023,.012,variation);
        twig(middle,to,.012,.004,variation);
        const count = near ? 13 : tree.d < 18 ? 8 : 6;
        for (let i = 0; i < count; i++) {
          const h = seed + i * 23;
          const placement = .21 + i / count * .79;
          const start = placement<.52
            ? add(from,scale(sub(middle,from),placement/.52))
            : add(middle,scale(sub(to,middle),(placement-.52)/.48));
          const side = i % 2 ? -1 : 1;
          const aim = unit(add(scale(across,.24 + hash(h+2) * .69),
            [-across[2] * side * .69,-.19 - hash(h+6) * .46,across[0] * side * .69]));
          const size = .28 + hash(h+7) * (near ? .51 : .46);
          const width = size * (.080 + hash(h+8) * .067);
          blade(start,aim,size,width,h,root,near ? 4 : 2);
          stats.leaves++;
        }
      }
    });
    function blade(start, direction, length, width, seed, anchor, segments, material = 2) {
      const side = unit(cross(direction,[0,1,0])), face = unit(cross(side,direction));
      let ring;
      for (let j = 0; j <= segments; j++) {
        const t = j / segments;
        const p = add(start,add(scale(direction,t*length),[0,1.30 * width * Math.sin(t*Math.PI) - width*t*t,0]));
        const w = width * Math.max(.007,Math.pow(Math.sin(t*Math.PI),.82));
        const twist = (hash(seed+5)-.45) * t;
        const row = [-1,0,1].map(i => {
          const point = add(p,add(scale(side,i*w),scale(face,(i*twist-Math.abs(i)*.21)*w)));
          const normal = unit(add(face,add(scale(side,-i*.26+twist),scale(direction,(t-.46)*.42))));
          return vertex(point,normal,[material===2?2+t*.25:material,hash(seed+1),hash(seed+7),Math.abs(i)],anchor);
        });
        if (ring) strip(ring,row);
        ring = row;
      }
    }
    for (let i = 0; i < 112; i++) tasks.push(() => {
      const seed = 7882 + i * 541, d = -3.3 + hash(seed) ** 1.28 * 24;
      const x = path(d) + (i % 2 ? -1 : 1) * (.58 + hash(seed+2) ** .62 * 5);
      const angle = hash(seed+3) * TAU;
      blade([x,ground(x,d)+.022,-d],[Math.cos(angle),0,Math.sin(angle)],.18 + hash(seed+4)*.35,.034,seed,stationary,3,4);
    });
    const verge=[
      [-1.50,-1.42], [1.64,-.87], [2.56,.66], [-2.18,1.43],
      [.93,1.94], [-1.84,3.88], [2.31,4.94], [-2.84,6.73]
    ];
    for(let i=0;i<[36,59,85][tier];i++)tasks.push(()=>{
      const seed=8013+i*719,d=verge[i]?.[1]??(-.64+hash(seed)*18);
      const x=verge[i]?.[0]??(path(d)+(i%2?-1:1)*(pathWidth(d)+.12+hash(seed+1)**1.2*6.3));
      const base=[x,ground(x,d)-.006,-d];
      const anchor=[x,-d,base[1],3.1];
      const width=(.65+hash(seed+3)*.46) * (i<8?1.14:.8);
      for(let k=0;k<9;k++){
        const value=seed+k*163,theta=k*TAU/9+hash(value+1)*.75;
        const direction=unit([Math.cos(theta),.37+hash(value+2)*.89,Math.sin(theta)]);
        const length=(.21+hash(value+4)*.49)*width;
        blade(base,direction,length,length*.061,value,anchor,3,5);
        stats.grasses++;
      }
    });
    // Curved fern rachises and paired, narrowing leaflets grow from a shared
    // anchor. The ground joint stays fixed when a gust passes through.
    const banks=[[-2.35,-1.74],[2.4,-1.51],[-3.31,-.32],[3.41,.1],[-1.68,1.62],[1.74,.93]];
    for(let i=0;i<[8,15,22][tier];i++)tasks.push(()=>{
      const seed=21870+109*i,d=banks[i]?.[1]??(1.85+hash(seed)*12.8);
      const x=banks[i]?.[0]??(path(d)+(i%2?-1:1)*(1.64+hash(seed+1)*4.1));
      const base=[x,ground(x,d)-.017,-d],root=[x,-d,base[1],2.38];
      for(let j=0;j<5;j++){
        const a=(j+hash(seed+7)*.42)*TAU/5;
        const length=(.42+hash(seed+j*17)*.5)*(i<5?1.06:.86);
        const dir=[Math.cos(a),0,Math.sin(a)],side=[-dir[2],0,dir[0]];
        const point=t=>add(base,add(scale(dir,length*t*.83),[0,length*(1.32*t-.924*t*t),0]));
        let last;
        for(let k=0;k<=7;k++){
          const t=k/7,p=point(t),w=length*(.006-.003*t);
          const row=[-1,1].map(s=>vertex(add(p,scale(side,s*w)),[0,1,0],[5,.672,1,0],root));
          if(last)strip(last,row);last=row;
          if(!k)continue;
          for(const sign of [-1,1]){
            const direction=unit(add(scale(dir,.48+.42*t),add(scale(side,sign),[0,.17-.38*t,0])));
            const size=length*(.172-.11*t*t);
            blade(p,direction,size,size*.21,seed+k*49+j*83+sign,root,2,5);
          }
        }
        stats.ferns++;
      }
    });
    let next = 0;
    return {
      step(work = 6) {
        for (let i = 0; i < work && next < tasks.length; i++) tasks[next++]();
        return next === tasks.length;
      },
      result() {
        if (next !== tasks.length) return null;
        return {vertices:Float32Array.from(vertices), indices:Uint32Array.from(indices), stats:{...stats}};
      }
    };
  }

  function leafMesh() {
    const vertices=[], indices=[];
    for (let i=0;i<=6;i++) {
      const s=i/6, y=Math.sin(Math.PI*s)*.062-.05*s*s, width=.109*Math.max(.01, Math.sin(s*Math.PI)**.94);
      for (const side of [-1,0,1]) vertices.push(s-.48,y-Math.abs(side)*width*.26,width*side,0,.99,-side*.14,2,.45,0,Math.abs(side),0,0,0,0);
      if(i)for(let j=0;j<2;j++){const a=(i-1)*3+j,c=i*3+j;indices.push(a,c,a+1,a+1,c,c+1);}
    }
    return {vertices:Float32Array.from(vertices),indices:Uint32Array.from(indices)};
  }
  function resetLeaf(leaf,elapsed=0) {
    const h = leaf.seed + leaf.cycle * 1373;
    const d = 1.4 + hash(h+1) * 23;
    leaf.x = path(d) + (h % 2 ? 1 : -1) * (.84 + hash(h+2) * 5.2) + Math.cos(h) * elapsed * .12;
    leaf.z = -d;
    leaf.y = ground(leaf.x,d) + 4.35 + hash(h+3) * 1.29 - elapsed * .51;
    leaf.age = elapsed;
    leaf.life = 4.8 + hash(h+4) * 3.8;
    leaf.turn = hash(h+5) * TAU;
    leaf.spin = .39 + hash(h+6) * .52;
    leaf.tilt = hash(h+8) * TAU;
    leaf.len = .22 + hash(h+9) * .22;
    leaf.vx = .14;
    leaf.vz = .02;
  }
  function createMotion() {
    const leaves = Array.from({length:budgets[2]},(_, i) => {
      const leaf = {seed:3017+i*172,cycle:0,alpha:0};
      resetLeaf(leaf, .55 + hash(156+i*17)*4.2);
      return leaf;
    });
    const visible = [];
    let last=null, time=0, phase=0, gust=null, low=0, mid=0, high=0, sequence=0, generation=null;
    const info={time,phase,low,mid,high,count:0,gust};
    function stir(hit, direction, now) {
      if (!hit || !Number.isFinite(now) || gust && now-gust.when<210) return false;
      gust={x:hit.x,z:hit.z,dx:clamp(direction,-1,1),when:now,age:0,power:1,sequence:++sequence};
      return true;
    }
    function step(input) {
      const now=input.now, first=last===null, dt=first?0:clamp((now-last)/1000,0,.05);
      last=now;
      const {features,reduced}=input;
      const response=features?.playing&&!reduced;
      const follow=(v,next,tau) => mix(v,next,1-Math.exp(-dt/tau));
      const pace=reduced?0:clamp(input.pace??.68,0,1.8);
      if(reduced)low=mid=high=0;
      if(pace>0){
        if (features?.generation!==generation) {generation=features?.generation;low=mid=high=0;}
        low=follow(low,response?clamp(features.low):0,.37);
        // A broad band average is weak for a quiet instrument or narrow tone.
        const branch=1-Math.exp(-clamp(features?.mid)*2.4);
        const rim=1-Math.exp(-clamp(features?.high)*3.9);
        mid=follow(mid,response?branch:0,.21);
        high=follow(high,response?rim:0,.11);
        time+=dt*pace;
        phase=(phase+dt*pace*(.91+low*.15))%TAU;
      }
      if (gust) {
        if (reduced) gust=null;
        else if (pace>0) {
          gust.age+=dt;
          gust.power=(1-Math.exp(-gust.age*13))*Math.exp(-gust.age*1.52);
          if (gust.age>=2.65) gust=null;
        }
      }
      const count=budgets[clamp(input.effectsQuality??input.quality,0,2)|0]*clamp(input.density,0,1.8)/1.8;
      const speed=clamp(input.speed??1,0,1.8)*pace;
      const elapsed=dt*speed;
      visible.length=0;
      for(let i=0;i<leaves.length;i++) {
        const leaf=leaves[i];
        const target=Number(i<count&&!reduced);
        // The first still frame includes the same seeded leaves as the moving view.
        leaf.alpha=first?target:follow(leaf.alpha,target,.29);
        if (leaf.alpha<.003) continue;
        if(elapsed>0){
          const crosswind=Math.sin(leaf.z*.43+time*.5+leaf.seed)*.13;
          const local=gust?Math.exp(-((leaf.x-gust.x)**2+(leaf.z-gust.z)**2)/12)*gust.power*gust.dx:0;
          leaf.vx=follow(leaf.vx,.16+low*.36+crosswind+local*1.12,.28);
          leaf.vz=follow(leaf.vz,Math.sin(leaf.tilt+time*.84)*.17+mid*.09,.37);
          leaf.x+=leaf.vx*elapsed;
          leaf.z+=leaf.vz*elapsed;
          leaf.y-=(.42+.09*Math.cos(leaf.turn)+hash(leaf.seed+13)*.16)*elapsed;
          leaf.age+=elapsed;
          leaf.turn+=elapsed*leaf.spin;
          leaf.tilt+=elapsed*(.53+crosswind+.78*high);
          if(leaf.age>=leaf.life){leaf.cycle++;resetLeaf(leaf);}
        }
        const floor=ground(leaf.x,-leaf.z);
        const opacity=leaf.alpha*smooth(0,.68,leaf.age)
          *(1-smooth(leaf.life-1.11,leaf.life,leaf.age))*smooth(.02,.27,leaf.y-floor);
        if(opacity>.007){leaf.opacity=opacity;visible.push(leaf);}
      }
      visible.sort((a,b)=>a.z-b.z);
      return Object.assign(info,{time,phase,low,mid,high,count:visible.length,gust});
    }
    return {step,stir,info,visible,suspend(){last=null;gust=null;}};
  }

  const api={view,sun,path,pathWidth,ground,project,pickGround,forest,stones,sprouts,culm,meshJob,createMotion,leafMesh,budgets,hash};
  if (typeof module === 'object' && module.exports) module.exports=api;
  else root.BambooCore=api;
})(typeof window === 'object' ? window : globalThis);
