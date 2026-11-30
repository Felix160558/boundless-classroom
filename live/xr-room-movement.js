import * as THREE from '../three.module.min.js';

const SPEED=.92, DEAD_ZONE=.18, RADIUS=.18, TAU=2*Math.PI;
const expanded=box=>({minX:box.minX-RADIUS,maxX:box.maxX+RADIUS,minZ:box.minZ-RADIUS,maxZ:box.maxZ+RADIUS});
const mix=(value,target,rate,dt)=>target+(value-target)*Math.exp(-rate*dt);
const inside=(x,z,box)=>x>box.minX&&x<box.maxX&&z>box.minZ&&z<box.maxZ;
const innerDepth=(x,z,box)=>Math.min(x-box.minX,box.maxX-x,z-box.minZ,box.maxZ-z);

function readStick(sources) {
  let x=0,z=0,strongest=0;
  for (const source of sources ?? []) {
    const gamepad=source.gamepad, axes=gamepad?.axes;
    if (!axes || source.hand || source.targetRayMode!=='tracked-pointer') continue;
    // xr-standard defines the thumbstick at indices 2/3. Some older two-axis
    // controllers are not xr-standard and report the stick at indices 0/1.
    const start=gamepad.mapping==='xr-standard'?2:axes.length===2?0:2;
    const a=axes[start],b=axes[start+1];
    if (!Number.isFinite(a)||!Number.isFinite(b)) continue;
    const power=Math.hypot(a,b);
    if (power<=DEAD_ZONE || power<=strongest) continue;
    const amount=(Math.min(1,power)-DEAD_ZONE)/(1-DEAD_ZONE);
    x=a*amount/power; z=b*amount/power; strongest=power;
  }
  return [x,z];
}

/** World x/z bounds and optional furniture boxes are in the cabin's frame.
 * The caller calibrates the rig to its seated view before calling update. */
export function createXRRoomMovement({rig,floor=-1.38,roomBounds,getBounds,obstacles=[],walkingEyeHeight=1.52}) {
  const worldEye=new THREE.Vector3(), forward=new THREE.Vector3(0,0,-1), heading=new THREE.Vector3();
  const headset=new THREE.Quaternion(), parentRotation=new THREE.Quaternion();
  const correction=new THREE.Vector3(), localOrigin=new THREE.Vector3();
  const staticObstacles=typeof obstacles==='function'?null:obstacles.map(expanded);
  let start=null,last=null,offset=0,bias=0,vx=0,vz=0,bodyYaw=0,standing=false,walkingEngaged=false;

  function reset() {
    start=null;last=null;offset=0;bias=0;vx=0;vz=0;bodyYaw=0;
    standing=false;walkingEngaged=false;forward.set(0,0,-1);
  }

  function constrain(fromX,fromZ,dx,dz,bounds,boxes) {
    let x=fromX,z=fromZ;
    const steps=Math.min(64,Math.max(1,Math.ceil(Math.hypot(dx,dz)/.06)));
    const px=dx/steps,pz=dz/steps;
    const permitted=(nx,nz)=>!boxes.some(box=>inside(nx,nz,box)&&
      (!inside(x,z,box)||innerDepth(nx,nz,box)>innerDepth(x,z,box)+.0001));
    const minX=bounds?.minX??-Infinity,maxX=bounds?.maxX??Infinity;
    const minZ=bounds?.minZ??-Infinity,maxZ=bounds?.maxZ??Infinity;
    for (let i=0;i<steps;i++) {
      const nx=THREE.MathUtils.clamp(x+px,minX+RADIUS,maxX-RADIUS);
      if (permitted(nx,z)) x=nx;
      const nz=THREE.MathUtils.clamp(z+pz,minZ+RADIUS,maxZ-RADIUS);
      if (permitted(x,nz)) z=nz;
    }
    return [x,z];
  }

  function moveRig(x,y,z) {
    if (Math.abs(x)+Math.abs(y)+Math.abs(z)<1e-7) return;
    correction.set(x,y,z);
    if (rig.parent) {
      localOrigin.set(0,0,0);
      rig.parent.worldToLocal(correction);
      rig.parent.worldToLocal(localOrigin);
      correction.sub(localOrigin);
    }
    rig.position.add(correction);
    rig.updateMatrixWorld(true);
  }

  function update(frame,referenceSpace,dt,{blocked=false}={}) {
    const viewer=referenceSpace&&frame?.getViewerPose(referenceSpace);
    if (!viewer) { vx=0;vz=0;last=null;return null; }
    const {position,orientation}=viewer.transform;
    if (![position.x,position.y,position.z,orientation.x,orientation.y,orientation.z,orientation.w].every(Number.isFinite)) {
      vx=0;vz=0;last=null;return null;
    }
    const tick=Number.isFinite(dt)?THREE.MathUtils.clamp(dt,0,.05):0;
    rig.updateWorldMatrix(true,false);
    worldEye.set(position.x,position.y,position.z).applyMatrix4(rig.matrixWorld);
    rig.getWorldQuaternion(parentRotation);
    headset.set(orientation.x,orientation.y,orientation.z,orientation.w);
    heading.set(0,0,-1).applyQuaternion(headset).applyQuaternion(parentRotation);
    heading.y=0;
    if (heading.lengthSq()>.025) forward.copy(heading.normalize());
    if (!start) {
      start={worldX:worldEye.x,worldZ:worldEye.z,headY:position.y,eyeY:worldEye.y};
      bodyYaw=Math.atan2(-forward.x,-forward.z);
    }
    const [side,back]=blocked?[0,0]:readStick(frame.session?.inputSources);
    const stick=Math.hypot(side,back)>.014;
    if (stick) walkingEngaged=true;
    // A seated wearer can physically stand or take a small step before using
    // any controller. The eye remains tracked; only the missing virtual rise
    // is supplied on top of it after a joystick walk has begun.
    const physicalRise=position.y-start.headY;
    const physicalStep=Math.hypot(worldEye.x-start.worldX,worldEye.z-start.worldZ);
    standing=walkingEngaged||physicalRise>(standing ? .15 : .24)||physicalStep>(standing ? .20 : .32);

    const targetBias=walkingEngaged?Math.max(0,floor+walkingEyeHeight-start.eyeY-Math.max(0,physicalRise)):0;
    if (!blocked) bias=mix(bias,targetBias,5.5,tick);
    const dy=bias-offset;
    offset=bias;

    if (blocked) vx=vz=0;
    else {
      vx=mix(vx,(-forward.z*side-forward.x*back)*SPEED,stick?6:9,tick);
      vz=mix(vz,( forward.x*side-forward.z*back)*SPEED,stick?6:9,tick);
    }
    if (Math.hypot(vx,vz)<.003) vx=vz=0;
    const before=last??{x:worldEye.x,z:worldEye.z};
    let x=worldEye.x+vx*tick,z=worldEye.z+vz*tick;
    if (standing) {
      const bounds=getBounds?.()??roomBounds;
      const boxes=staticObstacles??(obstacles()??[]).map(expanded);
      [x,z]=constrain(before.x,before.z,x-before.x,z-before.z,bounds,boxes);
    }
    moveRig(x-worldEye.x,dy,z-worldEye.z);
    // Ignore tracking discontinuities when choosing a facing or stride.
    const dx=x-before.x,dz=z-before.z,length=Math.hypot(dx,dz);
    const moving=standing && !blocked && length>.002 && length<.24 && tick>0;
    const stride=moving?Math.min(SPEED,length/tick):0;
    // Keep the local torso aligned with gaze when the learner sidesteps or
    // backs up, so tracked elbows stay on the correct side of the body.
    const gaze=Math.atan2(-forward.x,-forward.z);
    const turn=THREE.MathUtils.euclideanModulo(gaze-bodyYaw+Math.PI,TAU)-Math.PI;
    bodyYaw+=turn*(1-Math.exp(-6*tick));
    last={x,z};
    return {x,z,yaw:bodyYaw,stride,standing};
  }

  return {reset,update};
}
