import * as THREE from '../three.module.min.js';

const glassWidth=1.50,glassHeight=2.40,archRise=.50;
// WebXR uses layers 1 and 2 for its left and right eye cameras.
export const LOUNGE_MIRROR_LAYER=7;

function arch(path,width,height){
  const side=width/2,bottom=-height/2,top=height/2,rise=archRise;
  path.moveTo(-side,bottom);
  path.lineTo(side,bottom);
  path.lineTo(side,top-rise);
  path.absellipse(0,top-rise,side,rise,0,Math.PI,false,0);
  path.closePath();
  return path;
}

function mirrorFrame(){
  // A single joinery profile runs up the stiles and around the arched head.
  // Both arch radii grow with the moulding, so the spring line never steps.
  const spring=glassHeight/2-archRise;
  const sections=[
    [.000,-.124],[.096,-.124],[.096,-.050],[.089,-.041],
    [.087,-.012],[.079,-.005],[.069,-.005],[.064,-.012],
    [.058,-.027],[.035,-.027],[.025,-.017],[.019,.002],
    [.012,.008],[.003,.008],[-.005,.014],[-.010,.014],[-.010,-.020],[.000,-.124],
  ];
  const points=[],uv=[],indices=[],arcSteps=48;
  function perimeter(offset){
    const side=glassWidth/2+offset,bottom=-glassHeight/2-offset;
    const ring=[[ -side,bottom ],[ side,bottom ]];
    for(let i=0;i<=arcSteps;i++){
      const angle=i*Math.PI/arcSteps;
      ring.push([side*Math.cos(angle),spring+(archRise+offset)*Math.sin(angle)]);
    }
    ring.push([-side,bottom]);
    return ring;
  }
  const geometry=new THREE.BufferGeometry();
  const base=perimeter(0),distance=[0];
  for(let i=1;i<base.length;i++){
    distance.push(distance[i-1]+Math.hypot(base[i][0]-base[i-1][0],base[i][1]-base[i-1][1]));
  }
  // The grain follows the curve instead of running vertically across its crown.
  for(let k=0;k<sections.length;k++){
    const [offset,depth]=sections[k];
    const ring=perimeter(offset);
    for(let i=0;i<ring.length;i++){
      points.push(...ring[i],depth);
      uv.push((offset+.5*depth)*6,distance[i]*.92);
    }
    if(!k)continue;
    for(let i=0;i<ring.length-1;i++){
      const a=(k-1)*ring.length+i,b=a+1,c=a+ring.length,d=c+1;
      indices.push(a,b,c,b,d,c);
    }
  }
  const row=(base.length-1)*6;
  // The narrow silvering bead is set into the oak, sharing its edge vertices.
  geometry.addGroup(0,13*row,0);
  geometry.addGroup(13*row,3*row,1);
  geometry.addGroup(16*row,row,0);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function oakGrain(){
  const width=128,height=256,pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const grain=Math.sin(x*.97+.6*Math.sin(y*.049))*.46
      +Math.sin(x*2.38+y*.021)*.17+Math.sin(x*.24+.31*Math.sin(y*.09))*.37;
    const i=4*(y*width+x),shade=156+grain*21;
    pixels[i]=shade+14;
    pixels[i+1]=shade+1;
    pixels[i+2]=shade-13;
    pixels[i+3]=255;
  }
  const map=new THREE.DataTexture(pixels,width,height);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.repeat.set(.75,.38);
  map.colorSpace=THREE.SRGBColorSpace;
  map.magFilter=THREE.LinearFilter;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}

const mirrorVertex=/* glsl */`
  uniform mat4 mirrorProjection;
  varying vec4 mirrorUV;
  void main() {
    vec4 point=vec4(position,1.);
    mirrorUV=mirrorProjection*point;
    gl_Position=projectionMatrix*modelViewMatrix*point;
  }
`;

const mirrorFragment=/* glsl */`
  uniform sampler2D mirrorColor;
  varying vec4 mirrorUV;
  void main() {
    vec3 reflected=texture2DProj(mirrorColor,mirrorUV).rgb;
    // Subtle silvered glass, with the scene's original highlight and colors.
    gl_FragColor=vec4(reflected*vec3(.955,.964,.961)+vec3(.007,.008,.008),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createLoungeMirror(parent,scene){
  const group=new THREE.Group();
  group.name='Lounge standing mirror';
  // Centred between the two stone ribs. The back meets the wall at x=6.575;
  // the bottom of the wood clears the cast floor by twenty centimetres.
  group.position.set(6.452,-.42,-.93);
  group.rotation.y=-Math.PI/2;
  parent.add(group);

  const grain=oakGrain();
  const frameMaterial=new THREE.MeshStandardMaterial({
    color:0x997e65,map:grain,roughness:.67,metalness:0,
  });
  const brass=new THREE.MeshStandardMaterial({color:0xa18b67,roughness:.54,metalness:.57});
  const frame=new THREE.Mesh(mirrorFrame(),[frameMaterial,brass]);
  frame.name='Arched oak looking glass with a patinated brass bead';
  frame.receiveShadow=true;
  frame.castShadow=true;
  group.add(frame);

  const target=new THREE.WebGLRenderTarget(512,512,{
    type:THREE.HalfFloatType,depthBuffer:true,stencilBuffer:false,
    minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,
  });
  target.texture.name='Lounge mirror reflection';
  const bias=new THREE.Matrix4().set(
    .5,0,0,.5,
    0,.5,0,.5,
    0,0,.5,.5,
    0,0,0,1,
  );
  const textureMatrix=new THREE.Matrix4();
  const geometry=new THREE.ShapeGeometry(arch(new THREE.Shape(),glassWidth,glassHeight),64);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const glass=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    uniforms:{mirrorColor:{value:target.texture},mirrorProjection:{value:textureMatrix}},
    vertexShader:mirrorVertex,fragmentShader:mirrorFragment,
  }));
  glass.name='Live mirror glass';
  glass.position.z=.010;
  group.add(glass);

  const mirrorCamera=new THREE.PerspectiveCamera();
  mirrorCamera.name='Lounge mirror reflected view';
  const normal=new THREE.Vector3(),origin=new THREE.Vector3(),eye=new THREE.Vector3();
  const eyeOffset=new THREE.Vector3(),direction=new THREE.Vector3();
  const plane=new THREE.Plane(),clip=new THREE.Vector4(),corner=new THREE.Vector4();
  const viewProjection=new THREE.Matrix4(),eyeViewport=new THREE.Vector4();
  const frustum=new THREE.Frustum(),bounds=new THREE.Sphere();
  const biasDistance=.0008;
  let reflecting=false,targetConfigured=false;

  // Clip the glass bounds in the reflected eye's own projection. A near-plane
  // intersection matters when a headset is close to, or looking along, the glass.
  const cut=new THREE.Vector4(),ndc=new THREE.Vector2();
  const corners=Array.from({length:4},()=>new THREE.Vector4());
  const screenBounds=new THREE.Box2(),crop=new THREE.Matrix4(),visiblePixels=new THREE.Vector2();
  function includePoint(point){
    screenBounds.expandByPoint(ndc.set(point.x/point.w,point.y/point.w));
  }
  function fitGlassProjection(){
    viewProjection.multiplyMatrices(mirrorCamera.projectionMatrix,mirrorCamera.matrixWorldInverse)
      .multiply(glass.matrixWorld);
    screenBounds.makeEmpty();
    for(let i=0;i<4;i++){
      const x=(i===0||i===3)?-.5:.5,y=i<2?-.5:.5;
      corners[i].set(x*glassWidth,y*glassHeight,0,1).applyMatrix4(viewProjection);
    }
    const near=mirrorCamera.near;
    for(let i=0;i<4;i++){
      const from=corners[i],to=corners[(i+1)%4];
      if(from.w>=near)includePoint(from);
      if((from.w>=near)!==(to.w>=near)){
        includePoint(cut.copy(from).lerp(to,(near-from.w)/(to.w-from.w)));
      }
    }
    if(screenBounds.isEmpty())return false;
    // Leave two framebuffer pixels for bilinear sampling around the rim.
    const padX=4/eyeViewport.z,padY=4/eyeViewport.w;
    const left=Math.max(-1,screenBounds.min.x-padX),right=Math.min(1,screenBounds.max.x+padX);
    const bottom=Math.max(-1,screenBounds.min.y-padY),top=Math.min(1,screenBounds.max.y+padY);
    const width=right-left,height=top-bottom;
    if(width<=0||height<=0)return false;
    crop.makeScale(2/width,2/height,1);
    crop.elements[12]=-(right+left)/width;
    crop.elements[13]=-(top+bottom)/height;
    mirrorCamera.projectionMatrix.premultiply(crop);
    visiblePixels.set(width*.5*eyeViewport.z,height*.5*eyeViewport.w);
    return true;
  }

  // Size the shared target using recent demand from both eyes. Reusing it
  // across small head movements avoids reallocating GPU buffers every frame.
  let nextSizing=0,peakWidth=0,peakHeight=0,lastImmersive=null;
  function sizeReflection(renderer){
    const immersive=renderer.xr.isPresenting,now=performance.now();
    const modeChanged=immersive!==lastImmersive;
    if(modeChanged){
      nextSizing=0;peakWidth=0;peakHeight=0;lastImmersive=immersive;
    }
    peakWidth=Math.max(peakWidth,visiblePixels.x);
    peakHeight=Math.max(peakHeight,visiblePixels.y);
    if(now<nextSizing)return;
    const limit=Math.min(renderer.capabilities.maxTextureSize,immersive?1536:2048);
    const areaBudget=immersive?1536*1024:2048*1280;
    const scale=Math.min(immersive?1:1.2,limit/Math.max(peakWidth,peakHeight),
      Math.sqrt(areaBudget/(peakWidth*peakHeight)));
    const width=Math.min(limit,Math.max(64,Math.ceil(peakWidth*scale/64)*64));
    const heightLimit=Math.min(limit,64*Math.floor(areaBudget/(width*64)));
    const height=Math.min(heightLimit,Math.max(64,Math.ceil(peakHeight*scale/64)*64));
    if(modeChanged||width>target.width||height>target.height||width<target.width*.78||height<target.height*.78){
      target.setSize(width,height);
    }
    peakWidth=0;peakHeight=0;nextSizing=now+350;
  }

  glass.onBeforeRender=(renderer,world,camera)=>{
    if(reflecting||world!==scene||!camera.isPerspectiveCamera)return;
    origin.setFromMatrixPosition(glass.matrixWorld);
    normal.set(0,0,1).transformDirection(glass.matrixWorld);
    eye.setFromMatrixPosition(camera.matrixWorld);
    eyeOffset.subVectors(eye,origin);
    if(eyeOffset.dot(normal)<.008)return;
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    bounds.copy(geometry.boundingSphere).applyMatrix4(glass.matrixWorld);
    if(!frustum.intersectsSphere(bounds))return;

    // WebGLRenderer invokes this once for each XR subcamera. Reflect that
    // eye and its asymmetric projection, including the mirrored view-up.
    mirrorCamera.position.copy(eyeOffset).reflect(normal).add(origin);
    direction.set(0,0,-1).transformDirection(camera.matrixWorld).reflect(normal);
    mirrorCamera.up.set(0,1,0).transformDirection(camera.matrixWorld).reflect(normal);
    mirrorCamera.lookAt(direction.add(mirrorCamera.position));
    mirrorCamera.near=camera.near;
    mirrorCamera.far=camera.far;
    mirrorCamera.layers.mask=camera.layers.mask|(1<<LOUNGE_MIRROR_LAYER);
    mirrorCamera.updateMatrixWorld(true);
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    // Reflection flips the horizontal basis. Flip the principal point along
    // with it so the full asymmetric XR eye frustum still covers the glass.
    mirrorCamera.projectionMatrix.elements[8]*=-1;
    eyeViewport.copy(camera.viewport??renderer.getCurrentViewport(eyeViewport));
    if(eyeViewport.z<=0||eyeViewport.w<=0||!fitGlassProjection())return;
    textureMatrix.copy(bias).multiply(mirrorCamera.projectionMatrix)
      .multiply(mirrorCamera.matrixWorldInverse).multiply(glass.matrixWorld);

    // Use the glass as the near plane so the wall behind it never enters
    // the reflection. Move the clip a fraction toward the room at the rim.
    plane.setFromNormalAndCoplanarPoint(normal,origin).applyMatrix4(mirrorCamera.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant-biasDistance);
    const projection=mirrorCamera.projectionMatrix.elements;
    corner.set((Math.sign(clip.x)+projection[8])/projection[0],
      (Math.sign(clip.y)+projection[9])/projection[5],-1,(1+projection[10])/projection[14]);
    const divisor=clip.dot(corner);
    if(Math.abs(divisor)<1e-6)return;
    clip.multiplyScalar(2/divisor);
    projection[2]=clip.x;
    projection[6]=clip.y;
    projection[10]=clip.z+1;
    projection[14]=clip.w;
    mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();

    const previous=renderer.getRenderTarget();
    const face=renderer.getActiveCubeFace(),lod=renderer.getActiveMipmapLevel();
    const xr=renderer.xr.enabled;
    const shadowAuto=renderer.shadowMap.autoUpdate,shadowDirty=renderer.shadowMap.needsUpdate;
    if(!targetConfigured){
      targetConfigured=true;
      if(!renderer.extensions.has('EXT_color_buffer_float')&&!renderer.extensions.has('EXT_color_buffer_half_float')){
        target.texture.type=THREE.UnsignedByteType;
      }
    }
    sizeReflection(renderer);

    reflecting=true;
    glass.visible=false;
    try{
      renderer.xr.enabled=false;
      // Reuse the room's lighting and shadow pass within the reflection.
      renderer.shadowMap.autoUpdate=false;
      renderer.shadowMap.needsUpdate=false;
      renderer.setRenderTarget(target);
      renderer.state.buffers.depth.setMask(true);
      if(!renderer.autoClear||!renderer.autoClearColor||!renderer.autoClearDepth)renderer.clear(true,true,false);
      renderer.render(scene,mirrorCamera);
    }finally{
      renderer.xr.enabled=xr;
      renderer.shadowMap.autoUpdate=shadowAuto;
      renderer.shadowMap.needsUpdate=shadowDirty;
      renderer.setRenderTarget(previous,face,lod);
      renderer.state.viewport(eyeViewport);
      reflecting=false;
      glass.visible=true;
    }
  };
  return {group,glass};
}
