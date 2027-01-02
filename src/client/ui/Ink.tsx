// A drop of ink let into water. It falls, opens, and goes on turning slowly;
// the pointer stirs it. For pages that have nothing else to show.

import * as React from 'react';

export const VERTEX = 'attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }';
export const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float time;
uniform vec3 ink;
uniform vec3 stir; // where, and how much
uniform float seed;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float cloud(vec2 p) {
  float sum = 0., much = .5;
  for (int i = 0; i < 5; i++) { sum += much * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; much *= .5; }
  return sum;
}
mat2 turn(float a) { return mat2(cos(a), -sin(a), sin(a), cos(a)); }

void main() {
  vec2 p = (gl_FragCoord.xy * 2. - size) / size.y;
  float t = max(0., time - .55);
  // The pointer drags the water around it along.
  vec2 near = p - stir.xy;
  p = stir.xy + turn(stir.z * 1.6 * exp(-dot(near, near) * 5.)) * near;

  float open = 1. - exp(-t * .55);
  vec2 q = p / (.2 + .64 * open);
  float slow = t * .045;
  vec2 bend = vec2(cloud(q * 1.5 + seed + slow), cloud(q * 1.5 + seed + 7.3 - slow));
  vec2 curl = vec2(cloud(q * 2.2 + bend * 2.6 + 1.7 + slow), cloud(q * 2.2 + bend * 2.6 + 9.2));
  float body = cloud(q * 1.7 + curl * 2.4 + seed);
  float far = length(q * vec2(.86, 1.06) + (curl - .5) * 1.15);
  float edge = smoothstep(.92, .1, far);
  // Threads where it folds over itself, thin water between them.
  float threads = pow(1. - abs(body * 2. - 1.), 3.2);
  float thick = edge * (.16 + .5 * smoothstep(.34, .74, body) + .55 * threads * smoothstep(0., .5, edge));
  thick *= mix(1.5, 1., open) * smoothstep(0., .18, t);

  // The drop itself, before it touches.
  float fall = clamp(time / .55, 0., 1.);
  vec2 drop = (gl_FragCoord.xy * 2. - size) / size.y - vec2(0., mix(1.15, 0., fall * fall));
  // Drawn out to a tip behind it.
  if (drop.y > 0.) { drop.x *= 1. + drop.y * 16.; drop.y *= .42; }
  float bead = smoothstep(.05, .036, length(drop)) * (1. - smoothstep(0., .12, t));
  // And the ring it leaves on the water.
  float ring = smoothstep(.02, 0., abs(length(p * vec2(1., 1.5)) - t * .62)) * exp(-t * 2.4) * step(.001, t) * .35;

  // Never as far as the edge of the glass.
  vec2 from = abs(gl_FragCoord.xy * 2. - size) / size;
  thick *= smoothstep(1., .72, from.y) * smoothstep(1., .72, from.x);
  float a = clamp(max(max(thick, bead), ring), 0., 1.);
  a += (hash(gl_FragCoord.xy) - .5) * .018 * step(.004, a);
  gl_FragColor = vec4(ink * a, a);
}`;

/** After this long it has opened, and one still picture of it will do. */
const OPEN_S = 9;

export function Ink() {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const element = canvas.current!;
    const gl = element.getContext('webgl', { premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'at');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const set = (name: string) => gl.getUniformLocation(program, name);
    const [size, time, ink, stir, seed] = [set('size'), set('time'), set('ink'), set('stir'), set('seed')];
    gl.uniform1f(seed, Math.random() * 40);

    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    const begun = performance.now();
    const pointer = { x: 0, y: 0, push: 0, much: 0 };
    let frame = 0;
    const draw = () => {
      const scale = Math.min(window.devicePixelRatio, 2);
      const [width, height] = [Math.round(element.clientWidth * scale), Math.round(element.clientHeight * scale)];
      if (element.width !== width || element.height !== height) { element.width = width; element.height = height; }
      gl.viewport(0, 0, width, height);
      // The ink of whichever theme it is now, whatever way the colour is written.
      const [r = 0, g = 0, b = 0] = getComputedStyle(element).color.match(/[\d.]+/gu)?.map(Number) ?? [];
      gl.uniform2f(size, width, height);
      gl.uniform1f(time, still.matches ? OPEN_S : (performance.now() - begun) / 1000);
      gl.uniform3f(ink, r / 255, g / 255, b / 255);
      pointer.much += (pointer.push - pointer.much) * 0.05;
      pointer.push *= 0.97;
      gl.uniform3f(stir, pointer.x, pointer.y, pointer.much);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!still.matches) frame = requestAnimationFrame(draw);
    };
    const again = () => { cancelAnimationFrame(frame); draw(); };
    draw();
    const move = (event: PointerEvent) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      pointer.x = ((event.clientX - left) * 2 - width) / height;
      pointer.y = -((event.clientY - top) * 2 - height) / height;
      pointer.push = Math.max(-1.4, Math.min(1.4, pointer.push + event.movementX * 0.012));
    };
    element.addEventListener('pointermove', move);
    still.addEventListener('change', again);
    const themes = window.matchMedia('(prefers-color-scheme: dark)');
    themes.addEventListener('change', again);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('pointermove', move);
      still.removeEventListener('change', again);
      themes.removeEventListener('change', again);
    };
  }, []);
  return <canvas ref={canvas} className="ink" aria-hidden="true" />;
}
