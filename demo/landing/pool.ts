// The water that the page itself is once somebody went into it: as white as paper, and
// still until somebody moves. Then a faint wave runs over it, and a thread of ink in
// their own colour hangs there, drifts apart and is gone. A small solver of flowing
// water, and another for the waves on top of it, both on the graphics card.

export interface Spot { x: number; y: number }
/** How much red, green and blue it swallows, or by night, how much of the dark. Two inks over each other mix as inks do. */
export type Ink = readonly [red: number, green: number, blue: number];
export const inkOf = (colour: string, night = false): Ink => [1, 3, 5].map((at) => { const light = Number.parseInt(colour.slice(at, at + 2), 16) / 255; return -Math.log(Math.max(0.03, night ? 1 - light : light)); }) as unknown as Ink;
/** The colour of the page, and whether it is dark, with light in it for ink. */
export interface Ground { page: Ink; night: boolean }

export interface View {
  /** How much of the picture under the water is to be seen, from 0 to 1, beginning at `from`. */
  shown: number; from: Spot;
  /** Where the picture lies, in CSS pixels. */
  left: number; top: number; wide: number; high: number;
}
/** Where somebody reads, in CSS pixels, and how much: the ink keeps back there. */
export interface Read { left: number; top: number; wide: number; high: number; much: number }
export interface Pool {
  /** Somebody goes from one place to another. `much`: how much ink they leave. */
  stir: (from: Spot, to: Spot, ink: Ink, much: number, reach?: number) => void;
  drop: (at: Spot, ink: Ink, large?: number, much?: number) => void;
  look: (picture: TexImageSource) => void;
  /** All the ink of the stone at once: how it hangs there at that time, and how much it is. */
  begin: (time: number, much: number) => void;
  /** Only the water moves. */
  tap: (at: Spot, hard?: number) => void;
  /** Says if it is drawn finely enough for a picture. */
  draw: (took: number, deep: number, thins: number, read: Read, ground: Ground, view?: View) => boolean;
}

const HEAD = '#version 300 es\nprecision highp float;in vec2 uv;uniform vec2 cell;uniform float aspect;';
const VERTEX = '#version 300 es\nin vec2 corner;out vec2 uv;void main(){uv=corner*.5+.5;gl_Position=vec4(corner,0.,1.);}';
/** As many at once as one step takes. Lengths are in heights of the window. */
const MANY = 12;
const SPOTS = `uniform vec4 way[${MANY}];uniform vec4 what[${MANY}];uniform int many;
float near(int i,float r){vec2 p=vec2(uv.x*aspect,uv.y),a=way[i].xy,b=way[i].zw-a;float t=clamp(dot(p-a,b)/max(dot(b,b),1e-9),0.,1.);p-=a+b*t;return exp(-dot(p,p)/(r*r));}`;
const NOISE = `float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float cloud(vec2 p){float s=0.,m=.5;for(int i=0;i<5;i++){s+=m*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;m*=.5;}return s;}`;
const SHADERS = {
  carry: `${HEAD}uniform sampler2D flow,it;uniform float took,thins,shut;out vec4 o;void main(){vec2 from=uv-took*texture(flow,uv).xy*vec2(1./aspect,1.),in_=step(vec2(0.),from)*step(from,vec2(1.));o=texture(it,from)/(1.+thins*took)*max(shut,in_.x*in_.y);}`,
  // There and back again shows what the grid has blurred, which is put back.
  sharp: `${HEAD}uniform sampler2D flow,it,once;uniform float took,thins;out vec4 o;void main(){
    vec2 s=vec2(1./aspect,1.),from=uv-took*texture(flow,uv).xy*s;
    vec4 now=texture(it,uv),back=texture(once,uv+took*texture(flow,uv).xy*s),there=texture(once,uv);
    vec2 g=from/cell-.5,f=(floor(g)+.5)*cell;
    vec4 a=texture(it,f),b=texture(it,f+vec2(cell.x,0.)),c=texture(it,f+vec2(0.,cell.y)),d=texture(it,f+cell);
    // Beyond the window there is only clear water.
    vec2 in_=step(vec2(0.),from)*step(from,vec2(1.));
    o=in_.x*in_.y*clamp(there+.5*(now-back),min(min(a,b),min(c,d)),max(max(a,b),max(c,d)))/(1.+thins*took);}`,
  push: `${HEAD}${SPOTS}uniform sampler2D flow;uniform float took,curls;out vec4 o;
    float curl(vec2 p){return texture(flow,p+vec2(cell.x,0.)).y-texture(flow,p-vec2(cell.x,0.)).y-texture(flow,p+vec2(0.,cell.y)).x+texture(flow,p-vec2(0.,cell.y)).x;}
    void main(){vec2 v=texture(flow,uv).xy;
    vec2 e=vec2(abs(curl(uv+vec2(0.,cell.y)))-abs(curl(uv-vec2(0.,cell.y))),abs(curl(uv-vec2(cell.x,0.)))-abs(curl(uv+vec2(cell.x,0.))));
    v+=e/(length(e)+1e-3)*curl(uv)*curls*took;
    for(int i=0;i<many;i++)v+=what[i].xy*near(i,what[i].z);
    o=vec4(clamp(v,-4.,4.),0.,1.);}`,
  gap: `${HEAD}${SPOTS}uniform sampler2D flow;out vec4 o;void main(){
    float d=(texture(flow,uv+vec2(cell.x,0.)).x-texture(flow,uv-vec2(cell.x,0.)).x+texture(flow,uv+vec2(0.,cell.y)).y-texture(flow,uv-vec2(0.,cell.y)).y)*.5/cell.y;
    for(int i=0;i<many;i++)d-=what[i].x*near(i,what[i].z);
    o=vec4(d,0.,0.,1.);}`,
  press: `${HEAD}uniform sampler2D pressed,gaps;out vec4 o;void main(){
    float s=texture(pressed,uv+vec2(cell.x,0.)).x+texture(pressed,uv-vec2(cell.x,0.)).x+texture(pressed,uv+vec2(0.,cell.y)).x+texture(pressed,uv-vec2(0.,cell.y)).x;
    o=vec4((s-cell.y*cell.y*texture(gaps,uv).x)*.25,0.,0.,1.);}`,
  even: `${HEAD}uniform sampler2D pressed,flow;out vec4 o;void main(){
    vec2 g=vec2(texture(pressed,uv+vec2(cell.x,0.)).x-texture(pressed,uv-vec2(cell.x,0.)).x,texture(pressed,uv+vec2(0.,cell.y)).x-texture(pressed,uv-vec2(0.,cell.y)).x)*.5/cell.y;
    o=vec4(texture(flow,uv).xy-g,0.,1.);}`,
  tint: `${HEAD}${SPOTS}uniform sampler2D it;out vec4 o;void main(){vec3 c=texture(it,uv).rgb;for(int i=0;i<many;i++)c+=what[i].rgb*near(i,what[i].a);o=vec4(min(c,vec3(6.)),1.);}`,
  wave: `${HEAD}${SPOTS}uniform sampler2D it;out vec4 o;void main(){vec2 h=texture(it,uv).xy;
    float n=texture(it,uv+vec2(cell.x,0.)).x+texture(it,uv-vec2(cell.x,0.)).x+texture(it,uv+vec2(0.,cell.y)).x+texture(it,uv-vec2(0.,cell.y)).x;
    float next=(h.x*2.-h.y+(n-4.*h.x)*.2)*.986;
    for(int i=0;i<many;i++)next+=what[i].x*near(i,what[i].z);
    vec2 rim=smoothstep(vec2(0.),cell*6.,uv)*smoothstep(vec2(0.),cell*6.,1.-uv);
    o=vec4(next*rim.x*rim.y,h.x*rim.x*rim.y,0.,1.);}`,
  // The ink that hangs in the stone, drawn as water.ts draws it at that moment.
  seed: `${HEAD}${NOISE}uniform float time,much;out vec4 o;void main(){
    vec2 q=vec2((uv.x-.5)*aspect,uv.y-.5)*1.923/length(vec2(aspect,1.));
    float slow=time*.04;vec2 k=q/(.3+.72*much)*.86;
    vec2 bend=vec2(cloud(k*1.5+3.1+slow),cloud(k*1.5+10.4-slow));
    vec2 curl=vec2(cloud(k*2.2+bend*2.6+1.7+slow),cloud(k*2.2+bend*2.6+9.2));
    float body=cloud(k*1.7+curl*2.4+3.1),far=length(k*vec2(.88,1.04)+(curl-.5)*1.15);
    float edge=smoothstep(.95,.1,far),threads=pow(1.-abs(body*2.-1.),3.2);
    float thick=clamp(edge*(.24+.62*smoothstep(.32,.72,body)+.6*threads)*(.62+.42*much),0.,.9);
    o=vec4(vec3(-log(1.-thick))*1.15,1.);}`,
  sway: `${HEAD}${NOISE}uniform float time;out vec4 o;void main(){
    vec2 p=vec2((uv.x-.5)*aspect,uv.y-.5);
    vec2 v=vec2(-p.y,p.x)*1.1*exp(-dot(p,p)*3.)+(vec2(cloud(p*2.3+time),cloud(p*2.3+9.-time))-.47)*1.1;
    o=vec4(v,0.,1.);}`,
  show: `${HEAD}uniform sampler2D ink,waves,view;uniform vec3 page;uniform float deep,shown,much,night;uniform vec2 from;uniform vec4 lies,read;out vec4 o;
    ${NOISE}
    void main(){
    float h=texture(waves,uv).x,l=texture(waves,uv-vec2(cell.x,0.)).x,r=texture(waves,uv+vec2(cell.x,0.)).x,b=texture(waves,uv-vec2(0.,cell.y)).x,t=texture(waves,uv+vec2(0.,cell.y)).x;
    vec2 lean=vec2(r-l,t-b);
    // What lies under it is seen bent, and the light gathers where the water is round.
    vec2 at=uv+lean*vec2(1./aspect,1.)*.05;
    float light=clamp((4.*h-l-r-b-t)*.5+dot(lean,vec2(-.55,.84))*.5,-.022,.05);
    vec3 ground=page;
    if(shown>0.){
      // The picture comes up through the paper as ink spreads in it.
      vec2 p=vec2((uv.x-from.x)*aspect,uv.y-from.y);
      float far=length(p)+(cloud(p*2.6+7.)-.5)*.62+(cloud(p*9.)-.5)*.16;
      float front=mix(-.7,1.5*length(vec2(aspect,1.)),shown),in_=smoothstep(front+.12,front-.34,far);
      vec2 v=(at-lies.xy)/lies.zw;
      vec3 seen=mix(page,texture(view,clamp(vec2(v.x,1.-v.y),0.,1.)).rgb,smoothstep(-.001,.12,1.-v.y));
      // By night the moon is behind it, and lights the fog around it.
      if(night>.5){
        vec2 moon=(v-vec2(.72,.62))*vec2(1.5,1.);
        moon+=(vec2(cloud(v*2.4+2.),cloud(v*2.4+9.))-.5)*.5;
        float away=dot(moon,moon);
        vec3 fog=mix(page,vec3(.47,.475,.48),(.55/(1.+away*26.)+.5*exp(-away*3.2))*(.72+.56*cloud(v*vec2(3.,5.)+4.)));
        seen=fog*mix(vec3(1.),texture(view,clamp(vec2(v.x,1.-v.y),0.,1.)).rgb,smoothstep(-.001,.12,1.-v.y)*.94);
      }
      ground=mix(page,seen,in_);
    }
    // Only what is grey keeps back, or nobody would be seen to come.
    vec3 dark=texture(ink,at).rgb;vec2 out_=max(abs(uv-read.xy)-read.zw,0.)*vec2(aspect,1.);
    float grey=min(dark.r,min(dark.g,dark.b));dark-=grey-grey/(1.+grey*3.4*much*smoothstep(.22,0.,length(out_)));
    vec3 left=mix(vec3(deep),vec3(1.),exp(-dark));
    // In the dark one would see where one shade ends and the next begins.
    o=vec4(night>.5?1.-(1.-ground)*left+light*.6+(hash(gl_FragCoord.xy*.013)-.5)*.008:ground*left+light,1.);}`,
} as const;
type Name = keyof typeof SHADERS;

interface Sheet { texture: WebGLTexture; frame: WebGLFramebuffer; wide: number; high: number }
interface Two { now: Sheet; next: Sheet }
const turn = (of: Two) => { [of.now, of.next] = [of.next, of.now]; };

/** How fine it is worked out: how the water flows, its waves, and the ink in it. */
const [FLOW, WAVES, INK] = [128, 260, 820];
const PRESSES = 12;
/** Slower than this for a while, and it is drawn with fewer pixels. */
const SLOW_MS = 26;
const WAVE_MS = 1000 / 100;
const FALLS = 1.2;

/** `above`: how far it goes on above the place that all others are measured from. */
export function fill(element: HTMLCanvasElement, most: number, above: () => number): Pool | null {
  const gl = element.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'))) return null;
  const make = (kind: number, source: string) => { const shader = gl.createShader(kind)!; gl.shaderSource(shader, source); gl.compileShader(shader); return shader; };
  const corner = make(gl.VERTEX_SHADER, VERTEX);
  const programs = {} as Record<Name, { program: WebGLProgram; at: (name: string) => WebGLUniformLocation | null }>;
  for (const [name, source] of Object.entries(SHADERS) as [Name, string][]) {
    const program = gl.createProgram();
    gl.attachShader(program, corner);
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, source));
    gl.bindAttribLocation(program, 0, 'corner');
    gl.linkProgram(program);
    const known = new Map<string, WebGLUniformLocation | null>();
    programs[name] = { program, at: (uniform) => { if (!known.has(uniform)) known.set(uniform, gl.getUniformLocation(program, uniform)); return known.get(uniform)!; } };
  }
  if (!Object.values(programs).every(({ program }) => gl.getProgramParameter(program, gl.LINK_STATUS))) return null;
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const sheet = (wide: number, high: number, inside: number, format: number, kind: number = gl.HALF_FLOAT): Sheet => {
    const [texture, frame] = [gl.createTexture(), gl.createFramebuffer()];
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    gl.texImage2D(gl.TEXTURE_2D, 0, inside, wide, high, 0, format, kind, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { texture, frame, wide, high };
  };
  const drop = ({ texture, frame }: Sheet) => { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); };
  let kept: { flow: Two; pressed: Two; gaps: Sheet; ink: Two; between: Sheet; waves: Two } | null = null;
  let [aspect, wide, high] = [0, 0, 0];
  const measure = () => {
    const { clientWidth, clientHeight } = element;
    if (clientWidth === wide && clientHeight === high) return Boolean(kept);
    if (!clientWidth || !clientHeight) return false;
    [wide, high] = [clientWidth, clientHeight];
    aspect = wide / high;
    if (kept) for (const one of Object.values(kept)) for (const each of 'now' in one ? [one.now, one.next] : [one]) drop(each);
    // As fine across a phone as across a wide window.
    const size = (rows: number) => { const scale = rows * Math.min(1, Math.sqrt(1.6 / aspect)) * Math.max(1, Math.sqrt(0.7 / aspect)); return [Math.round(scale * aspect), Math.round(scale)] as const; };
    const two = (rows: number, inside: number, format: number): Two => ({ now: sheet(...size(rows), inside, format), next: sheet(...size(rows), inside, format) });
    kept = { flow: two(FLOW, gl.RG16F, gl.RG), pressed: two(FLOW, gl.R16F, gl.RED), gaps: sheet(...size(FLOW), gl.R16F, gl.RED), ink: two(INK, gl.RGBA16F, gl.RGBA), between: sheet(...size(INK), gl.RGBA16F, gl.RGBA), waves: two(WAVES, gl.RG16F, gl.RG) };
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  };

  type Way = [from: Spot, to: Spot, what: [number, number, number, number]];
  const run = (name: Name, to: Sheet | null, given: Record<string, Sheet | WebGLTexture | number | readonly number[]>, ways?: Way[]) => {
    const { program, at } = programs[name];
    gl.useProgram(program);
    let unit = 0;
    let cell: readonly [number, number] = [1, 1];
    for (const [key, value] of Object.entries(given)) {
      if (typeof value === 'number') gl.uniform1f(at(key), value);
      else if (Array.isArray(value)) (value.length === 2 ? gl.uniform2fv : value.length === 3 ? gl.uniform3fv : gl.uniform4fv).call(gl, at(key), value as number[]);
      else {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, 'texture' in value ? (value as Sheet).texture : value as WebGLTexture);
        gl.uniform1i(at(key), unit++);
        if ('texture' in value && (key === 'it' || key === 'flow' || key === 'pressed' || key === 'waves')) cell = [1 / (value as Sheet).wide, 1 / (value as Sheet).high];
      }
    }
    gl.uniform2f(at('cell'), ...cell);
    gl.uniform1f(at('aspect'), aspect);
    if (ways) {
      const some = ways.slice(0, MANY);
      gl.uniform1i(at('many'), some.length);
      if (some.length) {
        gl.uniform4fv(at('way'), some.flatMap(([from, till]) => [from.x, from.y, till.x, till.y]));
        gl.uniform4fv(at('what'), some.flatMap(([, , what]) => what));
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, to?.frame ?? null);
    gl.viewport(0, 0, to?.wide ?? gl.drawingBufferWidth, to?.high ?? gl.drawingBufferHeight);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  let picture: WebGLTexture | null = null;
  let [fine, slow, waited, stalls] = [1, 0, 0, 0];
  let coarse: Sheet | null = null;
  let [pushes, tints, taps]: [Way[], Way[], Way[]] = [[], [], []];
  const falling: { at: Spot; ink: Ink; large: number; much: number; age: number }[] = [];
  /** From CSS pixels, down from the top, to heights of the window, up from the bottom. */
  const here = ({ x, y }: Spot): Spot => ({ x: x / high, y: 1 - (y + above()) / high });

  return {
    stir: (from, to, ink, much, reach = 0.006) => {
      if (!high) return;
      const [a, b] = [here(from), here(to)];
      const [x, y] = [b.x - a.x, b.y - a.y];
      const far = Math.hypot(x, y);
      if (far < 1e-5) return;
      pushes.push([a, b, [x * 2.4, y * 2.4, 0.024, 0]]);
      // As much on each stretch of the way, however fast they are.
      const lays = much * Math.min(1, far / (1.8 * reach));
      tints.push([a, b, [ink[0] * lays, ink[1] * lays, ink[2] * lays, reach]]);
      taps.push([b, b, [-Math.min(0.05, far * 1.6), 0, 0.01, 0]]);
    },
    drop: (at, ink, large = 1, much = 1) => { if (high) falling.push({ at: here(at), ink, large, much, age: 0 }); },
    tap: (at, hard = 1) => { if (high) taps.push([here(at), here(at), [-0.5 * hard, 0, 0.012, 0]]); },
    look: (source) => {
      picture ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    },
    begin: (time, much) => {
      if (!measure() || !kept) return;
      run('seed', kept.ink.next, { it: kept.ink.now, time, much }); turn(kept.ink);
      run('sway', kept.flow.next, { it: kept.flow.now, time }); turn(kept.flow);
    },
    draw: (seconds, deep, thins, read, { page, night }, view) => {
      if (!measure() || !kept) return true;
      // One long frame is somebody who was away. Three in a row are a machine that cannot do it.
      stalls = seconds > 0.25 ? stalls + 1 : 0;
      slow = stalls ? 0 : slow * 0.94 + seconds * 60;
      if (stalls > 2) fine = 0.4;
      else if (slow > SLOW_MS && fine > 0.4) { fine = Math.max(0.4, fine * 0.75); slow = 0; }
      const dense = Math.min(window.devicePixelRatio, 2, Math.sqrt(most / (wide * high)));
      const [across, down] = [Math.round(wide * dense), Math.round(high * dense)];
      if (element.width !== across || element.height !== down) { element.width = across; element.height = down; }
      // The canvas stays as large as it is: WebKit shows a black one for a moment whenever its size changes.
      const [less, lower] = [Math.round(across * fine), Math.round(down * fine)];
      if (coarse && (fine === 1 || coarse.wide !== less || coarse.high !== lower)) { drop(coarse); coarse = null; }
      if (fine < 1) coarse ??= sheet(less, lower, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
      const took = Math.min(seconds, 1 / 30);
      const { flow, pressed, gaps, ink, between, waves } = kept;

      const spreads: Way[] = [];
      for (const one of [...falling]) {
        if (!one.age) taps.push([one.at, one.at, [-0.4 * one.large, 0, 0.014, 0]]);
        one.age += took;
        const [left, reach] = [1 - one.age / FALLS, 0.022 * one.large];
        if (left <= 0) { falling.splice(falling.indexOf(one), 1); continue; }
        spreads.push([one.at, one.at, [6.5 * left, 0, reach * 1.5, 0]]);
        // Ink and clear water by turns: rings.
        const dark = one.much * took * 34 * Math.max(0, Math.sin((one.age / FALLS) ** 0.7 * Math.PI * 8)) ** 6;
        tints.push([one.at, one.at, [one.ink[0] * dark, one.ink[1] * dark, one.ink[2] * dark, reach * 0.5]]);
      }
      run('carry', flow.next, { flow: flow.now, it: flow.now, took, thins: 1.4, shut: 1 }); turn(flow);
      run('push', flow.next, { flow: flow.now, took, curls: 3 }, pushes); turn(flow);
      run('gap', gaps, { flow: flow.now }, spreads);
      for (let round = 0; round < PRESSES; round++) { run('press', pressed.next, { pressed: pressed.now, gaps }); turn(pressed); }
      run('even', flow.next, { pressed: pressed.now, flow: flow.now }); turn(flow);
      run('carry', between, { flow: flow.now, it: ink.now, took, thins: 0, shut: 0 });
      run('sharp', ink.next, { flow: flow.now, once: between, it: ink.now, took, thins }); turn(ink);
      if (tints.length) { run('tint', ink.next, { it: ink.now }, tints); turn(ink); }
      waited = Math.min(waited + took * 1000, WAVE_MS * 4);
      for (; waited >= WAVE_MS; waited -= WAVE_MS) { run('wave', waves.next, { it: waves.now }, taps); turn(waves); taps = []; }
      [pushes, tints] = [[], []];
      const at = view && picture ? view : { shown: 0, from: { x: 0, y: 0 }, left: 0, top: 0, wide: 1, high: 1 };
      run('show', coarse, { ink: ink.now, waves: waves.now, ...(picture && { view: picture }), page, night: Number(night), deep, much: read.much, read: [(read.left + read.wide / 2) / wide, 1 - (above() + read.top + read.high / 2) / high, read.wide / 2 / wide, read.high / 2 / high], shown: at.shown, from: [at.from.x / wide, 1 - (above() + at.from.y) / high], lies: [at.left / wide, 1 - (above() + at.top + at.high) / high, at.wide / wide, at.high / high] });
      if (coarse) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, coarse.frame);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, coarse.wide, coarse.high, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      }
      return fine > 0.7;
    },
  };
}
