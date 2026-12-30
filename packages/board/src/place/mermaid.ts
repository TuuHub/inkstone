// A flowchart written as mermaid, as the items of a board: its nodes under the
// ids it gives them, so that they can be changed later, its subgraphs as frames
// and its links as lines. What a board has nothing for is said, never dropped
// without a word. Read by mermaid's own parser; place.ts puts it all
// somewhere.

import { detectFlowchart, parseFlowchart } from '@mermaid-js/diagram-flowchart/language';

import { BoardError, WORDS, type Board, type Line, type Part } from '../board.ts';
import type { Dir } from './layout.ts';

export interface Flowchart {
  /** As a change to a board has them. `in`: the frame each is in. */
  items: Record<string, unknown>[];
  dir: Dir;
  /** What is said of a frame's direction, and links that are not drawn but count for the layout. */
  dirs: Map<string, Dir>;
  hidden: { from: string; to: string }[];
  /** How many ranks apart each line asks its ends to be, by its id. */
  lengths: Map<string, number>;
  notes: string[];
}

/** The kind each shape of mermaid's is drawn as, by every name it goes by, and how round its corners are. */
const KINDS: [Part, string, number?][] = [
  ['box', 'square rect proc process rectangle squareRect fr-rect subprocess subproc framed-rectangle subroutine'],
  ['box', 'round rounded event roundedRect state', 16],
  ['box', 'stadium terminal pill', 48],
  ['oval', 'circle circ ellipse doublecircle dbl-circ double-circle'],
  ['diamond', 'diamond diam decision question'],
  ['hexagon', 'hexagon hex prepare'],
  ['cylinder', 'cylinder cyl db database'],
  ['parallelogram', 'lean_right lean_left lean-r lean-right in-out lean-l lean-left out-in'],
  ['document', 'doc document'],
  ['note', 'note brace comment brace-l brace-r braces'],
  ['text', 'text'],
];
const KIND = new Map(KINDS.flatMap(([kind, names, radius]) => names.split(' ').map((name) => [name, { kind, radius }] as const)));
const DIRS: Record<string, Dir> = { TB: 'TB', TD: 'TB', BT: 'BT', LR: 'LR', RL: 'RL' };

/** As long as a flowchart can be. A thousand nodes take about half of it, and what is much longer holds up the server only to be refused. */
const LONGEST_SOURCE = 60_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** The letter of that number, or the sign for one that there is none of. */
const letter = (at: number): string => String.fromCodePoint(at > 0 && at <= 0x10ffff && (at < 0xd800 || at > 0xdfff) ? at : 0xfffd);

/** A label as the words of a thing: its line breaks kept, and what only styles it gone. */
function words(label: string, type: string, styled: () => void): string {
  // Before it is looked through for marks, which takes long for one of no end.
  if (label.length > WORDS) throw new BoardError(`mermaid: a label is longer than ${WORDS} characters`);
  let out = label.replace(/<br\s*\/?>|\\n/giu, '\n');
  // Until there is none: taking one out can leave another where it stood.
  let untagged = out;
  for (let was = ''; was !== untagged;) { was = untagged; untagged = was.replace(/<\/?[a-z][^<>]*>/giu, ''); }
  const bare = untagged.replace(/\bfa[bsrl]?:fa-[\w-]+\s*/gu, '');
  if (bare !== out) styled();
  out = bare;
  if (type === 'markdown') {
    const plain = out.replace(/(\*\*|__|[*_`])(?=\S)(.+?)(?<=\S)\1/gu, '$2');
    if (plain !== out) styled();
    out = plain;
  }
  return out.replace(/&(#x?[\da-f]+|\w+);/giu, (whole, name: string) => (name[0] === '#'
    ? letter(Number(name[1]?.toLowerCase() === 'x' ? `0x${name.slice(2)}` : name.slice(1)))
    : ENTITIES[name.toLowerCase()] ?? whole)).split('\n').map((line) => line.trim()).join('\n').trim();
}

const named = (ids: string[]) => `${ids.slice(0, 5).map((id) => `"${id}"`).join(', ')}${ids.length > 5 ? ` and ${ids.length - 5} more` : ''}`;

/** The flowchart in `source`, beside the board `before` where there is one. Refused with what the parser says. */
export function flowchart(source: string, before: Board | null): Flowchart {
  const text = source.trim().replace(/^```(?:mermaid)?[^\n]*\n/u, '').replace(/\n```$/u, '');
  if (text.length > LONGEST_SOURCE) throw new BoardError(`mermaid: at most ${LONGEST_SOURCE} characters. Draw it as several boards`);
  const { model, diagnostics } = parseFlowchart(text, { maxNodes: 1000, maxEdges: 2000, maxDepth: 8 });
  const lineOf = (at: number) => text.slice(0, at).split('\n').length;
  const wrong = diagnostics.find(({ severity }) => severity === 'error');
  if (wrong) throw new BoardError(`mermaid, line ${lineOf(wrong.range.start)}: ${wrong.message.replace(/\.$/u, '')}`);
  const type = detectFlowchart(text);
  if (type !== 'flowchart-v2' && type !== 'flowchart-elk') throw new BoardError('mermaid: only a flowchart is drawn. Begin it with "flowchart TD" or "flowchart LR"');

  const notes = diagnostics.map(({ message, range }) => `mermaid, line ${lineOf(range.start)}: ${message}`);
  const dropped = new Set<string>();
  const there = new Map((before?.items ?? []).map((item) => [item.id, item]));
  const frames = new Set(model.subgraphs.map(({ id }) => id));
  const dirs = new Map<string, Dir>();
  const rename = new Map<string, string>();
  const parent = new Map<string, string>();

  // A subgraph that was given no id is numbered by the parser: the frame of that name is meant, or else a new one.
  const taken = new Set([...there.keys(), ...model.vertices.map(({ id }) => id), ...frames]);
  const unnamed = (id: string) => /^subGraph\d+$/u.test(id) && !text.includes(id);
  /** The frames there that are spoken for: by an id of this flowchart, or by one that keeps its number. */
  const met = new Set<string>([...model.vertices.map(({ id }) => id), ...model.subgraphs.map(({ id }) => id).filter((id) => !unnamed(id))]);
  for (const { id, title, labelType } of model.subgraphs) {
    if (!unnamed(id)) continue;
    const said = words(title, labelType, () => undefined);
    const old = before?.items.find((item) => item.kind === 'frame' && (item.text ?? '') === said && !met.has(item.id))?.id;
    if (old) met.add(old);
    let next = old ?? id;
    for (let at = 0; !old && there.has(next); at += 1) next = taken.has(`subGraph${at}`) ? next : `subGraph${at}`;
    taken.add(next);
    if (next !== id) rename.set(id, next);
  }
  const meant = (id: string) => rename.get(id) ?? id;

  const long = [...model.vertices, ...model.subgraphs].find(({ id }) => id.length > 80)?.id;
  if (long) throw new BoardError(`mermaid: the id "${long.slice(0, 40)}…" is longer than 80 characters. Give it a short one, as in a["…"]`);

  const items: Record<string, unknown>[] = [];
  for (const sub of model.subgraphs) {
    const id = meant(sub.id);
    for (const member of sub.nodes) if (!parent.has(meant(member))) parent.set(meant(member), id);
    const dir = DIRS[sub.dir ?? ''];
    if (dir) dirs.set(id, dir);
    items.push({ id, kind: 'frame', text: words(sub.title, sub.labelType, () => dropped.add('formatting in labels')) });
  }

  const boxes: string[] = [];
  for (const vertex of model.vertices) {
    if (frames.has(vertex.id)) continue;
    const { id, type: shape, styles, classes, labelType } = vertex;
    if (styles.length) dropped.add('style');
    if (classes.some((one) => one !== 'clickable')) dropped.add('class');
    if (vertex.img) dropped.add('images');
    if (vertex.icon) dropped.add('icons');
    const drawn = shape ? KIND.get(shape) : undefined;
    if (shape && !drawn) boxes.push(id);
    const label = words(vertex.text, labelType, () => dropped.add('formatting in labels'));
    // One that is on the board already and only named here stays as it is.
    const bare = !shape && vertex.text === id;
    const known = there.has(id);
    if (known && bare) { items.push({ id }); continue; }
    items.push({ id, ...(known && !shape ? {} : { kind: drawn?.kind ?? 'box', ...(drawn?.radius ? { radius: drawn.radius } : known ? { radius: null } : {}) }), text: label || id });
  }
  if (boxes.length) notes.push(`Boxes stand for ${named(boxes)}: the board has no such shape.`);
  for (const item of items) { const frame = parent.get(item.id as string); if (frame) item.in = frame; }

  // A box or a frame may come by the id a line has: that line goes, and is drawn under another.
  const ids = new Set(items.map((item) => item.id as string));
  items.unshift(...[...ids].filter((id) => there.get(id)?.kind === 'line').map((id) => ({ id, gone: true })));

  // Lines that are there between the same two are the ones meant.
  const old = (before?.items ?? []).filter((item): item is Line => item.kind === 'line');
  const used = new Set<string>([...there.keys(), ...items.map((item) => item.id as string)]);
  const reused = new Set<string>();
  const hidden: { from: string; to: string }[] = [];
  const lengths = new Map<string, number>();
  const plainLinks: string[] = [];
  const headed: string[] = [];
  for (const edge of model.edges) {
    const [from, to] = [meant(edge.start), meant(edge.end)];
    if (edge.stroke === 'invisible') { hidden.push({ from, to }); continue; }
    if (edge.style?.length) dropped.add('linkStyle');
    if (edge.stroke === 'dotted' || edge.stroke === 'thick') plainLinks.push(`${from}→${to}`);
    if (/^double_|cross$|circle$/u.test(edge.type)) headed.push(`${from}→${to}`);
    const same = old.find((line) => line.from === from && line.to === to && !reused.has(line.id) && !ids.has(line.id));
    let id = same?.id ?? '';
    if (!same) {
      const base = `${from}-${to}`.length > 70 ? `line${lengths.size + 1}` : `${from}-${to}`;
      id = base;
      for (let at = 2; used.has(id); at += 1) id = `${base}-${at}`;
    }
    reused.add(id);
    used.add(id);
    if ((edge.length ?? 1) > 1) lengths.set(id, edge.length!);
    const label = words(edge.text, edge.labelType, () => dropped.add('formatting in labels'));
    const open = edge.type === 'arrow_open';
    items.push({ id, kind: 'line', from, to, ...(label ? { text: label } : {}), ...(open ? { head: false } : same?.head === false ? { head: true } : {}) });
  }
  if (plainLinks.length) notes.push(`Drawn as plain lines, the board has no dotted or thick ones: ${named(plainLinks)}.`);
  if (headed.length) notes.push(`Drawn with one arrow head at the end, the board has no other: ${named(headed)}.`);

  if (model.classes.length) dropped.add('classDef');
  if (model.defaultStyle || model.defaultInterpolate) dropped.add('linkStyle');
  if (model.links.length || model.callbacks.length || model.tooltips.length) dropped.add('click');
  if (model.title) dropped.add('the title');
  if (model.accTitle || model.accDescr) dropped.add('accTitle and accDescr');
  if (/%%\{/u.test(text)) dropped.add('%%{…}%% directives');
  if (dropped.size) notes.push(`Not drawn from the mermaid, the board has nothing for it: ${[...dropped].join(', ')}.`);

  return { items, dir: DIRS[model.direction] ?? 'TB', dirs, hidden, lengths, notes };
}
