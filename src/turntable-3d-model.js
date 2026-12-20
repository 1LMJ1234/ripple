/* Original Ripple RP-02 turntable. Metres, Y up. No clock, audio or external assets. */
(function(root,factory){
  'use strict';
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.Turntable3DModel=api;
})(typeof window!=='undefined'?window:globalThis,function(){
  'use strict';
  const SIZE=Object.freeze({width:.44,depth:.34,height:.135,recordRadius:.139,recordX:-.045,recordZ:-.015});
  const ARM=Object.freeze({start:-.015,end:-.35,park:.43,pivotX:.151,pivotY:.112,pivotZ:-.112});
  const clamp=(value,lo=0,hi=1)=>Math.min(hi,Math.max(lo,Number.isFinite(Number(value))?Number(value):lo));
  function build(THREE,options){
    if(!THREE||!THREE.Group||!THREE.ExtrudeGeometry)throw new TypeError('Turntable3DModel.build requires Three.js');
    options=options||{};
    const group=new THREE.Group();group.name='Ripple RP-02 · editable turntable';
    group.userData={product:'Ripple RP-02',units:'metres',dimensions:[SIZE.width,SIZE.height,SIZE.depth],originalProceduralModel:true};
    const geometries=new Set(),materials={},textures=new Set(),controls=[];
    let disposed=false,theme='light',progress=0,lift=0;
    const geometry=g=>(geometries.add(g),g);
    function material(name,params,physical){
      const value=physical?new THREE.MeshPhysicalMaterial(params):new THREE.MeshStandardMaterial(params);
      value.name=name;materials[name]=value;return value;
    }
    const ivory=material('body',{color:0xe7e0cf,metalness:.48,roughness:.29},true);
    ivory.clearcoat=.45;ivory.clearcoatRoughness=.28;
    const side=material('wood',{color:0x503c2d,metalness:.08,roughness:.43});
    const silver=material('silver',{color:0xc3cdc7,metalness:.94,roughness:.2});
    const satin=material('satin',{color:0xaab0a5,metalness:.82,roughness:.38});
    const dark=material('rubber',{color:0x161e1d,metalness:.05,roughness:.68});
    const black=material('vinyl',{color:0x101918,metalness:.32,roughness:.27});
    const gold=material('accent',{color:0xc0a66c,metalness:.76,roughness:.27});
    const button=material('button',{color:0xe3dfce,metalness:.48,roughness:.28},true);button.clearcoat=.45;
    const ink=material('ink',{color:0x364541,metalness:.42,roughness:.3});
    const light=material('indicator',{color:0xa9d4bc,emissive:0x50916a,emissiveIntensity:.7,metalness:.2,roughness:.34});
    const art=material('recordArt',{color:0xffffff,metalness:.12,roughness:.42},true);art.clearcoat=.24;
    // The printed label turns, while the grazing highlight on the lacquer follows
    // the light in world space. Fade the fine concentric lines at grazing angles.
    const polish={value:0};
    art.onBeforeCompile=shader=>{
      shader.uniforms.waxLevel=polish;
      shader.vertexShader='varying vec2 waxRadial;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n waxRadial=(mat3(modelMatrix)*position).xz;');
      shader.fragmentShader='varying vec2 waxRadial; uniform float waxLevel;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float distOnWax = length(waxRadial)/.138;
        float groove=distOnWax*56.;
        float resolved=1.-smoothstep(.15,.7,fwidth(groove));
        float lathe=cos(groove*6.2831853)*resolved;
        float playable=smoothstep(.165,.19,distOnWax);
        vec2 normalRadial = waxRadial/max(.00001,length(waxRadial));
        vec2 shineDirection=normalize(vec2(-.9,.62)+cameraPosition.xz*.63);
        float incidence=abs(dot(normalRadial,shineDirection));
        float gleam=.56*pow(incidence,16.)+.44*pow(incidence,145.);
        outgoingLight*=mix(1.,.848+.13*lathe,playable);
        outgoingLight+=vec3(1.,.94,.78)*gleam*(.115+.13*waxLevel)*playable*(1.+lathe*.6);
        #include <opaque_fragment>`);
    };
    const groove=material('grooves',{color:0xced8cd,metalness:.65,roughness:.37,transparent:true,opacity:.11,depthWrite:false});
    const mesh=(name,g,m,parent=group)=>{
      const object=new THREE.Mesh(geometry(g),m);object.name=name;object.castShadow=true;object.receiveShadow=true;parent.add(object);return object;
    };
    const box=(name,w,h,d,m,parent=group)=>mesh(name,new THREE.BoxGeometry(w,h,d),m,parent);
    const cylinder=(name,r,h,m,parent=group,segments=64)=>mesh(name,new THREE.CylinderGeometry(r,r,h,segments,1),m,parent);
    const ring=(name,r,t,m,parent=group,segments=96)=>{
      const item=mesh(name,new THREE.TorusGeometry(r,t,6,segments),m,parent);item.rotation.x=Math.PI/2;return item;
    };
    function slab(name,w,d,h,r,m,parent=group){
      const s=new THREE.Shape(),x=-w/2,y=-d/2;
      s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
      s.lineTo(x+w,y+d-r);s.quadraticCurveTo(x+w,y+d,x+w-r,y+d);
      s.lineTo(x+r,y+d);s.quadraticCurveTo(x,y+d,x,y+d-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);
      const g=new THREE.ExtrudeGeometry(s,{depth:h-.002,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:.001,bevelThickness:.001,curveSegments:6});
      g.center();g.rotateX(-Math.PI/2);return mesh(name,g,m,parent);
    }
    function texture(name,w,h,pixel){
      const data=new Uint8Array(w*h*4);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const p=pixel(x,y),i=(y*w+x)*4;data[i]=p[0];data[i+1]=p[1];data[i+2]=p[2];data[i+3]=255;
      }
      const t=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);t.name=name;t.colorSpace=THREE.SRGBColorSpace;
      t.wrapS=t.wrapT=THREE.RepeatWrapping;t.needsUpdate=true;textures.add(t);return t;
    }
    side.map=texture('Original walnut grain',256,64,(x,y)=>{
      const grain=Math.sin(x*.13+Math.sin(y*.11)*2.1)*.5+Math.sin(x*.61+y*.018)*.21+Math.sin(x*2.3)*.08;
      const value=grain*17;return [92+value,63+value*.7,40+value*.5];
    });
    art.map=texture('Original Ripple record artwork',256,256,(x,y)=>{
      const nx=(x-128)/128,ny=(y-128)/128,r=Math.hypot(nx,ny),a=Math.atan2(ny,nx);
      const ribbon=Math.sin(a*3+r*8+Math.sin(a*2)*1.5),edge=Math.exp(-Math.pow(r-.53,2)*9);
      return [34+edge*75+(ribbon+1)*24,55+edge*80+(ribbon+1)*20,63+edge*63+(ribbon+1)*11];
    });
    // Remap the board's cut edges continuously across both front corners.
    side.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',
        '#include <uv_vertex>\n vMapUv=vec2(position.y*26.,(position.x+position.z)*.66);');
    };
    ivory.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 localDeck;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n localDeck=position;');
      shader.fragmentShader='varying vec3 localDeck;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 milling = localDeck.xz;
        float dx = 2.75*milling.x + 1.1*milling.y;
        float reflection = .9+.17*exp(-pow(abs(dx+.22)*3.,2.))-.14*smoothstep(.1,.6,dx);
        float fine = milling.y*2270.+milling.x*1.4;
        float brushing = sin(fine)*.06*(1.-smoothstep(1.,4.,fwidth(fine)));
        float shadow = smoothstep(.135,.16,length(milling-vec2(-.045,-.015)));
        outgoingLight *= (reflection+brushing)*mix(.4,1.,shadow);
        #include <opaque_fragment>`);
    };
    const plinth=slab('Walnut chassis / removable lower plinth',.436,.336,.016,.018,side);plinth.position.y=.022;
    const body=slab('Bead blasted aluminium / rounded deck',.44,.34,.036,.018,ivory);body.position.y=.045;
    const underlay=slab('Rubber isolation seam',.433,.333,.002,.016,dark);underlay.position.y=.029;
    const fascia=slab('Front control inset',.398,.031,.0018,.009,satin);fascia.position.set(0,.064,.145);
    for(const x of [-.174,.174])for(const z of [-.127,.127]){
      const foot=cylinder('Isolation foot '+(x<0?'L':'R')+(z<0?' rear':' front'),.020,.012,dark,group,32);foot.position.set(x,.008,z);
      const collar=cylinder('Machined foot collar',.018,.004,satin,group,32);collar.position.set(x,.015,z);
      const pad=cylinder('Soft foot contact',.016,.002,dark,group,32);pad.position.set(x,.001,z);
    }
    for(const x of [-.203,.203])for(const z of [-.153,.153]){
      const screw=cylinder('Countersunk deck fastener',.0026,.0008,satin,group,16);screw.position.set(x,.0638,z);
      const slot=box('Fastener slot',.0024,.0003,.0005,dark);slot.position.set(x,.0643,z);slot.rotation.y=.3;
    }
    const well=cylinder('Recessed platter well',.148,.004,dark);well.position.set(SIZE.recordX,.064,SIZE.recordZ);
    const bearing=cylinder('Turned aluminium platter',.145,.012,silver);bearing.position.set(SIZE.recordX,.073,SIZE.recordZ);
    for(let i=0;i<4;i++){
      const rim=ring('Platter lathe line '+(i+1),.1442,.00035,i%2?satin:silver);
      rim.position.set(SIZE.recordX,.069+i*.0026,SIZE.recordZ);
    }
    const ticks=mesh('Stroboscopic rim / 80 calibrated facets',new THREE.CylinderGeometry(.1452,.1452,.002,80,1,true),satin);
    ticks.position.set(SIZE.recordX,.0748,SIZE.recordZ);
    const mat=cylinder('Damped rubber platter mat',.1408,.003,dark);mat.position.set(SIZE.recordX,.0805,SIZE.recordZ);
    const record=new THREE.Group();record.name='Record / rotating full cover vinyl';record.position.set(SIZE.recordX,.083,SIZE.recordZ);group.add(record);
    cylinder('Vinyl pressing / physical edge',SIZE.recordRadius,.0028,black,record,128);
    const face=mesh('Full face album artwork',new THREE.CircleGeometry(SIZE.recordRadius-.001,128),art,record);face.rotation.x=-Math.PI/2;face.position.y=.0015;
    for(const radius of [.1365,.133,.128,.118,.105,.088,.068,.048]){
      const line=ring('Record microgroove '+radius,radius,.00011,groove,record,128);line.position.y=.0017;
    }
    const labelRing=ring('Centre label foil ring',.024,.0004,gold,record);labelRing.position.y=.0019;
    const label=cylinder('Centre spindle collar',.0044,.002,silver,record,32);label.position.y=.002;
    const pin=cylinder('Stainless steel spindle',.0018,.014,silver,record,24);pin.position.y=.007;
    const pinTop=mesh('Spindle rounded crown',new THREE.SphereGeometry(.0018,16,8),silver,record);pinTop.scale.y=.4;pinTop.position.y=.014;
    const pivotBase=cylinder('Tonearm isolated bearing base',.020,.006,satin);pivotBase.position.set(ARM.pivotX,.067,ARM.pivotZ);
    const pivotPost=cylinder('Tonearm bearing pillar',.011,.037,silver);pivotPost.position.set(ARM.pivotX,.087,ARM.pivotZ);
    const pivotRing=ring('Tonearm bearing gold trim',.016,.001,gold);pivotRing.position.set(ARM.pivotX,.071,ARM.pivotZ);
    const armPivot=new THREE.Group();armPivot.name='Tonearm pivot / needle arc';armPivot.position.set(ARM.pivotX,ARM.pivotY,ARM.pivotZ);group.add(armPivot);
    const arm=new THREE.Group();arm.name='Articulated tonearm / lift and cue';armPivot.add(arm);
    const gimbal=mesh('Gimbal bearing hoop',new THREE.TorusGeometry(.012,.0023,8,40),silver,arm);gimbal.position.y=-.006;
    const pivotCap=cylinder('Gimbal pivot cap',.006,.006,gold,arm,32);pivotCap.position.y=-.003;
    const tubePoints=[new THREE.Vector3(.010,0,-.017),new THREE.Vector3(0,0,0),new THREE.Vector3(-.026,-.001,.050),new THREE.Vector3(-.071,-.005,.128),new THREE.Vector3(-.102,-.009,.178)];
    const path=new THREE.CatmullRomCurve3(tubePoints);
    mesh('Polished S tonearm / continuous tube',new THREE.TubeGeometry(path,40,.0027,10,false),silver,arm);
    const wirePath=new THREE.CatmullRomCurve3(tubePoints.map(p=>new THREE.Vector3(p.x+.001,p.y-.002,p.z)));
    mesh('Tonearm signal wire',new THREE.TubeGeometry(wirePath,32,.00048,6,false),dark,arm);
    const weight=cylinder('Counterweight',.010,.020,satin,arm,48);weight.rotation.x=Math.PI/2;weight.position.set(.014,0,-.030);
    for(const z of [-.038,-.033,-.028,-.023]){const band=ring('Counterweight calibration groove',.0102,.00025,dark,arm,32);band.rotation.x=0;band.position.set(.014,0,z);}
    const shell=slab('Cartridge headshell',.013,.026,.003,.002,satin,arm);shell.position.set(-.102,-.011,.174);shell.rotation.y=-.54;
    const cartridge=slab('Moving magnet cartridge',.009,.016,.009,.0018,dark,arm);cartridge.position.set(-.102,-.017,.177);cartridge.rotation.y=-.54;
    const cartridgeFace=box('Cartridge brass face',.008,.003,.005,gold,arm);cartridgeFace.position.set(-.102,-.020,.181);cartridgeFace.rotation.y=-.54;
    mesh('Cartridge cantilever',new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(-.102,-.021,.174),new THREE.Vector3(-.102,-.025,.178)),1,.00035,6,false),silver,arm);
    const needle=mesh('Diamond stylus / groove contact',new THREE.ConeGeometry(.0008,.004,8),silver,arm);needle.rotation.x=Math.PI;needle.position.set(-.102,-.0255,.178);
    const finger=box('Headshell finger lift',.002,.0018,.018,silver,arm);finger.position.set(-.092,-.008,.175);finger.rotation.y=-.54;
    const cueBase=cylinder('Cue lever base',.005,.006,satin);cueBase.position.set(.175,.067,-.071);
    const cue=box('Cue lever handle',.003,.003,.022,silver);cue.position.set(.175,.079,-.071);cue.rotation.x=-.4;
    const restPost=cylinder('Tonearm resting cradle pillar',.003,.026,silver);restPost.position.set(.190,.077,.071);
    const restFork=box('Tonearm resting cradle',.012,.003,.005,dark);restFork.position.set(.190,.091,.071);
    function hit(object,action){object.userData.action=action;controls.push(object);return object;}
    // A transparent physical envelope makes the narrow arm reliably draggable.
    const hitMaterial=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,color:0xffffff});hitMaterial.name='Tonearm interaction envelope';materials.armHit=hitMaterial;
    const armHit=mesh('Tonearm needle drag hit target',new THREE.CapsuleGeometry(.008,.177,4,8),hitMaterial,arm);
    armHit.position.set(-.052,-.008,.087);armHit.rotation.x=Math.PI/2;armHit.rotation.z=.52;armHit.castShadow=armHit.receiveShadow=false;hit(armHit,'tonearm');
    function control(name,x,z,r,action,capMaterial=button){
      const bezel=cylinder(name+' / machined bezel',r+.002,.002,silver,group,48);bezel.position.set(x,.065,z);
      const cap=cylinder(name,r,.003,capMaterial,group,48);cap.position.set(x,.067,z);hit(cap,action);return cap;
    }
    const power=control('Power / start stop',-.184,.129,.013,'power');
    const powerRing=ring('Power ring glyph',.005,.00055,ink);powerRing.position.set(power.position.x,.069,power.position.z);
    const powerStem=box('Power glyph stem',.001,.0007,.005,ink);powerStem.position.set(power.position.x,.0696,power.position.z-.004);
    const status=cylinder('Power status / warm LED',.0016,.0005,light,group,16);status.position.set(-.160,.0643,.129);
    const prev=control('Previous track',-.129,.145,.0087,'previous');
    const play=control('Play pause',-.101,.145,.011,'play');
    const next=control('Next track',-.073,.145,.0087,'next');
    function triangle(name,parent,x,z,scale,flipped){
      const shape=new THREE.Shape();shape.moveTo(-scale/2,-scale*.65);shape.lineTo(scale*.65,0);shape.lineTo(-scale/2,scale*.65);shape.closePath();
      const icon=mesh(name,new THREE.ShapeGeometry(shape),ink,parent);icon.rotation.x=-Math.PI/2;if(flipped)icon.rotation.z=Math.PI;icon.position.set(x,.069,z);return icon;
    }
    triangle('Play glyph',group,play.position.x,play.position.z,.006,false);
    triangle('Previous glyph',group,prev.position.x+.0006,prev.position.z,.0048,true);
    triangle('Next glyph',group,next.position.x-.0006,next.position.z,.0048,false);
    for(const [name,x] of [['Previous stop glyph',prev.position.x-.003],['Next stop glyph',next.position.x+.003]]){const stem=box(name,.0008,.0006,.006,ink);stem.position.set(x,.0695,.145);}
    const speedPlate=slab('Speed selector inset',.043,.015,.0015,.003,dark);speedPlate.position.set(.135,.064,.137);
    const speedKey=slab('33 / 45 speed selector',.020,.012,.002,.002,button);speedKey.position.set(.126,.066,.137);
    const speedDot=cylinder('33 speed indicator',.0012,.0006,gold,group,12);speedDot.position.set(.126,.0675,.137);
    const knob=control('Master volume / knurled knob',.187,.087,.016,'volume',satin);knob.position.y=.069;
    const knobCap=cylinder('Volume knob top',.014,.001,button,group,48);knobCap.position.set(.187,.071,.087);hit(knobCap,'volume');
    const knobLine=box('Volume index',.0012,.0005,.007,ink);knobLine.position.set(.187,.0718,.078);
    for(let i=0;i<28;i++){
      const a=i*Math.PI*2/28,notch=box('Volume knurl '+(i+1),.0006,.0035,.0012,silver);
      notch.position.set(.187+Math.sin(a)*.0157,.069,.087+Math.cos(a)*.0157);notch.rotation.y=a;
    }
    // Twelve lamps share one draw call. The volume index follows the physical
    // control rather than pointing straight ahead at every volume.
    const meterBed=slab('Recessed frequency display',.133,.020,.0015,.003,dark);
    meterBed.position.set(.022,.0658,.145);
    const lampMaterial=new THREE.MeshBasicMaterial({toneMapped:false});
    materials.meter=lampMaterial;
    const lamps=new THREE.InstancedMesh(geometry(new THREE.BoxGeometry(.0066,.0005,.014)),lampMaterial,12);
    lamps.frustumCulled=false;lamps.name='Twelve-band illuminated scale';group.add(lamps);
    lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const lampMatrix=new THREE.Matrix4(),lampColor=new THREE.Color(),under=new THREE.Color(0xffcd80);
    const underglow=material('uplight',{color:0x3f3531,emissive:0xfdb965,emissiveIntensity:.36,metalness:.45,roughness:.3});
    const trim=slab('Light seam / recessed brass',.4404,.3404,.0022,.018,underglow);
    trim.position.y=.0272;
    function setMeters(levels,volume){
      const heat=clamp(levels?.warm),shimmer=clamp(levels?.cool),bands=levels?.bands;
      polish.value=shimmer;
      underglow.emissiveIntensity=.06+heat*.94;
      light.emissiveIntensity=.52+heat*2.4;
      for(let i=0;i<12;i++){
        const a=clamp(bands?.[i]),v=.07+.93*a;
        lampMatrix.makeScale(1,1,v).setPosition(-.033+i*.010,.06694,.152-v*.007);
        lamps.setMatrixAt(i,lampMatrix);
        lampColor.set(i<7?0x91f4d4:0xffd186).lerp(under,a*.35).multiplyScalar(.34+.66*a);
        lamps.setColorAt(i,lampColor);
      }
      lamps.instanceColor.needsUpdate=lamps.instanceMatrix.needsUpdate=true;
      const theta=(clamp(volume,0,100)/100-.5)*4.71;
      knobLine.rotation.y=-theta;knobLine.position.set(.187+Math.sin(theta)*.009,.0718,.087-Math.cos(theta)*.009);
    }
    setMeters(null,50);
    // The three machined bars are Ripple's mark, modelled rather than painted.
    for(let i=0;i<3;i++){
      const brand=slab('Ripple engraved mark '+(i+1),.0028,[.014,.023,.017][i],.0004,.001,ink);
      brand.position.set(.133+i*.006,.0636,.045);
    }
    const badge=slab('RP-02 brass identification plate',.037,.007,.0005,.001,gold);badge.position.set(.147,.0638,.065);
    for(let i=0;i<5;i++){const cut=box('Identification plate engraving '+i,.002+.002*(i%2),.0002,.0006,ink);cut.position.set(.135+i*.005,.0642,.065);}
    // RCA connections and ground terminal are part of the editable back panel.
    for(const [index,x] of [[0,.113],[1,.138]]){
      const socket=cylinder(index?'Right RCA socket':'Left RCA socket',.004,.009,gold,group,24);socket.rotation.x=Math.PI/2;socket.position.set(x,.039,-.173);
      const insulator=cylinder(index?'Right RCA insulator':'Left RCA insulator',.0026,.0095,index?gold:ivory,group,20);insulator.rotation.x=Math.PI/2;insulator.position.copy(socket.position);
    }
    const ground=cylinder('Ground terminal',.0027,.007,satin,group,20);ground.rotation.x=Math.PI/2;ground.position.set(.168,.039,-.172);
    function setTheme(value){
      theme=value==='dark'?'dark':'light';const night=theme==='dark';
      ivory.color.set(night?0x233030:0xd5c5ac);ivory.metalness=night?.64:.48;ivory.roughness=night?.31:.29;
      button.color.set(night?0x3e5049:0xe3dfce);ink.color.set(night?0xd5d5ba:0x364541);
      satin.color.set(night?0x758c80:0xaab0a5);silver.color.set(night?0xbac5c6:0xc3cdc7);gold.color.set(night?0xc9ab6c:0xc0a66c);
      side.color.set(night?0xbd9679:0xf9d6a5);return theme;
    }
    function setProgress(value){progress=clamp(value);armPivot.rotation.y=ARM.start+(ARM.end-ARM.start)*progress;return progress;}
    function setArmLift(value){lift=clamp(value);arm.position.y=lift*.018;arm.rotation.z=lift*-.035;return lift;}
    function setArmAngle(value){const angle=Number(value);if(Number.isFinite(angle))armPivot.rotation.y=Math.min(.65,Math.max(-.55,angle));return armPivot.rotation.y;}
    function needlePosition(value){
      const angle=ARM.start+(ARM.end-ARM.start)*clamp(value),c=Math.cos(angle),s=Math.sin(angle);
      // Groove position ignores the temporary cue lift, so ray-plane dragging
      // is stable while the visible headshell lifts above the record.
      return new THREE.Vector3(ARM.pivotX-.102*c+.178*s,ARM.pivotY-.0275,ARM.pivotZ+.102*s+.178*c);
    }
    function progressForPoint(x,z){
      x=Number(x);z=Number(z);if(!Number.isFinite(x)||!Number.isFinite(z))return 0;
      const dx=x-ARM.pivotX,dz=z-ARM.pivotZ;if(Math.hypot(dx,dz)<1e-7)return progress;
      let angle=Math.atan2(dx,dz)-Math.atan2(-.102,.178);
      while(angle>Math.PI)angle-=Math.PI*2;while(angle< -Math.PI)angle+=Math.PI*2;
      return clamp((angle-ARM.start)/(ARM.end-ARM.start));
    }
    function inspect(){
      let meshes=0,vertices=0,triangles=0;group.traverse(object=>{
        if(!object.isMesh)return;meshes++;const g=object.geometry;vertices+=g.attributes.position.count;triangles+=(g.index?g.index.count:g.attributes.position.count)/3;
      });
      return {disposed,theme,progress,lift,meshes,vertices,triangles,geometries:geometries.size,materials:Object.keys(materials).length,ownedTextures:textures.size,controls:controls.map(item=>item.userData.action),armAngle:armPivot.rotation.y};
    }
    function dispose(){
      if(disposed)return;disposed=true;lamps.dispose();for(const g of geometries)g.dispose();for(const m of Object.values(materials))m.dispose();for(const t of textures)t.dispose();
      group.removeFromParent();group.clear();controls.length=0;
    }
    setTheme(options.theme);setProgress(0);setArmLift(0);group.updateMatrixWorld(true);
    return {group,record,recordFace:face,recordCenter:Object.freeze({x:SIZE.recordX,y:.083,z:SIZE.recordZ}),recordRadius:SIZE.recordRadius,recordSurfaceY:.0845,
      arm,armPivot,controls,materials,setMeters,setTheme,setProgress,setArmLift,setArmAngle,needlePosition,progressForPoint,dispose,inspect};
  }
  return Object.freeze({build,SIZE,ARM});
});
