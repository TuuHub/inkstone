// Where a block that is dragged would go: above or below another, by which half
// of that the pointer is on. Read from where the blocks stand on the page.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';

/** A block, and what of the page is its own. One that is drawn has its source hidden above the drawing. */
export interface Standing { node: ProseMirrorNode; pos: number; parts: HTMLElement[] }
export interface Aim { pos: number; above?: Standing; below?: Standing }
export interface Span { top: number; bottom: number; left: number; right: number }

export function standingAt(view: EditorView, node: ProseMirrorNode, pos: number): Standing | null {
  const dom = view.nodeDOM(pos);
  if (!(dom instanceof HTMLElement)) return null;
  const drawn = dom.nextElementSibling;
  return { node, pos, parts: drawn instanceof HTMLElement && drawn.matches('.ed-piece') ? [dom, drawn] : [dom] };
}

/** `still`: where it stands once nothing moves any more. */
export function spanOf({ parts }: Standing, still = false): Span | null {
  let span: Span | null = null;
  for (const part of parts) {
    const box = part.getBoundingClientRect();
    // Closed away in something folded, or the source of what is drawn.
    if (!box.height) continue;
    const off = still ? Number.parseFloat(getComputedStyle(part).translate.split(' ')[1] ?? '0') || 0 : 0;
    const [top, bottom] = [box.top - off, box.bottom - off];
    span = span ? { top: Math.min(span.top, top), bottom: Math.max(span.bottom, bottom), left: Math.min(span.left, box.left), right: Math.max(span.right, box.right) } : { top, bottom, left: box.left, right: box.right };
  }
  return span;
}

/** All that is seen of it: what is wider than the text stands out of its own box. */
export const seenOf = (one: Standing): Span | null =>
  spanOf({ ...one, parts: one.parts.map((part) => (part.matches('.react-renderer') && part.firstElementChild instanceof HTMLElement ? part.firstElementChild : part)) });

/** The blocks of a text and of what holds blocks in it, looked up once for as long as the text stays the same. */
export class Field {
  #doc: ProseMirrorNode | null = null;
  #within = new Map<number, Standing[]>();

  constructor(readonly view: EditorView) {}

  /** `start`: where the content of `parent` begins. */
  within(parent: ProseMirrorNode, start: number): Standing[] {
    const { doc } = this.view.state;
    if (doc !== this.#doc) { this.#doc = doc; this.#within.clear(); }
    let all = this.#within.get(start);
    if (!all) {
      all = [];
      parent.forEach((node, offset) => { const one = standingAt(this.view, node, start + offset); if (one) all!.push(one); });
      this.#within.set(start, all);
    }
    return all;
  }

  /** `carried`: nothing goes into itself. */
  aim(y: number, carried: Standing): Aim | null {
    const { doc } = this.view.state;
    const found = this.#aim(doc, 0, y, carried);
    if (!found || found.pos === null) return null;
    const $pos = doc.resolve(found.pos);
    const beside = this.within($pos.parent, $pos.start());
    return { pos: found.pos, above: beside.find(({ node, pos }) => pos + node.nodeSize === found.pos), below: beside.find(({ pos }) => pos === found.pos) };
  }

  #aim(parent: ProseMirrorNode, start: number, y: number, carried: Standing): { pos: number | null; first: boolean; last: boolean } | null {
    let near: { one: Standing; span: Span; far: number } | null = null;
    for (const one of this.within(parent, start)) {
      const span = spanOf(one);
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
      const inside = this.#aim(node, pos + 1, y, carried);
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
