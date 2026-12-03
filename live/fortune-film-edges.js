// The rock is anchored to the sheet. Only the low-frequency light from each
// side of the original film follows playback, including pauses and seeking.
// Each pair of 20-row strips records the left and right sides of one film.
const filmProfiles = {
  nifeng:   {row:0, reveal:.40},
  weideng:  {row:10,reveal:.42},
  weidu:    {row:11,reveal:.42},
  chixin:   {row:5, reveal:.42},
  weijie:   {row:13,reveal:.42},
  bloom:    {row:3, reveal:.45},
  wind:     {row:4, reveal:.22},
  good:     {row:6, reveal:.42},
  tongming: {row:1, reveal:.16},
  luming:   {row:8, reveal:.16},
  super:    {row:2, reveal:.20},
  houyu:    {row:7, reveal:.39},
  weihen:   {row:12,reveal:.45},
  yunchui:  {row:14,reveal:.45},
  rest:     {row:9, reveal:.32}
};
export const fortuneFilmIds = Object.keys(filmProfiles);
export const stoneFunctions = `
uniform float stoneWeight;
uniform sampler2D stoneAtlas;
uniform sampler2D bareStone;
uniform sampler2D filmLight;
uniform float filmRow;
uniform float lightMapHeight;
uniform float revealStart;
uniform float filmPosition;
uniform bool windClip;
uniform sampler2D windLight;
uniform vec2 windLightTimes;
uniform float moviePixelWidth;
uniform float windSeconds;
uniform mat3 windToOpening;

vec3 lightAt(float time, float side, float height) {
  // In this atlas rows run from the head of the page down to its foot.
  vec2 uv = vec2((.5+127.*time)/128.,
                 ((filmRow*2.+side)*20.+clamp((1.-height)*20.,.5,19.5))/lightMapHeight);
  return texture2D(filmLight, uv).rgb;
}

vec3 windPageEdge(vec2 page, vec2 frameUv, float edge, float depth) {
  // Project only the photographed dial and the stone just outside the join.
  // The outer paper stays put as the camera moves and the landscape appears.
  float landscape = smoothstep(4.90,5.73,windSeconds);
  vec3 paper = texture2D(bareStone,page).rgb;
  if (landscape < 1.) {
    vec3 projected = windToOpening*vec3(frameUv,1.);
    vec2 opening = projected.xy/projected.z;
    vec2 plate = (opening-.5)*fortuneFit+.5;
    float radius = length((opening-vec2(.5,.5566))/vec2(.528,.270));
    float rim = 1.-smoothstep(1.01,1.10,radius);
    float apron = 1.-smoothstep(0.,.76,depth);
    float edgeFade = min(min(plate.x,1.-plate.x),min(plate.y,1.-plate.y));
    float coverage = max(rim,apron)*smoothstep(0.,.016,edgeFade);
    paper = mix(paper,texture2D(stoneAtlas,plate).rgb,coverage*(1.-landscape));
  }
  float v = (edge*64.+clamp((1.-frameUv.y)*64.,.5,63.5))/128.;
  vec3 first = texture2D(windLight,vec2(windLightTimes.x,v)).rgb;
  vec3 now = texture2D(windLight,vec2(windLightTimes.y,v)).rgb;
  if (landscape < 1.) {
    // Meter the fog on the stone above and below the rim. The rotating
    // brass markings move through the source border but emit no light.
    float upper = (edge+.12)*.5, lower = (edge+.88)*.5;
    float heightMix = smoothstep(.12,.88,1.-frameUv.y);
    vec3 baseFog = mix(texture2D(windLight,vec2(windLightTimes.x,upper)).rgb,
                       texture2D(windLight,vec2(windLightTimes.x,lower)).rgb,heightMix);
    vec3 fog = mix(texture2D(windLight,vec2(windLightTimes.y,upper)).rgb,
                   texture2D(windLight,vec2(windLightTimes.y,lower)).rgb,heightMix);
    float weather = smoothstep(2.70,2.80,windSeconds)*(1.-smoothstep(3.93,4.17,windSeconds));
    first = mix(baseFog,first,landscape);
    now = mix(mix(baseFog,fog,weather),now,landscape);
  }
  const vec3 weights = vec3(.2126,.7152,.0722);
  float base = dot(first,weights);
  float luminance = dot(now,weights);
  float mist = clamp((luminance-base)/max(1.-base,.02),0.,1.);
  float contrast = (1.-mist)*min(1.,(luminance+.02)/(base+.02));
  vec3 underLight = max(vec3(0.),now+(paper-first)*contrast);
  vec3 ink = mix(paper,underLight,1.-.54*smoothstep(0.,1.,depth));

  // At contact, use a two-dimensional sliver at its native pixel scale.
  // The footprint stays fixed as the fog brightens and clears.
  float offset = abs(frameUv.x-edge);
  float pixels = offset*moviePixelWidth;
  if (pixels < 2.) {
    vec2 sampleUv = vec2(mix(offset,1.-offset,edge),frameUv.y);
    vec3 contact = texture2D(fortuneFrame,sampleUv).rgb;
    if (fortuneDecodeVideo) {
      contact = mix(pow(contact*.9478672986+vec3(.0521327014),vec3(2.4)),
                    contact*.0773993808,vec3(lessThanEqual(contact,vec3(.04045))));
    }
    ink = mix(contact,ink,smoothstep(0.,2.,pixels));
  }
  return ink;
}

vec3 extendedStone(vec2 page, float edge, float height, float depth, vec3 seam) {
  // The disc reaches a few pixels past the film edge during the opening.
  // Switch to bare stone as the photographed disc recedes into the reveal.
  float dissolve = smoothstep(revealStart,revealStart+.055,filmPosition);
  vec3 rock = mix(texture2D(stoneAtlas,page).rgb,texture2D(bareStone,page).rgb,dissolve);
  vec3 first = lightAt(0.,edge,height);
  vec3 now = lightAt(filmPosition,edge,height);
  vec3 delta = now-first;

  // Broad changes in the film light only the stone nearest the frame. Dark
  // stone and its fine grain are still visible through a bright reveal.
  const vec3 weights = vec3(.2126,.7152,.0722);
  vec3 rise = max(delta,0.);
  float flare = smoothstep(.024,.17,dot(rise,weights));
  float reach = .14+.86*exp(-3.8*depth*depth);
  float grain = dot(rock-first,weights);
  float scatter = mix(.43+clamp(dot(rock,weights)*7.,0.,.55),
                      clamp(1.+grain*2.,.83,1.19),flare);
  vec3 light = rise*reach*scatter;
  vec3 shade = clamp((now+.017)/(first+.017),.30,1.);
  vec3 litStone = rock*mix(vec3(1.),shade,reach*.68)+light;
  // Use the actual boundary for a short join, then hand off completely to
  // the unique stone grain. The dial, type and moving needle stay in-frame.
  float feather = mix(.024,mix(.14,.34,flare),dissolve);
  return mix(seam,litStone,smoothstep(0.,feather,depth));
}`;

const stoneTiers = new Set(['caution', 'bloom', 'wind']);

// The texture lives for one draw, including suspension when the book closes.
export function bindFortuneFilm(texture, result) {
  const video = texture.image;
  const film = {profile:filmProfiles[result.id], wind:result.id === 'wind',
    stoneMiddle:stoneTiers.has(result.tier), time:null};
  texture.userData.fortuneFilm = film;
  if (typeof video.requestVideoFrameCallback === 'function') {
    const presented = (_, frame) => {
      film.time = frame.mediaTime;
      callback = video.requestVideoFrameCallback(presented);
    };
    const seeking = () => { film.time = null; };
    let callback = video.requestVideoFrameCallback(presented);
    video.addEventListener('seeking', seeking);
    texture.addEventListener('dispose', () => {
      video.cancelVideoFrameCallback(callback);
      video.removeEventListener('seeking', seeking);
    });
  }
  return film;
}

let assets;
function fetchArtwork(THREE) {
  if (!assets) {
    const loader = new THREE.TextureLoader();
    const load = name => loader.loadAsync(new URL('./fortune-media/'+name,import.meta.url).href);
    assets = Promise.all([
      load('fortune-stone-bleed.webp'), load('fortune-stone-clean.webp'),
      load('film-light.png'), load('wind-edge-light.png'),
      new THREE.FileLoader().setResponseType('json').loadAsync(new URL('./fortune-media/wind-dial-motion.json',import.meta.url).href)
    ]).then(([rock,bare,light,windLight,motion]) => {
      rock.colorSpace = bare.colorSpace = THREE.SRGBColorSpace;
      rock.anisotropy = bare.anisotropy = 8;
      for (const map of [light, windLight]) {
        map.colorSpace = THREE.SRGBColorSpace;
        map.flipY = false;
        map.generateMipmaps = false;
        map.minFilter = map.magFilter = THREE.LinearFilter;
      }
      return {rock,bare,light,windLight,motion};
    }).catch(error => { assets = null; throw error; });
  }
  return assets;
}

export function createFilmEdges(THREE) {
  const uniforms = {
    stoneWeight:{value:0}, stoneAtlas:{value:null}, bareStone:{value:null}, filmLight:{value:null},
    lightMapHeight:{value:1}, filmRow:{value:0}, revealStart:{value:0}, filmPosition:{value:0},
    windClip:{value:false}, windLight:{value:null}, moviePixelWidth:{value:720},
    windSeconds:{value:0}, windToOpening:{value:new THREE.Matrix3()}, windLightTimes:{value:new THREE.Vector2()}
  };
  let art, loading, lastWindFrame = -1;
  function prepare() {
    if (!loading) loading = fetchArtwork(THREE).then(result => {
      art = result;
      uniforms.stoneAtlas.value = art.rock;
      uniforms.bareStone.value = art.bare;
      uniforms.filmLight.value = art.light;
      uniforms.lightMapHeight.value = art.light.image.height;
      uniforms.windLight.value = art.windLight;
      uniforms.windLightTimes.value.x = .5/art.windLight.image.width;
      return true;
    }).catch(() => { loading = null; return false; });
    return loading;
  }
  function update(texture) {
    const film = texture.userData.fortuneFilm;
    if (!art || !film?.profile) { uniforms.stoneWeight.value = 0; return; }
    const video = texture.image;
    const duration = video.duration;
    if (!(duration > 0) || !Number.isFinite(duration)) { uniforms.stoneWeight.value = 0; return; }
    const time = film.time ?? video.currentTime;
    const remaining = Math.min(time,duration-time);
    uniforms.stoneWeight.value = film.stoneMiddle ? 1 : 1-THREE.MathUtils.smoothstep(remaining,.5,.68);
    uniforms.filmPosition.value = Math.min(1,Math.max(0,time/duration));
    uniforms.filmRow.value = film.profile.row;
    uniforms.revealStart.value = film.profile.reveal;
    uniforms.windClip.value = film.wind;
    if (!film.wind) return;
    const frames = art.windLight.image.width, index = time*frames/duration;
    const at = film.time == null ? Math.floor(index+1e-6) : Math.round(index);
    const frame = THREE.MathUtils.clamp(at,0,frames-1);
    if (frame === lastWindFrame) return;
    lastWindFrame = frame;
    uniforms.windLightTimes.value.y = (frame+.5)/frames;
    uniforms.windSeconds.value = frame*duration/frames;
    uniforms.moviePixelWidth.value = video.videoWidth || 720;
    const {firstFrame,matrices} = art.motion;
    if (frame < firstFrame) uniforms.windToOpening.value.identity();
    else uniforms.windToOpening.value.set(...matrices[Math.min(frame-firstFrame,matrices.length-1)]);
  }
  return {uniforms,prepare,update};
}
