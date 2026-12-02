// The plate and bronze case are unwrapped from the Destiny Ring reference.
// Its needle and floral spindle are raised meshes with their own relief.
export function createReferenceCompass(THREE) {
  const radius = .079;
  const dial = new THREE.Group();
  dial.name = 'Destiny Ring';

  // Inverse of the reference plate's perspective projection. Blade vertices and
  // the center of the photographed patina then share one physical axis in VR.
  function platePoint(x, y) {
    const w = -.000054815842*x + .00019707387*y + .9326898065;
    return [
      radius*(.0026857576*x - .00006430128*y - 1.6002810613)/w,
      -radius*(-.00000455673*x + .0034184823*y - 1.7429827082)/w
    ];
  }
  const tip = platePoint(839,342);
  const restAngle = Math.atan2(tip[0],tip[1]);
  const pointerPivot = new THREE.Group();
  pointerPivot.name = 'Silver needle and bronze counterweight';
  pointerPivot.position.z = .00194;
  pointerPivot.rotation.z = -restAngle;
  dial.add(pointerPivot);

  function antiqueMetal(color, glow, specular, shininess) {
    return new THREE.MeshPhongMaterial({
      color, emissive:0xffffff, emissiveIntensity:glow, specular, shininess,
      side:THREE.DoubleSide, toneMapped:false
    });
  }
  const plate = antiqueMetal(0x494440,.82,0x17130e,32);
  const metal = antiqueMetal(0x5d5851,.79,0x4a4440,58);
  const belt = antiqueMetal(0x5b4b3a,.80,0x312217,42);
  const bronze = new THREE.MeshStandardMaterial({
    color:0x67472d, metalness:.59, roughness:.43, side:THREE.DoubleSide
  });
  const slots = [
    [plate,'destiny-ring-plate.webp'],
    [metal,'destiny-ring-metal.webp'],
    [belt,'destiny-ring-casing.webp']
  ];
  const loader = new THREE.TextureLoader();
  let pending;
  function prepare() {
    if (pending) return pending;
    pending = Promise.all(slots.map(async ([material,file]) => {
      if (material.map) return true;
      try {
        const map = await loader.loadAsync(new URL('./fortune-media/'+file,import.meta.url).href);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        if (material===belt) map.wrapS=THREE.RepeatWrapping;
        material.map = map;
        material.emissiveMap = map;
        material.needsUpdate = true;
        return true;
      } catch {
        return false;
      }
    })).then(result => result.every(Boolean)).finally(() => {pending=null;});
    return pending;
  }
  function surface(parent,name,positions,uvs,indices,material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    if (uvs) geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const item = new THREE.Mesh(geometry,material);
    item.name=name;
    parent.add(item);
    return item;
  }
  function radialSurface(parent,name,profile,material,point,coords,segments=128) {
    const xyz=[],uv=[],indices=[];
    for (let i=0;i<profile.length;i++) {
      const [r,z]=profile[i];
      for (let j=0;j<=segments;j++) {
        const u=j/segments, a=u*2*Math.PI;
        const x=Math.cos(a)*r, y=Math.sin(a)*r;
        xyz.push(...point(x,y,z));
        uv.push(...coords(x,y,z,u));
        if (i&&j) {
          const d=i*(segments+1)+j, c=d-1, b=d-(segments+1), a=b-1;
          indices.push(a,c,b,b,c,d);
        }
      }
    }
    return surface(parent,name,xyz,uv,indices,material);
  }
  const sizePlate = (x,y,z)=>[radius*x,radius*y,z];
  const faceUV = (x,y)=>[.5+x*.5,.5+y*.5];
  radialSurface(dial,'Patinated well, incised trigrams and gilt chapter ring',[
    [0,-.00018],[.335,-.00018],[.345,.00003],[.355,.00119],[.382,.00170],
    [.397,.00136],[.413,.00055],[.431,.00036],[.482,.00035],[.491,.00065],
    [.683,.00048],[.696,.00080],[.803,.00063],[.818,.00095],[.910,.00073],
    [.946,.00080],[.956,.00133],[.971,.00169],[.988,.00150],[1,.00062]
  ],plate,sizePlate,faceUV);
  const caseTop=.00062, caseBottom=-.0105;
  radialSurface(dial,'Engraved bronze casing',[
    [1,caseTop],[1,-.00035],[.994,-.00112],[.995,-.00160],[1,-.00202],
    [.997,-.00258],[.995,-.00819],[.988,-.00914],[.979,-.00938],
    [.978,-.00984],[.960,caseBottom]
  ],belt,sizePlate,(x,y,z,u)=>[u,(z-caseBottom)/(caseTop-caseBottom)]);
  radialSurface(dial,'Rolled back lip and underside',[
    [.960,caseBottom],[.941,-.01099],[.917,-.01092],[.900,-.01060],
    [.857,-.01054],[.847,-.01072],[.834,-.01046],[0,-.01046]
  ],bronze,sizePlate,faceUV);

  // The shaft is split along its ridge so each face catches the room light
  // independently. Source UVs preserve the brushed metal at fingertip distance.
  const sourceUV = (x,y)=>[(x-470)/386,1-(y-325)/278];
  const edgeMetal = new THREE.MeshPhongMaterial({
    color:0x705b49, emissive:0x241b15, specular:0x44392d,
    shininess:42, side:THREE.DoubleSide
  });
  function blade(name, rows) {
    const xyz=[],uv=[],top=[],edges=[],edgeUV=[],walls=[];
    rows.forEach(([outer,crease,inner],i)=>{
      [outer,crease,inner].forEach(([x,y,z])=>{
        xyz.push(...platePoint(x,y),z);
        uv.push(...sourceUV(x,y));
      });
      if (i) {
        const p=(i-1)*3;
        top.push(p,p+1,p+3,p+1,p+4,p+3,p+1,p+2,p+4,p+2,p+5,p+4);
      }
      for (const [edge,side] of [[outer,0],[inner,1]]) {
        const [x,y,z]=edge, [mx,my]=platePoint(x,y);
        edges.push(mx,my,z,mx,my,z-.00046);
        edgeUV.push(0,0,0,0);
        if (i) {
          const b=i*4+side*2, a=b-4;
          walls.push(a,b,a+1,b,b+1,a+1);
        }
      }
    });
    const topMesh=surface(pointerPivot,name,xyz,uv,top,metal);
    topMesh.geometry.rotateZ(restAngle);
    const sideMesh=surface(pointerPivot,name+' edge',edges,edgeUV,walls,edgeMetal);
    sideMesh.geometry.rotateZ(restAngle);
  }
  blade('Silver point',[
    [[606,505,.00075],[611,505,.00178],[616,511,.00074]],
    [[631,485.5,.00080],[635,493,.00172],[639,499.3,.00077]],
    [[680,450.5,.00083],[680,459.8,.00157],[680,469,.00076]],
    [[760,395.6,.00082],[760,401.5,.00120],[760,405.5,.00079]],
    [[838.6,342.7,.00093],[839,342.6,.00095],[838.9,343,.00092]]
  ]);
  blade('Faceted bronze balance',[
    [[609,510,.00076],[608,512,.00180],[611,515,.00074]],
    [[581,522.8,.00082],[583,526.4,.00182],[586,532,.00079]],
    [[529,546.6,.00082],[539,556.5,.00196],[548,565,.00079]],
    [[493.2,583.7,.00085],[493,584.2,.00092],[493.6,584,.00085]]
  ]);

  // A shadow remains visible at reading distance even with XR shadow maps off.
  // Its offset remains tied to the world of the book as the pointer rotates.
  const shade=new THREE.ShaderMaterial({
    uniforms:{offset:{value:new THREE.Vector2()}},
    vertexShader:`varying vec2 plane;
      void main(){plane=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 plane; uniform vec2 offset;
      float beam(vec2 q,float reach,float width,float soft){
        float t=clamp(q.y,0.,reach);
        return 1.-smoothstep(-soft*.28,soft,length(q-vec2(0.,t))-width*(1.-t/reach));
      }
      void main(){
        vec2 q=plane-offset;
        float needles=max(beam(q,.0665,.0034,.0021),beam(-q,.032,.0037,.0019));
        float boss=1.-smoothstep(.0038,.0095,length(q-.55*offset));
        float a=max(needles*.43,boss*.67);
        if(a<.004)discard;
        gl_FragColor=vec4(.018,.011,.008,a);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,toneMapped:false
  });
  const penumbra=new THREE.Mesh(new THREE.PlaneGeometry(.036,.123),shade);
  penumbra.name='Needle contact shadow';
  penumbra.geometry.translate(0,.014,0);
  penumbra.position.z=-.00016;
  penumbra.onBeforeRender=()=>{
    const c=Math.cos(pointerPivot.rotation.z),s=Math.sin(pointerPivot.rotation.z);
    shade.uniforms.offset.value.set(.0013*c-.0024*s,-.0013*s-.0024*c);
  };
  pointerPivot.add(penumbra);
  const hub=new THREE.Group();
  hub.position.copy(pointerPivot.position);
  dial.add(hub);
  radialSurface(hub,'Antique brass floral boss',[
    [0,.00410],[.20,.00406],[.285,.00362],[.33,.00319],[.402,.00320],
    [.47,.00288],[.62,.00312],[.74,.00283],[.87,.00227],[.95,.00191],[1,.00136],
    [.976,.00093]
  ],metal,(x,y,z)=>[x*.00661,y*.00661,z],
    (x,y,z)=>sourceUV(609.8+x*31.1,511.9-y*27.6-1750*z),64);
  return {dial,pointerPivot,radius,restAngle,prepare,ready:prepare()};
}
