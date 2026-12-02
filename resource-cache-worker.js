importScripts('./resource-cache-manifest.js');

const {groups}=self.BOUNDLESS_STATIC_CACHE;
const scope=new URL(self.registration.scope);
const prefix='boundless-static-resources:'+scope.pathname+':';
const cacheName=prefix+'v1';
const catModel=new URL('./cat-teacher.glb?v=refined-cat-22',scope).href;
const legacyCatModelDigest='6a68a439d44cd4d24c9a';
const oldModelCache='boundless-teacher-model-v1';
const MAX_DOWNLOADS=2;
const staticURLs=new Map(),activeKeys=new Set();
const resources=groups.map(({id,files})=>({id,files:files.flatMap(([path,bytes,digest])=>{
  const url=new URL(path,scope);
  if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||
      url.hash||url.username||url.password||staticURLs.has(url.href)||!digest)return [];
  // CacheStorage keys stay private to this worker. A new version query can
  // reuse unchanged bytes, but only current manifest URLs match fetch events.
  const key=new URL(url.pathname,scope);
  key.searchParams.set('__boundless_cache',digest);
  const entry={url:url.href,key:key.href,bytes,digest};
  staticURLs.set(entry.url,entry);
  if(activeKeys.has(entry.key))return [];
  activeKeys.add(entry.key);
  return [entry];
})}));
const total=resources.reduce((sum,{files})=>sum+files.reduce((size,{bytes})=>size+bytes,0),0);

let cachePromise=null,warming=null;
const writes=new Map();

self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([
  self.clients.claim(),
  discardObsolete().catch(()=>{}),
])));

async function discardObsolete(){
  const cache=await openCache();
  if(cache){
    const entries=await cache.keys();
    await Promise.all(entries.filter(request=>!activeKeys.has(request.url)).map(request=>cache.delete(request)));
  }
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(prefix)&&name!==cacheName).map(name=>caches.delete(name)));
}

// A failed CacheStorage call must leave the ordinary network path available.
function openCache(){
  if(!cachePromise)cachePromise=caches.open(cacheName).catch(()=>{cachePromise=null;return null;});
  return cachePromise;
}
async function match(cache,url){
  try{return await cache.match(url);}catch{return undefined;}
}
function canStore(response){
  return response.status===200&&!response.redirected&&!response.headers.has('content-range')&&
    !/\bprivate\b/i.test(response.headers.get('cache-control')||'')&&
    (!response.url||new URL(response.url).origin===scope.origin);
}
async function save(cache,url,response){
  if(!canStore(response))return false;
  try{await cache.put(url,response);return true;}catch{return false;}
}
function trackWrite(url,writing){
  writes.set(url,writing);
  void writing.finally(()=>{if(writes.get(url)===writing)writes.delete(url);});
  return writing;
}

// Count the actual decoded response bytes as CacheStorage consumes them.
// Browsers without readable streams can still report each finished file.
function measure(response,credit){
  if(!response.body||typeof TransformStream!=='function')return response;
  let bytes=0;
  const body=response.body.pipeThrough(new TransformStream({
    transform(chunk,controller){
      bytes+=chunk.byteLength;credit(bytes);
      controller.enqueue(chunk);
    },
  }));
  const headers=new Headers(response.headers);
  if(headers.has('content-encoding')){
    headers.delete('content-encoding');
    headers.delete('content-length');
  }
  return new Response(body,{status:response.status,statusText:response.statusText,headers});
}

async function oldCatModel({url,digest}){
  // The old application keyed the model by URL only. Migrate only the
  // specific asset that used that key, even if it is replaced someday.
  if(url!==catModel||digest!==legacyCatModelDigest)return null;
  try{
    if(await caches.has(oldModelCache))return await match(await caches.open(oldModelCache),url);
  }catch{}
  return null;
}

async function reusePending(pending){
  let timeout;
  try{
    return await Promise.race([pending,new Promise(resolve=>{timeout=setTimeout(()=>resolve(false),120_000);})]);
  }finally{clearTimeout(timeout);}
}

async function downloadForCache(cache,{url,key},credit){
  const controller=new AbortController();
  const stallLimit=typeof TransformStream==='function'?55_000:120_000;
  let lastRead=Date.now(),timer;
  const abortIfStalled=()=>{
    const remaining=stallLimit-(Date.now()-lastRead);
    if(remaining<=0)controller.abort();
    else timer=setTimeout(abortIfStalled,remaining);
  };
  timer=setTimeout(abortIfStalled,stallLimit);
  try{
    const response=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-cache',signal:controller.signal});
    if(!canStore(response))return false;
    lastRead=Date.now();
    return await save(cache,key,measure(response,bytes=>{
      lastRead=Date.now();credit(bytes);
    }));
  }finally{
    clearTimeout(timer);controller.abort();
  }
}

function prepareFile(cache,file,credit){
  const {key}=file;
  const pending=writes.get(key);
  if(pending)return reusePending(pending);
  const writing=(async()=>{
    try{
      if(await match(cache,key))return true;
      const old=await oldCatModel(file);
      if(old&&await save(cache,key,old))return true;
      return await downloadForCache(cache,file,credit);
    }catch{return false;}
  })();
  return trackWrite(key,writing);
}

self.addEventListener('fetch',event=>{
  const request=event.request,{url}=request;
  if(request.method!=='GET'||request.mode==='navigate'||request.headers.has('range')||
      request.headers.has('authorization'))return;
  const entry=staticURLs.get(url);
  if(!entry)return;

  const {key}=entry;
  let writing=null;
  const result=(async()=>{
    const cache=await openCache();
    if(!cache)return fetch(request);
    const hit=await match(cache,key);
    if(hit)return hit;
    const pending=writes.get(key);
    if(pending&&await pending){
      const prepared=await match(cache,key);
      if(prepared)return prepared;
    }
    const download=fetch(request);
    writing=trackWrite(key,download.then(response=>save(cache,key,response.clone())).catch(()=>false));
    return download;
  })();
  event.respondWith(result);
  event.waitUntil(result.then(()=>writing,()=>{}));
});

function send(run,message){
  for(const port of run.ports){
    try{port.postMessage(message);}catch{run.ports.delete(port);}
  }
}
async function warm(run){
  const cache=await openCache();
  if(!cache)return resources.reduce((sum,{files})=>sum+files.length,0);
  let loaded=0,failed=0,lastUpdate=0;
  for(const {id,files} of resources){
    let next=0;
    const report=(immediate=false)=>{
      run.progress={type:'progress',group:id,loaded,total,failed};
      if(immediate||Date.now()-lastUpdate>=100){
        lastUpdate=Date.now();
        send(run,run.progress);
      }
    };
    report(true);
    await Promise.all(Array.from({length:Math.min(MAX_DOWNLOADS,files.length)},async()=>{
      while(next<files.length){
        const file=files[next++],{bytes}=file;
        let counted=0;
        const credit=(value,done=false)=>{
          const count=Math.min(value,bytes);
          loaded+=count-counted;counted=count;
          report(done);
        };
        if(!await prepareFile(cache,file,credit))failed++;
        credit(bytes,true);
      }
    }));
  }
  return failed;
}

self.addEventListener('message',event=>{
  const port=event.ports[0];
  if(event.data?.type!=='prepare-static-resources'||!port)return;
  if(!warming){
    const run={ports:new Set(),progress:null,promise:null};
    warming=run;
    run.promise=warm(run).then(
      failed=>send(run,{type:'complete',failed}),
      ()=>send(run,{type:'complete',failed:activeKeys.size}),
    ).finally(()=>{
      for(const listener of run.ports)listener.close();
      warming=null;
    });
  }
  warming.ports.add(port);
  if(warming.progress)port.postMessage(warming.progress);
  event.waitUntil(warming.promise);
});

// Only the selected card and film are requested. An active download belongs to
// the worker, so a navigation can join it again instead of restarting it.
const fortuneJobs=new Map();
const fortuneCache='boundless-fortune-media-v1:'+scope.pathname;

function publishFortune(job,message){
  for(const port of job.ports){
    try{port.postMessage(message);}catch{job.ports.delete(port);}
  }
}

async function loadFortuneFile(job,url,key){
  let cache;
  try{cache=await caches.open(fortuneCache);}catch{}
  const cached=cache&&await match(cache,key);
  if(cached){job.blob=await cached.blob();wakeRanges(job);return job.blob;}
  const controller=new AbortController();
  let timer;
  const renew=()=>{clearTimeout(timer);timer=setTimeout(()=>controller.abort(),35000);};
  try{
    renew();
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',redirect:'error'});
    if(!canStore(response))return null;
    let last=0;
    let blob;
    if(response.body?.getReader){
      const reader=response.body.getReader();
      try{
        for(;;){
          const {value,done}=await reader.read();if(done)break;
          renew();job.chunks.push(value);job.loaded+=value.byteLength;wakeRanges(job);
          if(job.loaded>job.total){await reader.cancel();return null;}
          if(Date.now()-last>=120){last=Date.now();publishFortune(job,{type:'progress',loaded:job.loaded,total:job.total});}
        }
      }finally{reader.releaseLock();}
      blob=new Blob(job.chunks,{type:response.headers.get('content-type')||''});
    }else blob=await response.blob();
    if(blob.size!==job.total)return null;
    job.blob=blob;job.chunks.length=0;wakeRanges(job);
    if(cache){
      const saved=await save(cache,key,new Response(blob,{headers:{'content-type':blob.type}}));
      if(saved){
        // Keep a few recent draws available to different tabs without growing
        // the cache to the size of the full deck. Active clients have a Blob.
        try{
          const keys=await cache.keys();
          for(const old of keys.slice(0,Math.max(0,keys.length-6)))await cache.delete(old);
        }catch{}
      }
    }
    return blob;
  }finally{clearTimeout(timer);}
}

self.addEventListener('message',event=>{
  const {type,id,extension}=event.data||{};
  const port=event.ports[0];
  if(type!=='prepare-fortune-file'||!port)return;
  const file='live/fortune-media/'+id+'.'+extension;
  const metadata=self.BOUNDLESS_STATIC_CACHE.fortuneMedia?.[file];
  if(!metadata||!['mp4','png'].includes(extension)){
    port.postMessage({type:'unsupported'});port.close();return;
  }
  const [bytes,digest]=metadata,url=new URL(file,scope),cacheKey=new URL(url);
  cacheKey.searchParams.set('version',digest);
  let job=fortuneJobs.get(file);
  if(!job){
    job={ports:new Set(),loaded:0,total:bytes,chunks:[],readers:new Set(),blob:null,ended:false};
    fortuneJobs.set(file,job);
    job.promise=loadFortuneFile(job,url.href,cacheKey.href)
      .then(blob=>publishFortune(job,{type:'complete',blob}),()=>publishFortune(job,{type:'complete',blob:null}))
      .finally(()=>{job.ended=true;wakeRanges(job);fortuneJobs.delete(file);for(const recipient of job.ports)recipient.close();});
  }
  job.ports.add(port);
  port.postMessage({type:'progress',loaded:job.loaded,total:job.total,playVersion:extension==='mp4'?digest:null});
  event.waitUntil(job.promise);
});

function wakeRanges(job){
  for(const wake of job.readers)wake();
  job.readers.clear();
}

function videoRange(header,total){
  if(!header)return {first:0,last:total-1,partial:false};
  const match=/^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if(!match||(!match[1]&&!match[2]))return null;
  const first=match[1]?Number(match[1]):Math.max(0,total-Number(match[2]));
  const last=match[1]&&match[2]?Math.min(Number(match[2]),total-1):total-1;
  return first<=last&&first<total?{first,last,partial:true}:null;
}

function rangeStream(job,{first,last}){
  let offset=first,i=0,start=0,cancelled=false,pendingWake=null;
  return new ReadableStream({
    async pull(controller){
      while(!cancelled){
        if(job.blob){
          const end=Math.min(last+1,offset+128*1024);
          const bytes=await job.blob.slice(offset,end).arrayBuffer();
          if(!cancelled){
            controller.enqueue(new Uint8Array(bytes));offset=end;
            if(offset>last)controller.close();
          }
          return;
        }
        while(i<job.chunks.length){
          const bytes=job.chunks[i++],startHere=start;start+=bytes.length;
          if(offset>=start)continue;
          const slice=bytes.subarray(offset-startHere,Math.min(bytes.length,last-startHere+1));
          controller.enqueue(slice);offset+=slice.length;
          if(offset>last)controller.close();
          return;
        }
        if(job.ended){controller.error(new Error('The film download stopped.'));return;}
        await new Promise(resolve=>{pendingWake=resolve;job.readers.add(resolve);});
        pendingWake=null;
      }
    },
    cancel(){cancelled=true;if(pendingWake){job.readers.delete(pendingWake);pendingWake();}},
  });
}

self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url),version=url.searchParams.get('fortune-play');
  if(!version||url.origin!==scope.origin||!url.href.startsWith(scope.href))return;
  const file=url.pathname.slice(scope.pathname.length),meta=self.BOUNDLESS_STATIC_CACHE.fortuneMedia?.[file];
  if(!file.endsWith('.mp4')||!meta||version!==meta[1])return;
  const [total,digest]=meta,range=videoRange(request.headers.get('range'),total);
  if(!range){event.respondWith(new Response(null,{status:416,headers:{'Content-Range':'bytes */'+total}}));return;}
  event.respondWith((async()=>{
    const base=new URL(file,scope),key=new URL(base);key.searchParams.set('version',digest);
    const job=fortuneJobs.get(file);
    let body;
    if(job){
      body=rangeStream(job,range);
    }else{
      let cached;
      try{cached=await (await caches.open(fortuneCache)).match(key.href);}catch{}
      if(!cached){
        // A different tab may have evicted this standalone replay.
        const headers=new Headers();
        if(range.partial)headers.set('Range','bytes='+range.first+'-'+range.last);
        return fetch(base,{headers,signal:request.signal});
      }
      const blob=await cached.blob();body=blob.slice(range.first,range.last+1);
    }
    const headers={'Content-Type':'video/mp4','Accept-Ranges':'bytes','Content-Length':String(range.last-range.first+1)};
    if(range.partial)headers['Content-Range']='bytes '+range.first+'-'+range.last+'/'+total;
    return new Response(body,{status:range.partial?206:200,headers});
  })());
});
