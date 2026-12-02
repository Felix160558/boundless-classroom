import {MOLECULE_CATALOG} from './molecule-catalog.js?v=chemboard-library-103';

const boardWords=/白板|黑板|\b(?:whiteboard|blackboard)\b|\b(?:on|at|to) the board\b/i;
const protonTransferWords=/从.{0,12}(?:转移|转给|移向|交给|移到|到了?)|(?:质子|氢离子|H[⁺+]).{0,16}(?:转移|移向|移到|给了|传给)|\b(?:transfers?|transferred|passes?|moves?|gives?|donates?|accepts?|takes?|loses?)\s+(?:(?:a|one|the|its)\s+)?(?:proton|H[⁺+])|\b(?:proton|H[⁺+]) (?:is transferred|moves|passes|goes)/i;
const moleculeWords=/分子(?:模型|结构)|[这那](?:两|几)?[个种]分子|(?:这个|眼前的|看|观察|转动)\s*(?:三维|3D)?\s*模型|分子.{0,12}在你面前|键角|两条键.{0,5}夹角|极性箭头|\b(?:molecular model|ball[- ]and[- ]stick|this molecule|bond angle|net (?:dipole|arrow))\b/i;
const normalize=text=>text.normalize('NFKC').toLowerCase();
function speechSeconds(text){
  return (text.match(/[\u3400-\u9fff]/g)||[]).length*.22
    +(text.match(/[\p{L}\p{N}]+/gu)||[]).filter(token=>!/[\u3400-\u9fff]/.test(token)).length*.31;
}

// One indication per answer, with a speech cue for an animated board diagram.
export function teachingCue(text,{ids=[],board=false,modelShown=false,boardVisual}={}){
  if(typeof text!=='string'||!text.trim())return null;
  const proton=boardVisual==='proton-transfer';
  const boardMention=proton?(protonTransferWords.exec(text)??{index:0}):(board?boardWords.exec(text):null);
  const modelMention=ids.length?moleculeWords.exec(text):null;
  const useModel=!proton&&modelMention&&(!boardMention||modelMention.index<boardMention.index);
  if(!useModel&&!boardMention&&!modelShown)return null;

  const kind=useModel||!boardMention?'model':'board';
  if(kind==='model'&&!ids.length)return null;
  const index=(kind==='model'?modelMention:boardMention)?.index??0;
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
    openingSeconds:seconds<=2.6?Math.max(.12,seconds):null,
    fraction:Math.min(.98,seconds/Math.max(.1,speechSeconds(text))),
    ...(proton?{visual:boardVisual,approxSeconds:seconds}:{})};
}
