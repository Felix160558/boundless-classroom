import * as THREE from '../three.module.min.js';

const referenceHeight=1.4;
const standingRise=.154;
const cube=new THREE.BoxGeometry();
const up=new THREE.Vector3(0,1,0);
const restWristRotation=new THREE.Quaternion().setFromAxisAngle(up,Math.PI);

export function blockStudentEye(height=referenceHeight,out=new THREE.Vector3(),seated=true) {
  return out.set(0,1.29+(seated?0:standingRise),.028).multiplyScalar(height/referenceHeight);
}

function surface(color,roughness=.82) {
  return new THREE.MeshStandardMaterial({color,roughness});
}

function block(parent,material,x,y,z,width,height,depth) {
  const mesh=new THREE.Mesh(cube,material);
  mesh.position.set(x,y,z);
  mesh.scale.set(width,height,depth);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  parent.add(mesh);
  return mesh;
}

function positionLimb(mesh,start,end,axis) {
  mesh.position.lerpVectors(start,end,.5);
  axis.subVectors(end,start).normalize();
  mesh.quaternion.setFromUnitVectors(up,axis);
}

function arm(figure,side,scale,materials,seated) {
  const shoulder=new THREE.Vector3(side*.218,1.077+(seated?0:standingRise),-.052);
  const restWrist=seated
    ? new THREE.Vector3(side*.183,.844,.349)
    : new THREE.Vector3(side*.230,.571+standingRise,.018);
  const restRotation=seated?restWristRotation:new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0,0,side),new THREE.Vector3(side,0,0),up,
  ));
  const upperLength=.279, forearmLength=.263;
  const upper=block(figure,materials.knit,0,0,0,.114,upperLength+.029,.119);
  const forearm=block(figure,materials.knit,0,0,0,.100,forearmLength+.020,.102);
  block(forearm,materials.trim,0,.447,0,1.035,.102,1.025);
  const palm=new THREE.Group();
  figure.add(palm);
  // Match XR wrist axes: toward the fingers is -Z, and the back of the hand is +Y.
  block(palm,materials.skin,0,-.003,-.040,.086,.073,.107);
  const target=new THREE.Vector3(), direction=new THREE.Vector3(), pole=new THREE.Vector3(), elbow=new THREE.Vector3();

  return function poseArm(tracked,swing=0) {
    const strength=tracked?.strength ?? 0;
    target.copy(restWrist);
    target.z+=swing;
    palm.quaternion.copy(restRotation);
    if (strength>0) {
      direction.copy(tracked.position).divideScalar(scale);
      target.lerp(direction,strength);
      target.y=Math.max(seated?.71:.48,target.y);
      target.z=Math.max(-.11,target.z);
      if (target.z<.16) target.x=side*Math.max(.169,side*target.x);
      palm.quaternion.slerp(tracked.quaternion,strength);
    }

    direction.subVectors(target,shoulder);
    const length=direction.length();
    if (length<.0001) direction.set(side,-1,.2);
    direction.normalize();
    const reach=THREE.MathUtils.clamp(length,.093,upperLength+forearmLength-.005);
    target.copy(shoulder).addScaledVector(direction,reach);

    // Keep the elbow down and clear of the torso as the wrist moves.
    pole.set(side*.34,-1,-.45);
    pole.addScaledVector(direction,-pole.dot(direction));
    if (pole.lengthSq()<.00001) {
      pole.set(side,0,0).addScaledVector(direction,-side*direction.x);
    }
    pole.normalize();
    const along=(upperLength**2-forearmLength**2+reach**2)/(2*reach);
    elbow.copy(shoulder).addScaledVector(direction,along)
      .addScaledVector(pole,Math.sqrt(Math.max(0,upperLength**2-along**2)));

    positionLimb(upper,shoulder,elbow,direction);
    positionLimb(forearm,elbow,target,direction);
    palm.position.copy(target);
  };
}

function standingLeg(figure,materials,side) {
  const x=side*.101;
  const hip=new THREE.Vector3(x,.829,-.052);
  const upperLength=.382,lowerLength=.386;
  const thigh=block(figure,materials.pants,x,0,0,.176,upperLength+.028,.165);
  const shin=block(figure,materials.pants,x,0,0,.155,lowerLength+.026,.144);
  const shoe=block(figure,materials.shoes,x,0,0,.174,.13,.195);
  const ankle=new THREE.Vector3(), knee=new THREE.Vector3(), axis=new THREE.Vector3();
  const kneeForward=new THREE.Vector3();
  return (step,lift)=>{
    ankle.set(x,.075+lift,-.027+step);
    axis.subVectors(ankle,hip);
    const reach=Math.min(axis.length(),upperLength+lowerLength-.001);
    axis.normalize();
    kneeForward.set(0,0,1).addScaledVector(axis,-axis.z).normalize();
    const along=(upperLength**2-lowerLength**2+reach**2)/(2*reach);
    knee.copy(hip).addScaledVector(axis,along)
      .addScaledVector(kneeForward,Math.sqrt(Math.max(0,upperLength**2-along**2)));
    positionLimb(thigh,hip,knee,axis);
    positionLimb(shin,knee,ankle,axis);
    shoe.position.set(x,.065+lift,ankle.z+.036);
  };
}

function footTravel(phase) {
  const planted=.56;
  if (phase<=planted) return .5-phase/planted;
  return THREE.MathUtils.smoothstep(phase,planted,1)-.5;
}

function footLift(phase) {
  const swing=THREE.MathUtils.clamp((phase-.56)/.44,0,1);
  return Math.sin(Math.PI*swing)**2;
}

export function createBlockStudent({firstPerson=false,height=referenceHeight,teacher=false,seated=true}={}) {
  const object=new THREE.Group();
  object.name='Block student';
  const figure=new THREE.Group();
  const scale=height/referenceHeight;
  figure.scale.setScalar(scale);
  object.add(figure);
  const materials={
    knit:surface(teacher?0x3c4959:0x617787),
    trim:surface(teacher?0x506075:0x7d8f9a),
    pants:surface(0x343f4c),
    shoes:surface(0x262d37),
    shirt:surface(0xd1d9d9),
    skin:surface(0xcdb8a7),
    hair:surface(0x524943),
    eyes:surface(0x273140,.62),
  };

  const rise=seated?0:standingRise;
  block(figure,materials.pants,0,.676+rise,-.056,.347,.102,.225);
  block(figure,materials.knit,0,.923+rise,-.039,.360,.393,.266);
  block(figure,materials.trim,0,.745+rise,-.039,.364,.033,.269);
  block(figure,materials.shirt,0,1.098+rise,.035,.159,.052,.143);
  block(figure,materials.skin,0,1.134+rise,-.069,.110,.059,.104);
  if (seated) {
    for (const side of [-1,1]) {
      block(figure,materials.pants,side*.101,.716,.165,.184,.160,.449);
      block(figure,materials.pants,side*.101,.450,.332,.163,.420,.150);
      block(figure,materials.shoes,side*.101,.171,.350,.181,.142,.207);
    }
  }

  let head=null;
  if (!firstPerson) {
    head=new THREE.Group();
    head.position.set(0,1.156+rise,-.112);
    head.rotation.order='YXZ';
    figure.add(head);
    block(head,materials.skin,0,.128,0,.270,.262,.275);
    block(head,materials.hair,0,.244,-.013,.280,.058,.284);
    block(head,materials.hair,0,.164,-.118,.277,.115,.078);
    block(head,materials.hair,.092,.206,.110,.111,.084,.059);
    for (const side of [-1,1]) {
      block(head,materials.eyes,side*.057,.129,.139,.027,.024,.005);
    }
  }

  // The figure's +X is the seated viewer's left when facing the classroom.
  const left=arm(figure,1,scale,materials,seated), right=arm(figure,-1,scale,materials,seated);
  const leftLeg=seated?null:standingLeg(figure,materials,1);
  const rightLeg=seated?null:standingLeg(figure,materials,-1);
  let pace=0, phase=0;
  function update(_time,{leftHand,rightHand,headYaw=0,headPitch=0,stride=0,dt=1/60}={}) {
    let leftSwing=0, rightSwing=0;
    if (!seated) {
      const elapsed=THREE.MathUtils.clamp(dt,0,.06);
      pace=THREE.MathUtils.damp(pace,THREE.MathUtils.clamp(stride,0,1.5),12,elapsed);
      phase=(phase+pace*elapsed/.48)%1;
      const length=Math.min(1,pace/.65);
      const other=(phase+.5)%1;
      leftSwing=footTravel(phase)*length;
      rightSwing=footTravel(other)*length;
      leftLeg(leftSwing*.221,footLift(phase)*.063*length);
      rightLeg(rightSwing*.221,footLift(other)*.063*length);
    }
    left(leftHand,-leftSwing*.103);
    right(rightHand,-rightSwing*.103);
    if (head) {
      head.rotation.y=THREE.MathUtils.clamp(headYaw,-.85,.85);
      head.rotation.x=THREE.MathUtils.clamp(headPitch,-.52,.52);
    }
  }
  update(0);
  return {object,eyePosition:blockStudentEye(height,new THREE.Vector3(),seated),update};
}
