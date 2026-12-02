import {prepareNextFortune,resourceWorker} from './live/fortune-preload.js?v=folio-ready-105';

const panel=document.getElementById('entry-cache');
const status=document.getElementById('entry-cache-status');
const progress=document.getElementById('entry-cache-progress');
const percent=document.getElementById('entry-cache-percent');
const labels={
  classroom:'Lighting the classroom',
  reservation:'Opening the common room',
  avatars:'Unpacking the avatars',
};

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
  // Navigation and the Draw controls stay available throughout both transfers.
  const draw=prepareNextFortune();
  const staticFiles={loaded:0,total:0,done:false,failed:false,group:null};
  let finished=false,previous=0;
  if(panel)panel.hidden=false;

  function render(){
    if(!panel||finished)return;
    const media=draw.stats();
    if(staticFiles.done&&media.done){
      finished=true;showResult(staticFiles.failed||media.failed);return;
    }
    if(!staticFiles.done&&!staticFiles.total)return;
    const bytes=staticFiles.total+media.total;
    if(bytes){
      const measured=Math.floor((staticFiles.loaded+media.loaded)/bytes*100);
      const value=Math.min(99,Math.max(previous,measured));
      if(!progress.hasAttribute('value')||value!==previous){
        progress.value=value;percent.textContent=value+'%';
      }
      previous=value;
    }
    const label=staticFiles.done?'Preparing the draw':labels[staticFiles.group];
    if(label&&status.textContent!==label)status.textContent=label;
  }
  const off=panel?draw.subscribe(render):null;
  void draw.media.then(()=>off?.());
  function finish(failed){
    staticFiles.done=true;staticFiles.failed=Boolean(failed);staticFiles.loaded=staticFiles.total;render();
  }
  try{
    const worker=await resourceWorker();
    if(!worker){finish(true);return;}
    const channel=new MessageChannel();
    channel.port1.onmessage=({data})=>{
      if(data?.type==='complete'){
        channel.port1.close();finish(data.failed);return;
      }
      if(data?.type==='progress'&&data.total>0){
        Object.assign(staticFiles,{loaded:data.loaded,total:data.total,group:data.group});
        render();
      }
    };
    channel.port1.onmessageerror=()=>{channel.port1.close();finish(true);};
    worker.postMessage({type:'prepare-static-resources'},[channel.port2]);
  }catch{finish(true);}
}

void prepare();
