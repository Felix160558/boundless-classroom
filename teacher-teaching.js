import {MOLECULE_CATALOG} from './molecule-catalog.js?v=chemboard-library-103';

const boardWords=/白板|黑板|板书|图中|图上|图里|这(?:幅|张|个)图|\b(?:whiteboard|blackboard)\b|\b(?:on|at|to) the board\b|\b(?:this|the) (?:diagram|figure|graph|chart|slide)\b/i;
const protonTransferWords=/从.{0,12}(?:转移|转给|移向|交给|移到|到了?)|(?:质子|氢离子|H[⁺+]).{0,16}(?:转移|移向|移到|给了|传给)|\b(?:transfers?|transferred|passes?|moves?|gives?|donates?|accepts?|takes?|loses?)\s+(?:(?:a|one|the|its)\s+)?(?:proton|H[⁺+])|\b(?:proton|H[⁺+]) (?:is transferred|moves|passes|goes)/i;
const moleculeWords=/分子(?:模型|结构)|[这那](?:两|几)?[个种]分子|(?:这个|眼前的|看|观察|转动)\s*(?:三维|3D)?\s*模型|分子.{0,12}在你面前|键角|两条键.{0,5}夹角|极性箭头|\b(?:molecular model|ball[- ]and[- ]stick|this molecule|bond angle|net (?:dipole|arrow))\b/i;
const explicitModelWords=/(?:三维|3D|眼前的|手里的|这个|那个)\s*(?:分子)?模型|(?:旋转|转动|拿起).{0,8}模型|\b(?:3d|molecular|ball[- ]and[- ]stick|this) model\b/i;
const commonWords=new Set(('a an and are as at be by for from has have in into is it of on or that the their these this to we with you our your first then now look this point ideas key example important question remember together consider '+
  '我们 这个 这是 一个 一起 记住 看看 一下 下面 首先 然后 今天 这里 可以 因为 所以 比如 例如').split(/\s+/));
const normalize=text=>text.normalize('NFKC').toLowerCase();
function speechSeconds(text){
  return (text.match(/[\u3400-\u9fff]/g)||[]).length*.22
    +(text.match(/[\p{L}\p{N}]+/gu)||[]).filter(token=>!/[\u3400-\u9fff]/.test(token)).length*.31;
}

// Keep source offsets for browser word-boundary events. Adjacent Han pairs also work on XR browsers
// without word segmentation dictionaries. Normalize formula subscripts only after finding their offset.
function boardTerms(text){
  const terms=[];
  for(const match of text.matchAll(/\p{Script=Han}+|[\p{Script=Latin}\p{N}]+(?:[.．]\p{N}+)?/gu)){
    const run=match[0];
    if(/^\p{Script=Han}/u.test(run)){
      for(let i=0;i<run.length-1;i++){
        const key=run.slice(i,i+2);
        if(!commonWords.has(key))terms.push({key,index:match.index+i});
      }
    }else{
      const key=normalize(run);
      if(!commonWords.has(key))terms.push({key,index:match.index});
    }
  }
  return terms;
}

function boardContentIndex(text,notes){
  if(!notes)return null;
  const {title,points=[],visual}=notes;
  const labels=[visual?.center,...(visual?.labels??[]),
    ...(visual?.marks??[]).filter(mark=>mark[0]==='label').map(mark=>mark[3])];
  const spoken=boardTerms(text);
  const keywords=new Set();
  for(const label of [title,...labels]){
    if(typeof label!=='string')continue;
    const terms=boardTerms(label);
    for(const {key} of terms){
      if(key.length>=8 || terms.length===1 && key.length>=2)keywords.add(key);
    }
  }
  const content=new Set();
  for(const phrase of [title,...labels,...points]){
    if(typeof phrase==='string')for(const {key} of boardTerms(phrase))content.add(key);
  }
  let first=null;
  for(const term of spoken){
    if(!content.has(term.key))continue;
    if(first && term.index-first.index<=48 && first.key!==term.key)return first.index;
    if(keywords.has(term.key)||(/\d/.test(term.key)&&term.key.length>=2))return term.index;
    first=term;
  }
  return null;
}

// One indication per answer, with a speech cue for an animated board diagram.
export function teachingCue(text,{ids=[],board=false,modelShown=false,notes,boardVisual=notes?.visual?.kind}={}){
  if(typeof text!=='string'||!text.trim())return null;
  const proton=boardVisual==='proton-transfer';
  const explicitBoard=board?boardWords.exec(text):null;
  const contentIndex=board?boardContentIndex(text,notes):null;
  const boardMention=proton?(protonTransferWords.exec(text)??{index:contentIndex??0})
    :explicitBoard??(contentIndex===null?null:{index:contentIndex});
  const modelMention=ids.length?moleculeWords.exec(text):null;
  const explicitModel=ids.length?explicitModelWords.exec(text):null;
  const useModel=!proton && (explicitModel && (!explicitBoard||explicitModel.index<explicitBoard.index)
    || modelMention && (!boardMention||explicitBoard&&modelMention.index<explicitBoard.index));
  if(!useModel&&!boardMention&&!modelShown)return null;

  const kind=useModel||!boardMention?'model':'board';
  if(kind==='model'&&!ids.length)return null;
  const index=(kind==='model'?(explicitModel??modelMention):boardMention)?.index??0;
  const nearby=normalize(text.slice(Math.max(0,index-44),index+70));
  const named=ids.filter(id=>{
    const molecule=MOLECULE_CATALOG[id];
    return molecule&&[molecule.englishName,molecule.name,molecule.formula]
      .some(name=>name&&name.length>1&&nearby.includes(normalize(name)));
  });
  // Real word boundaries take priority. The clone's audio clock can drive an
  // approximate text position when the service supplies audio alone.
  const seconds=speechSeconds(text.slice(0,index));
  return {kind,id:kind==='model'?(ids.length===1?ids[0]:named.length===1?named[0]:null):null,index,
    openingSeconds:seconds<=2.6?Math.max(.12,seconds):null,approxSeconds:seconds,
    fraction:Math.min(.98,seconds/Math.max(.1,speechSeconds(text))),
    ...(proton?{visual:boardVisual}:{})};
}
