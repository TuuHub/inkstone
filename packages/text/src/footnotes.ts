/** `[^1]` and the `[^1]: …` that explains it, as links to notes at the end. */
export function withFootnotes(html: string): string {
  const notes = new Map<string, string>();
  const text = html.split('<p>').map((part, index) => {
    if (!index) return part;
    const marker = /^\s*\[\^([^\]<]+)\]:/u.exec(part);
    const end = marker ? part.indexOf('</p>') : -1;
    if (!marker || end < 0) return '<p>' + part;
    const label = marker[1]!;
    if (!notes.has(label)) notes.set(label, part.slice(marker[0].length, end).trimStart());
    return part.slice(end + 4);
  }).join('');
  if (!notes.size) return html;
  const order: string[] = [];
  // Code keeps what it says.
  const linked = text.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/u).map((part, index) => (index % 2 ? part : part.replace(/\[\^([^\]<]+)\]/gu, (whole, label: string) => {
    if (!notes.has(label)) return whole;
    const first = !order.includes(label);
    if (first) order.push(label);
    const number = order.indexOf(label) + 1;
    return `<sup><a href="#fn${number}"${first ? ` id="ref${number}"` : ''}>${number}</a></sup>`;
  }))).join('');
  const list = order.map((label, index) => `<li id="fn${index + 1}">${notes.get(label)!} <a href="#ref${index + 1}" aria-label="↑">↑</a></li>`).join('');
  return `${linked}<ol class="notes">${list}</ol>`;
}
