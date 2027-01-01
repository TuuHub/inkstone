// Chinese letters for a Windows, and for a Linux that has no good ones: ours, cut to
// the weights of PingFang (src/parts/fitted.ts). Whoever has one of the fonts that are
// named before them in `--sans` (tokens.css), as every Mac and iPhone has, is not even
// sent the list of them, which is long.

/** Asks for them where they are needed. The pages of the reader and `theme.js` have it written into them, so all that it uses stands in it, and nothing in it has a name of its own: a tool that keeps names would add a call to itself. */
export function fitted(): void {
  // An Android that asks for the pages of a computer says X11 too. It has good ones, only not by a name.
  // Not `navigator.userAgent`: what builds the server for Cloudflare writes there what Cloudflare calls itself.
  const { userAgent, platform } = navigator;
  if (!/X11|CrOS|Windows/u.test(userAgent) || /arm/u.test(platform)) return;
  const pen = document.createElement('canvas').getContext('2d')!;
  // Latin letters are as wide as in the font after it where a font is not there.
  const widths = ['monospace', ...['PingFang SC', 'HarmonyOS Sans SC', 'Noto Sans CJK SC', 'Noto Sans SC'].map((name) => `'${name}',monospace`)].map((font) => { pen.font = `20px ${font}`; return pen.measureText('mmmiiiWWW').width; });
  if (new Set(widths).size > 1) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/faces/face-han.css';
  document.head.append(link);
  // Without any Chinese letters there would only be boxes until they come, and those are narrower: every line would break anew.
  // So a Chinese page that has not been seen yet waits for them, but not for long.
  const page = document.documentElement;
  if (pen.measureText('\u6c38').width === 20 || !page.lang.startsWith('zh') || page.style.visibility || document.readyState !== 'loading') return;
  page.style.visibility = 'hidden';
  // It is laying out the text by the sheet that asks for its letters. The rest of the document may not be waited for: the app's own sheet is in it.
  void Promise.race([
    new Promise((done) => { link.onload = done; link.onerror = done; })
      .then(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }))
      .then(() => document.fonts.ready),
    new Promise((done) => { setTimeout(done, 3000); }),
  ]).then(() => { page.style.visibility = ''; });
}
