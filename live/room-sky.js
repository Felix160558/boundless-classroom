import * as THREE from '../three.module.min.js';
import {createSpaceSky} from '../space-sky.js?v=medieval-lounge-40';
import {BOARD_DEPTH, createStationCabin} from './station-cabin.js?v=folio-ready-105';
import {createCastleLounge} from './castle-lounge.js?v=folio-ready-105';
import {createLoungeBookFlight} from './lounge-book-flight.js?v=fortune-leaf-95';
import {createLoungeStarTouch} from './lounge-star-touch.js?v=summoned-book-91';
import {createFortuneReading} from './fortune-reading.js?v=folio-ready-105';
import {createLoungeMirror} from './lounge-mirror.js?v=lounge-craft-88';
import {createLoungeMirrorAvatar} from './lounge-mirror-avatar.js?v=lounge-craft-88';

import {createPreviewMolecules} from './preview-molecules.js?v=folio-ready-105';
import {createMoleculeHide} from './molecule-hide.js?v=folio-ready-105';
import {createXRMoleculeHide} from './xr-molecule-hide.js?v=folio-ready-105';
import {createPointerBoardInk,createXRBoardInk} from './xr-board-ink.js?v=folio-ready-105';
import {createXRRoomMovement} from './xr-room-movement.js?v=xr-ink-76';
import {createLoungeXRInteraction} from './xr-lounge-props.js?v=fortune-flight-96';
import {createSharedSeating, seatPose, seatedView, SHARED_BOARD, SHARED_FLOOR, FURNITURE_INSET,
  SEATED_STUDENT_HEIGHT} from './shared-seating.js?v=frog-hair-73';
import {createLocalStudentBody} from './student-vr-body.js?v=xr-ink-76';
import {createXRAvatarMenu} from './xr-avatar-menu.js?v=frog-seat-61';
import {avatarPreference} from './avatar-preference.js?v=frog-seat-61';

export const stationView = {
  ready:false,
  inkAllowed:()=>false,
  cancelInk:()=>{},
  boardPoint:()=>null,
  hitModel:()=>false,
  setPointer:()=>{},
  boardChemHit:()=>null,
  boardChemRotate:()=>{},
  boardChemFinish:()=>{},
  boardChemApplyPose:()=>{},
};

const get = id => document.getElementById(id);
const container = get('room-sky');
const vrButton = get('station-vr');
const status = get('station-vr-status');
const centerButton = get('center-station');
const mirrorButton = get('look-in-mirror');
const gallery = get('portrait-gallery');
const profileButtons = [...gallery.querySelectorAll('[data-teacher]')];
const bookPage=get('book-page');
const bookButtons=[...bookPage.querySelectorAll('[data-page]')];
const fortuneKey=get('fortune-key');
const entryActions={create:'create-room',reserve:'open-appointment',join:'choose-live'};
let bookReader=null,bookOpener=null,flatPage=1;

// Keep the same first page usable if WebGL is unavailable or still starting.
function closeFlatPage(restoreFocus) {
  bookPage.hidden=true;
  document.body.removeAttribute('data-reading-book');
  if(restoreFocus)bookOpener?.focus({preventScroll:true});
}
function showFlatPage(number){
  flatPage=number;
  bookPage.setAttribute('aria-label',`Classroom book, page ${number} of 3`);
  for(const button of bookButtons){
    const id=button.dataset.page;
    button.hidden=id==='previous'?number===1:id==='next'?number===3:id!=='return'&&number!==1;
  }
  bookPage.hidden=false;
  bookPage.querySelector('button:not([hidden])').focus({preventScroll:true});
}
for(const button of profileButtons)button.addEventListener('click',event=>{
  if(document.body.dataset.station!=='lounge'||document.querySelector('dialog[open]'))return;
  bookOpener=button;
  if(bookReader){bookReader.portrait(button.dataset.teacher,event);return;}
  document.body.setAttribute('data-reading-book','');
  showFlatPage(1);
});
for(const button of bookButtons)button.addEventListener('click',event=>{
  const action=button.dataset.page;
  if(bookReader){bookReader.choose(action,event);return;}
  if(action==='next'||action==='previous'){
    showFlatPage(Math.min(3,Math.max(1,flatPage+(action==='next'?1:-1))));return;
  }
  closeFlatPage(action==='return');
  if(entryActions[action])get(entryActions[action]).click();
});
document.addEventListener('keydown',event=>{
  if(!bookReader&&!bookPage.hidden&&event.key==='Escape')closeFlatPage(true);
});
if (container) requestAnimationFrame(startStation);

function startStation() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
  } catch {
    vrButton.addEventListener('click',()=>{status.textContent='This browser cannot display the 3D room.';});
    return;
  }
  renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.12;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.xr.enabled=true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.domElement.setAttribute('aria-hidden','true');
  container.append(renderer.domElement);

  const scene=new THREE.Scene();
  const galaxy=new THREE.Group();
  galaxy.rotation.set(.25,-.47,.045);
  scene.add(galaxy);
  const sky=createSpaceSky(galaxy,{compact:true});
  const camera=new THREE.PerspectiveCamera(51,1,.06,600);
  camera.rotation.order='YXZ';
  const rig=new THREE.Group();
  rig.add(camera);
  scene.add(rig);
  const board=get('board'), workspace=get('workspace'), lobby=get('lobby');
  const cabin=createStationCabin(scene,{
    board,workspace,localVideo:get('local-video'),remoteVideo:get('remote-video'),
    projectedVideo:get('projected-video'),projection:get('projection'),
  });
  let roomRole=workspace.dataset.roomRole || null;
  let roomSeat=workspace.dataset.seat || roomRole;
  const canRotate=()=>stationView.inkAllowed();
  const seating=createSharedSeating(cabin.group,()=>{needsFrame=true;});
  const avatarMenu=createXRAvatarMenu(scene,rig,()=>renderer.xr.getReferenceSpace(),()=>avatarPreference.current,
    avatar=>workspace.dispatchEvent(new CustomEvent('room-avatar-choice',{detail:avatar})),
    {unlocked:()=>avatarPreference.unlocked});
  const chemistry=createPreviewMolecules(cabin.group,{rig,canRotate,boardReach:true,blocksInput:source=>xrInk.owns(source)||xrModelHide.owns(source),onPose:(key,rotation,final=false)=>{
    workspace.dispatchEvent(new CustomEvent('room-chemistry-pose',{detail:{key,rotation,final}}));
  }});
  const hideTargets=[];
  const modelHide=createMoleculeHide(cabin.group,{
    getTargets:()=>hideTargets,
    canHide:key=>canRotate()&&(!key.startsWith('selected:')||roomRole==='teacher'),
    onHide:key=>{
      const detail=key.startsWith('selected:')?{selectedId:key.slice(9)}:{key};
      workspace.dispatchEvent(new CustomEvent('room-hide-model',{detail}));
    },
  });
  const xrModelHide=createXRMoleculeHide(modelHide,{
    rig,enabled:()=>inClassroom()&&canRotate()&&hideTargets.length>0,
    blocked:(source,ray)=>xrInk.owns(source)||chemistry.grabbing||Boolean(avatarMenu.hitTest(ray)),
  });
  function refreshHideTargets(){
    const next=cabin.modelTargets().map(target=>({...target,key:'selected:'+target.key}));
    next.push(...chemistry.getTargets());
    if (hideTargets.length===next.length && hideTargets.every((t,i)=>t.key===next[i].key&&t.object===next[i].object)) return;
    modelHide.reset();
    hideTargets.splice(0,hideTargets.length,...next);
  }
  const lounge=createCastleLounge(scene);
  const flight=createLoungeBookFlight(THREE,lounge.tableProps);
  const star=createLoungeStarTouch(THREE,scene);
  const fortune=createFortuneReading(THREE,lounge.tableProps,()=>{needsFrame=true;});
  const loungeXR=createLoungeXRInteraction(rig,lounge,()=>renderer.xr.getReferenceSpace(),{
    get active(){return flight.active;}, get readable(){return flight.readable;},
    summon:summonBook,action:usePage,fortune,
  });
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const raycaster=new THREE.Raycaster();
  const screen=new THREE.Vector2();
  const cameraPosition=new THREE.Vector3();
  const center=new THREE.Vector3();
  const normal=new THREE.Vector3();
  const projected=new THREE.Vector3();
  const headDirection=new THREE.Vector3();
  const headQuaternion=new THREE.Quaternion();
  const seatedEye=new THREE.Vector3();
  const eyeShift=new THREE.Vector3();
  const mirrorCenter=new THREE.Vector3(),mirrorViewer=new THREE.Vector3(),mirrorDirection=new THREE.Vector3();
  let preview=false, xrSession=null, xrSupported=false, opening=false, ownFullscreen=false;
  let yaw=0,pitch=0,drag=null,lastFrame=null,needsFrame=true,layoutRequest=null,xrAlign=false;
  let loungeView=null;
  const bookInput={viewerPosition:new THREE.Vector3(),viewerQuaternion:new THREE.Quaternion(),
    handPosition:null,handQuaternion:null,aspect:1,fov:55,reducedMotion:false,immersive:false,appearance:'simple'};
  const handPosition=new THREE.Vector3(),handQuaternion=new THREE.Quaternion();
  const pageCorner=new THREE.Vector3();
  const starPoint=new THREE.Vector3();
  const pageCoordinates=[[0,0],[1,0],[0,1],[1,1]];
  const pageTransform=new THREE.Matrix4(),lastPageTransform=new THREE.Matrix4();
  let lastPageNumber=0,lastPageWidth=0,lastPageHeight=0;
  let bookActionPending=false,focusPage=null,restoreBookFocus=false,bookVisit=0;
  let previewFortunePage=false;
  let xrEyeAnchor=null, xrReferenceSpace=null, xrWalking=false;
  let lastHead=null,lastHeadAt=-Infinity;
  const xrUp=new THREE.Vector3(0,1,0);
  lounge.group.userData.requestRender=()=>{needsFrame=true;};
  const inClassroom=()=>document.body.dataset.station==='classroom';
  const usesAvatarView=()=>inClassroom()&&(preview||avatarPreference.current==='frog-girl');
  const mirror=createLoungeMirror(lounge.group,scene);
  const reflection=createLoungeMirrorAvatar(lounge.group,()=>{needsFrame=true;});
  reflection.setAppearance(avatarPreference.current);
  avatarPreference.subscribe(avatar=>{
    reflection.setAppearance(avatar);
    needsFrame=true;
  });
  const localBody=createLocalStudentBody(cabin.group,{
    height:SEATED_STUDENT_HEIGHT,
    onChange:refreshAvatarView,
    onError:(_error,phase)=>{
      if (!usesAvatarView()) return;
      status.textContent=phase==='detail'
        ? 'Orange Cat is ready. Fur detail could not load.'
        : 'Orange Cat could not load. Block Figure is ready.';
    },
  });

  const roomFloor=SHARED_FLOOR;
  const movement=createXRRoomMovement({
    rig,floor:roomFloor,walkingEyeHeight:1.45,
    getBounds:()=>{
      const surface=cabin.boardSurface();
      const center=roomRole?0:surface?.x??0;
      const halfWidth=Math.max(4.45,(surface?.width??0)*.5+1.12,Math.abs(center)+1.6);
      return {minX:center-halfWidth,maxX:center+halfWidth,minZ:-4.74,maxZ:roomRole?1.85:1.24};
    },
    obstacles:[{minX:-.94,maxX:.94,minZ:-1.43,maxZ:-.49}],
  });
  const drawInk=detail=>workspace.dispatchEvent(new CustomEvent('room-xr-ink-draft',{detail}));
  function finishInk(points,style,immersive) {
    const surface=cabin.boardSurface();
    if (!surface) return;
    const detail={...style,points,immersive,aspect:surface.width/surface.height};
    workspace.dispatchEvent(new CustomEvent('room-xr-ink-commit',{detail}));
  }
  const xrInk=createXRBoardInk(scene,{
    rig,blocksInput:source=>xrModelHide.owns(source),getSurface:()=>cabin.boardSurface(),canWrite:()=>inClassroom()&&stationView.inkAllowed(),
    onDraft:drawInk,onStroke:(points,style)=>finishInk(points,style,true),
  });
  const pointerInk=createPointerBoardInk(container,{
    canWrite:()=>preview&&!xrSession&&inClassroom()&&stationView.inkAllowed(),
    point:event=>cabin.boardPoint(rayAt(event).ray),
    onDraft:drawInk,onStroke:(points,style)=>finishInk(points,style,false),
  });
  workspace.addEventListener('room-xr-ink-notice',event=>xrInk.setNotice(event.detail));

  function localSeat() {
    if (!inClassroom()) return null;
    if (roomRole) {
      const seat=seatPose(roomSeat);
      return seat?{...seat,y:SHARED_FLOOR-FURNITURE_INSET}:null;
    }
    // Solo previews build one chair at the origin on their responsive floor.
    const boardSurface=cabin.boardSurface();
    const floor=boardSurface?Math.min(SHARED_FLOOR,boardSurface.y-boardSurface.height*.5-.17):SHARED_FLOOR;
    return {x:0,y:floor-FURNITURE_INSET,z:0,yaw:0};
  }

  function syncLocalBody() {
    const seat=localSeat();
    if (seat&&!xrWalking) localBody.setSeat(seat);
    localBody.setVisible(Boolean(seat&&usesAvatarView()),{tracked:Boolean(xrSession)});
  }

  function prepareAvatar() {
    if (!inClassroom()) return;
    localBody.setAppearance(avatarPreference.current);
    localBody.preload();
  }

  function refreshAvatarView() {
    if (!xrSession) pose();
    else if (!xrWalking && !xrAlign && xrEyeAnchor && inClassroom()) {
      // Move the calibrated seat when the visible body changes. Preserve the
      // wearer's head orientation and real-world offset from the seat.
      eyeShift.fromArray(viewerSeat().position).sub(xrEyeAnchor);
      rig.position.add(eyeShift);
      xrEyeAnchor.add(eyeShift);
      rig.updateMatrixWorld(true);
    }
    needsFrame=true;
  }

  function resetXRSeat() {
    xrAlign=true;xrWalking=false;
    resetBook();
    movement.reset();loungeXR.reset();xrInk.cancel();
    syncLocalBody();localBody.resetInput();
  }

  function rayAt(event) {
    const rect=container.getBoundingClientRect();
    screen.set((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2);
    camera.updateMatrixWorld(true);
    raycaster.setFromCamera(screen,camera);
    return raycaster;
  }

  function positionPortraitButtons() {
    if (inClassroom() || preview) {
      gallery.hidden=true;
      return;
    }
    gallery.hidden=false;
    scene.updateMatrixWorld(true);
    camera.getWorldPosition(cameraPosition);
    const width=container.clientWidth, height=container.clientHeight;
    for (const {id,mesh} of lounge.portraits) {
      const button=profileButtons.find(item=>item.dataset.teacher===id);
      if (!button) continue;
      mesh.geometry.computeBoundingBox();
      const bounds=mesh.geometry.boundingBox;
      mesh.getWorldPosition(center);
      normal.set(0,0,1).transformDirection(mesh.matrixWorld);
      const facing=normal.dot(cameraPosition.clone().sub(center))>0;
      projected.copy(center).project(camera);
      button.hidden=!facing || projected.z<-1 || projected.z>1;
      if (button.hidden) continue;
      const corners=[
        [bounds.min.x,bounds.min.y],[bounds.max.x,bounds.min.y],
        [bounds.min.x,bounds.max.y],[bounds.max.x,bounds.max.y],
      ].map(([x,y])=>new THREE.Vector3(x,y,0).applyMatrix4(mesh.matrixWorld).project(camera));
      const left=Math.min(...corners.map(p=>p.x)),right=Math.max(...corners.map(p=>p.x));
      const top=Math.max(...corners.map(p=>p.y)),bottom=Math.min(...corners.map(p=>p.y));
      button.hidden=right< -1 || left>1 || bottom>1 || top< -1;
      button.style.left=`${(left+1)*width*.5}px`;
      button.style.top=`${(1-top)*height*.5}px`;
      button.style.width=`${(right-left)*width*.5}px`;
      button.style.height=`${(top-bottom)*height*.5}px`;
    }
  }

  function layout() {
    layoutRequest=null;
    if (renderer.xr.isPresenting) return;
    const width=container.clientWidth,height=container.clientHeight;
    if (!width||!height) return;
    const classroom=inClassroom();
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
    renderer.setSize(width,height,false);
    camera.aspect=width/height;
    camera.fov=width<680?65:classroom?(roomRole?64:51):55;
    camera.updateProjectionMatrix();
    // The same live, three-dimensional sky is outside both rooms. Opaque
    // castle masonry still occludes it; the rear glazing opens onto it.
    scene.background.set('#07090e');
    galaxy.visible=true;
    lounge.group.visible=!classroom;
    cabin.group.visible=classroom;
    reflection.setActive(!classroom);
    sky.resize(height,renderer.getPixelRatio());
    cabin.layout(camera,width,height,classroom?board.getBoundingClientRect():null,classroom,roomRole?SHARED_BOARD:null);
    const surface=cabin.boardSurface();
    chemistry.layout(surface ? {...surface,shared:Boolean(roomRole)} : null);
    lounge.layout(camera,width,height);
    syncLocalBody();
    pose();
  }
  scene.background=new THREE.Color('#07090e');

  function scheduleLayout() {
    if (layoutRequest===null) layoutRequest=requestAnimationFrame(layout);
  }

  const viewerSeat = () => {
    if(!inClassroom()){
      // At the intersection of the portrait and mirror sightlines, a quarter
      // turn is enough for the visitor to see their own reflection.
      const x=lounge.portraits[1].mesh.getWorldPosition(center).x;
      const z=mirror.glass.getWorldPosition(mirrorCenter).z;
      return {position:[x,0,z],yaw:0};
    }
    const seat=roomSeat;
    const view=seatedView(seat,workspace.dataset.avatar);
    if (usesAvatarView()&&localSeat()) view.position=localBody.eyePosition(seatedEye).toArray();
    if (seat==='student-2') {
      const [x,,z]=view.position;
      const boardYaw=Math.atan2(x-SHARED_BOARD.x,BOARD_DEPTH+z);
      // Turn the gaze toward the board while keeping the angled chair fixed.
      view.yaw=Math.max(boardYaw,view.yaw-Math.PI/4);
    }
    return view;
  };
  function pose() {
    const seated=inClassroom() && (roomSeat || preview);
    const view=viewerSeat();
    if (xrSession) camera.position.set(0,0,0);
    else {
      camera.position.fromArray(view.position);
      if (loungeView==='mirror'&&!inClassroom()) {
        mirror.glass.getWorldPosition(mirrorCenter);
        camera.position.set(mirrorCenter.x-1.8,-.13,mirrorCenter.z);
      } else if (loungeView==='fireside'&&!inClassroom()) {
        lounge.group.localToWorld(camera.position.set(-2.60,-.36,-2.12));
      } else if (loungeView==='hearth-window'&&!inClassroom()) {
        lounge.group.localToWorld(camera.position.set(-3.24,-.24,camera.aspect<.85?-.18:-2.25));
      }
      if (inClassroom() && roomSeat==='student-2' && avatarPreference.current==='frog-girl') {
        // The side chair is next to the desk. A small lean into the aisle
        // lets the browser's look-down control emulate moving the head past it.
        const lean=THREE.MathUtils.smootherstep(-pitch,.92,1.20)
          *THREE.MathUtils.smoothstep(Math.cos(yaw),.45,.85);
        camera.position.x+=.06*lean;
        camera.position.y-=.0132*lean;
      }
    }
    camera.rotation.set(xrSession?0:pitch-(seated ? .06 : 0),xrSession?0:view.yaw+yaw,0,'YXZ');
    camera.updateMatrixWorld(true);
    centerButton.hidden=!loungeView&&Math.abs(yaw)+Math.abs(pitch)<.005;
    positionPortraitButtons();
    needsFrame=true;
  }
  function setLoungeView(next){
    loungeView=next;
    if(next==='mirror'){yaw=-Math.PI/2;pitch=-.22;}
    else if(next==='fireside'){yaw=.21;pitch=-.12;}
    else if(next==='hearth-window'){yaw=.20;pitch=.19;}
    else {yaw=0;pitch=0;}
    pose();
  }
  function centerView(){resetBook();setLoungeView(null);}
  centerButton.addEventListener('click',centerView);
  mirrorButton.addEventListener('click',()=>{
    if(inClassroom()||xrSession)return;
    mirrorButton.closest('details').open=false;
    resetBook();
    setLoungeView('mirror');
    centerButton.focus({preventScroll:true});
  });

  function describePreview() {
    status.textContent=preview&&!xrSession
      ? (inClassroom()&&canRotate()?'Drag to look. Hold Shift to write or circle. Esc to return.':'Drag to look around. Press Esc to return.')
      : '';
  }

  function setPreview(value) {
    preview=value;
    if (value) document.body.dataset.stationPreview='true';
    else delete document.body.dataset.stationPreview;
    vrButton.setAttribute('aria-pressed',String(value));
    vrButton.textContent=value?(inClassroom()?'Back to Classroom':'Back to Lounge'):'Enter VR';
    loungeView=null;resetBook();
    yaw=0;pitch=0;drag=null;
    for (const surface of [container,workspace,lobby]) surface.classList.remove('is-looking');
    describePreview();
    if (inClassroom()) workspace.dispatchEvent(new CustomEvent('room-vr-mode',{detail:value}));
    syncLocalBody();
    pose();
  }

  function exitPreview() {
    xrReferenceSpace?.removeEventListener('reset',resetXRSeat);
    xrReferenceSpace=null;
    rig.position.set(0,0,0);
    rig.rotation.set(0,0,0);
    xrAlign=false;
    xrEyeAnchor=null;xrWalking=false;
    xrModelHide.attach(null);modelHide.reset();
    movement.reset();loungeXR.attach(null);xrInk.attach(null);pointerInk.clear();
    localBody.resetInput();
    avatarMenu.attach(null);
    lastHead=null;lastHeadAt=-Infinity;
    setPreview(false);
    if (ownFullscreen&&document.fullscreenElement===document.documentElement) {
      void document.exitFullscreen().catch(()=>{});
    }
    ownFullscreen=false;
  }
  async function enterBrowserPreview() {
    setPreview(true);
    if (document.fullscreenElement||!document.documentElement.requestFullscreen) return;
    try {
      await document.documentElement.requestFullscreen();
      ownFullscreen=true;
      if (!preview) {
        await document.exitFullscreen();
        ownFullscreen=false;
      }
    } catch {
      // Embedded browser panels can still offer drag-to-look.
    }
  }
  if (navigator.xr?.isSessionSupported) {
    navigator.xr.isSessionSupported('immersive-vr')
      .then(supported=>{xrSupported=supported;}).catch(()=>{});
  }
  vrButton.addEventListener('click',async()=>{
    if (opening) return;
    if (xrSession) {await xrSession.end().catch(()=>{});return;}
    if (preview) {exitPreview();return;}
    if (!xrSupported) {void enterBrowserPreview();return;}
    opening=true;vrButton.disabled=true;
    try {
      const requestedRoom=document.body.dataset.station;
      const session=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['hand-tracking']});
      if (requestedRoom!==document.body.dataset.station) {await session.end();return;}
      xrSession=session;
      resetXRSeat();
      const onXRVisibility=()=>{
        if(session.visibilityState!=='visible'){hideFortune();modelHide.reset();}
        needsFrame=true;
      };
      session.addEventListener('visibilitychange',onXRVisibility);
      session.addEventListener('end',()=>{
        session.removeEventListener('visibilitychange',onXRVisibility);
        if (xrSession!==session) return;
        xrSession=null;chemistry.attachXR(null);exitPreview();scheduleLayout();
      },{once:true});
      setPreview(true);
      try {
        await renderer.xr.setSession(session);
        if (xrSession!==session) return;
        xrReferenceSpace=renderer.xr.getReferenceSpace();
        xrReferenceSpace?.addEventListener('reset',resetXRSeat);
        if (inClassroom()) {
          xrModelHide.attach(session);
          xrInk.attach(session);
          chemistry.attachXR(session);
          avatarMenu.attach(session,viewerSeat());
        } else {
          loungeXR.attach(session);
        }
      } catch(error) {
        await session.end().catch(()=>{});
        throw error;
      }
    } catch {
      xrSession=null;
      void enterBrowserPreview();
    } finally {opening=false;vrButton.disabled=false;}
  });

  function look(dx,dy) {
    yaw=THREE.MathUtils.euclideanModulo(yaw+dx+Math.PI,Math.PI*2)-Math.PI;
    pitch=THREE.MathUtils.clamp(pitch+dy,-1.28,1.28);
    pose();
  }
  function resetBook(){
    bookVisit++;
    previewFortunePage=false;
    hideFortune();
    flight.reset();
    star.reset();
    bookPage.hidden=true;
    document.body.removeAttribute('data-reading-book');
    focusPage=null;restoreBookFocus=false;
    needsFrame=true;
  }
  function summonBook(fromKeyboard=false,point=null){
    if(inClassroom()||bookActionPending||document.querySelector('dialog[open]'))return;
    focusPage=fromKeyboard===true?'create':null;
    restoreBookFocus=false;
    if(point)star.play(point,{reducedMotion:reduce.matches});
    document.body.setAttribute('data-reading-book','');
    flight.summon();
    needsFrame=true;
  }
  function returnBook(){
    previewFortunePage=false;
    hideFortune();
    restoreBookFocus=bookPage.contains(document.activeElement)||Boolean(focusPage);
    focusPage=null;bookPage.hidden=true;
    flight.dismiss();needsFrame=true;
  }
  async function usePage(action,point=null){
    const props=lounge.tableProps;
    if(!action||!flight.readable||props.pageBusy||bookActionPending||inClassroom())return;
    if(!props.pageActionPoint(action,starPoint))return;
    star.play(point||starPoint,{page:true,reducedMotion:reduce.matches});
    if(action==='return'){returnBook();return;}
    if(action==='next'||action==='previous'){
      if(bookPage.contains(document.activeElement))focusPage=action;
      bookPage.hidden=true;
      if(props.turnPage(action==='next'?1:-1))hideFortune();
      needsFrame=true;
      return;
    }
    const entry=get(entryActions[action]);
    if(!entry||entry.disabled)return;
    bookActionPending=true;
    const visit=bookVisit;
    try{
      if(!reduce.matches)await new Promise(resolve=>setTimeout(resolve,165));
      if(visit!==bookVisit||!flight.readable||inClassroom())return;
      // Existing room forms use native date, time and text inputs. Bring those
      // to the browser surface before opening them on immersive-only headsets.
      if(xrSession)await xrSession.end();
      else if(preview)exitPreview();
      resetBook();
      if(!inClassroom()&&!entry.disabled){
        entry.focus({preventScroll:true});
        entry.click();
      }
    }catch{
      status.textContent='Return to the lounge to continue with this page.';
    }finally{bookActionPending=false;}
  }
  function updateBookPage(){
    if(!flight.active){
      document.body.removeAttribute('data-reading-book');
      bookPage.hidden=true;
      if(restoreBookFocus)bookOpener?.focus({preventScroll:true});
      restoreBookFocus=false;
      return;
    }
    const props=lounge.tableProps;
    if(!flight.readable||props.pageBusy||xrSession){bookPage.hidden=true;return;}
    const width=container.clientWidth,height=container.clientHeight;
    props.book.updateWorldMatrix(true,false);
    pageTransform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(props.book.matrixWorld);
    if(!bookPage.hidden&&!focusPage&&props.currentPage===lastPageNumber&&width===lastPageWidth&&
        height===lastPageHeight&&pageTransform.equals(lastPageTransform))return;
    lastPageTransform.copy(pageTransform);
    lastPageNumber=props.currentPage;lastPageWidth=width;lastPageHeight=height;
    for(const button of bookButtons){
      const available=Boolean(props.pageActionPoint(button.dataset.page,pageCorner));
      if(button.hidden!==!available)button.hidden=!available;
      if(!available)continue;
      let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
      for(const [u,v] of pageCoordinates){
        lounge.tableProps.pageActionPoint(button.dataset.page,pageCorner,u,v).project(camera);
        const x=Math.round((1+pageCorner.x)*width*.5),y=Math.round((1-pageCorner.y)*height*.5);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      const rect=`${left},${top},${right},${bottom}`;
      if(button.dataset.rect!==rect){
        Object.assign(button.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
        button.dataset.rect=rect;
      }
    }
    const label=`Classroom book, page ${props.currentPage} of 3`;
    if(bookPage.getAttribute('aria-label')!==label)bookPage.setAttribute('aria-label',label);
    bookPage.hidden=false;
    if(focusPage){
      const target=bookButtons.find(b=>b.dataset.page===focusPage&&!b.hidden)||bookButtons.find(b=>!b.hidden);
      target?.focus({preventScroll:true});focusPage=null;
    }
  }
  function hideFortune(){
    fortuneKey.hidden=true;
    if(fortune.visible)fortune.setVisible(false);
    if(drag?.fortune)drag=null;
  }
  fortuneKey.addEventListener('click',()=>fortune.keyboard());
  function tapBook(event){
    const ray=rayAt(event),book=lounge.tableProps.book;
    if(flight.active){
      if(flight.readable){
        const action=lounge.tableProps.pageAction(ray,starPoint);
        if(action)void usePage(action,starPoint.clone());
      }
      return;
    }
    if(!ray.intersectObject(book,true).length&&!lounge.portraits.some(p=>ray.intersectObject(p.mesh).length))return;
    // Respect foreground furniture when selecting the book from across the room.
    const hit=ray.intersectObject(lounge.group,true).find(({object})=>{
      for(let node=object;node;node=node.parent)if(!node.visible)return false;
      return true;
    });
    for(let node=hit?.object;node;node=node.parent){
      if(node===book||node.userData.teacherId){bookOpener=null;summonBook(false,hit.point);return;}
    }
  }
  function bindLook(surface,immersiveOnly) {
    const target=immersiveOnly?surface:document;
    target.addEventListener('pointerdown',event=>{
      if (!surface.contains(event.target)||event.defaultPrevented||xrSession||drag||event.button!==0||preview!==immersiveOnly) return;
      if (event.target.closest('button,a,input,select,summary,dialog')) return;
      if ((surface===workspace&&!inClassroom())||(surface===lobby&&inClassroom())) return;
      if(fortune.visible){
        const ray=rayAt(event),hit=fortune.look(ray);
        if(hit&&fortune.press(event.pointerId,hit,ray)){
          drag={id:event.pointerId,fortune:true};
          surface.setPointerCapture(event.pointerId);
          event.preventDefault();return;
        }
      }
      if (immersiveOnly&&pointerInk.begin(event)) return;
      const model=immersiveOnly&&inClassroom()&&canRotate()?chemistry.hitTest(rayAt(event)):null;
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,
        startX:event.clientX,startY:event.clientY,canTapBook:!inClassroom(),model};
      surface.setPointerCapture(event.pointerId);
      surface.classList.add('is-looking');
    });
    surface.addEventListener('pointermove',event=>{
      if(drag?.fortune&&drag.id===event.pointerId){
        fortune.move(event.pointerId,rayAt(event));return;
      }
      if (immersiveOnly&&pointerInk.move(event)) return;
      if (drag?.id!==event.pointerId) return;
      if(drag.canTapBook){
        if(Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)return;
        drag.canTapBook=false;
      }
      if (drag.model) chemistry.rotate(drag.model,(event.clientX-drag.x)*.018,(event.clientY-drag.y)*.018);
      else if(!flight.active)look((event.clientX-drag.x)*.0043,(event.clientY-drag.y)*.0043);
      needsFrame=true;
      drag.x=event.clientX;drag.y=event.clientY;
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      surface.addEventListener(type,event=>{
        if(drag?.fortune&&drag.id===event.pointerId){
          if(type==='pointerup')fortune.move(event.pointerId,rayAt(event));
          fortune.release(event.pointerId,type!=='pointerup');
          drag=null;return;
        }
        if (immersiveOnly&&pointerInk.finish(event)) return;
        if (drag?.id!==event.pointerId) return;
        if(type==='pointerup'&&drag.canTapBook&&!inClassroom()&&!xrSession&&
          Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)<5)tapBook(event);
        if (drag.model) chemistry.finish(drag.model);
        drag=null;surface.classList.remove('is-looking');
      });
    }
  }
  function bindHidePointer(surface,immersiveOnly) {
    const source='pointer';
    let press=null;
    const available=event=>!xrSession&&preview===immersiveOnly&&inClassroom()&&hideTargets.length>0&&canRotate()&&
      !event.target.closest('button,a,input,select,textarea,summary,details,dialog,.tool-panel');
    surface.addEventListener('pointermove',event=>{
      if (press?.id===event.pointerId) {
        if (Math.hypot(event.clientX-press.x,event.clientY-press.y)>9) press.cancelled=true;
        return;
      }
      if (event.buttons) return;
      if (!available(event)) {modelHide.clear(source);return;}
      modelHide.hover(rayAt(event),source,camera);
    });
    surface.addEventListener('pointerdown',event=>{
      if (press||event.button!==0||!available(event)) return;
      if (modelHide.hover(rayAt(event),source,camera)!=='button') return;
      press={id:event.pointerId,x:event.clientX,y:event.clientY,cancelled:false};
      surface.setPointerCapture(event.pointerId);
      event.preventDefault();event.stopImmediatePropagation();
    },true);
    const release=event=>{
      if (press?.id!==event.pointerId) return;
      const confirmed=event.type==='pointerup'&&!press.cancelled&&available(event);
      press=null;
      if (confirmed) modelHide.activate(rayAt(event),source,camera);
      if (surface.hasPointerCapture(event.pointerId)) surface.releasePointerCapture(event.pointerId);
      event.stopImmediatePropagation();
      needsFrame=true;
    };
    for (const kind of ['pointerup','pointercancel','lostpointercapture']) surface.addEventListener(kind,release,true);
    surface.addEventListener('pointerleave',event=>{if(event.pointerType!=='touch')modelHide.clear(source);});
    surface.addEventListener('pointercancel',()=>modelHide.clear(source));
  }
  bindHidePointer(workspace,false);
  bindHidePointer(container,true);
  bindLook(workspace,false);
  bindLook(lobby,false);
  bindLook(container,true);
  document.addEventListener('keydown',event=>{
    if (xrSession||event.defaultPrevented||document.querySelector('dialog[open]')) return;
    if(flight.active){
      if(event.key==='Escape'&&!bookActionPending){event.preventDefault();returnBook();}
      if(event.key==='ArrowLeft'||event.key==='ArrowRight'){
        event.preventDefault();void usePage(event.key==='ArrowRight'?'next':'previous');
      }
      return;
    }
    if (event.key==='Escape'&&loungeView) {centerView();return;}
    if (event.key==='Escape'&&preview) {exitPreview();return;}
    if (event.target.closest?.('input,select,textarea,[contenteditable]')) return;
    const directions={ArrowLeft:[.065,0],ArrowRight:[-.065,0],ArrowUp:[0,.065],ArrowDown:[0,-.065]};
    const movement=directions[event.key];
    if (!movement) return;
    event.preventDefault();look(...movement);
  });
  document.addEventListener('fullscreenchange',()=>{
    if (ownFullscreen&&!document.fullscreenElement) exitPreview();
    scheduleLayout();
  });
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&!xrSession)hideFortune();
    lastFrame=null;needsFrame=true;
  });
  window.addEventListener('pagehide',hideFortune);
  reduce.addEventListener('change',()=>{needsFrame=true;});
  workspace.addEventListener('room-molecule-change',event=>{
    cabin.setModel(event.detail);refreshHideTargets();needsFrame=true;
  });
  workspace.addEventListener('room-board-chemistry',event=>{
    chemistry.setModels(event.detail);refreshHideTargets();needsFrame=true;
  });
  workspace.addEventListener('room-presence',event=>{
    const {role,seat=role,peers=[]}=event.detail;
    if (roomRole!==role || roomSeat!==seat) {
      modelHide.reset();
      roomRole=role;
      roomSeat=seat;
      if (xrSession) resetXRSeat();
      syncLocalBody();
      pose(); scheduleLayout();
    }
    seating.show(roomSeat,peers);
    needsFrame=true;
  });
  workspace.addEventListener('room-local-avatar',()=>{
    describePreview();
    prepareAvatar();
    syncLocalBody();
    lastHead=null;
    if (!xrSession) pose();
  });
  new MutationObserver(()=>{
    modelHide.reset();
    if (xrSession) void xrSession.end().catch(()=>{});
    if (preview) exitPreview();
    prepareAvatar();
    syncLocalBody();
    reflection.setActive(!inClassroom());
    centerView();scheduleLayout();
  }).observe(document.body,{attributes:true,attributeFilter:['data-station']});
  const observer=new ResizeObserver(scheduleLayout);
  observer.observe(container);observer.observe(board);
  layout();prepareAvatar();
  const arrivalView=location.hash.slice(1);
  if(!inClassroom()&&['fireside','hearth-window'].includes(arrivalView))setLoungeView(arrivalView);
  const pendingBook=!bookPage.hidden;
  bookReader={portrait(id,event){
    const mesh=lounge.portraits.find(p=>p.id===id)?.mesh;
    const point=mesh&&(event.detail?rayAt(event).intersectObject(mesh)[0]?.point:null);
    summonBook(event.detail===0,point||mesh?.getWorldPosition(starPoint));
  },choose(action,event){
    if(event.detail){
      if(lounge.tableProps.pageAction(rayAt(event),starPoint)!==action)return;
      void usePage(action,starPoint.clone());
    }else void usePage(action);
  }};
  if(pendingBook){bookPage.hidden=true;summonBook(true);}
  if(arrivalView==='fortune'&&!inClassroom()){
    summonBook();previewFortunePage=true;
  }
  stationView.boardPoint=(event,clamp=false)=>cabin.boardPoint(rayAt(event).ray,clamp);
  stationView.hitModel=event=>cabin.hitModel(rayAt(event));
  stationView.boardChemHit=event=>chemistry.hitTest(rayAt(event));
  stationView.boardChemRotate=(key,dx,dy)=>{chemistry.rotate(key,dx,dy);needsFrame=true;};
  stationView.boardChemFinish=key=>chemistry.finish(key);
  stationView.boardChemApplyPose=(key,rotation)=>{chemistry.applyPose(key,rotation);needsFrame=true;};
  stationView.cancelInk=()=>{xrInk.cancel();pointerInk.clear();};
  stationView.setPointer=state=>{cabin.setPointer(state);needsFrame=true;};
  stationView.ready=true;
  document.body.dataset.stationRendered='true';
  workspace.dispatchEvent(new Event('station-ready'));

  renderer.setAnimationLoop((time,xrFrame)=>{
    const immersive=renderer.xr.isPresenting;
    if (document.hidden&&!immersive) return;
    const refSpace=immersive&&xrFrame?renderer.xr.getReferenceSpace():null;
    if (refSpace && xrAlign) {
      const viewer=xrFrame.getViewerPose(refSpace);
      if (viewer) {
        const {position,orientation}=viewer.transform;
        headQuaternion.set(orientation.x,orientation.y,orientation.z,orientation.w);
        headDirection.set(0,0,-1).applyQuaternion(headQuaternion);
        const view=viewerSeat();
        const [x,y,z]=view.position;
        xrEyeAnchor=new THREE.Vector3(x,y,z);
        rig.rotation.y=Math.atan2(headDirection.x,-headDirection.z)+view.yaw;
        rig.position.set(position.x,position.y,position.z).applyAxisAngle(xrUp,rig.rotation.y).negate();
        rig.position.x+=x; rig.position.y+=y; rig.position.z+=z;
        rig.updateMatrixWorld(true);
        xrAlign=false;
      }
    }
    const since=lastFrame===null?34:time-lastFrame;
    if (!immersive&&!needsFrame&&since<32) return;
    if (!immersive&&reduce.matches&&!preview&&!inClassroom()&&!needsFrame&&!star.active&&!fortune.visible&&
        (!flight.active||flight.readable)) return;
    lastFrame=time;needsFrame=false;
    const elapsed=Math.max(0,Math.min(since/1000,.05));
    sky.update(reduce.matches?0:elapsed);
    if (inClassroom()) {
      cabin.update(time,elapsed,preview);
      if (refSpace&&!xrAlign) {
        const walk=movement.update(xrFrame,refSpace,elapsed,{blocked:xrInk.writing||chemistry.grabbing});
        if (walk?.standing) {
          xrWalking=true;
          localBody.setStandingPose({...walk,y:(localSeat()?.y??roomFloor-FURNITURE_INSET)+FURNITURE_INSET});
        } else if (walk && xrWalking) {
          xrWalking=false;
          syncLocalBody();
        }
        xrModelHide.update(xrFrame,refSpace,renderer.xr.getCamera());
        xrInk.update(xrFrame,refSpace,elapsed);
      }
      if (usesAvatarView()) localBody.update(time/1000,{
        frame:refSpace&&!xrAlign?xrFrame:null,
        referenceSpace:refSpace,
        rig,
        dt:elapsed,
      });
      if (refSpace&&!xrAlign) {
        chemistry.updateXR(xrFrame,refSpace);
        avatarMenu.update(xrFrame,refSpace);
        const seat=seatPose(roomSeat);
        if (!seat) lastHead=null;
        else if (time-lastHeadAt>=125) {
          const viewer=xrFrame.getViewerPose(refSpace);
          if (viewer) {
            const q=viewer.transform.orientation;
            headQuaternion.set(q.x,q.y,q.z,q.w);
            headDirection.set(0,0,-1).applyQuaternion(headQuaternion).applyAxisAngle(xrUp,rig.rotation.y-seat.yaw);
            const headYaw=THREE.MathUtils.clamp(Math.atan2(-headDirection.x,-headDirection.z),-.90,.90);
            const headPitch=THREE.MathUtils.clamp(-Math.asin(THREE.MathUtils.clamp(headDirection.y,-1,1)),-.55,.55);
            if (!lastHead || Math.hypot(headYaw-lastHead.headYaw,headPitch-lastHead.headPitch)>.025) {
              lastHead={headYaw,headPitch};lastHeadAt=time;
              workspace.dispatchEvent(new CustomEvent('room-avatar-head',{detail:lastHead}));
            }
          }
        }
      }
      seating.update(time/1000,elapsed,reduce.matches);
      chemistry.update(time/1000,elapsed);
    } else {
      lounge.update(time,elapsed,reduce.matches);
      star.update(elapsed);
      if (refSpace&&!xrAlign) loungeXR.update(xrFrame,refSpace,elapsed);
      const viewer=refSpace&&xrFrame.getViewerPose(refSpace);
      if(viewer){
        const {position,orientation}=viewer.transform;
        mirrorViewer.set(position.x,position.y,position.z).applyMatrix4(rig.matrixWorld);
        headQuaternion.set(orientation.x,orientation.y,orientation.z,orientation.w);
        mirrorDirection.set(0,0,-1).applyQuaternion(headQuaternion).transformDirection(rig.matrixWorld);
      }else{
        camera.getWorldPosition(mirrorViewer);
        camera.getWorldDirection(mirrorDirection);
      }
      if(flight.active){
        bookInput.viewerPosition.copy(mirrorViewer);
        if(viewer)bookInput.viewerQuaternion.copy(rig.quaternion).multiply(headQuaternion);
        else camera.getWorldQuaternion(bookInput.viewerQuaternion);
        const hand=viewer&&loungeXR.getBookHand(handPosition,handQuaternion);
        bookInput.handPosition=hand?handPosition:null;
        bookInput.handQuaternion=hand?handQuaternion:null;
        bookInput.fov=camera.fov;bookInput.aspect=camera.aspect;
        bookInput.reducedMotion=reduce.matches;bookInput.immersive=immersive;
        bookInput.appearance=avatarPreference.current;
        bookInput.filmOnPage=fortune.visible&&(fortune.phase==='playing'||fortune.phase==='loading');
        flight.update(elapsed,bookInput);
        if(previewFortunePage&&flight.readable){
          previewFortunePage=false;lounge.tableProps.turnPage(1);
        }
        const visibleToReader=!xrSession?.visibilityState||xrSession.visibilityState==='visible';
        fortune.setVisible(visibleToReader&&flight.readable&&lounge.tableProps.currentPage===2);
        if(fortune.visible){
          fortune.update(elapsed,bookInput);
          const label=fortune.keyLabel();
          fortuneKey.hidden=Boolean(xrSession)||(!label&&document.activeElement!==fortuneKey);
          const disabled=label&&fortune.canActivate?'false':'true';
          if(fortuneKey.getAttribute('aria-disabled')!==disabled)fortuneKey.setAttribute('aria-disabled',disabled);
          if(label&&fortuneKey.textContent!==label)fortuneKey.textContent=label;
        }
        updateBookPage();
      }
      lounge.group.worldToLocal(mirrorViewer);
      const lookYaw=Math.atan2(-mirrorDirection.x,-mirrorDirection.z);
      reflection.update(time/1000,{localViewer:mirrorViewer,lookYaw,reducedMotion:reduce.matches});
    }
    renderer.render(scene,camera);
  });
}
