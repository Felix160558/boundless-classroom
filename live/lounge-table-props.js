import {createFilmEdges,stoneFunctions} from './fortune-film-edges.js?v=stone-folio-107';

// The two portable objects are built at hand scale. Both origins sit on their resting surfaces.
export function createLoungeTableProps(THREE, table, surfaceY) {
  const material = (color, options = {}) => new THREE.MeshStandardMaterial({color, roughness: .8, ...options});
  function mesh(parent, name, geometry, finish) {
    const part = new THREE.Mesh(geometry, finish);
    part.name = name;
    part.castShadow = part.receiveShadow = true;
    parent.add(part);
    return part;
  }
  function canvasMap(width, height, paint) {
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    paint(canvas.getContext('2d'), width, height);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }
  let seed = 781;
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function grain(ctx, w, h, count, pale, dark) {
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = i % 2 ? pale : dark;
      ctx.fillRect(random() * w, random() * h, .6 + random() * 1.5, .7 + random());
    }
  }

  // Positions in printer's coordinates on the first recto. The same lines of
  // type are targets on the physical paper, including when the book is tilted.
  const pageWidth=640,pageHeight=832,leafWidth=.260,leafDepth=.338,leafTop=.0212;
  const paperDip=x=>.0046*Math.exp(-x/.024)+.00165*(x/leafWidth)**2;
  const entries=[
    {id:'create',label:'Create Room',left:51,right:589,top:245,bottom:365},
    {id:'reserve',label:'Reserve a Time',left:51,right:589,top:365,bottom:485},
    {id:'join',label:'Join by Code',left:51,right:589,top:485,bottom:605},
  ];
  const previous={id:'previous',left:46,right:166,top:675,bottom:777};
  const back={id:'return',label:'Return Book',left:177,right:463,top:675,bottom:777};
  const next={id:'next',left:474,right:594,top:675,bottom:777};
  // These targets follow the arrows and title already printed in the star atlas.
  // Desktop focus, controller rays and direct touch all use these same bounds.
  const fortuneNav=[
    {...previous,left:93,right:182,top:674,bottom:763},
    {...back,left:224,right:452,top:674,bottom:763},
    {...next,left:499,right:586,top:667,bottom:756}
  ];
  const pageRows=[[...entries,back,next],fortuneNav,[previous,back]];
  // A shallow four-facet foil stamp. The relief map uses this same die.
  function star(ctx,relief=false) {
    const shades=relief?['#bbbbbb','#a3a3a3','#969696','#848484']:['#b19865','#dec698','#b9a477','#90794e'];
    const x=66,y=78;
    for(let i=0;i<8;i++) {
      const a=-Math.PI/2+i*Math.PI/4,b=a+Math.PI/4;
      const r=i%2?3.8:15,s=i%2?15:3.8;
      ctx.fillStyle=shades[Math.floor(i/2)];
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);
      ctx.lineTo(x+Math.cos(b)*s,y+Math.sin(b)*s);ctx.closePath();ctx.fill();
    }
  }
  function arrow(ctx,start,end,y) {
    const side=Math.sign(end-start);
    ctx.beginPath();ctx.moveTo(start,y);ctx.lineTo(end,y);ctx.moveTo(end-side*9,y-8);
    ctx.lineTo(end,y);ctx.lineTo(end-side*9,y+8);ctx.stroke();
  }
  function printPage(ctx,page) {
    const dark=page===2;
    if(page===1){
      star(ctx);
      ctx.fillStyle='#30362e';ctx.font='60px Baskerville, Georgia, serif';
      ctx.fillText('The Common Room',51,170,538);
    }
    ctx.textBaseline='middle';
    for(const row of pageRows[page-1]) {
      const mid=(row.top+row.bottom)/2;
      ctx.lineCap='round';
      if(row.id==='return'){
        ctx.textAlign='center';ctx.fillStyle=dark?'#c4bda9':'#615744';ctx.font='italic 34px Georgia, serif';
        ctx.fillText(row.label,(row.left+row.right)/2,mid);ctx.textAlign='left';
      }else if(row.id==='previous'||row.id==='next'){
        const cx=(row.left+row.right)/2,d=row.id==='previous'?-18:18;
        ctx.strokeStyle=dark?'#d1b98c':'#756748';ctx.lineWidth=3.1;arrow(ctx,cx-d,cx+d,mid);
      }else{
        ctx.strokeStyle='#b8aa8d';ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(row.left,row.top);ctx.lineTo(row.right,row.top);ctx.stroke();
        ctx.fillStyle='#30372e';ctx.font='49px Baskerville, Georgia, serif';ctx.fillText(row.label,row.left+4,mid+1);
        ctx.strokeStyle='#756748';ctx.lineWidth=2.6;arrow(ctx,row.right-39,row.right-11,mid);
      }
    }
    ctx.textAlign='center';ctx.fillStyle=dark?'#b1a78e':'#756b56';ctx.font='24px Georgia, serif';
    ctx.fillText(String(page),pageWidth/2,pageHeight-34);
  }
  function lindenLeaf(ctx, x, y, length, angle) {
    ctx.save(); ctx.translate(x,y); ctx.rotate(angle); ctx.scale(length, length);
    ctx.lineWidth = .008; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(0,0);
    ctx.bezierCurveTo(-.22,.16,-.43,-.055,-.36,-.35);
    ctx.bezierCurveTo(-.34,-.54,-.18,-.72,0,-1);
    ctx.bezierCurveTo(.13,-.74,.37,-.52,.39,-.29);
    ctx.bezierCurveTo(.42,-.03,.22,.14,0,0); ctx.closePath();
    ctx.fillStyle='#a3aa81'; ctx.fill(); ctx.strokeStyle='#475340'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,.12); ctx.quadraticCurveTo(.035,-.53,0,-.99); ctx.stroke();
    for (let i=1;i<=6;i++) {
      const p=i/8, breadth=.34*Math.sin((p+.12)*Math.PI);
      for (const side of [-1,1]) {
        ctx.beginPath();ctx.moveTo(.012,-p+.1);
        ctx.quadraticCurveTo(side*breadth*.53,-p+.07,side*breadth,-p-.07);ctx.stroke();
      }
    }
    ctx.restore();
  }
  const fortuneFolder=new URL('./fortune-media/',import.meta.url);
  // Coordinates in the unwrapped recto, measured from its top-left corner.
  const eye={u:.5395,v:.5132};
  const paperX=eye.u*leafWidth;
  const bearing={
    x:paperX-leafWidth/2,y:(.5-eye.v)*leafDepth,
    z:leafTop-paperDip(paperX)+.00038-.024,radius:.013
  };
  const printedPages=new Set();
  const paintings=new Map();
  function loadPainting(name){
    if(typeof Image==='undefined')return Promise.resolve(null);
    if(!paintings.has(name)){
      const task=new Promise(resolve=>{
        const image=new Image();
        image.onload=()=>resolve(image);
        image.onerror=()=>{paintings.delete(name);resolve(null);};
        image.src=new URL(name,fortuneFolder).href;
      });
      paintings.set(name,task);
    }
    return paintings.get(name);
  }
  // The card keeps the original portrait cover on its reverse.
  function prepareFortuneArt(){return loadPainting('cover.png');}
  function paintFortunePlaceholder(ctx,recto){
    const ink=ctx.createLinearGradient(0,0,pageWidth,pageHeight);
    ink.addColorStop(0,'#091323');ink.addColorStop(.54,'#182c48');ink.addColorStop(1,'#0b1529');
    ctx.fillStyle=ink;ctx.fillRect(0,0,pageWidth,pageHeight);
    if(recto){
      const x=pageWidth*eye.u,y=pageHeight*eye.v;
      const glow=ctx.createRadialGradient(x,y,1,x,y,55);
      glow.addColorStop(0,'#fff0cf');glow.addColorStop(.12,'#e1ad76');
      glow.addColorStop(.45,'rgba(185,134,99,.30)');glow.addColorStop(1,'rgba(185,134,99,0)');
      ctx.fillStyle=glow;ctx.fillRect(x-55,y-55,110,110);
      printPage(ctx,2);
    }
  }
  function pageMap(page) {
    if(page===-2||page===2)return canvasMap(pageWidth,pageHeight,ctx=>paintFortunePlaceholder(ctx,page===2));
    const left=page<=0,scale=page===1?1.5:page===-1?1:.75;
    return canvasMap(pageWidth*scale,pageHeight*scale,ctx=>{
      const w=pageWidth,h=pageHeight;
      ctx.scale(scale,scale);
      ctx.fillStyle='#eee5cf';ctx.fillRect(0,0,w,h);
      const paper=ctx.createLinearGradient(0,0,w,0);
      paper.addColorStop(0,left?'#eee5d0':'#d3c5a8');paper.addColorStop(.12,'#eee5d2');
      paper.addColorStop(.85,'#f1e8d5');paper.addColorStop(1,left?'#d7c9ad':'#eee5d1');
      ctx.fillStyle=paper;ctx.fillRect(0,0,w,h);
      grain(ctx,w,h,12000,'rgba(255,255,255,.2)','rgba(114,83,44,.11)');
      if(!left){printPage(ctx,page);return;}
      if(page===0)return;
      ctx.lineCap='round';ctx.strokeStyle='#62684b';ctx.lineWidth=4.5;
      ctx.beginPath();ctx.moveTo(163,682);ctx.bezierCurveTo(212,584,340,446,408,231);ctx.stroke();
      for (const [bx,by,x,y,len,angle] of [
        [215,596,213,576,132,-.84],[270,512,314,490,143,.95],
        [310,449,296,420,148,-.66],[362,342,388,331,106,.80],[393,259,404,246,95,.18]
      ]) {
        ctx.beginPath();ctx.moveTo(bx,by);ctx.lineTo(x,y);ctx.stroke();lindenLeaf(ctx,x,y,len,angle);
      }
      ctx.textAlign='center';ctx.fillStyle='#555442';ctx.font='italic 33px Georgia, serif';ctx.fillText('Tilia cordata',320,735);
    });
  }
  const coverMap=canvasMap(640,832,(ctx,w,h)=>{
    ctx.fillStyle='#533b32';ctx.fillRect(0,0,w,h);
    grain(ctx,w,h,35000,'rgba(226,186,147,.16)','rgba(25,14,11,.30)');
    ctx.strokeStyle='#a88b64';ctx.lineWidth=2;
    for (const margin of [33,40])ctx.strokeRect(margin+8,margin,w-margin*2-8,h-margin*2);
    ctx.textAlign='center';ctx.fillStyle='#dec69a';ctx.font='54px Baskerville, Georgia, serif';ctx.fillText('The Common Room',w*.51,h*.46,w*.82);
    ctx.lineWidth=2;ctx.strokeStyle='#baa173';ctx.beginPath();ctx.moveTo(271,457);ctx.lineTo(382,457);ctx.stroke();
    const hingeShade=ctx.createLinearGradient(0,0,54,0);
    hingeShade.addColorStop(0,'rgba(28,16,10,.35)');hingeShade.addColorStop(.52,'rgba(30,16,10,.24)');
    hingeShade.addColorStop(.61,'rgba(211,167,112,.18)');hingeShade.addColorStop(1,'rgba(211,167,112,0)');
    ctx.fillStyle=hingeShade;ctx.fillRect(0,0,54,h);
  });
  const foreEdgeMap=canvasMap(256,96,(ctx,w,h)=>{
    ctx.fillStyle='#d7c8a5';ctx.fillRect(0,0,w,h);
    for (let y=1;y<h;y+=2+random()*3) {
      ctx.strokeStyle='rgba(100,79,56,'+(.14+random()*.22)+')';ctx.lineWidth=.55+random()*.65;
      ctx.beginPath();ctx.moveTo(0,y);ctx.bezierCurveTo(w*.31,y+.5,w*.74,y-.6,w,y+.2);ctx.stroke();
    }
    // Four folded gatherings show at the cut edge, with a fine lip above each seam.
    for(const y of [18,42,65,87]){
      ctx.fillStyle='rgba(95,69,36,.21)';ctx.fillRect(0,y,w,.9);
      ctx.fillStyle='rgba(255,250,229,.66)';ctx.fillRect(0,y+1,w,.9);
    }
  });
  const cover=material('#ffffff',{map:coverMap,roughness:.76});
  const leather=material('#523a30',{roughness:.76}), paper=material('#ffffff',{map:foreEdgeMap,roughness:.92});
  const relief=canvasMap(320,416,(ctx,w,h)=>{
    ctx.fillStyle='#808080';ctx.fillRect(0,0,w,h);ctx.scale(.5,.5);star(ctx,true);
  });
  relief.colorSpace=THREE.NoColorSpace;
  const leftPrint=material('#ffffff',{map:pageMap(-1),roughness:.94});
  const verso=material('#ffffff',{map:pageMap(0),roughness:.94});
  const skyPrint=material('#ffffff',{map:pageMap(-2),roughness:.93});
  // The attached painting already contains its paper lighting. Keep a little
  // of the room's shading as it turns. Work in linear RGB before sRGB output.
  const starInk=`
    const vec3 lumaWeights = vec3(.2126,.7152,.0722);
    float inkLuma = dot(diffuseColor.rgb,lumaWeights);
    float shade = clamp(dot(outgoingLight,lumaWeights)/max(inkLuma,.002),.52,1.24);
    float shadow = 1.0-smoothstep(.01,.24,inkLuma);
    vec3 pigment = diffuseColor.rgb*(1.0+.23*shadow);
    pigment += vec3(.0021,.0039,.0080)*shadow*shadow;
    outgoingLight = pigment*mix(1.0,shade,.13);`;
  // The original frame occupies its native aspect on the verso itself. The
  // narrow strips outside it carry light from its edges as the paper bends.
  const filmInk={
    fortuneFrame:{value:skyPrint.map},
    fortuneFit:{value:new THREE.Vector2(1,1)},
    fortuneLoadRange:{value:new THREE.Vector2(-1,-1)},
    fortuneStrength:{value:0},
    fortuneDecodeVideo:{value:false},
    fortuneSidesOnly:{value:false}
  };
  const filmEdges=createFilmEdges(THREE);
  const leafAspect=leafWidth/leafDepth;
  // Negative bounds disable the ink. Otherwise the lit interval lies within 0–1.
  function setFortuneLoadRange(start=-1,end=-1){
    filmInk.fortuneLoadRange.value.set(start,end);
  }
  let lastFrameAspect=0;
  function setFortuneFilm(texture,sourceAspect=.5,opacity=1,sideLightOnly=false){
    const strength=texture&&page===2&&ready()?THREE.MathUtils.clamp(opacity,0,1):0;
    if(!strength){
      filmInk.fortuneStrength.value=0;
      // An inactive video sampler would still ask Three to upload new frames.
      filmInk.fortuneFrame.value=skyPrint.map;
      return;
    }
    const aspect=Number.isFinite(sourceAspect)&&sourceAspect>0?sourceAspect:.5;
    if(aspect!==lastFrameAspect){
      filmInk.fortuneFit.value.set(Math.min(1,aspect/leafAspect),Math.min(1,leafAspect/aspect));
      lastFrameAspect=aspect;
    }
    filmInk.fortuneFrame.value=texture;
    filmInk.fortuneStrength.value=strength;
    filmInk.fortuneSidesOnly.value=sideLightOnly;
    // r161 uploads sRGB stills in sRGB texture storage, whereas a VideoTexture
    // needs an explicit transfer in the shader, as in Three's map_fragment.
    filmInk.fortuneDecodeVideo.value=Boolean(texture.isVideoTexture&&texture.colorSpace===THREE.SRGBColorSpace);
  }
  skyPrint.customProgramCacheKey=()=>'fortune-starlight-and-stone-v5';
  skyPrint.onBeforeRender=()=>{
    if(filmInk.fortuneStrength.value>0)filmEdges.update(filmInk.fortuneFrame.value);
  };
  skyPrint.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,filmInk,filmEdges.uniforms);
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_pars_fragment>',`
      #include <map_pars_fragment>
      uniform sampler2D fortuneFrame;
      uniform vec2 fortuneFit;
      uniform float fortuneStrength;
      uniform vec2 fortuneLoadRange;
      uniform bool fortuneDecodeVideo;
      uniform bool fortuneSidesOnly;
      ${stoneFunctions}
      vec3 fortuneEdgeSample(bool side, float edge, float inset, float along) {
        float crossAxis = mix(inset, 1.0-inset, edge);
        vec2 at = side ? vec2(crossAxis,along) : vec2(along,crossAxis);
        return texture2D(fortuneFrame,clamp(at,0.0,1.0)).rgb;
      }
      vec3 fortuneWash(bool side, float edge, float along, float distanceIntoMargin) {
        // Each tap stays in the outermost three percent of the original.
        // The vertical spread broadens away from the picture, dissolving fine
        // detail while retaining the colour of glows moving through the frame.
        float t = clamp(distanceIntoMargin,0.0,1.0);
        float feather = 1.25*t/(0.25+t);
        float inset = .029*feather;
        float span = .165*feather;
        vec3 wash = .22*fortuneEdgeSample(side,edge,inset*.19,along);
        wash += .19*fortuneEdgeSample(side,edge,inset*.53,along-span*.19);
        wash += .19*fortuneEdgeSample(side,edge,inset*.47,along+span*.19);
        wash += .13*fortuneEdgeSample(side,edge,inset*.81,along-span*.52);
        wash += .13*fortuneEdgeSample(side,edge,inset*.73,along+span*.52);
        wash += .07*fortuneEdgeSample(side,edge,inset,along-span);
        wash += .07*fortuneEdgeSample(side,edge,inset*.89,along+span);
        return wash;
      }`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      ${starInk}
      if (fortuneStrength > 0.0) {
        // The verso geometry already orients its UVs as read, from fore-edge
        // to gutter and from foot to head. Turning the leaf moves the ink with it.
        vec2 frameUv = (vMapUv-.5)/fortuneFit+.5;
        bool side = fortuneFit.x < 1.0;
        float across = side ? frameUv.x : frameUv.y;
        float along = side ? frameUv.y : frameUv.x;
        float beyond = max(-across,across-1.0);
        if (!fortuneSidesOnly || beyond > 0.0) {
          float fit = side ? fortuneFit.x : fortuneFit.y;
          float margin = max(.00001,(1.0-fit)/(2.0*fit));
          float distanceIntoMargin = clamp(beyond/margin,0.0,1.0);
          vec3 printColor;
          if (beyond > 0.0) {
            float edge = step(.5,across);
            if (side && stoneWeight >= 1.) {
              printColor = windClip ? vec3(0.) : fortuneEdgeSample(true,edge,0.,along);
            } else {
              printColor = fortuneWash(side,edge,along,distanceIntoMargin);
            }
          } else {
            printColor = texture2D(fortuneFrame,frameUv).rgb;
          }
          if (fortuneDecodeVideo) {
            printColor = mix(pow(printColor*.9478672986+vec3(.0521327014),vec3(2.4)),
                             printColor*.0773993808,vec3(lessThanEqual(printColor,vec3(.04045))));
          }
          if (stoneWeight > 0. && side && beyond > 0.) {
            float edge = step(.5,across);
            if (windClip) {
              printColor = mix(printColor,windPageEdge(vMapUv,frameUv,edge,distanceIntoMargin),stoneWeight);
            } else {
              vec3 seam = printColor;
              if (stoneWeight < 1.) {
                seam = fortuneEdgeSample(true,edge,0.,along);
                if (fortuneDecodeVideo) {
                  seam = mix(pow(seam*.9478672986+vec3(.0521327014),vec3(2.4)),
                             seam*.0773993808,vec3(lessThanEqual(seam,vec3(.04045))));
                }
              }
              printColor = mix(printColor,extendedStone(vMapUv,edge,along,distanceIntoMargin,seam),stoneWeight);
            }
          }
          // Subtle light and shade from the real sheet keep the original
          // pigments readable under the warm hearth light and in both XR eyes.
          vec3 incident = (reflectedLight.directDiffuse+reflectedLight.indirectDiffuse)/
                          max(diffuseColor.rgb,vec3(.001));
          printColor *= mix(vec3(1.0),clamp(incident,vec3(.22),vec3(1.65)),.23);
          printColor *= 1.0-.16*smoothstep(.87,1.0,vMapUv.x);
          printColor *= 1.0-.09*distanceIntoMargin;
          // Preserve the existing film grade on render targets that use it.
          // The reference ink and the film can now dissolve on the same leaf.
          #ifdef TONE_MAPPING
            printColor = toneMapping(printColor);
          #endif
          outgoingLight = mix(outgoingLight,printColor,fortuneStrength);
        }
      }
      if(fortuneLoadRange.x >= 0.0){
        // UVs follow the curvature of the left page. Measure both axes in page
        // heights so the rounded ends and edge softness stay consistent in VR.
        vec2 pen = (vMapUv-vec2(.5,.076))*vec2(${leafAspect.toFixed(6)},1.);
        float halfLine = .218*${leafAspect.toFixed(6)};
        float stroke = length(vec2(max(abs(pen.x)-halfLine,0.),pen.y));
        float aa = max(fwidth(stroke),.0003);
        float rim = 1.-smoothstep(.006-aa,.006+aa,stroke);
        float track = 1.-smoothstep(.0045-aa,.0045+aa,stroke);
        outgoingLight = mix(outgoingLight,vec3(.018,.021,.043),rim*.90);
        outgoingLight = mix(outgoingLight,vec3(.28,.24,.23),track*.82);
        if(fortuneLoadRange.y>fortuneLoadRange.x){
          vec2 ink = (fortuneLoadRange*2.-1.)*halfLine;
          float edge = length(vec2(pen.x-clamp(pen.x,ink.x,ink.y),pen.y));
          float filled = 1.-smoothstep(.0045-aa,.0045+aa,edge);
          outgoingLight = mix(outgoingLight,vec3(.96,.72,.41),filled);
        }
      }
      #include <opaque_fragment>`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>','');
  };
  const prints=[1,2,3].map(page=>material('#ffffff',{map:pageMap(page),roughness:.92,
    ...(page===1?{bumpMap:relief,bumpScale:.00070}:{})}));
  prints[1].toneMapped=false;
  prints[1].customProgramCacheKey=()=>'fortune-star-eye-bearings-v1';
  prints[1].onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      ${starInk}
      // Fine engraved bearings sit between the painted pupil ring and the
      // original diamond pins. Keep the four rays and the heart of the eye clear.
      vec2 iris = (vMapUv-vec2(${eye.u},${1-eye.v}))/vec2(.0765,.0587);
      float r = length(iris);
      vec2 footprint = fwidth(iris);
      if (r > .99 && r < 1.21) {
        const float stepAngle = .261799388; // 24 compass divisions
        float index = floor(atan(iris.y,iris.x)/stepAngle+.5);
        vec2 axis = vec2(cos(index*stepAngle),sin(index*stepAngle));
        vec2 tangent = vec2(-axis.y,axis.x);
        bool cardinal = mod(index,6.0)==0.0;
        bool diagonal = mod(index,3.0)==0.0;
        float start = cardinal ? 1.064 : 1.05;
        float end = start+(cardinal ? .101 : (diagonal ? .072 : .047));
        float along = dot(iris,axis);
        float halfWidth = cardinal ? .013 : .009;
        float side = abs(dot(iris,tangent));
        vec2 aa = max(vec2(dot(footprint,abs(tangent)),dot(footprint,abs(axis))),vec2(.0001));
        float stroke = clamp(.5+(halfWidth-side)/aa.x,0.0,1.0)*min(1.0,2.0*halfWidth/aa.x);
        stroke *= clamp(.5+min(along-start,end-along)/aa.y,0.0,1.0);
        vec3 gilt = vec3(.52,.31,.135);
        outgoingLight = mix(outgoingLight,max(outgoingLight,gilt),stroke*(cardinal ? .50 : .33));
      }
      #include <opaque_fragment>`);
  };
  function applyFortunePrint(side,image){
    const finish=side==='recto'?prints[1]:skyPrint;
    const placeholder=finish.map;
    // Upload the rectified source directly. Mip levels and grazing-angle
    // sampling retain narrow lines as the reader tilts the page in stereo.
    const map=new THREE.Texture(image);
    map.colorSpace=THREE.SRGBColorSpace;
    map.minFilter=THREE.LinearMipmapLinearFilter;
    map.magFilter=THREE.LinearFilter;
    map.anisotropy=16; // WebGL clamps this to the headset's supported maximum.
    map.needsUpdate=true;
    finish.map=map;
    if(filmInk.fortuneFrame.value===placeholder)filmInk.fortuneFrame.value=map;
    placeholder.dispose();
    printedPages.add(side);
    table.parent?.userData.requestRender?.();
  }
  let spreadTask=null;
  function prepareFortuneSpreadArt(){
    void filmEdges.prepare();
    if(!spreadTask){
      const paint=async (side,name)=>{
        if(printedPages.has(side))return true;
        const image=await loadPainting(name);
        if(!image)return false;
        applyFortunePrint(side,image);
        return true;
      };
      spreadTask=Promise.all([
        paint('verso','fortune-starlight-verso.webp'),
        paint('recto','fortune-starlight-recto.webp')
      ]).then(([left,right])=>{
        if(!left||!right)spreadTask=null;
        return left&&right;
      });
    }
    return spreadTask;
  }

  function layerColumns(width,corner){
    const columns=[0,corner*.12,corner*.5,corner];
    for(let i=1;i<18;i++)columns.push(width*i/18);
    return columns.concat(width-corner,width-corner*.5,width-corner*.12,width);
  }
  function cornerCut(x,width,corner){
    const d=Math.min(x,width-x);
    return d>=corner?0:corner-Math.sqrt(Math.max(0,corner*corner-(corner-d)**2));
  }
  // The leaves rise gently out of the gutter and fall again toward the fore-edge.
  function bindingLayer(parent,name,width,depth,bottom,top,finishes,readSide=0,corner=.004) {
    const points=[],uv=[],indices=[],groups=[];
    function quad(a,b,c,d,coords,slot){
      const first=points.length/3;
      points.push(...a,...b,...c,...d);uv.push(...coords);
      const start=indices.length;
      indices.push(first,first+1,first+2,first,first+2,first+3);
      const last=groups[groups.length-1];
      if(last && last.slot===slot)last.count+=6;else groups.push({start,count:6,slot});
    }
    const corners=layerColumns(width,corner);
    const bend=paperDip;
    for (let face=0;face<4;face++) {
      for(let i=0;i<corners.length-1;i++){
        const x=corners[i],n=corners[i+1],u=x/width,v=n/width;
        const z=depth/2-cornerCut(x,width,corner),zn=depth/2-cornerCut(n,width,corner);
        const hi=top-(readSide===1?bend(x):0),hn=top-(readSide===1?bend(n):0);
        const lo=bottom+(readSide===-1?bend(x):0),ln=bottom+(readSide===-1?bend(n):0);
        if(face===0)quad([x,hi,-z],[x,hi,z],[n,hn,zn],[n,hn,-zn],[u,1,u,0,v,0,v,1],0);
        if(face===1)quad([x,lo,z],[x,lo,-z],[n,ln,-zn],[n,ln,zn],[1-u,0,1-u,1,1-v,1,1-v,0],1);
        if(face===2)quad([x,lo,z],[n,ln,zn],[n,hn,zn],[x,hi,z],[u,0,v,0,v,1,u,1],2);
        if(face===3)quad([n,ln,-zn],[x,lo,-z],[x,hi,-z],[n,hn,-zn],[v,0,u,0,u,1,v,1],2);
      }
    }
    const z=depth/2-corner;
    const low=x=>bottom+(readSide===-1?bend(x):0);
    const high=x=>top-(readSide===1?bend(x):0);
    quad([width,low(width),z],[width,low(width),-z],[width,high(width),-z],[width,high(width),z],[0,0,1,0,1,1,0,1],2);
    quad([0,low(0),-z],[0,low(0),z],[0,high(0),z],[0,high(0),-z],[0,0,1,0,1,1,0,1],2);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geometry.setIndex(indices);geometry.computeVertexNormals();
    for(const {start,count,slot} of groups)geometry.addGroup(start,count,slot);
    return mesh(parent,name,geometry,finishes);
  }
  const book=new THREE.Group();book.name='The Common Room folio';book.userData.loungeProp='book';
  book.position.set(-.09,surfaceY,-.045);book.rotation.y=-.16;table.add(book);
  const fixed=new THREE.Group(),hinge=new THREE.Group();
  fixed.position.x=hinge.position.x=-.131;book.add(fixed,hinge);
  hinge.position.y=.0215;
  bindingLayer(fixed,'Back board',.267,.348,0,.005,[leather,leather,leather]);
  const menuLeaf=bindingLayer(fixed,'Right gathering',leafWidth,leafDepth,.005,leafTop,[prints[2],paper,paper],1);
  bindingLayer(hinge,'Left gathering',.260,.338,.0001,.0163,[paper,leftPrint,paper],-1);
  bindingLayer(hinge,'Tooled leather front board',.267,.348,.0163,.0213,[cover,leather,leather]);
  const columns=layerColumns(leafWidth,.004),openingAngle=Math.PI*.956;
  const rightGap=index=>.00030+(1-index)*.00038;
  const paperThickness=.00016;
  // Each real leaf carries its own recto and verso. During the turn its outer
  // edge lags the sewn edge, so the first printed page crosses the gutter intact.
  function looseLeaf(index){
    const strips=4,stride=strips+1,sideCount=columns.length*stride;
    const geo=new THREE.BufferGeometry();
    const pos=new THREE.Float32BufferAttribute(new Float32Array(sideCount*2*3),3);
    pos.setUsage(THREE.DynamicDrawUsage);
    const uv=[],indices=[];
    for(let face=0;face<2;face++){
      const start=indices.length;
      for(let i=0;i<columns.length;i++){
        const u=columns[i]/leafWidth;
        for(let j=0;j<=strips;j++){
          uv.push(face?1-u:u,1-j/strips);
          if(i===columns.length-1||j===strips)continue;
          const a=face*sideCount+i*stride+j,b=a+1,c=b+stride,d=a+stride;
          if(face)indices.push(a,c,b,a,d,c);else indices.push(a,b,c,a,c,d);
        }
      }
      geo.addGroup(start,indices.length-start,face);
    }
    geo.setAttribute('position',pos);geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(indices);
    geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.12,0),.36);
    const sheet=mesh(fixed,'Folio leaf '+(index+1),geo,[prints[index],index===0?skyPrint:verso]);
    sheet.castShadow=false;
    let current=-1;
    function pose(t){
      if(t===current)return;
      current=t;
      const curl=Math.sin(t*Math.PI),spineY=.0215+.0025*t;
      for(let i=0;i<columns.length;i++){
        const x=columns[i],u=x/leafWidth,dip=paperDip(x);
        const depth=leafDepth/2-cornerCut(x,leafWidth,.004);
        const rightY=leafTop-.0215-dip+rightGap(index);
        const leftY=.0001+dip-rightGap(1-index);
        for(let j=0;j<=strips;j++){
          const v=j/strips,z=depth*(2*v-1);
          const angle=t*openingAngle+curl*((.48-u)*.64+(v-.5)*u*.29);
          const c=Math.cos(angle),s=Math.sin(angle);
          for(let face=0;face<2;face++){
            const y=rightY+(leftY-rightY)*t+(face?-.5:.5)*paperThickness;
            pos.setXYZ(face*sideCount+i*stride+j,c*x-s*y,spineY+s*x+c*y,z);
          }
        }
      }
      pos.needsUpdate=true;geo.computeVertexNormals();
    }
    pose(0);
    return {sheet,pose,get fraction(){return current;}};
  }
  const leaves=[looseLeaf(0),looseLeaf(1)];
  // Rounded leather back, with three raised bands following the case rather than the page.
  const spineProfile=new THREE.Shape();spineProfile.moveTo(0,.001);spineProfile.quadraticCurveTo(-.014,.002,-.014,.0215);
  spineProfile.quadraticCurveTo(-.014,.040,0,.042);spineProfile.closePath();
  const spineGeo=new THREE.ExtrudeGeometry(spineProfile,{depth:.342,bevelEnabled:false,curveSegments:8});
  spineGeo.translate(0,0,-.171);
  const spine=mesh(fixed,'Rounded leather spine',spineGeo,leather);
  const bandMat=material('#674b38',{roughness:.74});
  for(const z of [-.109,0,.109]) {
    const band=new THREE.Mesh(spineGeo,bandMat);band.scale.set(1.13,1,.022);band.position.z=z;spine.add(band);
  }

  // A wheel-thrown cup: continuous outside, rolled lip, inside wall and recessed floor.
  const cup=new THREE.Group();cup.name='Celadon stoneware cup';cup.userData.loungeProp='cup';
  cup.position.set(.32,surfaceY,.095);cup.rotation.y=-.27;table.add(cup);
  const glazeMap=canvasMap(384,256,(ctx,w,h)=>{
    const wash=ctx.createLinearGradient(0,h,0,0);
    const stops=[[0,'#997b5b'],[.13,'#b29a78'],[.19,'#829485'],[.28,'#83968a'],[.38,'#92a599'],[.465,'#9eafa0'],[.53,'#c2b89b'],[.625,'#bcc4ad'],[1,'#a7b4a2']];
    for(const [p,color] of stops)wash.addColorStop(p,color);
    ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);
    grain(ctx,w,h,10500,'rgba(246,232,205,.16)','rgba(87,58,38,.12)');
    for(let i=0;i<95;i++){ctx.fillStyle='rgba(73,51,35,.27)';ctx.fillRect(random()*w,random()*h,1.1,.9);}
  });
  const glaze=material('#ffffff',{map:glazeMap,roughness:.37});
  const profile=[[.0001,.006],[.025,.006],[.027,.001],[.030,.0002],[.032,.001],[.033,.006],[.034,.009],[.036,.012],
    [.040,.018],[.046,.032],[.050,.052],[.052,.071],[.0527,.086],[.0534,.094],[.0548,.099],[.0545,.101],[.0530,.102],[.0511,.1014],
    [.0497,.0995],[.0489,.096],[.0484,.085],[.0478,.074],[.045,.052],[.041,.035],[.035,.022],[.025,.016],[.011,.014],[.0001,.014]];
  mesh(cup,'Thrown stoneware with glazed well',new THREE.LatheGeometry(profile.map(([r,y])=>new THREE.Vector2(r,y)),48),glaze);
  const handleCurve=new THREE.CatmullRomCurve3([[.047,.082,-.002],[.062,.085,-.001],[.081,.083,0],[.090,.068,.001],
    [.086,.051,.001],[.074,.039,0],[.057,.032,0],[.044,.033,-.001]].map(p=>new THREE.Vector3(...p)));
  const handleGeo=new THREE.TubeGeometry(handleCurve,32,.0068,12,false);
  const positions=handleGeo.attributes.position,point=new THREE.Vector3(),centre=new THREE.Vector3();
  for(let i=0;i<=32;i++) {
    const t=i/32;handleCurve.getPointAt(t,centre);
    const rootFlare=1+.78*Math.exp(-t*t/.008)+.73*Math.exp(-((1-t)**2)/.012);
    for(let j=0;j<=12;j++){
      const idx=i*13+j;
      point.fromBufferAttribute(positions,idx).sub(centre).multiplyScalar(rootFlare);
      point.z*=1.14;point.add(centre);positions.setXYZ(idx,point.x,point.y,point.z);
    }
  }
  handleGeo.computeVertexNormals();
  mesh(cup,'Pulled loop handle',handleGeo,material('#91a396',{roughness:.39}));

  let progress=0,open=false,page=1,turn=null,closeProgress=1;
  const closing=[0,0],pageHits=[];
  const ready=()=>open&&progress===1&&!turn;
  function setBookOpen(value){
    const wanted=Boolean(value);
    if(wanted===open)return;
    open=wanted;
    if(!open){
      setFortuneFilm(null);
      closeProgress=progress||1;
      leaves.forEach((leaf,i)=>{closing[i]=leaf.fraction;});
    }else{
      leaves.forEach(leaf=>leaf.pose(0));
      void prepareFortuneSpreadArt();
    }
    page=1;turn=null;
  }
  function turnPage(direction){
    if(!ready()||(direction!==1&&direction!==-1))return false;
    const to=page+direction;
    if(to<1||to>3)return false;
    if(page===2)setFortuneFilm(null);
    if(to===2)void prepareFortuneSpreadArt();
    turn={to,forward:direction>0,leaf:leaves[Math.min(page,to)-1],elapsed:0};
    return true;
  }
  return {
    book,cup,prepareFortuneArt,prepareFortuneSpreadArt,prepareFilmEdges:filmEdges.prepare,setFortuneFilm,setFortuneLoadRange,fortuneCompass:bearing,
    // Sample the settled sky face of the first turned sheet in book space.
    // Its fore-edge and gutter retain the real binding curvature under the film.
    fortuneVersoPoint(u,v,out){
      const x=(1-u)*leafWidth,dip=paperDip(x);
      const y=.0001+dip-rightGap(1)-paperThickness/2;
      const c=Math.cos(openingAngle),sn=Math.sin(openingAngle);
      return out.set(fixed.position.x+c*x-sn*y,.024+sn*x+c*y,(.5-v)*leafDepth);
    },
    get isOpen(){return open;},
    get isAnimating(){return progress!==(open?1:0)||Boolean(turn);},
    get bookReady(){return ready();},
    get pageBusy(){return Boolean(turn);},
    get currentPage(){return page;},
    setBookOpen,turnPage,
    toggleBook(){setBookOpen(!open);},
    pageAction(raycaster,outPoint){
      if(!ready())return null;
      book.updateWorldMatrix(true,true);
      pageHits.length=0;
      const hit=raycaster.intersectObject(book,true,pageHits)[0];
      if(hit?.object!==(leaves[page-1]?.sheet??menuLeaf)||hit.face.materialIndex!==0)return null;
      const x=hit.uv.x*pageWidth,y=(1-hit.uv.y)*pageHeight;
      const row=pageRows[page-1].find(row=>x>=row.left&&x<=row.right&&y>=row.top&&y<row.bottom);
      if(!row)return null;
      outPoint?.copy(hit.point);
      return row.id;
    },
    pageActionPoint(action,out,u=.5,v=.5){
      if(!ready())return null;
      const row=pageRows[page-1].find(entry=>entry.id===action);
      if(!row)return null;
      const x=(row.left+(row.right-row.left)*u)/pageWidth*leafWidth;
      const z=((row.top+(row.bottom-row.top)*v)/pageHeight-.5)*leafDepth;
      const i=columns.findIndex(col=>col>=x);
      const a=columns[Math.max(0,i-1)],b=columns[i];
      const dip=a===b?paperDip(x):THREE.MathUtils.lerp(paperDip(a),paperDip(b),(x-a)/(b-a));
      out.set(x,leafTop-dip+(page===3?0:rightGap(page-1)+paperThickness/2),z);
      return menuLeaf.localToWorld(out);
    },
    update(dt,reducedMotion=false){
      const delta=Math.min(dt,.1);
      const goal=open?1:0;
      if(progress!==goal){
        progress=reducedMotion?goal:Math.max(0,Math.min(1,progress+(open?1:-1)*delta/.55));
        const ease=progress*progress*(3-2*progress);
        hinge.rotation.z=ease*openingAngle;hinge.position.y=.0215+.0025*ease;
        spine.scale.y=1-.56*ease;
        if(!open){
          const r=progress/closeProgress;
          leaves.forEach((leaf,i)=>leaf.pose(closing[i]*r*r*(3-2*r)));
        }
      }
      if(turn){
        turn.elapsed=reducedMotion?1:Math.min(1,turn.elapsed+delta/.55);
        const t=turn.elapsed,ease=t*t*(3-2*t);
        turn.leaf.pose(turn.forward?ease:1-ease);
        if(t===1){page=turn.to;turn=null;}
      }
    }
  };
}
