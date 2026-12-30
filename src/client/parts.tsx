// Pieces several pages share.

import type { UseQueryResult } from '@tanstack/react-query';
import * as React from 'react';

import { authorLook } from '#core/shared/face/address.ts';
import { dayOf, hasSteps, isBack, isDeferred, STAGES, tellsState, type Author, type Post, type Space, type Stage } from '#core/shared/model.ts';
import { listed, t } from '#core/shared/words.ts';
import { mergeText } from '#merge/index.ts';
import { isWords, pairOf, placed, takeTurns } from '#tiptap/pairs.ts';
import type { Permission } from './api.ts';
import { Portrait } from './face/FacePicker.tsx';
import { Icon } from '#ui/icons.tsx';
import { useLastRelease, useNews, useRoom, useToday, useWorld } from './library.tsx';
import { prefs } from './prefs.ts';
import type { Shelf } from './route.ts';
import { Segments } from '#ui/Segments.tsx';
import { Button, CopyButton, day, Menu, moment, Pop, type MenuItem } from './ui/ui.tsx';

export const SHELF_NAMES: Record<Shelf, string> = { all: t('All posts'), waiting: t('For you'), drafts: t('Drafts'), deferred: t('Deferred'), published: t('Published'), pages: t('Pages'), unlisted: t('Unlisted'), archived: t('Archived') };
/** What stands in a part of the list. What was put away is only among its own. */
export const inShelf = (shelf: Exclude<Shelf, 'waiting'>, post: Post, today: string): boolean => {
  if (shelf === 'archived' || post.archivedAt) return shelf === 'archived' && Boolean(post.archivedAt);
  if (shelf === 'deferred' || isDeferred(post, today)) return (shelf === 'deferred' || shelf === 'all') && isDeferred(post, today);
  return shelf === 'all' || (shelf === 'drafts' ? !post.live : shelf === 'published' ? Boolean(post.live) : post.visibility === (shelf === 'pages' ? 'page' : 'unlisted'));
};

/** When it came out, or was last touched. */
export const dateOf = (post: Post): string => (post.live ? post.publishedAt! : post.updatedAt);
const rankOf = (post: Post, steps: boolean) => (post.archivedAt ? 6 : isDeferred(post) ? 5 : post.live ? 4 : post.due ? -1 : steps ? 3 - STAGES.indexOf(post.stage) : 0);
/** Two of the same moment, always the same way round: a browser and the server keep them in orders of their own. */
const byName = (a: Post, b: Post) => (a.id < b.id ? -1 : 1);
/** What is still being written first, the furthest along on top where there are `steps`, then what is out, and in each the latest. What was put off goes by when it is back. */
export function inOrder(posts: readonly Post[], steps = true): Post[] {
  const rank = new Map(posts.map((post) => [post, rankOf(post, steps)]));
  return posts.toSorted((a, b) => rank.get(a)! - rank.get(b)! || (rank.get(a) === 5 && a.deferred.localeCompare(b.deferred)) || (rank.get(a) === -1 && a.due!.at.localeCompare(b.due!.at)) || dateOf(b).localeCompare(dateOf(a)) || byName(a, b));
}
/** What stays in here by when it was begun: a diary is not shuffled by reading it again. */
export const byDay = (posts: readonly Post[]): Post[] => posts.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b));

/** Han text is counted by the character, the rest by the word. */
export const lengthOf = (n: number, lang: string) => (/^(?:zh|ja)/u.test(lang) ? t('{n} character|{n} characters', { n }) : t('{n} word|{n} words', { n }));

/** What an author looks like: as they do here, when they are one of those who sign in. */
export function Face({ of, size = 20 }: { of: Pick<Author, 'id' | 'person' | 'avatar'>; size?: number }) {
  return <Portrait look={authorLook(of, useWorld().library.faces ?? {})} size={size} />;
}

/** One or several authors: their faces, one before the other, and then their names. */
export function Names({ of }: { of: Author[] }) {
  const names = listed(of.map(({ name }) => name || t('Untitled')));
  return <><span className="whose">{of.map((author) => <Face key={author.id} of={author} size={18} />)}</span><span data-whole={of.length > 1 || undefined}>{names}</span></>;
}

/** A name on the left, what can be set on the right. */
export function Row({ name, field, children }: { name: string; field?: string; children: React.ReactNode }) {
  return <div className="prop" data-field={field}><span className="prop-name">{name}</span><div className="prop-value">{children}</div></div>;
}

export type Standing = Stage | 'deferred' | 'due' | 'live' | 'news' | 'going' | 'trouble' | 'archived';
export const STATE_NAMES: Record<Standing, string> = {
  idea: t('Idea'), writing: t('Writing@stage'), revising: t('Revising'), ready: t('Ready'), deferred: t('Deferred'), due: t('Scheduled'), live: t('Live'), news: t('Unpublished changes'), going: t('Going live'), trouble: t('Did not go live'), archived: t('Archived'),
};

/** Until when something is out of the way, or was. */
export const untilWords = (deferred: string): string => (deferred === 'someday' ? t('Deferred')
  : deferred === dayOf() ? t('Deferred until today') : t('Deferred until {day}', { day: day(`${deferred}T00:00`) }));

/** What it is called when it is at that point. What goes nowhere is not ready for anything, only done. */
export const stageName = (stage: Stage, { kind }: Pick<Space, 'kind'>) => (stage === 'ready' && kind === 'notes' ? t('Done@stage') : STATE_NAMES[stage]);

/** How far along a post is, or once it is out how it stands with its readers, in one word. */
export function useStanding(post: Post): Standing {
  const today = useToday();
  const news = useNews(post);
  const release = useLastRelease(post.id);
  const room = useRoom(post);
  if (post.archivedAt) return 'archived';
  if (release && post.live?.release === release.id) {
    if (release.state === 'sent') return 'going';
    if (release.state === 'failed' || release.state === 'late') return 'trouble';
  }
  if (post.due) return post.due.trouble ? 'trouble' : 'due';
  // Only what is to go out can be put off, and only where that is said is it said how far along something is.
  if (!post.live) return room.kind === 'site' && isDeferred(post, today) ? 'deferred' : hasSteps(room) ? post.stage : 'writing';
  return news ? 'news' : 'live';
}

/** How much of its ring is filled: half, three quarters, all of it. */
const FULL: Partial<Record<string, string>> = { writing: 'M8 8V4.2a3.8 3.8 0 0 1 0 7.6z', revising: 'M8 8V4.2A3.8 3.8 0 1 1 4.2 8z', ready: 'M8 4.2a3.8 3.8 0 0 1 0 7.6 3.8 3.8 0 0 1 0-7.6z' };
/** What is over and done with is a whole disc, and so is what went wrong. */
const WHOLE: ReadonlySet<string> = new Set(['live', 'trouble']);

/** How a post stands, by shape and by colour: from grey over yellow and orange to green, blue for what is on its way out, red for what went wrong. */
export function Dot({ state }: { state: Standing | /** Put off, and its day has come. */ 'back' }) {
  return (
    <svg className="dot" data-state={state} viewBox="0 0 16 16" role="img" aria-label={STATE_NAMES[state === 'back' ? 'deferred' : state]}>
      <circle cx="8" cy="8" r="6.25" className={WHOLE.has(state) ? 'dot-whole' : undefined} />
      {FULL[state] && <path d={FULL[state]} className="dot-in" />}
      {(state === 'deferred' || state === 'back') && <path d="M8 4.9V8l2.1 1.4" />}
      {state === 'due' && <path d="M8 11V5.2M5.5 7.5 8 5l2.5 2.5" />}
      {state === 'archived' && <path d="M5.5 8h5" />}
      {state === 'live' && <path d="m5.2 8.2 2 2 3.7-4.2" className="dot-on" />}
      {state === 'trouble' && <path d="M8 4.7v3.9M8 11.2v.1" className="dot-on" />}
      {state === 'news' && <circle cx="8" cy="8" r="2.2" className="dot-in" />}
    </svg>
  );
}

/** Which of the signs a post has: how it stands, and for one that was put off, whether its day has come. */
export function useSign(post: Post): Standing | 'back' {
  const standing = useStanding(post);
  const room = useRoom(post);
  return isBack(post, useToday()) && !post.due && room.kind === 'site' ? 'back' : standing;
}
export function PostDot({ post }: { post: Post }) {
  const sign = useSign(post);
  const room = useRoom(post);
  return tellsState(room) && !(sign === 'writing' && !hasSteps(room)) ? <Dot state={sign} /> : <Icon name="posts" />;
}

/** The same in a word. Only a draft whose day has come says so. */
export function useStandingWords(post: Post): string {
  const standing = useSign(post);
  const room = useRoom(post);
  if (post.due) return post.due.trouble ? t('Did not go out on time') : t('Goes out {when}', { when: moment(post.due.at) });
  if (standing === 'back' || standing === 'deferred') return untilWords(post.deferred);
  if (standing === 'writing' && !hasSteps(room)) return t('Draft');
  return STAGES.includes(standing as Stage) ? stageName(standing as Stage, room) : STATE_NAMES[standing];
}

/**
 * The same in a list, where a sign takes the place of the word: only a day, and what went wrong, are written out.
 * `known`: what the heading over it says already.
 */
export function StandingMark({ post, known = false }: { post: Post; known?: boolean }) {
  const sign = useSign(post);
  const words = useStandingWords(post);
  const room = useRoom(post);
  const until = (sign === 'back' || sign === 'deferred') && post.deferred !== 'someday' ? post.deferred : '';
  const said = sign === 'trouble' ? words : post.due ? moment(post.due.at) : until && (until === dayOf() ? t('Today') : day(`${until}T00:00`));
  if (!said && (known || sign === 'archived' || (sign === 'writing' && !hasSteps(room)))) return null;
  return <span className="entry-mark" data-state={sign} data-tip={words}><Dot state={sign} />{said && <span aria-hidden="true">{said}</span>}<span className="unseen">{words}</span></span>;
}

/** A one-line field that keeps what is typed to itself until it is done. */
export function Line({ value, onSave, label, placeholder, prefix, lang, check, autoFocus, onLeave, ref }: {
  value: string;
  onSave: (value: string) => void;
  label: string;
  placeholder?: string;
  prefix?: string;
  lang?: string;
  /** Says what is wrong with it, or gives it back as it should be. */
  check?: (value: string) => { bad: string } | { good: string };
  autoFocus?: boolean;
  /** Done with, saved or not. */
  onLeave?: () => void;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const [draft, setDraft] = React.useState<string | null>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  const save = (field: HTMLInputElement) => {
    // What is to be pasted is often fetched in another window: the caret is still in here then.
    const left = () => { if (document.activeElement !== field) onLeave?.(); };
    if (draft === null) { left(); return; }
    const checked = check ? check(draft.trim()) : { good: draft.trim() };
    if ('bad' in checked) {
      setBad(checked.bad);
      return;
    }
    if (checked.good !== value) onSave(checked.good);
    setDraft(null);
    left();
  };
  return (
    <span className="line" data-bad={bad ? '' : undefined}>
      {prefix && <span className="line-prefix">{prefix}</span>}
      <input
        ref={ref}
        value={draft ?? value}
        aria-label={label}
        aria-invalid={bad ? true : undefined}
        placeholder={placeholder}
        lang={lang}
        spellCheck={false}
        autoComplete="off" data-1p-ignore=""
        autoFocus={autoFocus}
        onChange={(event) => { setBad(null); setDraft(event.target.value); }}
        onBlur={(event) => save(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape' && draft !== null) {
            event.stopPropagation();
            setBad(null);
            setDraft(null);
          }
        }}
      />
      {bad && <span className="line-bad" role="alert">{bad}</span>}
    </span>
  );
}

export { FIELD_NAMES } from './names.ts';

/** Where a place in a line is after others wrote in it. */
function follow(was: string, now: string, at: number): number {
  let start = 0;
  while (start < was.length && was[start] === now[start]) start += 1;
  if (at <= start) return at;
  let end = 0;
  while (end < was.length - start && end < now.length - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end += 1;
  return Math.max(start, at >= was.length - end ? at + now.length - was.length : now.length - end);
}

/**
 * What a notice at the foot of a post is about, which opens to show it. Looking
 * decides nothing, so it is no button beside those that do. `made`: what came of it.
 */
export function Looks({ mark, words, made, tip, disabled, onOpen }: { mark: React.ReactNode; words: string; made?: string | null; /** When and why, on hover. */ tip?: string; disabled?: boolean; onOpen: () => void }) {
  return (
    <button type="button" className="agent-look" aria-expanded={false} disabled={disabled} data-tip={tip ?? t('Show changes')} onClick={onOpen}>
      {mark}
      <span className="agent-said">
        <span className="agent-line"><span>{words}</span><Icon name="right" /></span>
        {made && <span className="agent-made">{made}</span>}
      </span>
      <span className="unseen">{t('Show changes')}</span>
    </button>
  );
}

/** As high as its lines, where a browser does not do that by itself. */
export function useGrown(field: React.RefObject<HTMLTextAreaElement | null>, shown: string): void {
  React.useLayoutEffect(() => {
    const element = field.current;
    if (!element || CSS.supports('field-sizing', 'content')) return;
    const fit = () => {
      element.style.height = 'auto';
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    let width = element.parentElement!.clientWidth;
    const watch = new ResizeObserver(() => {
      if (width === element.parentElement!.clientWidth) return;
      width = element.parentElement!.clientWidth;
      fit();
    });
    watch.observe(element.parentElement!);
    return () => watch.disconnect();
  }, [shown, field]);
}

/** Text that grows with what is in it and is saved as it is typed. */
export function Area({ value, onChange, label, placeholder, lang, className = '', lines, fixed, onDown, onMore, onBlur, ref }: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  lang?: string;
  className?: string;
  /** Can go over more than one. */
  lines?: boolean;
  /** Only to be read. */
  fixed?: boolean;
  /** Enter, or ↓ from the end: on to whatever comes next. `entered`: by Enter. */
  onDown?: (entered: boolean) => void;
  /** For what is pasted in place of all there is: gives the line that belongs here, once the rest has a place elsewhere. */
  onMore?: (pasted: DataTransfer) => string | null;
  onBlur?: () => void;
  ref?: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const own = React.useRef<HTMLTextAreaElement>(null);
  const field = ref ?? own;
  const composing = React.useRef(false);
  /** What stood here when the composing began. */
  const from = React.useRef(value);
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = draft ?? value;
  // Somebody else may write in it too, and must not take the caret along.
  const caret = React.useRef({ text: value, start: 0, end: 0 });
  const note = (element: HTMLTextAreaElement) => { caret.current = { text: element.value, start: element.selectionStart, end: element.selectionEnd }; };
  React.useLayoutEffect(() => {
    const [element, { text, start, end }] = [field.current, caret.current];
    if (!element || text === shown) return;
    if (document.activeElement === element) element.setSelectionRange(follow(text, shown, start), follow(text, shown, end));
    note(element);
  }, [shown, field]);
  useGrown(field, shown);
  // A quote or a bracket goes around what is chosen, as in a text.
  React.useEffect(() => {
    const element = field.current!;
    const chosen = () => { const { selectionStart: start, selectionEnd: end, selectionDirection: way, value: text } = element; return { start, end, way, text, words: text.slice(start, end) }; };
    type Chosen = ReturnType<typeof chosen>;
    const pairFor = (typed: string | null, { words }: Chosen) => (typed && isWords(words) ? pairOf(typed, prefs().quotes) : null);
    /** `end`: where what stands in the place of the words ends now. */
    const around = (typed: [string, string], { start, way, text, words: were, end: was }: Chosen, end: number) => {
      const { pair, off: there, turn } = placed(typed, text.slice(0, start), were, text.slice(was));
      const words = turn ? takeTurns(were, pair[0]) : were;
      element.setSelectionRange(there ? start - 1 : start, there ? end + 1 : end);
      // The only way to write that ⌘Z knows of.
      document.execCommand('insertText', false, there ? words : pair.join(words));
      const from = start + (there ? -1 : 1);
      element.setSelectionRange(from, from + words.length, way);
    };
    const put = (event: InputEvent) => {
      const now = chosen();
      const pair = event.inputType === 'insertText' && event.cancelable && !event.isComposing ? pairFor(event.data, now) : null;
      if (!pair) return;
      event.preventDefault();
      around(pair, now, now.end);
    };
    // Some keyboards compose even a sign. It takes the place of the words, and they come back once it is there.
    let before: Chosen | null = null;
    const begin = () => { before = chosen(); };
    const end = ({ data }: CompositionEvent) => {
      const was = before;
      const pair = was && pairFor(data, was);
      before = null;
      if (pair) window.setTimeout(() => { if (element.value === was.text.slice(0, was.start) + data + was.text.slice(was.end)) around(pair, was, was.start + data.length); });
    };
    element.addEventListener('beforeinput', put);
    element.addEventListener('compositionstart', begin);
    element.addEventListener('compositionend', end);
    return () => {
      element.removeEventListener('beforeinput', put);
      element.removeEventListener('compositionstart', begin);
      element.removeEventListener('compositionend', end);
    };
  }, [field]);
  const clean = (text: string) => (lines ? text : text.replace(/\s*\n\s*/gu, ' '));
  return (
    <textarea
      ref={field}
      rows={1}
      lang={lang}
      // It goes by the first letter, whatever language the post says it is in.
      dir="auto"
      className={`area ${className}`}
      data-lines={lines || undefined}
      value={shown}
      readOnly={fixed}
      placeholder={placeholder}
      aria-label={label}
      spellCheck={prefs().spell && !/^(?:zh|ja)/u.test(lang ?? '')}
      // Half-typed pinyin is nobody else's business yet.
      onCompositionStart={(event) => { composing.current = true; from.current = value; setDraft(event.currentTarget.value); }}
      onCompositionEnd={(event) => {
        composing.current = false;
        setDraft(null);
        const text = clean(event.currentTarget.value);
        onChange(mergeText(from.current, text, value) ?? text);
      }}
      onSelect={(event) => note(event.currentTarget)}
      onChange={(event) => { note(event.target); if (composing.current) setDraft(event.target.value); else onChange(clean(event.target.value)); }}
      onPaste={(event) => {
        const { value: here, selectionStart, selectionEnd } = event.currentTarget;
        const first = selectionStart === 0 && selectionEnd === here.length ? onMore?.(event.clipboardData) : null;
        if (!first) return;
        event.preventDefault();
        onChange(first);
      }}
      onBlur={onBlur}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229 || lines) return;
        const { selectionStart, selectionEnd, value: text } = event.currentTarget;
        const atEnd = selectionStart === text.length && selectionEnd === text.length;
        if (event.key === 'Enter' || (event.key === 'ArrowDown' && atEnd && onDown)) {
          event.preventDefault();
          onDown?.(event.key === 'Enter');
        }
      }}
    />
  );
}

export { Segments as Tabs };

export type Level = Permission;
/** What an agent may do. */
export const MAY: Record<Level, string> = { read: t('Read@may'), suggest: t('Suggest@may'), write: t('Edit@may'), publish: t('Full@may') };
/** None is lit when it is something in between. */
export const Levels = ({ value, names = MAY, onChange }: { value: Level | null; names?: Record<Level, string>; onChange: (level: Level) => void }) =>
  <Segments label={t('Permission')} className="levels" value={value} options={Object.entries(names) as [Level, string][]} onChange={onChange} />;

// --- Rows of settings ------------------------------------------------------------

export { Choose, Group, SetRow } from '#ui/Rows.tsx';

/** One of several: its id, its name, what is drawn before it, and whether it begins a new part of them. */
export type Any<Id extends string = string> = readonly [Id, string, MenuItem['icon'], boolean?];
/** Any of several, behind a button that says which. The menu stays while they are ticked. `always`: what is among them in any case. `long`: so many that it says how many are not ticked. */
export function ChooseAny<Id extends string>({ label, on, options, named, always, long, onChange }: {
  label: string;
  on: Readonly<Record<Id, boolean>>;
  options: readonly Any<Id>[];
  /** They are names somebody gave, which stay as they are written. */
  named?: boolean;
  /** What is there whatever is ticked. */
  always?: string;
  long?: boolean;
  onChange: (id: Id, on: boolean) => void;
}) {
  // The first name begins the line, and the others are in the middle of it.
  const [first, ...more] = [...(always ? [always] : []), ...options.filter(([id]) => on[id]).map(([, name]) => name)];
  const said = more.length + 1 === options.length + (always ? 1 : 0) ? t('All@any') : long ? t('{n} hidden', { n: options.filter(([id]) => !on[id]).length }) : first === undefined ? t('Off') : more.length > 1 ? t('{name} and {n} more', { name: first, n: more.length }) : listed([first, ...more.map((name) => (named ? name : name.toLowerCase()))]);
  return (
    <Pop label={label} placement="bottom-end" button={(props) => <Button kind="plain" {...props}><span className="choose">{said}</span><Icon name="down" small /></Button>}>
      {() => <Menu many onDone={() => {}} items={options.map(([id, name, icon, apart]) => ({ id: `is-${id}`, label: name, icon, apart, checked: on[id], run: () => onChange(id, !on[id]) }))} />}
    </Pop>
  );
}

type Asked = Pick<UseQueryResult, 'data' | 'isError' | 'isPaused' | 'isFetching' | 'failureCount' | 'refetch'>;
/** In the settings, where an answer will stand that is on its way: what is under it waits, so that it isn't pushed away from whoever looks at it. */
export const Comes = ({ of: { data, isFetching, isPaused, failureCount } }: { of: Asked }) => data === undefined && isFetching && !isPaused && failureCount === 0 && <i className="comes" />;

/** In place of what the server was asked and did not say. Without a network it comes by itself later. */
export function NoAnswer({ to: asked }: { to: Asked }) {
  if (asked.data === undefined && !asked.isPaused && !asked.isError) return <Comes of={asked} />;
  if (asked.data !== undefined || !(asked.isPaused || asked.isError)) return null;
  return <p className="set-note set-none">{asked.isPaused ? t('Offline') : <>{t('Did not load')}<Button kind="plain" onClick={() => void asked.refetch()}>{t('Try again')}</Button></>}</p>;
}

export function Copied({ name, text }: { name: string; text: string }) {
  return (
    <div className="set-copy">
      <span>{name}</span>
      <code>{text}</code>
      <CopyButton label={t('Copy {name}', { name })} text={text} />
    </div>
  );
}
