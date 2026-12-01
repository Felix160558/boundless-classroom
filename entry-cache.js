const panel=document.getElementById('entry-cache');
const status=document.getElementById('entry-cache-status');
const progress=document.getElementById('entry-cache-progress');
const percent=document.getElementById('entry-cache-percent');
const labels={
  classroom:'Lighting the classroom',
  reservation:'Opening the common room',
  avatars:'Unpacking the avatars',
};

function within(promise,milliseconds,fallback){
  let timer;
  return Promise.race([
    promise,
    new Promise(resolve=>{timer=setTimeout(resolve,milliseconds,fallback);}),
  ]).finally(()=>clearTimeout(timer));
}

function showResult(failed){
  if(!panel)return;
  status.textContent=failed?'Loading the rest as you go':'All set';
  if(failed){
    progress.hidden=true;
    percent.hidden=true;
  }else{
    progress.value=100;
    percent.textContent='100%';
  }
  setTimeout(()=>{
    panel.dataset.leaving='';
    setTimeout(()=>{panel.hidden=true;},320);
  },failed?2000:650);
}

async function prepare(){
  try{
    if(!('serviceWorker' in navigator)||!('caches' in globalThis)||!isSecureContext){
      if(panel)panel.hidden=true;
      return;
    }
    if(panel)panel.hidden=false;
    const workers=navigator.serviceWorker;
    const url=new URL('./resource-cache-worker.js',import.meta.url);
    const scope=new URL('./',url).href;
    const registration=await within(workers.register(url,{scope,updateViaCache:'none'}),12000,null);
    const ready=registration&&(registration.active?registration:await within(workers.ready,12000,null));
    const worker=ready?.active;
    if(!worker||worker.scriptURL!==url.href){showResult(true);return;}

    const channel=new MessageChannel();
    channel.port1.onmessage=({data})=>{
      if(data?.type==='complete'){
        channel.port1.close();
        showResult(Boolean(data.failed));
        return;
      }
      if(!panel||data?.type!=='progress'||!(data.total>0))return;
      const label=labels[data.group];
      if(label&&status.textContent!==label)status.textContent=label;
      const value=Math.max(0,Math.min(99,Math.floor(data.loaded/data.total*100)));
      if(progress.value!==value||!progress.hasAttribute('value')){
        progress.value=value;
        percent.textContent=value+'%';
      }
    };
    channel.port1.onmessageerror=()=>{channel.port1.close();showResult(true);};
    worker.postMessage({type:'prepare-static-resources'},[channel.port2]);
  }catch{
    showResult(true);
  }
}

const script=document.querySelector('script[type="module"][data-app]');
// Give a new worker a short chance to claim the page. The application opens
// even if browser policy or network latency keeps the worker from starting.
await within(prepare(),1800);
if(script)await import(new URL(script.dataset.app,document.baseURI).href);
