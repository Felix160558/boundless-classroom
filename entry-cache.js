const panel=document.getElementById('entry-cache');
const status=document.getElementById('entry-cache-status');
const progress=document.getElementById('entry-cache-progress');
const percent=document.getElementById('entry-cache-percent');
const english=document.documentElement.lang.startsWith('en');
const labels=english?{
  classroom:'Preparing the home and AI classroom',
  reservation:'Preparing Reservation and classrooms',
  avatars:'Preparing avatars and models',
}:{
  classroom:'正在准备首页和猫老师教室',
  reservation:'正在准备 Reservation 和多人教室',
  avatars:'正在准备角色与模型',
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
  status.textContent=english?(failed?'Some resources will load on demand':'Resources are ready'):
    (failed?'部分资源将在使用时加载':'资源已准备好');
  if(failed){progress.hidden=true;percent.hidden=true;}
  setTimeout(()=>{panel.hidden=true;},failed?2100:650);
}

async function prepare(){
  try{
    if(!('serviceWorker' in navigator)||!('caches' in globalThis)||!isSecureContext){
      if(panel)panel.hidden=true;
      return;
    }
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
      const value=Math.max(0,Math.min(100,Math.floor(data.loaded/data.total*100)));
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
