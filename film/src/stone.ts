// What the inkstone is given and when, apart from the drawing, so that it can be tried
// without a graphics card.

import { T } from './lib.ts';

/** What the water's own clock says `t` seconds into the film. */
export const clockAt = (t: number) => t - T.ring + 4;

/** Where the two small drops fall, in radii of the well, and when on the water's clock: as they are heard. */
export const TAPS = [[-0.35, 0.2, clockAt(T.ripples[0]!)], [0.4, -0.3, clockAt(T.ripples[1]!)]] as const;

type Card = Pick<WebGL2RenderingContext, 'bindTexture' | 'createTexture' | 'pixelStorei' | 'texImage2D' | 'generateMipmap' | 'texParameteri' | 'TEXTURE_2D' | 'UNPACK_FLIP_Y_WEBGL' | 'UNPACK_PREMULTIPLY_ALPHA_WEBGL' | 'RGBA' | 'UNSIGNED_BYTE' | 'LINEAR_MIPMAP_LINEAR' | 'LINEAR' | 'CLAMP_TO_EDGE' | 'TEXTURE_MIN_FILTER' | 'TEXTURE_MAG_FILTER' | 'TEXTURE_WRAP_S' | 'TEXTURE_WRAP_T'>;

/** Gives the card the picture of the stone, when it holds another one or none. */
export function hold(gl: Card, held: { current: TexImageSource | null }, stone: TexImageSource) {
  if (held.current === stone) return;
  held.current = stone;
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stone);
  gl.generateMipmap(gl.TEXTURE_2D);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
}
