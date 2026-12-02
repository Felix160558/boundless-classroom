// Reserve the exact next roll for this tab, including a same-tab trip from the
// home page to Reservation. Draw probabilities are owned by the original table.
import {drawFortune,restoreFortune} from './fortune-media.js?v=folio-ready-105';

const storageKey='boundless:fortune:next:'+new URL('../',import.meta.url).pathname;
let reserved=null,workerReady=null;

export function resourceWorker(){
  if (workerReady) return workerReady;
  workerReady=(async()=>{
    if (!globalThis.isSecureContext||!navigator.serviceWorker) return null;
    const url=new URL('../resource-cache-worker.js',import.meta.url);
    let timer;
    const timeout=new Promise(resolve=>{timer=setTimeout(resolve,8000,null);});
    try{
      return await Promise.race([timeout,(async()=>{
        const registry=await navigator.serviceWorker.register(url,{scope:new URL('./',url).href,updateViaCache:'none'});
        const worker=registry.active||(await navigator.serviceWorker.ready).active;
        return worker?.scriptURL===url.href?worker:null;
      })()]);
    }catch{return null;}finally{clearTimeout(timer);}
  })();
  return workerReady;
}

function fromWorker(worker,id,extension,report){
  return new Promise(resolve=>{
    const channel=new MessageChannel();
    // Old installed workers don't understand this operation. In that case use
    // the direct fetch path; an acknowledged worker owns the entire transfer.
    let timer=setTimeout(()=>finish(undefined),1800);
    function finish(value){clearTimeout(timer);channel.port1.close();resolve(value);}
    channel.port1.onmessage=({data})=>{
      clearTimeout(timer);
      if (!data||data.type==='unsupported') {finish(undefined);return;}
      if (data.type==='complete') {finish(data.blob instanceof Blob?data.blob:null);return;}
      if (data.type==='progress') report(data.loaded,data.total,data.playVersion);
      timer=setTimeout(()=>finish(null),65000);
    };
    channel.port1.onmessageerror=()=>finish(null);
    try {worker.postMessage({type:'prepare-fortune-file',id,extension},[channel.port2]);}
    catch {finish(undefined);}
  });
}

async function directFile(url,report){
  const controller=new AbortController();
  let timer;
  const advance=()=>{
    clearTimeout(timer);timer=setTimeout(()=>controller.abort(),35000);
  };
  advance();
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'same-origin'});
    if (!response.ok||response.status!==200) return null;
    const type=response.headers.get('content-type')||'';
    const total=Number(response.headers.get('content-length'))||0;
    if (!response.body?.getReader) return await response.blob();
    const reader=response.body.getReader(),parts=[];
    let loaded=0;
    for(;;){
      const {value,done}=await reader.read();if(done)break;
      parts.push(value);loaded+=value.byteLength;advance();report(loaded,total);
    }
    return loaded?new Blob(parts,{type}):null;
  }catch{return null;}finally{clearTimeout(timer);}
}

function createTicket(result){
  const status={movie:{},card:{}},urls=[],listeners=new Set();
  let disposed=false,complete=null,playUrl=null,resolvePlayback;
  const playback=new Promise(resolve=>{resolvePlayback=resolve;});
  function stats(){
    const movie=status.movie,card=status.card;
    const loaded=(movie.loaded||0)+(card.loaded||0),total=(movie.total||0)+(card.total||0);
    const done=Boolean(movie.done&&card.done);
    return {loaded,total,done,failed:Boolean(movie.failed||card.failed),fraction:done?1:
      Math.min(.99,total?loaded/Math.max(1,total):0)};
  }
  function notify(){for(const fn of listeners)fn(stats());}
  function release(){disposed=true;while(urls.length)URL.revokeObjectURL(urls.pop());}
  async function load(kind,extension){
    const s=status[kind],url=result[kind+'Url'];
    let worker,blob;
    function report(loaded,total,playVersion){
      s.loaded=loaded;s.total=total;notify();
      if(kind==='movie'&&!playUrl&&playVersion&&navigator.serviceWorker?.controller===worker){
        const path=new URL(url);path.searchParams.set('fortune-play',playVersion);
        playUrl=path.href;resolvePlayback(playUrl);
      }
    }
    try{
      worker=await resourceWorker();
      if (worker&&typeof MessageChannel==='function') blob=await fromWorker(worker,result.id,extension,report);
      if (blob===undefined) blob=await directFile(url,report);
      if (blob?.size&&!disposed){
        s.url=URL.createObjectURL(blob);urls.push(s.url);s.loaded=s.total=blob.size;
      }
    }catch{}finally{
      s.failed=!s.url;s.url??=url;s.done=true;notify();
    }
    if(kind==='movie'&&!playUrl){playUrl=s.url;resolvePlayback(playUrl);}
    return s.url;
  }
  const movie=load('movie','mp4'),card=load('card','png');
  const media=Promise.all([movie,card]).then(([movieUrl,cardUrl])=>(complete={movieUrl,cardUrl,release}));
  return {result,movie,card,media,playback,release,stats,get readyPlayback(){return playUrl;},progress:()=>stats().fraction,
    get readyMovie(){return status.movie.url||null;},get readyCard(){return status.card.url||null;},
    get readyMedia(){return complete;},
    subscribe(fn){listeners.add(fn);fn(stats());return ()=>listeners.delete(fn);},
  };
}

export function prepareNextFortune(){
  if(reserved)return reserved;
  let result;
  try{const id=sessionStorage.getItem(storageKey);if(id)result=restoreFortune(id);}catch{}
  result??=drawFortune();
  try{sessionStorage.setItem(storageKey,result.id);}catch{}
  reserved=createTicket(result);
  return reserved;
}

export function takePreparedDraw(){
  const ticket=prepareNextFortune();reserved=null;
  try{sessionStorage.removeItem(storageKey);}catch{}
  return ticket;
}
