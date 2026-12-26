// Before the first paint, so a chosen theme never flashes the other one.
try {
  const theme = localStorage.getItem('theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  const scale = localStorage.getItem('scale');
  if (scale === 'small' || scale === 'large') document.documentElement.dataset.scale = scale;
} catch { /* the system's will do */ }
// A page of the manual comes in the language the browser asks for. Another one may have been chosen here, which the server cannot
// know (`tongue` in words.ts). Its page is gone to at once, and nothing is shown of this one.
const { tongues } = document.documentElement.dataset;
if (tongues) {
  let chosen = null;
  try { chosen = localStorage.getItem('tongue'); } catch { /* the browser's will do */ }
  const told = tongues.split(' ');
  const wanted = [chosen, ...navigator.languages.map((one) => one.toLowerCase().split('-')[0])].find((one) => told.includes(one)) ?? 'en';
  if (wanted !== document.documentElement.lang) {
    document.documentElement.style.visibility = 'hidden';
    // The next time it comes right at once.
    document.cookie = `tongue=${wanted}; Path=/docs; Max-Age=31536000; SameSite=Lax`;
    location.replace(`/docs/${wanted}/${location.pathname.split('/')[2] || 'start'}${location.search}${location.hash}`);
  }
}
// An iPhone and an iPad say how large somebody wants letters, and only there: 17px unless it was changed. It can be changed while this is open.
if (CSS.supports('font', '-apple-system-body') && CSS.supports('-webkit-touch-callout', 'none')) {
  const page = document.documentElement;
  const follow = () => {
    page.style.font = '-apple-system-body';
    const size = parseFloat(getComputedStyle(page).fontSize);
    page.style.font = '';
    // The largest five are for whoever sees little, and leave no room for more than a few words. Drawing nearer with two fingers does.
    if (size > 0) page.style.setProperty('--system', String(Math.min(23, Math.max(14, size)) / 17));
  };
  follow();
  addEventListener('pageshow', follow);
  addEventListener('focus', follow);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) follow(); });
}
// A keyboard makes the page smaller. Safari on a phone does more than that when it is asked to, see keyboard.ts. And it draws
// near to whatever has small letters and is written in, unless it is told that this is as large as it gets. Two fingers still do.
document.querySelector('meta[name=viewport]').content += CSS.supports('-webkit-touch-callout', 'none') ? ', maximum-scale=1' : ', interactive-widget=resizes-content';

// A page of the manual comes with its text before its code. Who presses Edit in between is not made to press again: `ready` in Docs.tsx looks for it.
document.addEventListener('click', ({ target }) => {
  if (target instanceof Element) target.closest('[data-early]')?.setAttribute('aria-busy', 'true');
});
