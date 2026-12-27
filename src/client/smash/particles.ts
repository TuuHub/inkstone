// All that flies: sparks, splinters, smoke, rings and cracks, drawn by the
// graphics card in one go. Where each of them is gets worked out here.

const VERTEX = `#version 300 es
in vec2 corner;in vec4 place,how,colour;uniform vec2 screen;out vec2 q;flat out vec4 is;flat out vec4 ink;
void main(){q=corner;is=how;ink=colour;float c=cos(how.x),s=sin(how.x);vec2 p=corner*place.zw;vec2 at=place.xy+vec2(p.x*c-p.y*s,p.x*s+p.y*c);gl_Position=vec4(at.x/screen.x*2.-1.,1.-at.y/screen.y*2.,0.,1.);}`;
/** `is`: which way, what it is, a number of its own, and how far it is through its life. Below 0 the number after the point of what it is says how it shines. */
const FRAGMENT = `#version 300 es
precision highp float;in vec2 q;flat in vec4 is;flat in vec4 ink;out vec4 seen;uniform float night;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
void main(){
  int kind=int(is.y);float glows=fract(is.y)*2.*night,age=is.w,seed=is.z,a=0.,d=length(q);vec3 c=ink.rgb;
  if(kind==0){float w=(q.x+1.)*.5,x=abs(q.y)/(.08+.92*w);float body=max(0.,1.-x)*w*smoothstep(1.,.86,q.x);a=min(1.,body*2.4);c=mix(c,vec3(1.,.97,.88),pow(max(0.,body),2.)*mix(.35,1.,night));}
  else if(kind==1){float far=-9.,turn=seed*6.283;for(int i=0;i<4;i++){turn+=1.2+hash(vec2(seed,float(i)))*.8;far=max(far,dot(q,vec2(cos(turn),sin(turn)))-(.34+.5*hash(vec2(float(i),seed))));}a=smoothstep(.04,-.04,far);c*=.75+.5*step(0.,q.x*cos(seed*9.)+q.y*sin(seed*9.));}
  else if(kind==2){float rough=noise(q/max(d,.01)*2.6+seed*20.+age);float wide=mix(.3,.02,sqrt(age));float x=(.93-rough*.05-d)/wide;a=smoothstep(-.12,0.,x)*exp(-max(x,0.)*3.6)*(.65+.5*rough);c=mix(c,vec3(1.,.95,.85),(1.-age)*.5*night);}
  else if(kind==3){float n=noise(q*2.3+seed*31.+age)*.65+noise(q*5.1-seed*17.)*.35;a=smoothstep(1.,.1,d+n*.75-.2)*n*1.3;}
  else if(kind==4){float turn=atan(q.y,q.x)/6.283*11.;float i=floor(turn),f=abs(fract(turn)-.5)*2.;float reach=mix(.4+.6*hash(vec2(mod(i,11.),seed)),.17,pow(f,.55));a=smoothstep(reach,reach*.55,d);c=mix(c,vec3(1.,.98,.9),smoothstep(reach*.75,0.,d));}
  else if(kind==5){vec2 e=abs(q);a=smoothstep(1.,.7,max(e.x,e.y));}
  else if(kind==7){a=pow(1.-abs(q.y),2.);}
  else{float x=abs(q.y+(noise(vec2(q.x*4.+seed*40.,seed))-.5)*.9);float w=.5*(1.-smoothstep(-.2,1.,q.x));a=smoothstep(w+.12,w,x);}
  a*=ink.a;seen=vec4(c*a,a*(1.-min(glows,1.)));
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

  add({ kind, x, y, colour, life, long, wide, vx = 0, vy = 0, angle = 0, spin = 0, alpha = 1, glows = 0, falls = 0, slows = 0, grows = 1, lands = false, streaks = false }: Flying): void {
    if (!this.#gl || this.count >= MOST) return;
    // What it is stands before the point, and how much it glows after it.
    this.#all.set([x, y, vx, vy, long, wide, angle, spin, kind + Math.min(0.98, glows) / 2, Math.random(), 0, life, ...colour, alpha, falls, slows, grows, lands ? 1 : 0, streaks ? 1 : 0], this.count++ * FIELDS);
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

  draw(width: number, height: number, night: boolean): void {
    const gl = this.#gl;
    if (!gl) return;
    // On a very large screen a little coarser, which nobody sees in what flies.
    const scale = Math.min(window.devicePixelRatio, 2, Math.sqrt(6e6 / (width * height)));
    const [across, down] = [Math.round(width * scale), Math.round(height * scale)];
    if (this.canvas.width !== across || this.canvas.height !== down) { this.canvas.width = across; this.canvas.height = down; }
    const [all, sent] = [this.#all, this.#sent];
    for (let n = 0; n < this.count; n++) {
      const [from, to] = [n * FIELDS, n * SENT];
      const past = all[from + AGE]! / all[from + LIFE]!;
      const grown = 1 + (all[from + GROWS]! - 1) * (1 - (1 - past) ** 3);
      const [vx, vy] = [all[from + VX]!, all[from + VY]!];
      const streaks = all[from + STREAKS]!;
      const wide = all[from + WIDE]! * grown;
      sent[to] = all[from + X]!;
      sent[to + 1] = all[from + Y]!;
      sent[to + 2] = streaks ? Math.max(wide, Math.min(all[from + LONG]!, Math.hypot(vx, vy) * 0.022)) : all[from + LONG]! * grown;
      sent[to + 3] = wide;
      sent[to + 4] = streaks ? Math.atan2(vy, vx) : all[from + ANGLE]!;
      sent[to + 5] = all[from + KIND]!;
      sent[to + 6] = all[from + SEED]!;
      sent[to + 7] = past;
      sent[to + 8] = all[from + RED]!;
      sent[to + 9] = all[from + GREEN]!;
      sent[to + 10] = all[from + BLUE]!;
      const kind = Math.trunc(all[from + KIND]!);
      sent[to + 11] = all[from + ALPHA]! * (kind === SMOKE || kind === STAR ? (1 - past) ** 1.4 : kind === RING ? 1 - past : Math.min(1, (1 - past) * 2.2));
    }
    gl.viewport(0, 0, across, down);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.#screen, width, height);
    gl.uniform1f(this.#night, night ? 1 : 0);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sent, 0, this.count * SENT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);
  }

  end(): void { this.count = 0; this.#gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
