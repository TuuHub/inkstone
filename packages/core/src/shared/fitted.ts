// Chinese letters that come with the site: Noto Sans SC, cut to the weights of
// PingFang (src/parts/fitted.ts). Every computer is set in them, whatever it has
// of its own, so that a text reads the same everywhere. What stands after them
// in `--sans` (tokens.css) is there until they have come, and on an iPhone, which
// is set in its own letters as every other app on it is, for good.

/** Asks for them. The pages of the reader and `theme.js` have it written into them, so all that it uses stands in it, and nothing in it has a name of its own: a tool that keeps names would add a call to itself. */
export function fitted(): void {
  if (CSS.supports('-webkit-touch-callout', 'none')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/faces/face-han.css';
  document.head.append(link);
  // Where there are no other Chinese letters there would only be boxes until ours come, and those are narrower: every line would break anew.
  // So a Chinese page that has not been seen yet waits for them there, but not for long.
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = '20px monospace';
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
