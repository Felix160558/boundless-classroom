import * as THREE from './three.module.min.js';
import {prepareHeadMesh,bindHead,createTeacherPresence,TEACHER_WARM_SMILE_PEAK} from './cat-presence.js?v=smile-contour-82';
import {createTeacherArm} from './cat-teacher-arm.js?v=teacher-motion-59';
import {attachTeacherAccessories} from './cat-teacher-accessories.js?v=teacher-face-53';
import {repairTeacherSleeve} from './cat-teacher-sleeve.js?v=teacher-detail-52';

import {createBoardPointMotion} from './cat-board-point.js';
import {loadPointGeometry} from './cat-point-geometry.js';

const VERSION='refined-cat-22';
const TOPOLOGY_VERSION='fluid-cat-6';
const ease=x=>{const t=THREE.MathUtils.clamp(x,0,1);return t*t*t*(t*(t*6-15)+10);};
function envelope(t,attack,hold,release){
  if(t<0)return 0;
  if(t<attack)return ease(t/attack);
  if(t<attack+hold)return 1;
  return 1-ease((t-attack-hold)/release);
}
// Critically damped weights retain their position AND velocity when interrupted.
function approach(state,target,dt,tau){
  const omega=2/tau,decay=Math.exp(-omega*dt),offset=state.value-target;
  const step=(state.velocity+omega*offset)*dt;
  state.velocity=(state.velocity-omega*step)*decay;
  state.value=THREE.MathUtils.clamp(target+(offset+step)*decay,0,1);
}

// The supplied texture's real lip seam: two sloping branches below the philtrum.
// Open the mesh at that seam, keeping original vertex IDs for the fur anchors.
const mouthProfile={center:-.0024,width:.021,y(x){const d=x+.0024;return .08085268-.61131492*Math.abs(d)-1.65960438*d*d+.01470566*d;}};
function splitLipSeam(mesh){
  const geometry=mesh.geometry;
  const attributes=Object.entries(geometry.attributes).map(([name,a])=>({name,size:a.itemSize,values:Array.from({length:a.count*a.itemSize},(_,i)=>a[['getX','getY','getZ','getW'][i%a.itemSize]](Math.floor(i/a.itemSize)))}));
  const morphs=(geometry.morphAttributes.position||[]).map(a=>({size:3,values:Array.from({length:a.count*3},(_,i)=>a[['getX','getY','getZ'][i%3]](Math.floor(i/3)))}));
  const pos=attributes.find(a=>a.name==='position').values;
  const fields=[...attributes,...morphs],sides=new Map(),pairs=new Map(),index=[];
  const originalVertexCount=pos.length/3,cutTriangles=new Set();
  function triangleKey(a,b,c){
    const first=Math.min(a,b,c),last=Math.max(a,b,c),middle=a+b+c-first-last;
    return (first*originalVertexCount+middle)*originalVertexCount+last;
  }
  const sign=i=>pos[i*3+1]-mouthProfile.y(pos[i*3]);
  function edge(a,b){
    if(a>b)[a,b]=[b,a];const key=a+':'+b;
    if(pairs.has(key))return pairs.get(key);
    const fa=sign(a);let lo=0,hi=1;
    for(let k=0;k<18;k++){
      const t=(lo+hi)/2,x=pos[a*3]+(pos[b*3]-pos[a*3])*t,y=pos[a*3+1]+(pos[b*3+1]-pos[a*3+1])*t;
      if((y-mouthProfile.y(x)>=0)===(fa>=0))lo=t;else hi=t;
    }
    const t=(lo+hi)/2,upper=pos.length/3;
    for(const field of fields){for(let k=0;k<field.size;k++)field.values.push(field.values[a*field.size+k]*(1-t)+field.values[b*field.size+k]*t);}
    const lower=pos.length/3;
    for(const field of fields){for(let k=0;k<field.size;k++)field.values.push(field.values[upper*field.size+k]);}
    sides.set(upper,1);sides.set(lower,-1);const pair={upper,lower,x:pos[upper*3]};pairs.set(key,pair);return pair;
  }
  function part(tri,upper){
    const polygon=[];
    for(let i=0;i<3;i++){
      const a=tri[i],b=tri[(i+1)%3],ina=upper?sign(a)>=0:sign(a)<0,inb=upper?sign(b)>=0:sign(b)<0;
      if(ina)polygon.push(a);
      if(ina!==inb){const pair=edge(a,b);polygon.push(upper?pair.upper:pair.lower);}
    }
    for(let i=1;i<polygon.length-1;i++)index.push(polygon[0],polygon[i],polygon[i+1]);
  }
  const original=geometry.index;
  for(let i=0;i<original.count;i+=3){
    const tri=[original.getX(i),original.getX(i+1),original.getX(i+2)],f=tri.map(sign);
    const local=tri.every(v=>Math.abs(pos[v*3]-mouthProfile.center)<.030&&pos[v*3+2]>.100&&pos[v*3+2]<.126);
    if(local&&Math.min(...f)<0&&Math.max(...f)>=0){
      cutTriangles.add(triangleKey(...tri));part(tri,true);part(tri,false);
    }else index.push(...tri);
  }
  for(const a of attributes)geometry.setAttribute(a.name,new THREE.Float32BufferAttribute(a.values,a.size));
  geometry.morphAttributes.position=morphs.map(a=>new THREE.Float32BufferAttribute(a.values,3));
  geometry.setIndex(index);geometry.computeBoundingBox();geometry.computeBoundingSphere();
  const seam=[...pairs.values()].filter(p=>Math.abs(p.x-mouthProfile.center)<=mouthProfile.width+.001).sort((a,b)=>a.x-b.x);
  mesh.userData.mouthSeam={crosses:(a,b,c)=>cutTriangles.has(triangleKey(a,b,c))};
  return {sides,seam};
}

// Interior follows the actual lip edges. The original face occludes it naturally.
function createOralDetail(mesh,seam){
  const detail=new THREE.Group();detail.name='Connected lips and oral lining';detail.visible=false;mesh.add(detail);
  const segments=64,rows=12,points=new Float32Array((segments+1)*(rows+1)*3),colors=[],indices=[];
  const inner=new THREE.Color(0x42282b),edgeColor=new THREE.Color(0x93655e),color=new THREE.Color();
  for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++){
    color.copy(edgeColor).lerp(inner,Math.sin(j/rows*Math.PI));colors.push(color.r,color.g,color.b);
    if(i<segments&&j<rows){const a=j*(segments+1)+i,b=a+segments+1;indices.push(a,b,a+1,a+1,b,b+1);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(points,3).setUsage(THREE.DynamicDrawUsage));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setIndex(indices);
  const pocket=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false}));pocket.frustumCulled=false;detail.add(pocket);
  const samples=[];
  function binding(x){
    let k=0;while(k<seam.length-2&&seam[k+1].x<x)k++;
    const a=seam[k],b=seam[Math.min(seam.length-1,k+1)];
    return {a,b,t:THREE.MathUtils.clamp((x-a.x)/Math.max(.000001,b.x-a.x),0,1)};
  }
  for(let i=0;i<=segments;i++)samples.push(binding(mouthProfile.center+mouthProfile.width*(i/segments*2-1)));
  const a=new THREE.Vector3(),b=new THREE.Vector3(),upper=new THREE.Vector3(),lower=new THREE.Vector3();
  function read(bind,side,out){mesh.getVertexPosition(bind.a[side],a);mesh.getVertexPosition(bind.b[side],b);return out.copy(a).lerp(b,bind.t);}
  const teeth=[];
  for(const side of [-1,1]){
    const profile=[[0,-.0025],[.00017,-.00245],[.00043,-.00215],[.00068,-.0014],[.00086,-.0004],[.0009,0],[0,.0002]].map(p=>new THREE.Vector2(...p));
    const toothGeometry=new THREE.LatheGeometry(profile,32);toothGeometry.rotateZ(side*-.10);
    const tooth=new THREE.Mesh(toothGeometry,new THREE.MeshBasicMaterial({color:0xf1e0c6,toneMapped:false}));
    tooth.name=side<0?'Left upper canine':'Right upper canine';tooth.frustumCulled=false;detail.add(tooth);teeth.push({tooth,bind:binding(mouthProfile.center+side*.007)});
  }
  return amount=>{
    detail.visible=amount>.012;if(!detail.visible)return;
    for(let i=0;i<=segments;i++){
      read(samples[i],'upper',upper);read(samples[i],'lower',lower);
      const depth=.0065*Math.pow(Math.sin(Math.PI*i/segments),.5);
      for(let j=0;j<=rows;j++){
        const t=j/rows,k=(j*(segments+1)+i)*3;
        points[k]=THREE.MathUtils.lerp(upper.x,lower.x,t);
        points[k+1]=THREE.MathUtils.lerp(upper.y,lower.y,t);
        points[k+2]=THREE.MathUtils.lerp(upper.z,lower.z,t)-.00012-depth*Math.sin(Math.PI*t);
      }
    }
    geometry.attributes.position.needsUpdate=true;
    for(const {tooth,bind} of teeth){
      read(bind,'upper',upper);read(bind,'lower',lower);
      const visibleLength=THREE.MathUtils.clamp((upper.y-lower.y-.00055)/.0026,0,1);
      tooth.visible=amount>.29&&visibleLength>.2;
      if(!tooth.visible)continue;
      tooth.scale.y=visibleLength;
      tooth.position.copy(upper);tooth.position.y+=.00065;tooth.position.z-=.0022;
    }
  };
}

// Local jaw and lip shapes share the original face and its texture.
// Install before the first draw: eyes, nose, glasses and head scale stay fixed.
function createSpeechMouth(mesh){
  const {sides,seam}=splitLipSeam(mesh);
  const geometry=mesh.geometry,position=geometry.getAttribute('position');
  const opening=new Float32Array(position.count*3),rounding=new Float32Array(position.count*3);
  const spreading=new Float32Array(position.count*3),pressing=new Float32Array(position.count*3);
  const tucking=new Float32Array(position.count*3),smileCorners=new Float32Array(position.count*3);
  const smooth=(a,b,x)=>{const t=THREE.MathUtils.clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);};
  const center=mouthProfile.center;
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i),offset=i*3;
    const lipHeight=mouthProfile.y(x),below=sides.has(i)?sides.get(i)<0:y<lipHeight;
    const sideWeight=1-smooth(.55,1,Math.abs(x-center)/mouthProfile.width);
    const weight=below?sideWeight*smooth(.025,.054,y)*smooth(.075,.103,z):0;
    // A small jaw hinge carries the lower lip and chin together; corners taper.
    const angle=.076*weight,dy=y-.052,dz=z-.030;
    opening[offset+1]=Math.cos(angle)*dy-Math.sin(angle)*dz-dy;
    opening[offset+2]=Math.sin(angle)*dy+Math.cos(angle)*dz-dz;
    const radius=((x-center)/.030)**2+((y-.076)/.026)**2;
    const mask=Math.pow(Math.max(0,1-radius),3)*smooth(.100,.114,z);
    rounding[offset]=-.099*(x-center)*mask;rounding[offset+2]=.00099*mask;
    const lipBand=(1-smooth(.001,.009,Math.abs(y-lipHeight)))*sideWeight*smooth(.101,.112,z);
    // Both copies of a seam vertex receive the same shape, so a closed
    // jaw stays joined even when the corners widen or the lips press together.
    spreading[offset]=.065*(x-center)*lipBand;
    pressing[offset+1]=.22*(lipHeight-y)*lipBand;pressing[offset+2]=.00031*lipBand;
    // The painted Y extends beyond the jaw opening into a faint crease.
    // Keep the lift through that crease before blending back into the muzzle.
    const lateral=Math.abs(x-center);
    const cornerLine=lipHeight+.26*Math.max(0,lateral-.014);
    const distanceToLine=Math.abs(y-cornerLine);
    const cornerIn=smooth(.007,.022,lateral);
    const corner=cornerIn*(1-smooth(.028,.039,lateral))*
      (1-smooth(.002,.020,distanceToLine))*smooth(.092,.106,z);
    const curl=smooth(.019,.034,lateral);
    const tail=cornerIn*(1-smooth(.038,.053,lateral))*
      (1-smooth(.002,.020+.014*curl,distanceToLine))*
      smooth(.092-.007*curl,.106-.012*curl,z);
    smileCorners[offset]=.0032*Math.sign(x-center)*corner;
    smileCorners[offset+1]=(.0095+.0085*curl)*tail;
    if(below&&!sides.has(i)){
      const depth=lipHeight-y;
      // The duplicated lip edge stays stationary in this shape. Only the
      // narrow strip beneath it curls in, fading out before the mouth corners.
      const lowerLip=smooth(.00025,.0022,depth)*(1-smooth(.0025,.0068,depth));
      tucking[offset+2]=-.00135*lowerLip*sideWeight*smooth(.102,.114,z);
    }
  }
  const originalNames={...mesh.morphTargetDictionary},originalWeights=[...(mesh.morphTargetInfluences||[])];
  const targets=geometry.morphAttributes.position;
  const openIndex=targets.length,roundIndex=openIndex+1,spreadIndex=openIndex+2,pressIndex=openIndex+3;
  const tuckIndex=pressIndex+1,smileIndex=tuckIndex+1;
  for(const target of [opening,rounding,spreading,pressing,tucking,smileCorners])targets.push(new THREE.BufferAttribute(target,3));
  geometry.morphTargetsRelative=true;mesh.updateMorphTargets();
  mesh.morphTargetDictionary={...originalNames,SpeechOpen:openIndex,SpeechRound:roundIndex,SpeechSpread:spreadIndex,
    SpeechPress:pressIndex,SpeechLowerTuck:tuckIndex,SmileCorners:smileIndex};
  originalWeights.forEach((value,index)=>{mesh.morphTargetInfluences[index]=value;});
  const open={value:0,velocity:0},round={value:0,velocity:0};
  const spread={value:0,velocity:0},press={value:0,velocity:0},tuck={value:0,velocity:0};
  const oralDetail=seam.length>1?createOralDetail(mesh,seam):()=>{};
  let audioLevel=null,energy=0,peak=.065,quiet=0,voiced=false,heardSpeech=false;
  let active=false,paused=false,time=0,started=0,boundary=-100,dipUntil=-100,speechText='',boundaryStress=0;
  let tuckReady=false,tuckAt=-Infinity,nextTuck=-Infinity;
  function setSpeech(event={}){
    if(event.type==='start'){
      active=true;paused=false;started=time;boundary=-100;dipUntil=-100;boundaryStress=0;speechText=String(event.text||'');
      audioLevel=typeof event.audioLevel==='function'?event.audioLevel:null;
      voiced=false;energy=0;peak=.065;quiet=0;heardSpeech=false;tuckReady=false;tuckAt=-Infinity;
    }
    else if(event.type==='stop'||event.type==='interrupt'){
      active=false;paused=false;audioLevel=null;voiced=false;heardSpeech=false;energy=0;tuckReady=false;tuckAt=-Infinity;
    }
    else if(event.type==='pause'){paused=true;voiced=false;energy=0;quiet=0;tuckReady=false;tuckAt=-Infinity;}
    else if(event.type==='resume'){active=true;paused=false;}
    else if(event.type==='boundary'&&active&&!paused){
      boundary=time;
      const index=Number.isFinite(event.charIndex)?event.charIndex:0;
      const before=String(event.text||speechText).slice(Math.max(0,index-3),index).trimEnd();
      const phrase=speechText.slice(index,index+14);
      boundaryStress=/[!！?？]|重点|关键|记住|注意|important|remember|key\b/i.test(phrase)?.85:((index*13+(speechText.charCodeAt(index)||0))%11<2?.55:.12);
      if(event.name==='sentence'||/[。！？.!?]$/.test(before))dipUntil=time+.12;
      else if(/[，,；;：:]$/.test(before))dipUntil=time+.065;
    }
  }
  function move(state,target,dt,tau){
    approach(state,target,dt,tau);
    if(target===0&&state.value<.0003&&Math.abs(state.velocity)<.008){state.value=0;state.velocity=0;}
  }
  function update(dt,reducedMotion,xr,smile=0){
    time+=dt;
    let jaw=0,curl=0,width=0,seal=0,lowerTuck=0;
    if(active&&!paused){
      const level=audioLevel?.();
      if(Number.isFinite(level)){
        // RMS controls only the dynamics of a connected jaw movement. A small
        // deadband and brief hold preserve light speech and avoid jittering shut.
        const sample=THREE.MathUtils.clamp(level,0,1);
        energy+=(sample-energy)*(-Math.expm1(-dt/(sample>energy?.028:.065)));
        peak=Math.max(.058,energy,peak*Math.exp(-dt/1.8));
        if(sample>=(voiced?.0045:.007)){
          quiet=0;voiced=true;heardSpeech=true;
        }else{
          quiet+=dt;
          if(quiet>.062)voiced=false;
        }
        if(voiced){
          const strength=ease(Math.sqrt(THREE.MathUtils.clamp((energy-.004)/(peak-.004),0,1)));
          jaw=.085+.765*strength;
          const shape=(strength-.46)/.54;
          curl=.14*ease(-shape/.8);
          width=.17*ease(shape);
          // Use an occasional release from a crest into a quieter, still
          // audible sound. RMS alone does not identify a particular phoneme.
          if(strength>.66&&sample>=energy)tuckReady=true;
          if(tuckReady&&strength<.55&&sample<energy*.8){
            tuckReady=false;
            if(time>=nextTuck&&sample>=.0045){tuckAt=time;nextTuck=time+1.4;}
          }
          lowerTuck=.21*envelope(time-tuckAt,.058,.055,.126)*smooth(.12,.31,strength)*(1-smooth(.45,.67,open.value));
        }else if(heardSpeech){
          tuckReady=false;tuckAt=-Infinity;
          seal=.32*envelope(quiet-.062,.055,.048,.12);
        }
      }else{
        // System voices may expose timing boundaries but have no audio samples.
        // Keep an approximate, restrained movement without claiming phonemes.
        const t=Math.max(0,time-started),phase=Math.PI*2*(3.55*t+.043*Math.sin(1.8*t)+.024*Math.sin(.73*t));
        const syllable=Math.pow(.5-.5*Math.cos(phase),1.3),accent=boundaryStress*Math.exp(-Math.max(0,time-boundary)*11);
        const dip=time<dipUntil?.24:1,onset=ease(t/.18)*dip;
        jaw=onset*(.10+.47*syllable+.11*accent)*(.88+.10*Math.sin(2.1*t));
        curl=onset*.13*(.55+.45*Math.sin(2.3*t+.5));
        width=onset*.06*syllable;
      }
    }
    const scale=reducedMotion?.35:xr?.78:1;
    const jawTarget=jaw*scale,closingTime=active&&!paused&&voiced?.108:.083;
    const smileShape=smooth(.22,TEACHER_WARM_SMILE_PEAK,smile);
    const lipScale=scale*(1-.58*smileShape);
    move(open,jawTarget,dt,jawTarget>open.value?.056:closingTime);
    move(round,curl*lipScale,dt,.095);
    move(spread,width*lipScale,dt,.11);
    move(tuck,lowerTuck*lipScale,dt,.09);
    move(press,seal*lipScale,dt,.10);
    const detailTotal=round.value+spread.value+press.value+tuck.value;
    const blend=detailTotal>.45?.45/detailTotal:1;
    mesh.morphTargetInfluences[openIndex]=open.value;
    mesh.morphTargetInfluences[roundIndex]=round.value*blend;
    mesh.morphTargetInfluences[spreadIndex]=spread.value*blend;
    mesh.morphTargetInfluences[pressIndex]=press.value*blend;
    mesh.morphTargetInfluences[tuckIndex]=tuck.value*blend;
    mesh.morphTargetInfluences[smileIndex]=smileShape;
    oralDetail(open.value);
  }
  return {setSpeech,update};
}

// A soft, connected bend of the existing tail surface, anchored at its root.
// Geometry, original texture, head shape and character scale stay untouched.
export function createTailMotion(meshes,tailRig,onMotion=()=>{}){
  const mesh=meshes.find(object=>object.geometry.attributes.position.count===tailRig.vertexCount);
  if(!mesh||tailRig.assetVersion!==TOPOLOGY_VERSION)throw new Error('Tail rig does not match the teacher asset.');
  const source=mesh.geometry;
  if(source.morphAttributes.position?.length)throw new Error('The tail must attach only to the neutral body mesh.');
  // Install a fresh geometry once, then update its existing position buffer.
  // This standard BufferAttribute path also avoids adding morph layouts after a draw.
  const geometry=source.clone(),original=source.getAttribute('position');
  const values=new Float32Array(original.count*3);
  for(let i=0;i<original.count;i++){values[i*3]=original.getX(i);values[i*3+1]=original.getY(i);values[i*3+2]=original.getZ(i);}
  const position=new THREE.BufferAttribute(values,3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position',position);mesh.geometry=geometry;source.dispose();
  if(geometry.boundingBox)geometry.boundingBox.expandByScalar(.04);
  if(geometry.boundingSphere)geometry.boundingSphere.radius+=.04;
  const pivot=[.075,.07,-.075],vertices=[];
  let first=original.count,last=0,tipIndex=0,tipWeight=-1;
  for(let i=0;i<tailRig.weights.length;i+=2){
    const index=tailRig.weights[i],weight=tailRig.weights[i+1],offset=index*3;
    vertices.push({index,offset,weight,x:values[offset]-pivot[0],y:values[offset+1]-pivot[1],z:values[offset+2]-pivot[2]});
    first=Math.min(first,index);last=Math.max(last,index);
    if(weight>tipWeight){tipIndex=index;tipWeight=weight;}
  }
  const tipRest=[values[tipIndex*3],values[tipIndex*3+1],values[tipIndex*3+2]];
  mesh.userData.tailVertexSet=new Set(vertices.map(vertex=>vertex.index));
  const seed=Math.random()*Math.PI*2,seed2=Math.random()*Math.PI*2;
  let origin=null,lastReport=-Infinity,lastMode;
  return (elapsedSeconds,reducedMotion=false)=>{
    if(!Number.isFinite(elapsedSeconds))return;
    if(origin===null)origin=elapsedSeconds;
    const t=Math.max(0,elapsedSeconds-origin);
    // Closed-form wall-time motion: low FPS cannot slow the cat's clock.
    const phase=seed+.92*t+.12*Math.sin(.19*t+seed2)+.07*Math.sin(.31*t+seed);
    const envelope=1-(1+t/.7)*Math.exp(-t/.7);
    const amplitude=reducedMotion?0:envelope*(.65+.10*Math.sin(.17*t+seed)+.05*Math.sin(.29*t+seed2));
    for(const vertex of vertices){
      const {offset,weight,x,y,z}=vertex,lag=.32*weight;
      const swing=.16*amplitude*weight*Math.sin(phase-lag);
      const follow=.025*amplitude*weight*weight*Math.sin(phase-.45-lag);
      const ca=Math.cos(swing),sa=Math.sin(swing),cb=Math.cos(follow),sb=Math.sin(follow);
      const bentX=ca*x-sa*y,bentY=sa*x+ca*y;
      values[offset]=pivot[0]+cb*bentX+sb*z;
      values[offset+1]=pivot[1]+bentY;
      values[offset+2]=pivot[2]-sb*bentX+cb*z;
    }
    position.clearUpdateRanges();position.addUpdateRange(first*3,(last-first+1)*3);position.needsUpdate=true;
    const mode=reducedMotion?'reduced':'active';
    if(t-lastReport>=1||lastMode!==mode){
      lastReport=t;lastMode=mode;
      onMotion({mode,pose:tipRest.map((value,k)=>Number((values[tipIndex*3+k]-value).toFixed(6)))});
    }
  };
}

function createTeacherBreathing(mesh){
  const position=mesh.geometry.getAttribute('position');
  position.setUsage(THREE.DynamicDrawUsage);
  const anchors=[];
  for(let index=0;index<position.count;index++){
    const x=position.getX(index),y=position.getY(index),z=position.getZ(index);
    if(y<=.154||y>=.280||Math.abs(x)>=.081||z>=.062)continue;
    if(mesh.userData.tailVertexSet?.has(index)||mesh.userData.teacherArmVertexSet?.has(index))continue;
    const torso=ease((y-.154)/.042)*ease((.280-y)/.045)*ease((.081-Math.abs(x))/.035);
    const depth=ease((.062-z)/.035);
    const weight=torso*depth;
    if(weight>.001)anchors.push({index,x,z,dx:.0012*weight*x/.081,dz:.0018*weight*THREE.MathUtils.clamp(z/.070,-1,1)});
  }
  mesh.userData.teacherBreathVertexSet=new Set(anchors.map(anchor=>anchor.index));
  if(!anchors.length)return ()=>{};
  const first=anchors[0].index,last=anchors.at(-1).index;
  const amplitude={value:0,velocity:0};
  return (time,dt,{reducedMotion,xr})=>{
    const wave=.5-.5*Math.cos(Math.PI*2*(.226*time+.018*Math.sin(.48*time)));
    const previous=amplitude.value;
    approach(amplitude,reducedMotion?0:wave*(xr?.65:1),dt,.42);
    if(Math.abs(previous-amplitude.value)<.00002)return;
    for(const {index,x,z,dx,dz} of anchors){
      position.setX(index,x+dx*amplitude.value);
      position.setZ(index,z+dz*amplitude.value);
    }
    position.addUpdateRange(first*3,(last-first+1)*3);
    position.needsUpdate=true;
  };
}

// Follow the original eye surface with a curved, feathered eyelid. The frame,
// iris and original catchlights are untouched.
function createEyelid(rig,material,parent){
  const layers=[],columns=36,rows=12;
  const outward=Math.sign(rig.center[0]);
  const smooth=THREE.MathUtils.smoothstep;
  const {lerp,clamp}=THREE.MathUtils;
  const contour=Array.from({length:columns+1},(_,i)=>{
    const x=i/columns*2-1,arc=Math.sqrt(Math.max(0,1-x*x));
    const tilt=.075*x*outward;
    return {x,arc,tilt,meet:tilt+arc*(.04+.06*x*outward),sideFade:smooth(1-Math.abs(x),0,.15)};
  });
  const lidMaterial=material.clone();
  lidMaterial.vertexColors=true;lidMaterial.transparent=true;lidMaterial.depthWrite=false;
  lidMaterial.side=THREE.DoubleSide;lidMaterial.forceSinglePass=true;

  function depth(x,y){
    const g=rig.grid,u=clamp((x+1)*.5*(g-1),0,g-1),v=clamp((y+1)*.5*(g-1),0,g-1);
    const x0=Math.floor(u),y0=Math.floor(v),x1=Math.min(g-1,x0+1),y1=Math.min(g-1,y0+1);
    const a=lerp(rig.depthGrid[y0*g+x0],rig.depthGrid[y0*g+x1],u-x0);
    const b=lerp(rig.depthGrid[y1*g+x0],rig.depthGrid[y1*g+x1],u-x0);
    return lerp(a,b,v-y0);
  }

  for(const upper of [true,false]){
    const count=(columns+1)*(rows+1);
    const geometry=new THREE.BufferGeometry(),positions=new Float32Array(count*3);
    const uvs=new Float32Array(count*2),colors=new Float32Array(count*4),indices=[];
    for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
      const k=j*(columns+1)+i,t=j/rows;
      uvs[k*2]=rig.furUV[0]+contour[i].x*.0018;
      uvs[k*2+1]=rig.furUV[1]+(t-.5)*.0017;
      if(i<columns&&j<rows){const b=k+columns+1;indices.push(k,b,k+1,k+1,b,b+1);}
    }
    const xy=new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage);
    const rgba=new THREE.BufferAttribute(colors,4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position',xy);
    geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
    geometry.setAttribute('color',rgba);geometry.setIndex(indices);
    const lid=new THREE.Mesh(geometry,lidMaterial);
    lid.visible=false;lid.frustumCulled=false;parent.add(lid);
    layers.push({upper,lid,xy,rgba,positions,colors});
  }

  let oldBlink=-1,oldSmile=-1;
  return (blink,smile)=>{
    if(Math.abs(blink-oldBlink)<.0003&&Math.abs(smile-oldSmile)<.0003)return;
    oldBlink=blink;oldSmile=smile;
    const overlap=smooth(blink,.85,1);
    for(const {upper,lid,xy,rgba,positions,colors} of layers){
      const close=upper?blink:Math.pow(blink,1.22);
      const direction=upper?1:-1;
      lid.visible=close>.002||smile>.008;
      if(!lid.visible)continue;
      for(let i=0;i<=columns;i++){
        const {x,arc,tilt,meet,sideFade}=contour[i];
        const root=tilt+direction*arc;
        // A smile gathers the lower outer corner. The blink continues from
        // that curve and still meets the opposing lid at full closure.
        const squeeze=upper?.074:(.167+.066*x*outward);
        const smilingEdge=root-direction*arc*squeeze*smile;
        const edge=lerp(smilingEdge,meet,close)-direction*arc*.067*overlap;
        const onset=smooth(Math.abs(edge-root),.005,.083);
        for(let j=0;j<=rows;j++){
          const t=j/rows,k=j*(columns+1)+i;
          const y=lerp(root,edge,t),p=k*3,c=k*4;
          positions[p]=rig.center[0]+x*rig.radius[0];
          positions[p+1]=rig.center[1]+y*rig.radius[1];
          positions[p+2]=depth(x,y)+.00013*arc;
          const rim=smooth(t,.74,1);
          const tint=1-.115*rim;
          colors[c]=tint;colors[c+1]=tint;colors[c+2]=tint;
          colors[c+3]=onset*sideFade*smooth(t,0,.26)*(1-rim*(.88-.55*overlap));
        }
      }
      xy.needsUpdate=true;rgba.needsUpdate=true;
    }
  };
}

async function readModel(url,onProgress){
  let cache=null;
  try{
    const controller=navigator.serviceWorker?.controller;
    const sharedCache=new URL('./resource-cache-worker.js',import.meta.url).href;
    if('caches'in globalThis&&controller?.scriptURL!==sharedCache)cache=await caches.open('boundless-teacher-model-v1');
  }catch{}
  if(cache){
    try{const saved=await cache.match(url);if(saved)return {bytes:await saved.arrayBuffer(),cache,stored:null};}catch{}
  }
  const controller=new AbortController();let stalled;
  const keepAlive=()=>{clearTimeout(stalled);stalled=setTimeout(()=>controller.abort(),45000);};
  keepAlive();
  try{
    const response=await fetch(url,{credentials:'same-origin',priority:'low',signal:controller.signal});
    if(!response.ok)throw new Error('Model download failed: '+response.status);
    const stored=cache?response.clone():null,total=Number(response.headers.get('content-length'))||0;
    if(!response.body?.getReader)return {bytes:await response.arrayBuffer(),cache,stored};
    const reader=response.body.getReader(),chunks=[];let length=0;
    for(;;){const {value,done}=await reader.read();if(done)break;keepAlive();chunks.push(value);length+=value.length;if(total)onProgress(Math.min(99,Math.round(length/total*100)));}
    const bytes=new Uint8Array(length);let offset=0;
    for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return {bytes:bytes.buffer,cache,stored};
  }finally{clearTimeout(stalled);}
}
async function storeModel(cache,url,response){
  if(!cache||!response)return;
  try{
    await cache.put(url,response);
    const path=new URL(url).pathname;
    for(const key of await cache.keys())if(new URL(key.url).pathname===path&&key.url!==url)await cache.delete(key);
  }catch{} // Cache restrictions never prevent the normal classroom from loading.
}

export function createCatTeacher(onState=()=>{}) {
  const group=new THREE.Group();group.position.set(-2.55,.1,.35);group.rotation.y=.25;
  const bounds=new THREE.Box3(),headBounds=new THREE.Box3(),point=new THREE.Vector3();
  const materials=new Map(),morphs=[],eyelids=[];
  const smile={value:0,velocity:0},left={value:0,velocity:0},right={value:0,velocity:0};
  let model=null,body=null,head=null,bodyMeshes=[],faceMeshes=[],pending=null;
  let clock=0,inClassroom=false;
  let updateTail=()=>{},updateBreath=()=>{},updateAppearance=()=>{};
  let arm=null,speechMouth=null,speechEvent=null,headRig=null;
  const presence=createTeacherPresence(), boardPoint=createBoardPointMotion();
  const neutralBodyYaw=group.rotation.y;
  const pointDirection=new THREE.Vector3();
  let pointGeometry=null, queuedBoardPoint=null;
  function cancelIndication(){
    queuedBoardPoint=null;
    boardPoint.cancel();
  }
  function resetPoint(){
    queuedBoardPoint=null;boardPoint.reset();group.rotation.y=neutralBodyYaw;
    pointGeometry?.set(0);
  }
  function aimPoint(target,kind){
    const local=group.parent.worldToLocal(pointDirection.copy(target)).sub(group.position);
    // The free paw reaches sideways. Place it in the target plane with the book held across the chest.
    const sideTurn=Math.atan2(local.x,local.z)+Math.PI/2-neutralBodyYaw;
    const turn=Math.atan2(Math.sin(sideTurn),Math.cos(sideTurn));
    const modelCue=kind==='model';
    boardPoint.aim(THREE.MathUtils.clamp(turn,-.92,.30)*(modelCue?.52:1),
      THREE.MathUtils.clamp((1.76-local.y)*.14-.018,-.10,.12),modelCue?.25:1);
  }
  const attentionPoint=new THREE.Vector3(),eyeCenter=new THREE.Vector3(0,1.8,0),lookDirection=new THREE.Vector3();
  let hasAttention=false;
  function lookAngles(target){
    group.worldToLocal(lookDirection.copy(target)).sub(eyeCenter);
    return {yaw:Math.atan2(lookDirection.x,lookDirection.z),
      pitch:Math.atan2(-lookDirection.y,Math.hypot(lookDirection.x,lookDirection.z))};
  }
  function setAttention(target){
    hasAttention=true;attentionPoint.copy(target);
    presence.setAttention(lookAngles(target));
  }
  function indicate(target,duration,kind='board'){
    if(!inClassroom)return;
    if(kind==='board'&&!pointGeometry){
      queuedBoardPoint={target:target.clone(),until:performance.now()+4000};
      return;
    }
    if(!model)return;
    if(pointGeometry){
      if(!boardPoint.busy){aimPoint(target,kind);boardPoint.play();}
      return;
    }
    const angles=lookAngles(target);
    presence.setFocus({...angles,duration});
    arm?.indicate({...angles,duration});
  }
  const meshList=node=>{const list=[];node.traverse(object=>{if(object.isMesh)list.push(object);});return list;};
  function react(kind='tap',direction=0){
    if(!model){
      if(pending?.kind!=='tap')pending={kind,direction};
      return;
    }
    presence.react(kind);
  }
  async function load(){
    onState('teacher-loading');
    const pointAsset=loadPointGeometry().catch(error=>{
        console.warn('The pointing gesture is unavailable.',error);
        return null;
      });

    const url=new URL('./cat-teacher.glb?v='+VERSION,import.meta.url).href;
    let cached=null;
    try{
      // Downloads and decoding tools are independent of the first classroom render.
      const [download,{GLTFLoader},{MeshoptDecoder}]=await Promise.all([
        readModel(url,percent=>onState('teacher-progress',percent)),
        import('./GLTFLoader.js'),import('./meshopt_decoder.mjs')
      ]);cached=download.cache;
      const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const asset=await loader.parseAsync(download.bytes,new URL('./',import.meta.url).href);
      const teacher=asset.scene;body=teacher.getObjectByName('Body');head=teacher.getObjectByName('Face_neutral');
      if(!body||!head)throw new Error('The teacher asset is incomplete.');
      teacher.updateWorldMatrix(true,true);
      // Fit once from the neutral geometry. No expression ever changes this scale.
      bounds.setFromObject(body,true);bounds.union(headBounds.setFromObject(head,true));
      const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
      const fit=2.25/Math.max(size.y,.001);teacher.scale.setScalar(fit);
      teacher.position.set(-center.x*fit,-bounds.min.y*fit,-center.z*fit);
      head=prepareHeadMesh(head);
      teacher.traverse(object=>{
        if(!object.isMesh)return;
        object.castShadow=true;object.receiveShadow=false;
        const convert=original=>{
          if(!materials.has(original)){
            if(original.map)original.map.anisotropy=16;
            materials.set(original,new THREE.MeshBasicMaterial({map:original.map,color:original.color,side:original.side,toneMapped:false}));
          }
          return materials.get(original);
        };
        object.material=Array.isArray(object.material)?object.material.map(convert):convert(object.material);
        if(object.morphTargetInfluences?.length)morphs.push({mesh:object,index:object.morphTargetDictionary?.Smile??0});
      });
      if(!morphs.length||head.userData.eyeRig?.length!==2)throw new Error('The continuous face rig is missing.');
      for(const original of materials.keys())original.dispose();
      bodyMeshes=meshList(body);faceMeshes=meshList(head);
      repairTeacherSleeve(bodyMeshes[0]);
      speechMouth=createSpeechMouth(faceMeshes[0]);
      headRig=bindHead(faceMeshes[0]);
      if(speechEvent){speechMouth.setSpeech(speechEvent);if(speechEvent.paused)speechMouth.setSpeech({type:'pause'});}
      const faceMaterial=Array.isArray(faceMeshes[0].material)?faceMeshes[0].material[0]:faceMeshes[0].material;
      for(const rig of head.userData.eyeRig)eyelids.push(createEyelid(rig,faceMaterial,headRig.attachments));
      attachTeacherAccessories({face:faceMeshes[0],body:bodyMeshes[0],headAttachments:headRig.attachments});
      model=teacher;group.add(model);
      const [leftEye,rightEye]=head.userData.eyeRig;
      const frontDepth=eye=>eye.depthGrid[Math.floor(eye.grid/2)*(eye.grid+1)];
      eyeCenter.set((leftEye.center[0]+rightEye.center[0])*.5,
        (leftEye.center[1]+rightEye.center[1])*.5,(frontDepth(leftEye)+frontDepth(rightEye))*.5);
      group.worldToLocal(head.localToWorld(eyeCenter));
      if(hasAttention)presence.setAttention(lookAngles(attentionPoint));
      onState('teacher-ready');
      // Optional idle motion must never hold the whole classroom or model hostage.
      const tailTimer=setTimeout(()=>onState('teacher-tail-error'),30000);
      const tailReady=import('./cat-tail-rig.js?v=time-tail-19').then(({default:tailRig})=>{
        clearTimeout(tailTimer);
        updateTail=createTailMotion(bodyMeshes,tailRig,detail=>onState('teacher-tail-motion',detail));onState('teacher-tail-ready');
      }).catch(()=>{clearTimeout(tailTimer);onState('teacher-tail-error');});
      // The arm and chest write to the same stable buffer as the existing tail.
      // Bind splats only after the surface rig is installed.
      const rigReady=Promise.all([tailReady,pointAsset]).then(([,asset])=>{
        arm=createTeacherArm(bodyMeshes[0]);
        if(asset){
          try{
            pointGeometry=asset.install(bodyMeshes[0]);
            const queued=queuedBoardPoint;queuedBoardPoint=null;
            if(queued&&performance.now()<queued.until)indicate(queued.target,1.48,'board');
          }
          catch(error){console.warn('The pointing pose could not be fitted.',error);}
        }
        updateBreath=createTeacherBreathing(bodyMeshes[0]);
        if(!pointGeometry)onState('teacher-point-error');
      });
      Promise.all([rigReady,import('./teacher-gaussians.js?v=board-point-106')]).then(async([,{attachTeacherGaussians}])=>{
        const appearance=await attachTeacherGaussians({body:bodyMeshes[0],face:faceMeshes[0]});
        updateAppearance=appearance.update;
        onState('teacher-gaussian-ready');
        if(pointGeometry)onState('teacher-point-ready');
      }).catch(async error=>{
        console.warn('The animated teacher Gaussian layer is unavailable.',error);
        onState('teacher-gaussian-error');
        try{
          const {attachFineFur}=await import('./cat-fur.js?v=speech-rhythm-80');
          updateAppearance=await attachFineFur(bodyMeshes[0],faceMeshes[0]);
        }catch(furError){console.warn('Teacher fine fur is unavailable.',furError);}
        if(pointGeometry)onState('teacher-point-ready');
      });
      void storeModel(download.cache,url,download.stored);
      const first=pending||(inClassroom?{kind:'welcome',direction:0}:null);pending=null;
      if(first)react(first.kind,first.direction);
    }catch(error){
      if(cached)void cached.delete(url).catch(()=>{});
      console.warn('The cat teacher could not be loaded.',error);onState('teacher-error');
    }
  }
  function setClassroomMode(active){
    presence.setActive(active);
    if(active&&!inClassroom)react('welcome');
    if(!active&&pending?.kind==='welcome')pending=null;
    inClassroom=active;
    if(!active){resetPoint();setSpeech({type:'stop'});}
  }
  function setSpeech(event){
    presence.setSpeech(event);
    if(event.type==='start')speechEvent={type:'start',text:event.text,audioLevel:event.audioLevel,paused:false};
    else if(event.type==='stop'||event.type==='interrupt')speechEvent=null;
    else if(event.type==='pause'&&speechEvent)speechEvent.paused=true;
    else if(event.type==='resume'){speechEvent=speechEvent||{type:'start'};speechEvent.paused=false;}
    speechMouth?.setSpeech(event);
    arm?.setSpeech(event);
    if(event.type==='start'||event.type==='stop')queuedBoardPoint=null;
    if(event.type==='interrupt'||event.type==='pause')cancelIndication();
  }
  function update(dt,{reducedMotion=false,xr=false,time=null,gestureDt=dt,preview=false}={}){
    if(!model)return;clock+=dt;
    const seconds=Number.isFinite(time)?time:clock;
    updateTail(seconds,reducedMotion);
    updateBreath(clock,dt,{reducedMotion,xr});
    if(reducedMotion&&!preview&&boardPoint.busy)resetPoint();
    const pointPose=boardPoint.update(gestureDt);
    group.rotation.y=neutralBodyYaw+pointPose.body;
    if(pointGeometry)pointGeometry.set(pointPose.arm);
    else arm?.update(dt,{reducedMotion,xr});
    const pose=presence.update(dt,{reducedMotion,xr});
    approach(smile,pose.smile,dt,.12);
    approach(left,pose.leftBlink,dt,.035);
    approach(right,pose.rightBlink,dt,.035);
    for(const {mesh,index} of morphs)mesh.morphTargetInfluences[index]=smile.value;
    const mix=THREE.MathUtils.lerp,focus=pointPose.look;
    headRig.update(mix(preview?0:pose.pitch,pointPose.pitch,focus),
      mix(preview?0:pose.tilt,pointPose.tilt,focus),mix(preview?0:pose.yaw,pointPose.yaw,focus));
    speechMouth?.update(dt,reducedMotion,xr,smile.value);
    updateAppearance();
    const expression=THREE.MathUtils.clamp(smile.value/TEACHER_WARM_SMILE_PEAK,0,1);
    eyelids[0](left.value,expression);
    eyelids[1](right.value,expression);
  }
  function hitTest(raycaster,precise=false){
    if(!model)return false;
    group.updateWorldMatrix(true,true);
    bounds.setFromObject(body);bounds.union(headBounds.setFromObject(head));
    if(!raycaster.ray.intersectBox(bounds,point))return false;
    return !precise||raycaster.intersectObjects([...bodyMeshes,...faceMeshes],false).length>0;
  }
  return {group,load,react,update,hitTest,setClassroomMode,setSpeech,setAttention,indicate,
    resetPoint, preparePointPreview(turn){boardPoint.aim(turn,-.018,1);boardPoint.seek(0);},
    playPointPreview(){boardPoint.play(true);},seekPointPreview:boardPoint.seek,
    get pointTime(){return boardPoint.time;},
    setLearningState(state){
      presence.setState(state);
      if(state==='listening'||state==='thinking'){cancelIndication();arm?.setSpeech({type:'interrupt'});}
    }};
}
