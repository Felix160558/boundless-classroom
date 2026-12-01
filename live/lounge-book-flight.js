// A spare hand is only drawn when there is no tracked wrist to support the
// folio. Fingers sit behind the binding; the thumb rests on its bottom margin.
function makeSupportingHand(THREE,appearance) {
  const root=new THREE.Group(),hand=new THREE.Group(),materials=[];
  root.name='Reading hand';
  root.add(hand);
  const ball=new THREE.SphereGeometry(1,20,14);
  function material(color) {
    const value=new THREE.MeshStandardMaterial({color,roughness:.85});
    materials.push(value);
    return value;
  }
  function piece(geometry,finish,x,y,z,sx,sy,sz) {
    const mesh=new THREE.Mesh(geometry,finish);
    mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);
    mesh.raycast=()=>{};
    hand.add(mesh);
    return mesh;
  }
  const soft=(m,x,y,z,sx,sy,sz)=>piece(ball,m,x,y,z,sx,sy,sz);
  if(appearance==='simple'){
    const cube=new THREE.BoxGeometry(),skin=material(0xcdb8a7);
    piece(cube,material(0x617787),0,-.003,.071,.080,.068,.133);
    piece(cube,material(0x7d8f9a),0,-.003,.013,.083,.071,.017);
    piece(cube,skin,0,0,-.034,.074,.050,.079);
    const thumb=piece(cube,skin,.032,.020,-.057,.027,.034,.040);
    thumb.rotation.x=.27;
  } else if(appearance==='orange-cat'){
    const cream=material(0xf5d3a3),ginger=material(0xe4a359),cotton=material(0xf5ead6);
    soft(cotton,0,-.007,.074,.046,.040,.091);
    soft(cotton,0,-.004,.016,.047,.040,.022);
    soft(ginger,0,-.004,-.016,.037,.030,.054);
    soft(cream,0,.000,-.051,.041,.028,.044);
    for(let i=0;i<3;i++)soft(cream,(i-1)*.022,-.001,-.080+Math.abs(i-1)*.006,.016,.019,.023);
    const thumb=soft(cream,.031,.019,-.049,.016,.016,.028);
    thumb.rotation.x=.50;
  } else {
    const skin=material(0xf0cbbd);
    soft(material(0x839b64),0,-.008,.077,.048,.041,.100);
    // Gather the ochre lining around the wrist. The scalloped edge follows
    // the turned cuff on the character's raincoat.
    const cuff=new THREE.LatheGeometry([new THREE.Vector2(.031,0),new THREE.Vector2(.040,.008),
      new THREE.Vector2(.045,.025),new THREE.Vector2(.038,.034),new THREE.Vector2(.031,.028)],40);
    const p=cuff.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),y=p.getY(i);
      const fold=Math.sin(7*Math.atan2(z,x))*.055*(1-y/.04);
      p.setXYZ(i,x*(1+fold),y+fold*.025,z*(1+fold));
    }
    cuff.computeVertexNormals();
    const trim=piece(cuff,material(0xd7b574),0,-.006,.028,1,1,.85);
    trim.rotation.x=-Math.PI/2;
    soft(skin,0,-.003,-.014,.026,.017,.040);
    soft(skin,0,-.003,-.045,.039,.020,.041);
    for(let i=0;i<4;i++){
      const length=[.024,.032,.035,.031][i];
      soft(skin,-.025+i*.016,-.002,-.065-length*.57,.009,.012,length);
    }
    const thumb=soft(skin,.028,.010,-.053,.013,.013,.032);
    thumb.rotation.x=.77;
    const tip=soft(skin,.030,.032,-.064,.012,.011,.019);
    tip.rotation.x=-.25;
  }
  hand.rotation.y=-.32;
  return {root,hand,materials};
}

// The bound book stays in the table's coordinate system so grab, reflection and
// page picking all refer to the same moving surface.
export function createLoungeBookFlight(THREE,props) {
  const book=props.book,table=book.parent;
  const rest=book.position.clone(),restRotation=book.quaternion.clone(),tabletop=rest.y;
  const start=new THREE.Vector3(),startRotation=new THREE.Quaternion();
  const target=new THREE.Vector3(),targetRotation=new THREE.Quaternion();
  const pageCentre=new THREE.Vector3(-.131,.021,0);
  const contact=new THREE.Vector3(),right=new THREE.Vector3(),normal=new THREE.Vector3(),down=new THREE.Vector3();
  const basis=new THREE.Matrix4(),inverseTable=new THREE.Quaternion();
  const tilt=new THREE.Quaternion(),xAxis=new THREE.Vector3(1,0,0);
  const filmCentre=new THREE.Vector3();
  let filmCorners=null;
  const wristBaseline=new THREE.Quaternion(),wristDelta=new THREE.Quaternion();
  const wristTurn=new THREE.Quaternion(),identity=new THREE.Quaternion();
  let phase='rest',elapsed=0,duration=0,rise=0,supportSide=null,untrackedFor=0;
  let phoneFraming=0,filmFocus=0;
  const handViews=new Map();
  let shownHand=null,handStrength=0;

  function hideHand() {
    if(shownHand)shownHand.root.visible=false;
    shownHand=null;handStrength=0;
  }

  function showHand(view,amount,dt) {
    if(supportSide){
      hideHand();
      return;
    }
    const appearance=view.appearance==='orange-cat'||view.appearance==='frog-girl'?view.appearance:'simple';
    let visual=handViews.get(appearance);
    if(!visual&&amount>0){
      visual=makeSupportingHand(THREE,appearance);
      table.add(visual.root);
      handViews.set(appearance,visual);
    }
    if(visual!==shownHand){
      hideHand();
      shownHand=visual;
    }
    if(!visual)return;
    const step=view.reducedMotion?1:dt*6;
    handStrength+=THREE.MathUtils.clamp(amount-handStrength,-step,step);
    visual.root.visible=handStrength>0;
    if(!visual.root.visible)return;
    if(amount>0){
      visual.root.position.copy(phase==='reading'?book.position:target);
      visual.root.quaternion.copy(phase==='reading'?book.quaternion:targetRotation);
      visual.root.scale.copy(book.scale);
    }
    const lowering=1-THREE.MathUtils.smoothstep(handStrength,0,1);
    const gripX=THREE.MathUtils.lerp(-.306,-.141,phoneFraming);
    visual.hand.position.set(gripX-.014*lowering,-.016-.06*lowering,.228+.095*lowering);
    for(const material of visual.materials){
      const transparent=handStrength<.995;
      if(material.transparent!==transparent){material.transparent=transparent;material.needsUpdate=true;}
      material.opacity=handStrength;
    }
  }

  function begin(next) {
    phase=next;elapsed=0;duration=0;
    start.copy(book.position);
    startRotation.copy(book.quaternion);
  }

  function summon() {
    if(phase==='reading'||phase==='arriving')return;
    // A reader may have placed the book elsewhere on the table before summoning it.
    if(phase==='rest'&&Math.abs(book.position.y-tabletop)<.012){
      rest.copy(book.position);
      restRotation.copy(book.quaternion);
    }
    supportSide=null;untrackedFor=0;
    begin('arriving');
  }

  function dismiss() {
    if(phase==='rest'||phase==='returning')return;
    props.setBookOpen(false);
    begin('returning');
  }

  function reset() {
    if(phase==='rest')return;
    book.position.copy(rest);book.quaternion.copy(restRotation);
    props.setBookOpen(false);
    props.update(0,true);
    hideHand();
    phase='rest';supportSide=null;untrackedFor=0;filmFocus=0;
  }

  function readingPose(view,dt) {
    const {viewerPosition,viewerQuaternion,handPosition,handQuaternion,handedness,immersive}=view;
    phoneFraming=0;
    if(immersive)filmFocus=0;
    const reach=immersive&&handPosition?handPosition.distanceToSquared(viewerPosition):0;
    if(reach>.18*.18&&reach<1.35*1.35){
      // Keep the lower edge in the supporting hand. Its resting orientation
      // faces the eyes, with a restrained amount of the reader's wrist roll.
      right.set(1,0,0).applyQuaternion(viewerQuaternion);
      normal.subVectors(viewerPosition,handPosition).normalize();
      const side=handedness==='left'||handedness==='right'?handedness:
        (supportSide??(right.dot(normal)>0?'left':'right'));
      if(side!==supportSide){
        supportSide=side;
        wristBaseline.copy(handQuaternion??identity).invert();
      }
      untrackedFor=0;
      right.addScaledVector(normal,-right.dot(normal));
      if(right.lengthSq()<.001)right.set(0,1,0).cross(normal);
      right.normalize();
      down.crossVectors(right,normal);
      targetRotation.setFromRotationMatrix(basis.makeBasis(right,normal,down));
      if(handQuaternion){
        wristDelta.copy(handQuaternion).multiply(wristBaseline);
        const angle=wristDelta.angleTo(identity);
        wristTurn.identity().slerp(wristDelta,Math.min(.55,.55/Math.max(angle,.001)));
        targetRotation.premultiply(wristTurn);
      }
      contact.set(side==='left'?-.27:.066,-.004,.132).applyQuaternion(targetRotation);
      target.copy(handPosition).sub(contact);
    } else {
      // Brief gaps in hand tracking leave the last valid target in place.
      if(supportSide&&(untrackedFor+=dt)<.22)return;
      supportSide=null;
      // The full spread opens in view. On a portrait phone, bring the printed
      // recto closer as it settles; keep its fore-edge, spine and grip in shot.
      const halfFov=Math.tan(THREE.MathUtils.degToRad(view.fov||55)*.5);
      const aspect=Math.max(.1,view.aspect||1);
      const width=globalThis.innerWidth||360;
      const aperture=THREE.MathUtils.clamp(width*.00050,.161,.25);
      if(!immersive){
        const settling=phase==='arriving'&&!view.reducedMotion
          ? THREE.MathUtils.smootherstep(duration?elapsed/duration:0,.44,.93) : 1;
        phoneFraming=(1-THREE.MathUtils.smoothstep(aspect,.80,1))*
          (1-THREE.MathUtils.smoothstep(width,540,680))*settling;
        // While the original film is printed on the left leaf, bring that
        // physical leaf closer. Start moving back as the card crosses the gutter.
        const focus=view.filmOnPage&&props.currentPage===2?phoneFraming:0;
        filmFocus=THREE.MathUtils.lerp(filmFocus,focus,view.reducedMotion?1:1-Math.exp(-dt*6));
        if(props.currentPage===2)phoneFraming*=.36;
      }
      const halfWidth=THREE.MathUtils.lerp(.31,aperture,phoneFraming);
      const readingDistance=immersive ? .58 : Math.max(.46,halfWidth/(halfFov*aspect),.22/halfFov);
      const offsetY=immersive?-.115:THREE.MathUtils.lerp(-.022,-.002,filmFocus);
      const pitch=immersive?1.18:1.35+.09*phoneFraming;
      targetRotation.copy(viewerQuaternion).multiply(tilt.setFromAxisAngle(xAxis,pitch));
      contact.copy(pageCentre);
      contact.x=THREE.MathUtils.lerp(contact.x,.157-aperture,phoneFraming);
      let distance=readingDistance;
      if(filmFocus>.00001){
        if(!filmCorners){
          props.fortuneVersoPoint(.5,.5,filmCentre);
          filmCorners=[[0,0],[1,0],[0,1],[1,1]].map(([u,v])=>
            props.fortuneVersoPoint(u,v,new THREE.Vector3()).sub(filmCentre));
        }
        // Fit the physical sheet, including the nearer edge of its tilted plane.
        // Leave five percent of the viewport on each side for the paper outline.
        const halfHeight=halfFov*.90,halfScreenWidth=halfHeight*aspect;
        const sin=Math.sin(pitch),cos=Math.cos(pitch);
        let filmDistance=.32;
        for(const corner of filmCorners){
          const y=corner.y*cos-corner.z*sin-.002;
          const z=corner.y*sin+corner.z*cos;
          filmDistance=Math.max(filmDistance,z+Math.abs(corner.x)/halfScreenWidth,z+Math.abs(y)/halfHeight);
        }
        distance=THREE.MathUtils.lerp(readingDistance,filmDistance,filmFocus);
        contact.lerp(filmCentre,filmFocus);
      }
      contact.applyQuaternion(targetRotation);
      target.set(0,offsetY,-distance).applyQuaternion(viewerQuaternion).add(viewerPosition).sub(contact);
    }
    table.worldToLocal(target);
    table.getWorldQuaternion(inverseTable).invert();
    targetRotation.premultiply(inverseTable);
  }

  function update(dt,view) {
    if(phase==='rest')return;
    dt=THREE.MathUtils.clamp(dt,0,.1);
    if(phase==='returning'){
      target.copy(rest);targetRotation.copy(restRotation);
    } else {
      if(!view.viewerPosition||!view.viewerQuaternion)return;
      readingPose(view,dt);
    }
    if(phase==='reading'){
      const blend=view.reducedMotion?1:1-Math.exp(-dt*(supportSide?28:18));
      book.position.lerp(target,blend);
      book.quaternion.slerp(targetRotation,blend);
      showHand(view,1,dt);
      return;
    }
    if(!duration){
      const distance=start.distanceTo(target);
      duration=THREE.MathUtils.clamp(.34+distance*.09,.39,.94);
      rise=Math.min(.65,distance*.16);
    }
    elapsed+=dt;
    const progress=view.reducedMotion?1:Math.min(1,elapsed/duration);
    const eased=THREE.MathUtils.smootherstep(progress,0,1);
    book.position.lerpVectors(start,target,eased);
    book.position.y+=rise*Math.sin(eased*Math.PI);
    book.quaternion.slerpQuaternions(startRotation,targetRotation,eased);
    if(phase==='arriving'&&progress>=.47)props.setBookOpen(true);
    showHand(view,phase==='arriving'?THREE.MathUtils.smoothstep(progress,.77,.96):0,dt);
    if(progress===1){
      if(phase==='returning')reset();
      else phase='reading';
    }
  }

  return {summon,dismiss,reset,update,
    get active(){return phase!=='rest';},
    get readable(){return phase==='reading'&&props.bookReady;},
  };
}
