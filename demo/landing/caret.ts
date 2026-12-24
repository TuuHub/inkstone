// Where one writes on the first page. A browser draws its own caret as high as the
// line and one pixel thin, which is not the one that blinked there before anybody
// touched the headline. So the page draws it: the same before and after.

const FONT = { h1: { high: 0.92, under: 0.15, after: 0.09 }, small: { high: 1.2, under: 0.24, after: 0.02 } };
const HAN = { high: 0.96, under: 0.12, after: 0.09 };

export function drawCaret(places: HTMLElement[]): void {
  const around = places[0]!.parentElement!;
  const caret = Object.assign(document.createElement('i'), { className: 'own-caret' });
  caret.setAttribute('aria-hidden', 'true');
  around.append(caret);
  const range = document.createRange();
  /** From the top of what a letter takes up to the line that it stands on, for each size it was asked at. */
  const known = new Map<string, { rise: number; tall: number }>();
  const stands = (place: HTMLElement, size: string) => {
    const key = place.dataset.writes! + size;
    let found = known.get(key);
    if (!found) {
      const probe = Object.assign(document.createElement('span'), { textContent: 'x' });
      const foot = document.createElement('i');
      foot.style.cssText = 'display:inline-block;width:0;height:0';
      probe.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(place).font}`;
      probe.append(foot);
      around.append(probe);
      range.selectNodeContents(probe.firstChild!);
      const box = range.getBoundingClientRect();
      found = { rise: foot.getBoundingClientRect().bottom - box.top, tall: box.height };
      probe.remove();
      if (document.fonts.status === 'loaded') known.set(key, found);
    }
    return found;
  };
  /** The letter beside it says where it is: a place between two letters has no size of its own everywhere. */
  const beside = (node: Node, offset: number): { x: number; top: number; last: boolean } | null => {
    if (node.nodeType !== Node.TEXT_NODE) {
      const before = node.childNodes[offset - 1];
      return before?.nodeType === Node.TEXT_NODE ? beside(before, before.textContent!.length) : null;
    }
    const text = node.textContent!;
    const box = (from: number, to: number) => { range.setStart(node, from); range.setEnd(node, to); return [...range.getClientRects()].findLast(({ height }) => height > 0); };
    const last = offset >= text.trimEnd().length || text[offset] === '\n';
    if (offset > 0 && text[offset - 1] !== '\n') { const found = box(offset - 1, offset); if (found) return { x: found.right, top: found.top, last }; }
    if (offset < text.length && text[offset] !== '\n') { const found = box(offset, offset + 1); if (found) return { x: found.left, top: found.top, last: false }; }
    return null;
  };
  let was = '';
  const show = () => {
    const place = places.find((one) => one === document.activeElement);
    const chosen = getSelection();
    if (!place || !chosen?.focusNode || !chosen.isCollapsed || !place.contains(chosen.focusNode)) { delete caret.dataset.on; was = ''; return; }
    const { fontSize, lineHeight } = getComputedStyle(place);
    const size = parseFloat(fontSize);
    const { rise, tall } = stands(place, fontSize);
    const own = place.getBoundingClientRect();
    const at = beside(chosen.focusNode, chosen.focusOffset) ?? { x: own.left, top: own.top + (parseFloat(lineHeight) - tall) / 2, last: false };
    const large = place.tagName === 'H1';
    const { high, under, after } = large ? (document.documentElement.lang !== 'en' ? HAN : FONT.h1) : FONT.small;
    const thick = large ? Math.max(2, size * 0.032) : 1.5;
    const from = around.getBoundingClientRect();
    const x = at.x + (at.last ? size * after : -thick / 2) - from.left;
    const y = at.top + rise + size * (under - high) - from.top;
    const now = [x, y, size].map((one) => one.toFixed(1)).join();
    if (now === was) return;
    // It glides along its own line, and goes to another at once.
    caret.style.transitionDuration = was.split(',')[1] === y.toFixed(1) ? '' : '0s';
    was = now;
    caret.style.width = `${thick}px`;
    caret.style.height = `${size * high}px`;
    caret.style.translate = `${x}px ${y}px`;
    caret.dataset.on = '';
    // Steady while it moves.
    caret.style.animation = 'none';
    void caret.offsetWidth;
    caret.style.animation = '';
  };
  document.addEventListener('selectionchange', show);
  for (const place of places) for (const event of ['input', 'focus', 'blur']) place.addEventListener(event, () => requestAnimationFrame(show));
  addEventListener('resize', () => { was = ''; show(); });
  document.fonts.addEventListener('loadingdone', () => { known.clear(); was = ''; show(); });
  for (const place of places) place.dataset.drawn = '';
}
