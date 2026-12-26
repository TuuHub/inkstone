// Chinese letters for a Linux that has no good ones: ours, cut to the weights of
// PingFang (src/parts/fitted.ts). Whoever has one of the fonts that are named
// before them in `--sans` (tokens.css) is not even sent the list of them, which is long.

/** Asks for them where they are needed. A page of the reader has it written into it, so all that it uses stands in it, and nothing in it has a name of its own: a tool that keeps names would add a call to itself. */
export function fitted(): void {
  // An Android that asks for the pages of a computer says X11 too. It has good ones, only not by a name.
  // Not `navigator.userAgent`: what builds the server for Cloudflare writes there what Cloudflare calls itself.
  const { userAgent, platform } = navigator;
  if (!/X11|CrOS/u.test(userAgent) || /arm/u.test(platform)) return;
  const pen = document.createElement('canvas').getContext('2d')!;
  // Latin letters are as wide as in the font after it where a font is not there.
  const widths = ['monospace', ...['PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans CJK SC', 'Noto Sans SC', 'Microsoft YaHei'].map((name) => `'${name}',monospace`)].map((font) => { pen.font = `20px ${font}`; return pen.measureText('mmmiiiWWW').width; });
  if (new Set(widths).size > 1) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/faces/face-han.css';
  document.head.append(link);
}
