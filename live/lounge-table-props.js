// The two portable objects are built at hand scale. Both origins sit on their resting surfaces.
export function createLoungeTableProps(THREE, table, surfaceY) {
  const material = (color, options = {}) => new THREE.MeshStandardMaterial({color, roughness: .8, ...options});
  function mesh(parent, name, geometry, finish) {
    const part = new THREE.Mesh(geometry, finish);
    part.name = name;
    part.castShadow = part.receiveShadow = true;
    parent.add(part);
    return part;
  }
  function canvasMap(width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    paint(canvas.getContext('2d'), width, height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  let seed = 781;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function grain(ctx, w, h, count, pale, dark) {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = i % 2 ? pale : dark;
      ctx.fillRect(random() * w, random() * h, .6 + random() * 1.5, .7 + random());
    }
  }

  // A small herbarium, drawn in ink on the open spread. The pages have their own face
  // textures so the lettering remains upright on both sides of the moving hinge.
  function lindenLeaf(ctx, x, y, length, angle) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle); ctx.scale(length, length);
    ctx.lineWidth = .008; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(0,0);
    ctx.bezierCurveTo(-.22,.16,-.43,-.055,-.36,-.35);
    ctx.bezierCurveTo(-.34,-.54,-.18,-.72,0,-1);
    ctx.bezierCurveTo(.13,-.74,.37,-.52,.39,-.29);
    ctx.bezierCurveTo(.42,-.03,.22,.14,0,0); ctx.closePath();
    ctx.fillStyle='#a3aa81'; ctx.fill(); ctx.strokeStyle='#475340'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,.12); ctx.quadraticCurveTo(.035,-.53,0,-.99); ctx.stroke();
    for (let i=1;i<=6;i++) {
      const p=i/8, breadth=.34*Math.sin((p+.12)*Math.PI);
      for (const side of [-1,1]) {
        ctx.beginPath();ctx.moveTo(.012,-p+.1);
        ctx.quadraticCurveTo(side*breadth*.53,-p+.07,side*breadth,-p-.07);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function pageMap(left) {
    return canvasMap(640,832,(ctx,w,h)=>{
      ctx.fillStyle='#eee5cf';ctx.fillRect(0,0,w,h);
      const paper=ctx.createLinearGradient(0,0,w,0);
      paper.addColorStop(0,left?'#eee5d0':'#d3c5a8');paper.addColorStop(.12,'#eee5d2');
      paper.addColorStop(.85,'#f1e8d5');paper.addColorStop(1,left?'#d7c9ad':'#eee5d1');
      ctx.fillStyle=paper;ctx.fillRect(0,0,w,h);
      grain(ctx,w,h,12000,'rgba(255,255,255,.2)','rgba(114,83,44,.11)');
      ctx.fillStyle='#665a48';ctx.textAlign='left';ctx.font='19px Georgia, serif';
      ctx.fillText(left?'Notes from the grove':'Botanical study',70,80);
      ctx.strokeStyle='#9d927d';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(70,100);ctx.lineTo(570,100);ctx.stroke();
      if(left) {
        ctx.fillStyle='#383d2f';ctx.font='italic 72px Georgia, serif';ctx.fillText('Linden',69,254);
        ctx.fillStyle='#655c48';ctx.font='italic 30px Georgia, serif';ctx.fillText('Tilia cordata',73,311);
        ctx.font='30px Georgia, serif';ctx.fillStyle='#4b493b';
        const notes=['Look for the heart-shaped leaf','and trace its veins outward.','A fine row of teeth follows','the gently tapering edge.'];
        notes.forEach((line,i)=>ctx.fillText(line,73,421+i*51));
        ctx.strokeStyle='#898369';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(73,666);ctx.lineTo(181,666);ctx.stroke();
      } else {
        ctx.lineCap='round';ctx.strokeStyle='#62684b';ctx.lineWidth=4.5;
        ctx.beginPath();ctx.moveTo(163,682);ctx.bezierCurveTo(212,584,340,446,408,231);ctx.stroke();
        for (const [bx,by,x,y,len,angle] of [
          [215,596,213,576,132,-.84],[270,512,314,490,143,.95],
          [310,449,296,420,148,-.66],[362,342,388,331,106,.80],[393,259,404,246,95,.18]
        ]) {
          ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(x,y);ctx.stroke();lindenLeaf(ctx,x,y,len,angle);
        }
        ctx.textAlign='center';ctx.fillStyle='#555442';ctx.font='italic 29px Georgia, serif';ctx.fillText('Small-leaved linden',320,727);
      }
      ctx.textAlign='center';ctx.fillStyle='#7c725e';ctx.font='22px Georgia, serif';ctx.fillText(left?'12':'13',320,785);
    });
  }
  const coverMap=canvasMap(640,832,(ctx,w,h)=>{
    ctx.fillStyle='#533b32';ctx.fillRect(0,0,w,h);
    grain(ctx,w,h,35000,'rgba(226,186,147,.16)','rgba(25,14,11,.30)');
    ctx.strokeStyle='#a88b64';ctx.lineWidth=2;
    for (const margin of [33,40])ctx.strokeRect(margin+8,margin,w-margin*2-8,h-margin*2);
    ctx.textAlign='center';ctx.fillStyle='#d1b683';ctx.font='italic 49px Georgia, serif';ctx.fillText('Herbarium',w*.51,h*.46);
    ctx.lineWidth=2;ctx.strokeStyle='#baa173';ctx.beginPath();ctx.moveTo(271,457);ctx.lineTo(382,457);ctx.stroke();
    const hingeShade=ctx.createLinearGradient(0,0,54,0);
    hingeShade.addColorStop(0,'rgba(28,16,10,.35)');hingeShade.addColorStop(.52,'rgba(30,16,10,.24)');
    hingeShade.addColorStop(.61,'rgba(211,167,112,.18)');hingeShade.addColorStop(1,'rgba(211,167,112,0)');
    ctx.fillStyle=hingeShade;ctx.fillRect(0,0,54,h);
  });
  const foreEdgeMap=canvasMap(256,96,(ctx,w,h)=>{
    ctx.fillStyle='#d7c8a5';ctx.fillRect(0,0,w,h);
    for (let y=1;y<h;y+=2+random()*3) {
      ctx.strokeStyle='rgba(100,79,56,'+(.14+random()*.22)+')';ctx.lineWidth=.55+random()*.65;
      ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(w*.31,y+.5,w*.74,y-.6,w,y+.2);ctx.stroke();
    }
  });
  const cover=material('#ffffff',{map:coverMap,roughness:.76});
  const leather=material('#523a30',{roughness:.76}), paper=material('#ffffff',{map:foreEdgeMap,roughness:.92});
  const leftPrint=material('#ffffff',{map:pageMap(true),roughness:.94});
  const rightPrint=material('#ffffff',{map:pageMap(false),roughness:.94});

  // Constant thickness at the outer edge; each printed leaf dips very gently into the gutter.
  function bindingLayer(parent,name,width,depth,bottom,top,finishes,readSide=0,corner=.004) {
    const points=[],uv=[],indices=[],groups=[];
    function quad(a,b,c,d,coords,slot){
      const first=points.length/3;
      points.push(...a,...b,...c,...d);uv.push(...coords);
      const start=indices.length;
      indices.push(first,first+1,first+2,first,first+2,first+3);
      const last=groups[groups.length-1];
      if(last && last.slot===slot)last.count+=6;else groups.push({start,count:6,slot});
    }
    function cut(x){
      const d=Math.min(x,width-x);
      return d>=corner?0:corner-Math.sqrt(Math.max(0,corner*corner-(corner-d)**2));
    }
    const corners=[0,corner*.12,corner*.5,corner,width*.09,width*.23,width*.45,width*.72,width-corner,width-corner*.5,width-corner*.12,width];
    const bend=x=>.0025*Math.exp(-x/.023);
    for (let face=0;face<4;face++) {
      for(let i=0;i<corners.length-1;i++){
        const x=corners[i],n=corners[i+1],u=x/width,v=n/width;
        const z=depth/2-cut(x),zn=depth/2-cut(n);
        const hi=top-(readSide===1?bend(x):0),hn=top-(readSide===1?bend(n):0);
        const lo=bottom+(readSide===-1?bend(x):0),ln=bottom+(readSide===-1?bend(n):0);
        if(face===0)quad([x,hi,-z],[x,hi,z],[n,hn,zn],[n,hn,-zn],[u,1,u,0,v,0,v,1],0);
        if(face===1)quad([x,lo,z],[x,lo,-z],[n,ln,-zn],[n,ln,zn],[1-u,0,1-u,1,1-v,1,1-v,0],1);
        if(face===2)quad([x,lo,z],[n,ln,zn],[n,hn,zn],[x,hi,z],[u,0,v,0,v,1,u,1],2);
        if(face===3)quad([n,ln,-zn],[x,lo,-z],[x,hi,-z],[n,hn,-zn],[v,0,u,0,u,1,v,1],2);
      }
    }
    const z=depth/2-corner;
    quad([width,bottom,z],[width,bottom,-z],[width,top,-z],[width,top,z],[0,0,1,0,1,1,0,1],2);
    quad([0,bottom,-z],[0,bottom,z],[0,top,z],[0,top,-z],[0,0,1,0,1,1,0,1],2);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    for(const {start,count,slot} of groups)geometry.addGroup(start,count,slot);
    return mesh(parent,name,geometry,finishes);
  }
  const book=new THREE.Group();book.name='Bound herbarium';book.userData.loungeProp='book';
  book.position.set(-.09,surfaceY,-.045);book.rotation.y=-.16;table.add(book);
  const fixed=new THREE.Group(),hinge=new THREE.Group();
  fixed.position.x=hinge.position.x=-.131;book.add(fixed,hinge);
  hinge.position.y=.0215;
  bindingLayer(fixed,'Back board',.267,.348,0,.005,[leather,leather,leather]);
  bindingLayer(fixed,'Right gathering',.260,.338,.005,.0212,[rightPrint,paper,paper],1);
  bindingLayer(hinge,'Left gathering',.260,.338,.0001,.0163,[paper,leftPrint,paper],-1);
  bindingLayer(hinge,'Tooled leather front board',.267,.348,.0163,.0213,[cover,leather,leather]);
  // Rounded leather back, with three raised bands following the case rather than the page.
  const spineProfile=new THREE.Shape();spineProfile.moveTo(0,.001);spineProfile.quadraticCurveTo(-.014,.002,-.014,.0215);
  spineProfile.quadraticCurveTo(-.014,.040,0,.042);spineProfile.closePath();
  const spineGeo=new THREE.ExtrudeGeometry(spineProfile,{depth:.342,bevelEnabled:false,curveSegments:8});
  spineGeo.translate(0,0,-.171);
  const spine=mesh(fixed,'Rounded leather spine',spineGeo,leather);
  const bandMat=material('#674b38',{roughness:.74});
  for(const z of [-.109,0,.109]) {
    const band=new THREE.Mesh(spineGeo,bandMat);band.scale.set(1.13,1,.022);band.position.z=z;spine.add(band);
  }

  // A wheel-thrown cup: continuous outside, rolled lip, inside wall and recessed floor.
  const cup=new THREE.Group();cup.name='Celadon stoneware cup';cup.userData.loungeProp='cup';
  cup.position.set(.32,surfaceY,.095);cup.rotation.y=-.27;table.add(cup);
  const glazeMap=canvasMap(384,256,(ctx,w,h)=>{
    const wash=ctx.createLinearGradient(0,h,0,0);
    const stops=[[0,'#997b5b'],[.13,'#b29a78'],[.19,'#829485'],[.28,'#83968a'],[.38,'#92a599'],[.465,'#9eafa0'],[.53,'#c2b89b'],[.625,'#bcc4ad'],[1,'#a7b4a2']];
    for(const [p,color] of stops)wash.addColorStop(p,color);
    ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);
    grain(ctx,w,h,10500,'rgba(246,232,205,.16)','rgba(87,58,38,.12)');
    for(let i=0;i<95;i++){ctx.fillStyle='rgba(73,51,35,.27)';ctx.fillRect(random()*w,random()*h,1.1,.9);}
  });
  const glaze=material('#ffffff',{map:glazeMap,roughness:.37});
  const profile=[[.0001,.006],[.025,.006],[.027,.001],[.030,.0002],[.032,.001],[.033,.006],[.034,.009],[.036,.012],
    [.040,.018],[.046,.032],[.050,.052],[.052,.071],[.0527,.086],[.0534,.094],[.0548,.099],[.0545,.101],[.0530,.102],[.0511,.1014],
    [.0497,.0995],[.0489,.096],[.0484,.085],[.0478,.074],[.045,.052],[.041,.035],[.035,.022],[.025,.016],[.011,.014],[.0001,.014]];
  mesh(cup,'Thrown stoneware with glazed well',new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),48),glaze);
  const handleCurve=new THREE.CatmullRomCurve3([[.047,.082,-.002],[.062,.085,-.001],[.081,.083,0],[.090,.068,.001],
    [.086,.051,.001],[.074,.039,0],[.057,.032,0],[.044,.033,-.001]].map(p=>new THREE.Vector3(...p)));
  const handleGeo=new THREE.TubeGeometry(handleCurve,32,.0068,12,false);
  const positions=handleGeo.attributes.position,point=new THREE.Vector3(),centre=new THREE.Vector3();
  for(let i=0;i<=32;i++) {
    const t=i/32;handleCurve.getPointAt(t,centre);
    const rootFlare=1+.78*Math.exp(-t*t/.008)+.73*Math.exp(-((1-t)**2)/.012);
    for(let j=0;j<=12;j++){
      const idx=i*13+j;
      point.fromBufferAttribute(positions,idx).sub(centre).multiplyScalar(rootFlare);
      point.z*=1.14;point.add(centre);positions.setXYZ(idx,point.x,point.y,point.z);
    }
  }
  handleGeo.computeVertexNormals();
  mesh(cup,'Pulled loop handle',handleGeo,material('#91a396',{roughness:.39}));

  let progress=0,open=false;
  return {
    book,cup,
    get isOpen(){return open;},
    get isAnimating(){return progress!==(open?1:0);},
    toggleBook(){open=!open;},
    update(dt,reducedMotion=false){
      const goal=open?1:0;
      if(progress===goal)return;
      progress=reducedMotion?goal:Math.max(0,Math.min(1,progress+(open?1:-1)*Math.min(dt,.10)/.55));
      const ease=progress*progress*(3-2*progress);
      hinge.rotation.z=ease*Math.PI*.956;
      hinge.position.y=.0215+.0025*ease;
    }
  };
}
