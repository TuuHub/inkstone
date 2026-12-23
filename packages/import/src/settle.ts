// Any page's text, whoever made it, in one set of shapes.

import { bring, settleHeadings, type BringOptions } from './bring.ts';
import { pairedNotes, restoreFootnotes } from './notes.ts';
import { settleOffice } from './office.ts';

/** `a<br><br>b` is two paragraphs to a reader; make it two here. */
function splitParagraphs(root: ParentNode, make: Document): void {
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

/** Works on `root` in place, which can be the body of a page. */
export function settle(root: HTMLElement, options: BringOptions = {}): void {
  const page = root.ownerDocument;
  settleOffice(root);
  pairedNotes(root, page);
  restoreFootnotes(root, page);
  bring(root, options);
  splitParagraphs(root, page);
  // Editors leave empty paragraphs where a card was; they are gaps, not lines.
  for (const paragraph of root.querySelectorAll('p')) if (!paragraph.childElementCount && !paragraph.textContent.replace(/\u00A0/gu, ' ').trim()) paragraph.remove();
  settleHeadings(root, page);
}

/** The same for markup as text. */
export function settleHtml(html: string, options: BringOptions = {}): string {
  const { body } = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
  settle(body, options);
  return body.innerHTML.trim();
}
