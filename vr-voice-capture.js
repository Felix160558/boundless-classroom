import {pcm16Base64,keepTranscriptionForRetry} from './dictation.js?v=chemboard-library-103';

const maxTurnSeconds=30;
const minVoiceSeconds=.24;
const preRollSeconds=.24;
const voiceThreshold=.012;
const interruptionPreRollSeconds=.10;
const interruptionGapSeconds=.075;
const echoTailMilliseconds=180;

function isVoice(chunk) {
  let power=0;
  for (const sample of chunk) power+=sample*sample;
  return power>voiceThreshold**2*chunk.length;
}

function acRms(chunk) {
  let sum=0,power=0;
  for (const sample of chunk) {
    sum+=sample;
    power+=sample*sample;
  }
  return Math.sqrt(Math.max(0,power/chunk.length-(sum/chunk.length)**2));
}

function resetTake(take) {
  take.chunks=[];
  take.preRoll=[];
  take.samples=take.voicedSamples=take.lastVoiceSample=take.leadingSamples=0;
}

function keepPreRoll(take,chunk,maxSamples) {
  take.preRoll.push(chunk);
  take.leadingSamples+=chunk.length;
  while (take.leadingSamples>maxSamples) take.leadingSamples-=take.preRoll.shift().length;
}

function appendChunk(take,chunk,speaking) {
  if (take.preRoll.length) {
    take.chunks=take.preRoll;
    take.samples=take.leadingSamples;
    take.preRoll=[];
  }
  take.chunks.push(chunk);
  take.samples+=chunk.length;
  if (speaking) {
    take.voicedSamples+=chunk.length;
    take.lastVoiceSample=take.samples;
  }
}

export function createVRVoiceCapture({
  transcribe, onState=()=>{}, onTranscript=()=>{}, onInterrupt=()=>{}, onVoiceActive=()=>{},
  getPlaybackLevel=()=>null, env=globalThis,
}) {
  const Audio=env.AudioContext||env.webkitAudioContext;
  const supported=Boolean(Audio&&env.AudioWorkletNode&&env.navigator?.mediaDevices?.getUserMedia&&env.isSecureContext!==false);
  let current=null;
  const emit=(state,message='',extra={})=>onState({state,message,supported,...extra});

  function setVoiceActive(take,active) {
    if (!take||Boolean(take.voiceActive)===active) return;
    take.voiceActive=active;
    onVoiceActive(active);
  }

  function park(session) {
    clearTimeout(session.playbackTimer);
    session.playbackTimer=null;
    const take=session.take;
    clearTimeout(take?.timer);
    session.take=null;
    for (const track of session.stream?.getTracks()||[]) track.enabled=false;
    try {session.source?.disconnect();} catch {}
    setVoiceActive(take,false);
  }

  function close(session,state,message,code) {
    if (current!==session) return;
    current=null;
    clearTimeout(session.startTimer);
    park(session);
    session.retained=null;
    session.controller?.abort();
    for (const track of session.stream?.getTracks()||[]) {
      track.removeEventListener?.('ended',session.onEnded);
      track.stop();
    }
    if (session.node) {
      session.node.port.onmessage=null;
      try {session.node.disconnect();} catch {}
    }
    try {session.gain?.disconnect();} catch {}
    if (session.audio&&session.audio.state!=='closed') void session.audio.close().catch(()=>{});
    session.resolveReady(false);
    emit(state,message,code?{code}:{});
  }

  function stop() {
    if (current) close(current,'idle','');
  }

  function pause() {
    const session=current;
    if (!session) return false;
    session.paused=true;
    park(session);
    session.retained=null;
    session.controller?.abort();
    session.controller=null;
    return true;
  }

  function beginTake(mode) {
    const session=current;
    if (!session||session.take||session.controller) return false;
    session.paused=false;
    session.retained=null;
    if (!session.source) return true;
    if (session.audio.state!=='running'||session.stream.getTracks().some(track=>track.readyState==='ended')) {
      close(session,'error','麦克风已断开，请重新开启语音对话。','device_disconnected');
      return false;
    }
    clearTimeout(session.playbackTimer);
    session.playbackTimer=null;
    const take={mode,echoLevel:0,noiseLevel:.006,outro:false};
    resetTake(take);
    session.take=take;
    try {
      session.source.connect(session.node);
      for (const track of session.stream.getTracks()) track.enabled=true;
    } catch {
      close(session,'error','麦克风已断开，请重新开启语音对话。','device_disconnected');
      return false;
    }
    if (mode==='question') emit('listening','正在听 · 中英自动识别');
    return true;
  }

  const listen=()=>beginTake('question');
  function listenForInterruption() {
    const tracks=current?.stream?.getAudioTracks?.()??current?.stream?.getTracks()??[];
    // Without echo cancellation the speaker could start an unintended new question.
    if (tracks.some(track=>track.getSettings?.()?.echoCancellation===false)) return false;
    return beginTake('interrupt');
  }

  function armQuestionLimit(session,take) {
    if (!take.timer) take.timer=setTimeout(()=>{if (session.take===take) void finish();},maxTurnSeconds*1000);
  }

  function acceptInterruption(session,take) {
    const notify=!take.outro;
    clearTimeout(session.playbackTimer);
    session.playbackTimer=null;
    take.mode='question';
    armQuestionLimit(session,take);
    if (notify) onInterrupt();
    if (current===session&&session.take===take) {
      setVoiceActive(take,true);
      emit('listening','正在听 · 中英自动识别');
    }
  }

  function finishPlayback() {
    const session=current;
    const take=session?.take;
    if (!session||session.controller||session.retained||session.playbackTimer||(take&&take.mode!=='interrupt')) return;
    if (take) take.outro=true;
    session.playbackTimer=setTimeout(()=>{
      session.playbackTimer=null;
      if (current!==session||session.take!==take||session.paused) return;
      if (!take) {listen();return;}
      if (take.voicedSamples<session.audio.sampleRate*.09) resetTake(take);
      take.mode='question';
      if (take.voicedSamples) armQuestionLimit(session,take);
      emit('listening','正在听 · 中英自动识别');
    },echoTailMilliseconds);
  }

  function wake() {
    const audio=current?.audio;
    if (!audio||audio.state==='closed') return false;
    if (audio.state==='running') return true;
    try {void Promise.resolve(audio.resume()).catch(()=>{});return true;}
    catch {return false;}
  }

  async function finish() {
    const session=current;
    const take=session?.take;
    if (!take||take.mode!=='question') return false;
    park(session);
    if (take.voicedSamples<session.audio.sampleRate*minVoiceSeconds) {
      emit('waiting','没有听清，请再说一次。',{code:'no_speech'});
      return false;
    }
    try {
      const audio=pcm16Base64(take.chunks,session.audio.sampleRate,maxTurnSeconds);
      take.chunks.length=0;
      return recognize(session,{audio,requestId:crypto.randomUUID()});
    } catch {
      emit('waiting','录音未能保存，请再说一次。',{code:'device_unavailable'});
      return false;
    }
  }

  async function recognize(session,recording) {
    const controller=new AbortController();
    session.controller=controller;
    emit('transcribing','正在识别…');
    try {
      const result=await transcribe(recording.audio,{signal:controller.signal,requestId:recording.requestId,onRetry:()=>{
        if(current===session&&!controller.signal.aborted)emit('transcribing','正在重连');
      }});
      if(current!==session||controller.signal.aborted)return false;
      const text=typeof result?.text==='string'?result.text.trim():'';
      session.controller=null;
      if (!text) {
        emit('waiting','没有听清，请再说一次。',{code:'no_speech'});return false;
      }
      onTranscript(text.slice(0,4000));return true;
    } catch (error) {
      if(current!==session||controller.signal.aborted)return false;
      session.controller=null;
      const code=error?.code||'unavailable';
      if(keepTranscriptionForRetry(recording,code)){
        session.retained=recording;
        emit('waiting','录音已保留，点一下即可重试。',{code,canRetry:true});
      }else emit('waiting',error?.message||'语音识别失败，请重试。',{code:code==='transcription_empty'?'no_speech':code});
      return false;
    } finally {
      if (session.controller===controller) session.controller=null;
    }
  }

  function retryTranscription() {
    const session=current,recording=session?.retained;
    if(!recording||session.controller||session.take)return Promise.resolve(false);
    session.retained=null;
    return recognize(session,recording);
  }

  function monitorPlayback(session,take,chunk,rate) {
    const level=acRms(chunk);
    const seconds=chunk.length/rate;
    const reference=getPlaybackLevel();
    const rated=Number.isFinite(reference)&&reference>=0;
    // AEC handles the speaker path. The recent outbound envelope accounts for
    // low-level lagged leakage that can still reach the capture worklet.
    const outbound=rated?Math.min(.054,reference*.25):0;
    take.echoLevel=Math.max(outbound,take.echoLevel*Math.exp(-seconds/.18));
    const threshold=Math.max(rated?.019:.025,take.noiseLevel*2.8,take.echoLevel);
    const speaking=level>threshold;
    if (!speaking&&!take.voicedSamples) {
      take.noiseLevel+=(Math.min(level,.026)-take.noiseLevel)*(1-Math.exp(-seconds/.45));
      keepPreRoll(take,chunk,rate*interruptionPreRollSeconds);
      return;
    }
    appendChunk(take,chunk,speaking);
    if (take.voicedSamples>=rate*(rated?.185:.22)) {
      acceptInterruption(session,take);
    } else if (take.samples-take.lastVoiceSample>=rate*interruptionGapSeconds) {
      resetTake(take);
      keepPreRoll(take,chunk,rate*interruptionPreRollSeconds);
    }
  }

  function capture(session,chunk) {
    const take=session.take;
    if (current!==session||!take||!(chunk instanceof Float32Array)||!chunk.length||chunk.length>4096) return;
    const rate=session.audio.sampleRate;
    if (take.mode==='interrupt') {monitorPlayback(session,take,chunk,rate);return;}
    const speaking=isVoice(chunk);
    if (!speaking&&!take.voicedSamples) {
      keepPreRoll(take,chunk,rate*preRollSeconds);
      return;
    }
    appendChunk(take,chunk,speaking);
    if (take.voicedSamples>=rate*minVoiceSeconds) {
      armQuestionLimit(session,take);
      setVoiceActive(take,true);
    }
    // Drop a brief noise spike instead of sending it or retaining its audio.
    // Keep more thinking time for a tentative start or a short interjection.
    const endPauseSeconds=take.voicedSamples>=rate*.5 ? .9 : 1.25;
    const paused=take.samples-take.lastVoiceSample>=rate*endPauseSeconds;
    if (paused&&take.voicedSamples<rate*minVoiceSeconds) {
      clearTimeout(take.timer);
      take.timer=null;
      resetTake(take);
      return;
    }
    if (paused||take.samples>=rate*maxTurnSeconds) void finish();
  }

  function start() {
    if (current) return Promise.resolve(false);
    if (!supported) {
      emit('error','此浏览器暂不支持课堂语音。');
      return Promise.resolve(false);
    }
    const session={paused:false};
    const ready=new Promise(resolve=>{session.resolveReady=resolve;});
    current=session;
    emit('starting','正在开启麦克风…');
    if (current!==session) return ready;
    session.onEnded=()=>close(session,'error','麦克风已断开，请重新开启语音对话。','device_disconnected');
    // The browser owns the permission prompt; a student may need time to
    // find it in the headset. Muting or leaving still cancels this session.
    session.startTimer=setTimeout(()=>{
      if (current===session) emit('starting','请在浏览器或头显中允许使用麦克风。',{code:'permission_pending'});
    },15000);
    let streamPromise, resumed;
    try {
      session.audio=new Audio();
      resumed=Promise.resolve(session.audio.resume()).then(()=>true,()=>false);
      streamPromise=env.navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false,
      });
    } catch {
      close(session,'error','未能开启麦克风，请检查录音权限。','device_unavailable');
      return ready;
    }
    void (async()=>{
      try {
        const stream=await streamPromise;
        if (current!==session) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        session.stream=stream;
        clearTimeout(session.startTimer);
        session.startTimer=setTimeout(()=>{
          const needsTap=session.audio.state!=='running';
          close(session,'error',needsTap?'麦克风已获允许，轻触教室恢复声音。':'录音组件载入较慢，请重新开启语音对话。',
            needsTap?'audio_activation':'device_unavailable');
        },15000);
        for (const track of stream.getTracks()) {
          track.enabled=false;
          track.addEventListener?.('ended',session.onEnded,{once:true});
        }
        const audioReady=await resumed;
        if (current!==session) return;
        if (!audioReady||session.audio.state!=='running') {
          close(session,'error','麦克风已获允许，轻触教室恢复声音。','audio_activation');
          return;
        }
        await session.audio.audioWorklet.addModule(new URL('./dictation-capture.js?v=quiet-input-33',import.meta.url));
        if (current!==session) return;
        session.source=session.audio.createMediaStreamSource(stream);
        session.node=new env.AudioWorkletNode(session.audio,'boundless-dictation-capture');
        session.node.port.onmessage=event=>capture(session,event.data);
        session.gain=session.audio.createGain();
        session.gain.gain.value=0;
        session.node.connect(session.gain);
        session.gain.connect(session.audio.destination);
        clearTimeout(session.startTimer);
        session.resolveReady(session.paused||listen());
      } catch (error) {
        const denied=error?.name==='NotAllowedError'||error?.name==='SecurityError';
        close(session,'error',denied
          ? '麦克风未获允许，请在浏览器设置中允许录音。'
          : '麦克风暂不可用，请重新开启语音对话。',denied?'permission_denied':'device_unavailable');
      }
    })();
    return ready;
  }

  return {supported,start,listen,listenForInterruption,finishPlayback,wake,pause,stop,finish,retryTranscription,get active(){return Boolean(current);}};
}
