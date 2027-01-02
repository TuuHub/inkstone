// What the cards of a text have in common: the line under them, the few
// controls on them, and where the caret goes when it leaves.

import type { NodeViewProps } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { NodeViewContent } from '@tiptap/react';
import * as React from 'react';

import { LINED, type Width } from '#text/cards.ts';
import { t } from '#core/shared/words.ts';
import { isLocal, picturePart, pictureTrouble, pictureUrl, subscribeFiles } from '../../sync/files.ts';
import { Button, composing, Hang } from '../../ui/ui.tsx';
import { nameFor, paperOf } from '../maths.ts';
import { isUntouched } from '../place.ts';

/** Where to show a file from, and what is the matter with it. */
export function useFile(src: string): { url: string | null; waiting: string | null; trouble: string | null } {
  const url = React.useSyncExternalStore(subscribeFiles, () => (src ? pictureUrl(src) : null));
  const trouble = React.useSyncExternalStore(subscribeFiles, () => pictureTrouble(src));
  const part = React.useSyncExternalStore(subscribeFiles, () => { const now = picturePart(src); return now === null ? null : Math.floor(now * 100); });
  const waiting = !isLocal(src) ? null : !navigator.onLine ? t('Uploads when online') : part && part < 100 ? t('Uploading {part}%', { part }) : t('Uploading');
  return { url, waiting, trouble: trouble ?? (isLocal(src) && !url ? t('Waiting for the other device') : null) };
}

/** The line under a card. The same under every one of them. */
export const Caption = ({ node, live }: { node: NodeViewProps['node']; live: boolean }) => (
  <NodeViewContent as={'figcaption' as 'div'} className="ed-caption" data-empty={node.content.size === 0 ? '' : undefined} data-placeholder={live ? t('Add a caption') : ''} />
);

export const State = ({ of }: { of: { waiting: string | null; trouble: string | null } }) =>
  (of.waiting || of.trouble ? <span className="ed-state" data-bad={of.trouble ? '' : undefined}>{of.trouble ?? of.waiting}</span> : null);

/** Shown while the pointer is on the card, or the card is selected. */
export const Tools = ({ children }: { children: React.ReactNode }) => (
  // The selection stays where it is while one is pressed.
  <div className="ed-tools" contentEditable={false} onMouseDown={(event) => { event.stopPropagation(); if (!(event.target instanceof HTMLInputElement)) event.preventDefault(); }}>{children}</div>
);

const WIDTHS: { value: Width; label: string; icon: 'narrow' | 'wide' | 'full' }[] = [
  { value: 'regular', label: t('Text width'), icon: 'narrow' },
  { value: 'wide', label: t('Wide'), icon: 'wide' },
  { value: 'full', label: t('Full width'), icon: 'full' },
];
export const Widths = ({ value, onChange }: { value: Width; onChange: (width: Width) => void }) => (
  <span className="ed-widths" role="group" aria-label={t('Width')}>
    {WIDTHS.map((width) => <Button key={width.value} icon={width.icon} label={width.label} aria-pressed={value === width.value} onClick={() => onChange(width.value)} />)}
  </span>
);

/** A button and the one-line answer it asks for. */
export function Ask({ value, onSave, label, placeholder, button, check }: {
  value: string;
  onSave: (value: string) => void;
  label: string;
  placeholder?: string;
  button: (props: { ref: React.RefCallback<HTMLElement>; onClick: () => void; 'aria-expanded': boolean }) => React.ReactNode;
  /** What is wrong with it, if anything. */
  check?: (value: string) => string | null;
}) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [open, setOpen] = React.useState(false);
  const [draft, setDraft] = React.useState(value);
  const [bad, setBad] = React.useState<string | null>(null);
  const save = () => {
    const text = draft.trim();
    const wrong = text && text !== value ? check?.(text) ?? null : null;
    setBad(wrong);
    if (wrong) return;
    if (text !== value) onSave(text);
    setOpen(false);
  };
  return (
    <>
      {button({ ref: setAnchor, onClick: () => { setDraft(value); setBad(null); setOpen(!open); }, 'aria-expanded': open })}
      {open && anchor && (
        <Hang anchor={anchor} label={label} placement="bottom-end" className="ed-ask" onClose={save}>
          <input
            autoFocus
            value={draft}
            placeholder={placeholder ?? label}
            aria-label={label}
            aria-invalid={bad ? true : undefined}
            spellCheck={false}
            autoComplete="off" data-1p-ignore=""
            onChange={(event) => { setDraft(event.target.value); setBad(null); }}
            onKeyDown={(event) => {
              if (composing(event)) return;
              if (event.key === 'Enter') { event.preventDefault(); save(); }
              if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
                anchor.focus();
              }
            }}
          />
          {bad && <p role="alert">{bad}</p>}
        </Hang>
      )}
    </>
  );
}

/** What a picture shows, for whoever cannot see it. Filled once it says something. */
export const Alt = ({ value, onSave }: { value: string; onSave: (alt: string) => void }) => (
  <Ask label={t('Alt text')} value={value} onSave={onSave} button={(props) => <Button {...props} className="ed-alt" label={t('Alt text')} aria-pressed={Boolean(value)}>Alt</Button>} />
);

/** Whether it has a number of its own, by which the text can refer to it. */
export const Numbered = ({ node, editor, updateAttributes }: Pick<NodeViewProps, 'node' | 'editor' | 'updateAttributes'>) => (
  <Button icon="number" label={t('Number')} aria-pressed={Boolean(node.attrs.label)} onClick={() => updateAttributes({ label: node.attrs.label ? '' : nameFor('figure', node.textContent, paperOf(editor.state)) })} />
);

export const isAddress = (text: string) => (/^(?:https?:\/\/\S+\.\S+|\/(?!\/)\S*|#\S+|mailto:\S+@\S+)$/iu.test(text) ? null : t('Not a link'));

/** Selecting, leaving and taking away, the same for every card. */
export function useCard({ node, editor, getPos }: Pick<NodeViewProps, 'node' | 'editor' | 'getPos'>) {
  const at = () => getPos();
  return {
    live: editor.isEditable,
    select: () => {
      const pos = at();
      if (pos !== undefined && editor.isEditable) editor.chain().focus().setNodeSelection(pos).run();
    },
    /** Puts something else here. */
    become: (content: object | object[]) => {
      const pos = at();
      if (pos !== undefined) editor.chain().setMeta('wholeCard', true).insertContentAt({ from: pos, to: pos + node.nodeSize }, content).run();
    },
    /** On to the line after, which there always is. */
    leave: () => {
      const pos = at();
      if (pos === undefined) return;
      const { tr, schema } = editor.state;
      const after = pos + editor.state.doc.nodeAt(pos)!.nodeSize;
      const next = tr.doc.nodeAt(after);
      if (!next?.isTextblock || LINED.has(next.type.name)) tr.insert(after, schema.nodes.paragraph!.create());
      editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1))).scrollIntoView());
      editor.view.focus();
    },
    /** Back to a line of text. */
    drop: () => {
      const pos = at();
      if (pos === undefined) return;
      const { tr, schema } = editor.state;
      tr.setMeta('wholeCard', true).replaceWith(pos, pos + node.nodeSize, schema.nodes.paragraph!.create());
      editor.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 1)).scrollIntoView());
      editor.view.focus();
    },
  };
}

/** Whether this was just put into the text by whoever writes there: the caret is in it, or next to it. */
function isNew(field: HTMLElement): boolean {
  const text = field.closest('.ProseMirror');
  if (!text || document.activeElement !== text) return !text;
  // The caret was only put back where it was, which may well be here.
  if (isUntouched(text)) return false;
  const { anchorNode, anchorOffset = 0 } = window.getSelection() ?? {};
  const blocks = [...text.children];
  const caret = anchorNode === text ? anchorOffset : blocks.findIndex((block) => block.contains(anchorNode ?? null));
  return Math.abs(caret - blocks.findIndex((block) => block.contains(field))) <= 1;
}
/** What is new asks to be filled in at once. What was there before must not lead whoever opens the text into it, or go away when they leave it. */
export function useAtOnce(field: React.RefObject<HTMLElement | null>, always = false): void {
  React.useLayoutEffect(() => {
    // Somebody else put it in. Asked at once: with the next letter written here it could no longer be told.
    if (!always && isUntouched(field.current?.closest('.ProseMirror') ?? null)) return undefined;
    // A frame later: the text takes the focus back while the menu closes.
    const frame = requestAnimationFrame(() => { if (field.current && (always || isNew(field.current))) field.current.focus({ preventScroll: true }); });
    return () => cancelAnimationFrame(frame);
  }, []);
}

/** Asks for an address before there is anything to show. */
export function AddressField({ icon, placeholder, onDone, onCancel, busy, upload }: {
  icon: React.ReactNode;
  placeholder: string;
  /** Says what is wrong with it, if anything. It may have to ask somebody first. */
  onDone: (address: string) => string | null | Promise<string | null>;
  onCancel: () => void;
  busy?: boolean;
  /** A file from this device will do as well. */
  upload?: { accept: string; onFile: (file: File) => void };
}) {
  const [value, setValue] = React.useState('');
  const files = React.useRef<HTMLInputElement>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  useAtOnce(input);
  const done = (text: string) => {
    const address = text.trim();
    if (!address || asking) return;
    const full = /^[a-z][\w+.-]*:/iu.test(address) ? address : `https://${address}`;
    const wrong = URL.parse(full)?.hostname.includes('.') ? onDone(full) : t('Not a link');
    if (!(wrong instanceof Promise)) { setBad(wrong); return; }
    setAsking(true);
    void wrong.then((said) => { setAsking(false); setBad(said); });
  };
  return (
    <div className="song-field" contentEditable={false}>
      <div className="song-ask" data-bad={bad ? '' : undefined}>
        {icon}
        <input
          ref={input}
          value={value}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-invalid={bad ? true : undefined}
          inputMode="url"
          spellCheck={false}
          autoComplete="off" data-1p-ignore=""
          onChange={(event) => { setValue(event.target.value); setBad(null); }}
          onPaste={(event) => {
            const text = event.clipboardData.getData('text/plain').trim();
            if (value || !/^https?:\/\/\S+$/iu.test(text)) return;
            event.preventDefault();
            setValue(text);
            done(text);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (composing(event)) return;
            if (event.key === 'Enter') done(value);
            else if (event.key === 'Escape' || (event.key === 'Backspace' && !value)) onCancel();
            else return;
            event.preventDefault();
          }}
          // The system's file window takes the focus too, and gives it back.
          onBlur={() => { if (!value.trim() && document.hasFocus()) onCancel(); }}
        />
        {(busy || asking) && <span className="spinner" role="status" aria-label={t('Reading')} />}
        {upload && (
          <>
            <Button icon="upload" kind="plain" onMouseDown={(event) => event.preventDefault()} onClick={() => files.current?.click()}>{t('Upload')}</Button>
            <input ref={files} type="file" accept={upload.accept} hidden onChange={(event) => { const [file] = event.target.files ?? []; event.target.value = ''; if (file) upload.onFile(file); }} />
          </>
        )}
      </div>
      {bad && <p className="song-note" role="status">{bad}</p>}
    </div>
  );
}
