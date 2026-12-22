// Something that moves, in the text: its code goes in here, or what it should
// be, and it runs in place.

import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import type { Width } from '../../../shared/text/cards.ts';
import { codeIn, kindOf, said } from '../../../shared/text/widget-code.ts';
import { widgetPrompt } from '../../../shared/text/widget-guide.ts';
import { WIDGET_SANDBOX, widgetName, WidgetNode, widgetRoom } from '../../../shared/text/widgets.ts';
import { t } from '../../../shared/words.ts';
import { api } from '../../api.ts';
import { useWorld } from '../../library.tsx';
import { isDark, onDark } from '../../theme.ts';
import { Button, composing, say } from '../../ui/ui.tsx';
import { hold } from '../../widget-host.ts';
import { designWidget, makeWidget, useRoom, type Outcome, type Wrong } from '../../widgets.ts';
import { endStep } from '../paste.ts';
import { Ask, Caption, Numbered, Tools, useCard, Widths } from './parts.tsx';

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
function Box({ code = '', open = false, go = false, wrong = null, title, around, onMade, onClose }: {
  code?: string;
  open?: boolean;
  go?: boolean;
  wrong?: Wrong | null;
  title: string;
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
  // A frame later: the text takes the focus back while the menu closes.
  React.useEffect(() => { const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); return () => cancelAnimationFrame(frame); }, []);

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
  const wish = () => ({ wish: isCode ? '' : text, around: around(), ...(bad ? { code: bad.code, trouble: wrongLine(bad.wrong) } : code ? { code } : {}) });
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
  const verb = working ? t('Making it') : isCode && !mends ? (code ? t('Update') : t('Insert')) : !library.asks ? t('Copy for an agent') : bad ? t('Mend@block') : code ? t('Change@block') : t('Make@block');
  return (
    <div className="wish ed-make" contentEditable={false} data-working={working || undefined}>
      <textarea
        ref={field}
        className={`area${isCode ? ' ed-make-code' : ''}`}
        value={text}
        rows={2}
        readOnly={working}
        placeholder={copied ? t('Paste the answer here') : code || bad ? t('What should change?') : t('Paste what Claude made, or say what you want')}
        aria-label={t('Code, or what you want')}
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
        <span role="status">{copied && t('Copied, paste the answer back here')}</span>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        {library.asks && (mends || !isCode) && <Button icon="copy" label={t('Copy for an agent')} disabled={nothing || working} onClick={copy} />}
        <Button kind="main" disabled={nothing || working} onClick={send}>{verb}</Button>
      </div>
    </div>
  );
}

const styleOf = (room: string): React.CSSProperties => Object.fromEntries(room.split(';').map((rule) => { const at = rule.indexOf(':'); return [rule.slice(0, at) === 'aspect-ratio' ? 'aspectRatio' : rule.slice(0, at), rule.slice(at + 1)]; }));

function WidgetView(props: NodeViewProps) {
  const { node, selected, updateAttributes, editor, getPos } = props;
  const { src, title, height, width } = node.attrs as { src: string; title: string; height: number | null; width: Width };
  const card = useCard(props);
  const [start] = React.useState(() => (src ? undefined : handed.shift()));
  const [box, setBox] = React.useState<{ code: string; open: boolean; wrong: Wrong | null } | null>(null);
  const [wrong, setWrong] = React.useState<Wrong | null>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const name = widgetName(src);
  const sizes = useRoom(src, card.live);
  const fills = sizes?.length === 0;

  React.useEffect(() => setWrong(null), [src]);
  React.useEffect(() => {
    if (!frame.current) return;
    const light = () => (isDark() ? 'dark' as const : 'light' as const);
    const held = hold(frame.current, { light: light(), onTrouble: (message, line) => setWrong((first) => first ?? { message, line }) });
    const quiet = onDark(() => held.light(light()));
    return () => { quiet(); held.stop(); };
  }, [name, sizes, height]);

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
  const change = async (open: boolean, about: Wrong | null = null) => {
    try {
      setBox({ code: await api.widgetCode(name!), open, wrong: about });
    } catch {
      say(t('That did not work, try again'), { bad: true });
    }
  };

  if (!name) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-widget" data-selected={selected ? '' : undefined}>
        {card.live && <Box code={start} open={start !== undefined} go={start !== undefined} title={title} around={around} onMade={(next) => { made(next); window.setTimeout(card.leave, 0); }} onClose={card.drop} />}
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-card ed-widget ed-${width}`} data-selected={selected ? '' : undefined} data-still={card.live && !selected ? '' : undefined}>
      <div className="ed-media" contentEditable={false} onMouseDown={(event) => { if (event.button === 0 && !(event.target as Element).closest('.ed-make')) { event.preventDefault(); card.select(); } }}>
        <iframe
          // Another one starts over.
          key={name}
          ref={frame}
          src={`/widget/${name}#theme=${isDark() ? 'dark' : 'light'}`}
          title={title || t('Widget')}
          sandbox={WIDGET_SANDBOX}
          loading="lazy"
          data-height={height ?? undefined}
          data-fills={fills ? '' : undefined}
          style={styleOf(widgetRoom(sizes, height))}
        />
        {card.live && !box && (
          <Tools>
            <Widths value={width} onChange={(next) => updateAttributes({ width: next })} />
            <Numbered {...props} />
            <Button icon="pencil" label={t('Change it')} onClick={() => void change(false)} />
            <Button icon="code" label={t('Code')} onClick={() => void change(true)} />
            <Ask label={t('What it is, in a few words')} value={title} onSave={(next) => updateAttributes({ title: next })} button={(more) => <Button {...more} icon="tag" label={t('What it is')} />} />
            {(fills || height) && <Ask label={t('Height in pixels')} value={height ? String(height) : ''} onSave={(next) => updateAttributes({ height: Number.parseInt(next, 10) || null })} check={(next) => (/^\d{2,4}$/u.test(next) ? null : t('Not a number'))} button={(more) => <Button {...more} icon="tall" label={t('Height')} />} />}
            <Button icon="out" label={t('Open')} onClick={() => window.open(`/widget/${name}`, '_blank', 'noopener,noreferrer')} />
          </Tools>
        )}
      </div>
      {card.live && wrong && !box && (
        <div className="ed-broken" contentEditable={false}>
          <p><strong>{t('It stopped')}</strong> {wrongLine(wrong)}</p>
          <Button onClick={() => void change(false, wrong)}>{t('Mend it')}</Button>
        </div>
      )}
      {card.live && box && <Box key={`${box.open}`} {...box} title={title} around={around} onMade={made} onClose={() => { setBox(null); card.select(); }} />}
      <Caption node={node} live={card.live} />
    </NodeViewWrapper>
  );
}

export const Widget = WidgetNode.extend({ addNodeView: () => ReactNodeViewRenderer(WidgetView) });
