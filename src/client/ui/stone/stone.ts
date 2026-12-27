// The stone itself, cut and lit once, so that nobody's machine has to do it again and
// it can be finer than what is drawn sixty times a second. water.ts pours the water in.
//
//   bun src/client/ui/stone/stone.ts [folder]
//
// writes day and night, for a large screen and a small one. Without a graphics card it
// takes some ten minutes. CHROMIUM names a browser other than Playwright's own.

import { join } from 'node:path';

import writer from '@jsquash/avif/codec/enc/avif_enc.js';
import { chromium } from '@playwright/test';

import { FRAME, WAVE } from '../../Maker.tsx';

const SIZES = [2048, 1280];
/** Drawn so many times as large, and made smaller afterwards: no edge has steps then. */
const FINER = 2;
/** Cut into its edge behind the sign of who made it, as was always done with an inkstone: whose it is goes wherever the picture goes. Seen by whoever looks closely, and by nobody else. */
const SAYS = 'inkstone by tuuhub';
const LOOKS = { quality: 72, qualityAlpha: -1, speed: 2, subsample: 3, bitDepth: 8, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, lossless: false };

/** `p` is in radii of the stone, with y up. A height of 0 is its face, and up is towards whoever looks. */
const CUT = `#version 300 es
precision highp float;
const vec2 C=vec2(.086,.179);const float R=.686;const float THICK=.17;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);}
mat2 T=mat2(1.6,1.2,-1.2,1.6);
float fbm(vec2 p,int n){float s=0.,m=.5;for(int i=0;i<n;i++){s+=m*(noise(p)-.5);p=T*p+3.1;m*=.5;}return s;}
float ridge(vec2 p,int n){float s=0.,m=.5;for(int i=0;i<n;i++){s+=m*(1.-abs(noise(p)*2.-1.));p=T*p+7.3;m*=.5;}return s;}
// Where the stone was left as it was found: down on the left, and a little of it at the top.
float bark(vec2 p){float a=atan(p.y,p.x);float one=smoothstep(.62,.12,abs(a+2.42)+fbm(p*3.,3)*.5);return one;}
// How far its edge is from the middle, that way.
float cutAt(vec2 p){
  vec2 w=p/max(length(p),.001);
  float b=bark(p);
  float c=.993+(noise(w*1.55+4.)-.5)*.034+(noise(w*4.1+9.)-.5)*.007;
  c-=b*(.018+.05*(ridge(w*5.+2.,4)-.52));
  return c;
}
`;
/** How it is cut: the height of every point, where the gold is, where it is raw. */
const HEIGHT = `${CUT}
in vec2 uv;uniform float half_,long_;uniform sampler2D words;layout(location=0)out vec4 o; // height, gold, bark, what is written on it
vec2 pit(vec2 p,float many){ // depth 0..1, and edge
  vec2 i=floor(p),to=fract(p)-.5-(vec2(hash(i+3.7),hash(i+19.3))-.5)*.5;
  float s=.24*smoothstep(1.-many,1.,hash(i+7.9));if(s<.02)return vec2(0.);
  float a=6.28*hash(i+41.1);to=mat2(cos(a),-sin(a),sin(a),cos(a))*to*vec2(1.,1.+1.1*hash(i+23.));
  to+=(vec2(noise(p*5.),noise(p*5.+9.))-.5)*.09;
  float x=length(to)/s;return vec2(smoothstep(1.,.25,x)*s*4.,0.);
}
void main(){
  vec2 p=uv*half_;float d=length(p);vec2 way=p/max(d,.001);
  float cut=cutAt(p),b=bark(p);
  float in_=cut-d; // from the edge inwards
  vec2 q=(p-C)/R;float e=length(q);vec2 out_=q/max(e,.001);
  float floor_=smoothstep(-.45,.95,-dot(q,normalize(C)));
  // The body: a face that swells a little, and an edge ground round.
  float bevel=mix(.052,.085,noise(way*2.2+3.));
  float x=clamp(in_/bevel,0.,1.);
  float h=-THICK*.42*pow(1.-sqrt(1.-(1.-x)*(1.-x)),1.);
  h-=.012*smoothstep(.0,.6,d);
  if(in_<0.)h=-THICK-.0;
  // A line cut along the edge with one stroke, and lost where the stone is raw.
  float along=in_-.098-.004*noise(way*3.);
  float line=exp(-along*along/(.0042*.0042))*(1.-smoothstep(.15,.6,b));
  line*=smoothstep(-.02,.05,(e-1.)*R-.03);
  h-=line*.0105;
  h+=.0035*smoothstep(-.012,.012,-along)*(1.-b); // the band outside of it stands a little higher
  // The lip of the well, turned like the rim of a bowl.
  float lip=(e-1.)*R;
  float bead=exp(-pow((lip-.0135)/.0088,2.));
  h+=bead*.0105*mix(1.,.3,floor_);
  // Down into it: a wall on one side, a slope to grind on at the other.
  float wall=smoothstep(.006,-.028,lip);
  float slope=smoothstep(.055,-.40,lip);slope=slope*slope*(3.-2.*slope);
  h-=mix(wall*.105,slope*.15,floor_);
  // Nothing made by hand is flat.
  h+=fbm(p*2.3+1.,3)*.012;
  h+=fbm(p*9.,3)*.0022;
  // How it was ground: fine strokes around it.
  float t=atan(p.y,p.x);
  h+=(noise(vec2(t*7.+noise(p*3.)*3.,d*210.))-.5)*.00035*(1.-b);
  // Raw: broken off in flakes.
  float rough=ridge(mat2(.8,.6,-.6,.8)*p*4.3+1.7,6)-.5;
  float flakes=abs(fbm(p*6.7+4.,2))*.5+abs(fbm(p*15.+2.,2))*.25;
  float edgy=b*smoothstep(.33,.02,in_+fbm(p*5.,3)*.16);
  h+=edgy*(rough*.045-flakes*.09-.006);
  // Holes where a grain fell out: few of them, and they lie together.
  float lies=smoothstep(.47,.74,noise(p*2.6+21.))*.85+.12+b*.4;
  h-=pit(p*8.3+2.6,.20*lies).x*.010;
  h-=pit(p*21.+5.1,.34*lies).x*.0052;
  h-=pit(p*46.+1.3,.42*lies).x*.0022;
  // Once it broke, and was mended with gold, which stands on it as a drop does.
  vec2 seam=mat2(.181,.983,-.983,.181)*(p-vec2(-.74,.65));
  float al=seam.x,off=seam.y-(noise(vec2(al*2.6,1.))-.5)*.24-(noise(vec2(al*8.,5.))-.5)*.05-(noise(vec2(al*21.,8.))-.5)*.012;
  float w1=.0052+.0056*noise(vec2(al*7.,2.))*noise(vec2(al*19.,6.))+.003*noise(vec2(al*3.,12.));
  float g1=clamp(1.-off*off/(w1*w1),0.,1.);
  float ac=al-.62-off*.5-(noise(vec2(off*7.,3.))-.5)*.1-(noise(vec2(off*23.,3.))-.5)*.014;
  float w2=.0042*smoothstep(1.5,.0,off)+.0012;
  float g2=clamp(1.-ac*ac/(w2*w2),0.,1.)*step(0.,off);
  // Where they meet it ran together.
  float joint=smoothstep(.026,.0,length(vec2(off,ac)));
  float gold=max(max(g1,g2),joint*1.2*step(-.02,off));gold=min(gold,1.);
  float on=step(0.,in_);
  h+=sqrt(gold)*.0058*on;
  // What is written on it goes along its edge.
  vec2 on_=vec2((2.31-atan(p.y,p.x))*.95/long_,1.-(in_-.024)/.05);
  float said=on_.x>0.&&on_.x<1.&&on_.y>0.&&on_.y<1.?texture(words,on_).r:0.;
  h-=said*.0020;
  o=vec4(h,gold*on,b,said);
}`;
/** How the light of a window falls on it. */
const LIGHT = `${CUT}
in vec2 uv;uniform float half_,night,px;uniform sampler2D it;layout(location=0)out vec4 o;
vec4 at(vec2 p){return texture(it,p/half_*.5+.5);}
float H(vec2 p){return at(p).x;}
const vec3 L=normalize(vec3(-.56,.62,.60));
// What the stone sees around it: a tall window high on the left, a pale ceiling, a dark floor.
vec3 room(vec3 r,float rough){
  vec2 a=mat2(.93,-.36,.36,.93)*(r.xy-vec2(-.50,.55));
  float s=.05+rough*.62;
  float win=smoothstep(.17+s,.17-s,abs(a.x))*smoothstep(.40+s,.40-s,abs(a.y))/(1.+rough*1.5);
  win*=1.-.5*(1.-rough)*smoothstep(.03+s*.4,.0,abs(a.x));
  float sky=.30+.34*smoothstep(-.7,.9,dot(r.xy,vec2(-.45,.75)));
  float back=smoothstep(.55,1.,length(r.xy))*smoothstep(.0,1.,dot(normalize(r.xy+1e-4),normalize(vec2(.8,-.6))))*.22;
  return vec3(1.,.985,.955)*win*2.6+vec3(.93,.965,1.)*sky*.24+vec3(1.,.9,.78)*back;
}
void main(){
  vec2 p=uv*half_;float d=length(p),cut=cutAt(p);vec4 m=at(p);float h=m.x;
  float disc=smoothstep(cut+px,cut-px,d);
  // Its shade on the table: a window is wide, so it is sharp under the stone and soft further away.
  float shade=0.;
  if(d>cut-.05){
    float sh=hash(p*517.);
    for(int i=0;i<64;i++){
      float f=float(i)+sh;vec2 j=vec2(fract(f*.7549),fract(f*.5698))-.5;
      vec2 l=(L.xy*.82+j*vec2(.52,.52))/(L.z+j.y*.15);
      float hit=0.;
      for(int k=0;k<10;k++){float z=THICK*.74*pow((float(k)+fract(f*.618))/9.5,1.4);vec2 s=p+l*z;hit=max(hit,smoothstep(.006+z*.02,-.006,length(s)-cutAt(s)+max(0.,z-THICK*.5)*.35));}
      shade+=hit/64.;
    }
    // And what it keeps of the light of the room.
    float near=d-cut;shade=1.-(1.-shade*.46)*(1.-.34*exp(-max(near,0.)*40.))*(1.-.10*exp(-max(near,0.)*8.));
    // It ends before the picture does.
    shade*=smoothstep(half_-.004,half_-.13,d);
  }
  vec3 col=vec3(0.);
  if(disc>0.){
    float g=px;
    vec3 n=normalize(vec3(H(p-vec2(g,0.))-H(p+vec2(g,0.)),H(p-vec2(0.,g))-H(p+vec2(0.,g)),2.*g));
    // How much of the room it sees from there.
    float ao=0.,big=0.;
    float turn=hash(p*913.)*6.28;
    for(int i=0;i<40;i++){
      float f=(float(i)+.5)/40.,a=turn+float(i)*2.39996;vec2 k=vec2(cos(a),sin(a));
      float r1=.045*sqrt(f),r2=.20*sqrt(f);
      ao+=clamp((H(p+k*r1)-h)/r1-.05,0.,1.);
      vec2 s=p+k*r2;float hs=length(s)>cutAt(s)?-THICK:H(s);
      big+=clamp((hs-h)/r2-.02,0.,1.);
    }
    ao=exp(-ao/40.*3.2);big=exp(-big/40.*2.6);
    // Whether the window reaches it.
    float lit=0.;
    for(int i=0;i<10;i++){
      float f=(float(i)+hash(p*331.+float(i)))/10.;vec2 j=vec2(fract(float(i)*.7549),fract(float(i)*.5698))-.5;
      vec3 l=normalize(L+vec3(j*.5,j.x*.12));float free=1.;
      for(int k=1;k<14;k++){float t=.004+.26*pow(float(k)/13.,1.7);vec2 s=p+l.xy*t;float hs=length(s)>cutAt(s)?-1.:H(s);free=min(free,smoothstep(-.004,.0012+t*.05,h+l.z*t-hs));}
      lit+=free/10.;
    }
    float gold=smoothstep(.0,.22,m.y),b=m.z;
    // The stone: dense and dark, laid down as mud in thin sheets that show as silk does.
    vec2 lies=mat2(.86,.51,-.51,.86)*p;
    float bent=lies.y+fbm(lies*vec2(.9,1.5)+2.,3)*.62;
    float silk=noise(vec2(lies.x*2.2+fbm(p*4.,2)*2.,bent*120.))*.5+noise(vec2(lies.x*3.1,bent*260.))*.5;
    float band=noise(vec2(lies.x*.7+5.,bent*7.));
    float brow=smoothstep(.60,.86,noise(vec2(lies.x*1.1+2.,bent*15.)));
    float cloudy=fbm(p*2.7+4.,5);
    vec3 slate=mix(vec3(.0088,.0089,.0094),vec3(.0165,.0166,.0171),night);
    slate*=1.+cloudy*.8+(silk-.5)*.34*(1.-b)+(band-.5)*.36;
    slate=mix(slate,slate*vec3(.52,.53,.57),brow*.6);
    // Raw it is paler and rust has got into it.
    slate=mix(slate,vec3(.037,.034,.0305)*(1.+cloudy*1.4)*mix(1.,1.3,night),b*smoothstep(.36,.05,cut-d+fbm(p*5.,3)*.2)*.85);
    // No hand has polished what is cut in: there it is darker.
    slate*=1.-.45*m.w;
    // Stars of pyrite, in drifts.
    float star=0.;{vec2 s=p*64.,i=floor(s);vec2 to=fract(s)-.5-(vec2(hash(i+1.7),hash(i+9.3))-.5)*.7;float in_=smoothstep(.50,.80,noise(vec2(lies.x*1.6+9.,bent*4.4)));float sz=.17*pow(smoothstep(1.-.13*in_,1.,hash(i+4.4)),1.6);star=smoothstep(sz,sz*.45,length(to*vec2(1.,1.5)))*step(.03,sz);}
    star*=(1.-gold);
    float rough=mix(.50,.86,b);
    // The edge and the lip are polished by the hands that held it.
    float x=(cut-d);float e=length((p-C)/R);
    float held=max(smoothstep(.085,.02,x)*(1.-b),smoothstep(.05,.015,abs((e-1.)*R-.0135)));
    held*=1.-m.w;
    rough=mix(rough,.24,held*.85);
    rough=mix(rough,.30,gold);rough=mix(rough,.34,star);
    vec3 r=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);
    float key=max(dot(n,L),0.)*lit;
    vec3 amb=vec3(.93,.965,1.)*(.52+.34*n.y-.22*n.x)*ao*big;
    // Nearer to the window there is more of it.
    float fall=1.18-.42*dot(p,normalize(vec2(.62,-.7)));
    vec3 diffuse=slate*(vec3(1.,.985,.955)*key*3.7+amb*.95)*fall;
    float fres=.042+.5*pow(1.-n.z,4.);
    vec3 spec=room(r,rough)*fres*mix(.35,1.,lit)*ao*big*mix(1.15,2.3,held);
    col=diffuse+spec;
    vec3 gilt=vec3(.90,.56,.19);
    vec3 metal=gilt*(room(r,.30)*.95*mix(.45,1.,lit)+amb*.16+key*.26)*(.86+.28*noise(p*190.));
    col=mix(col,metal*ao*big,gold);
    col=mix(col,vec3(.62,.40,.15)*(.12+.80*key)*(.5+hash(floor(p*64.)+2.2)),star*.75);
    col*=mix(1.,.92,night);
    // As a film would take it.
    col=1.-exp(-col*1.62);
    col=pow(col,vec3(1./2.2));
    col=mix(vec3(dot(col,vec3(.3,.6,.1))),col,1.06);
  }
  float a=max(disc,shade);
  o=vec4(col*disc,a);
}`;

/** In the browser. All sizes of one, as points. */
async function draw({ height, light, says, letters, sign, sizes, finer, night }: { height: string; light: string; says: string; letters: string; sign: [frame: string, wave: string]; sizes: number[]; finer: number; night: boolean }): Promise<string[]> {
  const canvas = document.createElement('canvas');
  const wide = canvas.width = canvas.height = Math.max(...sizes) * finer;
  const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false })!;
  gl.getExtension('EXT_color_buffer_float');
  gl.getExtension('OES_texture_float_linear');
  const program = (fragment: string) => {
    const made = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, '#version 300 es\nin vec2 a;out vec2 uv;void main(){uv=a;gl_Position=vec4(a,0.,1.);}'], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'no shader');
      gl.attachShader(made, shader);
    }
    gl.bindAttribLocation(made, 0, 'a');
    gl.linkProgram(made);
    gl.useProgram(made);
    // The stone fills as much of the picture as water.ts expects.
    gl.uniform1f(gl.getUniformLocation(made, 'half_'), 1 / 0.84);
    return made;
  };
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, wide, wide, 0, gl.RGBA, gl.FLOAT, null);
  for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
  for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, wide, wide);
  // The sign and the letters in one straight line, soft at their edges, as a chisel leaves them.
  const line = document.createElement('canvas');
  const high = 384;
  const pen = line.getContext('2d')!;
  document.fonts.add(await new FontFace('letters', `url(${letters})`, { weight: '100 900' }).load());
  const [from, square] = [high * 1.3, high * 0.9 / 32];
  const set = () => { pen.font = `340 ${high * 0.48}px letters`; pen.letterSpacing = `${high * 0.055}px`; };
  set();
  line.width = Math.ceil(from + pen.measureText(says).width + 20); line.height = high;
  set();
  pen.filter = 'blur(3px)'; pen.fillStyle = pen.strokeStyle = '#fff';
  pen.fillText(says, from, high * 0.66);
  pen.setTransform(square, 0, 0, square, high * 0.05, high * 0.05);
  pen.lineWidth = 1.3;
  pen.stroke(new Path2D(sign[0]));
  pen.translate(4, 4);
  pen.stroke(new Path2D(sign[1]));
  const cut = program(height);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, line);
  gl.generateMipmap(gl.TEXTURE_2D);
  for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
  gl.uniform1i(gl.getUniformLocation(cut, 'words'), 1);
  gl.uniform1f(gl.getUniformLocation(cut, 'long_'), line.width / high * 0.05);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0);
  const lit = program(light);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.uniform1f(gl.getUniformLocation(lit, 'night'), night ? 1 : 0);
  gl.uniform1f(gl.getUniformLocation(lit, 'px'), 2 / 0.84 / wide);
  // In strips: a graphics card that is busy for seconds is taken for one that hangs.
  gl.enable(gl.SCISSOR_TEST);
  for (let strip = 0; strip < 16; strip += 1) {
    gl.scissor(0, strip * wide / 16, wide, wide / 16);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }
  return sizes.map((size) => {
    const small = document.createElement('canvas');
    small.width = small.height = size;
    const on = small.getContext('2d')!;
    on.imageSmoothingQuality = 'high';
    on.drawImage(canvas, 0, 0, size, size);
    const { data } = on.getImageData(0, 0, size, size);
    let out = '';
    for (let at = 0; at < data.length; at += 0x8000) out += String.fromCodePoint(...data.subarray(at, at + 0x8000));
    return btoa(out);
  });
}

/** Whose it is, for whoever looks into the file: a box of its own at the end, which every reader of pictures passes over. */
function signed(picture: ArrayBuffer | Uint8Array): Uint8Array {
  const said = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator><rdf:Seq><rdf:li>TuuHub</rdf:li></rdf:Seq></dc:creator><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">© TuuHub. Part of Inkstone, https://github.com/TuuHub/inkstone</rdf:li></rdf:Alt></dc:rights></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="r"?>`;
  const box = Buffer.concat([Buffer.alloc(4), Buffer.from('uuid'), Buffer.from('be7acfcb97a942e89c71999491e3afac', 'hex'), Buffer.from(said)]);
  box.writeUInt32BE(box.length);
  return Buffer.concat([new Uint8Array(picture), box]);
}

const folder = process.argv[2] ?? import.meta.dir;
const letters = `data:font/woff2;base64,${Buffer.from(await Bun.file(Bun.resolveSync('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', import.meta.dir)).arrayBuffer()).toString('base64')}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--enable-unsafe-swiftshader'] });
const avif = await writer({ noInitialRun: true });
for (const [name, night] of [['day', false], ['night', true]] as const) {
  const page = await browser.newPage();
  const drawn = await page.evaluate(draw, { height: HEIGHT, light: LIGHT, says: SAYS, letters, sign: [FRAME, WAVE] as [string, string], sizes: SIZES, finer: FINER, night });
  for (const [at, size] of SIZES.entries()) {
    const made = signed(avif.encode(Buffer.from(drawn[at]!, 'base64'), size, size, LOOKS)!);
    await Bun.write(join(folder, `${name}-${size}.avif`), made);
    process.stdout.write(`${name} ${size}: ${made.length} bytes\n`);
  }
  await page.close();
}
await browser.close();
