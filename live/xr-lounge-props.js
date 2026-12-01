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
export function createLoungeXRInteraction(rig,lounge,getReferenceSpace,folio) {
  const props=lounge.tableProps,table=props.book.parent;
  const items=[props.book,props.cup].map(node=>({
    node,book:node===props.book,rest:node.position.clone(),restRotation:node.quaternion.clone(),
    home:node.position.clone(),owner:null,settle:null,
    inverse:new THREE.Matrix4(),bounds:new THREE.Box3(),
  }));
  const hands=new Map(),portraits=lounge.portraits.map(({mesh})=>mesh);
  const worldToTable=new THREE.Matrix4(),tableOrientation=new THREE.Quaternion();
  const pick=new THREE.Raycaster(),portraitHits=[],occluders=[],surfaceHits=[],normal=new THREE.Vector3();
  let summoner=null;
  const rigToTable=new THREE.Matrix4(),rigRotation=new THREE.Quaternion(),rotation=new THREE.Quaternion();
  const localRay=new THREE.Ray(),hit=new THREE.Vector3(),point=new THREE.Vector3();
  const rawGrip=new THREE.Vector3(),motionStep=new THREE.Vector3(),worldAxes=new THREE.Quaternion();
  const desired=new THREE.Vector3(),desiredRotation=new THREE.Quaternion(),angles=new THREE.Euler(0,0,0,'YXZ');
  const markerGeometry=new THREE.SphereGeometry(.009,10,8);
  const markerMaterial=new THREE.MeshBasicMaterial({color:0xf3dbaf,toneMapped:false});
  let session=null,movement=null;

  function handState(source) {
    let state=hands.get(source);
    if (state) return state;
    const marker=new THREE.Mesh(markerGeometry,markerMaterial);
    marker.visible=false;table.add(marker);
    state={source,tracked:false,marker,worldHit:new THREE.Vector3(),position:new THREE.Vector3(),orientation:new THREE.Quaternion(),aim:new THREE.Ray(),
      worldPosition:new THREE.Vector3(),worldOrientation:new THREE.Quaternion(),worldAim:new THREE.Raycaster(),
      hasRay:false,pinchWidth:null,pinching:false,waitForOpen:false,target:null,near:false,portrait:false,page:null,
      fortuneHit:null,fortuneButton:null,hold:null,lost:0,
      previousGrip:new THREE.Vector3(),motionPosition:new THREE.Vector3(),gripKind:null};
    hands.set(source,state);
    return state;
  }

  function prepare() {
    rig.updateWorldMatrix(true,false);
    rig.getWorldQuaternion(worldAxes);
    table.updateWorldMatrix(true,false);
    worldToTable.copy(table.matrixWorld).invert();
    rigToTable.multiplyMatrices(worldToTable,rig.matrixWorld);
    table.getWorldQuaternion(tableOrientation);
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
    let kind=grip?'grip':'aim';
    if (source.hand && frame.getJointPose) {
      const thumb=source.hand.get('thumb-tip'),index=source.hand.get('index-finger-tip'),wrist=source.hand.get('wrist');
      const a=thumb&&frame.getJointPose(thumb,space)?.transform,b=index&&frame.getJointPose(index,space)?.transform;
      if (a&&b) {
        point.copy(b.position);rawGrip.copy(a.position);
        state.pinchWidth=rawGrip.distanceTo(point);
        rawGrip.lerp(point,.5);kind='pinch';
        grip=(wrist&&frame.getJointPose(wrist,space)?.transform)||grip||aim||b;
      }
    }
    grip=grip||aim;
    state.tracked=Boolean(grip);
    if (!grip) {state.gripKind=null;return false;}
    if (state.pinchWidth===null) rawGrip.copy(grip.position);
    // Only physical hand travel imparts momentum. A thumbstick step, snap turn
    // or change of tracking origin for the grip must not launch a held card.
    if(state.gripKind===kind){
      motionStep.subVectors(rawGrip,state.previousGrip).applyQuaternion(worldAxes);
      state.motionPosition.add(motionStep);
    }
    state.previousGrip.copy(rawGrip);state.gripKind=kind;
    state.position.copy(rawGrip).applyMatrix4(rigToTable);
    state.orientation.copy(grip.orientation).premultiply(rigRotation);
    state.worldPosition.copy(state.position).applyMatrix4(table.matrixWorld);
    state.worldOrientation.copy(state.orientation).premultiply(tableOrientation);
    if (aim) {
      state.worldAim.ray.copy(state.aim).applyMatrix4(table.matrixWorld);
      state.worldAim.far=maxRay;
    } else {
      // Some optical hand inputs expose joints without an aim pose. A short
      // ray towards the paper permits direct touch without selecting from afar.
      props.book.updateWorldMatrix(true,false);
      normal.set(0,1,0).transformDirection(props.book.matrixWorld);
      state.worldAim.ray.origin.copy(state.worldPosition).addScaledVector(normal,.055);
      state.worldAim.ray.direction.copy(normal).negate();state.worldAim.far=.11;
    }
    return true;
  }

  // The other hand supports the book so the selecting hand can turn to its
  // choices. With a single tracked input the reader supplies a stable pose.
  function supportingHand() {
    if (!summoner||!hands.get(summoner)?.tracked) return null;
    for (const [source,state] of hands) {
      if (source!==summoner&&state.tracked&&!state.hold&&!state.fortuneButton) return state;
    }
    return null;
  }

  function getBookHand(outPosition,outQuaternion) {
    const state=supportingHand();
    if (!state) return false;
    outPosition.copy(state.position).applyMatrix4(table.matrixWorld);
    outQuaternion.copy(state.orientation).premultiply(tableOrientation);
    return true;
  }

  function onFortunePage() {
    return folio.fortune&&folio.active&&folio.readable&&props.currentPage===2;
  }

  function targetPage(state) {
    if (!folio.readable||state===supportingHand()) return false;
    if (onFortunePage()) {
      const selection=folio.fortune.look(state.worldAim,state.worldPosition);
      if (selection) {
        state.fortuneHit=selection;
        state.worldHit.copy(selection.point);
        state.marker.position.copy(state.worldHit).addScaledVector(state.worldAim.ray.direction,-.007).applyMatrix4(worldToTable);
        state.marker.scale.setScalar(.58);
        state.marker.visible=true;
        return true;
      }
    }
    // Pinching near a printed line should work even if the tracked aim ray
    // points past it. Cast towards the paper from just above the fingertips.
    props.book.updateWorldMatrix(true,false);
    normal.set(0,1,0).transformDirection(props.book.matrixWorld);
    pick.ray.origin.copy(state.position).applyMatrix4(table.matrixWorld).addScaledVector(normal,.035);
    pick.ray.direction.copy(normal).negate();
    pick.far=.09;
    // Skip expensive paper mesh intersections when a fingertip is nowhere
    // near the folio. The local bounds enclose both covers and all pages.
    point.copy(state.position).applyMatrix4(items[0].inverse);
    if (items[0].bounds.distanceToPoint(point)<.10) state.page=props.pageAction(pick,state.worldHit);
    if (!state.page&&state.hasRay) {
      pick.ray.copy(state.aim).applyMatrix4(table.matrixWorld);
      pick.far=maxRay;
      localRay.copy(state.aim).applyMatrix4(items[0].inverse);
      if (localRay.intersectsBox(items[0].bounds)) state.page=props.pageAction(pick,state.worldHit);
    }
    if (!state.page) return false;
    state.marker.position.copy(state.worldHit).addScaledVector(normal,.009).applyMatrix4(worldToTable);
    state.marker.visible=true;return true;
  }

  function target(state) {
    state.target=null;state.near=false;state.page=null;state.fortuneHit=null;state.portrait=false;
    state.marker.visible=false;state.marker.scale.setScalar(1);
    if (folio.active&&targetPage(state)) return;
    // Near touch takes precedence. An invisible, slightly expanded hull on
    // each piece makes small handles usable without tracing all page meshes.
    let nearest=.076;
    for (const item of items) {
      if (item.owner||(item.book&&folio.active)) continue;
      point.copy(state.position).applyMatrix4(item.inverse);
      const distance=item.bounds.distanceToPoint(point);
      if (distance>=nearest) continue;
      nearest=distance;state.target=item;state.near=true;
      item.bounds.clampPoint(point,state.marker.position).applyMatrix4(item.node.matrix);
    }
    if (!state.near && state.hasRay) {
      nearest=maxRay;
      for (const item of items) {
        if (item.owner||(item.book&&folio.active)) continue;
        localRay.copy(state.aim).applyMatrix4(item.inverse);
        if (!localRay.intersectBox(item.bounds,hit)) continue;
        hit.applyMatrix4(item.node.matrix);
        const distance=hit.distanceTo(state.aim.origin);
        if (distance>=nearest) continue;
        nearest=distance;state.target=item;state.marker.position.copy(hit);
      }
      if (!folio.active) {
        pick.ray.copy(state.aim).applyMatrix4(table.matrixWorld);
        pick.far=maxRay;portraitHits.length=0;
        pick.intersectObjects(portraits,false,portraitHits);
        const portrait=portraitHits[0];
        if (portrait) {
          point.copy(portrait.point).applyMatrix4(worldToTable);
          if (point.distanceTo(state.aim.origin)<nearest) {
            state.portrait=true;state.target=null;state.marker.position.copy(point);
          }
        }
      }
    }
    if (state.target||state.portrait) {
      state.worldHit.copy(state.marker.position).applyMatrix4(table.matrixWorld);
      if (!state.near) state.marker.position.addScaledVector(state.aim.direction,-.011);
      state.marker.visible=true;
    }
  }

  function take(state,item,button) {
    if (!item||item.owner) return;
    const node=item.node,close=state.near;
    const inverse=rotation.copy(state.orientation).invert();
    const hold={item,button,progress:close?1:0,from:node.position.clone(),fromRotation:node.quaternion.clone(),
      offset:new THREE.Vector3(),rotation:new THREE.Quaternion()};
    if (close) {
      hold.offset.copy(node.position).sub(state.position).applyQuaternion(inverse);
      hold.rotation.copy(inverse).multiply(node.quaternion);
    } else {
      // Bring the cup into reach upright, with its handle aligned to the grip.
      const yaw=state.hasRay?Math.atan2(-state.aim.direction.x,-state.aim.direction.z):0;
      desiredRotation.setFromEuler(angles.set(0,yaw,0,'YXZ'));
      hold.rotation.copy(inverse).multiply(desiredRotation);
      hold.offset.set(-.079,-.05,0)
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
    const hold=state.hold;
    if (!hold) return;
    const item=hold.item,node=item.node;
    state.hold=null;item.owner=null;
    if (place&&Math.abs(node.position.x)<.76&&Math.abs(node.position.z)<.56&&
        Math.abs(node.position.y-item.home.y)<.54) {
      // Reserve the book's tabletop footprint, including its open cover.
      const x=clamp(node.position.x,-.49,.48),z=clamp(node.position.z,-.31,.31);
      const bookAt=items[0].rest;
      const clear=Math.abs(z-bookAt.z)>.29 || x>bookAt.x+.25 || x<bookAt.x-.52;
      if (clear) {item.rest.set(x,item.home.y,z);item.restRotation.identity();}
    }
    item.settle={elapsed:0,from:node.position.clone(),fromRotation:node.quaternion.clone()};
  }

  function clearPath(state) {
    if (state.near) return true;
    // Confirm an intentional distant selection against visible furnishings
    // once, on press. Hover only intersects three portraits and two props.
    pick.ray.copy(state.aim).applyMatrix4(table.matrixWorld);
    pick.far=Math.max(0,pick.ray.origin.distanceTo(state.worldHit)-.018);
    occluders.length=0;
    pick.intersectObject(lounge.group,true,occluders);
    for (const {object,face} of occluders) {
      if (!object.isMesh||object.geometry===markerGeometry) continue;
      const material=Array.isArray(object.material)?object.material[face.materialIndex]:object.material;
      if (!material?.visible||(material.transparent&&material.opacity<.25)) continue;
      let node=object;
      while (node&&node.visible) node=node.parent;
      if (!node) return false;
    }
    return true;
  }

  function hitBookSurface(state) {
    // The forgiving pickup hull is useful for hover. On selection place the
    // feedback on the actual leather, including with a tilted tabletop book.
    props.book.updateWorldMatrix(true,true);
    if (state.near) {
      normal.set(0,1,0).transformDirection(props.book.matrixWorld);
      pick.ray.origin.copy(state.worldHit).addScaledVector(normal,.10);
      pick.ray.direction.copy(normal).negate();pick.far=.20;
    } else {
      pick.ray.copy(state.aim).applyMatrix4(table.matrixWorld);pick.far=maxRay;
    }
    surfaceHits.length=0;pick.intersectObject(props.book,true,surfaceHits);
    if (surfaceHits.length) state.worldHit.copy(surfaceHits[0].point);
    return state.near||surfaceHits.length>0;
  }

  function begin(state,button) {
    if (state.hold||state.fortuneButton) return;
    if (state.fortuneHit&&onFortunePage()) {
      const consumed=folio.fortune.press(state.source,state.fortuneHit,state.worldAim,state.worldPosition,state.worldOrientation,state.motionPosition);
      if (consumed) {state.fortuneButton=button;state.marker.visible=false;}
    } else if (state.page&&button==='select'&&folio.readable) {
      folio.action(state.page,state.worldHit);state.marker.visible=false;
    } else if (!folio.active&&(state.target?.book||(state.portrait&&button==='select'))) {
      if (clearPath(state)&&(!state.target?.book||hitBookSurface(state))) {
        summoner=state.source;
        folio.summon(false,state.worldHit);
      }
    } else if (state.target&&!state.target.book) {
      take(state,state.target,button);
    }
  }

  function endFortune(state,cancel) {
    if (!state.fortuneButton) return;
    state.fortuneButton=null;state.fortuneHit=null;
    if (folio.fortune?.owns(state.source)) folio.fortune.release(state.source,cancel);
  }

  function moveFortune(state) {
    if (folio.fortune?.owns(state.source)) {
      folio.fortune.move(state.source,state.worldAim,state.worldPosition,state.worldOrientation,state.motionPosition);
    }
  }

  function end(state,button,tracked=true) {
    if (button===state.fortuneButton) {
      const valid=tracked&&onFortunePage();
      if (valid) moveFortune(state);
      endFortune(state,!valid);
    }
    if (state.hold?.button===button) release(state,true);
  }

  function input(event) {
    if (!session||event.frame?.session!==session) return;
    if (session.visibilityState&&session.visibilityState!=='visible') return;
    const source=event.inputSource;
    if (source.targetRayMode!=='tracked-pointer'&&!source.hand) return;
    const button=event.type.startsWith('squeeze')?'squeeze':'select';
    const state=handState(source),space=getReferenceSpace();
    if (!space) {endFortune(state,true);return;}
    prepare();
    const tracked=sample(state,source,event.frame,space);
    // When joint data exists, the pinch hysteresis below owns hand input.
    if (source.hand&&(button==='squeeze'||(state.pinchWidth!==null||state.pinching))) return;
    if (event.type.endsWith('end')) {end(state,button,tracked);return;}
    if (!tracked) return;
    target(state);
    begin(state,button);
  }

  function forget(source) {
    const state=hands.get(source);
    if (!state) return;
    endFortune(state,true);release(state,false);table.remove(state.marker);hands.delete(source);
  }
  function changed(event) {for (const source of event.removed) forget(source);}
  function visibilityChanged() {
    if (session?.visibilityState==='visible') return;
    for (const state of hands.values()) {
      endFortune(state,true);state.fortuneHit=null;state.marker.visible=false;
      if (state.source.hand) state.waitForOpen=true;
    }
  }
  const bindings=[['squeezestart',input],['squeezeend',input],['selectstart',input],['selectend',input],
    ['inputsourceschange',changed],['visibilitychange',visibilityChanged]];

  function reset() {
    for (const source of hands.keys()) forget(source);
    summoner=null;
    const cup=items[1];
    cup.node.position.copy(cup.rest);cup.node.quaternion.copy(cup.restRotation);cup.settle=null;
    movement?.reset();
  }

  function attach(next) {
    for (const [name,handler] of bindings) session?.removeEventListener(name,handler);
    reset();session=next;movement=next?loungeMovement(rig,lounge.group):null;
    for (const [name,handler] of bindings) session?.addEventListener(name,handler);
  }

  function update(frame,space,dt) {
    if (!session||frame.session!==session) return;
    if (session.visibilityState&&session.visibilityState!=='visible') return;
    movement.update(frame,space,dt);
    prepare();
    for (const source of session.inputSources) {
      if (source.targetRayMode!=='tracked-pointer'&&!source.hand) continue;
      const state=handState(source);
      if (state.fortuneButton&&!onFortunePage()) endFortune(state,true);
      const tracked=sample(state,source,frame,space);
      if (!tracked||(source.hand&&state.pinching&&state.pinchWidth===null)) {
        // Freeze briefly while the optical fingertips are occluded. A lost
        // pinch must never count as a tap on the cover or a deliberate drop.
        state.lost+=dt;state.marker.visible=false;
        if (state.lost>lostTrackingDelay) {
          if (source.hand&&state.fortuneButton) state.waitForOpen=true;
          endFortune(state,true);release(state,false);state.pinching=false;
        }
        continue;
      }
      state.lost=0;
      if (state.waitForOpen) {
        if (state.pinchWidth===null||state.pinchWidth<.040) continue;
        state.waitForOpen=false;
      }
      if (state.fortuneButton) moveFortune(state);
      else if (!state.hold) target(state);
      if (state.pinchWidth!==null) {
        const pinching=state.pinchWidth<(state.pinching ? .040 : .024);
        if (pinching&&!state.pinching) begin(state,'select');
        if (!pinching&&state.pinching) end(state,'select');
        state.pinching=pinching;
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
  return {attach,reset,update,getBookHand};
}
