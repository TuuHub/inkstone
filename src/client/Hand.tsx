// A widget, changed by hand: a board on a canvas, and anything else where it
// is, moved, sized, written in, coloured. It opens over the whole page and
// belongs to no text, so that what is written there meanwhile takes nothing from
// it. What is saved is a widget of its own.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { isBody } from '#core/shared/model.ts';
import { widgetName } from '#core/shared/text/widgets.ts';
import { t } from '#core/shared/words.ts';
import { boardCode, isBoard } from '#widgets/board.ts';
import { asChanges, changesIn, mergeChanges, SANDBOX, withChanges, type Changes } from '#widgets/host.ts';
import { api } from './api.ts';
import { insertBlock } from './editor/blocks.ts';
import { openText } from './editor/here.ts';
import { widgetPlace, widgets } from './editor/widget-place.ts';
import { isDark } from './theme.ts';
import { Button, Colour, Dialog, Pop, say, sure } from './ui/ui.tsx';
import { makeWidget } from './widgets.ts';

export interface OnHand {
  name: string;
  /** How large it stands in the text. `fills`: it takes what it is given. */
  width: number;
  height: number;
  fills: boolean;
  /** The shared text it stands in, or null where what it stands in is this browser's alone. */
  body: string | null;
  /** Puts other code where the widget stands. `change` makes it out of what stands there by then, which is `base` unless somebody was quicker. */
  save: (base: string, change: (theirs: string) => string) => Promise<void>;
}

let now: OnHand | null = null;
const listeners = new Set<() => void>();
function show(next: OnHand | null): void {
  now = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

// --- Out of the text, and back into it ------------------------------------------------------

/** What is to be said to whoever is there. */
const told = (message: string) => Object.assign(new Error(message), { name: 'Said' });

/** Puts an empty board where one is writing, and opens it. */
export async function newBoard(editor: Editor): Promise<void> {
  // Its own from the start: two empty ones are still two.
  const outcome = await makeWidget(boardCode({ board: 1, id: crypto.randomUUID(), items: [] })).catch(() => null);
  if (!outcome) { say(t('Failed, try again'), { bad: true }); return; }
  if ('wrong' in outcome) { say(outcome.wrong.message, { bad: true }); return; }
  if (editor.isDestroyed) return;
  const at = editor.state.selection.from;
  editor.commands.command(insertBlock(editor.schema.nodes.widget!.create({ src: outcome.made.src, title: t('Board') })));
  // By its name: it goes after the block one writes in, and another widget may be nearer.
  const place = widgets(editor, at).find((one) => one.name === widgetName(outcome.made.src))!;
  changeByHand(editor, place.pos, place.name, { width: 720, height: 240, fills: false });
}

/** Opens the widget that stands in the text at `at`. */
export function changeByHand(from: Editor, at: number, name: string, size: Pick<OnHand, 'width' | 'height' | 'fills'>): void {
  const here = openText();
  const body = here?.editor === from ? here.body : null;
  /** The text as it is open now, which need not be the editor it was opened from. */
  const text = (): Editor => {
    const open = openText();
    const editor = body && open?.body === body ? open.editor : from;
    if (editor.isDestroyed || !editor.isEditable) throw told(t('This text can no longer be written in'));
    return editor;
  };
  const find = widgetPlace(text, at);
  const title = String(text().state.doc.nodeAt(at)?.attrs.title ?? '');
  /** What it was made into here last, as a board that is being worked on is made again and again. */
  let own = name;
  show({
    name,
    ...size,
    body: body && isBody(body) ? body : null,
    save: async (code, change) => {
      for (;;) {
        const found = find(own);
        const was = found?.name ?? own;
        const base = was === own ? code : await api.widgetCode(was);
        const outcome = await makeWidget(change(base), found?.title ?? title);
        if ('wrong' in outcome) throw told(outcome.wrong.message);
        const editor = text();
        const { doc, tr } = editor.state;
        const place = find(own);
        // Changed again while this one was being made.
        if (place && place.name !== was) continue;
        if (place) {
          editor.view.dispatch(tr.setNodeMarkup(place.pos, undefined, { ...doc.nodeAt(place.pos)!.attrs, src: outcome.made.src }));
          if (was !== own) say(t('It was changed meanwhile. Your changes are on the new one'));
        } else {
          // Somebody took it out. What was done to it is not lost.
          const near = doc.resolve(Math.min(at, doc.content.size));
          editor.view.dispatch(tr.insert(near.depth ? near.after(1) : near.pos, editor.schema.nodes.widget!.create({ src: outcome.made.src, title: outcome.made.title })));
          say(t('It was removed meanwhile, so yours was put back'));
        }
        own = widgetName(outcome.made.src)!;
        return;
      }
    },
  });
}

// --- The screen it is changed on -------------------------------------------------------------

const TALK = 'inkstone-hand';
/** Room that the bars over the drawing keep free of it. */
const EDGE = { left: 72, right: 24, top: 68, bottom: 24 };
const CLOSEST = 4;
/** Soft ones to fill with, strong ones to write in. */
const FILLS = ['#ffffff', '#f1efe8', '#e6f1fb', '#eaf3de', '#faeeda', '#fcebeb', '#eeedfe', '#2c2c2a'];
const INKS = ['#1f1e1d', '#888780', '#ffffff', '#185fa5', '#3b6d11', '#ba7517', '#a32d2d', '#534ab7'];

interface Box { x: number; y: number; w: number; h: number }
/** `stuck`: something was typed that has nothing to be written in, and is in no change yet. */
interface State { changes: Changes; lost: number; stuck?: boolean; picked: Box | null; undo: number; redo: number }
type Said = { type?: string; is?: 'ready' | 'state' | 'save' | 'held' | 'pan' | 'wheel' | 'size'; width?: number; height?: number; on?: boolean; dx?: number; dy?: number; zoom?: boolean; x?: number; y?: number } & Partial<Omit<State, 'picked'>> & { picked?: Box | null };
/** How large the drawing is shown, and where its corner is. */
interface View { s: number; x: number; y: number }

/** A button and the colours it gives: a few at hand, and any other. */
function Paint({ icon, label, colours, onPick }: { icon: 'brush' | 'highlighter'; label: string; colours: string[]; onPick: (hex: string) => void }) {
  const [own, setOwn] = React.useState('#3b82f6');
  return (
    <Pop label={label} placement="bottom" button={(props) => <Button {...props} icon={icon} label={label} />}>
      {(close) => (
        <div className="swatches hand-colours">
          {colours.map((colour) => <button key={colour} type="button" className="swatch" aria-label={colour} style={{ background: colour }} onClick={() => { onPick(colour); close(); }} />)}
          <Pop label={t('Custom')} placement="bottom-end" button={(props) => <button type="button" className="swatch swatch-own" data-tip={t('Custom')} aria-label={t('Custom')} {...props} />}>
            {() => <Colour value={own} onChange={(next) => { setOwn(next); onPick(next); }} />}
          </Pop>
        </div>
      )}
    </Pop>
  );
}

const fitted = (room: { w: number; h: number }, width: number, height: number): View => {
  const [wide, high] = [room.w - EDGE.left - EDGE.right, room.h - EDGE.top - EDGE.bottom];
  const s = Math.max(0.05, Math.min(2, wide / width, high / height));
  return { s, x: EDGE.left + (wide - width * s) / 2, y: EDGE.top + (high - height * s) / 2 };
};
const zoomed = (view: View, by: number, x: number, y: number): View => {
  const s = Math.min(CLOSEST, Math.max(0.05, view.s * by));
  return { s, x: x - ((x - view.x) * s) / view.s, y: y - ((y - view.y) * s) / view.s };
};

export function Screen({ on, code, onClose }: { on: OnHand; code: string; onClose: () => void }) {
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [stage, setStage] = React.useState<HTMLDivElement | null>(null);
  const [source] = React.useState(() => {
    const changes = changesIn(code);
    // As wide as it was when it was last changed, where it was.
    return { code, wide: changes?.width ?? on.width, before: JSON.stringify(changes?.list ?? []) };
  });
  const [width, setWidth] = React.useState(source.wide);
  const [tall, setTall] = React.useState(() => Math.round(on.fills ? source.wide * 9 / 16 : on.height * (source.wide / on.width)));
  const [room, setRoom] = React.useState<{ w: number; h: number } | null>(null);
  /** Nothing until somebody moves it: then it is as large as fits. */
  const [moved, setMoved] = React.useState<View | null>(null);
  const [state, setState] = React.useState<State | null>(null);
  /** As the frame said it last, which a key to save may follow before this has drawn. */
  const said = React.useRef<State | null>(null);
  const [holding, setHolding] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const view = moved ?? (room ? fitted(room, width, tall) : { s: 1, x: 0, y: 0 });
  const now = React.useRef(view);
  now.current = view;

  const send = React.useCallback((what: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ type: TALK, ...what }, '*'), []);
  const ready = state !== null;
  React.useEffect(() => { if (ready) send({ do: 'zoom', value: view.s }); }, [ready, view.s, send]);

  const by = React.useCallback((factor: number, x?: number, y?: number) => {
    const middle = stage ? [stage.clientWidth / 2, stage.clientHeight / 2] : [0, 0];
    setMoved(zoomed(now.current, factor, x ?? middle[0]!, y ?? middle[1]!));
  }, [stage]);
  const shift = React.useCallback((dx: number, dy: number) => setMoved({ ...now.current, x: now.current.x + dx, y: now.current.y + dy }), []);
  const wheel = React.useCallback((dx: number, dy: number, zoom: boolean, x: number, y: number) => {
    if (zoom) by(Math.exp(-Math.max(-60, Math.min(60, dy)) * 0.004), x, y);
    else shift(-dx, -dy);
  }, [by, shift]);

  React.useEffect(() => {
    if (!stage) return;
    const watch = new ResizeObserver(() => setRoom({ w: stage.clientWidth, h: stage.clientHeight }));
    watch.observe(stage);
    // By hand, as React's own cannot keep the page from scrolling or zooming.
    const turn = (event: WheelEvent) => {
      event.preventDefault();
      const at = stage.getBoundingClientRect();
      wheel(event.deltaX, event.deltaY, event.ctrlKey || event.metaKey, event.clientX - at.left, event.clientY - at.top);
    };
    stage.addEventListener('wheel', turn, { passive: false });
    return () => { watch.disconnect(); stage.removeEventListener('wheel', turn); };
  }, [stage, wheel]);

  const dirty = Boolean(state?.stuck) || Boolean(state && JSON.stringify(state.changes.list) !== source.before);
  const leave = async () => {
    if (!dirty || await sure(t('Leave without saving?'), t('Leave'))) onClose();
  };
  const save = async () => {
    const last = said.current;
    if (!last || busy) return;
    if (last.stuck) return say(t('{count} changes no longer have anything to apply to', { count: last.lost }), { bad: true });
    if (JSON.stringify(last.changes.list) === source.before) return onClose();
    setBusy(true);
    // `inert` keeps the pointer out of the frame, but leaves it the keys it already had.
    frame.current?.blur();
    try {
      const changes = last.changes.list.length ? last.changes : null;
      await on.save(source.code, (theirs) => {
        if (theirs === source.code) return withChanges(theirs, changes);
        const both = mergeChanges(changesIn(source.code), changesIn(theirs), changes);
        // Each may be few enough and both too many to be read again.
        if (both && !asChanges(both)) throw new Error('too many changes');
        return withChanges(theirs, both);
      });
      onClose();
    } catch (error) {
      say(error instanceof Error && error.name === 'Said' ? error.message : t('Failed, try again'), { bad: true });
      setBusy(false);
    }
  };
  const latest = React.useRef(save);
  latest.current = save;

  React.useEffect(() => {
    const hear = ({ source: from, data }: MessageEvent<Said | null>) => {
      if (from !== frame.current?.contentWindow || !data) return;
      // How tall it is, which the page says of itself.
      if (data.type === 'inkstone-widget') { if (data.is === 'size' && !on.fills && data.height! >= 8) setTall(Math.min(20_000, Math.ceil(data.height!))); return; }
      if (data.type !== TALK) return;
      if (data.is === 'ready' && data.width) setWidth(data.width);
      // What runs in there is the widget's too: only what has the shape of changes is taken from it.
      else if (data.is === 'state') { const changes = asChanges(data.changes); if (changes) setState(said.current = { ...data as State, changes }); }
      else if (data.is === 'held') setHolding(Boolean(data.on));
      else if (data.is === 'pan') shift(Number(data.dx) || 0, Number(data.dy) || 0);
      else if (data.is === 'wheel') wheel(Number(data.dx) || 0, Number(data.dy) || 0, Boolean(data.zoom), now.current.x + Number(data.x) * now.current.s, now.current.y + Number(data.y) * now.current.s);
      else if (data.is === 'save') void latest.current();
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, [on.fills, shift, wheel]);

  /** The ground around the drawing is dragged. */
  const drag = (event: React.PointerEvent) => {
    if (event.target !== stage || event.button > 1) return;
    event.preventDefault();
    stage.setPointerCapture(event.pointerId);
  };
  const picked = !holding && !busy ? state?.picked ?? null : null;
  // Over what is held, and under it where there is no room above.
  const bar = picked && room ? {
    left: Math.min(room.w - 100, Math.max(100, view.x + (picked.x + picked.w / 2) * view.s)),
    top: view.y + picked.y * view.s > EDGE.top + 52 ? view.y + picked.y * view.s - 52 : Math.min(room.h - 52, view.y + (picked.y + picked.h) * view.s + 14),
    // By its middle. Not said in the styles: the bar of a board is put by its left edge.
    translate: '-50% 0',
  } : null;
  const tool = (icon: React.ComponentProps<typeof Button>['icon'], label: string, what: Record<string, unknown>, can = true) => <Button icon={icon} label={label} disabled={!state || !can} onClick={() => send(what)} />;
  return (
    <Dialog label={t('Change on screen')} className="dialog-hand" onClose={() => void leave()}>
      <div
        className="hand"
        onKeyDown={(event) => {
          if (!(event.metaKey || event.ctrlKey) || busy) return;
          const key = event.key.toLowerCase();
          if (key === 's') send({ do: 'save' });
          else if (key === 'z') send({ do: event.shiftKey ? 'redo' : 'undo' });
          else return;
          event.preventDefault();
        }}
      >
        <div
          className="hand-stage"
          ref={setStage}
          // What is done from here on would not be in what is being saved.
          inert={busy}
          onPointerDown={drag}
          onPointerMove={(event) => { if (stage?.hasPointerCapture(event.pointerId)) shift(event.movementX, event.movementY); }}
        >
          <iframe
            ref={frame}
            src={`/widget/${on.name}?hand#theme=${isDark() ? 'dark' : 'light'}`}
            title={t('Widget')}
            sandbox={SANDBOX}
            data-ready={state && room ? '' : undefined}
            style={{ width, height: tall, colorScheme: isDark() ? 'dark' : 'light', transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})` }}
          />
          {!state && <span className="spinner" role="status" aria-label={t('Reading')} />}
        </div>

        <div className="hand-bar hand-close"><Button icon="close" label={t('Cancel')} onClick={() => void leave()} /></div>
        <div className="hand-bar hand-save">
          <Button kind="main" disabled={!state || busy} aria-busy={busy || undefined} onClick={() => send({ do: 'save' })}>{t('Save')}</Button>
        </div>
        <div className="hand-bar hand-add" inert={busy}>
          {tool('text', t('Add text'), { do: 'add', kind: 'text', text: t('Text@hand') })}
          {tool('frame', t('Add box'), { do: 'add', kind: 'box', text: t('Text@hand') })}
          {tool('to', t('Add arrow'), { do: 'add', kind: 'arrow' })}
          <hr />
          {tool('undo', t('Undo'), { do: 'undo' }, Boolean(state?.undo))}
          {tool('redo', t('Redo'), { do: 'redo' }, Boolean(state?.redo))}
          {tool('again', t('Remove all changes'), { do: 'reset' }, Boolean(state?.changes.list.length))}
        </div>
        {bar && (
          <div className="hand-bar hand-pick" style={bar}>
            <Paint icon="brush" label={t('Fill colour')} colours={FILLS} onPick={(value) => send({ do: 'color', what: 'fill', value })} />
            <Paint icon="highlighter" label={t('Text colour')} colours={INKS} onPick={(value) => send({ do: 'color', what: 'ink', value })} />
            {tool('up', t('Choose what is around it'), { do: 'out' })}
            {tool('trash', t('Delete'), { do: 'delete' })}
          </div>
        )}
        <div className="hand-bar hand-zoom">
          <Button icon="minus" label={t('Smaller')} onClick={() => by(0.8)} />
          <Button aria-label={t('Fit the window')} data-tip={t('Fit the window')} onClick={() => setMoved(null)}>{Math.round(view.s * 100)}%</Button>
          <Button icon="plus" label={t('Larger')} onClick={() => by(1.25)} />
        </div>
        {Boolean(state?.lost) && <p className="hand-bar hand-lost" role="status">{t('{count} changes no longer have anything to apply to', { count: state!.lost })}</p>}
      </div>
    </Dialog>
  );
}

const Canvas = React.lazy(() => import('./board/Canvas.tsx'));

/** What goes wrong in drawing a board takes the canvas with it, and not the app. */
class Caught extends React.Component<{ onWrong: (error: Error) => void; children: React.ReactNode }, { wrong: boolean }> {
  override state = { wrong: false };
  static getDerivedStateFromError() { return { wrong: true }; }
  override componentDidCatch(error: Error) { this.props.onWrong(error); }
  override render() { return this.state.wrong ? null : this.props.children; }
}

/** With its code in hand it is known what to open it with. */
function Opened({ on, onClose }: { on: OnHand; onClose: () => void }) {
  const [code, setCode] = React.useState<string | null>(null);
  React.useEffect(() => {
    // Another may be open by the time this is answered.
    let wanted = true;
    void api.widgetCode(on.name).then((found) => { if (wanted) setCode(found); }, () => { if (wanted) { say(t('Cannot open the widget'), { bad: true }); onClose(); } });
    return () => { wanted = false; };
  }, [on, onClose]);
  const wrong = React.useCallback((error: Error) => {
    // What is meant for whoever is there says so. The rest is for whoever looks into it.
    if (error.name !== 'Said') console.warn(error);
    say(error.name === 'Said' ? error.message : t('Cannot open the widget'), { bad: true });
    onClose();
  }, [onClose]);
  if (code === null) return null;
  return isBoard(code) ? <Caught onWrong={wrong}><React.Suspense><Canvas on={on} code={code} onClose={onClose} onWrong={wrong} /></React.Suspense></Caught> : <Screen on={on} code={code} onClose={onClose} />;
}

/** The one that is open, if one is. */
export function Hands() {
  const on = React.useSyncExternalStore(subscribe, () => now, () => null);
  // What is done with one that was left closes no other.
  const close = React.useCallback(() => { if (now === on) show(null); }, [on]);
  return on ? <Opened key={on.name} on={on} onClose={close} /> : null;
}
