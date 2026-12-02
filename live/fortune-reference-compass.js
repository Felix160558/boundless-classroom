// Keep the artist's supplied photograph intact at rest. Only the original
// needle pixels move; its plate, engraved sidewall and rivet stay registered.
export function createReferenceCompass(THREE) {
  const radius=.079, pixel=radius/374;
  const left=218, top=228, width=764, height=658;
  const originX=609.8, originY=511.9;
  const dial=new THREE.Group();
  dial.name='Original Destiny Ring cutout';
  const pointerPivot=new THREE.Group();
  pointerPivot.name='Compass needle bearing';
  dial.add(pointerPivot);

  // Calibration of the oblique face in the original. Plate coordinates are
  // measured in radii with Y down, photo coordinates in original image pixels.
  const projection=new THREE.Matrix3().set(
    384.697754,-27.818606,608.066238,
    10.8696147,263.29142,510.680865,
    .02031266,-.05726744,1
  );
  const forward=projection.elements;
  const inverse=projection.clone().invert().elements;
  const transform=(matrix,x,y,out)=>{
    const w=matrix[2]*x+matrix[5]*y+matrix[8];
    return out.set((matrix[0]*x+matrix[3]*y+matrix[6])/w,(matrix[1]*x+matrix[4]*y+matrix[7])/w);
  };
  const scratch=new THREE.Vector2();
  const center=transform(inverse,originX,originY,new THREE.Vector2());
  const tip=transform(inverse,839,342,new THREE.Vector2()).sub(center);
  const tail=transform(inverse,493,584,new THREE.Vector2()).sub(center);
  const restAngle=Math.atan2(tip.x,-tip.y);
  let cosine=1,sine=0,currentAngle=NaN;

  function printMaterial(){
    return new THREE.MeshBasicMaterial({
      color:0xffffff,toneMapped:false,fog:false,alphaTest:.24,alphaToCoverage:true
    });
  }
  function photoGeometry(x0,y0,x1,y1,columns=1,rows=1){
    const geometry=new THREE.PlaneGeometry(1,1,columns,rows);
    const p=geometry.attributes.position,uv=geometry.attributes.uv;
    for(let i=0;i<p.count;i++){
      const x=x0+(x1-x0)*uv.getX(i),y=y1-(y1-y0)*uv.getY(i);
      p.setXYZ(i,(x-originX)*pixel,(originY-y)*pixel,0);
      uv.setXY(i,(x-left)/width,1-(y-top)/height);
    }
    return geometry;
  }
  function layer(name,geometry,material,z){
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name=name;mesh.position.z=z;mesh.raycast=()=>{};
    dial.add(mesh);return mesh;
  }
  const photo=photoGeometry(left,top,left+width,top+height);
  const idle=layer('Complete original photograph',photo,printMaterial(),0);
  const plate=layer('Original engraving and bronze case',photo,printMaterial(),0);
  const cap=layer('Original floral rivet',photo,printMaterial(),.00046);
  const bladeGeo=photoGeometry(455,305,880,635,12,9);
  const needle=layer('Original silver needle and bronze tail',bladeGeo,printMaterial(),.00029);
  const shadeMaterial=new THREE.MeshBasicMaterial({color:0x000000,opacity:.25,
    transparent:true,depthWrite:false,alphaTest:.008,toneMapped:false,fog:false});
  const shadow=layer('Close contact shadow',bladeGeo,shadeMaterial,.00011);
  shadow.position.x=2.6*pixel;shadow.position.y=-3.3*pixel;
  // The cutouts write depth before transparent fortune effects. The close
  // contact shadow then falls on the plate, behind the needle and fixed rivet.
  const positions=bladeGeo.attributes.position;
  const source=new Float32Array(positions.count*2);
  for(let i=0;i<positions.count;i++){
    const x=originX+positions.getX(i)/pixel,y=originY-positions.getY(i)/pixel;
    transform(inverse,x,y,scratch).sub(center);
    source[i*2]=scratch.x;source[i*2+1]=scratch.y;
  }
  positions.setUsage(THREE.DynamicDrawUsage);
  // A fixed bound covers all bearings without recalculating it during a spin.
  bladeGeo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),radius*1.15);

  function rotatedPhoto(x,y,out){
    return transform(forward,center.x+cosine*x-sine*y,center.y+sine*x+cosine*y,out);
  }
  function setAngle(relative){
    if(currentAngle===relative)return;
    currentAngle=relative;cosine=Math.cos(relative);sine=Math.sin(relative);
    pointerPivot.rotation.z=-restAngle-relative;
    const resting=cosine>.99999995;
    idle.visible=resting;
    plate.visible=needle.visible=cap.visible=shadow.visible=!resting;
    if(resting)return;
    // Rotate in the plate's physical plane, then project back into its printed
    // perspective. The needle foreshortens in the same way as the dial.
    for(let i=0;i<positions.count;i++){
      rotatedPhoto(source[i*2],source[i*2+1],scratch);
      positions.setXY(i,(scratch.x-originX)*pixel,(originY-scratch.y)*pixel);
    }
    positions.needsUpdate=true;
  }
  setAngle(0);

  function plateAtPoint(x,y){
    return transform(inverse,originX+x/pixel,originY-y/pixel,scratch).sub(center);
  }
  function angleAtPoint(x,y){
    const point=plateAtPoint(x,y);
    return Math.atan2(point.x,-point.y);
  }
  function hitsNeedle(x,y){
    const p=plateAtPoint(x,y);
    const alongX=cosine*p.x+sine*p.y,alongY=-sine*p.x+cosine*p.y;
    // Wide enough for a fingertip around the photographed hub and blades,
    // including the shorter copper tail. The visible plate cannot start a spin.
    if(Math.hypot(alongX,alongY)<.20)return true;
    const bx=tip.x-tail.x,by=tip.y-tail.y;
    const u=THREE.MathUtils.clamp(((alongX-tail.x)*bx+(alongY-tail.y)*by)/(bx*bx+by*by),0,1);
    return Math.hypot(alongX-tail.x-u*bx,alongY-tail.y-u*by)<.18;
  }
  function needlePoint(out){
    rotatedPhoto(tip.x*.72,tip.y*.72,scratch);
    return out.set((scratch.x-originX)*pixel,(originY-scratch.y)*pixel,needle.position.z);
  }

  const loader=new THREE.TextureLoader();
  const partLayers=[['idle',idle],['base',plate],['needle',needle],['hub',cap]];
  let pending;
  function prepare(){
    if(pending)return pending;
    pending=Promise.all(partLayers.map(async ([part,mesh])=>{
      if(mesh.material.map)return true;
      try{
        const url=new URL('./fortune-media/fortune-source-'+part+'.webp',import.meta.url);
        const map=await loader.loadAsync(url.href);
        map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=16;
        mesh.material.map=map;mesh.material.needsUpdate=true;
        if(mesh===needle){shadeMaterial.map=map;shadeMaterial.needsUpdate=true;}
        return true;
      }catch{return false;}
    })).then(status=>status.every(Boolean)).finally(()=>{pending=null;});
    return pending;
  }
  return {dial,pointerPivot,radius,restAngle,setAngle,angleAtPoint,hitsNeedle,needlePoint,prepare,ready:prepare()};
}
