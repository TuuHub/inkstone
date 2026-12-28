// Where a block that is dragged would go: above or below another, by which half
// of that the pointer is on. Where they stand is read once each time they have
// moved, so that following the pointer asks nothing of the page.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';

/** A block, and what of the page is its own. One that is drawn has its source hidden above the drawing. */
export interface Standing { node: ProseMirrorNode; pos: number; parts: HTMLElement[] }
export interface Span { top: number; bottom: number; left: number; right: number }

export function standingAt(view: EditorView, node: ProseMirrorNode, pos: number): Standing | null {
  const dom = view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const drawn = dom.nextElementSibling;
  return { node, pos, parts: drawn instanceof HTMLElement && drawn.matches('.ed-piece') ? [dom, drawn] : [dom] };
}

export function spanOf({ parts }: Pick<Standing, 'parts'>): Span | null {
  let span: Span | null = null;
  for (const part of parts) {
    const box = part.getBoundingClientRect();
    // Closed away in something folded, or the source of what is drawn.
    if (!box.height) continue;
    const { top, bottom, left, right } = box;
    span = span ? { top: Math.min(span.top, top), bottom: Math.max(span.bottom, bottom), left: Math.min(span.left, left), right: Math.max(span.right, right) } : { top, bottom, left, right };
  }
  return span;
}

/** All that is seen of it: what is wider than the text stands out of its own box. */
export const seenOf = (one: Standing): Span | null =>
  spanOf({ ...one, parts: one.parts.map((part) => (part.matches('.react-renderer') && part.firstElementChild instanceof HTMLElement ? part.firstElementChild : part)) });

/** What it keeps free above or below itself. That of what is in it may stand out through it. */
export function marginOf(element: Element, side: 'top' | 'bottom'): number {
  let most = 0;
  for (let one: Element | null = element; one; one = side === 'top' ? one.firstElementChild : one.lastElementChild) {
    const style = getComputedStyle(one);
    if (one !== element && (style.position === 'absolute' || style.float !== 'none')) break;
    most = Math.max(most, Number.parseFloat(style.getPropertyValue(`margin-${side}`)) || 0);
    if (style.display !== 'block' || style.overflow !== 'visible' || Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || Number.parseFloat(style.getPropertyValue(`border-${side}-width`))) break;
  }
  return most;
}

/** How far it still is from where it belongs, with what holds it, while it goes there. */
export function onItsWay(element: Element, within: Element): number {
  let off = 0;
  for (let one: Element | null = element; one && one !== within; one = one.parentElement) off += Number.parseFloat(getComputedStyle(one).translate.split(' ')[1] ?? '') || 0;
  return off;
}

/** Where what stood in one text stands in another, that came of it. Nothing where it was changed itself. */
export function carriedOver(from: ProseMirrorNode, to: ProseMirrorNode): (pos: number) => number | null {
  const start = from.content.findDiffStart(to.content);
  const end = from.content.findDiffEnd(to.content);
  if (start === null || !end) return (pos) => pos;
  const over = Math.max(0, start - Math.min(end.a, end.b));
  return (pos) => (pos <= start ? pos : pos >= end.a + over ? pos + end.b - end.a : null);
}

/** The blocks of a text and of what holds blocks in it, looked up once for as long as the text stays the same. */
export class Field {
  #doc: ProseMirrorNode | null = null;
  #within = new Map<number, Standing[]>();
  /** From the top of the text, which itself moves when somebody scrolls. */
  #spans = new Map<number, Span | null>();

  constructor(readonly view: EditorView) {}

  /** `start`: where the content of `parent` begins. */
  within(parent: ProseMirrorNode, start: number): Standing[] {
    const { doc } = this.view.state;
    if (doc !== this.#doc) { this.#doc = doc; this.#within.clear(); this.#spans.clear(); }
    let all = this.#within.get(start);
    if (!all) {
      all = [];
      parent.forEach((node, offset) => { const one = standingAt(this.view, node, start + offset); if (one) all!.push(one); });
      this.#within.set(start, all);
    }
    return all;
  }

  /** They have moved. */
  forget(): void { this.#spans.clear(); }

  /** Where it stands, or will once it is there. */
  span(one: Standing): Span | null {
    let span = this.#spans.get(one.pos);
    if (span === undefined) {
      span = spanOf(one);
      if (span) {
        const off = this.view.dom.getBoundingClientRect().top + onItsWay(one.parts[0]!, this.view.dom);
        span = { ...span, top: span.top - off, bottom: span.bottom - off };
      }
      this.#spans.set(one.pos, span);
    }
    return span;
  }

  /** `y`: from the top of the text. `carried`: nothing goes into itself. `there`: whether it still stands where it did. */
  aim(y: number, carried: Standing, there: boolean): number | null { return this.#aim(this.view.state.doc, 0, y, carried, there)?.pos ?? null; }

  #aim(parent: ProseMirrorNode, start: number, y: number, carried: Standing, there: boolean): { pos: number | null; first: boolean; last: boolean } | null {
    let near: { one: Standing; span: Span; far: number } | null = null;
    for (const one of this.within(parent, start)) {
      const span = there || one.pos !== carried.pos ? this.span(one) : null;
      if (!span) continue;
      const far = Math.max(span.top - y, y - span.bottom, 0);
      if (!near || far < near.far) near = { one, span, far };
      // They stand one under the other.
      if (span.top > y) break;
    }
    if (!near) return null;
    const { one: { node, pos }, span, far } = near;
    const index = this.view.state.doc.resolve(pos).index();
    let above = y < (span.top + span.bottom) / 2;
    if (!far && pos !== carried.pos && !node.inlineContent && !node.isAtom && !node.type.spec.tableRole) {
      const inside = this.#aim(node, pos + 1, y, carried, there);
      const isList = /List$/u.test(node.type.name);
      // At the upper or lower edge of a list it goes beside the list, and not into its item.
      if (inside && isList && (inside.first || inside.last)) above = inside.first;
      else if (inside && inside.pos !== null) return /Item$/u.test(node.type.name) ? { ...inside, first: inside.first && index === 0, last: inside.last && index === parent.childCount - 1 } : { ...inside, first: false, last: false };
    }
    const fits = (at: number) => parent.canReplaceWith(at, at, carried.node.type, carried.node.marks);
    const edges = { first: above && index === 0, last: !above && index === parent.childCount - 1 };
    // An item begins with a line of text, so what is none goes under it.
    if (above && fits(index)) return { pos, ...edges };
    return { pos: fits(index + 1) ? pos + node.nodeSize : null, ...edges };
  }
}
