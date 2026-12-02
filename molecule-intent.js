import {MOLECULE_CATALOG} from './molecule-catalog.js?v=chemboard-library-103';

// A deliberately small, deterministic tool router. Text remains ordinary chat;
// model replies never execute code or silently change the current scene.
const entries=Array.isArray(MOLECULE_CATALOG)?MOLECULE_CATALOG:Object.entries(MOLECULE_CATALOG).map(([id,value])=>({id,...value}));
const byId=new Map(entries.map(entry=>[entry.id,entry]));
const notation=value=>String(value||'').normalize('NFKC').replace(/[−–—]/g,'-');
const normalize=value=>notation(value).toLowerCase();
// Dictation can spell these classroom formulas out one letter at a time.
function questionText(value){
  return notation(value)
    .replace(/\bc\s*h\s*(?:four|四|4)(?![a-z0-9])/gi,'CH4')
    .replace(/\bn\s*h\s*(?:three|三|3)(?![a-z0-9])/gi,'NH3')
    .replace(/\bh\s*(?:two|二|2)\s*o\b/gi,'H2O')
    .replace(/\bc\s*o\s*(?:two\b|二|2)(?![a-z0-9])/gi,'CO2');
}
const modelHint=/(?:3\s*d|三维|立体|结构|构[型形]|形状|长什么样|球棍|模型|\bmodels?\b|\b(?:structures?|shape|geometry)\b)/i;
const displayVerb=/(?:展示|展现|显示|调出|呈现|换成|换为|换个|换|改用|改成|改为|给我看|看一下|看看|看一看|想看|\bshow\b|\bdisplay\b|\bview\b|\bsee\b|\blook at\b|\brender\b|\bload\b|\bswitch\b)/i;
const requestVerb=/(?:给我|给出|想要|需要|我要|我想|\bwant\b|\bneed\b|\bgive\b)/i;
const dipoleHint=/(?:偶极矩|偶极|极性箭头|合成箭头|净箭头|净极性|\bdipole(?:\s+moments?)?\b|\bnet\s+(?:arrow|dipole)\b)/i;
const hideVerb=/(?:隐藏|收起|关闭|关掉|去掉|移除|删除|清除|清空|拿走|不要|不需要|不用|别再|\bhide\b|\bremove\b|\bclear\b|\bclose\b|\bturn\s+off\b|\bwithout\b|\bdon['’]?t\s+(?:show|display)\b)/i;
const comparisons=/(?:比较|对比|并排|同时|一起|和|与|以及|、|\/|\bcompare\b|\bversus\b|\bvs\.?\b|\band\b)/i;
const aliases=new Map();
const caseSensitive=new Map();
for(const entry of entries){
  for(const raw of [entry.name,entry.englishName,entry.formula,entry.molecularFormula,...(entry.aliases||[])]){
    const name=normalize(raw).trim();if(!name)continue;
    if(!aliases.has(name))aliases.set(name,new Set());aliases.get(name).add(entry.id);
    // Unnumbered formulas collide with common words and element symbols (NO/no, CO/Co, HI/hi).
    if(/^(?:[A-Z][a-z]?){2,}$/.test(raw)){
      if(!caseSensitive.has(name))caseSensitive.set(name,new Set());
      caseSensitive.get(name).add(raw);
    }
  }
}

function validBoundary(text,start,end,alias,original){
  const before=text[start-1]||'',after=text[end]||'';
  if(/[a-z0-9]/.test(alias[0])&&/[a-z0-9]/.test(before))return false;
  if(/[a-z0-9]/.test(alias.at(-1))&&/[a-z0-9]/.test(after))return false;
  if(caseSensitive.has(alias)&&!caseSensitive.get(alias).has(original.slice(start,end)))return false;
  if(/^[a-z0-9]/.test(alias)&&/^[+^=\-≡#]/.test(after))return false;
  if(/^(?:hydrogen|nitrogen|oxygen|fluorine|chlorine|bromine|iodine)$/.test(alias)&&/^\s+(?:atom|ion)/.test(text.slice(end)))return false;
  if(['水','水分子','water','h2o'].includes(alias)){
    if(/[氨盐海重]$|\bheavy\s+$/i.test(text.slice(0,start)))return false;
    if(/^(?:分子)?(?:簇|团簇|二聚体|三聚体)|^\s*(?:cluster|dimer|trimer)/i.test(text.slice(end)))return false;
  }
  // Do not read water in fruit, benzene in an unlisted derivative, or methane
  // as the tail of dichloromethane. Longer known aliases are matched separately.
  if(/^[\u3400-\u9fff]$/.test(alias)&&after&&!/[的分气模型与和、，。？！?\s]/.test(after))return false;
  if(/[\u3400-\u9fff]/.test(alias[0])&&/[氟氯溴碘硝羟基甲乙丙丁戊己庚辛壬癸异环二三四五六七八九]/.test(before))return false;
  return true;
}

function negated(text,start){
  // A later positive replacement clause wins: “不要水，换成二氧化碳”.
  const prefix=text.slice(0,start).replace(/要不要/g,'是否').split(/[，,。.!?！？;；\n]|(?:而是|换成|换为|改成|改为|改用|只保留|保留|换|\binstead\b|\bbut\b|\brather\b)/i).at(-1);
  const negative=/(?:不要|不需要|不想|不用|无需|别|不展示|不显示|隐藏|收起|关闭|关掉|去掉|移除|删除|清除|拿走|\bhide\b|\bremove\b|\bclear\b|\bclose\b|\bdon['’]?t\b|\bdo\s+not\b|\bnot\b|\bwithout\b)/gi;
  let match,last=-1;while((match=negative.exec(prefix)))last=match.index;
  if(last<0)return false;
  const tail=prefix.slice(last);
  return tail.length<65&&!/(?:但是|不过|还是|我要|我想要|\bthen\b)/i.test(tail);
}

function mentions(original){
  const text=original.toLowerCase();
  const found=[];
  for(const [alias,ids] of aliases){
    let at=text.indexOf(alias);
    while(at!==-1){
      const end=at+alias.length;
      if(validBoundary(text,at,end,alias,original))found.push({start:at,end,alias,ids:[...ids],negative:negated(text,at)});
      at=text.indexOf(alias,end);
    }
  }
  // Formula/name duplicates at one span are one match; contained shorter names
  // must not create an extra model (e.g. an alcohol inside a longer alias).
  return found.filter(item=>!found.some(other=>other!==item&&other.start<=item.start&&other.end>=item.end&&other.end-other.start>item.end-item.start)).sort((a,b)=>a.start-b.start||b.end-a.end);
}

function requestedIds(found){
  const positives=found.filter(item=>!item.negative);
  const nonUniqueFormula=item=>item.ids.length===1&&byId.get(item.ids[0])?.uniqueFormula===false&&item.alias===normalize(byId.get(item.ids[0]).molecularFormula);
  const certain=new Set(positives.filter(item=>item.ids.length===1&&!nonUniqueFormula(item)).flatMap(item=>item.ids));
  const resolved=[];
  for(const item of positives){
    const overlap=item.ids.filter(id=>certain.has(id));
    const ids=item.ids.length>1&&overlap.length===1?overlap:item.ids;
    if(ids.length>1)return {ambiguous:ids};
    if(nonUniqueFormula(item)&&!overlap.length)return {ambiguous:ids};
    for(const id of ids)if(!resolved.includes(id))resolved.push(id);
  }
  return {ids:resolved};
}

function dipoleSupport(ids){
  const missing=ids.filter(id=>!['polar','zero'].includes(byId.get(id)?.dipole?.kind));
  return {supported:ids.length>missing.length,message:missing.length?`${missing.map(id=>byId.get(id)?.name||byId.get(id)?.formula||id).join('、')}的净偶极方向暂未标定，先保留结构模型，不绘制猜测的箭头。`:''};
}

export function resolveMoleculeIntent(input,current={ids:[],dipole:false}){
  const original=questionText(input).slice(0,5000).trim();
  const text=original.toLowerCase();
  if(!text)return {type:'none'};
  const currentIds=(current.ids||[]).filter(id=>byId.has(id)).slice(0,2);
  const found=mentions(original),request=requestedIds(found);
  const namedAlone=found.some(match=>match.start===0&&/^(?:分子)?[。.！!?？]*$/.test(text.slice(match.end)));
  const wantsDipole=dipoleHint.test(text),wantsModel=modelHint.test(text),wantsDisplay=displayVerb.test(text)||namedAlone;
  const hide=hideVerb.test(text);
  // “Do not show dipoles” means hide that overlay, not the molecule.
  const dipoleMatch=text.match(dipoleHint);
  const dipolePrefix=dipoleMatch?text.slice(0,dipoleMatch.index).split(/[，,。.!?！？;；\n]|(?:而是|换成|换为|改成|改为|改用|换|然后|\binstead\b|\bbut\b)/i).at(-1):'';
  const dipoleSuffix=dipoleMatch?text.slice(dipoleMatch.index+dipoleMatch[0].length):'';
  const hideDipole=wantsDipole&&(hideVerb.test(dipolePrefix)||/^(?:的)?(?:箭头)?\s*(?:收起|关闭|关掉|去掉|移除|隐藏|不要|\boff\b)/i.test(dipoleSuffix));
  if(request.ambiguous&&(wantsModel||wantsDisplay||wantsDipole)){
    const choices=request.ambiguous.map(id=>byId.get(id)?.name||id);
    if(choices.length===1)return {type:'ambiguous',ids:request.ambiguous,message:`仅凭这个分子式不能确定结构。库中有${choices[0]}，要展示它吗？`};
    return {type:'ambiguous',ids:request.ambiguous,message:`这个名称或分子式对应多种结构：${choices.join('、')}。请指定其中一种，我再展示对应模型。`};
  }
  let ids=request.ids||[];
  if(ids.length>2&&comparisons.test(text))return {type:'ambiguous',ids:ids.slice(0,2),message:'为了看清结构，当前最多并排展示两个分子。请指定这次想观察的两个。'};
  if(ids.length>1&&!comparisons.test(text))ids=ids.slice(-1);
  if(hideDipole){
    if(ids.length&&(wantsModel||wantsDisplay))return {type:'show',ids,dipole:false};
    return {type:'hideDipole',ids:currentIds,dipole:false};
  }
  if(!ids.length&&hide&&(wantsModel||found.length)){
    const negativeIds=new Set(found.filter(item=>item.negative).flatMap(item=>item.ids));
    if(negativeIds.size){
      const retained=currentIds.filter(id=>!negativeIds.has(id));
      if(retained.length===currentIds.length)return {type:'none'};
      return retained.length?{type:'show',ids:retained,dipole:!!current.dipole}:{type:'clear',ids:[],dipole:false};
    }
    return {type:'clear',ids:[],dipole:false};
  }
  if(ids.length&&(wantsModel||wantsDisplay||wantsDipole)){
    if(wantsDipole){
      const support=dipoleSupport(ids);
      return {type:'show',ids,dipole:support.supported,...(support.message?{message:support.message}:{})};
    }
    return {type:'show',ids,dipole:false};
  }
  if(wantsDipole&&(!found.length||found.every(item=>item.negative))){
    if(!currentIds.length)return {type:'unsupported',message:'先告诉我想观察哪个分子，例如“展示水分子的 3D 模型”，再为它显示偶极方向。'};
    const support=dipoleSupport(currentIds);
    return support.supported?{type:'dipole',ids:currentIds,dipole:true,...(support.message?{message:support.message}:{})}:{type:'unsupported',message:support.message};
  }
  // A clear model request must not pretend that an unlisted model appeared.
  if(wantsModel&&(wantsDisplay||requestVerb.test(text))){
    if(found.length&&found.every(item=>item.negative))return {type:'none'};
    if(currentIds.length&&/(?:这个|这些|它|当前|刚才|\bit\b|\bthese\b|\bcurrent\b)/.test(text))return {type:'show',ids:currentIds,dipole:!!current.dipole};
    return {type:'unsupported',message:'暂未识别到已收录的分子名称。可以说具体中文名、英文名或分子式；未收录的模型不会用其他结构代替。'};
  }
  return {type:'none'};
}

export function suggestedMolecules(reply,current={ids:[]}){
  const text=questionText(reply).slice(0,12000);
  // Suggestions stay optional buttons. Ordinary mentions in an answer are not
  // authority to replace the student's chosen molecule.
  const proposal=/(?:要不要|想不想|不妨|可以.{0,14}(?:看看|观察|展示|调出)|建议.{0,14}(?:看|观察)|\bwould\s+you\s+like\b|\bwe\s+(?:could|can)\s+(?:view|show|look)\b|\btry\s+(?:viewing|showing)\b)/i;
  const offered=[];
  for(const sentence of text.split(/[。！？!?\n]/)){
    if(!proposal.test(sentence)||!modelHint.test(sentence))continue;
    const result=requestedIds(mentions(sentence));if(result.ambiguous)continue;
    for(const id of result.ids||[])if(!offered.includes(id)&&!(current.ids||[]).includes(id))offered.push(id);
  }
  return offered.slice(0,2);
}

export function moleculeQuestion(question,intent,{scene,loaded,spoken=false,previousExchange=null}){
  const models=scene.ids.map(id=>byId.get(id)).filter(Boolean);
  const display=models.map(m=>{
    const details=[m.name,m.formula,m.geometry];
    if(scene.dipole)details.push(m.dipole?.kind==='zero'?'净偶极为零':m.dipole?.kind==='polar'?'有定性净极性箭头':'无已校准的净极性箭头');
    return details.filter(Boolean).join(' ');
  }).join('、');
  const state=display?(loaded?'已在教室展示':'已选中，画面尚待载入')+display:'当前未展示三维模型';
  const matched=mentions(questionText(question)).filter(item=>!item.negative).flatMap(item=>item.ids);
  const relevant=[...new Set([...matched,...scene.ids,'H2O','CH4','NH3','CO2','INORG_O2','BENZENE'])].slice(0,10);
  const examples=relevant.map(id=>byId.get(id)).filter(Boolean).map(m=>m.name+' ('+m.englishName+', '+m.formula+')').join('、');
  // Leave the entire student's utterance intact at the service's 4000-character limit.
  const body='\n学生的问题：'+question;
  const lines=[];
  let remaining=4000-body.length;
  function include(line){
    if(line&&line.length+1<=remaining){lines.push(line);remaining-=line.length+1;}
  }
  include('课堂状态：'+state+'。工具结果：'+(intent.message||'没有新的模型操作')+'。');
  include('课堂可调用 ChemBoard 本地结构库，共 '+entries.length+' 个模型。相关条目举例：'+examples+'。此简表仅列部分已收录模型。分子式有歧义时请学生指定结构。');
  if(previousExchange)include('上一轮已向学生讲出，白板尚未同步。引用的对话记录：'+JSON.stringify(previousExchange)+'。');
  if(spoken)include('这轮回答会朗读。第一句直接回答学生，再用简短口语解释；把公式读成自然语言。');
  include('学生可拖动模型。只有页面报告已展示时才说明已经展示。分子构型名用英文。请用学生实际提问的语言回答并书写白板。');
  return lines.length?lines.join('\n')+body:question;
}
