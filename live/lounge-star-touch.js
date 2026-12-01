// One small billboard per touch. Each eye projects the same world-space
// centre, so the glint sits on the page or painting at its actual depth.
const vertexShader=`
  varying vec2 at;
  uniform float radius;
  void main() {
    at = uv * 2.0 - 1.0;
    vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    // Lift just the thickness of the sparkle clear of angled leather/paint.
    centre.xyz -= normalize(centre.xyz) * radius * .16;
    centre.xy += at * radius;
    gl_Position = projectionMatrix * centre;
  }`;

const fragmentShader=`
  varying vec2 at;
  uniform float light;
  uniform float spread;
  uniform float page;
  uniform float moteLight;
  uniform vec2 motes[5];
  void main() {
    vec2 p = vec2(.985 * at.x - .174 * at.y, .174 * at.x + .985 * at.y);
    float r2 = dot(p,p);
    float centre = exp(-r2 * 470.0);
    float halo = exp(-r2 * 35.0);
    vec2 q = abs(p) / spread;
    // An asymmetric four-point glint, with a softer blue reflection below.
    float rayX = exp(-q.x * (5.4 + 28.0*q.x) - q.y * (55.0 + 260.0*q.x));
    float rayY = exp(-q.y * (3.0 + 12.0*q.y) - q.x * (52.0 + 260.0*q.y));
    float rays = max(rayX,rayY);
    float dust = 0.0;
    for (int i=0;i<5;i++) {
      vec2 d = at-motes[i];
      float size = 1500.0 + 320.0 * float(i);
      dust += exp(-dot(d,d) * size);
    }
    dust *= moteLight;
    float shine = min(1.0, centre + .86*rays + dust);
    float alpha = light * min(1.0, shine + halo * mix(.19,.14,page));
    if (alpha < .004) discard;
    // The faint blue-grey penumbra gives the warm star a readable edge on paper.
    vec3 shade = mix(vec3(.17,.30,.44), vec3(.18,.28,.33), page);
    vec3 tint = mix(vec3(.66,.89,1.0),vec3(1.0,.83,.53),
                    clamp(.44 + dot(at,vec2(-1.1,1.25)) + .15*dust,0.0,1.0));
    vec3 color = mix(shade,tint,smoothstep(.015,.57,shine));
    color = mix(color,vec3(1.0,.99,.93),clamp(centre*.92,0.0,1.0));
    gl_FragColor = vec4(color,alpha);
    #include <colorspace_fragment>
  }`;

export function createLoungeStarTouch(THREE,scene){
  const quad=new THREE.PlaneGeometry(2,2);
  const slots=[];
  let serial=0;

  function makeSlot(){
    const motes=Array.from({length:5},()=>new THREE.Vector2());
    const uniforms={
      radius:{value:0},light:{value:0},spread:{value:1},
      page:{value:0},moteLight:{value:0},motes:{value:motes},
    };
    const material=new THREE.ShaderMaterial({
      vertexShader,fragmentShader,uniforms,transparent:true,depthWrite:false,toneMapped:false,
    });
    const mesh=new THREE.Mesh(quad,material);
    mesh.name='Lounge touch glint';
    mesh.raycast=()=>{};
    mesh.frustumCulled=false;
    mesh.renderOrder=12;
    mesh.visible=false;
    scene.add(mesh);
    const slot={mesh,uniforms,motes,age:0,duration:0,still:false,angle:0};
    slots.push(slot);
    return slot;
  }

  function draw(slot){
    const t=slot.age/slot.duration;
    const {uniforms,still}=slot;
    const fade=1-THREE.MathUtils.smoothstep(t,.27,1);
    uniforms.light.value=(still ? .82 : .72+.28*THREE.MathUtils.smoothstep(t,0,.13))*fade;
    uniforms.spread.value=still ? .86 : .76+.43*Math.sin(Math.PI*t);
    uniforms.moteLight.value=still ? 0 : .75*THREE.MathUtils.smoothstep(t,0,.10)*fade;
    if(still)return;
    const gather=THREE.MathUtils.smootherstep(t,0,.30);
    const drift=THREE.MathUtils.smootherstep(t,.30,1);
    for(let i=0;i<slot.motes.length;i++){
      const offset=(i%3)*.038;
      const distance=(.36+offset)*(1-gather)+(.14+offset)*gather+(.39+offset)*drift;
      const angle=slot.angle+i*2.40+.20*gather-.29*drift;
      slot.motes[i].set(Math.cos(angle)*distance,Math.sin(angle)*distance*.90+.047*drift);
    }
  }

  function play(worldPoint,{page=false,reducedMotion=false}={}){
    if(!worldPoint)return;
    // Two simultaneous touches are enough for a fast selection after a summon.
    const slot=slots.find(entry=>!entry.mesh.visible) ??
      (slots.length<2?makeSlot():slots.reduce((a,b)=>a.age/a.duration>b.age/b.duration?a:b));
    slot.age=0;
    slot.duration=reducedMotion ? .30 : page ? .39 : .52;
    slot.still=reducedMotion;
    slot.angle=(serial++*.87)%(Math.PI*2);
    slot.uniforms.page.value=page?1:0;
    slot.uniforms.radius.value=page ? .042 : .145;
    scene.worldToLocal(slot.mesh.position.copy(worldPoint));
    slot.mesh.visible=true;
    draw(slot);
  }

  function update(dt){
    for(const slot of slots){
      if(!slot.mesh.visible)continue;
      slot.age+=Math.max(0,dt);
      if(slot.age>=slot.duration)slot.mesh.visible=false;
      else draw(slot);
    }
  }

  function reset(){for(const slot of slots)slot.mesh.visible=false;}
  return {play,update,reset,get active(){return slots.some(slot=>slot.mesh.visible);}};
}
