/** `[^1]` and the `[^1]: …` that explains it, as links to notes at the end. */
export function withFootnotes(html: string): string {
  const notes = new Map<string, string>();
  const text = html.split('<p>').map((part, index) => {
    if (!index) return part;
    const marker = /^\s*\[\^([^[\]<]+)\]:/u.exec(part);
    const end = marker ? part.indexOf('</p>') : -1;
    if (!marker || end < 0) return '<p>' + part;
    const label = marker[1]!;
    if (!notes.has(label)) notes.set(label, part.slice(marker[0].length, end).trimStart());
    return part.slice(end + 4);
  }).join('');
  if (!notes.size) return html;
  const order = new Map<string, number>();
  // Skip code as it comes, including a block that has not been closed yet.
  let inside = '';
  const linked = text.replace(/<(\/?)(pre|code)(?=[\s>])|\[\^([^[\]<]+)\]/gu, (whole, close: string, tag: string, label: string) => {
    if (tag) {
      if (!inside && !close) inside = tag;
      else if (close && inside === tag) inside = '';
      return whole;
    }
    if (inside || !notes.has(label)) return whole;
    const first = !order.has(label);
    const number = order.get(label) ?? order.size + 1;
    if (first) order.set(label, number);
    return `<sup><a href="#fn${number}"${first ? ` id="ref${number}"` : ''}>${number}</a></sup>`;
  });
  const list = Array.from(order, ([label, number]) => `<li id="fn${number}">${notes.get(label)!} <a href="#ref${number}" aria-label="↑">↑</a></li>`).join('');
  return `${linked}<ol class="notes">${list}</ol>`;
}
