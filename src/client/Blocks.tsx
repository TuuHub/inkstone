// The library's own kinds of blocks: what each asks for, and what readers see of it.

import * as React from 'react';

import { builtIn } from '../shared/blocks/builtin.ts';
import { BLOCK_CHECKS, BLOCK_NAME, FIELD_KEY, FIELD_TYPES, FRAME, GIVEN, NEW_BLOCK, troubleIn, type BlockField, type BlockFields, type BlockTrouble, type FieldType } from '../shared/blocks/define.ts';
import { blocksOf, drawFound, drawNode, exampleOf, type DrawnNode } from '../shared/blocks/draw.ts';
import { readBlock, writeBlock, type FileTrouble } from '../shared/blocks/file.ts';
import { promptFor } from '../shared/blocks/guide.ts';
import { pairsIn, writeMark } from '../shared/blocks/read.ts';
import { hostsIn } from '../shared/blocks/safe.ts';
import { STARTS } from '../shared/blocks/starts.ts';
import { checkDirective } from '../shared/text/directives.ts';
import { listed, t } from '../shared/words.ts';
import { api } from './api.ts';
import { cleanHtml } from './editor/clean.ts';
import type { EditorHost } from './editor/host.ts';
import { useHost } from './editor/host.ts';
import { Stage } from './editor/stage.ts';
import { Icon } from './icons.tsx';
import { useBlocks, useWorld, type World } from './library.tsx';
import { Area, Group, Line, SetRow as Row, Tabs } from './parts.tsx';
import { go, Link, to } from './route.ts';
import { isDark, onDark } from './theme.ts';
import { sure } from './ui/Over.tsx';
import { Button, Dialog, Menu, Pop, say, Switch } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
const pageOf = (name: string) => to.settings('blocks', name);
const FORMS = { mark: t('On one line'), lines: t('Line by line'), quote: t('Around text') };
const TYPES: Record<FieldType, string> = {
  text: t('Words@type'), long: t('Long text'), number: t('Number@type'), choice: t('Choice'), switch: t('Switch'), picture: t('Picture'), link: t('Link'), list: t('List@type'),
};

export const BlockIcon = ({ of: { icon } }: { of: Pick<BlockFields, 'icon'> }) => (icon ? <span className="emoji" aria-hidden="true">{icon}</span> : <Icon name="block" />);

/** `name`, or the first of `name-2`, `name-3` … that nobody has. */
function free(name: string, taken: (name: string) => boolean): string {
  let next = name;
  for (let n = 2; taken(next); n += 1) next = `${name.slice(0, 27)}-${n}`;
  return next;
}
/** The same block under another name, also where it speaks of itself. */
const called = (block: BlockFields, name: string): BlockFields => ({ ...block, name, example: block.example.replace(new RegExp(`(^\\s*\\[!|^@)${block.name}(?![\\w-])`, 'gmu'), `$1${name}`) });

function make({ sync, host }: World, block: BlockFields): void {
  const { all } = host.blocks;
  const next = called(block, free(block.name, (other) => all.has(other)));
  // Two of the same name could not be told apart in a menu.
  const names = new Set([...all.values()].map(({ label }) => label));
  for (let n = 2; names.has(next.label); n += 1) next.label = `${block.label} ${n}`;
  sync.createBlock(next);
  go(pageOf(next.name));
}

// --- To an agent and back --------------------------------------------------------------

const lineOf = ({ line, message }: FileTrouble) => (line ? t('Line {line}: {message}', { line, message }) : message);

/**
 * What somebody wants goes out to an agent, and what it made comes in: by the
 * model behind the server when there is one, or else by hand. An agent that is
 * connected puts its own here. `file`: the block to be changed.
 */
function Wish({ file, placeholder, onMade, children }: { file?: string; placeholder: string; onMade: (block: BlockFields) => void; children?: React.ReactNode }) {
  const { library } = useWorld();
  const [wish, setWish] = React.useState('');
  const [bad, setBad] = React.useState<{ file: string; trouble: FileTrouble[] } | null>(null);
  const [working, setWorking] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const take = (text: string): boolean => {
    const read = readBlock(text);
    if (!read) return false;
    const whole = read.block && !read.trouble.length;
    setBad(whole ? null : { file: text, trouble: read.trouble });
    setCopied(false);
    if (whole) { setWish(''); onMade(read.block!); }
    return true;
  };
  const latest = React.useRef(take);
  React.useEffect(() => { latest.current = take; });
  React.useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      if (event.target instanceof Element && event.target.closest('input, textarea:not(.wish > textarea), [contenteditable]')) return;
      if (latest.current(event.clipboardData?.getData('text/plain') ?? '')) event.preventDefault();
    };
    document.addEventListener('paste', paste);
    return () => document.removeEventListener('paste', paste);
  }, []);
  const wanted: [string, string | undefined] = bad ? [`${t('Mend this')}\n${bad.trouble.map(lineOf).join('\n')}`, bad.file] : [wish, file];
  const copy = () => void navigator.clipboard.writeText(promptFor(library.origin || window.location.origin, ...wanted)).then(() => setCopied(true));
  const make = async () => {
    setWorking(true);
    try {
      take(await api.designBlock(...wanted));
    } catch {
      say(t('No answer, try again'), { bad: true });
    } finally {
      setWorking(false);
    }
  };
  const nothing = !bad && !wish.trim();
  const send = () => { if (nothing || working) return; if (library.asks) void make(); else copy(); };
  return (
    <div className="wish" data-working={working || undefined} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); send(); } }}>
      <Area lines label={t('What you want')} placeholder={placeholder} value={wish} onChange={(next) => { setWish(next); setCopied(false); }} />
      {bad?.trouble.slice(0, 3).map((one, index) => <p key={index} className="code-bad" role="status">{lineOf(one)}</p>)}
      <div>
        {children}
        <span role="status">{copied && t('Copied, paste the answer back here')}</span>
        {library.asks && <Button icon="copy" label={t('Copy for an agent')} disabled={nothing} onClick={copy} />}
        <Button kind="main" disabled={nothing || working} onClick={send}>{!library.asks ? t('Copy for an agent') : working ? t('Making it') : bad ? t('Mend@block') : file ? t('Change@block') : t('Make@block')}</Button>
      </div>
    </div>
  );
}

// --- All of them -----------------------------------------------------------------------

function List() {
  const world = useWorld();
  const { blocks: { all } } = useHost();
  const made = useBlocks();
  const files = React.useRef<HTMLInputElement>(null);
  const [taking, setTaking] = React.useState<BlockFields | null>(null);
  const own = [...made].sort((a, b) => (a.label || a.name).localeCompare(b.label || b.name));
  const rest = [...all.values()].filter(({ name }) => !made.some((block) => block.name === name));
  const take = async (file: File | undefined) => {
    if (!file) return;
    const read = readBlock(await file.text());
    if (read?.block && !read.trouble.length) setTaking(read.block);
    else say(read ? lineOf(read.trouble[0]!) : t('This is not a block'), { bad: true });
  };
  const line = (block: BlockFields) => (
    <Link key={block.name} to={pageOf(block.name)} className="set-row block-row">
      <BlockIcon of={block} />
      <span>{block.label || block.name}<code>{block.name}</code></span>
      <Icon name="right" size={12} />
    </Link>
  );
  return (
    <div className="set-sites" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void take(event.dataTransfer.files[0]); }}>
      <Wish placeholder={t('What block would you like? A book, say, with its cover, author and a line on it')} onMade={setTaking}>
        <Pop label={t('New block')} button={(props) => <Button {...props}>{t('By hand')}</Button>}>
          {(close) => <Menu onDone={close} items={STARTS.map(({ id, label, block }) => ({ id, label, hint: FORMS[block.form], run: () => make(world, block) }))} />}
        </Pop>
        <Button onClick={() => files.current?.click()}>{t('Import')}</Button>
        <a className="button" href="/api/blocks/skill" download title={t('For your agent to keep')}>Skill</a>
        <input ref={files} type="file" accept=".html,.md,.txt,text/html" hidden onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ''; }} />
      </Wish>
      {own.length > 0 && <Group name={t('Yours@blocks')}>{own.map(line)}</Group>}
      <Group name={t('Built in')}>{rest.map(line)}</Group>
      {taking && <Take block={taking} onClose={() => setTaking(null)} />}
    </div>
  );
}

/** Somebody else's block, looked at before it is let in. */
function Take({ block, onClose }: { block: BlockFields; onClose: () => void }) {
  const world = useWorld();
  const made = useBlocks();
  const there = made.find(({ name }) => name === block.name);
  const hosts = hostsIn(block.template, block.css, block.frame, block.plain);
  const drawn = useDrawn(block);
  return (
    <Dialog onClose={onClose} className="dialog-block" label={block.label || block.name}>
      <h2>{block.label || block.name}</h2>
      {drawn && <Board drawn={drawn} />}
      {hosts.length > 0 && <p>{t('Connects to {names}', { names: listed(hosts) })}</p>}
      {there && <p>{t('You have a block of this name')}</p>}
      <div>
        <Button onClick={onClose}>{t('Cancel')}</Button>
        {there && <Button kind="plain" onClick={() => { onClose(); make(world, block); }}>{t('Keep both')}</Button>}
        <Button kind="main" onClick={() => { onClose(); if (there) { world.sync.update('block', there.id, block); go(pageOf(block.name)); } else if (world.host.blocks.all.has(block.name)) { world.sync.createBlock(block); go(pageOf(block.name)); } else make(world, block); }}>{there ? t('Replace@block') : t('Add')}</Button>
      </div>
    </Dialog>
  );
}

// --- How it comes out --------------------------------------------------------------------

type Out = DrawnNode & { sheet: string };
function drawExample(block: BlockFields, { songSources, markup }: EditorHost, read: World['readMarkdown']): Out | null {
  const one = blocksOf([block], { directives: {}, code: {} }, songSources);
  const css = new Map<string, string>();
  const drawing = { markup, css, clean: (html: string) => cleanHtml(html, true), song: () => ({ title: 'Clair de lune', artist: 'Claude Debussy', url: 'https://music.apple.com' }) };
  const node = exampleOf(block, read);
  const drawn = block.name === 'music' ? drawFound({ name: 'music', given: { id: '1' } }, one, drawing) : node && drawNode(node, one, drawing);
  return drawn && { ...drawn, sheet: [...css.values()].join('') };
}

/** Its example as it comes out. While something in it is half typed, as it last did. */
function useDrawn(block: BlockFields): Out | null {
  const host = useHost();
  const { readMarkdown } = useWorld();
  const last = React.useRef<Out | null>(null);
  const drawn = React.useMemo(() => drawExample(block, host, readMarkdown), [block, host, readMarkdown]);
  React.useEffect(() => { if (drawn && !drawn.problem) last.current = drawn; });
  return drawn && !drawn.problem ? drawn : last.current;
}

function Board({ drawn, plain, dark }: { drawn: Out; plain?: boolean; dark?: boolean }) {
  const box = React.useRef<HTMLDivElement>(null);
  const stage = React.useRef<Stage | null>(null);
  const theme = React.useRef(dark);
  React.useLayoutEffect(() => {
    stage.current = new Stage(() => theme.current ?? isDark());
    stage.current.element.inert = true;
    box.current!.replaceChildren(stage.current.element);
    return onDark(() => stage.current?.dress());
  }, []);
  React.useLayoutEffect(() => {
    theme.current = dark;
    stage.current!.dress();
    stage.current!.put(plain ? { html: drawn.plain, css: '.page *{margin-block:0 .35em}.page a{color:inherit}' } : { html: drawn.html, css: drawn.sheet });
  }, [drawn, plain, dark]);
  return <div ref={box} className="board" style={dark === undefined ? undefined : { colorScheme: dark ? 'dark' : 'light' }} />;
}

// --- One of them ----------------------------------------------------------------------------

/** Code with its blanks marked. The letters lie under a field with none of its own. */
function Code({ label, value, onChange, trouble, blanks, placeholder }: { label: string; value: string; onChange: (value: string) => void; trouble?: BlockTrouble[]; blanks?: [string, string][]; placeholder?: string }) {
  const field = React.useRef<HTMLTextAreaElement>(null);
  const put = (text: string) => {
    const area = field.current!;
    area.focus();
    // By the browser, so that it can be undone like anything typed.
    if (!document.execCommand('insertText', false, text)) onChange(value.slice(0, area.selectionStart) + text + value.slice(area.selectionEnd));
  };
  return (
    <>
      <div
        className="code"
        onCompositionStart={(event) => { event.currentTarget.dataset.composing = ''; }}
        onCompositionEnd={(event) => { delete event.currentTarget.dataset.composing; }}
        onKeyDown={(event) => {
          if (event.key !== 'Tab' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          put('  ');
        }}
      >
        <pre aria-hidden="true">{value.split(/(\{\{[^}]*\}\})/u).map((part, index) => (index % 2 ? <b key={index}>{part}</b> : part))}{'\n'}</pre>
        <Area ref={field} lines label={label} placeholder={placeholder} value={value} onChange={onChange} />
      </div>
      {trouble?.map(({ line, message }, index) => <p key={index} className="code-bad" role="status">{line ? t('Line {line}: {message}', { line, message }) : message}</p>)}
      {blanks && blanks.length > 0 && <div className="code-blanks">{blanks.map(([text, name]) => <button key={text} type="button" title={text} onMouseDown={(event) => event.preventDefault()} onClick={() => put(text)}>{name}</button>)}</div>}
    </>
  );
}

/** Something to see in the example for a field that was just made. */
const sampleOf = ({ type, label, min = 1, max = 5, options }: BlockField): string => ({
  text: label, long: label, number: String(Math.max(min, Math.min(max, 4))), choice: options?.[0] ?? '', switch: 'on', picture: '', link: 'https://example.com', list: label,
}[type]);

/** What a field is called in the text, changed everywhere it is spoken of. */
function rename(block: BlockFields, from: string, to: string): Partial<BlockFields> {
  const word = new RegExp(`(?<![\\w-])${from}(?![\\w-])`, 'gu');
  const within = (text: string) => text.replace(/\{\{[^}]*\}\}/gu, (blank) => blank.replace(word, to));
  const single = (text: string) => text.replaceAll(`{${from}}`, `{${to}}`);
  return {
    fields: block.fields.map((field) => (field.key === from ? { ...field, key: to } : field)),
    template: within(block.template), plain: within(block.plain), frame: single(block.frame), from: block.from.map(single),
    example: block.example.replace(new RegExp(`(?<![\\w-])${from}(?==)`, 'gu'), to),
  };
}
const exampleWith = ({ form, name, example }: BlockFields, change: Record<string, string>): string => (form === 'mark' ? writeMark(name, { ...pairsIn(example), ...change }) : example);

function Field({ block, field, onChange, fixed }: { block: BlockFields; field: BlockField; onChange: (set: Partial<BlockFields>) => void; fixed: boolean }) {
  const { fields } = block;
  const at = fields.indexOf(field);
  const [open, setOpen] = React.useState(false);
  const { key, label, type } = field;
  const set = (news: Partial<BlockField>, more: Partial<BlockFields> = {}) => {
    const next = Object.fromEntries(Object.entries({ ...field, ...news }).filter(([, value]) => value !== undefined && value !== '' && value !== false)) as unknown as BlockField;
    onChange({ fields: fields.map((other) => (other === field ? { ...next, label: next.label ?? '' } : other)), ...more });
  };
  const move = (to: number) => { const next = fields.filter((other) => other !== field); next.splice(to, 0, field); onChange({ fields: next }); };
  const digits = (value: string) => (value.trim() === '' ? { good: '' } : Number.isFinite(Number(value)) ? { good: value.trim() } : { bad: t('Not a number') });
  const says = listed([
    ...(field.required ? [t('Required')] : []),
    ...(type === 'number' && (field.min !== undefined || field.max !== undefined) ? [field.max === undefined ? `≥ ${field.min}` : field.min === undefined ? `≤ ${field.max}` : `${field.min}–${field.max}`] : []),
    ...(type === 'choice' ? [t('{n} choice|{n} choices', { n: field.options?.length ?? 0 })] : []),
  ]);
  return (
    <div className="set-row block-field">
      <Area label={t('Name')} placeholder={key} value={label} onChange={(next) => set({ label: next.slice(0, 80) })} />
      <div>
        {says && <span className="set-aside">{says}</span>}
        <Pop label={t('Type')} placement="bottom-end" button={(props) => <Button {...props} disabled={fixed}>{TYPES[type]}<Icon name="down" size={12} /></Button>}>
          {(close) => <Menu onDone={close} items={FIELD_TYPES.map((id) => ({ id, label: TYPES[id], checked: id === type, run: () => {
            const next: BlockField = { key, label, type: id, ...(field.required ? { required: true } : {}), ...(id === 'choice' ? { options: field.options ?? [t('One'), t('Two')] } : {}) };
            onChange({ fields: fields.map((other) => (other === field ? next : other)), example: exampleWith(block, { [key]: sampleOf(next) }) });
            if (id === 'choice') setOpen(true);
          } }))} />}
        </Pop>
        <Pop label={label || key} className="block-more" placement="bottom-end" open={open} onOpen={setOpen} button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => (
            <>
              {!fixed && <label><span>{t('Name in the text')}</span><Line
                label={t('Name in the text')}
                value={key}
                check={(next) => (next === key ? { good: key } : !FIELD_KEY.test(next) ? { bad: t('Small latin letters, digits and -') } : fields.some((other) => other.key === next) || GIVEN[block.form].includes(next) ? { bad: t('The name is taken') } : { good: next })}
                onSave={(next) => onChange(rename(block, key, next))}
              /></label>}
              {type === 'choice' && <label data-tall=""><span>{t('Choices')}</span><Area className="field" lines label={t('Choices')} value={(field.options ?? []).join('\n')} onChange={(next) => set({ options: next.split('\n').slice(0, 50) })} onBlur={() => {
                const options = [...new Set((field.options ?? []).map((one) => one.trim()).filter(Boolean))];
                set({ options }, options.includes(pairsIn(block.example)[key] ?? '') ? {} : { example: exampleWith(block, { [key]: options[0] ?? '' }) });
              }} /></label>}
              {type === 'number' && (['min', 'max'] as const).map((end) => <label key={end}><span>{end === 'min' ? t('Least') : t('Most')}</span><Line label={end === 'min' ? t('Least') : t('Most')} value={String(field[end] ?? '')} check={digits} onSave={(next) => set({ [end]: next === '' ? undefined : Number(next) })} /></label>)}
              {type !== 'switch' && type !== 'picture' && <label><span>{t('When empty')}</span><Line label={t('When empty')} value={field.start ?? ''} onSave={(start) => set({ start })} /></label>}
              {type === 'switch' ? <div><span>{t('On at first')}</span><Switch label={t('On at first')} on={field.start === 'on'} onChange={(on) => set({ start: on ? 'on' : '' })} /></div>
                : <div><span>{t('Required')}</span><Switch label={t('Required')} on={field.required ?? false} onChange={(required) => set({ required })} /></div>}
              {!fixed && <Menu
                onDone={close}
                items={[
                  { id: 'up', label: t('Move up'), icon: 'up', disabled: at === 0, run: () => move(at - 1) },
                  { id: 'down', label: t('Move down'), icon: 'down', disabled: at === fields.length - 1, run: () => move(at + 1) },
                  { id: 'gone', label: t('Delete'), icon: 'trash', danger: true, run: () => onChange({ fields: fields.filter((other) => other !== field), example: exampleWith(block, { [key]: '' }) }) },
                ]}
              />}
            </>
          )}
        </Pop>
      </div>
    </div>
  );
}

const isWhole = (block: BlockFields) => (Object.keys(BLOCK_CHECKS) as (keyof BlockFields)[]).every((part) => BLOCK_CHECKS[part](block[part])) && troubleIn(block).length === 0;
const bare = (block: BlockFields) => Object.fromEntries((Object.keys(NEW_BLOCK) as (keyof BlockFields)[]).map((part) => [part, block[part]])) as unknown as BlockFields;

/** The whole of it as one file. Taken over as soon as it reads; a new name when the caret has left. */
function File({ block, onRead, check }: { block: BlockFields; onRead: (block: BlockFields, left: boolean) => void; check: (name: string) => string | null }) {
  const written = writeBlock(block);
  const [text, setText] = React.useState(written);
  const [trouble, setTrouble] = React.useState<FileTrouble[]>([]);
  const mine = React.useRef(written);
  // Changed by somebody else, or by a wish: that is what stands here then.
  React.useEffect(() => {
    if (written === mine.current) return;
    mine.current = written;
    setText(written);
    setTrouble([]);
  }, [written]);
  const read = (next: string, left: boolean) => {
    const { block: made, trouble: wrong } = readBlock(next) ?? { block: null, trouble: [{ line: 1, message: t('Begins with {mark}', { mark: '--- block: … ---' }) }] };
    const taken = made && !wrong.length ? check(made.name) : null;
    setTrouble(taken ? [{ line: 2, message: taken }] : wrong);
    if (!made || wrong.length || taken) return;
    mine.current = writeBlock(made);
    onRead(made, left);
  };
  return (
    <div onBlur={() => { if (!trouble.length && text !== written) read(text, true); }}>
      <Code label={t('Code')} value={text} onChange={(next) => { setText(next); read(next, false); }} trouble={trouble.map((one) => ({ part: 'line', ...one }))} />
    </div>
  );
}

const VIEW = 'block-code';

function One({ name }: { name: string }) {
  const world = useWorld();
  const { sync, host } = world;
  const record = useBlocks().find((block) => block.name === name);
  const kept = React.useMemo(() => builtIn(host.songSources).find((block) => block.name === name), [host.songSources, name]);
  const source = record ?? kept;
  /** What is half typed stays here: texts go on with what last worked. */
  const [half, setHalf] = React.useState<BlockFields | null>(null);
  const block = React.useMemo(() => half ?? (source ? bare(source) : null), [half, source]);
  const [side, setSide] = React.useState<'template' | 'css' | 'frame'>(source?.frame ? 'frame' : 'template');
  const [dark, setDark] = React.useState(isDark);
  const [waiting, setWaiting] = React.useState(0);
  const [asCode, setAsCode] = React.useState(() => localStorage.getItem(VIEW) === 'on');
  const [taking, setTaking] = React.useState<BlockFields | null>(null);
  const drawn = useDrawn(block ?? NEW_BLOCK);
  React.useEffect(() => {
    const wait = window.setTimeout(() => void api.oldLooks(name).then(setWaiting, () => undefined), record ? 900 : 0);
    return () => window.clearTimeout(wait);
  }, [record, name]);
  if (!block) return <p className="set-note">{t('There is no such block')}</p>;

  const set = (news: Partial<BlockFields>) => {
    const next = { ...block, ...news };
    if (!isWhole(next)) { setHalf(next); return; }
    setHalf(null);
    if (record) sync.update('block', record.id, half ? next : news);
    else sync.createBlock(next);
  };
  /** Another one in its place, whoever it is from. */
  const swap = (next: BlockFields) => {
    if (next.name !== name) { setTaking(next); return; }
    const before = bare(source!);
    set(next);
    say(t('Changed'), { action: { label: t('Undo'), run: () => { const there = sync.blocks.find((other) => other.name === name); if (there) sync.update('block', there.id, before); } } });
  };
  const fixed = kept !== undefined;
  const troubles = troubleIn(block);
  const of = (part: BlockTrouble['part']) => troubles.filter((trouble) => trouble.part === part);
  const isTaken = (other: string) => other !== name && host.blocks.all.has(other);
  const add = () => {
    const key = free('text', (other) => block.fields.some((field) => field.key === other) || GIVEN[block.form].includes(other));
    const field: BlockField = { key, label: t('New field'), type: 'text' };
    set({ fields: [...block.fields, field], example: exampleWith(block, { [key]: sampleOf(field) }) });
  };
  const remove = async () => {
    if (!record || !await sure(kept ? t('Back to the built-in one?') : t('Delete {name}?', { name: block.label || name }), kept ? t('Restore') : t('Delete'), kept ? undefined : t('Published posts keep it, texts show its source'))) return;
    setHalf(null);
    sync.remove('block', record.id);
    if (!kept) go(to.settings('blocks'));
  };
  const save = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([writeBlock(block)], { type: 'text/html' }));
    link.download = `${name}.html`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  const inLines = block.form === 'lines' ? [...block.line.matchAll(/\{([a-z][a-z0-9-]*)\}/giu)].map((match) => match[1]!) : [];
  const blanks: [string, string][] = [
    ...(block.form === 'lines' ? [['{{#each lines}}\n{{/each}}', t('Each line')], ...inLines.map((key) => [`{{${key}}}`, key])] : []),
    ...(block.form === 'quote' ? [['{{title}}', t('Title')], ['{{content}}', t('Text inside')], ['{{by}}', t('Signed')]] : []),
    ...block.fields.map(({ key, label, type }) => [type === 'switch' ? `{{#if ${key}}}{{/if}}` : `{{${key}}}`, label || key]),
  ] as [string, string][];
  const example = checkExample(block);
  return (
    <div className="block-page">
      <header>
        <Line label={t('Name')} value={block.label} placeholder={name} onSave={(label) => set({ label: label.slice(0, 80) })} />
        {waiting > 0 && <Button kind="plain" onClick={() => void api.redraw(name).then((n) => { setWaiting(0); say(t('Updated {n} post|Updated {n} posts', { n })); }, failed)}>{t('Update {n} published post|Update {n} published posts', { n: waiting })}</Button>}
        <Tabs label={t('View@block')} value={asCode ? 'code' : 'form'} options={[['form', t('Form@block')], ['code', t('Code')]]} onChange={(view) => { setAsCode(view === 'code'); localStorage.setItem(VIEW, view === 'code' ? 'on' : ''); }} />
        <Pop label={t('More')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => (
            <Menu
              onDone={close}
              items={[
                { id: 'export', label: t('Export'), icon: 'upload', run: save },
                ...(name === 'music' ? [] : [{ id: 'copy', label: t('Duplicate'), icon: 'copy' as const, run: () => make(world, { ...block, label: t('{name} copy', { name: block.label || name }) }) }]),
                ...(record ? [{ id: 'gone', label: kept ? t('Restore') : t('Delete'), ...(kept ? {} : { icon: 'trash' as const }), danger: !kept, apart: true, run: () => void remove() }] : []),
              ]}
            />
          )}
        </Pop>
        <Wish file={writeBlock(block)} placeholder={t('What should be different? Smaller corners, say, and the price on the right')} onMade={swap} />
      </header>
      {taking && <Take block={taking} onClose={() => setTaking(null)} />}

      <div className="block-out">
        <section>
          <h2>{t('Published@out')}<Button icon="sun" label={dark ? t('On a light page') : t('On a dark page')} aria-pressed={dark} onClick={() => setDark(!dark)} /></h2>
          {drawn && <Board drawn={drawn} dark={dark} />}
        </section>
        <section>
          <h2>{t('In feeds and mail')}</h2>
          {drawn && <Board drawn={drawn} plain />}
        </section>
        {name !== 'music' && (
          <section>
            <h2>{t('In the text')}</h2>
            <Code label={t('Example')} value={block.example} onChange={(next) => set({ example: next })} trouble={example ? [{ part: 'line', message: example }] : []} />
          </section>
        )}
      </div>

      {asCode ? (
        <div className="block-in">
          <File
            block={block}
            check={(next) => (next === name ? null : fixed ? t('A built-in one keeps its name') : isTaken(next) ? t('The name is taken') : null)}
            onRead={(next, left) => {
              if (next.name === name) { set(next); return; }
              // Letter by letter it would be another one each time.
              if (!left || !record) return;
              setHalf(null);
              sync.update('block', record.id, called(next, next.name));
              go(pageOf(next.name), 'replace');
            }}
          />
        </div>
      ) : <div className="block-in">
        {!fixed && (
          <Group>
            <Row name={t('Name in the text')}><Line
              label={t('Name in the text')}
              value={name}
              check={(next) => (next === name ? { good: name } : !BLOCK_NAME.test(next) ? { bad: t('Small latin letters, digits and -') } : isTaken(next) ? { bad: t('The name is taken') } : { good: next })}
              onSave={(next) => { if (!record) return; sync.update('block', record.id, called(block, next)); setHalf(null); go(pageOf(next), 'replace'); }}
            /></Row>
            <Row name={t('Icon')}><Line label={t('Icon')} placeholder="emoji" value={block.icon} onSave={(icon) => set({ icon: icon.slice(0, 16) })} /></Row>
            {block.form === 'lines' && <Row name={t('How a line reads')}><Line label={t('How a line reads')} placeholder="{who}: {text}" value={block.line} check={(line) => (/\{[a-z][a-z0-9-]*\}/iu.test(line) ? { good: line } : { bad: t('A line needs a blank, such as {example}', { example: '{text}' }) })} onSave={(line) => set({ line })} /></Row>}
          </Group>
        )}
        {name !== 'music' && (
          <Group name={t('Fields')}>
            {block.fields.map((field, index) => <Field key={index} block={block} field={field} onChange={set} fixed={fixed} />)}
            {!fixed && <div className="set-add"><Button icon="plus" kind="plain" onClick={add}>{t('Add field')}</Button></div>}
          </Group>
        )}
        <section className="set">
          <h2 className="block-sides">{t('Look')}<Tabs label={t('Look')} value={side} options={[['template', 'HTML'], ['css', 'CSS'], ...(fixed ? [] : [['frame', t('Page of a site')] as ['frame', string]])]} onChange={setSide} /></h2>
          {side === 'template' && <Code label="HTML" value={block.template} onChange={(template) => set({ template })} trouble={of('template')} blanks={blanks} />}
          {side === 'css' && <Code label="CSS" value={block.css} onChange={(css) => set({ css })} />}
          {side === 'frame' && (
            <>
              <Row name={t('Address@link')}><Line label={t('Address@link')} placeholder="https://example.com/embed/{id}" value={block.frame} check={(frame) => (!frame || FRAME.test(frame) ? { good: frame } : { bad: t('Begins with https://') })} onSave={(frame) => set({ frame })} /></Row>
              {of('frame').map(({ message }, index) => <p key={index} className="code-bad" role="status">{message}</p>)}
              <Row name={t('Height')}><Line label={t('Height')} placeholder="16:9" value={block.height ? String(block.height) : ''} check={(text) => (text === '' || (Number(text) > 0 && Number(text) <= 4000) ? { good: text } : { bad: t('Not a number') })} onSave={(height) => set({ height: Number(height) || 0 })} /></Row>
            </>
          )}
        </section>
        <Group name={t('More')}>
          {block.form === 'mark' && name !== 'music' && <Row name={t('Addresses it knows')}><Area className="field" lines label={t('Addresses it knows')} placeholder="https://example.com/watch?v={id}" value={block.from.join('\n')} onChange={(text) => set({ from: text.split('\n') })} onBlur={() => set({ from: block.from.map((one) => one.trim()).filter(Boolean) })} /></Row>}
          <Row name={t('Other names')}><Line label={t('Other names')} placeholder={t('Separate with commas')} value={block.words.join(', ')} onSave={(text) => set({ words: text.split(/[,，、]/u).map((word) => word.trim().slice(0, 40)).filter(Boolean).slice(0, 40) })} /></Row>
          <Row name={t('For agents')}><Area className="field" lines label={t('For agents')} value={block.about} onChange={(about) => set({ about: about.slice(0, 2000) })} /></Row>
          <details className="block-plain" open={Boolean(block.plain) && !fixed}>
            <summary>{t('Its own look in feeds and mail')}<Icon name="down" size={12} /></summary>
            <Code label={t('In feeds and mail')} value={block.plain} onChange={(plain) => set({ plain })} trouble={of('plain')} blanks={blanks} />
          </details>
        </Group>
      </div>}
    </div>
  );
}

/** Why the example is not one. */
function checkExample(block: BlockFields): string | null {
  if (block.form === 'lines' || block.name === 'music') return null;
  const first = block.example.trim();
  const { grammar } = blocksOf([block], { directives: {}, code: {} });
  const check = checkDirective(block.form === 'quote' ? first.split('\n')[0]! : first, grammar);
  return check.status === 'ok' && check.directive.name === block.name ? null : check.status === 'bad' ? check.message : t('Begins with {mark}', { mark: `[!${block.name}` });
}

export const Blocks = ({ item }: { item?: string }) => (item ? <One key={item} name={item} /> : <List />);
