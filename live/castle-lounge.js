import * as THREE from '../three.module.min.js';
import {createLoungeTableProps} from './lounge-table-props.js?v=fortune-starlight-98';
import {createMedievalHearth} from './medieval-hearth.js?v=hearth-window-89';

// A quiet, fully modelled room. The origin is the visitor's standing eye point.
export function createCastleLounge(scene) {
  const group = new THREE.Group();
  group.name = 'Castle preparation lounge';
  scene.add(group);
  const portraits = [], candleFlames = [];
  let seed = 40;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  const floorY = -1.92;
  const frontOutside=-7.90, frontInside=-7.40, rearOutside=5.20;
  const roomDepth=rearOutside-frontOutside, roomMidZ=(rearOutside+frontOutside)/2;
  const texture = (width, height, paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    paint(canvas.getContext('2d'), width, height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  };
  const woodMap = texture(512, 1024, (ctx, w, h) => {
    ctx.fillStyle = '#795c40'; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 1800; i++) {
      const x = random() * w;
      ctx.strokeStyle = random() > .45 ? `rgba(217,174,105,${random() * .14})` : `rgba(16,9,3,${random() * .17})`;
      ctx.lineWidth = .3 + random() * 2.2;
      ctx.beginPath(); ctx.moveTo(x, 0);
      for (let y = 0; y <= h; y += 24) ctx.lineTo(x + Math.sin(y * .007 + i) * 3 + Math.sin(y * .02 + i) * .6, y);
      ctx.stroke();
    }
    // Quiet irregular knots, checking, and rubbed edges of old oak.
    for(let n=0;n<9;n++){
      const x=35+random()*(w-70),y=50+random()*(h-100);
      for(let ring=1;ring<8;ring++){
        ctx.strokeStyle=`rgba(28,16,6,${.17-ring*.014})`;ctx.lineWidth=1.2;
        ctx.beginPath();ctx.ellipse(x,y,2+ring*2.3,7+ring*7,.06,0,Math.PI*2);ctx.stroke();
      }
    }
    for(let n=0;n<36;n++){
      const x=random()*w,y=random()*h;
      ctx.strokeStyle='rgba(25,15,6,.22)';ctx.lineWidth=.4+random();
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+random()*3,y+20+random()*85);ctx.stroke();
    }
  });
  woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({color, roughness: .8, ...extra});
  const stone = mat('#f6f6f2', {roughness: .56, bumpScale: .009});
  const vaultMaterial = stone.clone(); vaultMaterial.side = THREE.DoubleSide;
  const cutStone = mat('#ebece5', {roughness: .49});
  const cutStones = [cutStone, ...['#edf0e9', '#e6e9e3', '#e4e6de'].map(color => mat(color, {roughness: .51}))];
  const darkStone = mat('#a2a498', {roughness: .7});
  const floorMaterial = mat('#f1f1eb', {roughness: .82});
  const walnut = mat('#dbcaad', {map: woodMap, bumpMap: woodMap,bumpScale:.006,roughness: .72});
  const darkWood = mat('#988169', {map:woodMap,bumpMap:woodMap,bumpScale:.005,roughness: .78});
  const loader = new THREE.TextureLoader();
  function loadFinish(file, slot, materials, repeatX=1, repeatY=1) {
    loader.load(new URL(file, import.meta.url).href, map => {
      map.colorSpace = slot === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(repeatX, repeatY);
      map.anisotropy = 4;
      for (const surface of materials) { surface[slot] = map; surface.needsUpdate = true; }
      group.userData.requestRender?.();
    });
  }
  loadFinish('./materials/jade-ashlar.webp', 'map', [stone, vaultMaterial]);
  loadFinish('./materials/jade-joints.png', 'bumpMap', [stone, vaultMaterial]);
  loadFinish('./materials/jade-honed.webp', 'map', [...cutStones, darkStone]);
  loadFinish('./materials/lime-pour.webp', 'map', [floorMaterial], 3.1, 3.8*roomDepth/16.2);
  const iron = mat('#282722', {metalness: .62, roughness: .77});
  const make = (geometry, material, x = 0, y = 0, z = 0, parent = group) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z); mesh.receiveShadow = true; mesh.castShadow = true;
    parent.add(mesh); return mesh;
  };
  const box = (w, h, d, x, y, z, material, parent) => make(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
  const cylinder = (top, bottom, height, x, y, z, material, parent) => make(new THREE.CylinderGeometry(top, bottom, height, 24), material, x, y, z, parent);
  function roundedGeometry(w, h, d, radius) {
    const shape = new THREE.Shape(), a = -w / 2, b = -h / 2, r = radius;
    shape.moveTo(a + r, b); shape.lineTo(a + w - r, b);
    shape.quadraticCurveTo(a + w, b, a + w, b + r);
    shape.lineTo(a + w, b + h - r); shape.quadraticCurveTo(a + w, b + h, a + w - r, b + h);
    shape.lineTo(a + r, b + h); shape.quadraticCurveTo(a, b + h, a, b + h - r);
    shape.lineTo(a, b + r); shape.quadraticCurveTo(a, b, a + r, b);
    const bevel=Math.min(.012,d*.12,h*.12,w*.12);
    const geometry = new THREE.ExtrudeGeometry(shape, {depth: d - bevel*2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8});
    geometry.translate(0, 0, -d / 2 + bevel);
    return geometry;
  }
  function roundedBox(w, h, d, radius, material, x, y, z, parent = group) {
    return make(roundedGeometry(w, h, d, radius), material, x, y, z, parent);
  }
  function closedFrame(w, h, border, depth, material, x, y, z, parent = group) {
    const outer = new THREE.Shape(), hole = new THREE.Path();
    outer.moveTo(-w / 2, -h / 2); outer.lineTo(w / 2, -h / 2); outer.lineTo(w / 2, h / 2); outer.lineTo(-w / 2, h / 2); outer.closePath();
    hole.moveTo(-w / 2 + border, -h / 2 + border); hole.lineTo(-w / 2 + border, h / 2 - border); hole.lineTo(w / 2 - border, h / 2 - border); hole.lineTo(w / 2 - border, -h / 2 + border); hole.closePath();
    outer.holes.push(hole);
    const geometry = new THREE.ExtrudeGeometry(outer, {depth, bevelEnabled: true, bevelSize: .014, bevelThickness: .012, bevelSegments: 2});
    return make(geometry, material, x, y, z, parent);
  }
  function stoneArch(cx, spring, z, rx, ry, width, depth, segments, parent = group) {
    for(let i=0;i<segments;i++) {
      const margin=.009/Math.max(rx,ry);
      const from=i*Math.PI/segments+margin,to=(i+1)*Math.PI/segments-margin;
      const shape=new THREE.Shape();
      for(let j=0;j<=4;j++){
        const t=from+(to-from)*j/4;
        if(j===0)shape.moveTo(Math.cos(t)*rx,Math.sin(t)*ry);else shape.lineTo(Math.cos(t)*rx,Math.sin(t)*ry);
      }
      for(let j=4;j>=0;j--){const t=from+(to-from)*j/4;shape.lineTo(Math.cos(t)*(rx-width),Math.sin(t)*(ry-width));}
      shape.closePath();
      const shade=cutStones[Math.floor(random()*cutStones.length)];
      make(new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelSize:.008,bevelThickness:.008,bevelSegments:1}),shade,cx,spring,z,parent);
    }
  }
  function peg(x,y,z,parent=group,metal=false){
    const pin=make(new THREE.CylinderGeometry(metal ? .018 : .022,metal ? .021 : .023,.014,metal?7:12),metal?iron:darkWood,x,y,z,parent);
    pin.rotation.x=Math.PI/2;return pin;
  }
  function plank(w,h,d,x,y,z,parent=group,material=walnut){
    return roundedBox(w,h,d,Math.min(.025,w*.12,h*.12),material,x,y,z,parent);
  }

  // The top face is a single cast surface right through the wall footprint.
  const slab = box(13.6, .24, roomDepth, 0, floorY - .12, roomMidZ, floorMaterial);
  slab.name = 'Continuous lime-and-limestone floor';
  // A common horizontal datum carries the jade beds through both interior corners.
  // One UV tile corresponds to 4.8 by 3.1 metres irrespective of wall proportions.
  const windowX=-5.70,windowY=.84,sillY=-1.50,springY=1.39,paneRadius=.56;
  function archedOpening(path,cx,cy){
    path.moveTo(cx-paneRadius,cy+sillY);
    path.lineTo(cx-paneRadius,cy+springY);
    path.absarc(cx,cy+springY,paneRadius,Math.PI,0,true);
    path.lineTo(cx+paneRadius,cy+sillY);
    path.closePath();
    return path;
  }
  const wallOutline=new THREE.Shape();
  wallOutline.moveTo(-6.8,-2);wallOutline.lineTo(6.8,-2);
  wallOutline.lineTo(6.8,5.5);wallOutline.lineTo(-6.8,5.5);wallOutline.closePath();
  wallOutline.holes.push(archedOpening(new THREE.Path(),windowX,windowY));
  const frontGeometry=new THREE.ExtrudeGeometry(wallOutline,{
    depth:frontInside-frontOutside,bevelEnabled:false,curveSegments:32,
  });
  const {position:frontPos,normal:frontNorm,uv:frontUV}=frontGeometry.attributes;
  for(let i=0;i<frontPos.count;i++){
    // Carry the same stone courses around the inside of the opening.
    const depth=frontInside-frontOutside-frontPos.getZ(i);
    const x=frontPos.getX(i)+depth*frontNorm.getX(i);
    const y=frontPos.getY(i)+depth*frontNorm.getY(i);
    frontUV.setXY(i,(x+6.575+.07)/4.8,(y-floorY+.35)/3.1);
  }
  make(frontGeometry,stone,0,0,frontOutside).name='White jade wall with arched window opening';
  function sideWall(x) {
    const wall=box(.45, 7.5, roomDepth, x, 1.75, roomMidZ, stone);
    const {position,uv} = wall.geometry.attributes;
    for(let i=0;i<position.count;i++){
      const wz=position.getZ(i)+roomMidZ;
      const courseX = x>0 ? 13.15+(wz-frontInside) : -(wz-frontInside);
      uv.setXY(i, (courseX+.07)/4.8, (position.getY(i)+1.75-floorY+.35)/3.1);
    }
  }
  sideWall(-6.8);
  sideWall(6.8);
  const vaultVertices = [], vaultUVs = [], vaultIndices = [];
  let arcLength=0;
  for (let i = 0; i <= 64; i++) {
    const a = i / 64 * Math.PI;
    if(i) {
      const mid=a-Math.PI/128;
      arcLength+=Math.hypot(6.58*Math.sin(mid), 3.85*Math.cos(mid))*Math.PI/64;
    }
    for (const z of [-7.45, 5]) {
      vaultVertices.push(Math.cos(a) * 6.58, 1.58 + Math.sin(a) * 3.85, z);
      vaultUVs.push((z+7.4)/4.8, (1.58-floorY+.35+arcLength)/3.1);
    }
    if (i < 64) { const n = i * 2; vaultIndices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
  }
  const vaultGeometry = new THREE.BufferGeometry();
  vaultGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vaultVertices, 3));
  vaultGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(vaultUVs, 2));
  vaultGeometry.setIndex(vaultIndices); vaultGeometry.computeVertexNormals();
  make(vaultGeometry, vaultMaterial);
  // A shallow impost runs into the piers where the vault springs from the wall.
  for (const side of [-1,1]) {
    box(.13,.105,12.45,side*6.55,1.57,-1.23,cutStones[2]);
    box(.09,.055,12.45,side*6.56,1.49,-1.23,cutStone);
  }
  for (const z of [-7.35, -3.2, 1.1]) {
    stoneArch(0, 1.58, z, 6.55, 3.84, .22, .25, 29);
    for (const side of [-1, 1]) {
      for(let row=0;row<7;row++){
        const block=box(.38,.495,.4,side*6.34,floorY+.25+row*.5,z+.12,cutStone);
        block.rotation.y=(row%2?1:-1)*.007;
      }
      box(.6, .14, .58, side * 6.34, 1.54, z + .12, cutStone);
      box(.55, .17, .53, side * 6.34, floorY + .09, z + .12, darkStone);
    }
  }
  // The rear terminates in an open arched outlook. This is clear 3D glazing:
  // the shared animated galaxy remains visible through it, with no backdrop image.
  const outlook=new THREE.Group();outlook.name='Rear panoramic starfield window';group.add(outlook);
  const rearZ=4.94, spring=1.58, innerRX=6.31, innerRY=3.60;
  stoneArch(0,spring,rearZ,6.55,3.84,.22,.24,29,outlook);
  for(const side of [-1,1]){
    for(let row=0;row<7;row++)box(.32,.495,.34,side*6.48,floorY+.25+row*.5,rearZ+.10,cutStone,outlook);
    plank(.12,3.45,.14,side*6.28,floorY+1.725,rearZ+.10,outlook,darkWood);
  }
  plank(12.7,.14,.24,0,floorY+.095,rearZ+.10,outlook,darkWood);
  const windowShape=new THREE.Shape();
  windowShape.moveTo(-innerRX,floorY+.16);
  windowShape.lineTo(innerRX,floorY+.16);
  windowShape.lineTo(innerRX,spring);
  windowShape.absellipse(0,spring,innerRX,innerRY,0,Math.PI,false);
  windowShape.closePath();
  const clearGlass=new THREE.MeshPhysicalMaterial({
    color:'#b8c7d2',transparent:true,opacity:.026,roughness:.12,metalness:.02,
    clearcoat:.45,clearcoatRoughness:.12,side:THREE.DoubleSide,depthWrite:false,
  });
  const rearGlass=make(new THREE.ShapeGeometry(windowShape,64),clearGlass,0,0,rearZ+.105,outlook);
  rearGlass.name='Clear rear glazing';rearGlass.castShadow=false;rearGlass.receiveShadow=false;
  const edgePoints=[new THREE.Vector3(-innerRX,floorY+.16,rearZ+.095),new THREE.Vector3(-innerRX,spring,rearZ+.095)];
  for(let i=64;i>=0;i--){const angle=i/64*Math.PI;edgePoints.push(new THREE.Vector3(Math.cos(angle)*innerRX,spring+Math.sin(angle)*innerRY,rearZ+.095));}
  edgePoints.push(new THREE.Vector3(innerRX,floorY+.16,rearZ+.095));
  const glassEdge=new THREE.Line(new THREE.BufferGeometry().setFromPoints(edgePoints),new THREE.LineBasicMaterial({color:'#b8c7d2',transparent:true,opacity:.18,depthWrite:false}));
  outlook.add(glassEdge);

  // Stop each run at its architectural surround. Ends, rails and pins share
  // the same footprint so there is no timber behind the hearth or mirror.
  const pinGeometry = new THREE.CylinderGeometry(.013,.015,.009,9);
  pinGeometry.rotateX(Math.PI/2);
  function oakDado(parent, start, end) {
    const length=end-start, count=Math.max(1,Math.round((length-.094)/.31));
    const pitch=(length-.094)/count;
    const boards=new THREE.InstancedMesh(roundedGeometry(pitch-.022,.805,.075,.009),walnut,count);
    const pins=new THREE.InstancedMesh(pinGeometry,darkWood,count*2);
    const location=new THREE.Matrix4(), tint=new THREE.Color();
    const railHeights=[floorY+.135,floorY+.65];
    for(let i=0;i<count;i++) {
      const x=start+.047+(i+.5)*pitch;
      boards.setMatrixAt(i,location.makeTranslation(x,floorY+.403,0));
      boards.setColorAt(i,tint.setScalar(.92+random()*.10));
      railHeights.forEach((y,j)=>pins.setMatrixAt(i*2+j,location.makeTranslation(x,y,.103)));
    }
    boards.castShadow=boards.receiveShadow=true; pins.receiveShadow=true;
    parent.add(boards,pins);
    for(const edge of [start+.024,end-.024])plank(.039,.83,.095,edge,floorY+.415,.001,parent);
    for(const y of railHeights)plank(length-.024,.068,.102,(start+end)/2,y,.049,parent);
    plank(length-.024,.034,.111,(start+end)/2,floorY+.825,.008,parent);
  }
  const frontPanels=new THREE.Group();frontPanels.name='Hearth wall dado';frontPanels.position.z=-7.315;group.add(frontPanels);
  // Shallow returns meet the outside of the stone jambs, clear of the entire firebox.
  oakDado(frontPanels,-6.545,-4.64);
  oakDado(frontPanels,-2.06,6.545);
  for(const side of [-1,1]){
    const panel=new THREE.Group();panel.position.set(side*6.54,0,-1.3);panel.rotation.y=-side*Math.PI/2;group.add(panel);
    if(side<0) oakDado(panel,-6.09,6.09);
    else {
      // On the right, local x grows with room z. The mirror bay spans z=-1.82…-.04.
      oakDado(panel,-6.09,-.52);
      oakDado(panel,1.26,6.09);
    }
  }
  stoneArch(2.12,1.64,-7.36,3.0,2.8,.20,.18,21);
  for(const x of [-.78,5.02])for(let row=0;row<5;row++)box(.22,.49,.20,x,-.65+row*.5,-7.27,cutStone);

  // A deep, narrow stone window, dark iron bars and a weathered oak shutter.
  const windowGroup = new THREE.Group(); windowGroup.position.set(windowX,windowY,frontInside); group.add(windowGroup);
  const pane=make(new THREE.ShapeGeometry(archedOpening(new THREE.Shape(),0,0),32),
    clearGlass,0,0,-.065,windowGroup);
  pane.name='Clear fireside star window';pane.castShadow=false;pane.receiveShadow=false;
  const jambHeight=springY-sillY,middleY=(springY+sillY)/2;
  for(const side of [-1,1])box(.16,jambHeight,.23,side*(paneRadius+.08),middleY,.09,cutStone,windowGroup);
  box(.052,jambHeight+paneRadius,.10,0,middleY+paneRadius*.5,-.012,cutStone,windowGroup);
  for(let y=-.85;y<=.8;y+=.82)box(2*paneRadius,.017,.025,0,y,-.037,iron,windowGroup);
  box(1.48,.12,.58,0,sillY-.06,.115,cutStone,windowGroup);
  stoneArch(0,springY,-.025,.72,.72,.72-paneRadius,.24,9,windowGroup);
  const shutter=new THREE.Group();shutter.position.set(.71,0,.13);shutter.rotation.y=-.54;windowGroup.add(shutter);
  for(let i=0;i<3;i++)plank(.19,2.83,.065,.13+i*.19,-.02,0,shutter);
  for(const y of [-.95,.9]){
    box(.57,.065,.026,.32,y,.047,iron,shutter);
    for(const x of [.1,.32,.55])peg(x,y,.069,shutter,true);
  }
  const moonFill = new THREE.PointLight('#d6e4ef', 18, 11, 2);
  moonFill.position.set(-5.3, 1.25, -6.3); group.add(moonFill);

  // The masonry hearth has its own contained fire, soot, embers and light response.
  const hearth=createMedievalHearth(THREE,cutStones);
  group.add(hearth.group);

  // Worn oak portrait frames, hand-forged corner straps and candlelit surroundings.
  const portraitMaterials = [];
  const portraitUrl = new URL('./teacher-portraits-39.png', import.meta.url).href;
  const fallbackUrl = new URL('./teacher-study.png', import.meta.url).href;
  loader.load(portraitUrl, atlas => {
    atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
    portraitMaterials.forEach((material, index) => {
      const panel = atlas.clone(); panel.repeat.set(1 / 3, .731); panel.offset.set(index / 3, .169); panel.needsUpdate = true;
      material.map = panel; material.needsUpdate = true;
    });
    group.userData.requestRender?.();
  }, undefined, () => {
    loader.load(fallbackUrl, map => { map.colorSpace = THREE.SRGBColorSpace; portraitMaterials.forEach(material => { material.map = map; material.needsUpdate = true; }); group.userData.requestRender?.(); }, undefined, () => {});
  });
  for (let i = 0; i < 3; i++) {
    const x = .55 + i * 1.55, y = .70, z = -7.16;
    box(1.35, 1.84, .085, x, y, z - .02, darkWood);
    closedFrame(1.36, 1.85, .12, .10, walnut, x, y, z + .015);
    closedFrame(1.10, 1.59, .023, .025, darkWood, x, y, z + .11);
    for(const side of [-1,1])for(const level of [-1,1]){
      const sx=x+side*.595,sy=y+level*.845;
      box(.18,.035,.014,sx-side*.04,sy,z+.138,iron);
      box(.035,.17,.014,sx,sy-level*.055,z+.138,iron);
      peg(sx-side*.1,sy,z+.15,group,true);peg(sx,sy-level*.1,z+.15,group,true);
    }
    const material = mat('#fff6e6', {roughness: .94, emissive: '#ac8a5e', emissiveIntensity: .10});
    portraitMaterials.push(material);
    const portrait = make(new THREE.PlaneGeometry(1.056, 1.544), material, x, y, z + .145);
    portrait.name = `Teacher portrait ${i + 1}`; portrait.userData.teacherId = `teacher-${i + 1}`;
    portraits.push({id: portrait.userData.teacherId, mesh: portrait});
  }
  // Pair of simple wall candles. Their spill illuminates the portraits without picture lamps.
  for(const x of [-.49,4.69]){
    box(.13,.43,.045,x,.82,-7.1,iron);
    const stem=cylinder(.022,.026,.37,x,.74,-6.89,iron);stem.rotation.x=Math.PI/2;
    const bowl=make(new THREE.SphereGeometry(.11,20,8,0,Math.PI*2,Math.PI/2,Math.PI/2),iron,x,.77,-6.7);bowl.scale.y=.43;
    cylinder(.039,.048,.32,x,.96,-6.7,mat('#d9c7a2'));
    const glow=make(new THREE.SphereGeometry(.024,12,12),new THREE.MeshBasicMaterial({color:'#ffd390',toneMapped:false}),x,1.17,-6.7);
    glow.scale.set(1,2.8,1);glow.castShadow=false;candleFlames.push(glow);
    const light=new THREE.PointLight('#ffd5a0',8,5,2);light.position.set(x,1.15,-6.57);group.add(light);
  }

  // A faded handwoven wool runner, with quiet bands and visible warp and weft.
  const rugMap = texture(1024, 1024, (ctx, w, h) => {
    ctx.fillStyle='#574133';ctx.fillRect(0,0,w,h);
    for(const x of [35,68,w-75,w-42]){ctx.fillStyle='#99815c';ctx.fillRect(x,0,7,h);}
    for(const y of [24,44,h-51,h-31]){ctx.fillStyle='#9c825b';ctx.fillRect(22,y,w-44,6);}
    for(let y=0;y<h;y+=3){ctx.fillStyle=`rgba(213,187,143,${.035+random()*.055})`;ctx.fillRect(0,y,w,1);}
    for(let x=0;x<w;x+=3){ctx.fillStyle=`rgba(20,15,10,${.05+random()*.07})`;ctx.fillRect(x,0,1,h);}
    for(let i=0;i<13000;i++){ctx.fillStyle=`rgba(231,209,166,${random()*.085})`;ctx.fillRect(random()*w,random()*h,1,4);}
  });
  const rug = make(new THREE.PlaneGeometry(4.9, 7.2), mat('#eee1cc', {map: rugMap, roughness: 1}), -.3, floorY + .018, -2.65);
  rug.rotation.x = -Math.PI / 2;

  // Solid pegged oak furniture: trestle bench, two high-backed chairs and a plank table.
  // Mill the grain along each actual board. The default extruded UVs project the
  // same vertical stripes across the tabletop, chair posts and horizontal rails.
  function furnitureTimber(w,h,d,x,y,z,parent,material=walnut){
    const mesh=plank(w,h,d,x,y,z,parent,material);
    const {position,normal,uv}=mesh.geometry.attributes;
    const lengthwise=w>=h&&w>=d?0:h>=d?1:2;
    const crossA=(lengthwise+1)%3,crossB=(lengthwise+2)%3;
    const phase=x*.37+y*.63+z*.14;
    for(let i=0;i<position.count;i++){
      const side=Math.abs(normal.getComponent(i,crossA))>Math.abs(normal.getComponent(i,crossB))?crossB:crossA;
      const end=Math.abs(normal.getComponent(i,lengthwise))>.85;
      const u=position.getComponent(i,end?crossA:side);
      const v=position.getComponent(i,end?crossB:lengthwise);
      uv.setXY(i,phase+u*1.45,.5*phase+v*(end?1.3:.76));
    }
    return mesh;
  }
  const bench = new THREE.Group(); bench.position.set(2.1, floorY, -6.45); group.add(bench);
  for(const z of [-.19,.19])furnitureTimber(4.42,.095,.367,0,.52,z,bench);
  for(const x of [-1.72,1.72]){
    furnitureTimber(.19,.44,.53,x,.25,0,bench);
    furnitureTimber(.32,.085,.70,x,.05,0,bench,darkWood);
    for(const z of [-.25,.25])peg(x,.42,z,bench);
  }
  furnitureTimber(3.78,.105,.10,0,.24,0,bench);
  for(const x of [-1.92,1.92]){
    box(.07,.015,.73,x,.572,0,iron,bench);
    for(const z of [-.24,.24]){
      const pin=peg(x,.583,z,bench,true);pin.rotation.x=0;
    }
  }
  function chair(x, z, angle) {
    const seat = new THREE.Group(); seat.position.set(x, floorY, z); seat.rotation.y = angle; group.add(seat);
    for(const side of [-1,1]){
      furnitureTimber(.085,1.46,.095,side*.365,.74,-.32,seat);
      furnitureTimber(.094,.56,.094,side*.365,.29,.32,seat);
      furnitureTimber(.062,.078,.70,side*.365,.21,0,seat);
      furnitureTimber(.105,.062,.79,side*.365,.84,0,seat);
      furnitureTimber(.068,.23,.068,side*.365,.713,.29,seat);
    }
    for(let i=0;i<3;i++)furnitureTimber(.84,.075,.235,0,.56,-.245+i*.245,seat);
    for(let i=0;i<3;i++)furnitureTimber(.195,.77,.05,(i-1)*.212,1.02,-.32,seat);
    for(const y of [.67,1.4])furnitureTimber(.81,.081,.089,0,y,-.285,seat);
    furnitureTimber(.78,.075,.075,0,.22,.32,seat);
    for(const x of [-.365,.365])for(const y of [.67,1.4])peg(x,y,-.235,seat);
    for(const x of [-.365,.365])peg(x,.22,.363,seat);
  }
  chair(-4.72, -4.24, .41); chair(-1.76, -4.95, -.44);
  const table=new THREE.Group();table.position.set(-3.24,floorY,-4.65);table.rotation.y=.05;group.add(table);
  // A 64 mm oak top with a small eased edge; top and prop contact plane = .835.
  for(let i=0;i<3;i++)furnitureTimber(1.22,.064,.26,0,.835-.032-.064*.12,(i-1)*.263,table);
  for(const x of [-.43,.43]){
    furnitureTimber(.132,.64,.32,x,.383,0,table);
    furnitureTimber(.16,.075,.69,x,.73,0,table);
    furnitureTimber(.22,.075,.66,x,.048,0,table,darkWood);
    peg(x,.67,.168,table);
  }
  furnitureTimber(1.07,.095,.085,0,.27,0,table);
  const tableProps=createLoungeTableProps(THREE,table,.835);

  // Warm ambient light retains the stone colour; moonlight keeps the far corners legible.
  const ambient = new THREE.HemisphereLight('#e3e9e8', '#817569', .91); group.add(ambient);
  const fill = new THREE.DirectionalLight('#e5eaf1', .66); fill.position.set(-4, 4, 2); fill.target.position.set(0, -.5, -4);
  fill.castShadow = true; fill.shadow.mapSize.set(2048, 2048);
  Object.assign(fill.shadow.camera, {left: -10, right: 10, top: 8, bottom: -8, near: .5, far: 30});
  fill.shadow.bias = -.00025; fill.shadow.normalBias = .018; fill.shadow.radius = 3;
  group.add(fill, fill.target);
  const warmFill = new THREE.PointLight('#ffe7c6', 22, 15, 2); warmFill.position.set(2, 3.4, -3.7); group.add(warmFill);

  function update(time = 0, delta = 0, reducedMotion = false) {
    hearth.update(time,delta,reducedMotion);
    tableProps.update(delta,reducedMotion);
    const t=reducedMotion?1.7:time/1000;
    for(let i=0;i<candleFlames.length;i++){
      candleFlames[i].scale.y=2.8+(reducedMotion?0:Math.sin(t*4.1+i)*.12+Math.sin(t*6.8+i)*.08);
    }
  }
  function layout(camera, width, height) {
    const narrow = width / Math.max(1, height) < .85;
    group.position.set(narrow ? -1.75 : 0, 0, narrow ? -1.65 : 0);
    group.updateMatrixWorld(true);
  }
  update(0, 0, true);
  return {group, update, layout, portraits, tableProps};
}
