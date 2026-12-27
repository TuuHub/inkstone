// A widget, changed by hand: moved, sized, written in, coloured. It opens over
// the whole page and belongs to no text, so that what is written there meanwhile
// takes nothing from it. What is saved is the same code with the changes at its
// end, as a widget of its own.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { widgetName } from '#core/shared/text/widgets.ts';
import { t } from '#core/shared/words.ts';
import { asChanges, changesIn, hold, kindOf, mergeChanges, SANDBOX, withChanges, withoutChanges, type Changes } from '#widgets/host.ts';
import { api } from './api.ts';
import { openText } from './editor/here.ts';
import { isDark, onDark } from './theme.ts';
import { Button, Colour, Dialog, Hang, say, Segments, sure } from './ui/ui.tsx';
import { makeWidget } from './widgets.ts';

interface OnHand {
  name: string;
  /** How large it stands in the text. `fills`: it takes what it is given. */
  width: number;
  height: number;
  fills: boolean;
  /** Puts the code with these changes where the widget stands. */
  save: (code: string, changes: Changes | null) => Promise<void>;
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

/** The widgets of a text, the nearest to `at` first: others may have written above meanwhile. */
function widgets(editor: Editor, at: number): { name: string; pos: number }[] {
  const found: { name: string; pos: number }[] = [];
  editor.state.doc.descendants((node, pos) => {
    const name = node.type.name === 'widget' ? widgetName(String(node.attrs.src)) : null;
    if (name) found.push({ name, pos });
  });
  return found.toSorted((a, b) => Math.abs(a.pos - at) - Math.abs(b.pos - at));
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
  const others = new Set(widgets(from, at).map((one) => one.name));
  show({
    name,
    ...size,
    save: async (code, changes) => {
      // Its widget is not there any more: one that was not there before may be what it was made into.
      const all = widgets(text(), at);
      const [was, made] = all.some((one) => one.name === name) ? [name, undefined] : [all.find((one) => !others.has(one.name))?.name ?? name, true];
      const base = made && was !== name ? await api.widgetCode(was) : code;
      const merged = base === code ? changes : mergeChanges(changesIn(base), changes);
      const written = withoutChanges(base);
      const pos = () => widgets(text(), at).find((one) => one.name === was)?.pos;
      const title = String(text().state.doc.nodeAt(pos() ?? -1)?.attrs.title ?? '');
      const outcome = await makeWidget(withChanges(written, merged, kindOf(written) === 'jsx'), title);
      if ('wrong' in outcome) throw told(outcome.wrong.message);
      const editor = text();
      const { doc, tr } = editor.state;
      const place = pos();
      if (place !== undefined) {
        editor.view.dispatch(tr.setNodeMarkup(place, undefined, { ...doc.nodeAt(place)!.attrs, src: outcome.made.src }));
        if (was !== name) say(t('It was changed meanwhile. Your changes are on the new one'));
      } else {
        // Somebody took it out. What was done to it is not lost.
        const near = doc.resolve(Math.min(at, doc.content.size));
        editor.view.dispatch(tr.insert(near.depth ? near.after(1) : near.pos, editor.schema.nodes.widget!.create({ src: outcome.made.src, title: outcome.made.title })));
        say(t('It was removed meanwhile, so yours was put back'));
      }
    },
  });
}

// --- The screen it is changed on -------------------------------------------------------------

const TALK = 'inkstone-hand';
interface State { changes: Changes; lost: number; picked: string | null; undo: number }
type Said = { type?: string; is?: 'ready' | 'state' | 'save'; width?: number } & Partial<State>;

/** A button that opens a field for any colour. */
function Paint({ icon, label, onPick }: { icon: 'brush' | 'highlighter'; label: string; onPick: (hex: string) => void }) {
  const [anchor, setAnchor] = React.useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [value, setValue] = React.useState('#3b82f6');
  return (
    <>
      <Button ref={setAnchor} icon={icon} label={label} aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && anchor && (
        <Hang anchor={anchor} label={label} placement="bottom-start" onClose={() => setOpen(false)}>
          <Colour value={value} onChange={(next) => { setValue(next); onPick(next); }} />
        </Hang>
      )}
    </>
  );
}

function Screen({ on, onClose }: { on: OnHand; onClose: () => void }) {
  const frame = React.useRef<HTMLIFrameElement>(null);
  const stage = React.useRef<HTMLDivElement>(null);
  const [source, setSource] = React.useState<{ code: string; width: number; before: string } | null>(null);
  const [width, setWidth] = React.useState(on.width);
  const [tall, setTall] = React.useState(on.height);
  const [room, setRoom] = React.useState(on.width);
  const [state, setState] = React.useState<State | null>(null);
  const [mode, setMode] = React.useState<'edit' | 'play'>('edit');
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    void api.widgetCode(on.name).then((code) => {
      const changes = changesIn(code);
      // As wide as it was when it was last changed, where it was.
      setWidth(changes?.width ?? on.width);
      setSource({ code, width: changes?.width ?? on.width, before: JSON.stringify(changes?.list ?? []) });
    }, () => { say(t('Cannot open the widget'), { bad: true }); onClose(); });
  }, [on, onClose]);

  React.useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const watch = new ResizeObserver(() => setRoom(element.clientWidth));
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  const ready = Boolean(source);
  React.useLayoutEffect(() => {
    const element = frame.current;
    if (!element || !source) return;
    element.style.height = `${Math.round(on.fills ? source.width * 9 / 16 : on.height * (source.width / on.width))}px`;
    if (on.fills) element.dataset.fills = '';
    const light = () => (isDark() ? 'dark' as const : 'light' as const);
    const held = hold(element, { light: light() });
    const quiet = onDark(() => held.light(light()));
    const sizes = new ResizeObserver(() => setTall(element.offsetHeight));
    sizes.observe(element);
    return () => { quiet(); held.stop(); sizes.disconnect(); };
    // Once, when there is something to load.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const send = (what: Record<string, unknown>) => frame.current?.contentWindow?.postMessage({ type: TALK, ...what }, '*');
  const dirty = Boolean(source && state && JSON.stringify(state.changes.list) !== source.before);
  const leave = async () => {
    if (!dirty || await sure(t('Leave without saving?'), t('Leave'))) onClose();
  };
  const save = async () => {
    if (!source || !state || busy) return;
    if (!dirty) return onClose();
    setBusy(true);
    try {
      await on.save(source.code, state.changes.list.length ? state.changes : null);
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
      if (from !== frame.current?.contentWindow || data?.type !== TALK) return;
      if (data.is === 'ready' && data.width) setWidth(data.width);
      // What runs in there is the widget's too: only what has the shape of changes is taken from it.
      else if (data.is === 'state') { const changes = asChanges(data.changes); if (changes) setState({ ...data as State, changes }); }
      else if (data.is === 'save') void latest.current();
    };
    addEventListener('message', hear);
    return () => removeEventListener('message', hear);
  }, []);

  const scale = Math.min(1, room / width);
  const still = mode === 'edit';
  const picked = still ? state?.picked ?? null : null;
  return (
    <Dialog label={t('Change on screen')} className="dialog-hand" onClose={() => void leave()}>
      <div
        className="hand"
        onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void save(); } }}
      >
        <div className="hand-bar">
          <Segments label={t('Mode')} value={mode} options={[['edit', t('Change@hand')], ['play', t('Try it')]]} onChange={(next) => { setMode(next); send({ do: 'mode', value: next }); }} />
          <span className="hand-tools">
            <Button icon="text" label={t('Add text')} disabled={!state || !still} onClick={() => send({ do: 'add', kind: 'text', text: t('Text@hand') })} />
            <Button icon="frame" label={t('Add box')} disabled={!state || !still} onClick={() => send({ do: 'add', kind: 'box', text: t('Text@hand') })} />
            <Paint icon="brush" label={t('Fill colour')} onPick={(value) => send({ do: 'color', what: 'fill', value })} />
            <Paint icon="highlighter" label={t('Text colour')} onPick={(value) => send({ do: 'color', what: 'ink', value })} />
            <Button icon="up" label={t('Choose what is around it')} disabled={!picked} onClick={() => send({ do: 'out' })} />
            <Button icon="trash" label={t('Delete')} disabled={!picked} onClick={() => send({ do: 'delete' })} />
            <Button icon="undo" label={t('Undo')} disabled={!state?.undo || !still} onClick={() => send({ do: 'undo' })} />
            <Button kind="plain" disabled={!state?.changes.list.length || !still} onClick={() => send({ do: 'reset' })}>{t('Remove all changes')}</Button>
          </span>
        </div>
        <div className="hand-stage" ref={stage}>
          <div className="hand-room" style={{ width: width * scale, height: tall * scale }}>
            {source && <iframe ref={frame} src={`/widget/${on.name}?hand#theme=${isDark() ? 'dark' : 'light'}`} title={t('Widget')} sandbox={SANDBOX} style={{ width, transform: `scale(${scale})` }} />}
          </div>
          {!state && <span className="spinner" role="status" aria-label={t('Reading')} />}
        </div>
        <div className="hand-foot">
          <span role="status">
            {state?.lost ? t('{count} changes no longer have anything to apply to', { count: state.lost }) : picked ?? t('Drag to move, double-click to write')}
          </span>
          <Button kind="plain" onClick={() => void leave()}>{t('Cancel')}</Button>
          <Button kind="main" disabled={!state || busy} aria-busy={busy || undefined} onClick={() => void save()}>{t('Save')}</Button>
        </div>
      </div>
    </Dialog>
  );
}

/** The one that is open, if one is. */
export function Hands() {
  const on = React.useSyncExternalStore(subscribe, () => now, () => null);
  const close = React.useCallback(() => show(null), []);
  return on ? <Screen key={on.name} on={on} onClose={close} /> : null;
}
