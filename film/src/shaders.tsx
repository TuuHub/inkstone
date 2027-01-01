// The product's own effects, drawn at a moment the film names instead of by the clock:
// the drop of ink let into water (ui/Ink.tsx) and the water in the inkstone, on the
// stone itself (ui/water.ts and the pictures stone.ts makes).

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { continueRender, delayRender, staticFile } from 'remotion';

import { FRAGMENT as INK_FRAGMENT, VERTEX as INK_VERTEX } from '../../src/client/ui/Ink.tsx';
import { FRAGMENT as WATER_FRAGMENT, VERTEX as WATER_VERTEX } from '../../src/client/ui/water.ts';
import { useNight } from './theme.ts';

function program(canvas: HTMLCanvasElement, kind: 'webgl' | 'webgl2', vertex: string, fragment: string, corner: string) {
  const gl = canvas.getContext(kind, { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false }) as WebGL2RenderingContext;
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'no shader');
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  gl.useProgram(made);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(made, corner);
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  return { gl, of: (name: string) => gl.getUniformLocation(made, name) };
}

/** A drop of ink, `time` seconds after it was let go: it touches the water at 0.55. */
export function Wash({ time, style, seed = 3.1 }: { time: number; style: CSSProperties; seed?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const made = useRef<ReturnType<typeof program>>(null);
  const night = useNight();
  useLayoutEffect(() => {
    made.current ??= program(canvas.current!, 'webgl', INK_VERTEX, INK_FRAGMENT, 'at');
    const { gl, of } = made.current;
    const [r, g, b] = night ? [232, 230, 226] : [28, 27, 26];
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform2f(of('size'), gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform1f(of('time'), time);
    gl.uniform3f(of('ink'), r! / 255, g! / 255, b! / 255);
    gl.uniform3f(of('stir'), 0, 0, 0);
    gl.uniform1f(of('seed'), seed);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
  }, [time, night, seed]);
  // It is soft all over, so half as fine is fine enough.
  const pixel = (window.devicePixelRatio || 1) / 2;
  return <canvas ref={canvas} width={1920 * pixel} height={1080 * pixel} style={{ position: 'absolute', width: 1920, height: 1080, ...style }} />;
}

export interface Poured {
  /** Seconds on the water's own clock, and when on it the drop fell. */
  time: number; drop: number;
  /** Where the middle of the stone is, and how far it reaches, in the film's pixels. */
  x: number; y: number; reach: number;
  /** How full of water it is, how much ink is in that, and how much it rains: 0 to 1. */
  level: number; much: number; rain: number;
  /** Where the hand would be, in radii of the well: the gold catches the light as it goes by. */
  stir: readonly [number, number, number];
  /** Where something else falls in, and when. */
  taps: readonly (readonly [number, number, number])[];
}

export function Inkstone({ time, drop, x, y, reach, level, much, rain, stir, taps, style }: Poured & { style?: CSSProperties }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const made = useRef<ReturnType<typeof program>>(null);
  /** The picture the card holds, which is not the other one's once night and day change places. */
  const held = useRef<HTMLImageElement>(null);
  const night = useNight();
  const [stone, setStone] = useState<HTMLImageElement>();
  const [wait] = useState(() => delayRender('the stone'));
  useEffect(() => {
    const picture = new Image();
    picture.onload = () => setStone(picture);
    picture.src = staticFile(night ? 'night-2048.avif' : 'day-2048.avif');
  }, [night]);
  const pixel = window.devicePixelRatio || 1;
  const stirred = stir.join();
  const fallen = taps.flat().join();
  useLayoutEffect(() => {
    if (!stone) return;
    made.current ??= program(canvas.current!, 'webgl2', WATER_VERTEX, WATER_FRAGMENT, 'corner');
    const { gl, of } = made.current;
    if (held.current !== stone) {
      held.current = stone;
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stone);
      gl.generateMipmap(gl.TEXTURE_2D);
      for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
    }
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.uniform3f(of('place'), x * pixel, gl.drawingBufferHeight - y * pixel, reach * pixel);
    for (const [name, value] of Object.entries({ rain, time, drop, much, level, full: 0, mark_: 0, night: Number(night) })) gl.uniform1f(of(name), value);
    gl.uniform3f(of('ink'), 0, 0, 0);
    gl.uniform3fv(of('stir'), stirred.split(',').map(Number));
    const given = fallen.split(',').map(Number);
    gl.uniform3fv(of('taps'), Array.from({ length: 24 }, (_, i) => given[i] ?? (i % 3 === 2 ? -99 : 0)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.finish();
    continueRender(wait);
  }, [stone, pixel, night, x, y, reach, time, drop, level, much, rain, stirred, fallen, wait]);
  return <canvas ref={canvas} width={1920 * pixel} height={1080 * pixel} style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, ...style }} />;
}
