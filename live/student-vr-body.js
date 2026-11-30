import * as THREE from '../three.module.min.js';
import {SEATED_STUDENT_HEIGHT} from './shared-seating.js?v=frog-hair-73';
import {createXRStudentHands} from './xr-student-hands.js?v=local-vr-cat-55';
import {blockStudentEye,createBlockStudent} from './block-student.js?v=vr-walk-74';
import {frogStudentEye} from './frog-student.js?v=frog-hair-73';

function wristTarget() {
  return {position:new THREE.Vector3(), quaternion:new THREE.Quaternion(), strength:0};
}

// A self avatar shares a root with its eye anchor and tracked wrists.
export function createLocalStudentBody(parent, {
  height=SEATED_STUDENT_HEIGHT, onChange=()=>{}, onError=()=>{},
} = {}) {
  const anchor=new THREE.Group();
  anchor.name='Local student body';
  anchor.visible=false;
  parent.add(anchor);

  const block=createBlockStudent({firstPerson:true,height});
  anchor.add(block.object);
  const hands=createXRStudentHands();
  const inverseAnchor=new THREE.Matrix4(), inverseRotation=new THREE.Quaternion();
  const left=wristTarget(), right=wristTarget();
  const pose={leftHand:null,rightHand:null,stride:0,dt:1/60};
  const frogEye=frogStudentEye();
  const standingEye=blockStudentEye(height,new THREE.Vector3(),false);
  const seatedCat={body:null,loading:null};
  const standingCat={body:null,loading:null};
  let avatar=block, choice='simple', tracked=false, standing=false, standingBlock=null;

  function blockInCurrentPose() {
    if (!standing) return block;
    if (!standingBlock) {
      standingBlock=createBlockStudent({firstPerson:true,height,seated:false});
      anchor.add(standingBlock.object);
    }
    return standingBlock;
  }

  function catInCurrentPose() {
    return standing?standingCat:seatedCat;
  }

  function showAppearance() {
    // Frog Girl is rendered by the shared seating on the other participants' screens.
    const next=choice==='frog-girl' ? null
      : (choice==='orange-cat'?catInCurrentPose().body:null) ?? blockInCurrentPose();
    if (avatar===next) return false;
    if (!avatar || !next) resetInput();
    if (avatar) avatar.object.visible=false;
    if (next) next.object.visible=true;
    avatar=next;
    if (anchor.visible) onChange();
    return true;
  }

  function preload() {
    const model=catInCurrentPose();
    if (choice!=='orange-cat' || model.body || model.loading) return;
    const seated=!standing;
    const isCurrent=()=>choice==='orange-cat'&&catInCurrentPose()===model&&anchor.visible;
    model.loading=import('./student-avatar.js?v=block-vr-56').then(async ({createStudentAvatar})=>{
      const next=createStudentAvatar({height,seated,firstPerson:true,progressive:true});
      void next.ready.catch(error=>{
        if (isCurrent() && model.body===next) onError(error,'detail');
      });
      await next.bodyReady;
      model.body=next;
      next.object.visible=false;
      anchor.add(next.object);
      showAppearance();
    }).catch(error=>{
      if (isCurrent()) onError(error,'body');
    }).finally(()=>{model.loading=null;});
  }

  function setAppearance(next) {
    choice=next;
    showAppearance();
    if (anchor.visible) preload();
  }

  function resetInput() {
    hands.reset();
    pose.leftHand=pose.rightHand=null;
  }

  function place({x,y,z,yaw}) {
    anchor.position.set(x,y,z);
    // Avatars face +Z at rest, while chairs face -Z at yaw zero.
    anchor.rotation.y=yaw+Math.PI;
  }

  function setStanding(shouldStand) {
    if (standing===shouldStand) return;
    standing=shouldStand;
    const changed=showAppearance();
    if (anchor.visible) {
      if (!changed) onChange();
      preload();
    }
  }

  function setSeat(position) {
    place(position);
    pose.stride=0;
    setStanding(false);
  }

  function setStandingPose({x,y,z,yaw,stride=0}) {
    place({x,y,z,yaw});
    pose.stride=stride;
    setStanding(true);
  }

  function setVisible(visible, {tracked:useTracking=false} = {}) {
    const nextTracking=visible && useTracking;
    if (tracked!==nextTracking || (anchor.visible && !visible)) resetInput();
    tracked=nextTracking;
    if (visible) preload();
    if (anchor.visible===visible) return;
    anchor.visible=visible;
    onChange();
  }

  function eyePosition(out) {
    // Each representation registers its eye and body coordinates to the chair.
    return anchor.localToWorld(out.copy(avatar?.eyePosition??(standing?standingEye:frogEye)));
  }

  function toLocal(target, hand) {
    if (!hand.strength) return null;
    target.position.copy(hand.position).applyMatrix4(inverseAnchor);
    target.quaternion.copy(hand.quaternion).premultiply(inverseRotation);
    target.strength=hand.strength;
    return target;
  }

  function update(time, {frame,referenceSpace,rig,dt} = {}) {
    if (!anchor.visible || !avatar) return;
    pose.dt=dt;
    if (tracked) {
      const wrists=hands.update(frame,referenceSpace,rig,dt);
      anchor.updateWorldMatrix(true,false);
      inverseAnchor.copy(anchor.matrixWorld).invert();
      anchor.getWorldQuaternion(inverseRotation).invert();
      pose.leftHand=toLocal(left,wrists.leftHand);
      pose.rightHand=toLocal(right,wrists.rightHand);
    }
    avatar.update(time,pose);
  }

  return {setSeat,setStandingPose,setVisible,setAppearance,preload,eyePosition,resetInput,update};
}
