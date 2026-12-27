// Where a letter stands on the screen. The browser is asked and not the editor,
// so that a title, a text and what an input method holds are all the same.

export interface Letter { said: string; x: number; y: number; width: number; height: number; /** How it is written. */ style: CSSStyleDeclaration; /** Itself, where it is in a text. */ range?: Range }

const isLow = (code: number) => code >= 0xDC00 && code < 0xE000;
/** The one that ends there, whole where it is made of two halves. */
const before = (text: string, end: number) => end - (end > 1 && isLow(text.charCodeAt(end - 1)) ? 2 : 1);

function inText(node: Text, end: number, back: number): Letter | null {
  const style = getComputedStyle(node.parentElement!);
  let from = end;
  for (let n = 0; n < back && from > 0; n++) { end = from; from = before(node.data, from); }
  if (from === end) return null;
  const range = document.createRange();
  range.setStart(node, from);
  range.setEnd(node, end);
  // At the end of a line a blank is at both ends of it. The last one is where the hand is.
  const box = [...range.getClientRects()].at(-1);
  return box ? { said: node.data.slice(from, end), x: box.left, y: box.top, width: box.width, height: box.height, style, range } : null;
}

const COPIED = ['font-family', 'font-size', 'font-weight', 'font-style', 'font-feature-settings', 'letter-spacing', 'line-height', 'text-align', 'text-indent', 'word-break', 'line-break', 'overflow-wrap', 'text-wrap', 'text-spacing-trim', 'text-autospace', 'padding', 'border-width', 'direction'];
/** A field tells nobody where its letters are, so they are laid out once more beside it. */
function inField(field: HTMLTextAreaElement | HTMLInputElement, back: number): Letter | null {
  const style = getComputedStyle(field);
  const { left, top, width, height } = field.getBoundingClientRect();
  const twin = document.createElement('div');
  for (const name of COPIED) twin.style.setProperty(name, style.getPropertyValue(name));
  Object.assign(twin.style, { position: 'fixed', left: `${left}px`, top: `${top - field.scrollTop}px`, width: `${width}px`, boxSizing: 'border-box', borderStyle: 'solid', whiteSpace: field instanceof HTMLTextAreaElement ? 'pre-wrap' : 'pre', visibility: 'hidden' });
  twin.lang = field.lang;
  const text = document.createTextNode(field.value);
  twin.append(text);
  document.body.append(twin);
  const at = inText(text, field.selectionStart ?? field.value.length, back);
  twin.remove();
  return at ? { ...at, style, range: undefined } : { said: '', x: left + parseFloat(style.paddingLeft), y: top, width: 0, height: Math.min(height, parseFloat(style.lineHeight) || height), style };
}

/** The letter so many before the caret, 1 for the one right before it. At the start of a line there is only the place. */
export function letterAt(target: Element, back = 1): Letter | null {
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return inField(target, back);
  const selection = document.getSelection();
  if (!selection?.focusNode || !target.contains(selection.focusNode)) return null;
  let [node, offset]: [Node, number] = [selection.focusNode, selection.focusOffset];
  // Between two nodes it is at the end of the one before.
  while (node instanceof Element && offset > 0 && node.childNodes[offset - 1]) { node = node.childNodes[offset - 1]!; offset = node instanceof Text ? node.length : node.childNodes.length; }
  const letter = node instanceof Text ? inText(node, offset, back) : null;
  if (letter) return letter;
  const line = node instanceof Element && node.tagName !== 'BR' ? node : node.parentElement;
  if (!line) return null;
  const range = document.createRange();
  range.setStart(node, 0);
  const box = [...range.getClientRects()][0] ?? line.getBoundingClientRect();
  const style = getComputedStyle(line);
  return { said: '', x: box.left, y: box.top, width: 0, height: Math.min(box.height, parseFloat(style.lineHeight) || box.height), style };
}

/** Each letter of some words of the page. */
export function lettersOf(element: Element): Letter[] {
  const node = [...element.childNodes].find((child) => child instanceof Text && child.data.trim());
  if (!(node instanceof Text)) return [];
  const ends: number[] = [];
  for (let end = node.length; end > 0; end = before(node.data, end)) ends.unshift(end);
  return ends.flatMap((end) => inText(node, end, 1) ?? []).filter(({ said }) => said.trim());
}
