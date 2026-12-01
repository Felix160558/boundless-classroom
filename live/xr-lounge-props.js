import * as THREE from '../three.module.min.js';
import {createXRRoomMovement} from './xr-room-movement.js?v=xr-ink-76';

const clamp=THREE.MathUtils.clamp;
const maxRay=10, lostTrackingDelay=.4, returnTime=.32;
const forward=new THREE.Vector3(0,0,-1);

function loungeMovement(rig,group) {
  const {x,z}=group.position;
  const box=(left,right,back,front)=>({minX:x+left,maxX:x+right,minZ:z+back,maxZ:z+front});
  return createXRRoomMovement({
    rig,floor:-1.92,walkingEyeHeight:1.65,roomBounds:box(-6.26,6.26,-7.07,4.7),
    obstacles:[
      box(-3.89,-2.59,-5.09,-4.21),box(-5.24,-4.20,-4.78,-3.70),
      box(-2.30,-1.22,-5.48,-4.42),box(-.15,4.35,-6.88,-6.02),
      box(-4.57,-2.22,-7.15,-6.53),
    ],
  });
}

/** Room-local interaction. Keep props parented to their table throughout so a
 * responsive lounge offset and tracked wrist motion share a single basis. */
export function createLoungeXRInteraction(rig,lounge,getReferenceSpace) {
  const props=lounge.tableProps,table=props.book.parent;
  const items=[props.book,props.cup].map(node=>({
    node,book:node===props.book,rest:node.position.clone(),restRotation:node.quaternion.clone(),
    home:node.position.clone(),owner:null,settle:null,
    inverse:new THREE.Matrix4(),bounds:new THREE.Box3(),
  }));
  const hands=new Map();
  const rigToTable=new THREE.Matrix4(),rigRotation=new THREE.Quaternion(),rotation=new THREE.Quaternion();
  const localRay=new THREE.Ray(),hit=new THREE.Vector3(),point=new THREE.Vector3();
  const desired=new THREE.Vector3(),desiredRotation=new THREE.Quaternion(),angles=new THREE.Euler(0,0,0,'YXZ');
  const markerGeometry=new THREE.SphereGeometry(.009,10,8);
  const markerMaterial=new THREE.MeshBasicMaterial({color:0xf3dbaf,toneMapped:false});
  let session=null,movement=null;

  function handState(source) {
    let state=hands.get(source);
    if (state) return state;
    const marker=new THREE.Mesh(markerGeometry,markerMaterial);
    marker.visible=false;table.add(marker);
    state={marker,position:new THREE.Vector3(),orientation:new THREE.Quaternion(),aim:new THREE.Ray(),
      hasRay:false,pinchWidth:null,pinching:false,target:null,near:false,hold:null,pending:null,lost:0};
    hands.set(source,state);
    return state;
  }

  function prepare() {
    rig.updateWorldMatrix(true,false);
    table.updateWorldMatrix(true,false);
    rigToTable.copy(table.matrixWorld).invert().multiply(rig.matrixWorld);
    rigRotation.setFromRotationMatrix(rigToTable);
    for (const item of items) {
      item.node.updateMatrix();
      item.inverse.copy(item.node.matrix).invert();
      if (item.book) {
        // While a page is turning there is still a useful central grip area.
        const open=props.isOpen;
        item.bounds.min.set(open ? -.411 : -.147,-.008,-.178);
        item.bounds.max.set(.14,open ? .083 : .053,.178);
      } else {
        item.bounds.min.set(-.059,-.004,-.059);
        item.bounds.max.set(.103,.108,.059);
      }
    }
  }

  function sample(state,source,frame,space) {
    const aim=source.targetRaySpace&&frame.getPose(source.targetRaySpace,space)?.transform;
    state.hasRay=Boolean(aim);
    if (aim) {
      state.aim.origin.copy(aim.position).applyMatrix4(rigToTable);
      state.aim.direction.copy(forward).applyQuaternion(rotation.copy(aim.orientation)).applyQuaternion(rigRotation);
    }
    state.pinchWidth=null;
    let grip=source.gripSpace&&frame.getPose(source.gripSpace,space)?.transform;
    if (source.hand && frame.getJointPose) {
      const thumb=source.hand.get('thumb-tip'),index=source.hand.get('index-finger-tip'),wrist=source.hand.get('wrist');
      const a=thumb&&frame.getJointPose(thumb,space)?.transform,b=index&&frame.getJointPose(index,space)?.transform;
      if (a&&b) {
        point.copy(b.position);state.position.copy(a.position);
        state.pinchWidth=state.position.distanceTo(point);
        state.position.lerp(point,.5).applyMatrix4(rigToTable);
        grip=(wrist&&frame.getJointPose(wrist,space)?.transform)||grip||aim||b;
      }
    }
    grip=grip||aim;
    if (!grip) return false;
    if (state.pinchWidth===null) state.position.copy(grip.position).applyMatrix4(rigToTable);
    state.orientation.copy(grip.orientation).premultiply(rigRotation);
    return true;
  }

  function target(state) {
    state.target=null;state.near=false;state.marker.visible=false;
    // Near touch takes precedence. An invisible, slightly expanded hull on
    // each piece makes small handles usable without tracing all page meshes.
    let nearest=.076;
    for (const item of items) {
      point.copy(state.position).applyMatrix4(item.inverse);
      const distance=item.bounds.distanceToPoint(point);
      if (distance>=nearest) continue;
      nearest=distance;state.target=item;state.near=true;
      item.bounds.clampPoint(point,state.marker.position).applyMatrix4(item.node.matrix);
    }
    if (!state.near && state.hasRay) {
      nearest=maxRay;
      for (const item of items) {
        localRay.copy(state.aim).applyMatrix4(item.inverse);
        if (!localRay.intersectBox(item.bounds,hit)) continue;
        hit.applyMatrix4(item.node.matrix);
        const distance=hit.distanceTo(state.aim.origin);
        if (distance>=nearest) continue;
        nearest=distance;state.target=item;state.marker.position.copy(hit);
      }
    }
    if (state.target) {
      if (!state.near) state.marker.position.addScaledVector(state.aim.direction,-.011);
      state.marker.visible=true;
    }
  }

  function take(state,item,button,grip=state) {
    if (!item||item.owner) return;
    const node=item.node,close=grip.near;
    const inverse=rotation.copy(grip.orientation).invert();
    const hold={item,button,progress:close?1:0,from:node.position.clone(),fromRotation:node.quaternion.clone(),
      offset:new THREE.Vector3(),rotation:new THREE.Quaternion()};
    if (close) {
      hold.offset.copy(node.position).sub(grip.position).applyQuaternion(inverse);
      hold.rotation.copy(inverse).multiply(node.quaternion);
    } else {
      // An aimed grab brings the object into reach upright, with the open
      // spread facing the reader and the cup handle aligned with the grip.
      const yaw=state.hasRay?Math.atan2(-state.aim.direction.x,-state.aim.direction.z):0;
      desiredRotation.setFromEuler(angles.set(item.book ? .56 : 0,yaw,0,'YXZ'));
      hold.rotation.copy(inverse).multiply(desiredRotation);
      hold.offset.set(item.book?-.075:-.079,item.book?-.012:-.05,0)
        .applyQuaternion(desiredRotation).applyQuaternion(inverse);
    }
    state.hold=hold;item.owner=state;item.settle=null;state.marker.visible=false;
  }

  function follow(state,dt) {
    const hold=state.hold,node=hold.item.node;
    state.marker.visible=false;
    desired.copy(hold.offset).applyQuaternion(state.orientation).add(state.position);
    desiredRotation.copy(state.orientation).multiply(hold.rotation);
    hold.progress=Math.min(1,hold.progress+dt/.24);
    const t=THREE.MathUtils.smoothstep(hold.progress,0,1);
    node.position.lerpVectors(hold.from,desired,t);
    node.quaternion.slerpQuaternions(hold.fromRotation,desiredRotation,t);
  }

  function release(state,place) {
    state.pending=null;
    const hold=state.hold;
    if (!hold) return;
    const item=hold.item,node=item.node;
    state.hold=null;item.owner=null;
    if (place&&Math.abs(node.position.x)<.76&&Math.abs(node.position.z)<.56&&
        Math.abs(node.position.y-item.home.y)<.54) {
      // Park flat and reserve enough room for the book to open on the table.
      // Resting spots remain reserved while the other hand holds its piece.
      const x=item.book?clamp(node.position.x,-.16,.22):clamp(node.position.x,-.49,.48);
      const z=clamp(node.position.z,item.book ? -.16 : -.31,item.book ? .16 : .31);
      const other=items[item.book?1:0];
      const bookX=item.book?x:other.rest.x,cupX=item.book?other.rest.x:x;
      const clear=Math.abs(z-other.rest.z)>.29 || cupX>bookX+.25 || cupX<bookX-.52;
      if (clear) {item.rest.set(x,item.home.y,z);item.restRotation.identity();}
    }
    item.settle={elapsed:0,from:node.position.clone(),fromRotation:node.quaternion.clone()};
  }

  function begin(state,button,now,canSqueeze=false) {
    if (state.hold) {
      if (button==='select'&&state.hold.button==='squeeze'&&state.hold.item.book) props.toggleBook();
      return;
    }
    if (state.pending) return;
    const item=state.target;
    if (!item) return;
    if (item.owner) {
      if (item.book&&item.owner!==state) props.toggleBook();
      return;
    }
    if (item.book&&button==='select') {
      if (canSqueeze) props.toggleBook();
      else state.pending={item,at:now,near:state.near,position:state.position.clone(),orientation:state.orientation.clone()};
    } else take(state,item,button);
  }

  function end(state,button) {
    if (state.pending&&button==='select') {
      if (!state.pending.item.owner) props.toggleBook();
      state.pending=null;
    }
    if (state.hold?.button===button) release(state,true);
  }

  function input(event) {
    if (!session||event.frame?.session!==session) return;
    const source=event.inputSource;
    if (source.targetRayMode!=='tracked-pointer'&&!source.hand) return;
    const button=event.type.startsWith('squeeze')?'squeeze':'select';
    const state=handState(source),space=getReferenceSpace();
    if (!space) return;
    prepare();
    const tracked=sample(state,source,event.frame,space);
    // When joint data exists, the pinch hysteresis below owns hand input.
    if (source.hand&&(button==='squeeze'||(state.pinchWidth!==null||state.pinching))) return;
    if (event.type.endsWith('end')) {end(state,button);return;}
    if (!tracked) return;
    target(state);
    const canSqueeze=!source.hand&&source.gamepad?.mapping==='xr-standard'&&source.gamepad.buttons.length>1;
    begin(state,button,performance.now(),canSqueeze);
  }

  function forget(source) {
    const state=hands.get(source);
    if (!state) return;
    release(state,false);table.remove(state.marker);hands.delete(source);
  }
  function changed(event) {for (const source of event.removed) forget(source);}
  const bindings=[['squeezestart',input],['squeezeend',input],['selectstart',input],['selectend',input],['inputsourceschange',changed]];

  function reset() {
    for (const source of hands.keys()) forget(source);
    for (const item of items) {
      item.node.position.copy(item.rest);item.node.quaternion.copy(item.restRotation);item.settle=null;
    }
    movement?.reset();
  }

  function attach(next) {
    for (const [name,handler] of bindings) session?.removeEventListener(name,handler);
    reset();session=next;movement=next?loungeMovement(rig,lounge.group):null;
    for (const [name,handler] of bindings) session?.addEventListener(name,handler);
  }

  function update(frame,space,dt) {
    if (!session||frame.session!==session) return;
    movement.update(frame,space,dt);
    prepare();
    const now=performance.now();
    for (const source of session.inputSources) {
      if (source.targetRayMode!=='tracked-pointer'&&!source.hand) continue;
      const state=handState(source);
      const tracked=sample(state,source,frame,space);
      if (!tracked||(source.hand&&state.pinching&&state.pinchWidth===null)) {
        // Freeze briefly while the optical fingertips are occluded. A lost
        // pinch must never count as a tap on the cover or a deliberate drop.
        state.lost+=dt;state.marker.visible=false;
        if (state.lost>lostTrackingDelay) {release(state,false);state.pinching=false;}
        continue;
      }
      state.lost=0;
      if (!state.hold) target(state);
      if (state.pinchWidth!==null) {
        const pinching=state.pinchWidth<(state.pinching ? .040 : .024);
        if (pinching&&!state.pinching) begin(state,'select',now);
        if (!pinching&&state.pinching) end(state,'select');
        state.pinching=pinching;
      }
      if (state.pending&&(now-state.pending.at>210||state.pending.position.distanceToSquared(state.position)>.024**2)) {
        const pending=state.pending;state.pending=null;
        take(state,pending.item,'select',pending);
      }
      if (state.hold) follow(state,dt);
    }
    for (const item of items) {
      const settle=item.settle;
      if (!settle) continue;
      settle.elapsed+=dt;
      const t=THREE.MathUtils.smoothstep(Math.min(1,settle.elapsed/returnTime),0,1);
      item.node.position.lerpVectors(settle.from,item.rest,t);
      item.node.quaternion.slerpQuaternions(settle.fromRotation,item.restRotation,t);
      if (t>=1) item.settle=null;
    }
  }
  return {attach,reset,update};
}
