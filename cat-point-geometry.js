import * as THREE from './three.module.min.js';

const source = new URL('./assets/cat-board-point.bin', import.meta.url);
const numericTypes = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int16Array };
let pending;

export function loadPointGeometry() {
  if (!pending) pending = readPointGeometry().catch(error => {
    pending = undefined;
    throw error;
  });
  return pending;
}

async function readPointGeometry() {
  const response = await fetch(source, {credentials:'same-origin'});
  if (!response.ok) throw new Error('The pointing pose could not load.');
  const buffer = await response.arrayBuffer();
  const header = new DataView(buffer);
  if (header.getUint32(0, false) !== 0x42435031) throw new Error('Unrecognized pointing pose.');
  const length = header.getUint32(4, true);
  const description = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,8,length)));
  if (description.version !== 1 || description.steps < 2) throw new Error('Unsupported pointing pose.');
  const base = 8 + 4 * Math.ceil(length / 4);
  const arrays = {};
  for (const [name,[offset,type,count]] of Object.entries(description.arrays)) {
    const Type = numericTypes[type];
    if (!Type) throw new Error('Unknown pose attribute.');
    arrays[name] = new Type(buffer,base + offset,count);
  }
  return {install:body => install(body,description,arrays)};
}

function createPiece(piece, arrays, steps, atlas) {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(new THREE.BufferAttribute(arrays[piece.index],1));
  geometry.setAttribute('position',new THREE.BufferAttribute(arrays[piece.positions],3));
  if (piece.uv) geometry.setAttribute('uv',new THREE.BufferAttribute(arrays[piece.uv],2));
  if (piece.color) {
    // The sleeve receives a small change of fabric shading as the arm turns.
    const colors = piece.kind === 'sleeve' ? arrays[piece.color].slice() : arrays[piece.color];
    geometry.setAttribute('color',new THREE.BufferAttribute(colors,piece.colorSize,true));
  }

  const moving = piece.kind === 'sleeve' || piece.kind === 'paw';
  if (moving) {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = Array.from({length:steps},(_,i) => {
      const delta = arrays[piece.positions+'_'+(i+1)];
      return new THREE.Float32BufferAttribute(Float32Array.from(delta,v => v / 100000),3);
    });
  }

  let texture = null;
  if (piece.texture) {
    const {rgba,width,height,srgb,repeat} = piece.texture;
    texture = new THREE.DataTexture(arrays[rgba],width,height,THREE.RGBAFormat);
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
  }
  const overlay = piece.kind === 'vest';
  const material = new THREE.MeshBasicMaterial({
    side:THREE.DoubleSide, map:piece.kind === 'paw' ? atlas : texture,
    vertexColors:Boolean(piece.color), toneMapped:false,
    transparent:overlay, alphaTest:overlay ? .025 : 0,
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Pointing '+piece.kind;
  const colors = piece.kind === 'sleeve' ? geometry.attributes.color : null;
  if (colors) colors.setUsage(THREE.DynamicDrawUsage);
  const shades = colors && Array.from({length:steps+1},(_,i) => arrays[i ? piece.color+'_'+i : piece.color]);
  return {
    mesh,
    set(lower,upper,fraction) {
      if (!moving) return;
      const values = mesh.morphTargetInfluences;
      values.fill(0);
      if (lower) values[lower-1] = 1-fraction;
      if (upper) values[upper-1] += fraction;
      if (colors) {
        const a=shades[lower], b=shades[upper], out=colors.array;
        for (let i=0;i<out.length;i++) out[i]=Math.round(a[i]+(b[i]-a[i])*fraction);
        colors.needsUpdate=true;
      }
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
      texture?.dispose();
    },
  };
}

// Preserve vertex identities on the source GLB so the original fur can track the raised paw.
function install(body,description,arrays) {
  const geo = body.geometry, oldIndex=geo.index, count=description.vertices;
  const position=geo.attributes.position, normal=geo.attributes.normal;
  if (position.count!==count || oldIndex.count!==description.triangles*3 ||
      position.itemSize!==3 || normal.itemSize!==3 || !position.isBufferAttribute ||
      !normal.isBufferAttribute || position.normalized || normal.normalized) {
    throw new Error('The pointing pose requires the original decoded teacher mesh.');
  }
  const triangles=oldIndex.array;
  function triangleKey(a,b,c) {
    const lo=Math.min(a,b,c), hi=Math.max(a,b,c), mid=a+b+c-lo-hi;
    return (lo*count+mid)*count+hi;
  }
  const excluded = new Set();
  for (const f of arrays.hide) {
    const k=f*3;
    excluded.add(triangleKey(triangles[k],triangles[k+1],triangles[k+2]));
  }
  const hidesSplat = (a,b,c) => excluded.has(triangleKey(a,b,c));
  const keep = new triangles.constructor(triangles.length-3*arrays.remove.length);
  let skip=0, dst=0;
  for (let i=0;i<triangles.length;i+=3) {
    if (i===3*arrays.remove[skip]) { skip++; continue; }
    keep[dst++]=triangles[i];keep[dst++]=triangles[i+1];keep[dst++]=triangles[i+2];
  }

  const material=Array.isArray(body.material) ? body.material[0] : body.material;
  const pieces=description.pieces.map(piece=>createPiece(piece,arrays,description.steps,material.map));
  const oldArm=body.userData.teacherArmVertexSet, oldFilter=body.userData.pointHidesSplat;
  const mobile=arrays.mobile,p=position.array,n=normal.array;
  const oldPositions=new Float32Array(mobile.length*3),oldNormals=new Float32Array(mobile.length*3);
  for (let i=0;i<mobile.length;i++) {
    const j=3*mobile[i];
    oldPositions.set(p.subarray(j,j+3),i*3);
    oldNormals.set(n.subarray(j,j+3),i*3);
  }
  const oldX=Float32Array.from(arrays.inset,j=>p[3*j]);
  geo.setIndex(new THREE.BufferAttribute(keep,1));
  for (let i=0;i<oldX.length;i++) p[3*arrays.inset[i]]=arrays.insetX[i];
  body.userData.pointHidesSplat=hidesSplat;
  body.userData.teacherArmVertexSet=new Set(mobile);
  const first=Math.min(mobile[0],arrays.inset[0]??Infinity)*3;
  const last=Math.max(mobile[mobile.length-1],arrays.inset[arrays.inset.length-1]??-1)*3+3;
  function dirty() {
    position.addUpdateRange(first,last-first);
    normal.addUpdateRange(first,last-first);
    position.needsUpdate=normal.needsUpdate=true;
  }
  pieces.forEach(piece=>body.add(piece.mesh));
  const samples=Array.from({length:description.steps+1},(_,i)=>[arrays['bodyP'+i],arrays['bodyN'+i]]);
  let previous=-1, disposed=false;
  function set(progress) {
    if (disposed) return;
    const value=THREE.MathUtils.clamp(progress,0,1);
    if (value===previous || (value>0 && value<1 && Math.abs(value-previous)<.00002)) return;
    previous=value;
    const time=value*description.steps,lower=Math.floor(time),upper=Math.min(lower+1,description.steps);
    const f=time-lower;
    for (const piece of pieces) piece.set(lower,upper,f);
    const [pa,na]=samples[lower], [pb,nb]=samples[upper];
    for (let j=0;j<mobile.length;j++) {
      const k=3*j, o=3*mobile[j];
      for (let axis=0;axis<3;axis++) {
        const s=k+axis;
        p[o+axis]=(pa[s]+(pb[s]-pa[s])*f)/description.bodyScale;
        n[o+axis]=(na[s]+(nb[s]-na[s])*f)/32767;
      }
    }
    dirty();
  }
  set(0);
  return {
    set, hidesSplat,
    dispose() {
      if (disposed) return;
      disposed=true;
      geo.setIndex(oldIndex);
      body.userData.teacherArmVertexSet=oldArm;
      body.userData.pointHidesSplat=oldFilter;
      for (let i=0;i<oldX.length;i++) p[3*arrays.inset[i]]=oldX[i];
      for (let i=0;i<mobile.length;i++) {
        const j=3*mobile[i],k=3*i;
        p.set(oldPositions.subarray(k,k+3),j);
        n.set(oldNormals.subarray(k,k+3),j);
      }
      dirty();
      pieces.forEach(piece=>piece.dispose());
    },
  };
}
