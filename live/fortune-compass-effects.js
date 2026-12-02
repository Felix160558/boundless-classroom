// The fifteen original films share the silver needle glint. Their transitions
// and the first motif on each Chinese card supply the spatial accents below.
const TAU = Math.PI * 2;
const SPECTRUM = ['ruby', 'tangerine', 'sun', 'emerald', 'cyan', 'sapphire', 'violet'];
const PALETTE = {
  ruby: 0xff372a, tangerine: 0xff8308, sun: 0xffcf15, emerald: 0x36de62, cyan: 0x0ad8f3,
  sapphire: 0x3d72ff, violet: 0xb64af5, vermilion: 0xfc4f24,
  silver: 0xd9efff, pearl: 0xfff5da, honey: 0xffda81, amber: 0xf5aa4e, coral: 0xef7386,
  red: 0xc74349, jade: 0x79e5b3, aqua: 0x80e5ef, blue: 0x89a9ff, lilac: 0xb798ec,
  slate: 0x9aafc3, reed: 0xd4ad75, copper: 0xd28b66, moon: 0xf3dcaa, water: 0xaccdcd,
};
const MIST = {
  nifeng: [.33, .39, .15], weideng: [.30, .21, .32], weidu: [.34, .57, .18],
  chixin: [.37, .38, .24], weijie: [.36, .23, .29], houyu: [.62, .57, .37],
  yunchui: [.68, .66, .48], weihen: [.59, .45, .30], rest: [.91, .64, .54],
};
const mix = (a, b, t) => a + (b - a) * t;
function smooth(a, b, t) {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// Curves live in 3D. The ribbon's soft profile faces each eye independently.
// One indexed dynamic mesh holds both the bright core and its feathered edge.
function makeLightPaths(THREE, root) {
  const capacity = 2200, maxIndices = 6 * capacity;
  const pos = new Float32Array(6 * capacity), dir = new Float32Array(6 * capacity);
  const tint = new Float32Array(6 * capacity), brush = new Float32Array(6 * capacity);
  const indices = new Uint16Array(maxIndices);
  const geo = new THREE.BufferGeometry();
  const attrs = [['position', pos], ['along', dir], ['tint', tint], ['brush', brush]].map(([name, data]) => {
    const attr = new THREE.BufferAttribute(data, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, attr); return attr;
  });
  const indexAttr = new THREE.BufferAttribute(indices, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setIndex(indexAttr);
  const colors = Object.fromEntries(Object.entries(PALETTE).map(([key, hex]) => [key, new THREE.Color(hex)]));
  const mat = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec3 along, tint, brush;
      varying vec3 vTint; varying vec2 vEdge; varying float vSoft;
      void main() {
        vec3 center = (modelViewMatrix * vec4(position, 1.)).xyz;
        vec3 tangent = mat3(modelViewMatrix) * along;
        vec3 crosswise = cross(tangent, -normalize(center));
        float halfWidth = abs(brush.y) * length(modelViewMatrix[0].xyz);
        vec3 offset = crosswise / max(length(crosswise), 0.000001);
        center += offset * halfWidth * brush.x;
        vTint = tint; vEdge = vec2(brush.x, brush.z); vSoft = float(brush.y < 0.);
        gl_Position = projectionMatrix * vec4(center, 1.);
      }`,
    fragmentShader: `
      varying vec3 vTint; varying vec2 vEdge; varying float vSoft;
      void main() {
        float x = abs(vEdge.x);
        float halo = (1.-x)*(1.-x);
        float core = exp(-x*x*15.);
        float soft = exp(-1.8*x*x)*(1.-smoothstep(.06,1.,x));
        gl_FragColor = vec4(mix(vTint, vec3(1.), core*.035*(1.-vSoft)), vEdge.y*mix(.30*halo+.70*core,soft,vSoft));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'Fortune light filaments'; mesh.frustumCulled = false; mesh.raycast = () => {};
  root.add(mesh);
  let sample = 0, usedIndices = 0, start = 0, c, w, strength;

  function begin(color, width, alpha) {
    start = sample; c = colors[color]; w = width; strength = alpha;
  }
  function vertex(x, y, z, weight = 1, breadth = 1) {
    const i = sample++ * 6;
    pos[i] = pos[i+3] = x; pos[i+1] = pos[i+4] = y; pos[i+2] = pos[i+5] = z;
    tint[i] = tint[i+3] = c.r; tint[i+1] = tint[i+4] = c.g; tint[i+2] = tint[i+5] = c.b;
    brush[i]=-1; brush[i+3]=1; brush[i+1]=brush[i+4]=w*breadth; brush[i+2]=brush[i+5]=strength*weight;
  }
  function end() {
    for (let s=start; s<sample; s++) {
      const i=s*6, a=Math.max(start,s-1)*6, b=Math.min(sample-1,s+1)*6;
      dir[i]=dir[i+3]=pos[b]-pos[a]; dir[i+1]=dir[i+4]=pos[b+1]-pos[a+1]; dir[i+2]=dir[i+5]=pos[b+2]-pos[a+2];
      if (s===start) continue;
      const j=2*s, k=usedIndices;
      indices[k]=j-2; indices[k+1]=j-1; indices[k+2]=j;
      indices[k+3]=j; indices[k+4]=j-1; indices[k+5]=j+1; usedIndices+=6;
    }
  }
  function clear() { sample=0; usedIndices=0; }
  function commit() {
    geo.setDrawRange(0,usedIndices);
    mesh.visible=usedIndices>0;
    if (!mesh.visible) return;
    for (const attr of attrs) {
      attr.clearUpdateRanges(); attr.addUpdateRange(0,sample*6); attr.needsUpdate=true;
    }
    indexAttr.clearUpdateRanges(); indexAttr.addUpdateRange(0,usedIndices); indexAttr.needsUpdate=true;
  }
  return {begin,vertex,end,clear,commit,dispose(){geo.dispose();mat.dispose();}};
}

// One instanced draw for the few overlapping curls. Integrate their extinction
// through the local volume so the smoke retains depth from oblique/XR views.
function makeMist(THREE, root) {
  const count = 5, geo = new THREE.SphereGeometry(1, 16, 12);
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{density:{value:0},drift:{value:0}},
    vertexShader:`
      varying vec3 local, sight;
      varying float seed;
      void main(){
        mat4 mv=modelViewMatrix*instanceMatrix;
        vec3 d=-mv[3].xyz;
        vec3 eye=vec3(dot(d,mv[0].xyz)/dot(mv[0].xyz,mv[0].xyz),
          dot(d,mv[1].xyz)/dot(mv[1].xyz,mv[1].xyz),dot(d,mv[2].xyz)/dot(mv[2].xyz,mv[2].xyz));
        local=position; sight=position-eye; seed=dot(instanceMatrix[3].xyz,vec3(3.6,2.1,4.3));
        gl_Position=projectionMatrix*mv*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float density, drift;
      varying vec3 local, sight; varying float seed;
      void main(){
        vec3 ray=normalize(sight);
        float span=max(0., -2.*dot(local,ray)), depth=0.;
        for(int i=0;i<7;i++){
          vec3 p=local+ray*((float(i)+.5)*span/7.);
          float edge=max(0.,1.-dot(p,p));
          vec3 q=p*3.4+vec3(seed,-drift*.8,drift*.32);
          float folds=dot(sin(q+1.05*sin(q.yzx*1.4)),vec3(.27,.24,.19));
          depth+=edge*smoothstep(-.64,.54,folds);
        }
        float a=1.-exp(-density*depth*span*.53);
        if(a<.002) discard;
        vec3 color=mix(vec3(.008,.013,.024),vec3(.11,.14,.16),smoothstep(-.47,.92,local.y-local.x*.4)*.76);
        gl_FragColor=vec4(color,a);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo,mat,count);
  mesh.name='Fortune rolling ink mist'; mesh.frustumCulled=false; mesh.raycast=()=>{}; mesh.visible=false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); root.add(mesh);
  const dummy=new THREE.Object3D();
  function update(style,power,motion,reduced) {
    mesh.visible=Boolean(style && power>.004);
    if (!mesh.visible) return;
    const [density,spread,height]=style;
    mesh.count=reduced?3:count;
    for(let j=0;j<mesh.count;j++) {
      const a=.85+j*2.18+motion*.65;
      const r=spread*(1.+.16*density)+Math.sin(j*1.25+motion)*.10;
      dummy.position.set(r*Math.cos(a),r*Math.sin(a),.18+height*(.32+.13*j)+.045*Math.sin(a));
      const girth=.28+density*.26;
      dummy.scale.set(girth*(1.13+.19*Math.cos(a)),girth*.76,girth*.45+.053*height);
      dummy.rotation.set(.2*Math.sin(a),.32*Math.cos(a),a+1.2); dummy.updateMatrix();
      mesh.setMatrixAt(j,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;mat.uniforms.density.value=density*power*(reduced?.53:1);
    mat.uniforms.drift.value=motion;
  }
  return {mesh,update,dispose(){geo.dispose();mat.dispose();mesh.dispose();}};
}

export function createCompassEffects(THREE,dial) {
  const root=new THREE.Group();root.name='Fortune compass atmosphere';root.visible=false;
  root.scale.setScalar(.079);dial.add(root);
  const ink=makeLightPaths(THREE,root), mist=makeMist(THREE,root);
  const sin=Math.sin, cos=Math.cos, pi=Math.PI;
  let fade=0, motion=0, travel=0, reduced=false, disposed=false;
  // All path coordinates are in dial radii. Z=0.20 lies just above the hub.
  function stroke(color,width,alpha,segments,shape) {
    ink.begin(color,width,alpha*fade);
    for(let j=0;j<=segments;j++)shape(j/segments);
    ink.end();
  }
  function point(x,y,z,t) {
    ink.vertex(x,y,z,Math.min(1,Math.min(t,1-t)*12));
  }
  function arc(color,r,from,length,z,deltaZ,width,alpha,cy=0) {
    stroke(color,width,alpha,32,t=>{
      const a=from+length*t;
      point(r*cos(a),cy+r*sin(a),z+deltaZ*sin(pi*t),t);
    });
  }
  function glint(x,y,z,size,color,alpha) {
    stroke(color,.022,alpha,8,t=>point(x+(t-.5)*size,y+(t-.5)*size*.23,z,t));
    stroke(color,.016,alpha*.70,8,t=>point(x-(t-.5)*size*.12,y+(t-.5)*size*.65,z+.01,t));
  }
  function softDisc(x,y,z,r,color,power) {
    stroke(color,-r,power,18,t=>{
      const u=2*t-1;
      ink.vertex(x+r*u,y,z,Math.exp(-u*u*2.8)*(1-u*u));
    });
  }
  function spectrum(id) {
    // A low, doubled rainbow hugs the engraved rim. The shafts open out
    // towards the viewer. Wider, tapered light leaves space around each motif.
    const top=id==='super';
    for(let j=0;j<7;j++){
      const a=.36+j*TAU/7+.07*motion, color=SPECTRUM[j];
      arc(color,.95,a,1.00,.22,.035,-.18,.56);
      arc(color,.93,a,1.00,.23,.035,.034,.68);
      arc(color,1.00,a+.04,.95,.29,.035,-.069,.47);

      const shaft=t=>{
        const bend=a+.22*t;
        const r=.55+.58*t;
        ink.vertex(r*cos(bend),r*sin(bend),.23+(top?.70:.48)*t+.09*sin(pi*t),
          Math.pow(sin(pi*t),.75),.26+1.39*t);
      };
      stroke(color,top?-.145:-.115,top?.75:.63,20,shaft);
      stroke(color,.029,.50,20,shaft);
    }
    if(top){
      // The bright dawn is nested in amber before its small white-gold centre.
      softDisc(0,.03,.48,.37,'tangerine',.68);
      softDisc(0,.03,.49,.25,'sun',.90);
      softDisc(0,.03,.50,.12,'honey',.94);
      glint(0,.03,.53,.50,'pearl',.96);
      arc('tangerine',.235,-1.0,pi*1.63,.49,.045,-.065,.52);
      // The vermilion pennant broadens at its first fold and tapers to a tip.
      const pennant=t=>ink.vertex(-.67+1.16*t,.40+.13*sin(TAU*t+.54*motion),
        .34+.45*t+.15*sin(TAU*t),Math.pow(sin(t*pi),.46),.26+1.19*(1-t)+.51*sin(pi*t));
      stroke('vermilion',-.085,.98,32,pennant);
      stroke('ruby',-.046,.66,32,pennant);
    }else if(id==='tongming'){
      // Three coloured glass panes cast shafts up and away from their sill.
      const panes=['sapphire','sun','ruby'];
      for(let j=0;j<3;j++){
        const stride=(j-1)*.215;
        const shaft=t=>ink.vertex(stride*(.84+.30*t)-.15*t,-.39+.94*t,
          .30+.36*t,Math.pow(sin(pi*t),.48),.47+.76*t);
        stroke(panes[j],-.122,.86,22,shaft);
        stroke(panes[j],.028,.56,22,shaft);
      }
      stroke('honey',.027,.84,30,t=>{
        const a=pi*t;
        point(-.15+.26*cos(a),.52+.16*sin(a),.66+.03*sin(a),t);
      });
    }else{
      // A pair of pale, upward forks. The last prongs have separated tips
      // that remain recognisable from the reading angle in both XR eyes.
      const beamX=t=>.08+.17*t+.56*t*t;
      const beamY=t=>-.24+.66*t-.044*t*t;
      const beamZ=t=>.28+.32*t;
      for(const side of [-1,1]){
        const beam=t=>ink.vertex(side*beamX(t),beamY(t),beamZ(t),
          Math.min(1,Math.min(t,1-t)*14),1.26-.78*t);
        stroke('cyan',-.064,.38,26,beam);
        stroke('pearl',.046,.94,26,beam);
        for(let j=0;j<3;j++){
          const u=.33+j*.27,x=beamX(u),y=beamY(u),z=beamZ(u);
          const run=[-.12,-.09,.058][j], rise=[.26,.37,.27][j];
          const prong=t=>ink.vertex(side*(x+run*t+.035*t*t),y+rise*t,
            z+.13*t,Math.min(1,Math.min(t,1-t)*11),1.15-.68*t);
          stroke(j===1?'violet':'cyan',-.043,.51,14,prong);
          stroke(j===1?'lilac':'pearl',.039,.92,14,prong);
          softDisc(side*(x+run+.035),y+rise,z+.13,.039,j===1?'lilac':'aqua',.56);
        }
      }
    }
  }
  function fish() {
    for(let j=0;j<2;j++){
      const offset=j*.35;
      for(let edge=-1;edge<=1;edge+=2)stroke(j?'honey':'amber',.037,j?.64:.95,32,t=>{
        const w=sin(pi*t)*(.11-.05*t)*edge;
        point(-.72+1.46*t-offset*.28,-.25+.36*sin(pi*(t-.33)+motion*.2)+offset+w,
          .27+.31*t+.08*sin(TAU*t+motion),t);
      });
      for(let side=-1;side<=1;side+=2) stroke('honey',.028,.71,12,t=>
        point(-.46-.28*t,-.32+offset+side*.12*t,.29+.12*t,t));
    }
  }
  function branch() {
    stroke('honey',.039,.89,28,t=>point(-.64+1.20*t,-.43+.78*t+.07*sin(t*TAU),.23+.30*t,t));
    for(let j=0;j<3;j++){
      const x=-.31+j*.30, y=-.15+j*.13, side=j%2?-1:1;
      stroke(j===2?'honey':'reed',.031,.78,22,t=>point(x+.20*t,y+side*(.17*t+.07*sin(pi*t)),.34+.15*t,t));
    }
    for(let j=0;j<5;j++){
      const a=j*TAU/5;
      stroke(j%2?'amber':'honey',.031,.87,20,t=>{
        const l=.18*sin(pi*t),w=.06*sin(TAU*t);
        point(.48+l*cos(a)-w*sin(a),.29+l*sin(a)+w*cos(a),.51+.05*sin(pi*t),t);
      });
    }
  }
  function ripples() {
    for(let j=0;j<3;j++)stroke(j===0?'pearl':'water',.025,.83-j*.17,38,t=>{
      const a=t*TAU+.42*j,r=.30+j*.19+.12*travel;
      point(r*cos(a),.49*r*sin(a)-.13,.23+.06*j+.018*cos(a*2+motion),t);
    });
    glint(.38,-.12,.35,.23,'silver',.70);
  }
  function quietMotif(id) {
    if(id==='nifeng'){
      for(let j=0;j<3;j++){
        const z=.29+j*.075;
        stroke('reed',.022,.73,26,t=>point(-.66+.98*t,-.39+j*.10+.49*t*t,z+.19*t,t));
        for(let blade=0;blade<4;blade++)stroke('reed',.019,.58,10,t=>
          point(-.12+blade*.088+.18*t,-.23+j*.10+blade*.042+.14*t,z+.08+.065*t,t));
      }
    } else if(id==='weideng'){
      arc('copper',.22,pi+.1,pi-.2,.29,.02,.031,.73,-.08);
      for(let j=0;j<2;j++)stroke(j?'pearl':'amber',j?.025:.069,.96,24,t=>
        point(.036*sin(TAU*t+motion)*sin(pi*t),-.10+.40*t,.37+.11*t,t));
      glint(.018,.01,.41,.23,'honey',.82);
    } else if(id==='weidu'){
      for(let s=-1;s<=1;s+=2)stroke('water',.030,.71,32,t=>
        point(-.55+t*1.03,-.34+.60*t+s*.087*sin(pi*t)+.13*sin(t*TAU+motion*.14),.30+.17*t,t));
      stroke('reed',.027,.78,22,t=>point(-.06+.22*t,-.05+.18*t+.044*sin(t*pi),.41+.08*sin(t*pi),t));
    } else if(id==='chixin'){
      // One warm edge of the delayed letter and a red wax seal.
      stroke('moon',.028,.68,28,t=>point(-.55+1.04*t,.23-.35*sin(pi*t),.40+.06*cos(TAU*t),t));
      arc('red',.112,.17,TAU*.95,.42,.022,.037,.84,-.1);
      glint(.45,.20,.45,.19,'amber',.79);
    } else if(id==='weijie'){
      stroke('copper',.035,.90,64,t=>{
        const a=t*TAU;
        point(.44*sin(a),.18*sin(2*a),.40+.085*cos(a),t);
      });
      stroke('red',.030,.64,21,t=>point(.13+.55*t,.08+.25*t*t,.36+.13*t,t));
    } else if(id==='houyu'){
      for(let j=0;j<8;j++){
        const x=-.59+j*.16, y=.17+.28*sin(j*2.4-motion*.24);
        stroke(j%2?'slate':'silver',.022,.51,8,t=>point(x-.058*t,y-.26*t,.52-.13*t,t));
      }
    } else if(id==='yunchui'){
      for(let j=0;j<3;j++)stroke(j===1?'silver':'slate',.036,.49,32,t=>
        point(-.76+1.42*t,-.18+j*.17+.13*sin(7*t+motion*.36+j),.31+.20*sin(pi*t)+.07*j,t));
    } else if(id==='weihen'){
      stroke('slate',.024,.68,24,t=>point(-.54+t*1.12,-.42+.82*t,.31+.15*t,t));
      for(let j=0;j<5;j++)for(let s=-1;s<=1;s+=2)stroke('reed',.014,.43,8,t=>
        point(-.36+j*.15+.16*t,-.29+j*.11+s*.13*t,.33+.035*j+.025*t,t));
    } else if(id==='rest'){
      // The eclipse moves across the brightest edge; only its thin corona persists.
      arc('slate',.40,.60,TAU*.99,.64,.025,.027,.61);
      arc('moon',.405,-1.10,1.97,.646,.026,.043,.91);
      glint(.394,-.045,.68,.20,'pearl',.76);
    }
  }
  function reset(){root.visible=false;mist.mesh.visible=false;}
  function update(_dt,state={}) {
    const {phase,id,progress,angle=0,reducedMotion=false}=state;
    if(disposed||phase!=='spinning'||!(progress>0&&progress<1)){reset();return;}
    root.visible=true;ink.clear();reduced=Boolean(reducedMotion);
    travel=smooth(.41,.89,progress);motion=reduced?0:travel;
    fade=smooth(.008,.14,progress)*(1-smooth(.27,.61,progress))*(reduced?.42:1);
    if(fade>.004){
      const a=pi*.5-angle, dx=cos(a), dy=sin(a);
      // Keep the release accent on the outer track. The metal needle itself
      // carries its highlight, including while it turns under the spindle.
      if(!reduced)arc('silver',.82,a,.65+.52*sin(pi*progress),.26,.026,.035,.64);
      glint(.82*dx,.82*dy,.04,.16,'pearl',.53);
    }
    fade=smooth(.40,.67,progress)*(1-smooth(.85,1,progress))*(reduced?.62:1);
    mist.update(MIST[id],fade,motion,reduced);
    if(fade>.004) {
      if(id==='super'||id==='tongming'||id==='luming')spectrum(id);
      else if(id==='good')fish();
      else if(id==='bloom')branch();
      else if(id==='wind')ripples();
      else quietMotif(id);
    }
    ink.commit();
  }
  function dispose(){
    if(disposed)return;
    disposed=true;reset();dial.remove(root);ink.dispose();mist.dispose();
  }
  return {update,reset,dispose};
}
