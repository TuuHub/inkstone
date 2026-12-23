// Before the first paint, so a chosen theme never flashes the other one.
try {
  const theme = localStorage.getItem('theme');
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  const scale = localStorage.getItem('scale');
  if (scale === 'small' || scale === 'large') document.documentElement.dataset.scale = scale;
} catch { /* the system's will do */ }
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
// A keyboard makes the page smaller. Safari on a phone does more than that when it is asked to, see keyboard.ts.
if (!CSS.supports('-webkit-touch-callout', 'none')) document.querySelector('meta[name=viewport]').content += ', interactive-widget=resizes-content';

// A page of the manual comes with its text before its code. Who presses Edit in between is not made to press again: `ready` in Docs.tsx looks for it.
document.addEventListener('click', ({ target }) => {
  if (target instanceof Element) target.closest('[data-early]')?.setAttribute('aria-busy', 'true');
});
