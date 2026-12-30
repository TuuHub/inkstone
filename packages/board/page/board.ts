// A board, drawn here: where nobody has drawn it before (drawn.ts), and where it
// is held against how it was. Nothing on it can be moved here. How it is looked
// at is in view.ts. In a browser that only looks how tall it is, what was drawn
// is handed out, for every reader after.

import { Graph } from '@antv/x6';

// By its file: the library gives no name for it.
import AVOID from '../../../node_modules/libavoid-js/dist/libavoid.wasm' with { type: 'dataurl' };
import { boardChanges, wordChanges } from '../src/changes.ts';
import { around, BOARD_CSS, draw, letters, shapes } from '../src/draw.ts';
import { boardFrom, type Board, type Item, type Node } from '../src/board.ts';
import { CHINESE } from '../src/room.ts';
import { loadWays } from '../src/ways.ts';
import { drawingOf } from './drawing.ts';
import { chinese, dress, frames, large, look, measuring, run, tell, type View } from './view.ts';

/** How long what is held waits for its letters. */
const PATIENCE = 4000;
// Said before the page has loaded: this one says itself when it has drawn, and one that
// only measures is not asked how tall it is before that (widgets/src/frame.ts).
let drawn = () => {};
(window as unknown as { __draws?: Promise<void> }).__draws = new Promise((done) => { drawn = done; });

const { __board: board, __pages: pages = {} } = window as unknown as { __board: Board; __pages?: Record<string, string> };
const MARK_CSS = [
  // What is not as it was, while somebody looks at what was changed: outlines and words over the board, as large however small it is shown.
  // Over the board and no larger than it: brought nearer, what is said goes with it.
  '.ink-over{position:absolute;inset:0;overflow:hidden;pointer-events:none}',
  '.ink-differs{position:absolute;pointer-events:none;border:2px solid var(--mark);border-radius:var(--radius-s)}',
  '[data-change=added]{--mark:var(--added)}[data-change=changed]{--mark:var(--yellow)}[data-change=removed]{--mark:var(--danger)}',
  '.ink-differs:is([data-change=removed],.ink-before){border-style:dashed}.ink-before{border-width:1px}',
  '.ink-words-was{position:absolute;display:flex;flex-direction:column;align-items:flex-start;padding:0 var(--space-1);border:var(--hair) solid var(--mark);border-radius:var(--radius-xs);background:var(--raise);font:var(--font-note);line-height:16px}',
  '.ink-words-was>*{max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}',
  '.ink-words-was del{color:var(--ink-3);text-decoration:line-through}',
  '.ink-words-was ins{color:var(--ink);background:var(--added-soft);text-decoration:none}',
  '.inkboard [data-gone]{opacity:.45;text-decoration:line-through}',
  '.inkboard .ink-line[data-change]{stroke:var(--mark);stroke-width:2.5}.inkboard .ink-line[data-change=removed]{stroke-dasharray:6 4}',
].join('\n');

dress(BOARD_CSS, MARK_CSS);
const box = document.querySelector<HTMLElement>('.inkboard')!;

const fill = (place: HTMLElement, item: Node) => {
  if (Object.hasOwn(pages, item.id)) return run(place, pages[item.id]!, item.text ?? '');
  // One that is not there any more has no page here: what it was called is all that can be said of it.
  const name = document.createElement('p');
  name.className = 'ink-text';
  name.textContent = item.text ?? '';
  place.append(name);
};
shapes({ parts: board.parts, fill });
// What the page around says before the board is drawn, which waits for the letters, is kept until then.
let asked: unknown;
addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; held?: unknown } | null>) => {
  if (source === parent && data?.type === 'inkstone-widget' && data.held !== undefined) asked = data.held;
});

const canvas = document.createElement('div');
box.append(canvas);
const graph = new Graph({ container: canvas, async: false, interacting: false, preventDefaultBlankAction: false, preventDefaultMouseDown: false, preventDefaultContextMenu: false });
/** The letters of these words, with the sheet of the Chinese ones first. */
const lettersOf = async (written: string) => { await chinese(written); await letters(written); };
/** Every word that is drawn of a board: those of its things, and those that stand in the parts they are of. */
const wordsOf = ({ items, parts }: Board) => items.map(({ kind, text = '' }) => `${text}${parts?.[kind]?.html ?? ''}`).join('');
/**
 * Waits for the letters, but not for ever: what is measured only to be kept waits
 * until they are there, and is given up on by the page around. Gives what is still
 * to be waited for, to draw again once it is there, or nothing. Held in an object:
 * a promise given by itself would be waited for.
 */
const soon = async (written: string): Promise<{ come: Promise<void> } | null> => {
  const come = lettersOf(written);
  if (measuring) { await come; return null; }
  return await Promise.race([come.then(() => null), new Promise<{ come: Promise<void> }>((done) => { setTimeout(() => done({ come }), PATIENCE); })]);
};
void (async () => {
  // The words are measured to be broken into lines, so the letters have to be here first.
  const late = await soon(wordsOf(board));
  // What finds the ways of the lines, out of the page itself. Without it they go as X6 finds them.
  // To Bun's types a .wasm is a module; here it is its bytes in words.
  const engine = AVOID as unknown as string;
  await loadWays(Uint8Array.from(atob(engine.slice(engine.indexOf(',') + 1)), (letter) => letter.charCodeAt(0))).catch((error: unknown) => console.warn(error));
  /** What is drawn: what is on the board, and under it what is not any more. */
  let { items, parts } = board;
  /** The board as it was, while what was changed since is looked at. */
  let earlier: Board | null = null;
  const over = document.createElement('div');
  over.className = 'ink-over';
  box.append(over);

  /** Says on the picture what of it is not as it was. */
  function mark(view: View) {
    over.replaceChildren();
    /** Brought nearer than where all of it is in sight. */
    const near = view.s > view.all * 1.001;
    if (!near) box.style.paddingBottom = '';
    if (!earlier) return;
    const changes = boardChanges(earlier, board);
    const now = new Map(board.items.map((item) => [item.id, item]));
    const lies = (cell: string) => graph.localToGraph(graph.getCellById(cell).getBBox());
    let low = 0;
    /** Where words stand already, so that none lies over another. */
    const said: DOMRect[] = [];
    const outline = (change: string, at: { x: number; y: number; width: number; height: number }, id: string, before = false) => {
      const one = document.createElement('div');
      one.className = before ? 'ink-differs ink-before' : 'ink-differs';
      Object.assign(one.dataset, { change, id });
      Object.assign(one.style, { left: `${at.x - 2}px`, top: `${at.y - 2}px`, width: `${at.width}px`, height: `${at.height}px` });
      over.append(one);
    };
    const words = (change: string, x: number, y: number, wide: number, id: string, { gone, come }: { gone: string[]; come: string[] }) => {
      if (!gone.length && !come.length) return;
      const list = document.createElement('div');
      list.className = 'ink-words-was';
      Object.assign(list.dataset, { change, id });
      for (const [tag, lines] of [['del', gone], ['ins', come]] as const) {
        for (const line of lines) {
          const one = document.createElement(tag);
          one.textContent = line;
          list.append(one);
        }
      }
      const width = Math.min(innerWidth, Math.max(wide, 180));
      Object.assign(list.style, { maxWidth: `${width}px`, top: `${y}px` });
      over.append(list);
      // Nearer, it stays by its thing, also where that is out of sight.
      list.style.left = `${near ? x : Math.max(0, Math.min(x, innerWidth - list.offsetWidth))}px`;
      let at = list.getBoundingClientRect();
      // One after another down the page, past those it would lie on.
      for (let under = said.find((other) => other.left < at.right && other.right > at.left && other.top < at.bottom && other.bottom > at.top); under; under = said.find((other) => other.left < at.right && other.right > at.left && other.top < at.bottom && other.bottom > at.top)) {
        list.style.top = `${parseFloat(list.style.top) + under.bottom - at.top + 1}px`;
        at = list.getBoundingClientRect();
      }
      said.push(at);
      low = Math.max(low, parseFloat(list.style.top) + list.offsetHeight);
    };
    const one = (change: 'added' | 'changed' | 'removed', item: Item, was?: Item) => {
      const cell = graph.getCellById(item.id);
      const view = cell && graph.findViewByCell(cell);
      if (!view) return;
      // Of a thing that is gone, its words stand on it, unless something else now lies over them.
      const changed = was ? wordChanges(was.text, item.text) : null;
      if (cell.isEdge()) {
        cell.attr('line/data-change', change);
        const middle = graph.localToGraph((view as unknown as { getPointAtRatio: (ratio: number) => { x: number; y: number } }).getPointAtRatio(0.5));
        const said = changed ?? (change === 'removed' && item.text ? { gone: [item.text], come: [] } : null);
        if (said) words(change, middle.x, middle.y + 8, 180, item.id, said);
        return;
      }
      const at = lies(item.id);
      outline(change, at, item.id);
      if (change === 'removed') {
        view.container.setAttribute('data-gone', '');
        const covered = board.items.some((other) => other.kind !== 'line' && other.kind !== 'frame' && graph.getCellById(other.id).getBBox().isIntersectWithRect(cell.getBBox()));
        if (covered) words(change, at.x, at.y + at.height, at.width, item.id, wordChanges(item.text));
        return;
      }
      if (!was || was.kind === 'line') return;
      const [before, after] = [was as Node, item as Node];
      if (Math.abs(before.x - after.x) >= 1 || Math.abs(before.y - after.y) >= 1) {
        const from = graph.localToGraph({ x: before.x, y: before.y });
        outline(change, { x: from.x, y: from.y, width: before.w * graph.zoom(), height: before.h * graph.zoom() }, item.id, true);
      }
      words(change, at.x, at.y + at.height, at.width, item.id, changed!);
    };
    for (const item of changes.removed) one('removed', item);
    for (const id of changes.added) one('added', now.get(id)!);
    for (const was of changes.changed) one('changed', now.get(was.id)!, was);
    // Nearer, or with the window to itself, the frame keeps the height it has.
    if (near || large) return;
    const spare = Math.ceil(low - graph.container.clientHeight);
    if (spare > 0) box.style.paddingBottom = `${spare}px`;
    // Said outright: the page around may have given its frame another height since this one last grew, and nothing here tells it then.
    parent.postMessage({ type: 'inkstone-widget', is: 'size', height: Math.ceil(document.body.getBoundingClientRect().height), active: true }, '*');
  }

  /** How far what is drawn reaches. */
  let all = { x: 0, y: 0, width: 0, height: 0 };
  function measure() {
    // Where the things are, and also where the lines go around them and their words stand.
    const [things, drawn] = [around(items, parts), graph.getContentArea({ useCellGeometry: false })];
    const [left, top] = [Math.min(things.x, drawn.x), Math.min(things.y, drawn.y)];
    // With the window to itself nothing grows for what is said under the lowest, so room is left for it.
    const under = earlier && large ? 48 : 0;
    all = { x: left, y: top, width: Math.max(things.x + things.width, drawn.x + drawn.width) - left, height: Math.max(things.y + things.height, drawn.y + drawn.height) - top + under };
  }
  // What is said of a change goes where its thing goes.
  const { fit, ready } = look(box, { all: () => all, size: (width, height) => { graph.resize(width, height); }, put: (s, x, y) => { graph.zoomTo(s); graph.translate(x, y); } }, mark);

  function show() {
    const removed = earlier ? boardChanges(earlier, board).removed : [];
    const known = { ...earlier?.parts, ...board.parts };
    // What went is drawn by what it was a part of then, also where that has been written anew for those that are there.
    const gone = removed.map((item): Item => {
      const then = earlier?.parts?.[item.kind];
      if (!then || then.html === known[item.kind]!.html) return item;
      // No part of anybody's own has a blank in its name.
      const kind = `${item.kind} then`;
      known[kind] = then;
      return { ...item, kind } as Item;
    });
    items = [...gone, ...board.items];
    parts = known;
    frames.clear();
    shapes({ parts, fill });
    draw(graph, items);
    measure();
    fit();
  }
  show();
  // Drawing again measures anew.
  void late?.come.then(show);
  // The page around asks what is not as it was in an earlier one, or takes that back.
  let asks = 0;
  const ask = async (code: unknown) => {
    const turn = (asks += 1);
    let next: Board | null;
    try { next = typeof code === 'string' ? boardFrom(code) : null; } catch { next = null; }
    // What went is drawn too, and measured: its letters have to be here first, as for the first drawing, but not for ever.
    const written = next ? wordsOf(next) : '';
    const slow = CHINESE.test(written) ? await soon(written) : null;
    // What was asked meanwhile holds.
    if (turn !== asks) return;
    earlier = next;
    show();
    void slow?.come.then(() => { if (turn === asks) show(); });
  };
  addEventListener('message', ({ source, data }: MessageEvent<{ type?: string; held?: unknown } | null>) => {
    if (source === parent && data?.type === 'inkstone-widget' && data.held !== undefined) void ask(data.held);
  });
  // It may have been said before the letters had come.
  if (asked !== undefined) await ask(asked);
  // Now it is there to be seen, with what is marked on it.
  if (measuring) tell('drawing', { drawing: drawingOf(canvas, all) });
  else tell('drawn', { board: true });
  ready();
  drawn();
})();
