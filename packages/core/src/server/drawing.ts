// A drawing that was handed over as text. It is shown as a picture, and a browser
// shows nothing of an SVG that is not whole XML, without saying why. So what
// breaks one is said to whoever drew it.

/** One piece after another: what is beside the drawing, a tag, the words between, or a `<` that begins none of these. */
const PIECE = /(<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^[>]*>)|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([^\s<>/="'&]+)((?:\s+[^\s<>/="']+\s*=\s*(?:"[^<"]*"|'[^<']*'))*)\s*(\/?)>|([^<]+)|(<)/gu;
/** An `&` that stands for nothing XML knows, as in "R&D" or `&nbsp;`. */
const BARE = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/u;

/** The drawing as it can be kept, or what is wrong with it. */
export function drawingFrom(text: string): { svg: string } | { wrong: string } {
  const svg = text.trim();
  const open: string[] = [];
  let root: { at: number; said: string } | null = null;
  const not = (why: string) => ({ wrong: `That is no SVG: ${why}.` });
  for (const { 1: beside, 2: closing, 3: name, 4: said = '', 5: empty, 6: words, 7: stray, index } of svg.matchAll(PIECE)) {
    if (beside !== undefined) continue;
    if (stray) return not(`"${svg.slice(index, index + 40)}" is no tag. In words, write < as &lt;, and give each attribute a value in quotes`);
    if (BARE.test(said || words || '')) return not('write & as &amp;, and other signs as they are or by number');
    if (words?.trim() && !open.length) return not('there are words outside <svg>…</svg>. Give the drawing alone');
    if (name === undefined) continue;
    if (closing) {
      const last = open.pop();
      if (last !== name) return not(`</${name}> closes ${last ? `<${last}>` : 'nothing'}`);
      continue;
    }
    const names = [...said.matchAll(/([^\s=]+)\s*=\s*(?:"[^"]*"|'[^']*')/gu)].map(([, one]) => one);
    if (new Set(names).size < names.length) return not(`<${name}> has an attribute twice`);
    if (!open.length) {
      if (root || name !== 'svg') return not('it has to be one <svg>…</svg>, with all of it inside');
      root = { at: index + '<svg'.length, said };
    }
    if (!empty) open.push(name);
  }
  if (!root) return not('give the drawing itself, from <svg to </svg>');
  if (open.length) return not(`<${open.at(-1)}> is not closed. Was it cut off?`);
  // Without it a browser takes the file for XML of some kind, and shows no picture.
  return { svg: /\sxmlns\s*=/u.test(root.said) ? svg : `${svg.slice(0, root.at)} xmlns="http://www.w3.org/2000/svg"${svg.slice(root.at)}` };
}
