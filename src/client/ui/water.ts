// The water in the inkstone, and the light on it, drawn by the graphics card. The
// stone itself is a picture (stone/stone.ts makes it): it lies still, so it
// can be worked out once, and better. Nothing of React is in here: the page that says
// what Inkstone is (demo/landing) draws it too.

export const VERTEX = '#version 300 es\nin vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }';
export const FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 place;uniform float rain,time,drop,much,mark_,night,full,level;uniform vec3 ink,stir;
uniform vec3 taps[8];uniform sampler2D stone;
out vec4 o;
// The slope is given: past a branch the card cannot work it out, and draws dots along it.
vec4 seen(vec2 at,float px){return textureGrad(stone,at*.42+.5,vec2(.42*px,0.),vec2(0.,.42*px));}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float cloud(vec2 p){float s=0.,m=.5;for(int i=0;i<5;i++){s+=m*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;m*=.5;}return s;}
float box(vec2 p,vec2 half_,float soft){vec2 d=smoothstep(half_+soft,half_-soft,abs(p));return d.x*d.y;}
const vec2 c=vec2(.086,.179);const float r=.686;
// How far its floor is under its face: a wall on the far side, and on the near side a slope to grind on. As stone/stone.ts cuts it.
float ground(vec2 q){
  float lip=(length(q)-1.)*r,near=smoothstep(-.45,.95,-dot(q,normalize(c)));
  float slope=smoothstep(.055,-.4,lip);
  return mix(smoothstep(.006,-.028,lip)*.105,slope*slope*(3.-2.*slope)*.15,near);
}
// A ring that runs out from where a drop fell, and dies away.
vec2 wake(vec2 q,vec2 from,float t,float speed,float dies){
  if(t<=0.||t>4.5)return vec2(0.);
  vec2 to=q-from;float d=length(to),x=d-t*speed;
  return to/max(d,.02)*cos(x*46.)*exp(-x*x*150.)*exp(-t*dies)*smoothstep(0.,.06,t);
}
void main(){
  vec2 p=(gl_FragCoord.xy-place.xy)/place.z;
  float px=1./place.z,d=length(p);
  vec2 q=(p-c)/r;float e=length(q);
  // How deep the water is. It was poured in where it is deepest.
  float depth=ground(q)-mix(.155,.058,level);
  vec2 leans=vec2(dFdx(depth),dFdy(depth));
  // Beyond its shadow there is nothing to work out.
  if(d>1.19){o=vec4(0.);return;}
  vec4 all=seen(p,px);
  vec3 body=all.rgb;
  // Its grain is finer than any picture of it, and the gold in it plays with the light.
  float grain=clamp(.42/px,90.,420.),fine=noise(p*grain),finer=noise(p.yx*grain*1.9+7.);
  float gold=smoothstep(.14,.34,body.r-body.b);
  body*=1.+((fine-.5)*.2+(finer-.5)*.16)*(1.-gold*.6);
  float sweep=dot(p,vec2(.62,-.78))-stir.x*.32+stir.y*.3-.12*sin(time*.23);
  body+=gold*body*exp(-sweep*sweep*26.)*.75;
  float edge_=max(abs(leans.x)+abs(leans.y),1e-5);
  float pool=smoothstep(-edge_,edge_,depth)*step(e,1.);
  vec3 water=vec3(0.);
  if(pool>0.){
  vec2 out_=q/max(e,.001);
  vec3 pale=mix(vec3(.958,.951,.935),vec3(.80,.79,.765),night);
  // Fine rain, and the drop that comes with an answer: how the surface leans.
  float age=time-drop;
  vec2 lean=wake(q,vec2(0.),age-.5,.62,1.5)*2.2;
  for(int i=0;i<9;i++){
    float o_=float(i),every=2.7+1.9*hash(vec2(o_,3.7)),turn_=time/every+hash(vec2(o_,8.1)),n_=floor(turn_);
    float way=6.2832*hash(vec2(n_,o_)),off=.88*sqrt(hash(vec2(o_+.5,n_)));
    lean+=rain*wake(q,vec2(cos(way),sin(way))*off,fract(turn_)*every,.34,1.7)*(.45+.55*hash(vec2(n_+.3,o_)));
  }
  for(int i=0;i<8;i++)lean+=wake(q,taps[i].xy,time-taps[i].z,.42,2.2)*.5;
  // It never lies quite still.
  lean+=(vec2(noise(q*3.2+time*.22),noise(q*3.2+7.-time*.19))-.5)*.1*rain;
  // What is under it is seen bent.
  vec2 w=q-lean*.075;
  vec2 near=w-stir.xy;float a=stir.z*1.5*exp(-dot(near,near)*4.);
  w=stir.xy+mat2(cos(a),-sin(a),sin(a),cos(a))*near;
  float slow=time*.04,open=.3+.72*much;
  vec2 k=w/open*.86;
  vec2 bend=vec2(cloud(k*1.5+3.1+slow),cloud(k*1.5+10.4-slow));
  vec2 curl=vec2(cloud(k*2.2+bend*2.6+1.7+slow),cloud(k*2.2+bend*2.6+9.2));
  float inks=cloud(k*1.7+curl*2.4+3.1),far=length(k*vec2(.88,1.04)+(curl-.5)*1.15);
  float edge=smoothstep(.95,.1,far),threads=pow(1.-abs(inks*2.-1.),3.2);
  float thick=edge*(.24+.62*smoothstep(.32,.72,inks)+.6*threads)*(.62+.42*much);
  thick=clamp(thick,0.,.965)*smoothstep(0.,.04,much);
  // Ink that rises from below until it is all there is, with a front as ink has it.
  if(full>0.){
    float climb=mix(-1.5,1.42,full),by=w.y+(cloud(w*1.6+curl*1.7+slow)-.5)*1.25*(1.-full*full*.6)+(noise(w*7.+bend*4.)-.5)*.07;
    float under=smoothstep(climb+.02,climb-.2,by),haze=smoothstep(climb+.34,climb-.1,by);
    thick=max(thick,max(under*.985,haze*haze*.5));
  }
  float fall=clamp(age/.5,0.,1.);
  float bead=smoothstep(1.,.82,length(q)/mix(.17,.045,fall*fall))*smoothstep(0.,.25,age)*step(age,.5);
  thick=max(thick,bead);
  // The floor through it, wet and dark; and the deeper it gets, the more of what one sees is the light of the room.
  vec3 wet=seen(p-lean*depth*.6,px).rgb*vec3(.60,.61,.63);
  float light=smoothstep(.0,.05,depth+(noise(q*2.3+4.)-.5)*.012+dot(lean,vec2(.3,.4))*.03);
  float sky=.93+.05*smoothstep(-.9,.9,q.y-q.x*.6);
  water=mix(wet,pale*sky,light*light*(3.-2.*light));
  // Still water is a mirror: along the wall it shows the wall, and a rim of light on it.
  float into=1.-e+dot(lean,out_)*.05,walls=1.-smoothstep(-.45,.75,-dot(q,normalize(c)));
  float high=mix(.045,.105,smoothstep(-.5,1.,dot(out_,vec2(-.42,.9))));
  float mirror=smoothstep(high+.016,high-.012,into)*smoothstep(.0,.5,walls);
  vec3 wall=mix(vec3(.082,.083,.087),vec3(.115,.114,.112),smoothstep(high*.5,high,into))+.10*smoothstep(.007,.0,abs(into-high*.78))*smoothstep(.2,1.,dot(out_,vec2(.75,-.6)));
  water=mix(water,wall,mirror*.96);
  water*=1.-.17*smoothstep(high+.22,high,into)*walls;
  water=mix(water,vec3(.052,.052,.052),thick*(.35+.65*smoothstep(.0,.03,depth)));
  // The room in it: a tall window, the wall around it.
  vec2 at=q+lean*.5;
  at=mat2(.94,-.34,.34,.94)*at;
  float blur=.012+.024*length(at);
  float pane=box(at-vec2(-.36,.3),vec2(.135,.4),blur)+box(at-vec2(-.05,.3),vec2(.135,.4),blur);
  pane*=1.-.85*box(at-vec2(-.2,.38),vec2(.6,.012),blur*.6);
  float shine=.5+.5*smoothstep(-.2,.8,at.y),grazing=.55+.45*smoothstep(.2,1.,e);
  float back=.055*smoothstep(-1.1,.9,at.y-at.x*.4);
  water+=(pane*shine*mix(.13,.42,thick)+back*thick)*grazing*(1.-mirror)*mix(1.,.8,night)*vec3(.97,.985,1.);
  // And the sharp glint wherever a ripple turns to the light.
  vec3 top=normalize(vec3(lean*1.9,1.));
  float glint=pow(max(dot(top,normalize(vec3(-.36,.5,1.))),0.),90.);
  water+=glint*mix(.5,.75,thick)*(1.-mirror);
  water-=clamp(-dot(lean,vec2(-.6,.8)),0.,1.)*.2*(1.-thick);
  // Where it ends it is drawn up a little: dark towards the light, bright away from it.
  float rims=depth/edge_*px;
  float draws=smoothstep(.0075,.0,abs(rims-.0045)),turned=dot(normalize(leans+1e-7),normalize(vec2(-.6,.75)));
  water+=draws*mix(-.05,.34,smoothstep(-.1,1.,turned))*mix(1.,.55,mirror);
  }
  vec3 col=mix(body,water*1.,pool);
  float disc=smoothstep(1.+px,1.-px,d),well=smoothstep(1.+px/r,1.-px/r,e),flat_=disc*(1.-well);
  o=mix(vec4(col,max(all.a,pool)),vec4(ink*flat_,flat_),mark_);
}`;

/** How much of the canvas the stone fills; its shadow needs the rest. */
export const FILLS = 0.84;
/** The well, in the stone's own radius: where it lies and how wide it is. Both as in the logo. */
export const WELL = { x: 0.086, y: 0.179, wide: 0.686 };
const MOST_PIXELS = 1300 * 1300;
/** Slower than this for a while, and it is drawn with fewer pixels. */
const SLOW_MS = 24;
const FEWEST = 0.45;
const NAMES = ['rain', 'place', 'time', 'drop', 'much', 'mark_', 'night', 'full', 'ink', 'stir', 'taps', 'level'] as const;
const TAPS = 8;
const LONG_AGO = -99;

/** `ink`: how dark the water is to get, 0 to 1. `mark`: turn into the flat logo, since `turned`. `fell`: when the last drop did, by `clock`. `full`: how high ink has risen in it, 0 to 1. */
export interface Wanted { ink: number; mark: boolean; fell: number; turned: number; full: number; clock: () => number }
export const wants = (ink: number, mark = false): Wanted => ({ ink, mark, fell: -9, turned: 0, full: 0, clock: () => 0 });

export interface How {
  /** Where the picture of the stone without its water is, by day and by night. Nothing is drawn before it is there, and then this is called once. */
  stone: (night: boolean) => string;
  begins?: () => void;
  /** Not to be seen now, so not drawn. */
  rests?: () => boolean;
  /** Where the middle of the stone is on the canvas and how far it reaches, in CSS pixels. Without it, it fills the canvas. */
  place?: () => { x: number; y: number; reach: number };
  most?: number;
  /** What it is drawn as there may stand before anybody looks: it does not begin with a drop. */
  goesOn?: boolean;
  /** Hardly a drop falls into it, and only whoever moves over it stirs the ink. */
  calm?: boolean;
}
/** `stop` it. And where somebody moves or presses, in CSS pixels of the window. */
export interface Poured { stop: () => void; moves: (x: number, y: number) => void; taps: (x: number, y: number) => void }

/** What it is drawn as where nothing may move, and in the pictures of it. */
const STILL_AT = 9;

/** How long the water takes to run in, in ms, and how full it is before ink comes into it. */
const [RUNS_IN, INKS_FROM] = [2200, 0.55] as const;

/** Draws it until what comes back is called, or gives null where there is no graphics card to ask. */
export function pour(element: HTMLCanvasElement, wanted: Wanted, { stone, begins, rests = () => false, most = MOST_PIXELS, goesOn = false, calm = false, place = () => ({ x: element.clientWidth / 2, y: element.clientHeight / 2, reach: element.clientHeight / 2 * FILLS }) }: How): Poured | null {
  const gl = element.getContext('webgl2', { premultipliedAlpha: true, antialias: false });
  const program = gl?.createProgram();
  if (!gl || !program) return null;
  for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, 'corner');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = Object.fromEntries(NAMES.map((name) => [name, gl.getUniformLocation(program, name)])) as Record<typeof NAMES[number], WebGLUniformLocation | null>;

  // The stone, as it is seen by day or by night.
  let [lies, runs]: [night: boolean | null, since: number | null] = [null, null];
  const lay = (night: boolean) => {
    if (lies === night) return;
    lies = night;
    const picture = new Image();
    picture.onload = () => {
      if (lies !== night) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.generateMipmap(gl.TEXTURE_2D);
      shown = '';
      runs ??= performance.now();
    };
    picture.src = stone(night);
  };
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);

  const taps = Array.from({ length: TAPS }, () => [0, 0, LONG_AGO]);

  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const begun = performance.now();
  // As if it had been lying there a while.
  const since = goesOn ? STILL_AT : 4;
  // Time stands still while it rests, or it would jump when it goes on.
  let rested = 0;
  wanted.clock = () => (performance.now() - begun - rested) / 1000 + since;
  wanted.fell = goesOn ? LONG_AGO : wanted.clock() + 0.25;
  const pointer = { x: 0, y: 0, push: 0, much: 0 };
  let [frame, last, much, fine, slow] = [0, begun, still ? wanted.ink : 0, 1, 0];
  let shown = '';
  const draw = () => {
    const now = performance.now();
    const took = now - last;
    last = now;
    frame = requestAnimationFrame(draw);
    const { color } = getComputedStyle(element);
    const [r = 0, g = 0, b = 0] = color.match(/[\d.]+/gu)?.map(Number) ?? [];
    lay(r > 128);
    if (runs === null) return;
    // Nobody sees how it gets there.
    if (rests()) { if (goesOn) { much = wanted.ink; rested += took; } return; }
    // Not counted while the page was away, nor for a single hiccup.
    slow = took > 250 ? 0 : slow * 0.94 + took * 0.06;
    if (slow > SLOW_MS && fine > FEWEST) { fine = Math.max(FEWEST, fine * 0.75); slow = 0; }
    const { clientWidth, clientHeight } = element;
    const dense = Math.min(window.devicePixelRatio, 2, Math.sqrt(most / Math.max(1, clientWidth * clientHeight))) * fine;
    const [wide, high] = [Math.round(clientWidth * dense), Math.round(clientHeight * dense)];
    if (element.width !== wide || element.height !== high) { element.width = wide; element.height = high; }
    gl.viewport(0, 0, wide, high);
    const { x, y, reach } = place();
    const level = still ? 1 : 1 - (1 - Math.min(1, (now - runs) / RUNS_IN)) ** 3;
    const { ink: goal, fell, mark: flat, turned } = wanted;
    if (still) much = goal;
    else if (wanted.clock() > fell + 0.5 && level > INKS_FROM) much += (goal - much) * (1 - Math.exp(-Math.min(took, 100) * 0.0011));
    pointer.much += (pointer.push - pointer.much) * 0.05;
    pointer.push *= 0.97;
    const flatness = flat ? Math.min(1, Math.max(0, (now - turned - 400) / 500)) : 0;
    // Water that stands still is drawn when it is to look different, not all the time: without a graphics card that takes all the machine has.
    const looks = [wide, high, x, y, reach, much, wanted.full, flatness, level, color, pointer.x, pointer.y, pointer.much.toFixed(3)].join();
    if (still && looks === shown) return;
    shown = looks;
    gl.uniform3f(at.place, x * dense, high - y * dense, reach * dense);
    gl.uniform1f(at.rain, still ? 0 : calm ? 0.4 : 1);
    gl.uniform1f(at.time, still ? STILL_AT : wanted.clock());
    gl.uniform1f(at.drop, still ? -9 : fell);
    gl.uniform1f(at.much, much);
    gl.uniform1f(at.level, level);
    gl.uniform1f(at.full, wanted.full);
    gl.uniform1f(at.mark_, flatness);
    gl.uniform1f(at.night, r > 128 ? 1 : 0);
    gl.uniform3f(at.ink, r / 255, g / 255, b / 255);
    gl.uniform3f(at.stir, pointer.x, pointer.y, pointer.much);
    gl.uniform3fv(at.taps, taps.flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    begins?.();
    begins = undefined;
  };
  draw();
  /** In the well, where 1 is its rim. */
  const inside = (x: number, y: number) => {
    const { left, top } = element.getBoundingClientRect();
    const { x: middle, y: height, reach } = place();
    return [((x - left - middle) / reach - WELL.x) / WELL.wide, ((height + top - y) / reach - WELL.y) / WELL.wide] as const;
  };
  const tap = (x: number, y: number) => { taps.shift(); taps.push([x, y, still ? LONG_AGO : wanted.clock()]); };
  const moves = (x: number, y: number) => {
    const [across, up] = inside(x, y);
    if (calm) pointer.push = Math.max(-1, Math.min(1, pointer.push + (across - pointer.x) * 1.5));
    [pointer.x, pointer.y] = [across, up];
  };
  const move = (event: PointerEvent) => { moves(event.clientX, event.clientY); pointer.push = Math.max(-1.4, Math.min(1.4, pointer.push + event.movementX * 0.012)); };
  // Every letter that is typed beside it falls into the water.
  const type = () => tap(Math.random() - 0.5, Math.random() - 0.5);
  if (!calm) { element.addEventListener('pointermove', move); window.addEventListener('input', type); }
  return {
    stop: () => { cancelAnimationFrame(frame); element.removeEventListener('pointermove', move); window.removeEventListener('input', type); },
    moves,
    taps: (x, y) => { const [across, up] = inside(x, y); if (Math.hypot(across, up) < 1) { tap(across, up); pointer.push = 1; } },
  };
}
