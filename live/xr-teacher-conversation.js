import * as THREE from '../three.module.min.js';

export function createXRTeacherConversation(scene,rig,referenceSpace,onToggle) {
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=128;
  const context=canvas.getContext('2d');
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  const material=new THREE.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
  const control=new THREE.Mesh(new THREE.PlaneGeometry(.384,.096),material);
  control.name='Cat Teacher conversation control';
  control.visible=false;
  scene.add(control);

  const raycaster=new THREE.Raycaster(),intersections=[];
  const origin=new THREE.Vector3(), direction=new THREE.Vector3();
  const orientation=new THREE.Quaternion();
  let session=null, hovered=false;
  let state={label:'语音对话',active:false,disabled:false};

  function draw() {
    const {label,active,disabled}=state;
    const c=context;
    c.clearRect(0,0,canvas.width,canvas.height);
    c.beginPath();
    if (c.roundRect) c.roundRect(4,4,504,120,24);
    else c.rect(4,4,504,120);
    c.fillStyle=hovered?'#2e3c4d':'rgba(17,25,36,.95)';
    c.fill();
    c.strokeStyle=active?'#e8c395':hovered?'#a0b6c9':'#638098';
    c.lineWidth=active||hovered?4:2;
    c.stroke();

    c.fillStyle=c.strokeStyle=disabled?'#b2becc':active?'#f2d4ad':'#e3eaf2';
    if (active) {
      c.fillRect(46,53,23,23);
    } else {
      c.lineCap='round';
      c.lineWidth=4;
      c.beginPath();
      c.ellipse(57,59,9,16,0,0,2*Math.PI);
      c.moveTo(40,61);
      c.arc(57,61,17,Math.PI,0,true);
      c.moveTo(57,78);
      c.lineTo(57,88);
      c.moveTo(49,88);
      c.lineTo(65,88);
      c.stroke();
    }
    c.font='500 38px system-ui, sans-serif';
    c.textBaseline='middle';
    c.fillText(label,89,65,390);
    map.needsUpdate=true;
  }

  function hitTest(ray) {
    if(!control.visible)return false;
    intersections.length=0;
    return ray.intersectObject(control,false,intersections).length>0;
  }

  function hit(frame,source,space) {
    if (!frame || !space || !source?.targetRaySpace) return false;
    let pose;
    try {pose=frame.getPose(source.targetRaySpace,space);}
    catch {return false;}
    if (!pose) return false;
    const {position,orientation:rotation}=pose.transform;
    origin.set(position.x,position.y,position.z).applyMatrix4(rig.matrixWorld);
    orientation.set(rotation.x,rotation.y,rotation.z,rotation.w);
    direction.set(0,0,-1).applyQuaternion(orientation).transformDirection(rig.matrixWorld);
    raycaster.set(origin,direction);
    return hitTest(raycaster);
  }

  function interactive() {
    return session && !state.disabled && session.visibilityState==='visible';
  }

  function hitsEvent(event) {
    if (!interactive()) return false;
    rig.updateWorldMatrix(true,false);
    return hit(event.frame,event.inputSource,referenceSpace());
  }

  function select(event) {
    if (hitsEvent(event)) onToggle(event.inputSource);
  }

  function attach(next,view) {
    if (session!==next) {
      session?.removeEventListener('select',select);
      session=next;
      session?.addEventListener('select',select);
    }
    control.visible=Boolean(session);
    hovered=false;
    if (!session) return;
    control.rotation.y=view.yaw;
    control.position.set(-.41,-.24,-1.28).applyEuler(control.rotation).add(origin.fromArray(view.position));
    control.updateMatrixWorld(true);
    draw();
  }

  function setState({label='语音对话',active=false,disabled=false}) {
    if (label===state.label && active===state.active && disabled===state.disabled) return;
    state={label,active,disabled};
    if (disabled) hovered=false;
    if (session) draw();
  }

  function update(frame,space) {
    if (!session) return;
    rig.updateWorldMatrix(true,false);
    let over=false;
    if (interactive()) {
      for (const source of session.inputSources) {
        if (hit(frame,source,space)) {
          over=true;
          break;
        }
      }
    }
    if (hovered===over) return;
    hovered=over;
    draw();
  }

  return {attach,setState,update,hitTest,hitsEvent};
}
