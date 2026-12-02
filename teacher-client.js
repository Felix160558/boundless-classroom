import {teacherConfig} from './teacher-config.js?v=chemboard-library-103';

export class TeacherError extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const cancelledAccess=()=>new TeacherError('cancelled','已取消这次连接。');
const lostConnection=()=>new TeacherError('network','和猫老师的连接暂时中断。');
const recoveryDelays=[350,900,1800,3200];
const transientStatus=status=>status===408||[500,502,503,504].includes(status)||status>=520&&status<=527;

function voiceResponseError(response,result){
  if(result?.code==='duplicate')return new TeacherError('duplicate','这次朗读已提交，声音未能取回，文字回答已保留。');
  if(!result?.code&&transientStatus(response.status))return new TeacherError('network','声音连接暂时中断，文字回答已保留。');
  return new TeacherError(result?.code||'voice_error',result?.message||'专属语音暂时无法生成，文字回答已保留。');
}

function waitForRetry(ms,signal){
  return new Promise((resolve,reject)=>{
    if(signal.aborted)return reject(cancelledAccess());
    const stop=()=>{clearTimeout(timer);reject(cancelledAccess());};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
    signal.addEventListener('abort',stop,{once:true});
  });
}

function waitForOnline(network,signal,maxMs){
  return new Promise((resolve,reject)=>{
    const finish=error=>{
      clearTimeout(timer);
      network.removeEventListener('online',online);signal.removeEventListener('abort',stop);
      if(error)reject(error);else resolve();
    };
    const online=()=>{if(network.navigator.onLine!==false)finish();},stop=()=>finish(cancelledAccess());
    const timer=Number.isFinite(maxMs)?setTimeout(()=>finish(lostConnection()),maxMs):null;
    network.addEventListener('online',online);signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted)stop();else online();
  });
}

// A stream ends only with the durable final answer. Disconnects after an early
// spoken reply recover the same turn, without replaying its spoken preview.
async function readChatEvents(response,signal,onSpokenReply){
  const reader=response.body?.getReader();
  if(!reader)throw lostConnection();
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  const decoder=new TextDecoder();
  let buffer='',event='',total=0;
  try{
    signal.addEventListener('abort',cancel,{once:true});
    for(;;){
      if(signal.aborted)throw cancelledAccess();
      const {value,done}=await reader.read();
      if(signal.aborted)throw cancelledAccess();
      if(done)throw lostConnection();
      total+=value.byteLength;
      if(total>512*1024)throw new TeacherError('invalid','回答数据过大。');
      buffer+=decoder.decode(value,{stream:true});
      let end;
      while((end=buffer.indexOf('\n'))!==-1){
        const line=buffer.slice(0,end).replace(/\r$/,'');buffer=buffer.slice(end+1);
        if(line.startsWith('data:'))event+=line.slice(5).replace(/^ /,'')+'\n';
        if(line||!event)continue;
        let packet;try{packet=JSON.parse(event);}catch{throw lostConnection();}
        event='';
        if(!packet||typeof packet!=='object')throw lostConnection();
        if(packet.error)throw new TeacherError(packet.error.code||'service',packet.error.message||'猫老师暂时未能完成回复。');
        if(packet.result)return packet.result;
        if(typeof packet.spokenReply==='string'&&packet.spokenReply.trim())onSpokenReply(packet);
      }
    }
  }finally{
    signal.removeEventListener('abort',cancel);cancel();try{reader.releaseLock();}catch{}
  }
}

export class TeacherClient {
  constructor(origin='',options={}){
    this.origin='';this.token='';this.expiresAt=0;this.conversationId=null;this.remembered=false;
    this.voiceCapability=null;this.voiceCapabilityAt=0;this.voiceCapabilityRevision=0;this.voiceStreaming=false;this.voiceRequests=new Set();
    this.guestAccess=null;this.guestAccessAt=0;this.guestAccessRevision=0;this.accessRevision=0;this.accessProbe=null;
    this.guestSession=false;this.sessionAttempt=null;this.dialogueRequests=new Set();
    this.storageKey='boundless_teacher_access_v2';this.now=options.now||Date.now;
    this.retryWait=options.retryWait||waitForRetry;this.network=options.network||globalThis;
    this.fetchRequest=options.fetch||((...args)=>fetch(...args));
    try{this.storage=Object.hasOwn(options,'storage')?options.storage:globalThis.localStorage;}catch{this.storage=null;}
    if(origin){
      const url=new URL(origin);
      if(url.origin!==origin||(url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname))))throw new Error('Teacher endpoint must be an HTTPS origin.');
      this.origin=origin;
    }
    this.restore();
  }
  get configured(){return Boolean(this.origin);}
  get connected(){if(this.token&&this.expiresAt<=this.now())this.disconnect();return Boolean(this.token);}
  restore(){
    let saved;try{saved=JSON.parse(this.storage?.getItem(this.storageKey)||'null');}catch{}
    if(this.origin&&saved?.origin===this.origin&&typeof saved.token==='string'&&saved.token.length>=20&&saved.token.length<=1024&&Number.isSafeInteger(saved.expiresAt)&&saved.expiresAt>this.now()){
      if(this.token!==saved.token){this.cancelSessionAttempt();this.reset();}
      this.guestSession=false;
      this.token=saved.token;this.expiresAt=saved.expiresAt;this.remembered=true;
    }else{
      if(this.guestSession&&this.token&&this.expiresAt>this.now())return;
      this.cancelSessionAttempt();this.guestSession=false;
      this.token='';this.expiresAt=0;this.remembered=false;this.reset();
      if(saved?.origin===this.origin)try{this.storage?.removeItem(this.storageKey);}catch{}
    }
  }
  disconnect({rejected=false}={}){
    const clearRemembered=!this.guestSession;
    this.cancelSessionAttempt();this.guestSession=false;
    this.token='';this.expiresAt=0;this.remembered=false;this.reset(rejected?'unauthorized':undefined);
    for(const controller of this.voiceRequests)controller.abort();
    if(clearRemembered)try{this.storage?.removeItem(this.storageKey);}catch{}
  }
  cancelSessionAttempt(){
    const attempt=this.sessionAttempt;
    this.sessionAttempt=null;
    attempt?.controller.abort();
  }
  reset(reason){
    this.conversationId=null;
    for(const controller of this.dialogueRequests)controller.abort(reason);
  }
  cancelTurn(requestId,kind,token){
    // The browser stops immediately even when the server is unreachable.
    try{
      void this.fetchRequest(this.origin+'/api/cancel',{method:'POST',credentials:'omit',cache:'no-store',
        referrerPolicy:'no-referrer',redirect:'error',keepalive:true,headers:{'Content-Type':'application/json',
        Authorization:'Bearer '+token},body:JSON.stringify({requestId,kind})}).catch(()=>{});
    }catch{}
  }
  async recover(operation,{signal,onRetry,kind,requestId}={}){
    const controller=new AbortController(),stop=()=>controller.abort();
    if(signal?.aborted)stop();else signal?.addEventListener('abort',stop,{once:true});
    let submitted=false;
    const token=this.token;
    const cancelOnServer=()=>{
      if(submitted&&controller.signal.reason!=='unauthorized')this.cancelTurn(requestId,kind,token);
    };
    if(kind){this.dialogueRequests.add(controller);controller.signal.addEventListener('abort',cancelOnServer,{once:true});}
    // Visible class interactions have a cancellation signal, so a network outage
    // can be waited out without losing the submitted question or recording.
    const classroomRetry=Boolean(signal&&onRetry);
    const attemptWindow=kind?75000:18000;
    const deadline=classroomRetry?Infinity:this.now()+attemptWindow;
    let failures=0,polls=0;
    const offline=()=>this.network.navigator?.onLine===false&&typeof this.network.addEventListener==='function';
    try{
      for(;;){
        if(controller.signal.aborted)throw cancelledAccess();
        if(offline()){
          const delayMs=deadline-this.now();
          if(delayMs<=0)throw lostConnection();
          onRetry?.({attempt:failures+polls+1,code:'offline',delayMs});
          await waitForOnline(this.network,controller.signal,delayMs);
        }
        try{
          submitted=true;
          const result=await operation(controller.signal,Math.max(1,Math.min(attemptWindow,deadline-this.now())));
          if(controller.signal.aborted)throw cancelledAccess();
          return result;
        }catch(error){
          const busy=kind&&error?.code==='busy';
          if(!busy&&!['network','transport_timeout'].includes(error?.code))throw error;
          if(controller.signal.aborted)throw cancelledAccess();
          if(offline())continue;
          // A running matching turn can take longer than a network wobble.
          if(!classroomRetry&&(busy?polls>=20:failures>=recoveryDelays.length))throw error;
          const index=busy?polls++:failures++;
          const delayMs=index<recoveryDelays.length?recoveryDelays[index]:classroomRetry?10000:3200;
          if(this.now()+delayMs>=deadline)throw error;
          onRetry?.({attempt:failures+polls,code:error.code,delayMs});
          await this.retryWait(delayMs,controller.signal);
        }
      }
    }finally{
      signal?.removeEventListener('abort',stop);controller.signal.removeEventListener('abort',cancelOnServer);this.dialogueRequests.delete(controller);
    }
  }
  turn(message,topic,attachments=[]){
    // Snapshot only the allowed attachment fields so editing the next draft
    // cannot mutate an in-flight or explicitly retried question.
    const images=attachments.map(({name,mime,data})=>({name,mime,data}));
    return {message,topic,conversationId:this.conversationId,requestId:crypto.randomUUID(),...(images.length?{attachments:images}:{})};
  }
  connectionError(){
    const page=globalThis.location;
    // A local page talking to the production Worker is rejected by its allowed
    // website origin. Report it only after fetch fails, so local gateways work.
    if(page&&['localhost','127.0.0.1'].includes(page.hostname)&&teacherConfig.siteOrigin&&
      this.origin===teacherConfig.apiOrigin&&this.origin!==page.origin&&page.origin!==teacherConfig.siteOrigin&&
      globalThis.navigator?.onLine!==false){
      return new TeacherError('preview_origin','本机预览未接入正式语音服务，请从线上教室对话。');
    }
    return lostConnection();
  }
  async request(path,data,signal,{remaining=65000,onSpokenReply}={}){
    if(!this.configured)throw new TeacherError('unconfigured','AI 猫老师尚未开放。');
    const controller=new AbortController(),abort=()=>controller.abort();
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)controller.abort();
    const timer=setTimeout(abort,Math.min(remaining,path==='/api/session'?5000:65000));
    const requestToken=this.token;
    try{
      if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
      const response=await this.fetchRequest(this.origin+path,{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json',...(requestToken?{Authorization:'Bearer '+requestToken}:{}),...(onSpokenReply?{Accept:'text/event-stream'}:{})},body:JSON.stringify(data)});
      if(response.ok&&onSpokenReply&&response.headers.get('content-type')?.startsWith('text/event-stream')){
        return await readChatEvents(response,controller.signal,onSpokenReply);
      }
      let result;
      try{result=await response.json();}catch{
        if(response.ok||transientStatus(response.status))throw lostConnection();
      }
      if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
      if(!response.ok){if(response.status===401&&path!=='/api/session'&&this.token===requestToken)this.disconnect({rejected:true});throw new TeacherError(result?.code||(response.status===401?'unauthorized':transientStatus(response.status)?'network':'service'),result?.message||'猫老师暂时未能完成回复。');}
      return result;
    }catch(error){
      if(error instanceof TeacherError&&error.code==='unauthorized')throw error;
      if(controller.signal.aborted)throw new TeacherError(signal?.aborted?'cancelled':'transport_timeout',signal?.aborted?'已停止这次回答。':'等待时间较长，已停止等待。你可以稍后重试。');
      if(error instanceof TeacherError)throw error;
      throw this.connectionError();
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  async transcribe(audio,{signal,requestId=crypto.randomUUID(),onRetry}={}){
    if(!this.connected)throw new TeacherError('unauthorized','请先连接猫老师，再使用语音输入。');
    const token=this.token;
    const result=await this.recover((active,remaining)=>this.request('/v1/transcribe',{audio,requestId},active,{remaining}),
      {signal,onRetry,kind:'asr',requestId});
    if(this.token!==token||signal?.aborted)throw new TeacherError('cancelled','已停止这次语音输入。');
    if(typeof result?.text!=='string'||result.text.length>4000)throw new TeacherError('asr_error','没有收到可用的语音文字，请重试。');
    return result;
  }
  async health(signal,remaining=8000){
    const controller=new AbortController(),abort=()=>controller.abort();
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    const timer=setTimeout(abort,Math.min(remaining,5000));
    try{
      if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
      const response=await this.fetchRequest(this.origin+'/healthz',{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
      if(!response.ok)throw transientStatus(response.status)?lostConnection():new TeacherError('service','暂时无法确认猫老师的连接状态。');
      const result=await response.json();
      if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
      if(!result||typeof result!=='object'||Array.isArray(result))throw new Error('invalid');
      return result;
    }catch(error){
      if(signal?.aborted)throw cancelledAccess();
      if(error instanceof TeacherError)throw error;
      throw this.connectionError();
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
  }
  rememberGuestAccess(available,revision=++this.accessRevision){
    if(revision<this.guestAccessRevision)return;
    this.guestAccess=available;this.guestAccessAt=this.now();this.guestAccessRevision=revision;
  }
  async accessStatus({signal,refresh=false,onRetry}={}){
    if(!this.configured)return false;
    if(signal?.aborted)throw cancelledAccess();
    if(!refresh&&this.guestAccess!==null&&this.now()-this.guestAccessAt<60000)return this.guestAccess;
    if(!signal&&this.accessProbe)return this.accessProbe;
    const revision=++this.accessRevision;
    const probe=(async()=>{
      try{
        const status=await this.recover((active,remaining)=>this.health(active,remaining),{signal,onRetry});
        this.rememberGuestAccess(status.guestAccess===true,revision);
        return this.guestAccess;
      }catch(error){
        if(signal?.aborted)throw cancelledAccess();
        if(error?.code==='preview_origin')throw error;
        if(this.guestAccessRevision>revision)return this.guestAccess;
        throw new TeacherError('network','暂时无法连接猫老师，请检查网络后重试。');
      }
    })();
    if(!signal)this.accessProbe=probe;
    try{return await probe;}
    finally{if(this.accessProbe===probe)this.accessProbe=null;}
  }
  async voiceStatus({signal,refresh=false}={}){
    if(!this.configured)return false;
    if(!refresh&&this.voiceCapability!==null&&this.now()-this.voiceCapabilityAt<60000)return this.voiceCapability;
    const revision=this.voiceCapabilityRevision;
    try{
      const result=await this.health(signal);
      // Older gateways have no voice flag. A network error never means fallback.
      // A newer authenticated chat reply wins over a slower earlier probe.
      if(this.voiceCapabilityRevision!==revision)return this.voiceCapability;
      this.voiceCapabilityRevision++;this.voiceCapability=result.voiceConfigured===true;this.voiceStreaming=this.voiceCapability&&result.voiceStreaming===true;
      this.voiceCapabilityAt=this.now();return this.voiceCapability;
    }catch{
      if(!signal?.aborted&&this.voiceCapabilityRevision!==revision)return this.voiceCapability;
      throw new TeacherError(signal?.aborted?'cancelled':'voice_status',signal?.aborted?'已停止这次朗读。':'暂时无法确认语音连接，文字回答仍可使用。');
    }
  }
  async retrySpeechStart(signal,attempt){
    const token=this.token;
    try{return await attempt();}catch(error){
      if(error.code!=='network')throw error;
    }
    const controller=new AbortController(),stop=()=>controller.abort();
    if(signal?.aborted||this.token!==token)throw cancelledAccess();
    signal?.addEventListener('abort',stop,{once:true});this.voiceRequests.add(controller);
    try{
      if(this.network.navigator?.onLine===false&&typeof this.network.addEventListener==='function'){
        await waitForOnline(this.network,controller.signal,3500);
      }else await this.retryWait(350,controller.signal);
      if(controller.signal.aborted||signal?.aborted||this.token!==token)throw cancelledAccess();
    }catch(error){
      if(error.code==='network')throw new TeacherError('network','语音连接尚未恢复，文字回答已保留。');
      throw error;
    }finally{signal?.removeEventListener('abort',stop);this.voiceRequests.delete(controller);}
    // Reusing the exact request ID either starts the undelivered synthesis
    // or retrieves a terminal duplicate. Never start another paid synthesis.
    return attempt();
  }
  speech(text,{signal,requestId=crypto.randomUUID()}={}){
    return this.retrySpeechStart(signal,()=>this.receiveSpeech(text,{signal,requestId}));
  }
  async receiveSpeech(text,{signal,requestId}){
    if(!this.connected)throw new TeacherError('unauthorized','请先连接猫老师，再使用专属语音。');
    if(typeof text!=='string'||!text.trim()||[...text].length>4000)throw new TeacherError('invalid','这段文字过长，暂时无法朗读。');
    const controller=new AbortController(),abort=()=>controller.abort(),requestToken=this.token;let reader,accessRejected=false,receivedAudio=false;
    const cancelReader=()=>{void reader?.cancel().catch(()=>{});};
    const ensureActive=()=>{
      if(signal?.aborted||this.token!==requestToken)throw new TeacherError('cancelled','已停止这次朗读。');
      if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
    };
    signal?.addEventListener('abort',abort,{once:true});controller.signal.addEventListener('abort',cancelReader,{once:true});
    if(signal?.aborted)abort();this.voiceRequests.add(controller);
    const timer=setTimeout(abort,65000);
    try{
      ensureActive();
      const response=await this.fetchRequest(this.origin+'/v1/speech',{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+requestToken},body:JSON.stringify({text,requestId})});
      if(!response.ok){
        let result={};try{result=await response.json();}catch{}
        if(response.status===401){accessRejected=true;if(this.token===requestToken)this.disconnect({rejected:true});}
        throw voiceResponseError(response,result);
      }
      ensureActive();
      if(!(response.headers.get('content-type')||'').toLowerCase().startsWith('audio/'))throw new TeacherError('voice_error','语音服务没有返回可播放的音频。');
      const max=8*1024*1024;
      if(Number(response.headers.get('content-length'))>max){controller.abort();throw new TeacherError('voice_error','这段声音过长，文字回答已保留。');}
      reader=response.body?.getReader();let blob;
      if(reader){
        const chunks=[];let size=0;
        for(;;){const {value,done}=await reader.read();ensureActive();if(done)break;size+=value.byteLength;receivedAudio=size>0;
          if(size>max){await reader.cancel();throw new TeacherError('voice_error','这段声音过长，文字回答已保留。');}chunks.push(value);}
        blob=new Blob(chunks,{type:'audio/mpeg'});
      }else{
        // This browser cannot report progress while obtaining the blob.
        receivedAudio=true;blob=await response.blob();
      }
      ensureActive();
      if(!blob.size||blob.size>max)throw new TeacherError('voice_error','语音服务没有返回可播放的音频。');
      if(this.token!==requestToken||signal?.aborted)throw new TeacherError('cancelled','连接已退出，已停止这次朗读。');
      return blob;
    }catch(error){
      if(accessRejected&&!signal?.aborted&&error instanceof TeacherError)throw error;
      if(signal?.aborted||this.token!==requestToken)throw new TeacherError('cancelled','已停止这次朗读。');
      if(error instanceof TeacherError)throw error;
      if(controller.signal.aborted)throw new TeacherError('timeout','声音准备时间较长，文字回答已保留，请稍后再试。');
      throw new TeacherError(receivedAudio?'voice_error':'network','声音连接暂时中断，文字回答已保留。');
    }finally{
      clearTimeout(timer);this.voiceRequests.delete(controller);signal?.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',cancelReader);
      void reader?.cancel().catch(()=>{});try{reader?.releaseLock();}catch{}controller.abort();
    }
  }
  speechStream(text,{signal,onChunk,requestId=crypto.randomUUID()}={}){
    return this.retrySpeechStart(signal,()=>this.receiveSpeechStream(text,{signal,onChunk,requestId}));
  }
  async receiveSpeechStream(text,{signal,onChunk,requestId}){
    if(!this.connected)throw new TeacherError('unauthorized','请先连接猫老师，再使用专属语音。');
    if(typeof text!=='string'||!text.trim()||[...text].length>4000)throw new TeacherError('invalid','这段文字过长，暂时无法朗读。');
    if(typeof onChunk!=='function')throw new TeacherError('voice_error','此浏览器暂时无法播放流式声音。');
    const controller=new AbortController(),requestToken=this.token;let reader,accessRejected=false;
    const abort=()=>controller.abort(),cancelReader=()=>{void reader?.cancel().catch(()=>{});};
    const ensureActive=()=>{
      if(signal?.aborted||controller.signal.aborted||this.token!==requestToken||!this.connected)throw new TeacherError('cancelled','已停止这次朗读。');
    };
    signal?.addEventListener('abort',abort,{once:true});controller.signal.addEventListener('abort',cancelReader,{once:true});
    if(signal?.aborted)abort();this.voiceRequests.add(controller);
    const timer=setTimeout(abort,65000),maxPCM=8*1024*1024,maxEvent=512*1024,maxWire=12*1024*1024;
    let bytes=0,wireBytes=0,complete=false,lineBuffer='',eventData='';
    const invalid=()=>new TeacherError('voice_error','没有收到完整的声音，文字回答已保留。');
    const consumeEvent=async()=>{
      if(!eventData)return;
      let event;try{event=JSON.parse(eventData);}catch{throw invalid();}eventData='';ensureActive();
      if(!event||typeof event!=='object'||Array.isArray(event))throw invalid();
      if(event.error)throw new TeacherError(typeof event.error.code==='string'?event.error.code:'voice_error',typeof event.error.message==='string'?event.error.message:'声音连接中断，文字回答已保留。');
      if(event.done===true){if(!bytes||bytes%2)throw invalid();complete=true;return;}
      const encoded=event.audio;
      if(typeof encoded!=='string'||!encoded.length||encoded.length%4||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))throw invalid();
      let binary;try{binary=atob(encoded);}catch{throw invalid();}
      bytes+=binary.length;if(bytes>maxPCM)throw new TeacherError('voice_error','这段声音过长，文字回答已保留。');
      const pcm=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)pcm[i]=binary.charCodeAt(i);
      ensureActive();await onChunk(pcm);ensureActive();
    };
    try{
      if(controller.signal.aborted)ensureActive();
      const response=await this.fetchRequest(this.origin+'/v1/speech',{method:'POST',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+requestToken},body:JSON.stringify({text,requestId,stream:true})});
      if(!response.ok){
        let result={};try{result=await response.json();}catch{}
        if(response.status===401){accessRejected=true;if(this.token===requestToken)this.disconnect({rejected:true});}
        throw voiceResponseError(response,result);
      }
      if(!(response.headers.get('content-type')||'').toLowerCase().startsWith('text/event-stream')||Number(response.headers.get('content-length'))>maxWire)throw invalid();
      reader=response.body?.getReader();if(!reader)throw invalid();ensureActive();
      const decoder=new TextDecoder();
      for(;;){
        const {value,done}=await reader.read();ensureActive();
        if(done)break;
        wireBytes+=value.byteLength;if(wireBytes>maxWire)throw invalid();
        lineBuffer+=decoder.decode(value,{stream:true});
        let boundary;
        while((boundary=lineBuffer.indexOf('\n'))!==-1){
          let line=lineBuffer.slice(0,boundary);lineBuffer=lineBuffer.slice(boundary+1);
          if(line.endsWith('\r'))line=line.slice(0,-1);
          if(line.length>maxEvent)throw invalid();
          if(!line){await consumeEvent();if(complete)break;}
          else if(line.startsWith('data:')){eventData+=line.slice(5).replace(/^ /,'')+'\n';if(eventData.length>maxEvent)throw invalid();}
        }
        if(complete)break;
        if(lineBuffer.length>maxEvent)throw invalid();
      }
      if(!complete)throw invalid();ensureActive();return {bytes,sampleRate:24000};
    }catch(error){
      if(accessRejected&&!signal?.aborted&&error instanceof TeacherError)throw error;
      if(signal?.aborted||this.token!==requestToken)throw new TeacherError('cancelled','已停止这次朗读。');
      if(controller.signal.aborted)throw new TeacherError('timeout','声音连接等待较长，文字回答已保留，请稍后再试。');
      if(error instanceof TeacherError){
        if(wireBytes&&error.code==='network')throw new TeacherError('voice_error','声音连接暂时中断，文字回答已保留。');
        throw error;
      }
      throw new TeacherError(wireBytes?'voice_error':'network','声音连接暂时中断，文字回答已保留。');
    }finally{
      clearTimeout(timer);this.voiceRequests.delete(controller);signal?.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',cancelReader);
      void reader?.cancel().catch(()=>{});controller.abort();
    }
  }
  connect(invite){return this.openSession({invite},false);}
  connectGuest({onRetry}={}){
    if(this.connected)return Promise.resolve();
    // If a remembered/private connection is being established, use it rather
    // than letting a simultaneous guest request replace it.
    return this.sessionAttempt?.promise??this.openSession({guest:true},true,onRetry);
  }
  openSession(body,guest,onRetry){
    this.cancelSessionAttempt();
    const attempt={controller:new AbortController(),promise:null};
    this.sessionAttempt=attempt;
    attempt.promise=(async()=>{
      try{
        const result=guest
          ? await this.recover((active,remaining)=>this.request('/api/session',body,active,{remaining}),{signal:attempt.controller.signal,onRetry})
          : await this.request('/api/session',body,attempt.controller.signal);
        if(this.sessionAttempt!==attempt||attempt.controller.signal.aborted)throw cancelledAccess();
        if(typeof result?.token!=='string'||result.token.length<20||result.token.length>1024||
            !Number.isSafeInteger(result.expiresAt)||result.expiresAt<=this.now()){
          throw new TeacherError('network','连接未能完成，请稍后再试。');
        }
        this.token=result.token;this.expiresAt=result.expiresAt;this.guestSession=guest;this.reset();this.remembered=false;
        if(guest){this.rememberGuestAccess(true);return;}
        try{if(this.storage){this.storage.setItem(this.storageKey,JSON.stringify({origin:this.origin,token:this.token,expiresAt:this.expiresAt}));this.remembered=true;}}catch{}
      }finally{if(this.sessionAttempt===attempt)this.sessionAttempt=null;}
    })();
    return attempt.promise;
  }
  rememberVoiceStatus(result){
    if(typeof result?.voiceConfigured==='boolean'&&typeof result.voiceStreaming==='boolean'){
      this.voiceCapabilityRevision++;this.voiceCapability=result.voiceConfigured;
      this.voiceStreaming=result.voiceConfigured&&result.voiceStreaming;this.voiceCapabilityAt=this.now();
    }
  }
  async send(turn,{signal,onRetry,onSpokenReply}={}){
    if(!this.connected)throw new TeacherError('unauthorized','请先输入试用邀请码连接猫老师。');
    const requestToken=this.token;
    let heard=false;
    // An event stream also keeps a text-only turn recoverable if the transport drops.
    const spoken=packet=>{
      if(heard||this.token!==requestToken||signal?.aborted)return;
      heard=true;this.rememberVoiceStatus(packet);onSpokenReply?.(packet.spokenReply);
    };
    const result=await this.recover(async(active,remaining)=>{
      const reply=await this.request('/api/chat',turn,active,{remaining,onSpokenReply:spoken});
      if(typeof reply?.reply!=='string'||typeof reply.conversationId!=='string')throw lostConnection();
      return reply;
    },{signal,onRetry,kind:'chat',requestId:turn.requestId});
    if(this.token!==requestToken)throw new TeacherError('cancelled','连接已退出，已停止显示这次回复。');
    // New gateways include current capability in the already-completed chat call.
    // Older gateways retain the existing explicit health check. Never infer a
    // fallback from a missing field or a network failure.
    this.rememberVoiceStatus(result);
    this.conversationId=result.conversationId;return result;
  }
}

// Hash navigation keeps this single conversation available to future VR/voice UI.
export const teacher=new TeacherClient(teacherConfig.apiOrigin);
