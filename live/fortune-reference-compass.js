// Coordinates come from the 887 × 1774 revised Fortune Draw master. The print,
// the two metal blades, and the flower-shaped spindle have independent surfaces.
export function createReferenceCompass(THREE) {
  const radius = .079;
  const dial = new THREE.Group();
  dial.name = 'Fortune reference compass';
  const spindle = [440, 797];
  const travel = point => [(point[0] - spindle[0]) * radius / 440, (spindle[1] - point[1]) * radius / 446];
  const nose = travel([751, 522]);
  const restAngle = Math.atan2(nose[0], nose[1]);
  const pointerPivot = new THREE.Group();
  pointerPivot.name = 'Fortune needle pivot';
  pointerPivot.position.set((spindle[0] - 441) * radius / 440, (798 - spindle[1]) * radius / 446, .0017);
  pointerPivot.rotation.z = -restAngle;
  dial.add(pointerPivot);

  const loader = new THREE.TextureLoader();
  const slots = [
    {file:'compass-dial.webp', material:new THREE.MeshBasicMaterial({color:0xffffff, toneMapped:false})},
    {file:'compass-needle.webp', material:new THREE.MeshPhongMaterial({
      color:0x777777, emissive:0xffffff, emissiveIntensity:.80, specular:0x373632,
      shininess:40, toneMapped:false, side:THREE.DoubleSide
    })}
  ];
  let pending;
  function prepare() {
    if (pending) return pending;
    pending = Promise.all(slots.map(async slot => {
      if (slot.material.map) return true;
      try {
        const map = await loader.loadAsync(new URL('./fortune-media/' + slot.file, import.meta.url).href);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 4;
        slot.material.map = map;
        if (slot.material.isMeshPhongMaterial) slot.material.emissiveMap = map;
        slot.material.needsUpdate = true;
        return true;
      } catch {
        return false;
      }
    })).then(result => result.every(Boolean)).finally(() => {pending = null;});
    return pending;
  }
  function surface(parent, name, positions, uvs, indices, material) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (uvs) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const item = new THREE.Mesh(geometry, material);
    item.name = name;
    parent.add(item);
    return item;
  }
  // A continuous lathed relief carries the original engravings across its bevels.
  function ringSurface(parent, name, profile, material, point, texcoord, radialSegments = 144) {
    const xyz = [], uv = [], triangles = [];
    for (let i = 0; i < profile.length; i++) {
      const [r,z] = profile[i];
      for (let j = 0; j <= radialSegments; j++) {
        const angle = j * Math.PI * 2 / radialSegments;
        const x = Math.cos(angle) * r, y = Math.sin(angle) * r;
        xyz.push(...point(x,y,z));
        uv.push(...texcoord(x,y));
        if (i && j) {
          const d = i*(radialSegments+1)+j, c = d-1, b = d-(radialSegments+1), a = b-1;
          triangles.push(a,c,b,b,c,d);
        }
      }
    }
    return surface(parent,name,xyz,uv,triangles,material);
  }
  ringSurface(dial, 'Revised eight-trigram face', [
    [0,0],[.353,0],[.394,.00014],[.404,.00077],[.414,.00084],[.426,.00030],
    [.677,.00034],[.690,.00056],[.699,.00040],[.846,.00050],[.859,.00086],
    [.870,.00046],[.944,.00043],[.955,.00102],[.974,.00128],[.990,.00117],[1,.00049]
  ], slots[0].material,(x,y,z)=>[x*radius,y*radius,z],(x,y)=>[.5+x*.5,.5+y*.5]);

  const bronze = new THREE.MeshStandardMaterial({color:0x4b3522,metalness:.53,roughness:.58,side:THREE.DoubleSide});
  ringSurface(dial, 'Bronze casing and undercut', [
    [0,-.0044],[.945,-.0044],[.976,-.00405],[.994,-.0033],
    [1,-.00275],[.998,-.0021],[1,-.0018],[1,.00049]
  ],bronze,(x,y,z)=>[x*radius,y*radius,z],(x,y)=>[.5+x*.5,.5+y*.5]);

  // The narrow ridge on the long silver point and the much shorter bronze tail
  // retain the two different silhouettes and grain directions in the source.
  const atlasUV = (x,y) => [(x-270)/509,1-(y-495)/432];
  // A small penumbra under the mounted needle gives the gap a readable depth
  // in book light even when XR shadow maps are disabled. The shadow offset stays
  // in dial space as the pointer turns.
  const shade = new THREE.ShaderMaterial({
    uniforms:{offset:{value:new THREE.Vector2()}},
    vertexShader:`varying vec2 plane;
      void main(){plane=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 plane;uniform vec2 offset;
      float beam(vec2 q,float reach,float width,float soft){
        float t=clamp(q.y,0.,reach);
        float w=width*(1.-t/reach);
        return 1.-smoothstep(-soft*.35,soft,length(q-vec2(0.,t))-w);
      }
      void main(){
        vec2 q=plane-offset;
        float silver=beam(q,.073,.0030,.0017);
        float bronze=beam(-q,.031,.0035,.00155);
        float cap=1.-smoothstep(.0042,.0105,length(plane-1.2*offset));
        float a=max(max(silver,bronze)*.42,cap*.62);
        if(a<.004) discard;
        gl_FragColor=vec4(.015,.010,.008,a);
        #include <colorspace_fragment>
      }`,
    transparent:true,depthWrite:false,toneMapped:false
  });
  const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(.040,.128),shade);
  shadowPlane.name='Spindle and blade penumbra';
  shadowPlane.geometry.translate(0,.017,0);
  shadowPlane.position.z=-.00024;
  shadowPlane.onBeforeRender=()=>{
    const c=Math.cos(pointerPivot.rotation.z),s=Math.sin(pointerPivot.rotation.z);
    shade.uniforms.offset.value.set(.0014*c-.0019*s,-.0014*s-.0019*c);
  };
  pointerPivot.add(shadowPlane);
  function blade(name, points, triangles) {
    const xyz = [], uv = [];
    for (const [x,y,z] of points) {
      xyz.push(...travel([x,y]),z);
      uv.push(...atlasUV(x,y));
    }
    const bladeMesh = surface(pointerPivot,name,xyz,uv,triangles,slots[1].material);
    bladeMesh.geometry.rotateZ(restAngle);
    bladeMesh.castShadow = true;

  }
  blade('Silver pointer', [
    [440,796,.00087],[453,770,.00088],[499,722,.00093],[751,522,.00088],
    [530,727,.00095],[478,775,.00094],[503,737,.00143]
  ],[0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6]);
  blade('Bronze counterweight', [
    [441,796,.00089],[401,812,.00090],[337,846,.00096],[297,898,.00086],
    [357,875,.00096],[407,828,.00091],[355,856,.00144]
  ],[0,1,6,1,2,6,2,3,6,3,4,6,4,5,6,5,0,6]);

  const hub = new THREE.Group();
  hub.name = 'Stationary floral spindle';
  hub.position.copy(pointerPivot.position);
  dial.add(hub);
  ringSurface(hub,'Original floral boss',[
    [0,.00322],[.23,.00314],[.32,.00281],[.40,.00242],
    [.67,.00266],[.84,.00208],[.95,.00170],[1,.00124]
  ],slots[1].material,(x,y,z)=>[x*39*radius/440,y*39*radius/446,z],
    (x,y)=>atlasUV(spindle[0]+x*39,spindle[1]-y*39),64);
  return {dial,pointerPivot,radius,restAngle,prepare,ready:prepare()};
}
