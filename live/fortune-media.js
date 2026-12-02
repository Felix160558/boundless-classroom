// The original Fortune Draw eight-tier table and variant rolls. The fifteen
// paired assets keep the exact Chinese print and full reveal from the web edition.
const tiers=[
  ['super','鸿运齐天',2],['great','大吉',10],['good','中吉',16],['bloom','小吉',25],
  ['wind','平',30],['caution','小凶',12],['slow','中凶',4],['rest','大凶',1],
];
const cautionCards=['nifeng','weideng','weidu','chixin','weijie'];
const titles={
  super:'云巅',tongming:'通明',luming:'鹿鸣',good:'游光',bloom:'初绽',wind:'风歇',
  nifeng:'逆风',weideng:'微灯',weidu:'未渡',chixin:'迟信',weijie:'未解',
  houyu:'候雨',yunchui:'云垂',weihen:'微痕',rest:'蚀日',
};
const mediaRoot=new URL('./fortune-media/',import.meta.url);
const sample=new Uint8Array(1);
function randomByte(){
  return globalThis.crypto?.getRandomValues ? crypto.getRandomValues(sample)[0] : Math.floor(Math.random()*256);
}
function percentile(nextByte){
  let value;
  do {value=nextByte();} while(value>=200);
  return value%100;
}
// Restore an already sampled outcome, without consuming any randomness.
// All URLs still point to the corresponding original print and film.
const variantTiers={tongming:'great',luming:'great',houyu:'slow',yunchui:'slow',weihen:'slow'};
for(const id of cautionCards)variantTiers[id]='caution';
export function restoreFortune(id){
  if(typeof id!=='string'||!Object.hasOwn(titles,id))return null;
  const tier=variantTiers[id]||id,label=tiers.find(entry=>entry[0]===tier)[1];
  return {id,tier,name:label+' · '+titles[id],aspect:.5,
    cardUrl:new URL(id+'.png',mediaRoot).href,movieUrl:new URL(id+'.mp4',mediaRoot).href};
}
export function drawFortune(nextByte=randomByte){
  let roll=percentile(nextByte);
  for(const [tier,,weight] of tiers){
    if(roll>=weight){roll-=weight;continue;}
    let id=tier;
    if(tier==='great')id=percentile(nextByte)<6?'luming':'tongming';
    if(tier==='caution')id=cautionCards[Math.floor(percentile(nextByte)/20)];
    if(tier==='slow'){
      const variant=percentile(nextByte);
      id=variant<2?'yunchui':variant<4?'weihen':'houyu';
    }
    return restoreFortune(id);
  }
  throw new RangeError('Fortune tier weights must sum to 100.');
}

// One inline element feeds the same VideoTexture in the browser and both XR eyes.
// It has no src before a draw. Keeping it attached also lets WebKit process the
// video if a delayed reveal needs to be primed by the original pointer release.
export function createFortunePlayback({onPlaying,onEnded,onBlocked,onError,onBuffering}={}){
  const video=document.createElement('video');
  video.playsInline=true;video.setAttribute('webkit-playsinline','');
  video.muted=true;video.defaultMuted=true;video.loop=false;
  video.preload='none';video.disablePictureInPicture=true;
  video.tabIndex=-1;video.setAttribute('aria-hidden','true');
  video.style.cssText='position:fixed;bottom:0;left:0;width:1px;height:1px;pointer-events:none;opacity:0.001';
  document.body.append(video);

  let result=null,source='',attempt=0,phase='idle',retryAt=0,disposed=false;
  const running=()=>phase==='starting'||phase==='playing'||phase==='waiting';
  const current=()=>result!==null&&video.currentSrc===source;

  function reportFailure(error){
    if(!running())return;
    if(error?.name==='NotAllowedError'){
      phase='blocked';
      onBlocked?.(result,error);
    }else{
      phase='error';
      retryAt=Number.isFinite(video.currentTime)?video.currentTime:0;
      onError?.(result,error);
    }
  }
  function playing(){
    if(!current()||!running()||phase==='playing'||video.paused||video.ended)return;
    phase='playing';onPlaying?.(result);
  }
  function buffering(){
    if(!current()||!running()||phase==='waiting'||video.ended||video.paused)return;
    phase='waiting';onBuffering?.(result);
  }
  function ended(){
    if(!current()||!running()||!video.ended)return;
    phase='ended';onEnded?.(result);
  }
  function failed(){
    // Some browsers leave currentSrc empty on early HTTP or decoder failure.
    if(result&&video.error&&(current()||video.getAttribute('src')===source))reportFailure(video.error);
  }
  function restoreTime(){
    if(!current()||retryAt<=0)return;
    const position=retryAt;retryAt=0;
    if(Number.isFinite(video.duration)&&position<video.duration)video.currentTime=position;
  }
  const listeners={playing,waiting:buffering,ended,error:failed,loadedmetadata:restoreTime};
  for(const [event,listener] of Object.entries(listeners))video.addEventListener(event,listener);

  function prepare(next,url=next.movieUrl){
    if(disposed||(next===result&&source===url))return;
    attempt++;phase='ready';result=next;source=url;retryAt=0;
    video.pause();
    video.preload='auto';video.src=source;video.load();
  }
  function bufferProgress(){
    if(!current()||!Number.isFinite(video.currentTime))return 0;
    const at=video.currentTime;
    const needed=Number.isFinite(video.duration)?Math.min(1,Math.max(.01,video.duration-at)):1;
    const buffered=video.buffered;
    for(let i=0;i<buffered.length;i++){
      if(buffered.start(i)<=at+.02&&at<buffered.end(i)){
        return Math.min(1,(buffered.end(i)-at)/needed);
      }
    }
    return 0;
  }
  async function prime(){
    if(disposed||!result||phase!=='ready')return false;
    const token=++attempt;
    phase='priming';
    try{
      // Invoke play before any await. All original reveal clips are silent.
      await video.play();
      if(token!==attempt)return false;
      video.pause();
      if(video.currentTime>0)video.currentTime=0;
      phase='ready';return true;
    }catch{
      if(token===attempt)phase='ready';
      return false;
    }
  }
  async function play(){
    if(disposed||!result||phase==='ended')return false;
    if(phase==='playing')return true;
    const token=++attempt;
    if(video.error){
      if(source!==result.movieUrl){source=result.movieUrl;video.src=source;}
      video.load();
    }
    phase='starting';
    try{
      await video.play();
      if(token!==attempt)return false;
      // On a fast cached file the priming request may already have emitted
      // 'playing'. Its pending promise then transfers to the visible reveal.
      playing();
      return true;
    }catch(error){
      if(token===attempt)reportFailure(error);
      return false;
    }
  }
  function suspend(){
    if(!result||phase==='ended'||disposed)return;
    if(current()&&running()&&video.ended){ended();return;}
    attempt++;phase='suspended';video.pause();
  }
  function clear(){
    attempt++;phase='idle';result=null;source='';retryAt=0;
    video.pause();video.preload='none';
    if(video.hasAttribute('src')){video.removeAttribute('src');video.load();}
  }
  function dispose(){
    if(disposed)return;
    disposed=true;
    for(const [event,listener] of Object.entries(listeners))video.removeEventListener(event,listener);
    clear();video.remove();
  }
  return {video,prepare,prime,play,resume:play,suspend,clear,dispose,bufferProgress};
}
