import * as THREE from '../three.module.min.js';

function buttonTexture(){
  const canvas=document.createElement('canvas');canvas.width=384;canvas.height=144;
  const ctx=canvas.getContext('2d');
  ctx.beginPath();ctx.moveTo(42,5);ctx.lineTo(342,5);
  ctx.quadraticCurveTo(379,5,379,42);ctx.lineTo(379,102);
  ctx.quadraticCurveTo(379,139,342,139);ctx.lineTo(42,139);
  ctx.quadraticCurveTo(5,139,5,102);ctx.lineTo(5,42);ctx.quadraticCurveTo(5,5,42,5);
  ctx.closePath();ctx.fillStyle='#23303a';ctx.fill();
  ctx.strokeStyle='#d6cdb8';ctx.lineWidth=5;ctx.stroke();
  ctx.fillStyle='#fffaf0';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='600 76px system-ui, sans-serif';ctx.fillText('Hide',192,70);
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  return map;
}

// Atom spheres and bond centre-lines are rigid in each target's local frame.
// Cache them once: pointing must not intersect thousands of triangles per eye.
function measureBody(object){
  object.updateWorldMatrix(true,true);
  const inverse=object.matrixWorld.clone().invert(),relative=new THREE.Matrix4();
  const bounds=new THREE.Box3(),partBounds=new THREE.Box3(),shapes=[];
  object.traverse(node=>{
    if(!node.isMesh||!node.visible)return;
    const geometry=node.geometry;
    relative.multiplyMatrices(inverse,node.matrixWorld);
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    partBounds.copy(geometry.boundingBox).applyMatrix4(relative);bounds.union(partBounds);
    if(geometry.type==='CylinderGeometry'){
      const {height,radiusTop,radiusBottom}=geometry.parameters;
      shapes.push({a:new THREE.Vector3(0,-height*.5,0).applyMatrix4(relative),
        b:new THREE.Vector3(0,height*.5,0).applyMatrix4(relative),
        radius:Math.max(radiusTop,radiusBottom)*relative.getMaxScaleOnAxis()});
    }else{
      if(!geometry.boundingSphere)geometry.computeBoundingSphere();
      shapes.push({sphere:geometry.boundingSphere.clone().applyMatrix4(relative)});
    }
  });
  return {bounds,sphere:bounds.getBoundingSphere(new THREE.Sphere()),shapes};
}

export function createMoleculeHide(parent,{getTargets,onHide,canHide=()=>true}){
  const focus=new Map(),buttons=new Map(),bodies=new WeakMap();
  const inverse=new THREE.Matrix4(),world=new THREE.Matrix4(),orientation=new THREE.Quaternion();
  const localRay=new THREE.Ray(),point=new THREE.Vector3(),center=new THREE.Vector3();
  const worldPosition=new THREE.Vector3(),eye=new THREE.Vector3(),up=new THREE.Vector3(),scale=new THREE.Vector3();
  const rayPoint=new THREE.Vector3(),bondPoint=new THREE.Vector3();
  const hits=[];
  let geometry,material,litMaterial,texture;

  function shown(target){
    if(!target?.object||!canHide(target.key))return false;
    for(let p=target.object;p;p=p.parent)if(!p.visible)return false;
    return true;
  }

  function bodyFor(object){
    let body=bodies.get(object);
    if(!body){body=measureBody(object);bodies.set(object,body);}
    return body;
  }

  function hitBody(raycaster,target){
    const object=target.object,body=bodyFor(object);
    object.updateWorldMatrix(true,false);
    localRay.copy(raycaster.ray).applyMatrix4(inverse.copy(object.matrixWorld).invert());
    if(!localRay.intersectsBox(body.bounds))return Infinity;
    let best=Infinity;
    for(const shape of body.shapes){
      if(shape.sphere){
        if(!localRay.intersectSphere(shape.sphere,point))continue;
      }else{
        if(localRay.distanceSqToSegment(shape.a,shape.b,rayPoint,bondPoint)>shape.radius*shape.radius)continue;
        point.copy(rayPoint);
      }
      const d=point.applyMatrix4(object.matrixWorld).distanceTo(raycaster.ray.origin);
      if(d>=raycaster.near&&d<=raycaster.far&&d<best)best=d;
    }
    return best;
  }

  function buttonFor(key){
    let button=buttons.get(key);
    if(button)return button;
    if(!geometry){
      geometry=new THREE.PlaneGeometry(1,1);texture=buttonTexture();
      material=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false});
      litMaterial=material.clone();litMaterial.color.setRGB(1.25,1.19,1.12);
    }
    const mesh=new THREE.Mesh(geometry,material);mesh.name='Hide';
    mesh.matrixAutoUpdate=false;mesh.renderOrder=2;
    parent.add(mesh);
    button={mesh,position:new THREE.Vector3(),center:new THREE.Vector3(),height:0};
    buttons.set(key,button);
    return button;
  }

  function place(target,camera){
    const button=buttonFor(target.key),{object}=target,body=bodyFor(object);
    object.updateWorldMatrix(true,false);
    center.copy(body.sphere.center).applyMatrix4(object.matrixWorld);button.center.copy(center);
    camera.updateWorldMatrix(true,false);camera.getWorldQuaternion(orientation);
    eye.setFromMatrixPosition(camera.matrixWorld);
    const height=THREE.MathUtils.clamp(eye.distanceTo(center)*.035,.034,.24);
    const radius=body.sphere.radius*object.matrixWorld.getMaxScaleOnAxis();
    if(target.anchor){
      (target.anchorObject||object).localToWorld(worldPosition.copy(target.anchor));
      worldPosition.addScaledVector(up.set(0,1,0).applyQuaternion(orientation),-height*.5);
    }else{
      worldPosition.copy(center).addScaledVector(up.set(0,1,0).applyQuaternion(orientation),-(radius+height*.69));
    }
    button.position.copy(worldPosition);button.height=height;
    world.compose(worldPosition,orientation,scale.set(height*2.67,height,1));
    parent.updateWorldMatrix(true,false);
    button.mesh.matrix.multiplyMatrices(inverse.copy(parent.matrixWorld).invert(),world);
    button.mesh.matrixWorldNeedsUpdate=true;button.mesh.updateMatrixWorld();
    return button;
  }

  function forgetUnused(key){
    const button=buttons.get(key);if(!button)return;
    let retained=false,lit=false;
    for(const state of focus.values())if(state.key===key){retained=true;if(state.over)lit=true;}
    if(retained)button.mesh.material=lit?litMaterial:material;
    else{button.mesh.removeFromParent();buttons.delete(key);}
  }

  function clear(source){
    const state=focus.get(source);if(!state)return;
    clearTimeout(state.timer);focus.delete(source);forgetUnused(state.key);
  }

  function aim(source,target,over){
    let state=focus.get(source);
    if(state?.key!==target.key){clear(source);state={key:target.key,timer:null,over:false};focus.set(source,state);}
    clearTimeout(state.timer);state.timer=null;state.over=over;
    forgetUnused(target.key);
  }

  function hover(raycaster,source,camera){
    if(!raycaster?.ray||!camera){clear(source);return null;}
    const targets=getTargets(),state=focus.get(source);
    let current=null,nearest=null,modelDepth=Infinity;
    for(const target of targets){
      if(!shown(target))continue;
      if(state&&target.key===state.key)current=target;
      const depth=hitBody(raycaster,target);
      if(depth<modelDepth){nearest=target;modelDepth=depth;}
    }
    if(state&&!current)clear(source);
    let button;
    if(current){
      button=place(current,camera);
      hits.length=0;raycaster.intersectObject(button.mesh,false,hits);
      if(hits.length&&hits[0].distance<=modelDepth+.001){
        aim(source,current,true);return 'button';
      }
    }
    if(nearest){
      if(nearest!==current)place(nearest,camera);
      aim(source,nearest,false);return 'model';
    }
    if(current){
      // A small corridor bridges the empty space from the atoms to the control.
      // This also works when a learner moves the controller slowly.
      if(raycaster.ray.distanceSqToSegment(button.center,button.position)<(button.height*.90)**2){
        aim(source,current,false);
      }else{
        state.over=false;forgetUnused(state.key);
        state.timer??=setTimeout(()=>clear(source),420);
      }
    }
    return null;
  }

  function activate(raycaster,source,camera){
    if(!focus.has(source)||hover(raycaster,source,camera)!=='button')return false;
    const key=focus.get(source).key;
    for(const [other,state] of focus)if(state.key===key)clear(other);
    onHide(key);
    return true;
  }

  function reset(){for(const source of focus.keys())clear(source);}
  function dispose(){reset();geometry?.dispose();material?.dispose();litMaterial?.dispose();texture?.dispose();}
  return {hover,activate,owns:source=>focus.get(source)?.over===true,clear,reset,dispose};
}
