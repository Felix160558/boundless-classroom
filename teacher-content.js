import {normalizeBoardVisual} from './board-visual.js?v=chemboard-library-103';

// Small DOM-only Markdown renderer: model HTML and URLs are never executed.
const inlinePattern=/(`[^`\n]+`|\\\([\s\S]*?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$(?!\d)|\*\*[^\n]+?\*\*|__[^\n]+?__|\*[^*\n]+?\*|(?<!\w)_[^_\n]+?_(?!\w)|!?\[[^\]\n]+\]\([^\n)]*\))/g;
let mathEngine;

export function replyInline(text,depth=0){
  if(depth>4)return [{type:'text',text}];
  const parts=[];let position=0;
  for(const match of text.matchAll(new RegExp(inlinePattern))){
    if(match.index>position)parts.push({type:'text',text:text.slice(position,match.index)});
    const value=match[0];
    if(value.startsWith('`'))parts.push({type:'code',text:value.slice(1,-1)});
    else if(value.startsWith('\\(')||value.startsWith('$'))parts.push({type:'math',text:value.startsWith('$')?value.slice(1,-1):value.slice(2,-2)});
    else if(value.startsWith('**')||value.startsWith('__'))parts.push({type:'strong',children:replyInline(value.slice(2,-2),depth+1)});
    else if(value.startsWith('*')||value.startsWith('_'))parts.push({type:'em',children:replyInline(value.slice(1,-1),depth+1)});
    else parts.push({type:'text',text:value.slice(value.indexOf('[')+1,value.indexOf(']'))});
    position=match.index+value.length;
  }
  if(position<text.length)parts.push({type:'text',text:text.slice(position)});
  return parts;
}

function proseBlocks(text){
  const blocks=[],lines=text.split('\n');let paragraph=[];
  const flush=()=>{if(paragraph.length){blocks.push({type:'p',children:replyInline(paragraph.join('\n'))});paragraph=[];}};
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim();
    if(!line||/^([-*_])(?:\s*\1){2,}$/.test(line)){flush();continue;}
    if(line.includes('|')&&/^\s*\|?\s*:?-{3,}/.test(lines[i+1]||'')){
      flush();const cells=row=>row.trim().replace(/^\||\|$/g,'').split('|').slice(0,8).map(cell=>replyInline(cell.trim()));
      const table={type:'table',head:cells(line),rows:[]};i++;
      while(i+1<lines.length&&lines[i+1].includes('|')&&lines[i+1].trim()){i++;table.rows.push(cells(lines[i]));}
      blocks.push(table);continue;
    }
    const heading=line.match(/^#{1,6}\s+(.+)$/);
    if(heading){flush();blocks.push({type:'heading',children:replyInline(heading[1])});continue;}
    const item=line.match(/^(?:([-+*])\s+|(\d{1,3})[.)]\s+)(.+)$/);
    if(item){
      flush();const type=item[2]?'ol':'ul';let list=blocks.at(-1);
      if(list?.type!==type){list={type,start:Number(item[2]||1),items:[]};blocks.push(list);}
      list.items.push(replyInline(item[3]));continue;
    }
    if(line.startsWith('> ')){flush();blocks.push({type:'quote',children:replyInline(line.slice(2))});continue;}
    paragraph.push(line);
  }
  flush();return blocks;
}

export function replyBlocks(value){
  const text=String(value).slice(0,40000).replace(/\r\n?/g,'\n'),blocks=[];
  const special=/```[^\n]*\n[\s\S]*?```|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$/g;
  let position=0;
  for(const match of text.matchAll(special)){
    blocks.push(...proseBlocks(text.slice(position,match.index)));
    if(match[0].startsWith('```'))blocks.push({type:'pre',text:match[0].slice(match[0].indexOf('\n')+1,-3)});
    else blocks.push({type:'math',text:match[0].slice(2,-2).trim()});
    position=match.index+match[0].length;
  }
  blocks.push(...proseBlocks(text.slice(position)));return blocks;
}

export function plainFormula(text){
  let value=text.replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]*)\}/g,'$1');
  for(let i=0;i<8;i++)value=value.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g,'($1)/($2)').replace(/\\sqrt\{([^{}]+)\}/g,'√($1)');
  const symbols={sigma:'σ',pi:'π',alpha:'α',beta:'β',gamma:'γ',Delta:'Δ',delta:'δ',theta:'θ',lambda:'λ',mu:'μ',nu:'ν',omega:'ω',Omega:'Ω',rightarrow:'→',to:'→',leftarrow:'←',leftrightarrow:'↔',rightleftharpoons:'⇌',times:'×',cdot:'·',pm:'±',leq:'≤',geq:'≥',neq:'≠',approx:'≈',infty:'∞'};
  value=value.replace(/\\([a-zA-Z]+)/g,(all,name)=>Object.hasOwn(symbols,name)?symbols[name]:all).replace(/\\[,;! ]/g,' ');
  const sub='₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎',sup='⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾',chars='0123456789+-=()';
  return value.replace(/([_^])(?:\{([^{}]+)\}|([0-9+\-]))/g,(_,kind,a,b)=>{
    const content=a||b,alphabet=kind==='_'?sub:sup;
    return [...content].every(c=>chars.includes(c))?[...content].map(c=>alphabet[chars.indexOf(c)]).join(''):kind+'('+content+')';
  });
}

function inlinePlain(parts){return parts.map(part=>part.children?inlinePlain(part.children):part.type==='math'?(/\\[a-zA-Z]/.test(plainFormula(part.text))?'公式见对话':plainFormula(part.text)):part.text).join('');}
const trimText=(value,max)=>[...String(value).trim()].slice(0,max).join('');
const hanText=/\p{Script=Han}/u;
const conversationalReply=/^(?:hi|hello|hey|good (?:morning|afternoon|evening)|thanks|thank you|you(?:'re| are) welcome|sure|of course|okay|ok|yes|no|got it|understood|how can i help(?: you)?(?: today)?|what (?:would you like to learn|can i help you with)(?: today)?|你好|您好|早上好|下午好|晚上好|谢谢|不用谢|不客气|当然|好的?|可以|是的|不是|没问题|明白了|收到|你想学什么|有什么可以帮你(?:的)?(?:吗)?|有什么想问(?:的)?(?:吗)?)$/iu;

function isConversationalReply(reply) {
  const phrases=reply.trim().replace(/^(?:喵[🐾\s，！!,.。~～]*|🐾\s*)/u,'')
    .replace(/[\s🐾]+$/u,'').split(/[.!?。！？]+/u).map(phrase=>phrase.trim()).filter(Boolean);
  return !phrases.length || phrases.every(phrase=>conversationalReply.test(phrase));
}

const aqueous=String.raw`(?:\s*\(aq\))?`;
const ammonium=String.raw`NH4\+${aqueous}`;
const hydroxide=String.raw`OH-${aqueous}`;
const ammonia=String.raw`NH3${aqueous}`;
const water=String.raw`H2O(?:\s*\((?:aq|l)\))?`;
const reactants=String.raw`(?:${ammonium}\s*\+\s*${hydroxide}|${hydroxide}\s*\+\s*${ammonium})`;
const products=String.raw`(?:${ammonia}\s*\+\s*${water}|${water}\s*\+\s*${ammonia})`;
const protonEquation=new RegExp(String.raw`(?<![A-Za-z0-9_])${reactants}\s*(?:→|⇌|⇄|⇆|⇒|->|=>|<=>)\s*${products}(?![A-Za-z0-9_+\-])`,'u');

const proton=String.raw`(?:proton\b|H\+)`;
const protonHandoff=new RegExp(String.raw`(?<![A-Za-z0-9_])${ammonium}\s*(?:(?:donates?|gives?|transfers?|passes?|loses?)\s+(?:(?:a|one|the|its)\s+)?${proton}\s+to\s*|(?:把|将)?\s*(?:一个)?\s*(?:质子|H\+)\s*(?:转移给|传给|交给|给)\s*)${hydroxide}(?![A-Za-z0-9_])`,'iu');
const joinProducts=String.raw`\s*(?:and\b|与|和|及|、|\+)\s*`;
const protonProducts=new RegExp(String.raw`(?:forms?|forming|yields?|yielding|produces?|producing|giving|生成|形成|得到|产物为)\s*(?:${ammonia}${joinProducts}${water}|${water}${joinProducts}${ammonia})(?![A-Za-z0-9_+\-])`,'iu');

function describesProtonTransfer(text) {
  const formula=plainFormula(text.replace(/\\(?:longrightarrow|Rightarrow)\b/g,'→')
    .replace(/\\xrightarrow(?:\{[^{}]*\})?/g,'→'))
    .replace(/\\(?:ce|mathrm|text)\b/g,'').replace(/\\q?quad\b/g,' ')
    .normalize('NFKC').replace(/[−–]/g,'-')
    .replace(/\\[()[\]]|[{}$\u0060*]/g,'');
  if (protonEquation.test(formula)) return true;
  const handoff=protonHandoff.exec(formula);
  if (!handoff) return false;
  const after=handoff.index+handoff[0].length;
  return protonProducts.test(formula.slice(after,after+120));
}

function shortFigureText(value, limit) {
  const text=String(value).replace(/[\\\u0060\u0000-\u001f\u007f]/g,' ')
    .replaceAll('<','＜').replaceAll('>','＞').trim().replace(/\s+/gu,' ');
  if ([...text].length<=limit) return text;
  const shortened=trimText(text,limit-1);
  const lastSpace=shortened.lastIndexOf(' ');
  return (lastSpace>(shortened.length*.67)?shortened.slice(0,lastSpace):shortened)+'…';
}

function conceptMap(title, points, question, chinese) {
  const generic=title==='Key ideas'||title==='一起记住';
  const center=shortFigureText(generic&&question?question:title,24)||(chinese?'要点':'Key idea');
  const labels=[...new Set(points.map(point=>shortFigureText(point,36)).filter(Boolean))];
  return normalizeBoardVisual({kind:'concept-map',center,labels,
    alt:trimText([center,...labels].join(chinese?'。':'. '),140)});
}

function boardParagraphs(block) {
  if (block.children) return [inlinePlain(block.children)];
  if (block.items) return block.items.map(inlinePlain);
  if (block.type==='table') return block.rows.slice(0,3).map(row=>row.map(inlinePlain).join(' · '));
  return block.type==='math'?[plainFormula(block.text)]:[];
}

export function lessonNotes(reply,supplied,question='') {
  reply=String(reply??'');
  const summaryPoints=Array.isArray(supplied?.points)?supplied.points.filter(point=>
    typeof point==='string'&&point.trim()&&!/\\|\*\*\*?|\u0060\u0060\u0060|<[^>]*>/.test(point)):[];

  const chinese=hanText.test(summaryPoints.join(' ')||reply);
  const defaultTitle=chinese?'一起记住':'Key ideas';
  const conversational=isConversationalReply(reply);
  let title=typeof supplied?.title==='string'&&summaryPoints.length>0?
    trimText(supplied.title.replace(/[*\u0060#]/g,''),40):defaultTitle;
  if (!title||/\\|<[^>]*>/.test(title)) title=defaultTitle;
  let points=summaryPoints;
  if (!points.length) {
    // Keep source wording and equations when the model omitted plain-language board notes.
    const paragraphs=replyBlocks(reply).flatMap(boardParagraphs);
    points=paragraphs.flatMap(paragraph=>paragraph.split(/(?<=[。！？.!?])\s+|(?<=[。！？])|\n/))
      .map(sentence=>sentence.trim().replace(/^喵[，、,!！]\s*/u,''))
      .filter(sentence=>sentence&&!/^(?:你好|您好|Hi|Hey|Hello)[!！,，。.]?$/iu.test(sentence));
  }
  points=points.slice(0,3).map(point=>{
    const text=point.trim().replace(/\s+/gu,' ');
    return [...text].length<=96?text:trimText(text,95)+'…';
  });
  if (!points.length || (conversational&&!summaryPoints.length&&points.every(point=>point.length<=5))) return null;

  let visual=normalizeBoardVisual(supplied?.visual);
  if (describesProtonTransfer([reply,...points].join('\n'))) {
    visual={kind:'proton-transfer',language:chinese?'zh':'en',
      alt:chinese?'示意图。铵离子将一个质子转移给氢氧根，生成氨和水。':
        'Schematic. Ammonium transfers a proton to hydroxide, forming ammonia and water.'};
  } else if (visual?.kind==='proton-transfer') {
    // The built-in animation only represents this exact example.
    visual=null;
  }
  if (!visual&&!conversational) visual=conceptMap(title,points,question,chinese);
  return {title,points,...(visual?{visual}:{})};
}

function mathNode(source,display){
  const node=document.createElement(display?'div':'span');node.className=display?'reply-math':'reply-inline-math';node.textContent=plainFormula(source);
  mathEngine??=import('./katex.mjs');
  mathEngine.then(({default:katex})=>{
    const log=node.closest('.messages'),atBottom=log&&log.scrollHeight-log.scrollTop-log.clientHeight<80;
    try{katex.render(source,node,{displayMode:display,throwOnError:true,trust:false,strict:'ignore',maxExpand:500,maxSize:20,output:'htmlAndMathml'});}
    catch{node.classList.add('math-fallback');node.textContent=plainFormula(source);}
    if(atBottom)log.scrollTop=log.scrollHeight;
  }).catch(()=>{mathEngine=null;node.classList.add('math-fallback');});
  return node;
}
function appendInline(target,parts){
  for(const part of parts){
    if(part.type==='math'){target.append(mathNode(part.text,false));continue;}
    if(part.type==='text'){target.append(document.createTextNode(part.text));continue;}
    const node=document.createElement(part.type);if(part.children)appendInline(node,part.children);else node.textContent=part.text;target.append(node);
  }
}
export function renderTeacherReply(target,text){
  target.replaceChildren();target.classList.add('rich-reply');
  for(const block of replyBlocks(text)){
    if(block.type==='math'){target.append(mathNode(block.text,true));continue;}
    if(block.type==='table'){
      const table=document.createElement('table'),head=document.createElement('thead'),body=document.createElement('tbody');
      for(const [cells,tag,parent] of [[block.head,'th',head],...block.rows.map(row=>[row,'td',body])]){
        const row=document.createElement('tr');for(const content of cells){const cell=document.createElement(tag);appendInline(cell,content);row.append(cell);}parent.append(row);
      }
      table.append(head,body);const wrap=document.createElement('div');wrap.className='reply-table';wrap.append(table);target.append(wrap);continue;
    }
    const tag=block.type==='heading'?'p':block.type==='quote'?'blockquote':block.type;
    const node=document.createElement(tag);
    if(block.type==='heading')node.className='reply-heading';
    if(block.items){if(block.type==='ol')node.start=block.start;for(const item of block.items){const li=document.createElement('li');appendInline(li,item);node.append(li);}}
    else if(block.type==='pre'){const code=document.createElement('code');code.textContent=block.text;node.append(code);}
    else appendInline(node,block.children);
    target.append(node);
  }
}
