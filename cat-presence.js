import * as THREE from './three.module.min.js';

const clamp=THREE.MathUtils.clamp;
const smooth=x=>{const t=clamp(x,0,1);return t*t*t*(t*(t*6-15)+10);};
export const TEACHER_WARM_SMILE_PEAK=.65;
const warmSmileTiming={attack:.26,hold:.50,release:.45,cooldown:2.7};
const friendlyClose=/(?:^|[.!。！\n]\s*)(?:well done|great (?:job|work)|nice work|做得(?:真|很)?好|做得不错|答得(?:真|很)?好|答得不错|很棒|太棒了)[.!。！\s🐾]*$/iu;
function envelope(t,attack,hold,release){
  if(t<0)return 0;
  if(t<attack)return smooth(t/attack);
  if(t<attack+hold)return 1;
  return 1-smooth((t-attack-hold)/release);
}
function damp(value,target,dt,tau){
  const omega=2/tau,decay=Math.exp(-omega*dt),offset=value.value-target;
  const change=(value.velocity+omega*offset)*dt;
  value.velocity=(value.velocity-omega*change)*decay;
  value.value=target+(offset+change)*decay;
  return value.value;
}

// Bind the original face, including glasses, rather than rotating the full cat.
export function prepareHeadMesh(original){
  const mesh=new THREE.SkinnedMesh(original.geometry,original.material);
  mesh.name=original.name;mesh.position.copy(original.position);
  mesh.quaternion.copy(original.quaternion);mesh.scale.copy(original.scale);
  mesh.userData={...original.userData};mesh.frustumCulled=false;
  mesh.morphTargetDictionary={...original.morphTargetDictionary};
  mesh.morphTargetInfluences=[...(original.morphTargetInfluences||[])];
  for(const child of [...original.children])mesh.add(child);
  original.parent.add(mesh);original.removeFromParent();
  return mesh;
}

export function bindHead(mesh){
  const geometry=mesh.geometry,position=geometry.attributes.position;
  const indices=new Uint16Array(position.count*4),weights=new Float32Array(position.count*4);
  for(let i=0;i<position.count;i++){
    // The cut at the collar remains pinned; the face above this short neck band
    // moves rigidly, so cheeks, ears and glasses keep their proportions.
    const weight=smooth((position.getY(i)-.002)/.043),offset=i*4;
    indices[offset]=0;indices[offset+1]=1;weights[offset]=1-weight;weights[offset+1]=weight;
  }
  geometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  mesh.boundingBox=geometry.boundingBox.clone().expandByScalar(.016);
  mesh.boundingSphere=geometry.boundingSphere.clone();mesh.boundingSphere.radius+=.016;
  const root=new THREE.Bone(),joint=new THREE.Bone();root.name='Collar anchor';joint.name='Gentle head joint';
  const pivot=new THREE.Vector3(0,.008,0);joint.position.copy(pivot);root.add(joint);mesh.add(root);
  mesh.updateWorldMatrix(true,true);const skeleton=new THREE.Skeleton([root,joint]);mesh.bind(skeleton);
  const pose=new THREE.Matrix4(),inversePivot=new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z);
  const attachments=new THREE.Group();attachments.name='Head attachments';attachments.matrixAutoUpdate=false;mesh.add(attachments);
  // Fur consumes the same local transform on the GPU; no per-frame mesh copy.
  mesh.userData.headPoseMatrix=pose;
  return {attachments,update(pitch,tilt,yaw=0){
    joint.rotation.set(pitch,yaw,tilt,'YXZ');
    pose.makeRotationFromQuaternion(joint.quaternion);pose.setPosition(pivot);pose.multiply(inversePivot);
    attachments.matrix.copy(pose);attachments.matrixWorldNeedsUpdate=true;
    mesh.parent.updateWorldMatrix(true,false);mesh.updateMatrixWorld(true);skeleton.update();
  }};
}

// Small gestures are driven by classroom intent. Randomness changes each gesture
// gently at its start; it never injects noise into a moving pose.
export function createTeacherPresence(){
  const rand=(a,b)=>a+(b-a)*Math.random();
  let state='idle',active=false,speaking=false,paused=false,clock=0;
  let gesture=null,nextBlink=3+Math.random()*3,blinkStart=-100,lastGesture=-100;
  let nextIdleSmile=rand(6,10),stateStarted=0,lastNod=-10,returnUntil=-1;
  let speechStarted=0,quietFor=0,waitingUntil=-1,emphasized=false,speechText='',speechLevel=null;
  let smileStart=null,lastWarmSmile=-Infinity;
  const attention={yaw:0,pitch:0};
  let focus=null,listenTilt=.026;
  let blinkClose=.095,blinkOpen=.176,winkStart=-Infinity;
  const blinkHold=.024;
  const pitch={value:0,velocity:0},tilt={value:0,velocity:0},yaw={value:0,velocity:0};
  function cue(kind,force=false){
    if(!force&&clock-lastGesture<2.7)return;
    const settings={
      welcome:{pitch:.025,smile:.36,attack:.34,hold:.13,release:.62},
      acknowledge:{pitch:rand(.019,.026),smile:.13,attack:.24,hold:.06,release:.43},
      finish:{smile:.20,attack:.35,hold:.16,release:.70},
      look:{tilt:rand(.021,.033)*(Math.random()<.5?-1:1),smile:.22,attack:.37,hold:.32,release:.72},
      accent:{pitch:.008,smile:.105,attack:.24,hold:.07,release:.50},
      'idle-smile':{smile:rand(.19,.23),attack:.38,hold:.18,release:.64},
    };
    gesture={...settings[kind],kind,start:clock};lastGesture=clock;
  }
  function cueSmile(){
    if(!active||clock-lastWarmSmile<warmSmileTiming.cooldown)return;
    smileStart=clock;lastWarmSmile=clock;
  }
  function setAttention({yaw=0,pitch=0}={}){
    attention.yaw=Number.isFinite(yaw)?clamp(yaw,-.17,.17):0;
    attention.pitch=Number.isFinite(pitch)?clamp(pitch,-.11,.15):0;
  }
  function setFocus(target){
    if(!target){focus=null;return;}
    const {yaw=0,pitch=0,duration=1.25}=target;
    if(!Number.isFinite(yaw)||!Number.isFinite(pitch))return;
    if(speaking){
      emphasized=true;
      if(gesture?.kind==='accent')gesture=null;
    }
    // Stay within the soft collar band on close-up and stereo views.
    focus={yaw:clamp(yaw,-.28,.28),pitch:clamp(pitch,-.18,.19),
      until:clock+(Number.isFinite(duration)?clamp(duration,.35,3):1.25)};
  }
  function setState(next){
    if(!['idle','listening','thinking','responding','settled'].includes(next)||state===next)return;
    const previous=state,age=clock-stateStarted;
    state=next;stateStarted=clock;
    if(!active)return;
    if(next==='listening'){
      focus=null;gesture=null;
      listenTilt=rand(.017,.031)*(Math.random()<.5?-1:1);
    }else if(next==='thinking'){
      focus=null;gesture=null;
      if(previous==='listening'&&age>.30&&clock-lastNod>2.5&&Math.random()<.7){
        cue('acknowledge',true);lastNod=clock;
      }
    }
    else if(next==='idle'||next==='settled')nextIdleSmile=clock+rand(6,10);
  }
  function setSpeech(event){
    if(event.type==='start'){
      speaking=true;paused=false;speechStarted=clock;quietFor=0;waitingUntil=-1;
      speechText=typeof event.text==='string'?event.text:'';
      speechLevel=typeof event.audioLevel==='function'?event.audioLevel:null;
      // An upcoming indication at the board/model already supplies emphasis.
      emphasized=Boolean(event.teaching);
      if(!event.replay)gesture=null;
    }
    else if(event.type==='resume'&&speaking){paused=false;quietFor=0;}
    else if(event.type==='pause')paused=true;
    else if(event.type==='interrupt'){
      speaking=false;paused=false;speechLevel=null;focus=null;gesture=null;
      smileStart=null;
      waitingUntil=-1;returnUntil=clock+.45;
    }
    else if(event.type==='stop'){
      if(speaking){
        focus=null;gesture=null;
        // VR startup also clears an idle player immediately after welcoming.
        if(event.completed===false)smileStart=null;
        else{
          const askedQuestion=/[?？][\s🐾”’"')）\]]*$/u.test(speechText);
          nextIdleSmile=clock+rand(7,11);
          if(askedQuestion)waitingUntil=clock+2.5;
          else if(active&&clock>=returnUntil&&!['thinking','listening'].includes(state)){
            cue('finish',true);
            if(friendlyClose.test(speechText.slice(-120)))cueSmile();
          }
        }
      }
      speaking=false;paused=false;speechLevel=null;speechText='';
    }else if(event.type==='boundary'&&speaking&&!paused&&!focus&&!emphasized&&clock-speechStarted>.65&&quietFor<.16){
      const index=Number.isFinite(event.charIndex)?event.charIndex:0;
      const phrase=speechText.slice(index,index+21);
      if(/^(?:重点|关键|记住|注意|\b(?:remember|key point|notice|important)\b)/i.test(phrase)||
          event.name==='sentence'&&clock-speechStarted>2.1){
        cue('accent',true);emphasized=true;
      }
    }
  }
  function setActive(value){
    if(value===active)return;active=value;
    nextIdleSmile=clock+rand(6,10);
    if(!active){
      state='idle';stateStarted=clock;gesture=null;focus=null;speaking=false;paused=false;speechLevel=null;
      returnUntil=-1;waitingUntil=-1;smileStart=null;lastWarmSmile=-Infinity;
    }
  }
  function react(kind){
    if(kind==='tap'){
      if(clock<winkStart+.5)return;
      // When tapped mid-blink, let both eyes reopen before winking.
      winkStart=Math.max(clock,blinkStart+blinkClose+blinkHold+blinkOpen+.10);
      nextBlink=Math.max(nextBlink,winkStart+1.35);
      if(gesture?.kind==='look')gesture=null;
      cueSmile();
      return;
    }
    // A pending welcome may reach a late-loading model after playback starts.
    if(kind==='welcome')cueSmile();
    if(speaking||active&&['thinking','listening'].includes(state))return;
    cue(kind==='welcome'?'welcome':'look',kind==='welcome');
  }
  function update(dt,{reducedMotion=false,xr=false}={}){
    clock+=dt;
    if(focus&&clock>=focus.until)focus=null;
    const listening=active&&state==='listening';
    const thinking=active&&state==='thinking'&&!speaking;
    let smile=active?(thinking?.032:listening?.085:.10):0;
    if(speaking){
      const level=paused?0:speechLevel?.();
      if(Number.isFinite(level)&&level<(quietFor>0?.014:.008))quietFor+=dt;
      else quietFor=0;
      if(quietFor>=.18&&gesture?.kind==='accent')gesture=null;
      if(quietFor>=.32)focus=null;
      smile=quietFor>=.18?.064:.082;
    }else if(active&&!listening&&!thinking&&clock<waitingUntil)smile=.082;
    if(reducedMotion&&(gesture?.kind==='idle-smile'||gesture?.kind==='accent')){
      gesture=null;
      nextIdleSmile=clock+rand(6,10);
    }
    if(!reducedMotion&&!speaking&&!gesture&&(state==='idle'||state==='settled')&&
        clock>=nextIdleSmile&&clock-lastGesture>=2.7){
      cue('idle-smile');
      nextIdleSmile=clock+rand(14,24);
    }
    const target=active?(focus??attention):null;
    let headPitch=target?.pitch??0,headYaw=target?.yaw??0;
    let headTilt=listening?listenTilt:0;
    if(listening)headPitch+=.012;
    if(thinking)headPitch+=.052*envelope(clock-stateStarted,.36,.37,.65);
    if(gesture){
      const e=envelope(clock-gesture.start,gesture.attack,gesture.hold,gesture.release);
      smile=Math.max(smile,gesture.smile*e);
      headPitch+=(gesture.pitch||0)*e;headTilt+=(gesture.tilt||0)*e;
      if(clock-gesture.start>=gesture.attack+gesture.hold+gesture.release)gesture=null;
    }
    if(smileStart!==null){
      const age=clock-smileStart,{attack,hold,release}=warmSmileTiming;
      if(age>=attack+hold+release)smileStart=null;
      else smile=Math.max(smile,TEACHER_WARM_SMILE_PEAK*envelope(age,attack,hold,release));
    }
    if(!reducedMotion&&clock>=nextBlink){
      blinkStart=clock;
      blinkClose=rand(.085,.105);blinkOpen=rand(.154,.190);
      nextBlink=clock+rand(3.8,7.4);
    }
    const blink=reducedMotion?0:envelope(clock-blinkStart,blinkClose,blinkHold,blinkOpen);
    // A deliberate tap moves one eyelid even with idle motion turned down.
    const wink=envelope(clock-winkStart,.123,.048,.225);
    const amount=reducedMotion?0:xr?.74:1;
    const retarget=clock<returnUntil?.15:.23;
    return {smile,leftBlink:Math.max(blink,wink),rightBlink:blink,
      pitch:damp(pitch,headPitch*amount,dt,retarget),
      tilt:damp(tilt,headTilt*amount,dt,.25),
      yaw:damp(yaw,headYaw*amount,dt,retarget)};
  }
  return {setState,setSpeech,setActive,setAttention,setFocus,react,update};
}
