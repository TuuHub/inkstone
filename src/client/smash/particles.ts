// All that flies: sparks, splinters, smoke, rings and cracks, drawn by the
// graphics card in one go.

import { AGE, ALPHA, ANGLE, BLUE, BUBBLE, CONFETTI, FIELDS, Flight, GREEN, GROWS, KIND, LANDS, LIFE, LONG, MOST, PIXEL, RED, RING, SEED, SMOKE, SPLINTER, STAR, STREAKS, THING, VX, VY, WIDE, X, Y, type Colour } from './flight.ts';
import { ACROSS, CELL, DOWN, GIANT, LARGE, Pictures } from './pictures.ts';
import { GOES_S, Pile } from './pile.ts';

const VERTEX = `#version 300 es
in vec2 corner;in vec4 place,how,colour;uniform vec2 screen;out vec2 q;flat out vec4 is;flat out vec4 ink;flat out float size;
void main(){q=corner;is=how;ink=colour;size=place.z;float c=cos(how.x),s=sin(how.x);vec2 p=corner*place.zw;vec2 turned=vec2(p.x*c-p.y*s,p.x*s+p.y*c);if(int(how.y)==12)turned=turned*vec2(1.+how.w,1.-how.w)+vec2(0.,place.w*how.w);vec2 at=place.xy+turned;gl_Position=vec4(at.x/screen.x*2.-1.,1.-at.y/screen.y*2.,0.,1.);}`;
/** `is`: which way, what it is, a number of its own, and how far it is through its life. The number after the point of what it is says how it shines. `ash`: what all that burnt out looks like, which is the colour of the text. */
const FRAGMENT = `#version 300 es
precision highp float;in vec2 q;flat in vec4 is;flat in vec4 ink;flat in float size;out vec4 seen;uniform float night;uniform float dense;uniform vec3 ash;uniform sampler2D cells;
const vec3 HOT=vec3(1.,.97,.88);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
float line(float x){return exp(-x*x);}
void main(){
  int kind=int(is.y);float glows=fract(is.y)*2.*night,age=is.w,seed=is.z,a=0.,d=length(q);vec3 c=ink.rgb;
  if(kind==12){
    // A picture, from its cell of the sheet.
    vec2 at=(vec2(mod(seed,${ACROSS}.),floor(seed/${ACROSS}.))+q*.5+.5)/vec2(${ACROSS}.,${DOWN}.);float full=${CELL}.;if(seed>${GIANT}.-.5){at=(q*.5+.5)*vec2(4./${ACROSS}.,4./${DOWN}.)+vec2(0.,1.-4./${DOWN}.);full=${LARGE}.;}vec4 t=textureLod(cells,at,max(0.,log2(full/(size*2.*dense))));
    seen=vec4(t.rgb*ink.rgb,t.a)*ink.a;return;
  }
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
    float t=mix(1.6,.6,age),far=(d-.92)*size;
    // Most of it is empty and is left at once, and what is dear is worked out only where the lines are.
    if(far>5.||far<-(24.+size*.3))discard;
    if(far>-28.){float torn=smoothstep(0.,.22,noise(q/max(d,.01)*4.+seed*40.)-age*1.05+.18);a=(line(far/t)+line((far+4.+9.*age)/.75)*.42)*torn;}
    a+=step(far,0.)*exp(far/(10.+size*.09))*mix(.07,.13,night)*(1.-age);
    c=mix(c,HOT,line(far/t)*(1.-age)*.75*night);
  }else if(kind==3){float n=noise(q*2.3+seed*31.+age)*.65+noise(q*5.1-seed*17.)*.35;a=smoothstep(1.,0.,d+n*.6-.2)*n*1.2;}
  else if(kind==4){
    // A glint: a small heart and two hairs across.
    vec2 e=abs(q);float rays=line(e.y*(24.+50.*e.x))*pow(1.-e.x,2.5)+line(e.x*(24.+50.*e.y))*pow(1.-e.y,2.5)*.6;
    a=min(1.,exp(-d*d*34.)+rays*.9+exp(-d*5.)*.22*smoothstep(1.,.5,d));c=mix(c,HOT,exp(-d*d*50.)*mix(.55,1.,night));
  }else if(kind==5){a=smoothstep(1.,.3,d)*(.68+.32*sin(age*34.+seed*50.));c=mix(c,HOT,(1.-smoothstep(0.,.5,age))*.6*night);}
  else if(kind==8){a=1.;c*=mix(.72,1.12,fract(seed*7.+age*6.));}
  else if(kind==9){a=1.;c=mix(c,vec3(1.),step(q.x+q.y,-.9)*.45);}
  else if(kind==10){
    // Wet: lighter below, and with the light of a window on it.
    a=smoothstep(1.,.86,d);c=mix(c*.86,mix(c,vec3(1.),.3),smoothstep(-.6,.9,q.y));c=mix(c,vec3(1.),smoothstep(.34,.2,length(q-vec2(-.36,-.4)))*.9);
  }else if(kind==11){
    // Next to nothing, but for its skin, in which all colours swim. Then it bursts into drops.
    float gone=smoothstep(.955,1.,age),r=d/(.82+.18*gone),skin=smoothstep(.72,.99,r)*smoothstep(1.,.97,r),turn=atan(q.y,q.x);
    vec3 swims=.5+.5*cos(vec3(0.,2.1,4.2)+turn*2.+seed*20.+age*14.+q.y*2.5);c=mix(c,swims,.55);
    float shine=smoothstep(.2,.08,length((q-vec2(-.4,-.45))*vec2(1.,1.5)))+smoothstep(.09,.03,length(q-vec2(.42,.46)))*.8;
    a=skin*.9+smoothstep(1.,.3,r)*.1+shine;c=mix(c,vec3(1.),shine);
    a=mix(a,step(.62,fract(turn*2.2+seed))*smoothstep(.12,.02,abs(r-.94)),step(.001,gone))*(1.-gone*.6);
  }
  else if(kind==7){a=pow(1.-abs(q.y),2.);}
  else{
    // Still hot when it opens, and then only a line.
    float x=abs(q.y+(noise(vec2(q.x*2.+seed*40.,seed))-.5)*.2);a=smoothstep(.85,.4,x);c=mix(c,ash,smoothstep(.02,.4,age));
  }
  a=min(a,1.)*ink.a;seen=vec4(c*a,a*(1.-min(glows,1.)));
}`;

/** What the card gets of each. */
const SENT = 12;
/** Those that wait and those that go count too. */
const MOST_THINGS = 700;

export class Particles extends Flight {
  readonly canvas = document.createElement('canvas');
  readonly #gl: WebGL2RenderingContext | null;
  readonly #sent = new Float32Array((MOST + MOST_THINGS) * SENT);
  readonly #screen: WebGLUniformLocation | null = null;
  readonly #night: WebGLUniformLocation | null = null;
  readonly #ash: WebGLUniformLocation | null = null;
  readonly #dense: WebGLUniformLocation | null = null;
  readonly pictures: Pictures;
  readonly pile: Pile;
  /** From 1 down to 0.12: how much of it the machine can bear. Where there is no graphics card, or an old one, there is less of it, and the page goes on as smoothly as it does without. */
  bears = 1;
  /** A new picture is there in one size only. */
  #fresh = false;
  #takes = 1 / 60;

  constructor(most: number, letters: () => string) {
    super();
    this.pile = new Pile(most);
    // Some have none to draw with. Then there is still all else.
    const gl = this.#gl = this.canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
    this.pictures = new Pictures((cell, picture) => {
      if (!gl) return;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, (cell % ACROSS) * CELL, Math.floor(cell / ACROSS) * CELL, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      this.#fresh = true;
    }, letters);
    if (!gl) return;
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, ACROSS * CELL, DOWN * CELL);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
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
    this.#dense = gl.getUniformLocation(program, 'dense');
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

  /** `took`: from one frame to the next, in seconds. */
  paced(took: number): void {
    // One that is late says nothing, and neither does a page that nobody looked at.
    if (took > 0.5) return;
    this.#takes += (took - this.#takes) * 0.2;
    if (this.#takes > 0.03) this.bears = Math.max(0.12, this.bears * 0.93);
    else if (this.#takes < 0.021) this.bears = Math.min(1, this.bears * 1.004);
  }

  draw(width: number, height: number, night: boolean, ash: Colour): void {
    const gl = this.#gl;
    if (!gl) return;
    // On a very large screen a little coarser, which nobody sees in what flies.
    const scale = Math.min(window.devicePixelRatio, 2, Math.sqrt(6e6 / (width * height))) * Math.max(0.4, Math.sqrt(this.bears));
    const [across, down] = [Math.round(width * scale), Math.round(height * scale)];
    if (this.canvas.width !== across || this.canvas.height !== down) { this.canvas.width = across; this.canvas.height = down; }
    const [all, sent] = [this.all, this.#sent];
    let to = 0;
    // The large ones first, so that what glows is over them.
    for (const it of this.pile.all) {
      if (it.age < 0 || to >= MOST_THINGS * SENT) continue;
      const here = it.r * Math.min(1, it.age * 14 + 0.3) * Math.min(1, (it.life - it.age) / GOES_S);
      const across = here * (it.flips ? Math.max(0.14, Math.abs(Math.cos(it.angle * 1.7))) : 1) * (it.mirrored ? -1 : 1);
      sent.set([it.x, it.y, across, here, it.flips ? it.angle * 0.12 : it.angle, THING, it.cell, Math.max(-0.35, Math.min(0.35, it.flat)), ...it.colour, 1], to);
      to += SENT;
    }
    for (let n = 0; n < this.count; n++, to += SENT) {
      const from = n * FIELDS;
      const past = Math.max(0, all[from + AGE]! / all[from + LIFE]!);
      const grown = 1 + (all[from + GROWS]! - 1) * (1 - (1 - past) ** 3);
      const [vx, vy] = [all[from + VX]!, all[from + VY]!];
      const streaks = all[from + STREAKS]!;
      const what = Math.trunc(all[from + KIND]!);
      // What spins turns its face away too.
      const wide = all[from + WIDE]! * grown * (what === SPLINTER || what === CONFETTI ? 0.25 + 0.75 * Math.abs(Math.cos(all[from + ANGLE]! * 1.3 + all[from + SEED]! * 6)) : 1);
      // A pixel keeps to its grid.
      const grid = what === PIXEL ? 3 : 0;
      sent[to] = grid ? Math.round(all[from + X]! / grid) * grid : all[from + X]!;
      sent[to + 1] = grid ? Math.round(all[from + Y]! / grid) * grid : all[from + Y]!;
      sent[to + 2] = streaks ? Math.max(wide, Math.min(all[from + LONG]!, Math.hypot(vx, vy) * 0.03)) : all[from + LONG]! * grown;
      sent[to + 3] = wide;
      sent[to + 4] = streaks ? Math.atan2(vy, vx) : all[from + ANGLE]!;
      sent[to + 5] = all[from + KIND]!;
      sent[to + 6] = all[from + SEED]!;
      sent[to + 7] = past;
      sent[to + 8] = all[from + RED]!;
      sent[to + 9] = all[from + GREEN]!;
      sent[to + 10] = all[from + BLUE]!;
      sent[to + 11] = all[from + AGE]! < 0 ? 0 : all[from + ALPHA]! * (what === SMOKE || what === STAR ? (1 - past) ** 1.4 : what === RING ? 1 - past : what === BUBBLE ? 1 : Math.min(1, (1 - past) * (all[from + LANDS] ? 3.4 : 2.2)));
    }
    gl.viewport(0, 0, across, down);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform2f(this.#screen, width, height);
    gl.uniform1f(this.#night, night ? 1 : 0);
    gl.uniform3f(this.#ash, ...ash);
    gl.uniform1f(this.#dense, scale);
    if (this.#fresh) { gl.generateMipmap(gl.TEXTURE_2D); this.#fresh = false; }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, sent, 0, to);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to / SENT);
  }

  end(): void { this.count = this.pile.all.length = 0; this.#gl?.getExtension('WEBGL_lose_context')?.loseContext(); }
}
