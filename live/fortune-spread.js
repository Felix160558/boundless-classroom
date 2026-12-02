import {createReferenceCompass} from './fortune-reference-compass.js?v=fortune-original-101';
import {createCompassEffects} from './fortune-compass-effects.js?v=fortune-front-100';

// The spread and its input move with the book. A thrown card travels in room space.
const halfTurn=Math.PI;
const raisedPhases=new Set(['ready','spinning','blocked','error','loading']);

function skyStars(THREE){
  // Fixed pinpricks belong to the open verso, keeping parallax at the paper's depth.
  const points=[],phases=[];
  for(const [x,z,t] of [[-.349,-.114,2],[-.245,-.077,4],[-.296,.018,0],[-.187,.084,3],[-.319,.125,6]]){
    points.push(x,.026+(-x-.131)*.143,z);phases.push(t);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('phase',new THREE.Float32BufferAttribute(phases,1));
  const uniforms={time:{value:0},strength:{value:1}};
  const material=new THREE.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
    vertexShader:`attribute float phase; uniform float time; varying float glow;
    void main(){vec4 p=modelViewMatrix*vec4(position,1.0); glow=.48+.26*sin(time+phase);
    gl_Position=projectionMatrix*p;gl_PointSize=clamp(2.0/max(.25,-p.z),1.5,6.0);}`,
    fragmentShader:`varying float glow;uniform float strength;void main(){vec2 p=gl_PointCoord-.5;float r=dot(p,p);
      float a=exp(-r*30.0)*glow*strength;if(a<.02) discard;gl_FragColor=vec4(1.0,.91,.72,a);
      #include <colorspace_fragment>
    }`});
  const stars=new THREE.Points(geometry,material);stars.raycast=()=>{};
  return {stars,uniforms};
}

export function createFortuneSpread(THREE,props,onCardReturned){
  const root=new THREE.Group();root.name='Fortune Draw';root.visible=false;props.book.add(root);
  const face=new THREE.Group();face.name='Fortune recto';face.position.set(-.001,.024,0);
  face.rotation.x=-halfTurn/2;root.add(face);
  const bronze=new THREE.MeshStandardMaterial({color:'#8d6c43',roughness:.44,metalness:.47});
  function part(parent,name,geo,mat){
    const item=new THREE.Mesh(geo,mat);item.name=name;parent.add(item);return item;
  }
  const reference=createReferenceCompass(THREE);
  const {dial,radius,restAngle}=reference;
  let textureReady=false,retryVisible=false;
  reference.ready.then(ok=>{textureReady=ok;});
  face.add(dial);
  const fx=createCompassEffects(THREE,dial);
  const stamp=props.fortuneCompass;
  const printCentre=new THREE.Vector3(stamp.x,stamp.y,stamp.z+.00024);
  const readyCentre=new THREE.Vector3(),haloCentre=new THREE.Vector3();
  const smallScale=stamp.radius/radius,raisedScale=.083/radius;
  const raisedPose=new THREE.Quaternion(),pageOrientation=new THREE.Quaternion();
  const toReader=new THREE.Vector3(),dialNormal=new THREE.Vector3();
  let poseLatched=false;
  function alignRaisedDial(view){
    readyCentre.copy(printCentre);readyCentre.z+=.032;
    haloCentre.set(stamp.x,stamp.y-.091,printCentre.z+.0013);
    raisedPose.identity();
    if(!view.viewerPosition||!view.viewerQuaternion)return;
    face.worldToLocal(toReader.copy(view.viewerPosition)).sub(printCentre);
    if(toReader.z<=0)return;
    face.getWorldQuaternion(pageOrientation).invert();
    // The photograph already contains the complete perspective of the case.
    // Capture one view-parallel plane at takeoff, shared by both eyes.
    raisedPose.multiplyQuaternions(pageOrientation,view.viewerQuaternion);
    const c=dialNormal.set(0,0,1).applyQuaternion(raisedPose).z;
    const clearance=radius*raisedScale*Math.sqrt(Math.max(0,1-c*c))+.003;
    const liftFraction=Math.min(.32,Math.max(.032,clearance)/toReader.z);
    // Advancing down the eye-to-star ray keeps the flower rivet over the
    // printed star even on the right-hand page, off centre in the viewport.
    readyCentre.copy(printCentre).addScaledVector(toReader,liftFraction);
    // Project a point just below the photographed lower lip onto the paper.
    // The gold ring stays painted on the page when the reader subsequently leans.
    haloCentre.set(0,-.091,0).applyQuaternion(raisedPose).add(readyCentre);
    toReader.add(printCentre);
    const drop=toReader.z-haloCentre.z;
    if(drop>.001)haloCentre.sub(toReader).multiplyScalar((toReader.z-printCentre.z-.0013)/drop).add(toReader);
    haloCentre.z=printCentre.z+.0013;
  }
  const shadowCanvas=document.createElement('canvas');shadowCanvas.width=shadowCanvas.height=96;
  const shadowCtx=shadowCanvas.getContext('2d');
  const shade=shadowCtx.createRadialGradient(48,48,5,48,48,47);
  shade.addColorStop(0,'rgba(0,0,0,.75)');shade.addColorStop(.64,'rgba(0,0,0,.49)');shade.addColorStop(1,'transparent');
  shadowCtx.fillStyle=shade;shadowCtx.fillRect(0,0,96,96);
  const shadow=part(face,'Compass shadow on paper',new THREE.PlaneGeometry(.198,.201),
    new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(shadowCanvas),transparent:true,depthWrite:false,toneMapped:false}));
  shadow.renderOrder=1;
  // Light from the star stays on the paper beneath the front lip, providing a
  // second depth cue as the viewer looks around the solid brass case in VR.
  const haloMaterial=new THREE.ShaderMaterial({
    uniforms:{strength:{value:0}},
    transparent:true,depthWrite:false,toneMapped:false,blending:THREE.AdditiveBlending,
    vertexShader:`varying vec2 paperUv;
      void main(){paperUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 paperUv;uniform float strength;
      void main(){
        vec2 p=(paperUv-.5)*2.;float r=length(p);
        float a=atan(p.y,p.x);
        float ring=abs(r-.69-.018*sin(a*3.+.9));
        float glint=.26+.74*pow(.5+.5*cos(a*2.+.85),2.);
        float hot=exp(-ring*76.)*glint;
        float veil=exp(-ring*14.)*(.23+.10*sin(a+1.));
        float ripple=exp(-abs(r-.81-.024*cos(2.*a))*83.)*.11;
        float ink=(hot+.48*veil+ripple)*(1.-smoothstep(.85,1.,r));
        if(ink<.005)discard;
        gl_FragColor=vec4(mix(vec3(.56,.32,.60),vec3(1.,.64,.27),.45+glint*.55),strength*ink);
        #include <colorspace_fragment>
      }`
  });
  const halo=part(face,'Starlight beneath the compass',new THREE.PlaneGeometry(.224,.045),haloMaterial);
  halo.renderOrder=2;
  const captionCanvas=document.createElement('canvas');
  captionCanvas.width=704;captionCanvas.height=98;
  const captionMap=new THREE.CanvasTexture(captionCanvas);captionMap.colorSpace=THREE.SRGBColorSpace;captionMap.anisotropy=4;
  const caption=part(face,'Compass instruction',new THREE.PlaneGeometry(.163,.0227),
    new THREE.MeshBasicMaterial({map:captionMap,transparent:true,depthWrite:false,toneMapped:false}));
  caption.position.set(0,-.094,.006);
  let captionText='';
  function legend(text){
    caption.visible=Boolean(text);
    if(text===captionText)return;
    captionText=text;
    const ctx=captionCanvas.getContext('2d');
    ctx.clearRect(0,0,704,98);
    ctx.font='italic 60px Baskerville, Georgia, serif';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.shadowColor='#0c1d27';ctx.shadowBlur=5;ctx.fillStyle='#e5d6b6';ctx.fillText(text,352,52);
    captionMap.needsUpdate=true;
  }

  const card=new THREE.Group();card.name='Fortune card';face.add(card);card.visible=false;
  const cardWidth=.093,cardHeight=.186,corner=.0028;
  const shape=new THREE.Shape();
  const l=-cardWidth*.5,r=-l,b=-cardHeight*.5,t=-b;
  shape.moveTo(l+corner,b);shape.lineTo(r-corner,b);shape.quadraticCurveTo(r,b,r,b+corner);
  shape.lineTo(r,t-corner);shape.quadraticCurveTo(r,t,r-corner,t);shape.lineTo(l+corner,t);
  shape.quadraticCurveTo(l,t,l,t-corner);shape.lineTo(l,b+corner);shape.quadraticCurveTo(l,b,l+corner,b);
  const edge=part(card,'Gilt card stock',new THREE.ExtrudeGeometry(shape,{depth:.00085,bevelEnabled:false,curveSegments:3}),bronze);
  edge.position.z=-.00045;
  const artGeo=new THREE.ShapeGeometry(shape,3),vertices=artGeo.attributes.position,uv=artGeo.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,vertices.getX(i)/cardWidth+.5,vertices.getY(i)/cardHeight+.5);
  const painted=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false});
  const cardFront=part(card,'Chinese card face',artGeo,painted);cardFront.position.z=.00055;
  const backing=new THREE.MeshBasicMaterial({color:0x142732,toneMapped:false});
  const cardBack=part(card,'Fortune cover on reverse',artGeo,backing);
  cardBack.rotation.y=halfTurn;cardBack.position.z=-.00058;
  function bindCover(){
    return props.prepareFortuneArt().then(img=>{
      if(!img||backing.map)return;
      const texture=new THREE.Texture(img);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;texture.needsUpdate=true;
      backing.map=texture;backing.color.set(0xffffff);backing.needsUpdate=true;
    });
  }
  async function prepareCompass(){
    textureReady=await reference.prepare();
    return textureReady;
  }

  // At takeoff the card occupies just the undistorted portrait in the printed
  // film. Its surrounding light stays on the turning leaf as the card lifts.
  const launch=props.fortuneVersoPoint(.5,.5,new THREE.Vector3());
  const axisX=props.fortuneVersoPoint(.505,.5,new THREE.Vector3()).sub(launch).normalize();
  const axisY=new THREE.Vector3(0,0,-1),axisZ=new THREE.Vector3().crossVectors(axisX,axisY).normalize();
  const launchQ=new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(axisX,axisY,axisZ));
  const inverseFace=face.quaternion.clone().invert();
  launch.addScaledVector(axisZ,.0008).sub(face.position).applyQuaternion(inverseFace);
  launchQ.premultiply(inverseFace);
  let filmTexture=null,filmAspect=.5,filmOpacity=0;
  const {stars,uniforms}=skyStars(THREE);root.add(stars);
  root.traverse(node=>{node.raycast=()=>{};}); // Page navigation still uses the physical leaves.
  const origin=new THREE.Vector3(),direction=new THREE.Vector3(),localTip=new THREE.Vector3(),localHit=new THREE.Vector3();
  const inverse=new THREE.Matrix4(),held=new THREE.Matrix4(),tempMatrix=new THREE.Matrix4();
  // Both the landed card and the painted eye must remain reachable on the
  // same page. Its lower edge sits above the printed navigation.
  const one=new THREE.Vector3(1,1,1),rest=new THREE.Vector3(-.061,.007,stamp.z+.0016);
  const cardStart=new THREE.Vector3(),cardStartQ=new THREE.Quaternion(),cardStartScale=new THREE.Vector3();
  const pickingPoint=new THREE.Vector3(),result={kind:'',point:new THREE.Vector3(),angle:0,near:false};
  const clamp=THREE.MathUtils.clamp,smooth=t=>THREE.MathUtils.smootherstep(t,0,1);
  const flightTilt=new THREE.Quaternion(),flightEuler=new THREE.Euler();
  const fxState={phase:'spinning',id:null,reducedMotion:false,progress:0,angle:0};
  let visible=false,phase='',skyTime=0,holding=false,returning=-1;
  let lift=0,preparingAge=0,reducedMotion=false;
  const throws=new Set();
  const throwPose=new THREE.Matrix4(),throwAt=new THREE.Vector3(),throwRotation=new THREE.Quaternion();
  const throwRoll=new THREE.Quaternion(),throwEuler=new THREE.Euler();
  const throwLocalVelocity=new THREE.Vector3();


  function setVisible(value){
    value=Boolean(value);
    if(value===visible)return;
    if(!value)for(const flight of throws)finishThrow(flight);
    root.visible=visible=value;
    phase='';lift=0;poseLatched=false;preparingAge=0;retryVisible=false;fx.reset();
    holding=false;returning=-1;card.visible=shadow.visible=halo.visible=false;
    filmOpacity=0;props.setFortuneFilm(null);props.setFortuneLoadRange();
    if(value){void bindCover();dial.visible=false;caption.visible=false;}
  }
  function setCard(texture){
    if(painted.map!==texture){painted.map=texture;painted.needsUpdate=true;}
  }
  function setVideo(texture,aspect=.5){
    filmTexture=texture;
    if(texture)filmAspect=aspect>0&&Number.isFinite(aspect)?aspect:.5;
    else props.setFortuneFilm(null);
  }
  function applyWorld(object,matrix){
    object.parent.updateWorldMatrix(true,false);
    inverse.copy(object.parent.matrixWorld).invert();
    tempMatrix.multiplyMatrices(inverse,matrix).decompose(object.position,object.quaternion,object.scale);
    object.updateMatrixWorld();
  }
  function settleStart(){
    cardStart.copy(card.position);cardStartQ.copy(card.quaternion);cardStartScale.copy(card.scale);
  }
  function cardMatrix(out){card.updateWorldMatrix(true,false);return out.copy(card.matrixWorld);}
  function holdCard(matrix){
    if(!matrix)return releaseCard();
    if(!visible||phase!=='result'||!painted.map)return;
    holding=true;returning=-1;held.copy(matrix);applyWorld(card,held);
  }
  function finishThrow(flight){
    if(!throws.delete(flight))return;
    clearTimeout(flight.expiry);
    flight.object.removeFromParent();
    for(const part of flight.object.children){
      part.material.map=null;
      part.material.dispose();
    }
    // The flight owns its transferred front texture. All geometries and the
    // common reverse image are still owned by the book and are reused.
    if(flight.texture!==painted.map&&![...throws].some(other=>other.texture===flight.texture)){
      flight.texture.dispose();
    }
  }
  function throwCard(worldVelocity){
    if(!holding||!visible||phase!=='result'||!painted.map||!worldVelocity)return false;
    const {x,y,z}=worldVelocity,speed=Math.hypot(x,y,z);
    if(!Number.isFinite(speed)||speed<.001)return false;
    let room=props.book;
    while(room.parent)room=room.parent;
    if(room===props.book)return false;

    const object=card.clone(true);
    object.name='Thrown Fortune card';object.visible=true;
    for(const piece of object.children){
      piece.material=piece.material.clone();
      piece.material.transparent=true;
      piece.material.depthWrite=false;
      piece.raycast=()=>{};
    }
    const start=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3();
    cardMatrix(throwPose).decompose(start,rotation,scale);
    room.add(object);applyWorld(object,throwPose);
    const velocity=new THREE.Vector3(x,y,z).multiplyScalar(Math.min(speed,3.5)/speed);
    throwLocalVelocity.copy(velocity).applyQuaternion(throwRoll.copy(rotation).invert());
    const sign=throwLocalVelocity.x<0?-1:1;
    const duration=2.5;
    const flight={
      object,start,rotation,scale,velocity,texture:painted.map,reduced:reducedMotion,
      spin:sign*(1.25+.65*velocity.length()),duration,born:performance.now(),expiry:0
    };
    if(flight.reduced)velocity.multiplyScalar(.36);
    throws.add(flight);
    // Detach before returning ownership to the reader: a subsequent draw may
    // immediately replace the card on the paper while this face is still aloft.
    holding=false;returning=-1;card.visible=false;setCard(null);
    flight.expiry=setTimeout(()=>finishThrow(flight),duration*1000);
    return true;
  }
  function updateThrows(now){
    for(const flight of throws){
      const t=(now-flight.born)*.001;
      if(t>=flight.duration){finishThrow(flight);continue;}
      const travel=-Math.expm1(-1.32*t)/1.32;
      throwAt.copy(flight.start).addScaledVector(flight.velocity,travel);
      const flutter=flight.reduced?0:Math.sin(3.0*t)*travel*Math.exp(-.65*t);
      throwAt.y+=(flight.reduced ? .2 : 1)*(.035*travel-.15*t*t/(1+.24*t));
      throwEuler.set(.24*flutter,-.34*flutter,flight.spin*travel*(flight.reduced ? .09 : 1),'ZYX');
      throwRotation.copy(flight.rotation).multiply(throwRoll.setFromEuler(throwEuler));
      applyWorld(flight.object,throwPose.compose(throwAt,throwRotation,flight.scale));
      const fadeFrom=flight.reduced ? .15 : .50;
      const alpha=1-smooth((t/flight.duration-fadeFrom)/(1-fadeFrom));
      for(const piece of flight.object.children)piece.material.opacity=alpha;
    }
  }
  function releaseCard(){
    if(!holding)return;
    holding=false;settleStart();returning=0;
  }
  function placeCard(progress){
    const ease=smooth(progress);
    card.position.lerpVectors(cardStart,rest,ease);
    card.position.z+=.012*Math.sin(halfTurn*ease);
    card.quaternion.copy(cardStartQ).slerp(identity,ease);
    card.scale.lerpVectors(cardStartScale,one,ease);
  }
  const identity=new THREE.Quaternion();

  function flyFromVerso(progress){
    const t=smooth(progress),arch=Math.sin(halfTurn*t);
    card.position.lerpVectors(launch,rest,t);
    card.position.y+=.009*arch;
    card.position.z+=.063*arch;
    flightTilt.setFromEuler(flightEuler.set(.11*arch,-.42*arch,.085*arch));
    card.quaternion.copy(launchQ).slerp(identity,t).multiply(flightTilt);
    const portraitWidth=Math.min(.260,.338*filmAspect);
    card.scale.setScalar(THREE.MathUtils.lerp(portraitWidth/cardWidth,1,t));
  }
  function update(dt,view){
    if(!visible)return;
    const reduced=Boolean(view.reducedMotion);
    reducedMotion=reduced;
    if(throws.size)updateThrows(performance.now());
    dt=clamp(dt,0,.12);
    skyTime+=dt;uniforms.time.value=reduced?0:skyTime*.83;
    if(phase!==view.phase){
      const previous=phase;phase=view.phase;
      if(previous==='spinning')fx.reset();
      if(phase==='revealing'){holding=false;returning=-1;}
    }
    if(phase==='rising')lift=smooth(view.riseProgress||0);
    else if(raisedPhases.has(phase))lift=1;
    else if(phase==='playing')lift=Math.max(0,lift-dt/(reduced ? .08 : .48));
    else lift=0;
    dial.visible=textureReady&&lift>.0001;
    shadow.visible=halo.visible=dial.visible;
    if(dial.visible){
      if(!poseLatched){alignRaisedDial(view);poseLatched=true;}
      const scale=smallScale+(raisedScale-smallScale)*lift;
      dial.scale.setScalar(scale);
      dial.position.lerpVectors(printCentre,readyCentre,lift);
      dial.quaternion.slerpQuaternions(identity,raisedPose,lift);
      shadow.scale.setScalar(scale);shadow.material.opacity=.64-.17*lift;
      shadow.position.set(dial.position.x+.003*lift,dial.position.y-.015*lift,printCentre.z+.001);
      halo.scale.setScalar(scale/raisedScale);
      halo.position.lerpVectors(printCentre,haloCentre,lift);
      haloMaterial.uniforms.strength.value=.79*lift*lift;
      reference.setAngle(view.angle||0);
      if(phase==='spinning'){
        fxState.id=view.outcome;fxState.progress=view.spinProgress;fxState.angle=restAngle+(view.angle||0);
        fxState.reducedMotion=reduced;fx.update(dt,fxState);
      }
    }else poseLatched=false;
    preparingAge=view.preparingCompass?preparingAge+dt:0;
    retryVisible=(phase==='cover'||phase==='result')&&!view.preparingCompass&&view.compassLoadFailed;
    if(retryVisible)legend('Tap the eye to retry');
    else if(phase==='blocked'||phase==='error')legend(phase==='blocked'?'Play film':'Retry');
    else if(phase==='ready')legend('Turn the needle');
    else legend('');
    if(view.mediaWaiting&&Number.isFinite(view.mediaProgress)){
      props.setFortuneLoadRange(0,clamp(view.mediaProgress,0,1));
    }else if(view.mediaWaiting||preparingAge>.6){
      // A travelling dash denotes an unknown total. Keep it still for readers
      // who prefer reduced motion, and never invent a download percentage.
      const start=reduced?.36:.36*(1-Math.cos(skyTime*3.1));
      props.setFortuneLoadRange(start,start+.28);
    }else props.setFortuneLoadRange();
    // Keep the operating hint clear of both the lower brass lip and its halo.
    const aboveDial=phase==='ready';
    caption.position.set(stamp.x,aboveDial ? .078 : -.093,.003);
    if(filmTexture&&(phase==='playing'||view.holdFinalFrame)){
      filmOpacity=reduced?1:Math.min(1,filmOpacity+dt/.32);
      props.setFortuneFilm(filmTexture,filmAspect,smooth(filmOpacity));
    }else if(phase==='revealing'&&painted.map){
      filmOpacity=1-Math.min(1,view.landingProgress/.55);
      props.setFortuneFilm(painted.map,filmAspect,smooth(filmOpacity),true);
    }else{
      filmOpacity=0;props.setFortuneFilm(null);
    }
    uniforms.strength.value=1-smooth(filmOpacity);
    stars.visible=filmOpacity<1;
    card.visible=(phase==='revealing'||phase==='result')&&Boolean(painted.map);
    if(phase==='revealing')flyFromVerso(reduced?1:view.landingProgress);
    if(phase==='result'){
      if(holding)applyWorld(card,held);
      else if(returning>=0){
        returning=reduced?1:Math.min(1,returning+dt/.37);placeCard(returning);
        if(returning>=1){returning=-1;onCardReturned?.();}
      }else{card.position.copy(rest);card.quaternion.identity();card.scale.copy(one);}
    }
  }

  // Input uses the same recto, dial and card transforms as the drawn surfaces.
  // Near touch is bounded in world space, so a resting wrist cannot select
  // through a page. A controller ray is still available outside touching reach.
  function intersectPlane(object,ray,near,slab){
    object.updateWorldMatrix(true,false);
    inverse.copy(object.matrixWorld).invert();
    if(near){
      localTip.copy(near).applyMatrix4(inverse);
      if(Math.abs(localTip.z)<slab){localHit.copy(localTip);localHit.z=0;return true;}
    }
    if(!ray?.ray)return false;
    origin.copy(ray.ray.origin).applyMatrix4(inverse);
    direction.copy(ray.ray.direction).transformDirection(inverse);
    if(Math.abs(direction.z)<.00001)return false;
    const distance=-origin.z/direction.z;
    if(distance<0)return false;
    localHit.copy(origin).addScaledVector(direction,distance);
    if(Number.isFinite(ray.far)||ray.near){
      pickingPoint.copy(localHit).applyMatrix4(object.matrixWorld);
      const worldDistance=pickingPoint.distanceTo(ray.ray.origin);
      if(worldDistance<ray.near||worldDistance>ray.far)return false;
    }
    return true;
  }
  function resultAt(kind,object){
    result.kind=kind;result.point.copy(localHit).applyMatrix4(object.matrixWorld);return result;
  }
  function angleAt(ray,near=null){
    const nearDial=near&&intersectPlane(dial,null,near,.065)&&Math.hypot(localHit.x,localHit.y)<radius*1.8;
    if(!nearDial&&!intersectPlane(dial,ray,null,0))return null;
    if(Math.hypot(localHit.x,localHit.y)<.003)return null;
    return reference.angleAtPoint(localHit.x,localHit.y);
  }
  function pickInput(ray,near){
    if(phase==='result'&&card.visible&&intersectPlane(card,ray,near,.036)&&
      Math.abs(localHit.x)<cardWidth*.5+.005&&Math.abs(localHit.y)<cardHeight*.5+.004)return resultAt('card',card);
    if((phase==='cover'||phase==='result')&&intersectPlane(face,ray,near,.034)){
      // The whole painted iris responds, including with direct fingertip input.
      const x=(localHit.x-stamp.x)/.045,y=(localHit.y-stamp.y)/.039;
      if(x*x+y*y<=1||(retryVisible&&Math.abs(localHit.x-caption.position.x)<.073&&
        Math.abs(localHit.y-caption.position.y)<.012))return resultAt('redraw',face);
    }
    if(phase==='error'||phase==='blocked'){
      if(intersectPlane(face,ray,near,.045)&&Math.abs(localHit.x)<.097&&localHit.y>-.103&&localHit.y<.086)
        return resultAt('resume',face);
    }
    if(!dial.visible||!intersectPlane(dial,ray,near,.060))return null;
    if(phase!=='ready'||!reference.hitsNeedle(localHit.x,localHit.y))return null;
    result.angle=reference.angleAtPoint(localHit.x,localHit.y);
    return resultAt('needle',dial);
  }
  function pick(ray,near=null){
    if(!visible)return null;
    if(near&&pickInput(null,near)){result.near=true;return result;}
    if(ray&&pickInput(ray,null)){result.near=false;return result;}
    return null;
  }
  function requestPoint(kind,out){
    if(!visible)return null;
    if(kind==='card'&&phase==='result'&&card.visible&&painted.map)return card.localToWorld(out.set(0,0,.001));
    if(kind==='resume'&&(phase==='blocked'||phase==='error'))return face.localToWorld(out.set(0,-.092,.009));
    if(kind==='redraw'&&(phase==='cover'||phase==='result'))return face.localToWorld(out.copy(printCentre));
    if(kind==='needle'&&phase==='ready')return dial.localToWorld(reference.needlePoint(out));
    return null;
  }
  return {setVisible,setCard,setVideo,prepareCompass,update,pick,angleAt,requestPoint,cardMatrix,holdCard,releaseCard,throwCard};
}
