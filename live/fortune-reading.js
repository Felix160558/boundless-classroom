import {bindFortuneFilm} from './fortune-film-edges.js?v=stone-folio-107';
import {createFortunePlayback} from './fortune-media.js?v=folio-ready-105';
import {prepareNextFortune,takePreparedDraw} from './fortune-preload.js?v=folio-ready-105';
import {createFortuneSpread} from './fortune-spread.js?v=folio-ready-105';
import {createFortuneSound} from './fortune-sound.js?v=fortune-sound-94';

const riseDuration=.66,landingDuration=1.04,fullTurn=2*Math.PI;

// Integrate the needle's speed: a short pickup at the fingertip, a
// free-running middle, then a long coast with zero speed at the bearing.
function integratedSmoothstep(u){return u*u*u*(1-.5*u);}
function needleProgress(t){
  const pickup=.10,brake=.32;
  const total=(brake+1-pickup)/2;
  if(t<pickup)return pickup*integratedSmoothstep(t/pickup)/total;
  if(t<=brake)return (t-pickup/2)/total;
  const u=(t-brake)/(1-brake);
  return (brake-pickup/2+(1-brake)*(u-integratedSmoothstep(u)))/total;
}

// This reader belongs to the lounge visit. Closing the book, turning a page
// or changing input mode hides it without rolling another card.
export function createFortuneReading(THREE,props,requestFrame) {
  const sound=createFortuneSound();
  let art=null,player=null,filmTexture=null,visible=false,phase='cover';
  let pending=null,saved=null,face=null,held=null;
  let preparing=null,compassLoadFailed=false;
  let angle=0,age=0;
  const state={phase,angle,outcome:null,riseProgress:0,spinProgress:0,landingProgress:0,
    reducedMotion:false,aspect:1,fov:55,immersive:false,viewerPosition:null,viewerQuaternion:null,
    preparingCompass:false,compassLoadFailed:false,holdFinalFrame:false,mediaProgress:null,mediaWaiting:false};
  const point=new THREE.Vector3(),unit=new THREE.Vector3(1,1,1);
  const grip=new THREE.Matrix4(),relative=new THREE.Matrix4(),desired=new THREE.Matrix4();
  const cardStart=new THREE.Vector3(),cardAt=new THREE.Vector3();
  const desktopPose=new THREE.Quaternion(),desktopRotation=new THREE.Euler(0,0,0,'YXZ');
  const loader=new THREE.TextureLoader();
  const trail=Array.from({length:24},()=>({at:0,p:new THREE.Vector3()}));
  const motionPoint=new THREE.Vector3(),throwVelocity=new THREE.Vector3(),recentDelta=new THREE.Vector3();
  const cameraBasis=new THREE.Quaternion(),inverseBasis=new THREE.Quaternion();
  let trailSize=0,nextSample=0,lastMovement=0;

  // Record the input point, never the interpolated card. A distant selection
  // can travel from the paper into a completely stationary hand.
  function sampleCardMotion(gesture,ray,trackingPosition,now){
    if(gesture.desktop){
      motionPoint.copy(ray.ray.direction).multiplyScalar(gesture.distance);
      gesture.lastDirection.copy(ray.ray.direction);
      if(ray.camera){
        ray.camera.getWorldQuaternion(cameraBasis);
        motionPoint.applyQuaternion(inverseBasis.copy(cameraBasis).invert());
      }else cameraBasis.identity();
    }else{
      if(!trackingPosition){trailSize=0;return;}
      motionPoint.copy(trackingPosition);
    }
    const prior=trail[(nextSample+trail.length-1)%trail.length];
    if(trailSize){
      const elapsed=now-prior.at,distance=motionPoint.distanceTo(prior.p);
      // Never infer a flick across tracking gaps, a teleport or one bad pose.
      if(elapsed<0||elapsed>110||(distance>.068&&distance>Math.max(1,elapsed)*.009)){
        trailSize=0;lastMovement=0;
      }else{
        if(distance>.0015)lastMovement=now;
        // Events and the frame loop sometimes sample the same pose together.
        // Keep the first timestamp so consecutive high-rate input can accumulate.
        if(elapsed<4)return;
      }
    }
    const slot=trail[nextSample];
    slot.at=now;slot.p.copy(motionPoint);
    nextSample=(nextSample+1)%trail.length;
    trailSize=Math.min(trailSize+1,trail.length);
  }
  function releaseVelocity(gesture,now){
    if(trailSize<3||now-lastMovement>58)return null;
    const latest=trail[(nextSample+trail.length-1)%trail.length];
    if(now-latest.at>62)return null;
    let first=latest,tail=latest,path=0;
    for(let i=2;i<=trailSize;i++){
      const sample=trail[(nextSample+trail.length-i)%trail.length];
      if(latest.at-sample.at>106)break;
      path+=first.p.distanceTo(sample.p);first=sample;
      if(latest.at-tail.at<36)tail=sample;
    }
    const elapsed=(now-first.at)*.001;
    if(elapsed<.026||tail===latest)return null;
    throwVelocity.subVectors(latest.p,first.p);
    const distance=throwVelocity.length(),speed=distance/elapsed;
    if(distance<(gesture.desktop?.040:.054)||speed<(gesture.desktop?.58:.81)||distance<path*.66)return null;
    // Someone returning their wrist, or stopping it before letting go, is
    // placing the card. Its earlier forward movement must not launch it.
    recentDelta.subVectors(latest.p,tail.p);
    const recentTime=Math.max(.012,(now-tail.at)*.001);
    if(recentDelta.dot(throwVelocity)<distance*recentTime*speed*.32)return null;
    if(gesture.desktop){
      throwVelocity.applyQuaternion(cameraBasis);
      throwVelocity.addScaledVector(gesture.lastDirection,distance*.32);
    }
    return throwVelocity.setLength(Math.min(3.8,speed));
  }
  function change(next){
    phase=next;age=0;requestFrame();
  }
  function clearFilm(){
    art.setVideo(null,.5);
    filmTexture?.dispose();filmTexture=null;
    player.clear();
  }
  function landCard(){
    if(!pending?.ended||!pending.face)return;
    const oldFace=face,round=pending;
    face=round.face;saved=round.result;pending=null;
    art.setCard(face);oldFace?.dispose();
    clearFilm();round.ticket.release();
    change(visible?'revealing':'result');
    prepareNextFortune();
  }
  function fetchFace(round){
    if(!round.cardSource||round.fetching||round.face)return;
    round.fetching=true;round.faceError=false;
    loader.load(round.cardSource,texture=>{
      if(pending!==round){texture.dispose();return;}
      texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
      round.face=texture;round.fetching=false;
      landCard();
    },undefined,()=>{
      if(pending!==round)return;
      round.fetching=false;round.faceError=true;
      if(round.ended)change('error');
    });
  }
  function startFilm(){
    if(!pending||!visible||pending.ended)return;
    sound.quiet();
    pending.waiting=true;
    if(!pending.movieReady)pending.transferWait=true;
    // Keep the last decoded frame on the paper when returning to a running film.
    change(pending.shown?'playing':'loading');
    if(pending.movieReady)void player.play();
  }
  function ensure(){
    if(art)return;
    art=createFortuneSpread(THREE,props,()=>sound.land());
    player=createFortunePlayback({
      onPlaying(result){
        if(!visible||result!==pending?.result)return;
        pending.shown=true;pending.waiting=false;
        if(phase!=='playing')change('playing');
      },
      onBuffering(result){
        if(visible&&result===pending?.result){pending.waiting=true;requestFrame();}
      },
      onEnded(result){
        if(result!==pending?.result)return;
        pending.ended=true;
        if(pending.face)landCard();
        else change(pending.faceError?'error':'loading');
      },
      onBlocked(result){if(visible&&result===pending?.result)change('blocked');},
      onError(result){if(visible&&result===pending?.result)change('error');},
    });
  }
  function spin(speed){
    if(!visible||phase!=='ready'||pending)return;
    const ticket=takePreparedDraw(),result=ticket.result;
    const direction=Math.sign(speed)||1;
    const strength=THREE.MathUtils.clamp((Math.abs(speed)-2)/9,0,1);
    const turns=4+Math.round(strength*2);
    // A uniform offset gives every bearing equal weight from any grab angle.
    // It is independent of the card draw and is sampled only once on release.
    const bearingOffset=Math.random()*fullTurn;
    const travel=direction*(turns*fullTurn+bearingOffset);
    const shortTravel=direction*(bearingOffset>Math.PI?bearingOffset-fullTurn:bearingOffset);
    const motion={from:angle,travel,shortTravel,duration:2.35+.29*strength,reduced:state.reducedMotion};
    const round={ticket,result,motion,face:null,fetching:false,faceError:false,ended:false,omenPlayed:false,
      movieReady:false,cardSource:null,waiting:false,shown:false,transferWait:false};
    pending=round;
    change('spinning');
    sound.flick(Math.abs(speed));
    function attachMovie(url){
      if(pending!==round||round.movieReady)return;
      round.movieReady=true;
      player.prepare(result,url);
      filmTexture=new THREE.VideoTexture(player.video);
      filmTexture.colorSpace=THREE.SRGBColorSpace;
      bindFortuneFilm(filmTexture,result);
      art.setVideo(filmTexture,result.aspect);
      if(!visible)return;
      if(phase==='loading')void player.play();
      else if(phase==='spinning')void player.prime();
    }
    function attachCard(url){
      if(pending!==round)return;
      round.cardSource=url;fetchFace(round);
    }
    // A warm movie is primed inside the releasing gesture. When early, join
    // the exact same transfer: no second fetch and no new outcome.
    const playable=ticket.readyMovie||ticket.readyPlayback;
    if(playable)attachMovie(playable);
    else void ticket.playback.then(attachMovie,()=>attachMovie(result.movieUrl));
    if(ticket.readyCard)attachCard(ticket.readyCard);
    else void ticket.card.then(attachCard,()=>attachCard(result.cardUrl));
  }
  function retry(){
    if(!pending)return;
    if(pending.ended){pending.cardSource=pending.result.cardUrl;change('loading');fetchFace(pending);}
    else startFilm();
  }
  function setVisible(on){
    if(on===visible)return;
    visible=on;
    if(on){
      ensure();
      art.setVisible(true);
      if(pending){
        if(phase==='loading'||phase==='playing')startFilm();
      }else{
        prepareNextFortune();
        change(saved?'result':'cover');
      }
    }else{
      preparing=null;compassLoadFailed=false;
      if(held)release(held.owner,true);
      sound.suspend();
      player.suspend();
      art.setVisible(false);
    }
    requestFrame();
  }
  function look(ray,tip=null){
    return visible?art.pick(ray,tip):null;
  }
  function raiseCompass(){
    if(phase!=='cover'&&phase!=='result')return false;
    sound.unlock();
    if(preparing)return true;
    const attempt={};preparing=attempt;compassLoadFailed=false;
    requestFrame();
    const complete=ready=>{
      if(preparing!==attempt)return;
      preparing=null;
      if(ready){angle=0;change('rising');sound.lift();}
      else{compassLoadFailed=true;requestFrame();}
    };
    art.prepareCompass().then(complete,()=>complete(false));
    return true;
  }
  function press(owner,hit,ray,handPosition=null,handRotation=null,motionPosition=null){
    if(!visible||!hit||held)return false;
    if(hit.kind==='redraw')return raiseCompass();
    if(hit.kind==='resume'&&(phase==='error'||phase==='blocked')){
      sound.unlock();retry();return true;
    }
    if(hit.kind==='needle'&&phase==='ready'){
      const at=Number.isFinite(hit.angle)?hit.angle:art.angleAt(ray,handPosition);
      if(!Number.isFinite(at))return false;
      sound.unlock();
      held={owner,kind:'needle',direct:Boolean(hit.near),last:at,travel:0,from:angle,
        movedAt:performance.now(),velocity:0};
      return true;
    }
    if(hit.kind==='card'&&phase==='result'){
      sound.unlock();
      art.cardMatrix(desired);cardStart.setFromMatrixPosition(desired);
      const distance=hit.point.distanceTo(ray.ray.origin);
      const position=handPosition||ray.ray.at(distance,point);
      const rotation=handRotation||desktopPose.identity();
      grip.compose(position,rotation,unit);
      relative.copy(grip).invert().multiply(desired);
      // A selection at a distance brings the card to the grip. A near grab
      // preserves the exact spot on the paper where the fingers closed.
      cardAt.setFromMatrixPosition(relative);
      if(cardAt.length()>.125)relative.setPosition(cardAt.setLength(.055));
      held={owner,kind:'card',distance:distance*.78,time:performance.now(),
        startDirection:ray.ray.direction.clone(),lastDirection:ray.ray.direction.clone(),desktop:!handRotation};
      trailSize=0;nextSample=0;lastMovement=0;
      sampleCardMotion(held,ray,motionPosition||handPosition,held.time);
      art.holdCard(desired);requestFrame();return true;
    }
    return false;
  }
  function move(owner,ray,handPosition=null,handRotation=null,motionPosition=null){
    if(!held||held.owner!==owner||!visible)return;
    if(held.kind==='needle'){
      // Once grabbed by ray, stay on that ray even if the wrist passes close to the dial.
      const at=art.angleAt(ray,held.direct?handPosition:null);
      if(!Number.isFinite(at))return;
      const delta=Math.atan2(Math.sin(at-held.last),Math.cos(at-held.last));
      if(Math.abs(delta)>.001){
        const now=performance.now(),interval=Math.max(.008,(now-held.movedAt)/1000);
        held.velocity=THREE.MathUtils.lerp(held.velocity,delta/interval,1-Math.exp(-interval/.035));
        held.movedAt=now;
      }
      angle+=delta;held.last=at;held.travel+=delta;
    }else{
      let position=handPosition,rotation=handRotation;
      if(held.desktop){
        position=ray.ray.at(held.distance,point);
        const dx=ray.ray.direction.x-held.startDirection.x,dy=ray.ray.direction.y-held.startDirection.y;
        rotation=desktopPose.setFromEuler(desktopRotation.set(-dy*2.6,dx*3.4,0));
      }
      if(!position||!rotation)return;
      const now=performance.now();
      sampleCardMotion(held,ray,motionPosition||handPosition,now);
      desired.compose(position,rotation,unit).multiply(relative);
      cardAt.setFromMatrixPosition(desired).lerp(cardStart,1-THREE.MathUtils.smoothstep((now-held.time)/1000,0,.18));
      desired.setPosition(cardAt);
      art.holdCard(desired);
    }
    requestFrame();
  }
  function release(owner,cancel=false){
    if(!held||held.owner!==owner)return;
    const gesture=held;held=null;
    if(gesture.kind==='card'){
      const velocity=!cancel&&visible&&releaseVelocity(gesture,performance.now());
      if(velocity&&art.throwCard(velocity)){
        // The flying card now owns the exact texture it was carrying. A new
        // roll may replace the visible page while that texture is in flight.
        face=null;saved=null;change('cover');
      }else art.releaseCard();
      trailSize=0;
    }else if(!cancel&&Math.abs(gesture.travel)>=.20){
      const moving=performance.now()-gesture.movedAt<160;
      const velocity=moving&&Math.abs(gesture.velocity)>.45?gesture.velocity:Math.sign(gesture.travel)*2;
      spin(Math.sign(velocity)*THREE.MathUtils.clamp(Math.abs(velocity),2,11));
    }else angle=gesture.from;
    requestFrame();
  }
  function update(dt,view){
    if(!visible)return;
    age+=dt;
    const riseTime=view.reducedMotion ? .08 : riseDuration;
    const landingTime=view.reducedMotion ? .10 : landingDuration;
    let spinProgress=0;
    if(phase==='rising'&&age>=riseTime)change('ready');
    if(phase==='spinning'){
      const motion=pending.motion;
      const coastTime=motion.reduced ? .34 : motion.duration;
      const settleTime=motion.reduced ? .12 : .31;
      const t=Math.min(age/coastTime,1);
      const travel=motion.reduced?motion.shortTravel:motion.travel;
      angle=motion.from+travel*(motion.reduced?THREE.MathUtils.smoothstep(t,0,1):needleProgress(t));
      spinProgress=Math.min(age/(coastTime+settleTime),1);
      if(spinProgress>=.60&&!pending.omenPlayed){
        pending.omenPlayed=true;
        sound.omen(pending.result.id,Math.max(0,coastTime+settleTime-age-.025));
      }
      if(spinProgress>=1)startFilm();
    }else if(phase==='revealing'&&(view.reducedMotion||age>=landingTime)){
      change('result');sound.land();
    }
    state.phase=phase;state.angle=angle;state.outcome=pending?.result.id??null;
    state.holdFinalFrame=Boolean(pending?.ended);
    state.mediaWaiting=Boolean(pending&&(phase==='loading'||(phase==='playing'&&pending.waiting)));
    state.mediaProgress=null;
    if(state.mediaWaiting){
      if(pending.ended){
        // The last frame stays visible while the print finishes decoding.
        // DOM image decoding exposes no byte count once a source is attached.
        if(!pending.cardSource)state.mediaProgress=pending.ticket.progress();
      }
      else if(pending.transferWait&&!pending.shown){
        // If the reader arrived early, the bar spans download and decoder warmup.
        // Once the film starts, a later stall shows just the playable buffer.
        state.mediaProgress=pending.movieReady ? .9+.1*player.bufferProgress() : .9*pending.ticket.progress();
      }else state.mediaProgress=player.bufferProgress();
    }
    state.preparingCompass=Boolean(preparing);state.compassLoadFailed=compassLoadFailed;
    state.spinProgress=phase==='spinning'?spinProgress:0;
    state.riseProgress=phase==='rising'?Math.min(1,age/riseTime):0;
    state.landingProgress=phase==='revealing'?Math.min(1,age/landingTime):0;
    state.reducedMotion=view.reducedMotion;state.aspect=view.aspect;state.fov=view.fov;
    state.immersive=view.immersive;state.viewerPosition=view.viewerPosition;state.viewerQuaternion=view.viewerQuaternion;
    art.update(dt,state);
  }
  function keyboard(){
    if(!visible||held)return;
    if(phase==='ready'){sound.unlock();spin(5);}
    else if(phase==='cover'||phase==='result')raiseCompass();
    else if(phase==='blocked'||phase==='error'){sound.unlock();retry();}
  }
  function keyLabel(){
    if(!visible)return '';
    if(preparing)return '';
    if(compassLoadFailed)return 'Retry compass';
    switch(phase){
      case 'cover':return 'Raise the compass from the star eye';
      case 'ready':return 'Turn the compass needle to draw';
      case 'result':return 'Raise the compass to draw again';
      case 'blocked':return 'Play film';
      case 'error':return 'Retry this draw';
      default:return '';
    }
  }
  return {setVisible,look,press,move,release,update,keyboard,keyLabel,
    get canActivate(){return !preparing;},
    get visible(){return visible;},get phase(){return phase;},owns:owner=>Boolean(held&&held.owner===owner)};
}
