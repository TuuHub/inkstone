// A board, on a canvas that takes the whole window. Things are put down, moved,
// sized, written in and joined by lines here; what draws them is what a reader
// sees them with. AntV X6 does the holding of things.

import { Clipboard, Graph, History, Selection, Snapline, Transform, type Cell, type Edge, type Node as CellNode } from '@antv/x6';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { BOARD_CSS, draw, edgeOf, itemOf, itemsOf, nodeOf, partHtml, redraw, shapes } from '#widgets/board-draw.ts';
import { boardCode, boardFrom, mergeBoards, PARTS, sizeOf, TONES, type Board, type Item, type Node, type Part, type Tone } from '#widgets/board.ts';
import { SANDBOX } from '#widgets/host.ts';
import { Screen, type OnHand } from '../Hand.tsx';
import { isDark } from '../theme.ts';
import { Button, Dialog, Hang, say, sure } from '../ui/ui.tsx';
import { makeWidget } from '../widgets.ts';

/** How near and how far it can be looked at. */
const [FARTHEST, CLOSEST] = [0.1, 4];
/** Room that the bars over it keep free. */
const EDGE = { left: 72, right: 32, top: 68, bottom: 60 };

let serial = 0;
const newId = () => `${Date.now().toString(36)}-${serial += 1}`;

/** What runs in an html thing is a widget of its own, made once for its code. */
const made = new Map<string, Promise<string>>();
function pageOf(code: string): Promise<string> {
  let name = made.get(code);
  if (!name) {
    name = makeWidget(code).then((outcome) => {
      if ('wrong' in outcome) throw Object.assign(new Error(outcome.wrong.message), { name: 'Said' });
      return outcome.made.src.split('/').at(-1)!;
    });
    made.set(code, name);
    name.catch(() => made.delete(code));
  }
  return name;
}
function fill(box: HTMLElement, item: Node): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', SANDBOX);
  frame.title = t('Widget');
  box.append(frame);
  void pageOf(item.code!).then((name) => { frame.src = `/widget/${name}#theme=${isDark() ? 'dark' : 'light'}`; }, (error: Error) => say(error.message, { bad: true }));
}

const names = (): Record<Part, string> => ({
  card: t('Card'), button: t('Button'), tag: t('Tag'), list: t('List'), segments: t('Segments'), switch: t('Switch'), field: t('Field'),
  callout: t('Callout'), stat: t('Stat'), person: t('Person'), text: t('Text'), heading: t('Heading'), frame: t('Frame'),
});
/** The words one is put down with, to be written over. Lines of text stand empty until written. */
function wordsFor(kind: string): string | undefined {
  const name = names()[kind as Part] ?? kind;
  if (kind === 'text' || kind === 'heading') return undefined;
  if (kind === 'list') return `${name}\n1\n2`;
  if (kind === 'segments') return 'A\nB\nC';
  if (kind === 'stat') return `0\n${name}`;
  return name;
}
const tones = (): Record<Tone | 'none', string> => ({ none: t('White'), gray: t('Gray'), blue: t('Blue'), green: t('Green'), yellow: t('Yellow'), orange: t('Orange'), red: t('Red') });

/** Words being written, over the thing they are written in. */
interface Writing { id: string; text: string; x: number; y: number; w: number; h: number; s: number }
/** What is chosen, and where it is on the stage. */
interface Picked { ids: string[]; x: number; top: number; bottom: number; html: Node | null }

export default function Canvas({ on, code, onClose }: { on: OnHand; code: string; onClose: () => void }) {
  const [stage, setStage] = React.useState<HTMLDivElement | null>(null);
  const graph = React.useRef<Graph | null>(null);
  const before = React.useRef('');
  const [picked, setPicked] = React.useState<Picked | null>(null);
  const [writing, setWriting] = React.useState<Writing | null>(null);
  const [can, setCan] = React.useState({ undo: false, redo: false });
  const [zoom, setZoom] = React.useState(1);
  const [busy, setBusy] = React.useState(false);
  /** The code of an html thing as it is typed: of a new one, or of the one with this id. */
  const [coding, setCoding] = React.useState<{ id: string | null; code: string } | null>(null);
  const [inside, setInside] = React.useState<{ item: Node; on: OnHand } | null>(null);
  /** The button the components hang on, while they are shown. */
  const [adding, setAdding] = React.useState<HTMLElement | null>(null);
  /** The components this board brings of its own. */
  const parts = React.useMemo(() => boardFrom(code).parts, [code]);

  const fit = React.useCallback(() => {
    const at = graph.current;
    if (!at || !stage) return;
    const all = at.getCells().length ? at.getCellsBBox(at.getCells())! : { x: 0, y: 0, width: 0, height: 0 };
    const [wide, high] = [stage.clientWidth - EDGE.left - EDGE.right, stage.clientHeight - EDGE.top - EDGE.bottom];
    const s = Math.max(FARTHEST, Math.min(1, wide / Math.max(1, all.width), high / Math.max(1, all.height)));
    at.zoomTo(s);
    at.translate(EDGE.left + (wide - all.width * s) / 2 - all.x * s, EDGE.top + (high - all.height * s) / 2 - all.y * s);
  }, [stage]);

  /** Where what is chosen is now. */
  const look = React.useCallback(() => {
    const at = graph.current;
    if (!at) return;
    const cells = at.getSelectedCells();
    if (!cells.length) return setPicked(null);
    const box = at.localToGraph(at.getCellsBBox(cells)!);
    const [first] = cells;
    const item = cells.length === 1 && first!.isNode() ? first!.getData<Node>() : null;
    setPicked({ ids: cells.map((cell) => cell.id), x: box.x + box.width / 2, top: box.y, bottom: box.y + box.height, html: item?.kind === 'html' ? itemOf(first!) as Node : null });
  }, []);

  const write = React.useCallback((cell: Cell) => {
    const at = graph.current!;
    const item = itemOf(cell);
    if (item.kind === 'html') return setCoding({ id: item.id, code: item.code! });
    const local = cell.isNode() ? cell.getBBox() : at.getCellsBBox([cell])!;
    const box = at.localToGraph(local);
    const s = at.zoom();
    const [w, h] = cell.isNode() ? [box.width, box.height] : [160 * s, 28 * s];
    setWriting({ id: cell.id, text: item.text ?? '', x: box.x + (box.width - w) / 2, y: box.y + (box.height - h) / 2, w, h, s });
  }, []);

  /** One step, to be taken back at once. */
  const step = React.useCallback((work: (at: Graph) => void) => {
    const at = graph.current!;
    at.startBatch('hand');
    work(at);
    at.stopBatch('hand');
    look();
  }, [look]);

  const top = () => Math.max(0, ...graph.current!.getCells().map((cell) => cell.getZIndex() ?? 0)) + 1;

  /** A new thing with its middle at this point of the board. */
  const put = React.useCallback((kind: string, x: number, y: number, rest: Partial<Node> = {}) => {
    const [w, h] = sizeOf(kind, parts);
    const item: Node = { id: newId(), kind, x: Math.round((x - w / 2) / 10) * 10, y: Math.round((y - h / 2) / 10) * 10, w, h, ...rest };
    let cell: CellNode;
    step((at) => { cell = at.addNode(nodeOf(item, top())); });
    graph.current!.resetSelection(cell!);
    return cell!;
  }, [step, parts]);

  const add = (kind: string, rest: Partial<Node> = {}) => {
    const at = graph.current!;
    const middle = at.graphToLocal(stage!.clientWidth / 2, stage!.clientHeight / 2);
    // Not on top of what was put there a moment ago.
    const taken = () => at.getNodes().some((node) => Math.abs(node.getPosition().x + node.getSize().width / 2 - middle.x) < 12 && Math.abs(node.getPosition().y + node.getSize().height / 2 - middle.y) < 12);
    while (taken()) { middle.x += 24; middle.y += 24; }
    const words = kind === 'html' ? undefined : wordsFor(kind);
    const cell = put(kind, middle.x, middle.y, { ...(words ? { text: words } : {}), ...rest });
    if (kind !== 'html') write(cell);
  };

  React.useEffect(() => {
    if (!stage) return;
    shapes({ parts, fill });
    const holder = document.createElement('div');
    stage.append(holder);
    const at: Graph = new Graph({
      container: holder, async: false, autoResize: stage,
      grid: { visible: true, size: 10, type: 'dot', args: { color: 'var(--line)', thickness: 1 } },
      scaling: { min: FARTHEST, max: CLOSEST },
      connecting: {
        snap: { radius: 24 }, allowBlank: true, allowLoop: false, allowNode: true, allowPort: true, highlight: true,
        // Without ends of its own: given ones would win over the things it is pulled between.
        createEdge() {
          const { source: _from, target: _to, ...edge } = edgeOf({ id: newId(), kind: 'line', from: [0, 0], to: [0, 0] }, top());
          return at.createEdge(edge);
        },
      },
    });
    graph.current = at;
    at.use(new Snapline({ enabled: true }));
    at.use(new Selection({ enabled: true, multiple: true, rubberband: true, movable: true, showNodeSelectionBox: true, showEdgeSelectionBox: false, pointerEvents: 'none' }));
    at.use(new Transform({ resizing: { enabled: true, minWidth: 24, minHeight: 24, orthogonal: true }, rotating: false }));
    at.use(new Clipboard({ enabled: true }));
    draw(at, boardFrom(code).items);
    // Only now: what was there at the start is not to be taken back.
    at.use(new History({ enabled: true, beforeAddCommand: (_event, args) => !['tools', 'ports'].includes((args as { key?: string }).key ?? '') }));
    before.current = boardCode({ board: 1, parts, items: itemsOf(at) });
    fit();
    setZoom(at.zoom());

    const moved = () => { setZoom(at.zoom()); setWriting(null); look(); };
    at.on('scale', moved);
    at.on('translate', moved);
    at.on('selection:changed', ({ added, removed }) => {
      // The ends of a line that is held can be taken elsewhere.
      for (const cell of removed) if (cell.isEdge()) cell.removeTools();
      for (const cell of added) if (cell.isEdge()) cell.addTools([{ name: 'source-arrowhead' }, { name: 'target-arrowhead' }]);
      look();
    });
    at.on('history:change', () => { setCan({ undo: at.canUndo(), redo: at.canRedo() }); look(); });
    at.on('node:change:position', look);
    at.on('node:resized', ({ node }) => redraw(node, itemOf(node)));
    // A line goes by right angles only while both of its ends are at things.
    at.on('edge:connected', ({ edge }: { edge: Edge }) => {
      const item = itemOf(edge);
      const { router, connector } = edgeOf(item as Extract<Item, { kind: 'line' }>, 0);
      edge.setData(item, { overwrite: true });
      if (router) { edge.setRouter(router as never); edge.setConnector(connector as never); } else { edge.removeRouter(); edge.removeConnector(); }
    });
    // What lies in a frame goes along with it.
    let carried: CellNode[] = [];
    at.on('node:mousedown', ({ node }) => {
      const room = node.getBBox();
      carried = node.getData<Node>().kind === 'frame' ? at.getNodes().filter((other) => other !== node && room.containsRect(other.getBBox()) && !at.isSelected(other)) : [];
    });
    let was: { x: number; y: number } | null = null;
    at.on('node:move', ({ node }) => { was = node.getPosition(); });
    at.on('node:moving', ({ node }) => {
      const now = node.getPosition();
      if (was) for (const other of carried) other.translate(now.x - was.x, now.y - was.y);
      was = now;
    });
    at.on('cell:dblclick', ({ cell }) => write(cell));
    at.on('blank:dblclick', ({ x, y }) => write(put('text', x, y)));

    // The wheel moves it about; with Control or Command, or two fingers apart, it comes nearer.
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!(event.ctrlKey || event.metaKey)) return void at.translateBy(-event.deltaX, -event.deltaY);
      const from = stage.getBoundingClientRect();
      const [px, py] = [event.clientX - from.left, event.clientY - from.top];
      const local = at.graphToLocal(px, py);
      const s = Math.min(CLOSEST, Math.max(FARTHEST, at.zoom() * Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.004)));
      at.zoomTo(s);
      at.translate(px - local.x * s, py - local.y * s);
    };
    stage.addEventListener('wheel', wheel, { passive: false });
    // Dragging the ground chooses what is in the box drawn; with the space bar or the middle button it moves the board.
    let space = false;
    const key = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || (event.target as Element).closest('textarea, input')) return;
      event.preventDefault();
      space = event.type === 'keydown';
      stage.toggleAttribute('data-pan', space);
    };
    const drag = (event: PointerEvent) => {
      if (!(event.button === 1 || (event.button === 0 && space))) return;
      event.preventDefault();
      event.stopPropagation();
      stage.setPointerCapture(event.pointerId);
      const move = (next: PointerEvent) => at.translateBy(next.movementX, next.movementY);
      const stop = () => { stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerup', stop); };
      stage.addEventListener('pointermove', move);
      stage.addEventListener('pointerup', stop);
    };
    addEventListener('keydown', key);
    addEventListener('keyup', key);
    stage.addEventListener('pointerdown', drag, true);
    const mouse = (event: MouseEvent) => { if (event.button === 1 || space) event.stopPropagation(); };
    stage.addEventListener('mousedown', mouse, true);
    return () => {
      stage.removeEventListener('wheel', wheel);
      stage.removeEventListener('pointerdown', drag, true);
      stage.removeEventListener('mousedown', mouse, true);
      removeEventListener('keydown', key);
      removeEventListener('keyup', key);
      at.dispose();
      holder.remove();
      graph.current = null;
    };
  }, [stage, code, parts, fit, look, put, write]);

  const now = (): Board => ({ board: 1, ...(parts ? { parts } : {}), items: itemsOf(graph.current!) });
  const dirty = () => boardCode(now()) !== before.current;
  const leave = async () => {
    if (!graph.current || !dirty() || await sure(t('Leave without saving?'), t('Leave'))) onClose();
  };
  const save = async () => {
    if (busy || !graph.current) return;
    if (!dirty()) return onClose();
    setBusy(true);
    const mine = now();
    try {
      // Somebody else may have changed it meanwhile: theirs stays where I did nothing.
      await on.save(code, (theirs) => boardCode(theirs === code ? mine : mergeBoards(boardFrom(code), mine, boardFrom(theirs))));
      onClose();
    } catch (error) {
      say(error instanceof Error && error.name === 'Said' ? error.message : t('Failed, try again'), { bad: true });
      setBusy(false);
    }
  };

  const chosen = () => graph.current!.getSelectedCells();
  const remove = () => step((at) => at.removeCells(chosen()));
  const again = () => step((at) => {
    at.copy(chosen(), { deep: true });
    at.resetSelection(at.paste({ offset: 24 }));
  });
  const tone = (next: Tone | 'none') => step(() => {
    for (const cell of chosen()) {
      const { tone: _, ...item } = itemOf(cell);
      redraw(cell, (next === 'none' ? item : { ...item, tone: next }) as Item);
    }
  });
  const written = (text: string) => {
    const at = graph.current!;
    const cell = at.getCellById(writing!.id);
    setWriting(null);
    if (!cell) return;
    const item = itemOf(cell);
    // Words with no words are nothing.
    if ((item.kind === 'text' || item.kind === 'heading') && !text.trim()) return step(() => at.removeCell(cell));
    if (text !== (item.text ?? '')) step(() => redraw(cell, { ...item, text: text.trim() ? text : undefined }));
  };
  const coded = () => {
    const { id, code: next } = coding!;
    setCoding(null);
    if (!next.trim()) return;
    if (!id) return add('html', { code: next });
    const cell = graph.current!.getCellById(id);
    if (cell) step(() => redraw(cell, { ...itemOf(cell), code: next } as Item));
  };
  const goInside = (item: Node) => void pageOf(item.code!).then((name) => setInside({
    item,
    on: {
      name, width: item.w, height: item.h, fills: false,
      save: async (base, change) => {
        const cell = graph.current!.getCellById(item.id);
        if (cell) step(() => redraw(cell, { ...itemOf(cell), code: change(base) } as Item));
      },
    },
  }), (error: Error) => say(error.message, { bad: true }));

  // A bar over the canvas does not take the keys from it: its buttons come and go, and the keys would go with them.
  const stay = (event: React.MouseEvent) => event.preventDefault();

  const onKey = (event: React.KeyboardEvent) => {
    const at = graph.current;
    if (!at || (event.target as Element).closest('textarea, input')) return;
    const key = event.key.toLowerCase();
    const command = event.metaKey || event.ctrlKey;
    const nudge: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (command && key === 's') void save();
    else if (command && key === 'z') { if (event.shiftKey) at.redo(); else at.undo(); }
    else if (command && key === 'y') at.redo();
    else if (command && key === 'a') at.resetSelection(at.getCells());
    else if (command && (key === 'c' || key === 'x')) { at.copy(chosen(), { deep: true }); if (key === 'x') remove(); }
    else if (command && key === 'v') step(() => { if (!at.isClipboardEmpty()) at.resetSelection(at.paste({ offset: 24 })); });
    else if (command && key === 'd') again();
    else if (key === 'delete' || key === 'backspace') remove();
    else if (nudge[key] && chosen().length) step(() => { for (const cell of chosen()) if (cell.isNode()) cell.translate(nudge[key]![0] * (event.shiftKey ? 10 : 1), nudge[key]![1] * (event.shiftKey ? 10 : 1)); });
    else if (key === 'escape' && adding) setAdding(null);
    else if (key === 'escape' && chosen().length) at.cleanSelection();
    else if (key === 'enter' && chosen().length === 1) write(chosen()[0]!);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const near = (by: number) => {
    const at = graph.current!;
    const [px, py] = [stage!.clientWidth / 2, stage!.clientHeight / 2];
    const local = at.graphToLocal(px, py);
    const s = Math.min(CLOSEST, Math.max(FARTHEST, at.zoom() * by));
    at.zoomTo(s);
    at.translate(px - local.x * s, py - local.y * s);
  };
  // Over what is chosen, and under it where there is no room above.
  const bar = picked && stage && !writing ? {
    left: Math.min(stage.clientWidth - 180, Math.max(180, picked.x)),
    top: picked.top > EDGE.top + 56 ? picked.top - 56 : Math.min(stage.clientHeight - 112, picked.bottom + 16),
  } : null;
  return (
    <Dialog label={t('Board')} className="dialog-hand" onClose={() => void leave()}>
      <div className="hand" onKeyDown={onKey}>
        <style>{BOARD_CSS}</style>
        <div className="hand-stage inkboard ink-canvas" ref={setStage} tabIndex={-1} onPointerDown={(event) => { if (!(event.target as Element).closest('textarea')) event.currentTarget.focus({ preventScroll: true }); }} />

        <div className="hand-bar hand-close"><Button icon="close" label={t('Cancel')} onClick={() => void leave()} /></div>
        <div className="hand-bar hand-save"><Button kind="main" disabled={busy} aria-busy={busy || undefined} onClick={() => void save()}>{t('Save')}</Button></div>
        <div className="hand-bar hand-add" onMouseDown={stay}>
          <Button icon="plus" label={t('Add')} aria-expanded={Boolean(adding)} onClick={(event) => setAdding(adding ? null : event.currentTarget)} />
          <hr />
          <Button icon="undo" label={t('Undo')} disabled={!can.undo} onClick={() => graph.current!.undo()} />
          <Button icon="redo" label={t('Redo')} disabled={!can.redo} onClick={() => graph.current!.redo()} />
        </div>
        {bar && (
          <div className="hand-bar hand-pick" style={bar} role="toolbar" aria-label={t('Board')} onMouseDown={stay}>
            {(['none', ...TONES] as const).map((one) => <button key={one} type="button" className={`swatch ink-swatch tone-${one}`} aria-label={tones()[one]} data-tip={tones()[one]} onClick={() => tone(one)} />)}
            {picked!.html && <Button icon="code" label={t('Code')} onClick={() => setCoding({ id: picked!.html!.id, code: picked!.html!.code! })} />}
            {picked!.html && <Button icon="brush" label={t('Change on screen')} onClick={() => goInside(picked!.html!)} />}
            <Button icon="copy" label={t('Duplicate')} onClick={again} />
            <Button icon="up" label={t('Bring to front')} onClick={() => step(() => { for (const cell of chosen()) cell.setZIndex(top()); })} />
            <Button icon="trash" label={t('Delete')} onClick={remove} />
          </div>
        )}
        {writing && (
          <textarea
            className="ink-writing"
            // The key: writing in another one starts over.
            key={writing.id}
            aria-label={t('Text@hand')}
            defaultValue={writing.text}
            ref={(field) => { if (field && !field.dataset.begun) { field.dataset.begun = 'true'; requestAnimationFrame(() => { field.focus(); field.select(); }); } }}
            style={{ left: writing.x, top: writing.y, width: writing.w, height: writing.h, fontSize: 14 * writing.s, lineHeight: `${20 * writing.s}px` }}
            onBlur={(event) => written(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) { event.preventDefault(); stage!.focus({ preventScroll: true }); }
            }}
          />
        )}
        <div className="hand-bar hand-zoom">
          <Button aria-label={t('Smaller')} onClick={() => near(0.8)}>−</Button>
          <Button aria-label={t('Fit the window')} data-tip={t('Fit the window')} onClick={fit}>{Math.round(zoom * 100)}%</Button>
          <Button aria-label={t('Larger')} onClick={() => near(1.25)}>+</Button>
        </div>
      </div>
      {adding && (
        // Each as it will be, which says what it is better than a name would.
        <Hang anchor={adding} placement="right-start" label={t('Add')} className="ink-shelf" onClose={() => setAdding(null)}>
          <div className="inkboard">
            {[...PARTS, ...Object.keys(parts ?? {}), 'html'].map((kind) => {
              const name = kind === 'html' ? 'HTML' : names()[kind as Part] ?? kind;
              return (
                <div key={kind} className="ink-shelf-one">
                  {kind === 'html'
                    ? <span className="ink-shelf-code">{'</>'} HTML</span>
                    : <div inert dangerouslySetInnerHTML={{ __html: partHtml({ kind, text: wordsFor(kind) ?? name }, parts) }} />}
                  <button type="button" aria-label={name} data-tip={name} onClick={() => { setAdding(null); if (kind === 'html') setCoding({ id: null, code: '' }); else add(kind); }} />
                </div>
              );
            })}
          </div>
        </Hang>
      )}
      {coding && (
        <Dialog label={t('Code')} onClose={() => setCoding(null)}>
          <div className="wish">
            <textarea className="area ed-make-code" rows={12} aria-label={t('Code')} spellCheck={false} autoCapitalize="off" value={coding.code} onChange={(event) => setCoding({ ...coding, code: event.target.value })} />
            <div>
              <Button onClick={() => setCoding(null)}>{t('Cancel')}</Button>
              <Button kind="main" disabled={!coding.code.trim()} onClick={coded}>{coding.id ? t('Update') : t('Insert')}</Button>
            </div>
          </div>
        </Dialog>
      )}
      {inside && <Screen on={inside.on} code={inside.item.code!} onClose={() => setInside(null)} />}
    </Dialog>
  );
}
