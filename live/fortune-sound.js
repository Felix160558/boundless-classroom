// Short, dry contact sounds for the physical folio. The fifteen original
// silent films keep their own timing and do not need an audio track or fetch.
const glassModes = {
  super:    [[607,.075],[1243,.038],[1856,.017]],
  tongming: [[892,.061],[1346,.032],[2159,.016]],
  luming:   [[778,.060],[1611,.026],[2247,.013]],
};
const darkAir = {
  nifeng:780, weideng:580, weidu:710, chixin:660, weijie:620,
  houyu:495, yunchui:420, weihen:535, rest:345,
};

export function createFortuneSound() {
  let ctx=null, master=null, grain=null, armed=false, dead=false;
  let delayed=null,resuming=null,sleepTimer=0,sleeping=false,epoch=0;
  const voices=new Set();
  const ms=()=>globalThis.performance?.now?.()??Date.now();

  function setup() {
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if(!Audio)return false;
    try{ctx=new Audio({latencyHint:'interactive'});}catch{ctx=new Audio();}
    master=ctx.createGain();master.gain.value=.68;master.connect(ctx.destination);
    // A single short buffer supplies all friction. Start offsets are varied
    // inside it and no source loops, including a held needle or card.
    grain=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.78),ctx.sampleRate);
    const samples=grain.getChannelData(0);let seed=731897;
    for(let i=0;i<samples.length;i++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;samples[i]=seed/2147483648-1;
    }
    return true;
  }

  // The input handler calls this synchronously during an actual user gesture.
  // None of the automatic animation callbacks can start or resume a context.
  function unlock(){
    if(dead||globalThis.document?.hidden)return;
    try{
      if(!ctx&&!setup())return;
      clearTimeout(sleepTimer);sleepTimer=0;armed=true;
      if(ctx.state==='running'&&!sleeping)return;
      if(resuming)return;
      const token=epoch;
      sleeping=false;
      resuming=Promise.resolve(ctx.resume()).then(()=>{
        if(dead||token!==epoch)return;
        resuming=null;
        const next=delayed;delayed=null;
        if(next&&ms()-next.at<180&&armed&&ctx.state==='running')cue(next.draw);
      },()=>{if(token===epoch){resuming=null;delayed=null;}});
    }catch{armed=false;}
  }

  function stopVoice(v){
    if(v.stopping)return;
    v.stopping=true;
    const now=ctx.currentTime,until=now+.018;
    v.gate.gain.setValueAtTime(1,now);
    v.gate.gain.linearRampToValueAtTime(0,until);
    for(const source of v.sources){try{source.stop(until);}catch{}}
  }

  function cue(draw){
    if(!armed||dead||!ctx||globalThis.document?.hidden)return;
    if(ctx.state!=='running'||sleeping){
      if(resuming)delayed={at:ms(),draw};return;
    }
    const gate=ctx.createGain(),v={gate,sources:new Set(),stopping:false};
    gate.connect(master);voices.add(v);
    const start=ctx.currentTime+.003;

    // Each source owns its envelope and any filter. On completion (including
    // cancellation) no nodes from that event remain attached to the mixer.
    function play(source,filter,delay,length,level,attack,offset){
      const from=start+delay,to=from+length,env=ctx.createGain();
      const peak=from+Math.min(attack,length*.45);
      env.gain.setValueAtTime(.00001,from);
      env.gain.linearRampToValueAtTime(level,peak);
      env.gain.exponentialRampToValueAtTime(.00001,to);
      if(filter){source.connect(filter);filter.connect(env);}else source.connect(env);
      env.connect(gate);v.sources.add(source);
      source.onended=()=>{
        source.onended=null;source.disconnect();filter?.disconnect();env.disconnect();
        v.sources.delete(source);
        if(!v.sources.size){gate.disconnect();voices.delete(v);}
      };
      if(offset===undefined)source.start(from);else source.start(from,offset);
      source.stop(to+.002);
    }
    function band(delay,length,from,to,q,level,attack=.012){
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
      source.buffer=grain;filter.type='bandpass';filter.Q.value=q;
      filter.frequency.setValueAtTime(from,start+delay);
      filter.frequency.exponentialRampToValueAtTime(to,start+delay+length);
      play(source,filter,delay,length,level,attack,.01+Math.random()*.22);
    }
    function mode(delay,length,hz,tail,level,attack=.002){
      const source=ctx.createOscillator();source.type='sine';
      source.frequency.setValueAtTime(hz,start+delay);
      source.frequency.exponentialRampToValueAtTime(tail,start+delay+length);
      play(source,null,delay,length,level,attack);
    }
    draw(band,mode);
    if(!v.sources.size){gate.disconnect();voices.delete(v);}
  }

  function lift(){
    cue((band,mode)=>{
      band(0,.105,1020,1640,.75,.24,.015);
      band(.037,.123,2480,1240,.88,.14,.015);
      mode(.004,.039,204,164,.048);
    });
  }
  function flick(speed=5){
    const effort=Math.max(0,Math.min(1,(Math.abs(Number(speed)||0)-2)/9));
    cue((band,mode)=>{
      const touch=.77+.35*effort;
      band(0,.067,2330,1030,1.02,.22*touch,.003);
      band(.020,.091,930+260*effort,620,.92,.12*touch,.007);
      mode(.007,.10,582,576,.098*touch);
      mode(.008,.16+effort*.032,1277,1261,.041*touch);
      mode(.009,.065,2079,2059,.018*touch);
    });
  }
  function omen(id,maxSeconds=.46){
    const span=Math.min(.46,Math.max(0,Number(maxSeconds)||0));
    if(span<.065)return;
    cue((band,mode)=>{
      const glass=glassModes[id];
      if(glass){
        const offsets=[0,.021,.038];
        for(let i=0;i<glass.length;i++){
          const [hz,level]=glass[i],delay=offsets[i]*span/.46;
          mode(delay,span-delay,hz,hz*.997,level,.016);
        }
        band(0,span*.65,1120,1980,.72,.081,.027);
      }else if(id==='good'||id==='bloom'){
        const hz=id==='good'?727:615;
        mode(.004,span*.68,hz,hz*.992,.058,.010);
        band(0,span*.63,1310,id==='good'?1980:1810,.87,.14,.022);
      }else if(id==='wind'||darkAir[id]){
        const hz=darkAir[id]||1020;
        const heavy=id==='rest'||id==='yunchui'||id==='houyu';
        band(0,span,hz*.82,hz*1.23,.75,heavy?.29:.21,.035);
        band(span*.14,span*.72,hz*1.94,hz*1.17,1.05,heavy?.18:.12,.027);
        if(id==='weideng')mode(.005,span*.49,659,655,.026,.013);
      }
    });
  }
  function land(){
    cue((band,mode)=>{
      mode(0,.051,196,128,.114);
      band(.001,.045,1310,835,.72,.28,.002);
      band(.016,.109,2530,1390,.9,.19,.009);
      band(.043,.080,1220,880,.88,.12,.011);
    });
  }
  function quiet(){
    delayed=null;
    if(!ctx||dead)return;
    for(const v of voices)stopVoice(v);
  }
  function suspend(){
    if(!ctx||dead)return;
    quiet();armed=false;resuming=null;epoch++;
    clearTimeout(sleepTimer);
    const token=epoch;
    sleepTimer=setTimeout(()=>{
      if(dead||armed||token!==epoch||ctx.state!=='running')return;
      sleeping=true;
      try{Promise.resolve(ctx.suspend()).catch(()=>{});}catch{}
    },30);
  }
  function dispose(){
    if(dead)return;
    quiet();dead=true;armed=false;delayed=resuming=null;epoch++;
    clearTimeout(sleepTimer);
    if(ctx){
      master?.disconnect();
      try{Promise.resolve(ctx.close()).catch(()=>{});}catch{}
    }
    voices.clear();grain=null;master=null;ctx=null;
  }
  return {unlock,lift,flick,omen,land,quiet,suspend,dispose};
}
