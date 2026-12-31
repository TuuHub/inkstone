// Any page's text, whoever made it, in one set of shapes.

import { bring, settleHeadings, type BringOptions } from './bring.ts';
import { pairedNotes, restoreFootnotes } from './notes.ts';
import { settleOffice } from './office.ts';

const INLINE = 'a, abbr, b, br, code, del, em, i, ins, kbd, mark, s, small, span, strong, sub, sup, u';

/** `a<br><br>b` is two paragraphs to a reader; make it two here. */
function splitParagraphs(root: ParentNode, make: Document): void {
  // The source may begin a line of its own after each.
  for (const line of root.querySelectorAll('br + br')) {
    const between = line.previousSibling!;
    if (between.nodeName !== 'BR' && !between.textContent!.trim() && !line.closest('pre')) between.remove();
  }
  // Words that stand in a page with no paragraph around them.
  for (const line of root.querySelectorAll('br + br')) {
    const box = line.parentElement!;
    if (!box.matches('body, div, section, article') || line.previousSibling?.nodeName !== 'BR') continue;
    if ([...box.children].some((part) => !part.matches(INLINE))) continue;
    const paragraph = make.createElement('p');
    paragraph.append(...box.childNodes);
    box.append(paragraph);
  }
  for (const paragraph of root.querySelectorAll('p')) {
    if (paragraph.closest('blockquote, figure, td, th')) continue;
    const nodes = [...paragraph.childNodes];
    const pieces: ChildNode[][] = [[]];
    const isBreak = (node: ChildNode | undefined) => node?.nodeName === 'BR';
    for (let index = 0; index < nodes.length; index += 1) {
      if (isBreak(nodes[index]) && isBreak(nodes[index + 1])) {
        while (isBreak(nodes[index + 1])) index += 1;
        pieces.push([]);
      } else pieces.at(-1)!.push(nodes[index]!);
    }
    if (pieces.length < 2) continue;
    paragraph.replaceWith(...pieces.filter((piece) => piece.length).map((piece) => {
      const next = make.createElement('p');
      next.append(...piece);
      return next;
    }));
  }
}

/** Paragraphs stand apart by themselves here, so lines that only make room for it go. */
export function closeGaps(root: HTMLElement): void {
  splitParagraphs(root, root.ownerDocument);
  // Editors leave empty paragraphs where a card was; they are gaps, not lines.
  for (const paragraph of root.querySelectorAll('p')) if ([...paragraph.children].every((part) => part.matches('br')) && !paragraph.textContent.replace(/\u00A0/gu, ' ').trim()) paragraph.remove();
}

/** Works on `root` in place, which can be the body of a page. */
export function settle(root: HTMLElement, options: BringOptions = {}): void {
  const page = root.ownerDocument;
  settleOffice(root);
  pairedNotes(root, page);
  restoreFootnotes(root, page);
  bring(root, options);
  closeGaps(root);
  settleHeadings(root, page);
}

/** Normalizes markup in a detached document. The result is still untrusted HTML. */
export function settleHtml(html: string, options: BringOptions = {}): string {
  const { body } = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  settle(body, options);
  return body.innerHTML.trim();
}
