import * as THREE from '../three.module.min.js';

// Both classrooms use native WebXR select events for controllers and hand
// pinches. Only a press beginning on a visible Hide button belongs to it.
export function createXRMoleculeHide(control,{rig,blocked=()=>false,enabled=()=>true}){
  const raycaster=new THREE.Raycaster(),matrix=new THREE.Matrix4();
  const presses=new Map();
  let session=null,space=null,camera=null;

  function aim(frame,source){
    if(!enabled()||!space||!camera||session?.visibilityState!=='visible'||
       !source?.targetRaySpace||!frame)return false;
    const pose=frame.getPose(source.targetRaySpace,space);
    if(!pose)return false;
    rig.updateWorldMatrix(true,false);
    matrix.fromArray(pose.transform.matrix).premultiply(rig.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(matrix);
    raycaster.ray.direction.set(0,0,-1).transformDirection(matrix);
    raycaster.camera=camera;
    return !blocked(source,raycaster);
  }
  function forget(source){
    clearTimeout(presses.get(source)?.timer);
    presses.delete(source);
    control.clear(source);
  }
  function reset(){
    for(const source of presses.keys())forget(source);
    control.reset();
    space=camera=null;
  }
  function update(frame,referenceSpace,viewer){
    space=referenceSpace;camera=viewer;
    if(!session||!enabled())return;
    for(const source of session.inputSources){
      const press=presses.get(source);
      if(!aim(frame,source)){
        control.clear(source);
        if(press)press.valid=false;
        continue;
      }
      const target=control.hover(raycaster,source,camera);
      if(press&&target!=='button')press.valid=false;
    }
  }
  function down(event){
    const source=event.inputSource;
    const previous=presses.get(source);
    if(previous){clearTimeout(previous.timer);presses.delete(source);}
    if(!aim(event.frame,source)||control.hover(raycaster,source,camera)!=='button')return;
    presses.set(source,{valid:true,timer:null});
    event.stopImmediatePropagation();
  }
  function select(event){
    const source=event.inputSource,press=presses.get(source);
    if(!press)return;
    event.stopImmediatePropagation();
    if(press.valid&&aim(event.frame,source))control.activate(raycaster,source,camera);
    press.valid=false;
  }
  function up(event){
    const source=event.inputSource,press=presses.get(source);
    if(!press)return;
    event.stopImmediatePropagation();
    // Some runtimes dispatch select immediately after selectend; preserve
    // ownership through both. A cancelled trigger produces no select.
    clearTimeout(press.timer);
    press.timer=setTimeout(()=>{if(presses.get(source)===press)presses.delete(source);},100);
  }
  function changed(event){for(const source of event.removed)forget(source);}
  function visibility(){if(session?.visibilityState!=='visible')reset();}
  const events=[['selectstart',down],['select',select],['selectend',up],
    ['inputsourceschange',changed],['visibilitychange',visibility]];
  function attach(next){
    if(session===next)return;
    for(const [type,handler] of events)session?.removeEventListener(type,handler,true);
    reset();session=next;
    for(const [type,handler] of events)session?.addEventListener(type,handler,true);
  }
  return {attach,update,owns:source=>presses.has(source),reset};
}
