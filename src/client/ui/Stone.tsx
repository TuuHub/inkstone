// The mark as the thing it is taken from: a round stone with a well of water,
// seen from above. Ink spreads in the water, more of it with every answer; a
// window lies on it, and it rains a little. The door of the app (Login.tsx).

import * as React from 'react';

import { Logo } from '../Marks.tsx';

const VERTEX = 'attribute vec2 corner; void main() { gl_Position = vec4(corner, 0., 1.); }';
const FRAGMENT = `
precision highp float;
uniform vec2 size;uniform float rain,time,drop,much,mark_,night;uniform vec3 ink,stir;
uniform vec3 taps[3];
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float cloud(vec2 p){float s=0.,m=.5;for(int i=0;i<5;i++){s+=m*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;m*=.5;}return s;}
float box(vec2 p,vec2 half_,float soft){vec2 d=smoothstep(half_+soft,half_-soft,abs(p));return d.x*d.y;}
// A ring that runs out from where a drop fell, and dies away.
vec2 wake(vec2 q,vec2 from,float t,float speed,float dies){
  if(t<=0.)return vec2(0.);
  vec2 to=q-from;float d=length(to),x=d-t*speed;
  return to/max(d,.02)*cos(x*46.)*exp(-x*x*150.)*exp(-t*dies)*smoothstep(0.,.06,t);
}
void main(){
  vec2 p=(gl_FragCoord.xy*2.-size)/size.y/.84;
  float px=2./size.y/.84;
  vec2 c=vec2(.086,.179);float r=.686;
  float d=length(p);vec2 q=(p-c)/r;float e=length(q);
  float disc=smoothstep(1.+px,1.-px,d),pool=smoothstep(1.+px/r,1.-px/r,e);
  // The stone: slate, ground smooth, lit from the upper left.
  vec3 L=normalize(vec3(-.5,.68,.72));
  float g=cloud(p*9.),fine=noise(p*vec2(150.,170.));
  vec2 tilt=normalize(p+1e-4)*pow(smoothstep(.8,1.,d),2.)*1.5-normalize(q+1e-4)*pow(smoothstep(1.13,1.,e),1.6)*1.25;
  tilt+=(vec2(noise(p*34.),noise(p*34.+9.))-.5)*.07;
  vec3 n=normalize(vec3(tilt,1.));
  float lit=max(dot(n,L),0.),shine=pow(max(dot(n,normalize(L+vec3(0.,0.,1.))),0.),38.);
  vec3 slate=mix(vec3(.175,.172,.166),vec3(.25,.245,.236),night);
  vec3 stone=slate*(.42+1.02*lit)*(.86+.34*g)+shine*.14+(fine-.5)*.022;
  // The well: clear water over a pale ground, in the shade of its own lip.
  vec3 pale=mix(vec3(.955,.947,.93),vec3(.8,.79,.765),night);
  float shade=smoothstep(.8,1.12,length(q+vec2(-.075,.1)))*.55+smoothstep(.9,1.,e)*.16;
  // Fine rain, and the drop that comes with an answer: how the surface leans.
  float age=time-drop;
  vec2 lean=wake(q,vec2(0.),age-.5,.62,1.5)*2.2;
  for(int i=0;i<9;i++){
    float o=float(i),every=2.7+1.9*hash(vec2(o,3.7)),turn_=time/every+hash(vec2(o,8.1)),n_=floor(turn_);
    float way=6.2832*hash(vec2(n_,o)),off=.88*sqrt(hash(vec2(o+.5,n_)));
    lean+=rain*wake(q,vec2(cos(way),sin(way))*off,fract(turn_)*every,.34,1.7)*(.45+.55*hash(vec2(n_+.3,o)));
  }
  for(int i=0;i<3;i++)lean+=wake(q,taps[i].xy,time-taps[i].z,.42,2.2)*.5;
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
  float fall=clamp(age/.5,0.,1.);
  float bead=smoothstep(1.,.82,length(q)/mix(.17,.045,fall*fall))*smoothstep(0.,.25,age)*step(age,.5);
  vec3 water=pale*(1.-shade*.62)*.955;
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
  water+=arc*(.2+.2*thick);
  water*=1.-.5*smoothstep(.975,1.,e);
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
const WELL = { x: 0.086, y: 0.179, wide: 0.686 };
const MOST_PIXELS = 1300;
/** Slower than this for a while, and it is drawn with fewer pixels. */
const SLOW_MS = 24;
const FEWEST = 0.45;
const NAMES = ['rain', 'size', 'time', 'drop', 'much', 'mark_', 'night', 'ink', 'stir', 'taps'] as const;
const TAPS = 3;
const LONG_AGO = -99;

/** `ink`: how dark the water is to get, 0 to 1; a drop falls whenever that changes. `mark`: turn into the flat logo. */
export function Stone({ ink, mark }: { ink: number; mark: boolean }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [none, setNone] = React.useState(false);
  const wanted = React.useRef({ ink, mark, fell: -9, turned: 0 });
  const clock = React.useRef<() => number>(() => 0);
  React.useEffect(() => { wanted.current.ink = ink; wanted.current.fell = clock.current(); }, [ink]);
  React.useEffect(() => { wanted.current.mark = mark; if (mark) wanted.current.turned = performance.now(); }, [mark]);

  React.useEffect(() => {
    const element = canvas.current!;
    const gl = element.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    const program = gl?.createProgram();
    if (!gl || !program) return setNone(true);
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return setNone(true);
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
    clock.current = () => (performance.now() - begun) / 1000 + 4;
    wanted.current.fell = clock.current() + 0.25;
    const pointer = { x: 0, y: 0, push: 0, much: 0 };
    let [frame, last, much, fine, slow] = [0, begun, still ? wanted.current.ink : 0, 1, 0];
    let shown = '';
    const draw = () => {
      const now = performance.now();
      const took = now - last;
      last = now;
      frame = requestAnimationFrame(draw);
      // Not counted while the page was away, nor for a single hiccup.
      slow = took > 250 ? 0 : slow * 0.94 + took * 0.06;
      if (slow > SLOW_MS && fine > FEWEST) { fine = Math.max(FEWEST, fine * 0.75); slow = 0; }
      const wide = Math.round(Math.min(MOST_PIXELS, element.clientWidth * Math.min(window.devicePixelRatio, 2)) * fine);
      if (element.width !== wide) { element.width = wide; element.height = wide; }
      gl.viewport(0, 0, wide, wide);
      const { ink: goal, fell, mark: flat, turned } = wanted.current;
      if (still) much = goal;
      else if (clock.current() > fell + 0.5) much += (goal - much) * (1 - Math.exp(-Math.min(took, 100) * 0.0011));
      pointer.much += (pointer.push - pointer.much) * 0.05;
      pointer.push *= 0.97;
      const { color } = getComputedStyle(element);
      const [r = 0, g = 0, b = 0] = color.match(/[\d.]+/gu)?.map(Number) ?? [];
      const flatness = flat ? Math.min(1, Math.max(0, (now - turned - 400) / 500)) : 0;
      // Water that stands still is drawn when it is to look different, not all the time: without a graphics card that takes all the machine has.
      const looks = [wide, much, flatness, color, pointer.x, pointer.y, pointer.much.toFixed(3)].join();
      if (still && looks === shown) return;
      shown = looks;
      gl.uniform2f(at.size, wide, wide);
      gl.uniform1f(at.rain, still ? 0 : 1);
      gl.uniform1f(at.time, still ? 9 : clock.current());
      gl.uniform1f(at.drop, still ? -9 : fell);
      gl.uniform1f(at.much, much);
      gl.uniform1f(at.mark_, flatness);
      gl.uniform1f(at.night, r > 128 ? 1 : 0);
      gl.uniform3f(at.ink, r / 255, g / 255, b / 255);
      gl.uniform3f(at.stir, pointer.x, pointer.y, pointer.much);
      gl.uniform3fv(at.taps, taps.flat());
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    draw();
    const move = (event: PointerEvent) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      pointer.x = (((event.clientX - left) * 2 / width - 1) / FILLS - WELL.x) / WELL.wide;
      pointer.y = ((1 - (event.clientY - top) * 2 / height) / FILLS - WELL.y) / WELL.wide;
      pointer.push = Math.max(-1.4, Math.min(1.4, pointer.push + event.movementX * 0.012));
    };
    // Every letter that is typed beside it falls into the water.
    const type = () => { taps.shift(); taps.push([Math.random() - 0.5, Math.random() - 0.5, still ? LONG_AGO : clock.current()]); };
    element.addEventListener('pointermove', move);
    window.addEventListener('input', type);
    return () => { cancelAnimationFrame(frame); element.removeEventListener('pointermove', move); window.removeEventListener('input', type); };
  }, []);

  if (none) return <div className="stone stone-flat"><Logo of={{ logo: '', logoInk: false }} size={220} /></div>;
  return <canvas ref={canvas} className="stone" aria-hidden="true" />;
}
