// The inkstone in water and light, drawn by the graphics card. Nothing of React
// is in here: the page that says what Inkstone is (demo/landing) draws it too.

const VERTEX = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }';
const FRAGMENT = `
precision highp float;
uniform vec3 place;uniform float rain,time,drop,much,mark_,night,full;uniform vec3 ink,stir;
uniform vec3 taps[8];
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float cloud(vec2 p){float s=0.,m=.5;for(int i=0;i<5;i++){s+=m*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;m*=.5;}return s;}
float box(vec2 p,vec2 half_,float soft){vec2 d=smoothstep(half_+soft,half_-soft,abs(p));return d.x*d.y;}
// One dent or grain to a cell, some of the cells, none of them round: which way it slopes, and how deep it is there.
vec3 dent(vec2 p,float many){
  vec2 i=floor(p),to=fract(p)-.5-(vec2(hash(i+3.7),hash(i+19.3))-.5)*.56;
  float size=.21*smoothstep(1.-many,1.,hash(i+7.9))*(.75+.5*noise(p*4.3+11.));
  if(size<.02)return vec3(0.);
  float turn_=6.28*hash(i+41.1);to=mat2(cos(turn_),-sin(turn_),sin(turn_),cos(turn_))*to*vec2(1.,1.+.8*hash(i+23.));
  float x=length(to)/size,in_=smoothstep(1.,.45,x);
  to=mat2(cos(turn_),sin(turn_),-sin(turn_),cos(turn_))*to;
  return vec3(to/size*smoothstep(1.15,.8,x)*smoothstep(0.,.5,x),in_);
}
// A ring that runs out from where a drop fell, and dies away.
vec2 wake(vec2 q,vec2 from,float t,float speed,float dies){
  if(t<=0.||t>4.5)return vec2(0.);
  vec2 to=q-from;float d=length(to),x=d-t*speed;
  return to/max(d,.02)*cos(x*46.)*exp(-x*x*150.)*exp(-t*dies)*smoothstep(0.,.06,t);
}
void main(){
  vec2 p=(gl_FragCoord.xy-place.xy)/place.z;
  float px=1./place.z;
  vec2 c=vec2(.086,.179);float r=.686;
  float d=length(p);vec2 q=(p-c)/r;float e=length(q);
  // Beyond its shadow there is nothing to work out.
  if(d>1.21){gl_FragColor=vec4(0.);return;}
  // Found and ground by hand: never quite round, and worn where it was held.
  float cut=.992+(noise(p*1.7+4.)-.5)*.05+(noise(p*5.3)-.5)*.013+(noise(p*22.)-.5)*.0035-.011*smoothstep(.7,.88,noise(p*12.+3.));
  float disc=smoothstep(cut+px,cut-px,d),pool=smoothstep(1.+px/r,1.-px/r,e);
  // The stone: slate with a rim around it, and within the rim a floor to grind on that leads down to the ink. Matt, lit from the upper left.
  vec3 stone=vec3(0.);
  // How wide the floor is there, and how far it goes on under the water.
  vec2 out_way=q/max(e,.001);
  float floor_=smoothstep(-.5,1.,-dot(out_way,normalize(c)));
  float beach=mix(.035,.3,floor_);
  if(e>1.-beach-.12){
  vec3 L=normalize(vec3(-.5,.66,.62));
  float grain=clamp(.42/px,90.,330.);
  float g=cloud(p*3.1+4.),fine=noise(p*grain),finer=noise(p.yx*grain*1.9+7.);
  vec2 way=p/max(d,.001);
  float worn=smoothstep(.3,.62,noise(p*1.9+13.)),rim=cut-.05-.022*noise(p*3.1+2.);
  vec2 tilt=way*pow(smoothstep(cut-.05,cut,d),1.6)*1.3-way*(1.-smoothstep(0.,mix(.05,.02,worn),abs(d-rim)))*mix(.12,.62,worn);
  tilt-=out_way*.2*smoothstep(1.3,1.02,e)*floor_;
  tilt+=(vec2(noise(p*5.),noise(p*5.+9.))-.5)*.16+(vec2(noise(p*31.),noise(p*31.+9.))-.5)*.1;
  tilt+=(vec2(fine,finer)-.5)*.34;
  // Chips and holes of three sizes, and hard grains that stand out where the softer stone has gone.
  vec3 chip=dent(p*7.3+2.6,.34),hole=dent(p*19.+5.1,.42),small=dent(p*47.+1.3,.5),grit=dent(p*29.+8.4,.5),sand=dent(p*70.+3.3,.42);
  tilt+=(grit.xy*.85+sand.xy*.55)*(1.-chip.z)-chip.xy*.6-hole.xy*.85-small.xy*.6;
  vec3 n=normalize(vec3(tilt,1.));
  // It was mud once, and lies in layers; and it has cracked and healed.
  vec2 lies=mat2(.86,.51,-.51,.86)*p;
  float bent=lies.y+(cloud(lies*vec2(1.1,1.9)+2.)-.5)*.62;
  float layers=noise(vec2(lies.x*1.7,bent*34.))*.6+noise(vec2(lies.x*3.,bent*95.))*.4;
  float brow=smoothstep(.56,.8,noise(vec2(lies.x*1.3+5.,bent*9.)));
  // Once it broke, and was mended with gold.
  vec2 seam=mat2(.181,.983,-.983,.181)*(p-vec2(-.74,.65));
  float along=seam.x,off_=seam.y-(noise(vec2(along*2.6,1.))-.5)*.24-(noise(vec2(along*8.,5.))-.5)*.06-(noise(vec2(along*24.,8.))-.5)*.012;
  float thick_=.0042+.0062*noise(vec2(along*9.,2.))*noise(vec2(along*23.,6.));
  float gold=smoothstep(thick_+px*.7,thick_-px*.7,abs(off_));
  float second=seam.x-.62-off_*.5-(noise(vec2(off_*7.,3.))-.5)*.1;
  gold=max(gold,smoothstep(.0034+px*.7,.0034-px*.7,abs(second))*step(0.,off_));
  vec3 slate=mix(vec3(.205,.205,.204),vec3(.27,.268,.262),night);
  slate*=.8+.42*g+(layers-.5)*.42-brow*.2;
  slate*=1.-.34*chip.z-.5*hole.z-.4*small.z+.42*grit.z+.3*sand.z;
  float lit=max(dot(n,L),0.);
  stone=slate*(.34+1.18*lit)+pow(max(dot(n,normalize(L+vec3(0.,0.,1.))),0.),7.)*.05;
  // Ground, not polished: it is full of small lights and small holes.
  stone*=1.+(fine-.5)*.3+(finer-.5)*.2;
  stone=mix(stone,vec3(.7,.56,.34)*(.4+.85*lit)*(.84+.32*finer),gold*.9);
  // Under the rim, on the side of the light, it lies in its shade.
  stone*=1.-.3*worn*smoothstep(rim-.09,rim-.004,d)*smoothstep(rim+.012,rim-.006,d)*smoothstep(-.1,.9,dot(way,normalize(vec2(-.6,.75))));
  }
  // The well: clear water over a pale ground, in the shade of its own lip.
  vec3 water=vec3(0.);
  if(pool>0.){
  vec3 pale=mix(vec3(.955,.947,.93),vec3(.8,.79,.765),night);
  float shade=smoothstep(.8,1.12,length(q+vec2(-.075,.1)))*.5;
  // Fine rain, and the drop that comes with an answer: how the surface leans.
  float age=time-drop;
  vec2 lean=wake(q,vec2(0.),age-.5,.62,1.5)*2.2;
  for(int i=0;i<9;i++){
    float o=float(i),every=2.7+1.9*hash(vec2(o,3.7)),turn_=time/every+hash(vec2(o,8.1)),n_=floor(turn_);
    float way=6.2832*hash(vec2(n_,o)),off=.88*sqrt(hash(vec2(o+.5,n_)));
    lean+=rain*wake(q,vec2(cos(way),sin(way))*off,fract(turn_)*every,.34,1.7)*(.45+.55*hash(vec2(n_+.3,o)));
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
  float body=cloud(k*1.7+curl*2.4+3.1),far=length(k*vec2(.88,1.04)+(curl-.5)*1.15);
  float edge=smoothstep(.95,.1,far),threads=pow(1.-abs(body*2.-1.),3.2);
  float thick=edge*(.24+.62*smoothstep(.32,.72,body)+.6*threads)*(.62+.42*much);
  thick=clamp(thick,0.,.965)*smoothstep(0.,.04,much);
  // Ink that rises from below until it is all there is, with a front as ink has it.
  if(full>0.){
    float climb=mix(-1.5,1.42,full),by=w.y+(cloud(w*1.6+curl*1.7+slow)-.5)*1.25*(1.-full*full*.6)+(noise(w*7.+bend*4.)-.5)*.07;
    float under=smoothstep(climb+.02,climb-.2,by),haze=smoothstep(climb+.34,climb-.1,by);
    thick=max(thick,max(under*.985,haze*haze*.5));
  }
  float fall=clamp(age/.5,0.,1.);
  float bead=smoothstep(1.,.82,length(q)/mix(.17,.045,fall*fall))*smoothstep(0.,.25,age)*step(age,.5);
  water=pale*(1.-shade*.62)*.955;
  // The floor goes on under it, wet and dark, until it is too deep to be seen.
  float wet=smoothstep(1.-beach-.1,1.-beach*.25,e+(cloud(w*2.6+3.)-.5)*.2*floor_);
  water=mix(water,stone*.62,wet);
  water=mix(water,vec3(.06,.059,.057),max(thick,bead));
  // The room in it: a tall window, the wall around it, the lip of the stone.
  vec2 at=q+lean*.5;
  at=mat2(.94,-.34,.34,.94)*at;
  float blur=.02+.03*length(at);
  float pane=box(at-vec2(-.36,.3),vec2(.135,.4),blur)+box(at-vec2(-.05,.3),vec2(.135,.4),blur);
  pane*=1.-.85*box(at-vec2(-.2,.38),vec2(.6,.012),blur*.6);
  float sky=.5+.5*smoothstep(-.2,.8,at.y);
  float grazing=.55+.45*smoothstep(.2,1.,e);
  float wall=.055*smoothstep(-1.1,.9,at.y-at.x*.4);
  water+=(pane*sky*mix(.13,.42,thick)+wall*thick)*grazing*mix(1.,.8,night)*vec3(.97,.985,1.);
  // And the sharp glint wherever a ripple turns to the light.
  vec3 top=normalize(vec3(lean*1.9,1.));
  float glint=pow(max(dot(top,normalize(vec3(-.36,.5,1.))),0.),90.);
  water+=glint*mix(.5,.75,thick)*smoothstep(1.,.93,e);
  water-=clamp(-dot(lean,vec2(-.6,.8)),0.,1.)*.2*(1.-thick);
  float arc=smoothstep(.03,0.,abs(e-.955))*smoothstep(.55,1.,dot(q/max(e,.01),normalize(vec2(.62,-.72))));
  water+=arc*(.05+.12*thick);
  water*=1.-.5*smoothstep(.975,1.,e);
  }
  vec3 col=mix(stone,water,pool);
  float under=length(p-vec2(.045,-.085));
  float shadow=(smoothstep(1.095,.84,under)*.36+smoothstep(1.05,.95,length(p-vec2(.012,-.022)))*.25)*mix(1.,1.5,night);
  float alpha=max(disc,shadow);
  vec3 out_=mix(vec3(0.),col,disc)*1.;
  vec4 real=vec4(out_*disc,alpha);
  float mark=disc*(1.-pool);
  gl_FragColor=mix(real,vec4(ink*mark,mark),mark_);
}`;

/** How much of the canvas the stone fills; its shadow needs the rest. */
export const FILLS = 0.84;
/** The well, in the stone's own radius: where it lies and how wide it is. Both as in the logo. */
export const WELL = { x: 0.086, y: 0.179, wide: 0.686 };
const MOST_PIXELS = 1300 * 1300;
/** Slower than this for a while, and it is drawn with fewer pixels. */
const SLOW_MS = 24;
const FEWEST = 0.45;
const NAMES = ['rain', 'place', 'time', 'drop', 'much', 'mark_', 'night', 'full', 'ink', 'stir', 'taps'] as const;
const TAPS = 8;
const LONG_AGO = -99;

/** `ink`: how dark the water is to get, 0 to 1. `mark`: turn into the flat logo, since `turned`. `fell`: when the last drop did, by `clock`. `full`: how high ink has risen in it, 0 to 1. */
export interface Wanted { ink: number; mark: boolean; fell: number; turned: number; full: number; clock: () => number }
export const wants = (ink: number, mark = false): Wanted => ({ ink, mark, fell: -9, turned: 0, full: 0, clock: () => 0 });

export interface How {
  /** Not to be seen now, so not drawn. */
  rests?: () => boolean;
  /** Where the middle of the stone is on the canvas and how far it reaches, in CSS pixels. Without it, it fills the canvas. */
  place?: () => { x: number; y: number; reach: number };
  most?: number;
  /** Goes on from the picture of it that stood there before: what `still` draws. */
  goesOn?: boolean;
  /** Hardly a drop falls into it, and only whoever moves over it stirs the ink. */
  calm?: boolean;
}
/** `stop` it. And where somebody moves or presses, in CSS pixels of the window. */
export interface Poured { stop: () => void; moves: (x: number, y: number) => void; taps: (x: number, y: number) => void }

/** What it is drawn as where nothing may move, and in the pictures of it. */
const STILL_AT = 9;

/** Draws it until what comes back is called, or gives null where there is no graphics card to ask. */
export function pour(element: HTMLCanvasElement, wanted: Wanted, { rests = () => false, most = MOST_PIXELS, goesOn = false, calm = false, place = () => ({ x: element.clientWidth / 2, y: element.clientHeight / 2, reach: element.clientHeight / 2 * FILLS }) }: How = {}): Poured | null {
  const gl = element.getContext('webgl', { premultipliedAlpha: true, antialias: false });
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
  let [frame, last, much, fine, slow] = [0, begun, still || goesOn ? wanted.ink : 0, 1, 0];
  let shown = '';
  const draw = () => {
    const now = performance.now();
    const took = now - last;
    last = now;
    frame = requestAnimationFrame(draw);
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
    const { ink: goal, fell, mark: flat, turned } = wanted;
    if (still) much = goal;
    else if (wanted.clock() > fell + 0.5) much += (goal - much) * (1 - Math.exp(-Math.min(took, 100) * 0.0011));
    pointer.much += (pointer.push - pointer.much) * 0.05;
    pointer.push *= 0.97;
    const { color } = getComputedStyle(element);
    const [r = 0, g = 0, b = 0] = color.match(/[\d.]+/gu)?.map(Number) ?? [];
    const flatness = flat ? Math.min(1, Math.max(0, (now - turned - 400) / 500)) : 0;
    // Water that stands still is drawn when it is to look different, not all the time: without a graphics card that takes all the machine has.
    const looks = [wide, high, x, y, reach, much, wanted.full, flatness, color, pointer.x, pointer.y, pointer.much.toFixed(3)].join();
    if (still && looks === shown) return;
    shown = looks;
    gl.uniform3f(at.place, x * dense, high - y * dense, reach * dense);
    gl.uniform1f(at.rain, still ? 0 : calm ? 0.4 : 1);
    gl.uniform1f(at.time, still ? STILL_AT : wanted.clock());
    gl.uniform1f(at.drop, still ? -9 : fell);
    gl.uniform1f(at.much, much);
    gl.uniform1f(at.full, wanted.full);
    gl.uniform1f(at.mark_, flatness);
    gl.uniform1f(at.night, r > 128 ? 1 : 0);
    gl.uniform3f(at.ink, r / 255, g / 255, b / 255);
    gl.uniform3f(at.stir, pointer.x, pointer.y, pointer.much);
    gl.uniform3fv(at.taps, taps.flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
