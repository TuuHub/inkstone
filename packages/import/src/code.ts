// Code on a page is dressed up to be looked at: a box for each line, numbers
// beside it, a button to copy it. Here it is lines of text and a language.

/** What stands in a block of code and is not part of it. */
const BESIDE = 'button, style, script, .lineno, .linenos, .line-number, .line-numbers, .line-numbers-rows, .linenumber, .react-syntax-highlighter-line-number, .hljs-ln-numbers, [data-line-number]:empty';
/** A piece of text among the nodes of a page, whose parser may only be lent. */
export const TEXT = 3;
const LANGUAGE = /(?:^|\s)(?:language-|highlight-source-|highlight-text-|brush:\s*)([\w+#-]+)/u;
/** Around code this is as often what people speak. */
const SHORT = /(?:^|\s)lang-([\w+#-]+)/u;
const NONE = /^(?:plain|plaintext|text|txt|none|nohighlight|console-output)$/u;
const isNumbers = (cell: Element) => /^\s*\d+(?:\s+\d+)*\s*$/u.test(cell.textContent);

/** Said by the code, or by one of the boxes right around it. */
function languageAt(code: Element, root: Element): string {
  for (let at: Element | null = code, steps = 0; at && at !== root && steps < 6; at = at.parentElement, steps += 1) {
    // Hexo's are `highlight js`.
    const found = LANGUAGE.exec(at.className)?.[1] ?? (at.matches('pre, code') ? SHORT.exec(at.className)?.[1] : undefined) ?? at.getAttribute('data-lang') ?? at.getAttribute('data-language') ?? (at.matches('figure.highlight') ? at.classList[1] : undefined);
    if (found) return NONE.test(found) ? '' : found.toLowerCase();
  }
  return '';
}

/** The words of it. A box is a line, whether it ends in a line end of its own or not. */
function linesOf(pre: Element): string {
  let said = '';
  let after = false;
  const read = (node: Node): void => {
    if (node.nodeType === TEXT || node.nodeName === 'BR') {
      const text = node.nodeName === 'BR' ? '\n' : node.textContent!;
      if (!text) return;
      said += after && !said.endsWith('\n') && !text.startsWith('\n') ? `\n${text}` : text;
      after = false;
      return;
    }
    const isLine = /^(?:DIV|P|LI)$/u.test(node.nodeName);
    if (isLine && said && !said.endsWith('\n')) said += '\n';
    const before = said.length;
    node.childNodes.forEach(read);
    if (!isLine) return;
    if (said.length === before) said += '\n';
    after = true;
  };
  pre.childNodes.forEach(read);
  // The end of the last line is not one more.
  return said.replace(/\n$/u, '');
}

/** Works on `root` in place, before anything in it is taken for a table or a paragraph. */
export function settleCode(root: Element, page: Document): void {
  // The numbers in one cell and the code in the one beside it, or the code alone.
  for (const table of root.querySelectorAll('table')) {
    const cells = [...table.querySelectorAll('td, th')];
    const held = cells.at(-1);
    const code = held?.querySelector('pre');
    if (cells.length > 2 || !code || (cells.length === 2 && !isNumbers(cells[0]!)) || held!.textContent.trim() !== code.textContent.trim()) continue;
    const language = languageAt(code, root);
    if (language) code.className = `language-${language}`;
    table.replaceWith(code);
  }
  for (const pre of root.querySelectorAll('pre:not(.wp-block-verse)')) {
    pre.querySelectorAll(BESIDE).forEach((element) => element.remove());
    const inner = pre.querySelector('code');
    const language = languageAt(inner ?? pre, root);
    const code = page.createElement('code');
    if (language) code.className = `language-${language}`;
    code.textContent = linesOf(pre);
    pre.replaceChildren(code);
  }
}
