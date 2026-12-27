// All that flies: sparks, splinters, smoke, rings and cracks, drawn by the
// graphics card in one go. Where each of them is gets worked out here.

const VERTEX = `#version 300 es
in vec2 corner;in vec4 place,how,colour;uniform vec2 screen;out vec2 q;flat out vec4 is;flat out vec4 ink;flat out float size;
void main(){q=corner;is=how;ink=colour;size=place.z;float c=cos(how.x),s=sin(how.x);vec2 p=corner*place.zw;vec2 at=place.xy+vec2(p.x*c-p.y*s,p.x*s+p.y*c);gl_Position=vec4(at.x/screen.x*2.-1.,1.-at.y/screen.y*2.,0.,1.);}`;
/** `is`: which way, what it is, a number of its own, and how far it is through its life. The number after the point of what it is says how it shines. `ash`: what all that burnt out looks like, which is the colour of the text. */
const FRAGMENT = `#version 300 es
precision highp float;in vec2 q;flat in vec4 is;flat in vec4 ink;flat in float size;out vec4 seen;uniform float night;uniform vec3 ash;
const vec3 HOT=vec3(1.,.97,.88);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float line(float x){return exp(-x*x);}
void main(){
  int kind=int(is.y);float glows=fract(is.y)*2.*night,age=is.w,seed=is.z,a=0.,d=length(q);vec3 c=ink.rgb;
  if(kind==0){
    // A hair of light, white at its head, that cools on its way.
    float w=(q.x+1.)*.5,core=line(q.y*5.5/(.3+.7*w));a=(core+line(q.y*2.2)*.2*w)*w*w*smoothstep(1.,.9,q.x);
    c=mix(c,mix(ash*.35+c*.45,c*vec3(.8,.4,.35),night),smoothstep(.4,1.,age));c=mix(c,HOT,core*w*(1.-smoothstep(.0,.55,age))*night);
  }else if(kind==1){
    // A splinter with two faces and an edge that catches the light.
    float far=-9.,turn=seed*6.283;for(int i=0;i<3;i++){turn+=1.8+hash(vec2(seed,float(i)))*.6;far=max(far,dot(q,vec2(cos(turn),sin(turn)))-(.3+.3*hash(vec2(float(i),seed))));}
    a=smoothstep(.07,-.07,far);c=mix(c*.72,mix(c,HOT,.22),step(0.,q.x*cos(seed*9.)+q.y*sin(seed*9.)));c=mix(c,HOT,smoothstep(-.2,0.,far)*.35);
  }else if(kind==2){
    // Two fine lines, as of a wave, with a breath of light behind them. They come apart as they go.
    float t=mix(1.6,.6,age),far=(d-.92)*size;float torn=smoothstep(0.,.22,noise(q/max(d,.01)*4.+seed*40.)-age*1.05+.18);
    a=line(far/t)+line((far+4.+9.*age)/.75)*.42;a*=torn;a+=step(far,0.)*exp(far/(10.+size*.09))*mix(.07,.13,night)*(1.-age);
    c=mix(c,HOT,line(far/t)*(1.-age)*.75*night);
  }else if(kind==3){float n=noise(q*2.3+seed*31.+age)*.65+noise(q*5.1-seed*17.)*.35;a=smoothstep(1.,0.,d+n*.6-.2)*n*1.2;}
  else if(kind==4){
    // A glint: a small heart and two hairs across.
    vec2 e=abs(q);float rays=line(e.y*(24.+50.*e.x))*pow(1.-e.x,2.5)+line(e.x*(24.+50.*e.y))*pow(1.-e.y,2.5)*.6;
    a=min(1.,exp(-d*d*34.)+rays*.9+exp(-d*5.)*.22*smoothstep(1.,.5,d));c=mix(c,HOT,exp(-d*d*50.)*mix(.55,1.,night));
  }else if(kind==5){a=smoothstep(1.,.3,d)*(.68+.32*sin(age*34.+seed*50.));c=mix(c,HOT,(1.-smoothstep(0.,.5,age))*.6*night);}
  else if(kind==7){a=pow(1.-abs(q.y),2.);}
  else{
    // Still hot when it opens, and then only a line.
    float x=abs(q.y+(noise(vec2(q.x*2.+seed*40.,seed))-.5)*.2);a=smoothstep(.85,.4,x);c=mix(c,ash,smoothstep(.02,.4,age));
  }
  a=min(a,1.)*ink.a;seen=vec4(c*a,a*(1.-min(glows,1.)));
}`;

export const SPARK = 0, SPLINTER = 1, RING = 2, SMOKE = 3, STAR = 4, DUST = 5, CRACK = 6, BEAM = 7;
export type Colour = readonly [red: number, green: number, blue: number];

export interface Flying {
  kind: number; x: number; y: number; colour: Colour; life: number;
  /** Half of how long and how wide it is, in px. */
  long: number; wide: number;
  vx?: number; vy?: number; angle?: number; spin?: number; alpha?: number;
  /** How much of itself it adds to a dark page, from 0 to 1. */
  glows?: number;
  falls?: number; slows?: number;
  /** How many times as large it gets. */
  grows?: number;
  /** So many seconds from now. */
  after?: number;
  /** Comes back up from the edge of the window. */
  lands?: boolean;
  /** As long as it is fast. */
  streaks?: boolean;
}

const FIELDS = 21;
const [X, Y, VX, VY, LONG, WIDE, ANGLE, SPIN, KIND, SEED, AGE, LIFE, RED, GREEN, BLUE, ALPHA, FALLS, SLOWS, GROWS, LANDS, STREAKS] = Array.from({ length: FIELDS }, (_, n) => n) as unknown as Record<number, number> & number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
/** What the card gets of each. */
const SENT = 12;
const MOST = 7000;

export class Particles {
  readonly canvas = document.createElement('canvas');
  readonly #gl: WebGL2RenderingContext | null;
  readonly #all = new Float32Array(MOST * FIELDS);
  readonly #sent = new Float32Array(MOST * SENT);
  readonly #screen: WebGLUniformLocation | null = null;
  readonly #night: WebGLUniformLocation | null = null;
  readonly #ash: WebGLUniformLocation | null = null;
  count = 0;

  constructor() {
    // Some have none to draw with. Then there is still all else.
    const gl = this.#gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    this.#screen = gl.getUniformLocation(program, 'screen');
    this.#night = gl.getUniformLocation(program, 'night');
    this.#ash = gl.getUniformLocation(program, 'ash');
    const corner = gl.getAttribLocation(program, 'corner');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, this.#sent.byteLength, gl.DYNAMIC_DRAW);
    ['place', 'how', 'colour'].forEach((name, n) => {
      const at = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, SENT * 4, n * 16);
      gl.vertexAttribDivisor(at, 1);
    });
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  add({ kind, x, y, colour, life, long, wide, vx = 0, vy = 0, angle = 0, spin = 0, alpha = 1, glows = 0, falls = 0, slows = 0, grows = 1, after = 0, lands = false, streaks = false }: Flying): void {
    if (!this.#gl || this.count >= MOST) return;
    // What it is stands before the point, and how much it glows after it.
    this.#all.set([x, y, vx, vy, long, wide, angle, spin, kind + Math.min(0.98, glows) / 2, Math.random(), -after, life, ...colour, alpha, falls, slows, grows, lands ? 1 : 0, streaks ? 1 : 0], this.count++ * FIELDS);
  }

  /** `floor`: how far down the window goes. */
  step(seconds: number, floor: number): void {
    const all = this.#all;
    for (let n = 0; n < this.count; n++) {
      const at = n * FIELDS;
      const age = all[at + AGE]! + seconds;
      if (age >= all[at + LIFE]!) {
        // The last one takes its place.
        this.count--;
        all.copyWithin(at, this.count * FIELDS, (this.count + 1) * FIELDS);
        n--;
        continue;
      }
      all[at + AGE] = age;
      if (age < 0) continue;
      const slowed = Math.exp(-all[at + SLOWS]! * seconds);
      all[at + VX]! *= slowed;
      all[at + VY] = all[at + VY]! * slowed + all[at + FALLS]! * seconds;
      all[at + X]! += all[at + VX]! * seconds;
      all[at + Y]! += all[at + VY]! * seconds;
      all[at + ANGLE]! += all[at + SPIN]! * seconds;
      if (all[at + LANDS] && all[at + Y]! > floor && all[at + VY]! > 0) {
        all[at + Y] = floor;
        all[at + VY]! *= -0.42;
        all[at + VX]! *= 0.7;
        all[at + SPIN]! *= -0.6;
      }
    }
  }

  draw(width: number, height: number, night: boolean, ash: Colour): void {
    const gl = this.#gl;
    if (!gl) return;
    // On a very large screen a little coarser, which nobody sees in what flies.
    const scale = Math.min(window.devicePixelRatio, 2, Math.sqrt(6e6 / (width * height)));
    const [across, down] = [Math.round(width * scale), Math.round(height * scale)];
    if (this.canvas.width !== across || this.canvas.height !== down) { this.canvas.width = across; this.canvas.height = down; }
    const [all, sent] = [this.#all, this.#sent];
    for (let n = 0; n < this.count; n++) {
      const [from, to] = [n * FIELDS, n * SENT];
      const past = Math.max(0, all[from + AGE]! / all[from + LIFE]!);
      const grown = 1 + (all[from + GROWS]! - 1) * (1 - (1 - past) ** 3);
      const [vx, vy] = [all[from + VX]!, all[from + VY]!];
      const streaks = all[from + STREAKS]!;
      const what = Math.trunc(all[from + KIND]!);
      // What spins turns its face away too.
      const wide = all[from + WIDE]! * grown * (what === SPLINTER ? 0.25 + 0.75 * Math.abs(Math.cos(all[from + ANGLE]! * 1.3 + all[from + SEED]! * 6)) : 1);
      sent[to] = all[from + X]!;
      sent[to + 1] = all[from + Y]!;
      sent[to + 2] = streaks ? Math.max(wide, Math.min(all[from + LONG]!, Math.hypot(vx, vy) * 0.03)) : all[from + LONG]! * grown;
      sent[to + 3] = wide;
      sent[to + 4] = streaks ? Math.atan2(vy, vx) : all[from + ANGLE]!;
      sent[to + 5] = all[from + KIND]!;
      sent[to + 6] = all[from + SEED]!;
      sent[to + 7] = past;
      sent[to + 8] = all[from + RED]!;
      sent[to + 9] = all[from + GREEN]!;
      sent[to + 10] = all[from + BLUE]!;
      sent[to + 11] = all[from + AGE]! < 0 ? 0 : all[from + ALPHA]! * (what === SMOKE || what === STAR ? (1 - past) ** 1.4 : what === RING ? 1 - past : Math.min(1, (1 - past) * 2.2));
    }
    gl.viewport(0, 0, across, down);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.#screen, width, height);
    gl.uniform1f(this.#night, night ? 1 : 0);
    gl.uniform3f(this.#ash, ...ash);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sent, 0, this.count * SENT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }

  end(): void { this.count = 0; this.#gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
