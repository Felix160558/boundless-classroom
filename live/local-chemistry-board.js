import {lookupBoardMolecule,recognizeBoardMolecule,selectCircledInk,strokesAtEraser} from './board-chemistry.js?v=chemboard-library-103';

const MAX_MODELS=3, MAX_STROKES=1000, MAX_POINTS=40000, MAX_STROKE_POINTS=512;
const clamp=(number,min,max)=>Math.min(max,Math.max(min,number));

// Keep input and output in normalized board coordinates, regardless of whether
// the stroke came from a screen pointer or a controller ray.
function normalizePath(points){
  if (!Array.isArray(points)||!points.length) return [];
  const count=Math.min(points.length,MAX_STROKE_POINTS), path=[];
  for(let i=0;i<count;i++){
    const point=points[Math.round(i*(points.length-1)/Math.max(1,count-1))];
    const x=point?.x??point?.[0],y=point?.y??point?.[1];
    if (!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1) return [];
    const last=path.at(-1);
    if(!last||Math.hypot(x-last[0],y-last[1])>=.0005) path.push(Object.freeze([x,y]));
  }
  return Object.freeze(path);
}

export function createLocalChemistryBoard({onChange=()=>{},onNotice=()=>{}}={}){
  const strokes=new Map();
  let models=[],pointCount=0,revision=0,pending=null,sequence=0;
  const nextId=prefix=>`ink-${prefix}-${++sequence}`;
  const snapshot=()=>({strokes:[...strokes.values()],models:[...models]});
  const publish=()=>onChange(snapshot());
  function notify(code,text='',ids=[]){
    const detail={code,text,ids:[...ids]};
    onNotice(detail);
    return detail;
  }
  function cancel(){revision++;pending=null;}
  function clear(){
    cancel();
    if(!strokes.size&&!models.length)return;
    strokes.clear();models=[];pointCount=0;
    publish();
  }
  function addModel(target,{text,ids,ambiguous}){
    if(target.revision!==revision||!target.strokes.every(id=>strokes.has(id)))return {code:'cancelled'};
    if(models.length>=MAX_MODELS)return notify('chemistry_full',text,ids);
    const source=new Set(target.strokes);
    if(models.some(model=>model.strokes.some(id=>source.has(id))))return notify('ink_already_linked',text,ids);
    if(ambiguous || ids.length!==1){
      pending=target;
      return notify(ids.length?'ambiguous':'no_match',text,ids);
    }
    pending=null;
    models.push(Object.freeze({key:nextId('model'),id:ids[0],strokes:target.strokes}));
    publish();
    return target.revision===revision?notify('added',text,ids):{code:'cancelled'};
  }
  function hideModel(key){
    const remaining=models.filter(model=>model.key!==key);
    if(remaining.length===models.length)return false;
    models=remaining;
    publish();
    return true;
  }
  function selectFormula(text){
    if(!pending)return notify('no_selection');
    return addModel(pending,lookupBoardMolecule(text));
  }

  async function applyStroke(rawPath,{erase=false,aspect=2,color='#243447',width=3}={}){
    const path=normalizePath(rawPath);
    if(!path.length)return {code:'noop'};
    const ratio=Number.isFinite(aspect)?clamp(aspect,.2,10):2;
    if(erase){
      const removed=new Set(strokesAtEraser(path,strokes.values(),ratio));
      if(!removed.size)return {code:'noop'};
      cancel();
      for(const id of removed){
        pointCount-=strokes.get(id).points.length;
        strokes.delete(id);
      }
      models=models.filter(model=>!model.strokes.some(id=>removed.has(id)));
      publish();
      return {code:'erased'};
    }
    cancel();
    const selected=selectCircledInk(path,strokes.values(),ratio);
    if(selected?.length){
      const target={revision,strokes:Object.freeze(selected.map(stroke=>stroke.id))};
      const selectedIds=new Set(target.strokes);
      if(models.some(model=>model.strokes.some(id=>selectedIds.has(id))))return notify('ink_already_linked');
      if(models.length>=MAX_MODELS)return notify('chemistry_full');
      notify('recognizing');
      let result;
      try{result=await recognizeBoardMolecule(selected,ratio);}
      catch{result={text:'',ids:[]};}
      return addModel(target,result);
    }
    if(strokes.size>=MAX_STROKES||pointCount+path.length>MAX_POINTS)return notify('board_full');
    const id=nextId('stroke');
    strokes.set(id,Object.freeze({id,points:path,color:/^#[a-f\d]{6}$/i.test(color)?color:'#243447',
      width:Number.isFinite(width)?clamp(width,1,16):3}));
    pointCount+=path.length;
    publish();
    return {code:'stroke'};
  }

  return {applyStroke,selectFormula,hideModel,cancel,clear,
    get strokes(){return [...strokes.values()];},
    get models(){return [...models];}};
}
