import * as THREE from '../three.module.min.js';

const front = new THREE.Vector3(0, 0, 1);
const rail = {width:1.48,height:.188,offset:.12};

export function paintBoardStroke(ctx, stroke, width, height) {
  if (!stroke.points.length) return;
  ctx.beginPath();
  ctx.lineWidth = stroke.width * Math.min(width, height) / 1000;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = ctx.fillStyle = stroke.color;
  for (const [index, [x,y]] of stroke.points.entries()) {
    if (index) ctx.lineTo(x * width, y * height);
    else ctx.moveTo(x * width, y * height);
  }
  if (stroke.points.length === 1) {
    const [[x,y]] = stroke.points;
    ctx.arc(x * width, y * height, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
  } else ctx.stroke();
}

function extendPath(points, next) {
  const last=points.at(-1);
  if (last && Math.hypot(last[0]-next[0],last[1]-next[1])<.00115) return null;
  const path=points.length>=512?points.filter((_,i)=>i%2===0||i===points.length-1):points;
  path.push(next);
  return path;
}

export function createPointerBoardInk(element,{point,canWrite,onDraft,onStroke}) {
  let pointer=null, draft=null;
  function clear() {
    const id=pointer;
    pointer=null;draft=null;onDraft(null);
    if (id!==null&&element.hasPointerCapture(id)) element.releasePointerCapture(id);
  }
  function move(event) {
    if (event.pointerId!==pointer) return false;
    const next=point(event);
    if (next) {
      const path=extendPath(draft.points,next);
      if (path) {draft.points=path;onDraft(draft);}
    }
    return true;
  }
  return {
    begin(event) {
      if (!event.shiftKey || event.button!==0 || pointer!==null || !canWrite()) return false;
      const start=point(event);
      if (!start) return false;
      event.preventDefault();
      pointer=event.pointerId;
      draft={points:[start],erase:event.altKey,color:'#243447',width:3};
      element.setPointerCapture(pointer);
      onDraft(draft);
      return true;
    },
    move,
    finish(event) {
      if (event.pointerId!==pointer) return false;
      if (event.type==='pointerup') move(event);
      const completed=draft;
      clear();
      if (event.type==='pointerup'&&canWrite()) onStroke(completed.points,completed);
      return true;
    },
    clear,
  };
}

export function createXRBoardInk(parent, {rig, getSurface, canWrite=()=>true, onDraft, onStroke,
  onFocus=()=>{}, onInteract=()=>{}, blocksInput=()=>false, language='en'} = {}) {
  const tools = new THREE.Group();
  tools.visible = false;
  parent.add(tools);
  const light = '#e8e5dc';
  const stripCanvas = document.createElement('canvas');
  stripCanvas.width = 1056; stripCanvas.height = 156;
  const stripContext = stripCanvas.getContext('2d');
  const stripTexture = new THREE.CanvasTexture(stripCanvas);
  stripTexture.colorSpace = THREE.SRGBColorSpace;
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(rail.width,rail.height),
    new THREE.MeshBasicMaterial({map:stripTexture,toneMapped:false,transparent:true}));
  tools.add(strip);

  const pen = new THREE.Group();
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.008,.008,.099,10),
    new THREE.MeshStandardMaterial({color:0x314044,metalness:.32,roughness:.43}));
  barrel.position.y = -.056;
  const nib = new THREE.Mesh(new THREE.ConeGeometry(.009,.03,10),
    new THREE.MeshStandardMaterial({color:0xcaad76,metalness:.45,roughness:.39}));
  nib.position.y = -.014;
  pen.add(barrel,nib); tools.add(pen);
  const cursor = new THREE.Mesh(new THREE.RingGeometry(.008,.012,28),
    new THREE.MeshBasicMaterial({color:0xb99862,side:THREE.DoubleSide,toneMapped:false}));
  tools.add(cursor);
  pen.visible = cursor.visible = false;

  const rayOrigin = new THREE.Vector3(), direction = new THREE.Vector3();
  const candidate = new THREE.Vector3(), grip = new THREE.Vector3(), thumb = new THREE.Vector3();
  const marker = new THREE.Vector3(), fromTip = new THREE.Vector3(), yAxis = new THREE.Vector3(0,1,0);
  const rotation = new THREE.Quaternion(), targetRotation = new THREE.Quaternion();
  const pinches = new Map(), claims = new Set();
  let session = null, referenceSpace = null, active = null, draft = null, preferred = null;
  let focused = false, erase = false, notice = '', noticeUntil = 0, lostAt = null;
  const label = (en,zh) => language === 'zh' ? zh : en;

  function drawStrip() {
    const c = stripContext;
    c.clearRect(0,0,1056,156);
    c.beginPath();
    if (c.roundRect) c.roundRect(8,8,1040,140,22);
    else c.rect(8,8,1040,140);
    c.fillStyle='rgba(18,24,31,.95)';c.fill();
    c.strokeStyle='rgba(196,204,208,.32)';c.lineWidth=2;c.stroke();
    c.fillStyle='rgba(180,192,201,.12)';
    c.fillRect(erase?196:30,25,erase?164:150,106);
    c.font='500 53px Arial, sans-serif';c.textBaseline='middle';c.textAlign='center';
    c.fillStyle=erase?'#b9c1c7':light;c.fillText(label('Pen','笔'),105,78);
    c.fillStyle=erase?light:'#b9c1c7';c.fillText(label('Erase','橡皮'),278,78);
    c.fillStyle='#bca076';c.fillRect(erase?248:75,116,60,3);
    c.fillStyle='#59646e';c.fillRect(383,45,2,66);
    c.textAlign='left';c.font='43px Arial, sans-serif';c.fillStyle=light;
    c.fillText(notice||label('Write a formula, then circle it','写下分子式，再圈起来'),417,78,599);
    stripTexture.needsUpdate=true;
  }
  drawStrip();

  function setFocus(next) {
    if (next===focused) return;
    focused=next;tools.visible=next;onFocus(next);
  }

  function getPose(frame, source, space, jointName) {
    if (!source || !space) return null;
    try {
      const pose=jointName?frame.getJointPose?.(source.hand?.get(jointName),space):frame.getPose(source,space);
      return pose&&!pose.emulatedPosition?pose.transform:null;
    } catch { return null; }
  }

  function worldPoint(pose, out) {
    return out.copy(pose.position).applyMatrix4(rig.matrixWorld);
  }

  function sample(frame, source, space, surface) {
    if (source.targetRayMode!=='tracked-pointer') return null;
    if (source.hand) {
      const index=getPose(frame,source,space,'index-finger-tip');
      const pinching=getPose(frame,source,space,'thumb-tip');
      if (!index || !pinching) return null;
      worldPoint(index,candidate);worldPoint(pinching,thumb);
      grip.copy(candidate).lerp(thumb,.35);
    } else {
      const aim=getPose(frame,source.targetRaySpace,space);
      const handle=getPose(frame,source.gripSpace,space)||aim;
      if (!aim||!handle) return null;
      worldPoint(handle,grip);worldPoint(aim,rayOrigin);
      direction.set(0,0,-1).applyQuaternion(rotation.copy(aim.orientation)).transformDirection(rig.matrixWorld);
      candidate.copy(grip).addScaledVector(direction,.105);
      const rayDepth=(surface.z-rayOrigin.z)/direction.z;
      // Near contact takes precedence; the short ray helps when the controller
      // tip and its virtual counterpart have slightly different offsets.
      if (candidate.z-surface.z>.10 && direction.z<-.20 && rayDepth>=0 && rayDepth<.55) {
        candidate.copy(rayOrigin).addScaledVector(direction,rayDepth);
      }
    }
    if (candidate.z<surface.z-.065 || candidate.z>surface.z+.13) return null;
    const dx=candidate.x-surface.x, top=surface.y+surface.height/2;
    const dy=top-candidate.y;
    const stripY=surface.y-surface.height/2-rail.offset;
    let target=null, point=null;
    if (Math.abs(dx)<rail.width/2 && Math.abs(candidate.y-stripY)<rail.height/2) {
      const railX=(dx/rail.width+.5)*1056;
      if (railX>=20 && railX<375) target=railX<188?'pen':'erase';
    } else if (Math.abs(dx)<=surface.width/2 && dy>=0 && dy<=surface.height) {
      target='ink';point=[.5+dx/surface.width,dy/surface.height];
    }
    return target?{target,point,x:candidate.x,y:candidate.y,z:surface.z+.007,
      penX:grip.x,penY:grip.y,penZ:grip.z}:null;
  }

  function commit(save) {
    const completed=draft;
    active=null;draft=null;lostAt=null;
    if (!completed) return;
    onDraft(null);
    if (save&&completed.points.length) onStroke(completed.points,{erase:completed.erase,color:completed.color,width:completed.width});
  }

  function begin(source, hit) {
    if (!hit||active) return;
    claims.add(source);onInteract();
    if (hit.target!=='ink') {erase=hit.target==='erase';drawStrip();return;}
    active=source;lostAt=null;
    draft={points:[hit.point],erase,color:'#243447',width:3};
    onDraft(draft);
  }

  function extend(hit) {
    if (hit.target!=='ink') return;
    const path=extendPath(draft.points,hit.point);
    if (path) {draft.points=path;onDraft(draft);}
  }

  function triggerDown(event) {
    if (!referenceSpace||!focused||!canWrite()||event.inputSource.hand||blocksInput(event.inputSource)) return;
    const surface=getSurface();if(!surface)return;
    rig.updateWorldMatrix(true,false);
    begin(event.inputSource,sample(event.frame,event.inputSource,referenceSpace,surface));
  }
  function triggerUp(event) {
    if (event.inputSource===active) {
      const surface=getSurface();
      if (surface&&referenceSpace) {
        const last=sample(event.frame,event.inputSource,referenceSpace,surface);
        if (last?.target==='ink') extend(last);
      }
      commit(canWrite());
    }
    // Keep the claim through the matching select event, then release it.
    if(claims.has(event.inputSource))setTimeout(()=>claims.delete(event.inputSource),0);
  }
  function sourcesChanged(event) {
    for (const source of event.removed) {
      if (active===source) commit(false);
      pinches.delete(source);claims.delete(source);
    }
  }
  const bindings=[['selectstart',triggerDown],['selectend',triggerUp],['inputsourceschange',sourcesChanged]];

  function attach(next) {
    if (next===session) return;
    for (const [type,listener] of bindings) session?.removeEventListener(type,listener);
    commit(false);pinches.clear();claims.clear();setFocus(false);preferred=null;
    session=next;referenceSpace=null;erase=false;notice='';noticeUntil=0;drawStrip();
    for (const [type,listener] of bindings) session?.addEventListener(type,listener);
  }

  function leaveBoard() {
    commit(false);setFocus(false);cursor.visible=pen.visible=false;
    for (const source of pinches.keys()) claims.delete(source);
    pinches.clear();
  }

  function update(frame, space, dt) {
    referenceSpace=space;
    const surface=getSurface();
    if (!session||!space||!surface||!frame||session.visibilityState!=='visible'||!canWrite()) {
      leaveBoard();return;
    }
    const now=performance.now();
    if (noticeUntil&&now>=noticeUntil){noticeUntil=0;notice='';drawStrip();}
    const viewer=frame.getViewerPose(space);
    if (!viewer){leaveBoard();return;}
    rig.updateWorldMatrix(true,false);
    worldPoint(viewer.transform,candidate);
    const zone=candidate.z>surface.z-.08&&candidate.z-surface.z<(focused?1.44:1.22)&&
      Math.abs(candidate.x-surface.x)<surface.width/2+.48;
    setFocus(zone);
    if (!zone) {leaveBoard();return;}
    strip.position.set(surface.x,surface.y-surface.height/2-rail.offset,surface.z+.012);
    let shown=null, liveHit=null;
    for (const source of session.inputSources) {
      if(source!==active&&blocksInput(source))continue;
      const hit=sample(frame,source,space,surface);
      if (source.hand) {
        const was=pinches.get(source)||false;
        // The finger data from sample is also used for the distance test.
        const nowPinched=hit?grip.distanceToSquared(thumb)<(.65*(was?.042:.030))**2:was;
        pinches.set(source,nowPinched);
        if (nowPinched&&!was) begin(source,hit);
        if (!nowPinched&&was) {if (active===source) commit(true);claims.delete(source);}
        if (!hit&&was) {
          const index=getPose(frame,source,space,'index-finger-tip'), tip=getPose(frame,source,space,'thumb-tip');
          if (!index||!tip||Math.hypot(index.position.x-tip.position.x,index.position.y-tip.position.y,index.position.z-tip.position.z)>.042) {
            pinches.set(source,false);if (active===source) commit(Boolean(index&&tip));claims.delete(source);
          }
        }
      }
      if (!hit) continue;
      if (source===active) liveHit=hit;
      if (!shown||source===active||source===preferred) {shown={source,hit};}
    }
    if (active) {
      if (liveHit?.target==='ink') {lostAt=null;extend(liveHit);}
      else if (lostAt===null) lostAt=now;
      else if (now-lostAt>95) commit(true);
    }
    cursor.visible=Boolean(shown);
    const wasVisible=pen.visible;
    pen.visible=Boolean(shown&&shown.hit.target==='ink'&&!shown.source.hand&&!erase&&Math.hypot(shown.hit.penX-shown.hit.x,shown.hit.penY-shown.hit.y,shown.hit.penZ-shown.hit.z)<.22);
    if (shown) {
      const {hit,source}=shown;preferred=source;
      cursor.position.set(hit.x,hit.y,hit.z);
      cursor.material.color.set(erase?0xd7e5ee:0xc4a16a);
      cursor.scale.setScalar(erase?2.15:active? .82:1);
      if (pen.visible) {
        marker.copy(cursor.position);
        fromTip.set(hit.penX-hit.x,hit.penY-hit.y,hit.penZ-hit.z);
        if (fromTip.lengthSq()<.0001||fromTip.dot(front)<.01) fromTip.copy(front);
        targetRotation.setFromUnitVectors(yAxis,fromTip.normalize().negate());
        pen.position.copy(marker);
        if (wasVisible) pen.quaternion.slerp(targetRotation,1-Math.exp(-36*dt));
        else pen.quaternion.copy(targetRotation);
      }
    }
  }

  return {attach,update,cancel:()=>commit(false),owns:source=>claims.has(source),
    get writing(){return Boolean(active);},get nearBoard(){return focused;},
    setNotice(message){notice=message||'';noticeUntil=notice?performance.now()+3200:0;drawStrip();}};
}
