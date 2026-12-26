// A drawing from anybody, laid out where nothing in it runs or is fetched.

const SVG = 'http://www.w3.org/2000/svg';
/** What may be laid out. Everything else is left out, scripts and whole pages among them. */
const DRAWS = new Set(['svg', 'g', 'a', 'switch', 'defs', 'symbol', 'use', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'textPath', 'style', 'marker', 'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'filter', 'image', 'title', 'desc', 'foreignObject']);
const ANIMATES = new Set(['animate', 'animateTransform', 'animateMotion', 'set']);
const PICTURE = /^data:image\/(?:png|jpeg|webp|svg\+xml)[;,]/i;
/** A drawing with more in it than this is not one a person takes apart. */
const MOST = 5000;

export interface Stage {
  svg: SVGSVGElement;
  view: Window;
  /** What HTML in the drawing said, by the `data-says` of the box that stands for it. */
  says: Map<string, string>;
  close(): void;
}

function parse(source: string): Element {
  const strict = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = strict.documentElement;
  if (root.namespaceURI === SVG && root.localName === 'svg' && !strict.querySelector('parsererror')) return root;
  // A forgotten xmlns or a bare & is read the way a page would read it.
  const loose = new DOMParser().parseFromString(source, 'text/html').querySelector('svg');
  if (!loose) throw new Error('This is not an SVG drawing.');
  return loose;
}

/** The words of HTML, a line for each block. Only the words are taken. */
function wordsOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
  if (!(node instanceof Element) || /^(script|style|template)$/i.test(node.localName)) return '';
  const inner = [...node.childNodes].map(wordsOf).join('');
  return /^(br|div|p|li|h[1-6]|tr)$/i.test(node.localName) ? `\n${inner}\n` : inner;
}

/** A copy with only what draws, nothing that runs and nothing from elsewhere. */
function clean(root: Element, to: Document, lost: Set<string>, says: Map<string, string>): Element {
  const byId = new Map([...root.querySelectorAll('[id]')].map((el) => [el.id, el]));
  let count = 0;
  function copy(el: Element, seen: Set<Element>): Element | null {
    const name = el.localName;
    if (++count > MOST) { lost.add('size'); return null; }
    if (name === 'use') return used(el, seen);
    if (name === 'foreignObject') {
      // Its words stay, in a box of the same size that nobody sees.
      lost.add('html');
      const box = to.createElementNS(SVG, 'rect');
      for (const at of ['x', 'y', 'width', 'height', 'transform']) if (el.hasAttribute(at)) box.setAttribute(at, el.getAttribute(at)!);
      const id = String(says.size);
      says.set(id, wordsOf(el).split('\n').map((line) => line.trim()).filter(Boolean).join('\n'));
      box.setAttribute('data-says', id);
      return box;
    }
    if (!DRAWS.has(name) && !/^fe[A-Z]/.test(name)) {
      if (name === 'script') lost.add('script');
      if (ANIMATES.has(name)) lost.add('animation');
      return null;
    }
    const made = to.createElementNS(SVG, name);
    for (const { name: at, localName, value } of el.attributes) {
      if (at.startsWith('on')) { lost.add('script'); continue; }
      if (at.startsWith('xmlns') || at === 'data-says') continue;
      if (localName === 'href') {
        // A place in this drawing, or a picture that is all in its address. Escaped, it says the same.
        if (value.startsWith('#') || (name === 'image' && PICTURE.test(value))) made.setAttribute('href', value.replace(/[<>"]/g, encodeURIComponent));
        else if (name === 'image') lost.add('image');
        else if (name === 'a') lost.add('link');
        continue;
      }
      if (at.includes(':') && at !== 'xml:space') continue;
      made.setAttribute(at, value);
    }
    for (const child of el.childNodes) {
      if (child instanceof Element) {
        const next = copy(child, seen);
        if (next) made.append(next);
      } else if (child.nodeType === Node.TEXT_NODE || child.nodeType === Node.CDATA_SECTION_NODE) made.append(to.createTextNode(child.textContent ?? ''));
    }
    return made;
  }
  // What `use` points at is put where it is used, so that it can be asked where it is.
  function used(el: Element, seen: Set<Element>): Element | null {
    const href = el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? '';
    const target = byId.get(href.slice(1));
    if (!href.startsWith('#') || !target || seen.has(target) || seen.size > 8) return null;
    const group = to.createElementNS(SVG, 'g');
    for (const { name: at, value } of el.attributes) if (!/^(x|y|width|height|href|xlink:href|transform)$/.test(at) && !at.startsWith('on') && !at.includes(':')) group.setAttribute(at, value);
    group.setAttribute('transform', `${el.getAttribute('transform') ?? ''} translate(${parseFloat(el.getAttribute('x') ?? '') || 0} ${parseFloat(el.getAttribute('y') ?? '') || 0})`);
    const next = copy(target, new Set(seen).add(target));
    if (!next) return group;
    next.removeAttribute('id');
    if (next.localName !== 'symbol') group.append(next);
    else {
      const frame = to.createElementNS(SVG, 'svg');
      for (const { name: at, value } of next.attributes) frame.setAttribute(at, value);
      for (const side of ['width', 'height']) if (el.hasAttribute(side)) frame.setAttribute(side, el.getAttribute(side)!);
      frame.append(...next.childNodes);
      group.append(frame);
    }
    return group;
  }
  return copy(root, new Set())!;
}

/** Spaces as they are shown, so that a letter in the source is a letter on the screen. */
function tidy(text: Element) {
  if (text.closest('[*|space="preserve"]')) return;
  const nodes: Text[] = [];
  const walk = (node: Node) => {
    // By its type: these are the stage's own nodes, not instances of this window's `Text`.
    if (node.nodeType === Node.TEXT_NODE) nodes.push(node as Text);
    else node.childNodes.forEach(walk);
  };
  walk(text);
  let spaced = true;
  for (const node of nodes) {
    let data = node.data.replace(/\s+/g, ' ');
    if (spaced) data = data.replace(/^ /, '');
    node.data = data;
    if (data) spaced = data.endsWith(' ');
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]!;
    node.data = node.data.replace(/ $/, '');
    if (node.data) break;
  }
}

const inPixels = (value: string | null) => (value && /^\s*[\d.]+(px)?\s*$/.test(value) ? parseFloat(value) : 0);

export function stage(source: string, lost: Set<string>): Stage {
  const root = parse(source);
  const frame = document.createElement('iframe');
  // No `allow-scripts`: nothing in here runs, whatever got through.
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.style.cssText = 'position:fixed;left:-20000px;top:0;width:4000px;height:4000px;border:0;visibility:hidden;pointer-events:none';
  document.body.append(frame);
  try {
    const inner = frame.contentDocument!;
    // Nothing is fetched either, also by styles that say where in a roundabout way.
    const policy = inner.createElement('meta');
    policy.httpEquiv = 'Content-Security-Policy';
    policy.content = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
    inner.head.append(policy);
    // What fades or flies in is read as it ends up, not as it starts.
    const still = inner.createElement('style');
    still.textContent = '*{animation:none!important;transition:none!important}';
    inner.head.append(still);
    inner.body.style.margin = '0';
    const says = new Map<string, string>();
    const svg = clean(root, inner, lost, says) as SVGSVGElement;
    svg.querySelectorAll('text').forEach(tidy);
    const view = (svg.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const [, , wide = 0, high = 0] = view.length === 4 && view.every(Number.isFinite) ? view : [];
    const width = inPixels(svg.getAttribute('width'));
    const height = inPixels(svg.getAttribute('height'));
    // The size it asks for, else one unit of its own for each pixel.
    const w = width || (height && high ? (height * wide) / high : wide) || 1200;
    const h = height || (width && wide ? (width * high) / wide : high) || 800;
    inner.body.append(svg);
    for (const [name, value] of [['position', 'absolute'], ['left', '0'], ['top', '0'], ['margin', '0'], ['padding', '0'], ['border', '0'], ['transform', 'none'], ['width', `${w}px`], ['height', `${h}px`], ['max-width', 'none'], ['max-height', 'none'], ['min-width', '0'], ['min-height', '0']] as const) {
      svg.style.setProperty(name, value, 'important');
    }
    return { svg, view: frame.contentWindow!, says, close: () => frame.remove() };
  } catch (error) {
    frame.remove();
    throw error;
  }
}
