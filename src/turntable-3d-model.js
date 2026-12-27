/* Original Ripple RP-02 turntable. Metres, Y up. No clock, audio or external assets. */
(function(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./record-geometry'):root.RecordGeometry);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.Turntable3DModel=api;
})(typeof window!=='undefined'?window:globalThis,function(guide){
  'use strict';
  const {deck,axis}=guide;
  const SIZE=Object.freeze({width:.44,depth:.34,height:.135,recordRadius:deck.recordRadius,
    labelRadius:.047,recordX:deck.recordX,recordZ:deck.recordZ});
  const ARM=Object.freeze({start:guide.yaw(0),end:guide.yaw(1),park:deck.park,
    pivotX:axis.x,pivotY:deck.pivotY,pivotZ:axis.z});
  const clamp=(value,lo=0,hi=1)=>Math.min(hi,Math.max(lo,Number.isFinite(Number(value))?Number(value):lo));
  function build(THREE,options){
    if(!THREE||!THREE.Group||!THREE.ExtrudeGeometry)throw new TypeError('Turntable3DModel.build requires Three.js');
    options=options||{};
    const group=new THREE.Group();group.name='Ripple RP-02 · editable turntable';
    group.userData={product:'Ripple RP-02',units:'metres',dimensions:[SIZE.width,SIZE.height,SIZE.depth],originalProceduralModel:true};
    const geometries=new Set(),materials={},textures=new Set(),controls=[];
    let disposed=false,theme='light',progress=0,lift=0,requestedLift=0;
    const geometry=g=>(geometries.add(g),g);
    function material(name,params,physical){
      const value=physical?new THREE.MeshPhysicalMaterial(params):new THREE.MeshStandardMaterial(params);
      value.name=name;materials[name]=value;return value;
    }
    const graphite=material('body',{color:0x35363a,metalness:.5,roughness:.68});
    const side=material('chassis',{color:0x202125,metalness:.46,roughness:.61});
    const silver=material('silver',{color:0xcacccd,metalness:.91,roughness:.23});
    const satin=material('satin',{color:0x99999b,metalness:.82,roughness:.36});
    const dark=material('rubber',{color:0x101013,metalness:.045,roughness:.74});
    const black=material('vinyl',{color:0x101015,metalness:.21,roughness:.24});
    const gold=material('accent',{color:0xd0aa79,metalness:.57,roughness:.26});
    const button=material('button',{color:0x37373a,metalness:.57,roughness:.39});
    const ink=material('ink',{color:0xdbd9d3,metalness:.22,roughness:.4});
    const recess=material('machined steel',{color:0x202025,metalness:.14,roughness:.71});
    const light=material('indicator',{color:0xfb2108,emissive:0xff1601,emissiveIntensity:1.1,metalness:.1,roughness:.6});
    const art=material('recordArt',{color:0xffffff,metalness:.035,roughness:.64});
    const strobe=material('strobe',{color:0x2b2b2f,metalness:.73,roughness:.42});
    // Broad strip-light reflections break up a small chrome tube even when
    // the room probe is downsampled. Normals stay in the camera's frame.
    silver.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 stripReflection=reflect(-normalize(vViewPosition),normal);
        float stripAxis=dot(stripReflection,normalize(vec3(.36,.82,.27)));
        float ceiling=smoothstep(.62,.84,stripAxis);
        float lowLine=1.-smoothstep(.025,.23,abs(stripAxis+.32));
        outgoingLight=outgoingLight*.54+vec3(.9,.94,1.)*(ceiling*.26+lowLine*.14);
        #include <opaque_fragment>`);
    };
    // A brushed rim reads as a curved surface even in the dim side view.
    satin.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 r=reflect(-normalize(vViewPosition),normal);
        float line=dot(r,vec3(.972,.08,.22));
        float windowBand=.018+.26*smoothstep(-.64,-.54,line)*(1.-smoothstep(-.5,-.19,line));
        windowBand+=.12*(1.-smoothstep(.04,.37,abs(line-.6)));
        float vertical=smoothstep(.02,.44,abs(normal.x)+abs(normal.z))*(1.-smoothstep(.68,.92,abs(normal.y)));
        outgoingLight=mix(outgoingLight*.67,outgoingLight*(.12+.15*windowBand)+vec3(1.,.977,.958)*windowBand,vertical);
        #include <opaque_fragment>`);
    };
    // Strobe dots are continuous in cylindrical UV space. A single sloped
    // skirt replaces hundreds of tiny models and filters at grazing angles.
    const platterAngle={value:0};
    strobe.onBeforeCompile=shader=>{
      shader.uniforms.platterAngle=platterAngle;
      shader.vertexShader='varying vec2 skirtUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n skirtUV=uv;');
      shader.fragmentShader='varying vec2 skirtUV; uniform float platterAngle;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 p=vec2((skirtUV.x+platterAngle)*168.,skirtUV.y*3.);
        float footprint=max(.018,fwidth(p.x)*.29+fwidth(p.y)*.24);
        p.x+=mod(floor(p.y),2.)*.5;
        vec2 local=(fract(p)-.5)*vec2(1.52,1.);
        float d=length(local);
        float dots=1.-smoothstep(.284-footprint,.284+footprint,d);
        dots=mix(dots,.17,smoothstep(.36,.62,footprint));
        outgoingLight=outgoingLight*.41+vec3(.86,.84,.83)*dots*(.54-local.y*.93);
        #include <opaque_fragment>`);
    };
    // The label moves with the pressing. A radial lacquer response keeps
    // reflected light still while the grooves rotate underneath it.
    const polish={value:0},blackPressing={value:1};
    const cartridge={value:new THREE.Vector4()},contact={value:0};
    art.onBeforeCompile=shader=>{
      shader.uniforms.cartridge=cartridge;shader.uniforms.contact=contact;
      shader.uniforms.waxLevel=polish;
      shader.uniforms.blackPressing=blackPressing;
      const labelMap=THREE.ShaderChunk.map_fragment.replace(/\bvMapUv\b/g,
        '(vec2(.5)+(vMapUv-.5)*mix(1.,2.94,blackPressing))');
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',labelMap);
      shader.vertexShader='varying vec2 waxRadial;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n waxRadial=(mat3(modelMatrix)*position).xz;');
      shader.fragmentShader='varying vec2 waxRadial; uniform float waxLevel; uniform float blackPressing; uniform vec4 cartridge; uniform float contact;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        float distOnWax=length(waxRadial)/.138;
        float playable=smoothstep(.335,.344,distOnWax);
        float lathe=distOnWax*112.;
        float fidelity=1.-smoothstep(.37,.87,fwidth(lathe));
        float groove=cos(lathe*6.2831853)*fidelity;
        float leadIn=smoothstep(.955,.976,distOnWax);
        float banded=1.-smoothstep(.002,.028,abs(fract(distOnWax*5.3+.08)-.5));
        float musicBand=1.-.42*banded-.22*leadIn;
        vec3 lacquer=vec3(.015,.0151,.018)*musicBand*(1.+.25*groove);
        vec2 radial=waxRadial/max(.00001,length(waxRadial));
        vec2 shine=normalize(vec2(-.77,.76)+cameraPosition.xz*.41);
        float incidence=abs(dot(radial,shine));
        float mainLobe=.5*pow(incidence,10.)+.31*pow(incidence,39.)+.19*pow(incidence,120.);
        float fillLobe=.39*pow(abs(radial.x*shine.y-radial.y*shine.x),28.);
        float intensity=.88+sin(distOnWax*44.1)*.09+.12*groove;
        vec3 sheen=vec3(1.,.965,.942)*(mainLobe+fillLobe)*intensity*(.11+.037*waxLevel);
        float ambient=clamp(dot(outgoingLight,vec3(.24,.48,.28))+.8,.8,1.06);
        vec3 pressed=outgoingLight*mix(1.,.87+.09*groove,playable);
        outgoingLight=mix(pressed,lacquer,blackPressing*playable)+sheen*ambient*playable*(.3+.7*musicBand);
        // The lacquer picks up the headshell and its gold guard. Recede
        // smoothly as the arm lifts, without a detached screen-space halo.
        vec2 offset=waxRadial-cartridge.xy;
        vec2 nearby=vec2(dot(offset,vec2(cartridge.w,-cartridge.z)),dot(offset,cartridge.zw));
        vec2 printMask=(nearby+vec2(-.003,.004))*vec2(93.,67.);
        float softShadow=exp(-dot(printMask,printMask)*.86);
        float pinShadow=exp(-dot(offset,offset)*194300.);
        vec2 goldMask=(nearby-vec2(0.,.002))*vec2(266.,355.);
        float guard=exp(-dot(goldMask,goldMask));
        outgoingLight*=1.-(.48*softShadow+.34*pinShadow)*contact;
        outgoingLight+=vec3(.094,.058,.021)*guard*contact;
        #include <opaque_fragment>`);
    };
    const mesh=(name,g,m,parent=group)=>{
      const object=new THREE.Mesh(geometry(g),m);object.name=name;object.castShadow=true;object.receiveShadow=true;parent.add(object);return object;
    };
    const box=(name,w,h,d,m,parent=group)=>mesh(name,new THREE.BoxGeometry(w,h,d),m,parent);
    const cylinder=(name,r,h,m,parent=group,segments=64)=>mesh(name,new THREE.CylinderGeometry(r,r,h,segments,1),m,parent);
    const ring=(name,r,t,m,parent=group,segments=96)=>{
      const item=mesh(name,new THREE.TorusGeometry(r,t,6,segments),m,parent);item.rotation.x=Math.PI/2;return item;
    };
    function slab(name,w,d,h,r,m,parent=group){
      // Thin inserts get a proportionate bevel and a strictly positive core.
      const bevel=Math.min(.0011,h*.27,w*.14,d*.14,r*.53);
      w-=2*bevel;d-=2*bevel;
      r=Math.min(r-bevel,Math.min(w,d)*.5);
      const s=new THREE.Shape(),x=-w/2,y=-d/2;
      s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
      s.lineTo(x+w,y+d-r);s.quadraticCurveTo(x+w,y+d,x+w-r,y+d);
      s.lineTo(x+r,y+d);s.quadraticCurveTo(x,y+d,x,y+d-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);
      const g=new THREE.ExtrudeGeometry(s,{depth:h-2*bevel,bevelEnabled:true,bevelSegments:3,steps:1,bevelSize:bevel,bevelThickness:bevel,curveSegments:5});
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
    const coating=texture('Graphite bead-blast',256,256,(x,y)=>{
      const n=Math.sin(x*381.64+y*89.21)*10217.5;
      const grey=199+53*(n-Math.floor(n));
      return [grey,grey,grey];
    });
    coating.generateMipmaps=true;
    coating.minFilter=THREE.LinearMipmapLinearFilter;
    coating.magFilter=THREE.LinearFilter;
    coating.repeat.set(7,7);
    graphite.map=side.map=coating;
    art.map=texture('Original Ripple record artwork',256,256,(x,y)=>{
      const nx=(x-128)/128,ny=(y-128)/128,r=Math.hypot(nx,ny),a=Math.atan2(ny,nx);
      const ribbon=Math.sin(a*3+r*8+Math.sin(a*2)*1.5),edge=Math.exp(-Math.pow(r-.53,2)*9);
      return [34+edge*75+(ribbon+1)*24,55+edge*80+(ribbon+1)*20,63+edge*63+(ribbon+1)*20];
    });
    graphite.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 localDeck;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n localDeck=position;');
      shader.fragmentShader='varying vec3 localDeck;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec2 top=localDeck.xz;
        float platterShade=smoothstep(.145,.164,length(top-vec2(-.038,.004)));
        float postShade=smoothstep(.016,.037,length(top-vec2(.141,-.123)));
        float ao=mix(.21,1.,platterShade*postShade);
        float skylight=.88+.17*exp(-pow(abs(dot(top,vec2(4.1,-1.45))+.44),2.));
        outgoingLight *= ao*skylight;
        #include <opaque_fragment>`);
    };
    function at(part,x,y,z){part.position.set(x,y,z);return part;}
    function rotate(part,angle){part.rotation.x=angle;return part;}
    function shaft(name,r,h,m,parent,x,y,z,segments=40){
      return rotate(at(cylinder(name,r,h,m,parent,segments),x,y,z),Math.PI/2);
    }
    function rod(name,points,r,m,parent=group,steps=26,sides=12){
      const line=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
      return mesh(name,new THREE.TubeGeometry(line,steps,r,sides,false),m,parent);
    }
    const x0=SIZE.recordX,z0=SIZE.recordZ;
    at(slab('Graphite chassis / removable lower plinth',.432,.332,.007,.011,dark),0,.0215,0);
    at(slab('Damped graphite cabinet',.44,.34,.036,.011,side),0,.043,0);
    at(slab('Milled bevel / edge reveal',.439,.339,.0007,.011,satin),0,.06135,0);
    at(slab('Bead blasted graphite deck',.4385,.3385,.0013,.011,graphite),0,.06235,0);
    for(const x of [-.175,.175])for(const z of [-.143,.143]){
      at(cylinder('Soft foot contact',.0255,.002,dark,group,36),x,.001,z);
      at(cylinder('Machined foot collar',.027,.013,satin,group,48),x,.0085,z);
      at(cylinder('Isolation cushion',.023,.003,dark,group,36),x,.0165,z);
      at(ring('Foot turning line',.027,.00024,button,group,48),x,.0125,z);
    }
    for(const x of [-.205,.205])for(const z of [-.155,.155]){
      at(cylinder('Countersunk deck fastener',.00245,.00046,button,group,16),x,.06318,z);
      at(box('Fastener slot',.0026,.00018,.0005,dark),x,.06342,z).rotation.y=.45;
    }
    // The axle and mat belong to the bearing. The removable record has a
    // real hole, so the spindle stays at its axis during a record change.
    const bearing=new THREE.Group();bearing.name='Direct drive bearing';at(bearing,x0,0,z0);group.add(bearing);
    at(cylinder('Platter damping well',.149,.0025,dark,bearing,128),0,.06425,0);
    at(cylinder('Turned aluminium platter',.1429,.013,satin,bearing,128),0,.072,0);
    at(ring('Polished lower platter rim',.1486,.00062,silver,bearing,144),0,.067,0);
    at(mesh('Sloped stroboscopic rim',new THREE.CylinderGeometry(.143,.1486,.0118,160,1,true),strobe,bearing),0,.0737,0);
    at(ring('Turned platter lip',.143,.0005,silver,bearing,144),0,.0796,0);
    at(cylinder('Damped rubber platter mat',.142,.0031,dark,bearing,144),0,.08005,0);
    at(ring('Mat stop line',.1408,.00028,button,bearing,128),0,.0815,0);
    at(cylinder('Stainless steel spindle',.00186,.015,silver,bearing,28),0,.0875,0);
    const pinTop=mesh('Spindle rounded crown',new THREE.SphereGeometry(.00186,18,8),silver,bearing);
    pinTop.scale.y=.55;pinTop.position.y=.095;
    const record=new THREE.Group();
    record.name='Record / rotating full cover vinyl';at(record,x0,.083,z0);group.add(record);
    const hole=.00217;
    const wax=new THREE.Shape();wax.absarc(0,0,SIZE.recordRadius-.00045,0,Math.PI*2,false);
    const bore=new THREE.Path();bore.absarc(0,0,hole+.00045,0,Math.PI*2,true);wax.holes.push(bore);
    const pressing=new THREE.ExtrudeGeometry(wax,{depth:.0019,steps:1,bevelSegments:2,bevelSize:.00045,bevelThickness:.00045,curveSegments:80});
    pressing.center();pressing.rotateX(-Math.PI/2);
    mesh('Vinyl pressing / physical edge',pressing,black,record);
    const face=mesh('Full face album artwork',new THREE.RingGeometry(hole,SIZE.recordRadius-.00055,160),art,record);
    face.rotation.x=-Math.PI/2;face.position.y=.0015;
    at(ring('Centre label foil ring',SIZE.labelRadius,.000135,satin,record,96),0,.00156,0);
    at(ring('Pressed label safety lip',.0483,.00016,black,record,96),0,.00154,0);
    at(ring('Centre spindle collar',.0042,.00024,satin,record,36),0,.00161,0);

    // Horizontal yaw is around the bearing axis. Vertical cueing rotates
    // around the transverse pin, never lifting the pivot off its support.
    const base=new THREE.Group();base.name='Tonearm isolated bearing base';
    at(base,ARM.pivotX,0,ARM.pivotZ);group.add(base);
    at(cylinder('Rubber bearing pad',.022,.006,dark,base),0,.066,0);
    at(cylinder('Bearing thrust ring',.020,.007,satin,base),0,.0725,0);
    at(ring('Turned bearing trim',.0195,.00055,silver,base),0,.076,0);
    at(cylinder('Bearing pillar',.012,.023,silver,base),0,.0865,0);
    at(cylinder('Azimuth adjustment collar',.0165,.007,button,base),0,.095,0);
    at(ring('Pillar reference line',.0163,.00035,silver,base),0,.093,0);
    at(box('Antiskate shaft',.028,.0024,.0024,satin,base),.022,.080,0);
    at(cylinder('Anti-skate dial',.0064,.007,dark,base,32),.034,.08,0);
    at(cylinder('Anti-skate dial cap',.0056,.0008,satin,base,28),.034,.0839,0);
    at(box('Anti-skate indicator',.00065,.0002,.003,dark,base),.034,.0844,-.0022);
    const armPivot=new THREE.Group();armPivot.name='Tonearm pivot / needle arc';
    armPivot.position.set(ARM.pivotX,ARM.pivotY,ARM.pivotZ);group.add(armPivot);
    at(slab('Gimbal crosspiece',.029,.020,.005,.004,satin,armPivot),0,-.013,0);
    for(const sign of [-1,1]){
      at(slab('Suspension fork',.005,.021,.024,.002,satin,armPivot),sign*.012,-.002,0);
      const cap=at(cylinder('Gimbal transverse pin',.006,.0027,silver,armPivot,28),sign*.0148,0,0);
      cap.rotation.z=Math.PI/2;
      at(box('Axis trim slot',.00055,.001,.007,dark,armPivot),sign*.0162,0,0).rotation.x=.51;
    }
    const arm=new THREE.Group();arm.name='Articulated tonearm / lift and cue';armPivot.add(arm);
    at(slab('Suspended pivot housing',.018,.023,.020,.004,button,arm),0,0,0);
    at(cylinder('Bearing cap',.006,.0025,silver,arm,32),0,.0106,0);
    at(box('Bearing cap slot',.006,.00022,.00085,dark,arm),0,.01195,0).rotation.y=.46;
    shaft('Counterweight shaft',.0041,.041,silver,arm,0,0,-.027);
    shaft('Counterweight isolator',.0105,.012,dark,arm,0,0,-.018);
    shaft('Counterweight',.0136,.021,satin,arm,0,0,-.034);
    shaft('Counterweight engraved band',.014,.004,button,arm,0,0,-.0265);
    shaft('Counterweight end cap',.012,.001,silver,arm,0,0,-.0448);
    for(let i=0;i<6;i++)rotate(at(ring('Counterweight calibration groove',.01366,.00022,i%2?button:silver,arm,48),0,0,-.043+i*.0027),0);
    shaft('Tonearm ferrule',.00535,.009,silver,arm,0,0,.015);
    const length=deck.length,headAngle=-.31,tipY=deck.surface-ARM.pivotY;
    const clampX=-Math.sin(headAngle)*.023,clampZ=length-Math.cos(headAngle)*.023;
    const curve=[
      [0,0,.012],[0,-.001,.048],[.005,-.002,.087],[.017,-.0038,.127],
      [.015,-.0054,.155],[clampX,-.007,clampZ]
    ];
    rod('Polished S tonearm / continuous tube',curve,.00362,silver,arm,48,20);
    const head=at(new THREE.Group(),0,0,length);head.name='Removable cartridge';head.rotation.y=headAngle;arm.add(head);
    shaft('Bayonet socket',.0046,.013,satin,head,0,-.007,-.0215);
    for(const z of [-.026,-.024,-.019])rotate(at(ring('Socket locking ring',.0045,.00046,silver,head,32),0,-.007,z),0);
    at(slab('Cartridge headshell',.015,.027,.0032,.0028,button,head),0,-.0088,-.0067);
    for(const dx of [-.0038,.0038]){
      at(slab('Countersunk alignment groove',.0033,.013,.00024,.001,dark,head),dx,-.00715,-.005);
      at(cylinder('Headshell fixing screw',.00142,.0007,silver,head,16),dx,-.0068,-.0024);
      at(box('Headshell fixing slot',.00175,.00014,.00038,dark,head),dx,-.0064,-.0024).rotation.y=.52;
    }
    at(slab('Moving magnet cartridge',.012,.0175,.009,.0018,dark,head),0,-.0148,-.0037);
    at(slab('Replaceable brass stylus guard',.010,.0073,.0052,.001,gold,head),0,-.02165,.0016);
    for(const sign of [-1,1]){
      at(slab('Cartridge side plate',.0004,.014,.0047,.0004,button,head),sign*.0062,-.015,-.0033);
      for(const dz of [-.0067,-.0029,.0009]){
        const port=at(cylinder('Cartridge port',.00098,.0004,dark,head,12),sign*.00647,-.015,dz);
        port.rotation.z=Math.PI/2;
      }
    }
    shaft('Brass guard bore',.00091,.00048,button,head,0,-.0215,.00525,16);
    at(box('Stylus channel',.003,.0011,.004,dark,head),0,-.02445,-.0015);
    rod('Cartridge cantilever',[[0,-.020,-.006],[0,-.024,-.0042],[0,tipY+.0018,0]],.00043,silver,head,6,8);
    const needle=at(mesh('Diamond stylus / groove contact',new THREE.ConeGeometry(.00075,.004,10),silver,head),0,tipY+.002,0);
    needle.rotation.x=Math.PI;
    rod('Headshell finger lift',[[.006,-.0086,-.012],[.014,-.0062,-.012],[.016,-.0043,-.009],[.016,-.0041,-.002]],.00089,silver,head,14,8);
    const cradleX=ARM.pivotX+.015*Math.cos(ARM.park)+.154*Math.sin(ARM.park);
    const cradleZ=ARM.pivotZ-.015*Math.sin(ARM.park)+.154*Math.cos(ARM.park);
    at(cylinder('Cradle grommet',.0075,.003,dark,group,32),cradleX,.0645,cradleZ);
    at(cylinder('Rest pillar',.0035,.049,satin,group,32),cradleX,.09,cradleZ);
    at(slab('Padded arm rest',.014,.006,.003,.001,dark),cradleX,.116,cradleZ);
    at(box('Rest catch',.002,.007,.005,button),cradleX+.006,.120,cradleZ);
    function hit(object,action){object.userData.action=action;controls.push(object);return object;}
    const hitMaterial=new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,colorWrite:false});
    hitMaterial.name='Interaction envelopes';materials.armHit=hitMaterial;
    const armHit=rod('Tonearm needle drag hit target',[...curve,[0,-.015,length],[0,-.026,length]],.0094,hitMaterial,arm,34,8);
    armHit.castShadow=armHit.receiveShadow=false;hit(armHit,'tonearm');
    function control(name,x,z,radius,action,cap=button){
      at(cylinder(name+' / socket',radius+.00185,.0015,dark,group,48),x,.06375,z);
      at(cylinder(name+' / bezel',radius+.0006,.00085,satin,group,48),x,.0649,z);
      return hit(at(cylinder(name,radius,.0025,cap,group,48),x,.0663,z),action);
    }
    const power=control('Power / start stop',-.187,.131,.013,'power',silver);
    at(ring('Power ring glyph',.005,.00046,button,group,32),power.position.x,.06758,power.position.z);
    at(box('Power glyph stem',.001,.00035,.0052,dark),power.position.x,.06788,power.position.z-.004);
    at(cylinder('LED socket',.0027,.00076,dark,group,24),-.163,.06338,.131);
    const status=at(mesh('Power status / ruby LED',new THREE.SphereGeometry(.00188,16,8),light),-.163,.06365,.131);
    status.scale.y=.51;
    const previous=control('Previous track',-.149,.152,.0082,'previous');
    const play=control('Play pause',-.122,.152,.0097,'play');
    const next=control('Next track',-.095,.152,.0082,'next');
    function triangle(name,parent,x,z,scale,flipped){
      const shape=new THREE.Shape();shape.moveTo(-scale/2,-scale*.65);shape.lineTo(scale*.65,0);shape.lineTo(-scale/2,scale*.65);shape.closePath();
      const icon=mesh(name,new THREE.ShapeGeometry(shape),ink,parent);icon.rotation.x=-Math.PI/2;if(flipped)icon.rotation.z=Math.PI;icon.position.set(x,.06768,z);return icon;
    }
    const pauseGlyph=[-.0019,.0019].map(dx=>at(box('Pause glyph',.002,.0002,.007,ink),play.position.x+dx,.06773,.152));
    const playGlyph=triangle('Play glyph',group,play.position.x,play.position.z,.006,false);
    triangle('Previous glyph',group,previous.position.x+.0006,previous.position.z,.0048,true);
    triangle('Next glyph',group,next.position.x-.0006,next.position.z,.0048,false);
    for(const x of [previous.position.x-.003,next.position.x+.003])at(box('Skip mark',.0008,.0003,.006,ink),x,.06772,.152);
    // Use the right-hand fader for actual playback volume. The hidden track
    // target accepts a drag even if the pointer misses the machined handle.
    const {faderX}=deck;
    at(slab('Fader edge',.027,.144,.00035,.003,button),faderX,.06317,.0805);
    at(slab('Fader well',.0262,.143,.00054,.003,recess),faderX,.06343,.0805);
    at(slab('Fader slot',.004,.131,.0006,.001,black),faderX,.06374,.0805);
    const slider=at(new THREE.Group(),faderX,.064,.0805);group.add(slider);slider.name='Master fader';
    at(box('Fader stem',.0039,.006,.005,satin,slider),0,.003,0);
    const handle=at(slab('Master volume / sliding cap',.021,.011,.004,.0017,silver,slider),0,.006,0);
    hit(handle,'volume');
    at(box('Volume index',.0205,.00024,.00093,dark,slider),0,.0081,0);
    at(box('Zero notch',.005,.00031,.0004,ink,slider),0,.0083,0);
    const rail=hit(at(box('Volume track target',.03,.008,.148,hitMaterial),faderX,.067,.0805),'volume');
    rail.castShadow=rail.receiveShadow=false;
    const ticks=new THREE.InstancedMesh(geometry(new THREE.BoxGeometry(.009,.00035,.00084)),ink,21);
    ticks.name='Calibrated volume scale';group.add(ticks);
    for(let i=0;i<=20;i++){
      const width=i%5===0?1:.52;
      ticks.setMatrixAt(i,new THREE.Matrix4().makeScale(width,1,1).setPosition(faderX-.015-.0045*width,.06324,guide.volumeZ(i*5)));
    }
    at(slab('Recessed frequency display',.082,.013,.0007,.002,dark),.109,.06338,.144);
    const lampMaterial=new THREE.MeshBasicMaterial({toneMapped:false});materials.meter=lampMaterial;
    const lamps=new THREE.InstancedMesh(geometry(new THREE.BoxGeometry(.0046,.00037,.0086)),lampMaterial,12);
    lamps.frustumCulled=false;lamps.name='Twelve-band illuminated scale';group.add(lamps);
    lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const lampMatrix=new THREE.Matrix4(),lampColor=new THREE.Color(),under=new THREE.Color(0xffcd80);
    function setMeters(levels,volume,playing=false){
      playGlyph.visible=!playing;pauseGlyph.forEach(part=>{part.visible=playing;});
      const heat=clamp(levels?.warm),shimmer=clamp(levels?.cool),bands=levels?.bands;
      polish.value=shimmer;
      light.emissiveIntensity=.37+heat*1.32;
      for(let i=0;i<12;i++){
        const a=clamp(bands?.[i]),v=.12+.88*a;
        lampMatrix.makeScale(1,1,v).setPosition(.074+i*.00635,.06391,.1483-v*.0043);
        lamps.setMatrixAt(i,lampMatrix);
        lampColor.set(i<8?0xbfddda:0xf7c494).lerp(under,a*.35).multiplyScalar(.24+.76*a);
        lamps.setColorAt(i,lampColor);
      }
      lamps.instanceColor.needsUpdate=lamps.instanceMatrix.needsUpdate=true;
      slider.position.z=guide.volumeZ(clamp(volume,0,100));
    }
    setMeters(null,50);
    for(let i=0;i<3;i++){
      at(slab('Ripple engraved mark '+(i+1),.0019,[.008,.012,.009][i],.00032,.0008,satin),
        .138+i*.0041,.06318,.119);
    }
    // The sockets meet the rear panel and retain a visible insulating ring.
    for(const [index,x] of [[0,.113],[1,.138]]){
      shaft(index?'Right RCA socket':'Left RCA socket',.0044,.008,gold,group,x,.039,-.173,24);
      shaft(index?'Right RCA insulator':'Left RCA insulator',.0026,.0095,index?light:ink,group,x,.039,-.173,20);
    }
    shaft('Ground terminal',.0027,.007,satin,group,.168,.039,-.172,20);
    function setTheme(value){
      theme=value==='dark'?'dark':'light';
      const night=theme==='dark';
      graphite.color.set(night?0x303137:0x2a2a2f);
      side.color.set(night?0x28292d:0x23232a);
      silver.color.set(night?0xdbdcdf:0xcacbcd);
      satin.color.set(night?0xb2b1b5:0xa3a4a7);
      return theme;
    }
    // At the stop the underside of the tube sits on the 117.5 mm pad.
    // Reduced motion may request zero lift even with the arm over its rest.
    function applyLift(){
      const parked=armPivot.rotation.y>=ARM.park-1e-7;
      lift=parked?Math.max(deck.restLift,requestedLift):requestedLift;
      arm.rotation.x=-.090*lift;
      return lift;
    }
    function setProgress(value){progress=clamp(value);armPivot.rotation.y=guide.yaw(progress);applyLift();return progress;}
    function setArmLift(value){requestedLift=clamp(value);return applyLift();}
    function setArmAngle(value){
      const angle=Number(value);
      if(Number.isFinite(angle))armPivot.rotation.y=Math.min(ARM.park,Math.max(ARM.end,angle));
      applyLift();
      return armPivot.rotation.y;
    }
    function needlePosition(value){
      const {x,z}=guide.worldPoint(clamp(value));
      return new THREE.Vector3(x,deck.surface,z);
    }
    function progressForPoint(x,z){
      if(!Number.isFinite(x)||!Number.isFinite(z))return 0;
      if(Math.hypot(x-ARM.pivotX,z-ARM.pivotZ)<1e-7)return progress;
      return guide.worldProgress(x,z);
    }
    function spin(angle){
      record.rotation.y=angle;
      platterAngle.value=-angle/(2*Math.PI);
      const yaw=armPivot.rotation.y;
      const reach=length*Math.cos(arm.rotation.x)+tipY*Math.sin(arm.rotation.x);
      cartridge.value.set(ARM.pivotX+Math.sin(yaw)*reach-record.position.x,
        ARM.pivotZ+Math.cos(yaw)*reach-record.position.z,Math.sin(yaw+headAngle),Math.cos(yaw+headAngle));
      contact.value=Math.pow(1-lift,2);
    }
    function inspect(){
      let meshes=0,vertices=0,triangles=0;group.traverse(object=>{
        if(!object.isMesh)return;meshes++;const g=object.geometry;vertices+=g.attributes.position.count;triangles+=(g.index?g.index.count:g.attributes.position.count)/3;
      });
      return {disposed,theme,progress,lift,meshes,vertices,triangles,geometries:geometries.size,materials:Object.keys(materials).length,ownedTextures:textures.size,controls:controls.map(item=>item.userData.action),armAngle:armPivot.rotation.y,sliderZ:slider.position.z,disc:record.position.toArray(),tip:needle.localToWorld(new THREE.Vector3(0,.002,0)).toArray()};
    }
    function dispose(){
      if(disposed)return;disposed=true;lamps.dispose();ticks.dispose();for(const g of geometries)g.dispose();for(const m of Object.values(materials))m.dispose();for(const t of textures)t.dispose();
      group.removeFromParent();group.clear();controls.length=0;
    }
    setTheme(options.theme);setProgress(0);setArmLift(0);group.updateMatrixWorld(true);
    return {group,record,recordFace:face,recordCenter:Object.freeze({x:SIZE.recordX,y:.083,z:SIZE.recordZ}),recordRadius:SIZE.recordRadius,labelRadius:SIZE.labelRadius,recordSurfaceY:deck.surface,spin,
      arm,armPivot,controls,materials,setPictureDisc:enabled=>{blackPressing.value=enabled?0:1;},setMeters,setTheme,setProgress,setArmLift,setArmAngle,needlePosition,progressForPoint,dispose,inspect};
  }
  return Object.freeze({build,SIZE,ARM});
});
