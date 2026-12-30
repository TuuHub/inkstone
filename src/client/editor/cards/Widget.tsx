// Something that moves, in the text: its code goes in here, or what it should
// be, and it runs in place.

import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import * as React from 'react';
import type * as Y from 'yjs';

import type { Width } from '#text/cards.ts';
import { widgetPrompt } from '#core/shared/text/widget-guide.ts';
import { widgetName, WidgetNode } from '#core/shared/text/widgets.ts';
import { postOfBody } from '#core/shared/model.ts';
import { said, t, tongue } from '#core/shared/words.ts';
import { begunIn } from '#widgets/board-live.ts';
import { boardFrom, boardIds, isBoard } from '#widgets/board.ts';
import { codeIn, hold, kindOf, roomFor, SANDBOX, type Held } from '#widgets/host.ts';
import { api } from '../../api.ts';
import { changeByHand } from '../../Hand.tsx';
import { useWorld } from '../../library.tsx';
import { isDark, onDark } from '../../theme.ts';
import { Button, composing, say } from '../../ui/ui.tsx';
import { designWidget, makeWidget, useRoom, type Outcome, type Wrong } from '../../widgets.ts';
import { openText } from '../here.ts';
import { endStep } from '../paste.ts';
import { Ask, Caption, Numbered, Tools, useAtOnce, useCard, Widths } from './parts.tsx';

const handed: string[] = [];
/** Code that came by itself, for the empty widget that is about to be there. */
export const hand = (code: string): void => { handed.push(code); };

const wrongLine = ({ message, line }: Wrong) => (line ? t('Line {line}: {message}', { line, message }) : message);
const TAKES = '.jsx,.tsx,.js,.html,.htm,.svg,.txt,text/html';

/**
 * Takes code, or words for an agent that writes it. `code`: what is there, to be
 * changed. `open`: whether that is what stands in the box, or only what the
 * words are about. `go`: nobody has to press anything first.
 */
function Box({ code = '', open = false, go = false, wrong = null, title, at, around, onMade, onClose }: {
  code?: string;
  open?: boolean;
  go?: boolean;
  wrong?: Wrong | null;
  title: string;
  /** The post it is in, so that an agent with tools knows where to go. */
  at: () => { id: string; title: string; board?: string } | undefined;
  around: () => string;
  onMade: (made: Extract<Outcome, { made: unknown }>['made']) => void;
  onClose: () => void;
}) {
  const { library } = useWorld();
  const field = React.useRef<HTMLTextAreaElement>(null);
  const files = React.useRef<HTMLInputElement>(null);
  const [text, setText] = React.useState(open ? code : '');
  const [bad, setBad] = React.useState<{ code: string; wrong: Wrong } | null>(wrong && { code, wrong });
  const [working, setWorking] = React.useState(go);
  const [copied, setCopied] = React.useState(false);
  const isCode = kindOf(codeIn(text)) !== null;
  useAtOnce(field, Boolean(code));

  const work = async (doing: () => Promise<Outcome>, from: string) => {
    setWorking(true);
    setCopied(false);
    try {
      const done = await doing();
      if ('made' in done) { onMade(done.made); return; }
      setBad({ code: from, wrong: done.wrong });
    } catch {
      say(t('No answer, try again'), { bad: true });
    }
    setWorking(false);
  };
  const take = (written: string) => void work(() => makeWidget(codeIn(written), title), codeIn(written));
  const first = React.useRef(go);
  React.useEffect(() => { if (first.current) { first.current = false; take(code); } });
  /** About what does not run, when something does not. */
  const wish = () => ({ wish: isCode ? '' : text, around: around(), post: at(), ...(bad ? { code: bad.code, trouble: wrongLine(bad.wrong) } : code ? { code } : {}) });
  const copy = () => void navigator.clipboard.writeText(widgetPrompt(library.origin || window.location.origin, wish())).then(() => {
    setCopied(true);
    if (isCode) setText('');
    field.current?.focus();
  });
  const same = isCode && (bad ? codeIn(text) === bad.code : !go && text === code);
  const mends = bad !== null && (same || !isCode);
  const nothing = !bad && (!text.trim() || same);
  const send = () => {
    if (nothing || working) return;
    if (isCode && !mends) take(text);
    else if (library.asks) void work(() => designWidget(wish(), title), bad?.code ?? code);
    else copy();
  };
  const verb = working ? t('Generating') : isCode && !mends ? (code ? t('Update') : t('Insert')) : !library.asks ? t('Copy for an agent') : bad ? t('Fix') : code ? t('Change@block') : t('Generate');
  return (
    <div className="wish ed-make" contentEditable={false} data-working={working || undefined}>
      <textarea
        ref={field}
        className={`area${isCode ? ' ed-make-code' : ''}`}
        value={text}
        rows={2}
        readOnly={working}
        placeholder={copied ? t('Paste the answer here') : code || bad ? t('Describe the change') : t('Paste code, or describe a widget')}
        aria-label={t('Code or description')}
        spellCheck={false}
        autoCapitalize="off"
        onChange={(event) => { setText(event.target.value); setCopied(false); }}
        onPaste={(event) => {
          event.stopPropagation();
          const pasted = event.clipboardData.getData('text/plain');
          const { selectionStart, selectionEnd, value } = event.currentTarget;
          // Something whole, over nothing or over all of what was there.
          if (!kindOf(codeIn(pasted)) || (value.trim() && selectionEnd - selectionStart < value.length)) return;
          event.preventDefault();
          setText(codeIn(pasted));
          take(pasted);
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (composing(event)) return;
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) send();
          else if (event.key === 'Escape' || (event.key === 'Backspace' && !text && !code && !bad)) onClose();
          else if (event.key === 'Tab' && isCode && !event.shiftKey) document.execCommand('insertText', false, '  ');
          else return;
          event.preventDefault();
        }}
      />
      {bad && <p className="code-bad" role="status">{wrongLine(bad.wrong)}</p>}
      <div>
        {!code && <Button icon="upload" label={t('Choose a file')} onClick={() => files.current?.click()} />}
        <input ref={files} type="file" accept={TAKES} hidden onChange={(event) => { const [file] = event.target.files ?? []; event.target.value = ''; if (file) void file.text().then((written) => { setText(written); take(written); }); }} />
        <span role="status">{copied && t('Copied, paste the answer here')}</span>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        {library.asks && (mends || !isCode) && <Button icon="copy" label={t('Copy for an agent')} disabled={nothing || working} onClick={copy} />}
        <Button kind="main" disabled={nothing || working} onClick={send}>{verb}</Button>
      </div>
    </div>
  );
}

const styleOf = (room: string): React.CSSProperties => Object.fromEntries(room.split(';').map((rule) => { const at = rule.indexOf(':'); return [rule.slice(0, at) === 'aspect-ratio' ? 'aspectRatio' : rule.slice(0, at), rule.slice(at + 1)]; }));

const reads = (code: string): boolean => { try { return isBoard(code) && Boolean(boardFrom(code)); } catch { return false; } };

/**
 * What the board that stands at `at` is called in this text, as the server calls
 * it (`boardIds`): that takes all the boards of the text to say. None for what is
 * no board.
 */
async function boardName(state: NodeViewProps['editor']['state'], at: number): Promise<string | undefined> {
  const widgets: { name: string; pos: number }[] = [];
  state.doc.descendants((node, pos) => {
    const name = node.type.name === 'widget' ? widgetName(String(node.attrs.src)) : null;
    if (name) widgets.push({ name, pos });
  });
  const all = await Promise.all(widgets.map(async (one) => ({ ...one, code: await api.widgetCode(one.name).catch(() => null) })));
  // With one of them unread another would be called what that one is: no name is better than a wrong one.
  if (!all.every((one): one is typeof one & { code: string } => one.code !== null)) return undefined;
  const boards = all.filter(({ code }) => reads(code));
  const own = boards.findIndex(({ pos }) => pos === at);
  const shared = (ySyncPluginKey.getState(state) as { doc?: Y.Doc } | undefined)?.doc;
  return own < 0 ? undefined : boardIds(boards, shared && begunIn(shared))[own];
}

/** So long the one before stays at most, while the next one has not said that it is there. */
const PATIENCE = 4000;

/** One frame, listened to. `next`: not seen yet, lying under the one it will replace. */
function Framed({ name, next, live, title, height, sizes, against, onBegin, onTrouble, onBoard, onDrawn, ref }: {
  name: string;
  next: boolean;
  live: boolean;
  title: string;
  height: number | null;
  sizes: number[] | null;
  /** Where what changed is looked at, the code of what stood here before, which a board marks on itself. */
  against: string | null;
  /** A frame for it has been made anew: what an earlier one said is not said of this. */
  onBegin: () => void;
  onTrouble: (message: string, line?: number) => void;
  onBoard: () => void;
  onDrawn: () => void;
  ref: React.RefObject<HTMLIFrameElement | null>;
}) {
  const own = React.useRef<HTMLIFrameElement>(null);
  const hears = React.useRef({ onTrouble, onBoard, onDrawn });
  hears.current = { onTrouble, onBoard, onDrawn };
  React.useImperativeHandle(next ? null : ref, () => own.current!, [next]);
  React.useEffect(() => onBegin(), []);
  const holding = React.useRef<Held | null>(null);
  const againstNow = React.useRef(against);
  React.useEffect(() => { againstNow.current = against; holding.current?.against(against); }, [against]);
  React.useEffect(() => {
    const light = () => (isDark() ? 'dark' as const : 'light' as const);
    const held = hold(own.current!, { light: light(), onTrouble: (message, line) => hears.current.onTrouble(message, line), onBoard: () => hears.current.onBoard(), onDrawn: () => hears.current.onDrawn() });
    const quiet = onDark(() => held.light(light()));
    holding.current = held;
    held.against(againstNow.current);
    return () => { holding.current = null; quiet(); held.stop(); };
  }, [sizes, height]);
  return (
    <iframe
      ref={own}
      // While it is being written in, a board is only looked at here.
      src={`/widget/${name}#theme=${isDark() ? 'dark' : 'light'}&lang=${tongue}${live ? '&still' : ''}`}
      title={title || t('Widget')}
      sandbox={SANDBOX}
      loading={next ? 'eager' : 'lazy'}
      data-next={next ? '' : undefined}
      aria-hidden={next || undefined}
      tabIndex={next ? -1 : undefined}
      data-height={height ?? undefined}
      data-fills={sizes?.length === 0 ? '' : undefined}
      style={styleOf(roomFor(sizes, height))}
    />
  );
}

function WidgetView(props: NodeViewProps) {
  const { node, selected, updateAttributes, editor, getPos } = props;
  const { src, title, height, width } = node.attrs as { src: string; title: string; height: number | null; width: Width };
  const card = useCard(props);
  const [start] = React.useState(() => (src ? undefined : handed.shift()));
  const [box, setBox] = React.useState<{ code: string; open: boolean; wrong: Wrong | null; board?: string } | null>(null);
  // By which frame said so: of a board there are two for a while, and what the one says is not said of the other.
  const [troubles, setTroubles] = React.useState<Readonly<Record<string, Wrong>>>({});
  const { sync } = useWorld();
  const frame = React.useRef<HTMLIFrameElement>(null);
  const name = widgetName(src);
  const sizes = useRoom(src, card.live);
  const fills = sizes?.length === 0;
  // Which of those that were shown here have said they are boards: what is written over one may be none.
  const [boards, setBoards] = React.useState<readonly string[]>([]);
  // A board changes under its readers: the next picture is drawn out of sight, and takes the place of this one once it is there.
  // Nothing goes blank, and no line under it moves.
  const [on, setOn] = React.useState(name);
  const board = boards.includes(on ?? '');
  if (on !== name && (!board || !on)) setOn(name);
  const wrong = troubles[on ?? ''] ?? null;
  const next = board && on && name && name !== on ? name : null;
  const before = useRoom(next ? `/media/${on}` : src, card.live);
  const [drawn, setDrawn] = React.useState<string | null>(null);
  // Until its frame has said, it is not known whether this is a board, and what "Edit" does turns on that.
  const known = board || drawn !== null || wrong !== null;
  React.useEffect(() => {
    if (!next) return undefined;
    if (drawn === next && (height || sizes)) { setOn(next); return undefined; }
    const late = window.setTimeout(() => setOn(next), PATIENCE);
    return () => window.clearTimeout(late);
  }, [next, drawn, sizes, height]);

  // While what was changed is looked at: the code of what stood here before (tiptap/changes.ts).
  const earlier = widgetName(String(props.decorations.map((one) => (one.spec as { held?: { src?: string } }).held).find(Boolean)?.src ?? ''));
  const [was, setWas] = React.useState<{ name: string; code: string } | null>(null);
  React.useEffect(() => {
    if (!earlier || earlier === name) return undefined;
    let current = true;
    api.widgetCode(earlier).then((code) => { if (current) setWas({ name: earlier, code }); }, () => say(t('Failed, try again'), { bad: true }));
    return () => { current = false; };
  }, [earlier, name]);
  const against = earlier && was?.name === earlier ? was.code : null;

  /** The words it stands between, which say what it is about. */
  const around = () => {
    const at = getPos() ?? 0;
    const { doc } = editor.state;
    return `${doc.textBetween(Math.max(0, at - 900), at, '\n', ' ')}\n…\n${doc.textBetween(Math.min(doc.content.size, at + node.nodeSize), Math.min(doc.content.size, at + node.nodeSize + 300), '\n', ' ')}`.trim();
  };
  const made = (next: { src: string; title: string; notes: Parameters<typeof said>[0][] }) => {
    const attrs = { ...node.attrs, src: next.src, title: title || next.title };
    const at = getPos();
    if (at === undefined) return;
    // Its beginning is one with the box it began in: an undo takes it back to before that.
    if (!src) editor.view.dispatch(editor.state.tr.setNodeMarkup(at, undefined, attrs).setMeta('addToHistory', false));
    else { endStep(editor.view); updateAttributes(attrs); endStep(editor.view); }
    setBox(null);
    if (next.notes.length) say(next.notes.map(said).join('\n'));
  };
  /** A board is changed on its canvas, which is what a double click on it opens. */
  const byHand = () => changeByHand(editor, getPos()!, name!, { width: frame.current!.clientWidth, height: frame.current!.clientHeight, fills });
  /** The post that is open here. */
  const post = () => {
    const here = openText();
    if (here?.editor !== editor) return undefined;
    const id = postOfBody(here.body);
    const found = sync.posts.find((one) => one.id === id);
    return found && { id, title: found.title, ...(box?.board ? { board: box.board } : {}) };
  };
  const change = async (open: boolean, about: Wrong | null = null) => {
    try {
      const [code, board] = await Promise.all([api.widgetCode(name!), boardName(editor.state, getPos()!)]);
      setBox({ code, open, wrong: about, board });
    } catch {
      say(t('Failed, try again'), { bad: true });
    }
  };

  if (!name) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-widget" data-selected={selected ? '' : undefined}>
        {card.live && <Box code={start} open={start !== undefined} go={start !== undefined} title={title} at={post} around={around} onMade={(next) => { made(next); window.setTimeout(card.leave, 0); }} onClose={card.drop} />}
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-card ed-widget ed-${width}`} data-selected={selected ? '' : undefined} data-still={card.live && (board || !selected) ? '' : undefined}>
      <div
        className="ed-media"
        contentEditable={false}
        onMouseDown={(event) => { if (event.button === 0 && !(event.target as Element).closest('.ed-make')) { event.preventDefault(); card.select(); } }}
        onDoubleClick={(event) => { if (board && card.live && !box && !(event.target as Element).closest('.ed-tools')) byHand(); }}
      >
        {(next ? [on!, next] : [on ?? name]).map((one) => (
          <Framed
            // Another one starts over.
            key={one}
            ref={frame}
            name={one}
            next={one === next}
            live={card.live}
            title={title}
            height={height}
            sizes={next && one === on ? before : sizes}
            against={against}
            onBegin={() => { setTroubles(({ [one!]: _, ...rest }) => rest); setDrawn((had) => (had === one ? null : had)); }}
            onTrouble={(message, line) => setTroubles((had) => (had[one!] ? had : { ...had, [one!]: { message, line } }))}
            onBoard={() => setBoards((had) => (had.includes(one!) ? had : [...had, one!]))}
            onDrawn={() => setDrawn(one)}
          />
        ))}
        {card.live && !box && (
          <Tools>
            {board && <Button icon="pencil" label={t('Edit@verb')} onClick={byHand} />}
            <Widths value={width} onChange={(next) => updateAttributes({ width: next })} />
            <Numbered {...props} />
            {known && !board && <Button icon="brush" label={t('Change on screen')} onClick={byHand} />}
            {/* Of a board, "Edit" is its canvas, and what is said to an agent has a sign of its own. */}
            {known && <Button icon={board ? 'bot' : 'pencil'} label={board ? t('Describe the change') : t('Edit@verb')} onClick={() => void change(false)} />}
            <Button icon="code" label={t('Code')} onClick={() => void change(true)} />
            <Ask label={t('Short description')} value={title} onSave={(next) => updateAttributes({ title: next })} button={(more) => <Button {...more} icon="tag" label={t('Name')} />} />
            {(fills || height) && <Ask label={t('Height in pixels')} value={height ? String(height) : ''} onSave={(next) => updateAttributes({ height: Number.parseInt(next, 10) || null })} check={(next) => (/^\d{2,4}$/u.test(next) ? null : t('Not a number'))} button={(more) => <Button {...more} icon="tall" label={t('Height')} />} />}
            <Button icon="out" label={t('Open')} onClick={() => window.open(`/widget/${name}`, '_blank', 'noopener,noreferrer')} />
          </Tools>
        )}
      </div>
      {card.live && wrong && !box && (
        <div className="ed-broken" contentEditable={false}>
          <p><strong>{t('Widget error')}</strong> {wrongLine(wrong)}</p>
          <Button onClick={() => void change(false, wrong)}>{t('Fix')}</Button>
        </div>
      )}
      {card.live && box && <Box key={`${box.open}`} code={box.code} open={box.open} wrong={box.wrong} title={title} at={post} around={around} onMade={made} onClose={() => { setBox(null); card.select(); }} />}
      <Caption node={node} live={card.live} />
    </NodeViewWrapper>
  );
}

// Left to itself it is not drawn anew where only the marks on it change, which say what stood there before.
export const Widget = WidgetNode.extend({ addNodeView: () => ReactNodeViewRenderer(WidgetView, { update: ({ updateProps }) => { updateProps(); return true; } }) });
