// The form of a block that has fields. What it says is written into the text as
// it is typed, and the block above it is drawn from that.

import type { Editor } from '@tiptap/core';
import { Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import type { BlockField, BlockFields } from '#core/shared/blocks/define.ts';
import type { Blocks } from '#core/shared/blocks/draw.ts';
import { pairsIn, writeMark, type Given } from '#core/shared/blocks/read.ts';
import { checkDirective } from '#core/shared/text/directives.ts';
import { t } from '#core/shared/words.ts';
import { Area, Tabs } from '../parts.tsx';
import { isPicture, keepPicture, PICTURES, pictureUrl, whyNotSent } from '../sync/files.ts';
import { Button, composing, Hang, say, Switch, useLatest } from '../ui/ui.tsx';
import { askedIn, asking, elementOf, PIECES, type Asked } from './Pieces.ts';
import { readAddress } from './Toolbar.tsx';

/** What is wrong with one answer, taken by itself. */
function troubleOf(name: string, { key, label, type }: BlockField, value: string, { grammar }: Blocks): string | null {
  const rule = grammar[name]?.attributes?.[key];
  // An address still being typed is made whole when it is done.
  if (!value || !rule || (type === 'link' && 'href' in readAddress(value))) return null;
  const check = checkDirective(writeMark(name, { [key]: value }), { [name]: { kind: 'block', attributes: { [key]: { ...rule, required: false } } } });
  return check.status === 'bad' ? check.message.replace(key, label || key) : null;
}

export function Picture({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  const files = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const take = (file: File | undefined) => {
    if (!file || !isPicture(file)) return;
    setBusy(true);
    keepPicture(file).then(onChange, (error: unknown) => say(whyNotSent(error), { bad: true })).finally(() => setBusy(false));
  };
  return (
    <div
      className="fill-picture"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}
      onPaste={(event) => { if (event.clipboardData.files[0]) { event.preventDefault(); take(event.clipboardData.files[0]); } }}
    >
      {value && <img src={pictureUrl(value) ?? undefined} alt="" referrerPolicy="no-referrer" />}
      <Area className="field" label={label} placeholder="https://" value={value} onChange={(next) => onChange(next.trim())} />
      <Button icon="upload" label={t('Upload')} disabled={busy} onClick={() => files.current?.click()} />
      <input ref={files} type="file" accept={PICTURES} hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
  );
}

function Answer({ field, value, onChange }: { field: BlockField; value: string; onChange: (value: string) => void }) {
  const { type, options = [], start = '', required } = field;
  const label = field.label || field.key;
  if (type === 'switch') return <Switch label={label} on={(value || start) === 'on'} onChange={(on) => onChange((on ? 'on' : 'off') === (start || 'off') ? '' : on ? 'on' : 'off')} />;
  if (type === 'choice') {
    return options.length < 9
      ? <Tabs label={label} value={value || start} options={options.map((option) => [option, option])} onChange={(next) => onChange(next === value && !required ? '' : next)} />
      : <select className="field" aria-label={label} value={value || start} onChange={(event) => onChange(event.target.value)}><option value="" />{options.map((option) => <option key={option}>{option}</option>)}</select>;
  }
  if (type === 'picture') return <Picture label={label} value={value} onChange={onChange} />;
  return (
    <Area
      className="field"
      label={label}
      lines={type === 'long'}
      placeholder={start || (type === 'list' ? t('Separate with commas') : type === 'link' ? 'https://' : '')}
      value={value}
      onChange={onChange}
      onBlur={type === 'link' && value ? () => { const read = readAddress(value); if ('href' in read && read.href !== value) onChange(read.href); } : undefined}
    />
  );
}

/** The paragraph a mark is, written anew. A value may go over more than one line. */
function write(tr: Transaction, from: number, mark: string): Transaction {
  const { schema } = tr.doc.type;
  const content = mark.split('\n').flatMap((line, index) => [...(index ? [schema.nodes.hardBreak!.create()] : []), ...(line ? [schema.text(line)] : [])]);
  return tr.replaceWith(from + 1, from + tr.doc.nodeAt(from)!.nodeSize - 1, content);
}

function Form({ editor, block, asked, blocks }: { editor: Editor; block: BlockFields; asked: Asked; blocks: Blocks }) {
  const { from, name, text } = asked;
  const given = pairsIn(text);
  const form = React.useRef<HTMLDivElement>(null);
  const set = (key: string, value: string) => {
    const next: Given = { ...given, [key]: value };
    // In the order they are asked in, and what nobody asks for after them.
    const keys = [...block.fields.map((field) => field.key), ...Object.keys(given).filter((other) => !block.fields.some((field) => field.key === other))];
    editor.view.dispatch(write(editor.state.tr, from, writeMark(name, Object.fromEntries(keys.map((one) => [one, next[one] ?? ''])))));
  };
  const leave = useLatest((to: 'on' | 'source' | 'away' | 'gone') => {
    const { tr, schema, doc } = editor.state;
    const size = doc.nodeAt(from)?.nodeSize ?? 0;
    tr.setMeta(PIECES, asking(null));
    const isBlank = !Object.values(given).some(Boolean);
    if (to === 'gone' || (to !== 'source' && isBlank && block.fields.some(({ required }) => required))) {
      // Nothing was said, so there is nothing: only the line it stood on.
      tr.delete(from + 1, from + size - 1);
      if (to !== 'away') tr.setSelection(TextSelection.create(tr.doc, from + 1));
    } else if (to === 'source') tr.setSelection(TextSelection.create(tr.doc, from + size - 1));
    else if (to === 'on') {
      const after = from + size;
      if (after >= tr.doc.content.size) tr.insert(after, schema.nodes.paragraph!.create());
      tr.setSelection(Selection.near(tr.doc.resolve(after), 1)).scrollIntoView();
    }
    editor.view.dispatch(tr);
    if (to !== 'away') editor.view.focus();
  });
  const [element, setElement] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => setElement(elementOf(editor.view, asked.id)), [editor, asked.id]);
  React.useEffect(() => {
    if (!element) return;
    const answers = [...form.current!.querySelectorAll<HTMLElement>('.fill-row :is(textarea, select, .tabs button, .switch)')];
    (answers.find((answer) => answer instanceof HTMLTextAreaElement && !answer.value) ?? answers[0])?.focus({ preventScroll: true });
  }, [element]);
  if (!element) return null;
  return (
    <Hang anchor={element} label={block.label || name} className="fill" onClose={() => leave('away')}>
      <div
        ref={form}
        onKeyDown={(event) => {
          if (composing(event)) return;
          const isDone = event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey));
          const answers = [...form.current!.querySelectorAll<HTMLElement>('.fill-row textarea')];
          const at = answers.indexOf(event.target as HTMLElement);
          const goesOn = event.key === 'Enter' && at >= 0 && !(event.target as HTMLElement).hasAttribute('data-lines');
          if (!isDone && !goesOn) return;
          event.preventDefault();
          event.stopPropagation();
          if (goesOn && !isDone && answers[at + 1]) answers[at + 1]!.focus();
          else leave('on');
        }}
      >
        <div className="fill-top">
          <span>{block.label || name}</span>
          <Button icon="code" label={t('Edit as text')} onClick={() => leave('source')} />
          <Button icon="trash" label={t('Delete')} onClick={() => leave('gone')} />
        </div>
        {block.fields.map((field) => {
          const value = given[field.key] ?? '';
          const trouble = troubleOf(name, field, value, blocks);
          return (
            <div key={field.key} className="fill-row" data-type={field.type} data-bad={trouble ? '' : undefined}>
              <span>{field.label || field.key}</span>
              <div><Answer field={field} value={value} onChange={(next) => set(field.key, next)} />{trouble && <p role="status">{trouble}</p>}</div>
            </div>
          );
        })}
      </div>
    </Hang>
  );
}

export function Fill({ editor, blocks }: { editor: Editor; blocks: Blocks }) {
  const asked = useEditorState({ editor, selector: ({ editor: now }) => askedIn(now.state) });
  const block = asked ? blocks.all.get(asked.name) : null;
  return asked && block ? <Form key={asked.id} editor={editor} block={block} asked={asked} blocks={blocks} /> : null;
}
