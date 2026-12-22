// Pieces several pages share.

import type { UseQueryResult } from '@tanstack/react-query';
import * as React from 'react';

import { mixWords } from '../shared/merge.ts';
import type { Author, Post } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import type { Permission } from './api.ts';
import { useShell } from './App.tsx';
import { Icon, type IconName } from './icons.tsx';
import { useLastRelease, useNews } from './library.tsx';
import type { Shelf } from './route.ts';
import { pictureUrl } from './sync/files.ts';
import { Button, say } from './ui/ui.tsx';

export function Head({ sideOpen, children }: { sideOpen: boolean; children: React.ReactNode }) {
  const { openSide } = useShell();
  return (
    <header className="head">
      {!sideOpen && <Button icon="sidebar" label={t('Open sidebar')} onClick={openSide} />}
      {children}
    </header>
  );
}

export const SHELF_NAMES: Record<Shelf, string> = { all: t('All posts'), waiting: t('For you'), drafts: t('Drafts'), published: t('Published'), unlisted: t('Unlisted'), archived: t('Archived') };
/** What stands in a part of the list. What was put away is only among its own. */
export const inShelf = (shelf: Exclude<Shelf, 'waiting'>, post: Post): boolean => {
  if (shelf === 'archived' || post.archivedAt) return shelf === 'archived' && Boolean(post.archivedAt);
  return shelf === 'all' || (shelf === 'drafts' ? !post.live : shelf === 'published' ? Boolean(post.live) : post.visibility === 'unlisted');
};

/** When it came out, or was last touched. */
export const dateOf = (post: Post): string => (post.live ? post.publishedAt! : post.updatedAt);
const rank = (post: Post) => (post.archivedAt ? 2 : post.live ? 1 : 0);
/** What is still being written first, then what is out, and in each the latest. */
export const inOrder = (posts: readonly Post[]): Post[] => posts.toSorted((a, b) => rank(a) - rank(b) || dateOf(b).localeCompare(dateOf(a)));

/** Han text is counted by the character, the rest by the word. */
export const lengthOf = (n: number, lang: string) => (/^(?:zh|ja)/u.test(lang) ? t('{n} character|{n} characters', { n }) : t('{n} word|{n} words', { n }));

/** Somebody's picture, or the first letter of their name. */
export function Face({ of: { name, avatar }, size = 20 }: { of: Pick<Author, 'name' | 'avatar'>; size?: number }) {
  const [bad, setBad] = React.useState('');
  return avatar && avatar !== bad
    ? <img className="face" src={pictureUrl(avatar) ?? undefined} width={size} height={size} alt="" referrerPolicy="no-referrer" onError={() => setBad(avatar)} />
    : <span className="face" style={{ width: size, height: size, fontSize: size * 0.5 }} aria-hidden="true">{[...name.trim()][0]?.toUpperCase() ?? ''}</span>;
}

/** A name on the left, what can be set on the right. */
export function Row({ icon, name, field, children }: { icon?: IconName; name: string; field?: string; children: React.ReactNode }) {
  return <div className="prop" data-field={field}><span className="prop-name">{icon && <Icon name={icon} />}<span>{name}</span></span><div className="prop-value">{children}</div></div>;
}

export type Standing = 'draft' | 'live' | 'news' | 'going' | 'trouble' | 'archived';
export const STATE_NAMES: Record<Standing, string> = {
  draft: t('Draft'), live: t('Live'), news: t('Unpublished changes'), going: t('Going live'), trouble: t('Did not go live'), archived: t('Archived'),
};

/** How a post stands with its readers, in one word. */
export function useStanding(post: Post): Standing {
  const news = useNews(post);
  const release = useLastRelease(post.id);
  if (post.archivedAt) return 'archived';
  if (release && post.live?.release === release.id) {
    if (release.state === 'sent') return 'going';
    if (release.state === 'failed' || release.state === 'late') return 'trouble';
  }
  if (!post.live) return 'draft';
  return news ? 'news' : 'live';
}

export function Dot({ state }: { state: Standing }) {
  return (
    <svg className="dot" data-state={state} viewBox="0 0 14 14" width="14" height="14" role="img" aria-label={STATE_NAMES[state]}>
      <circle cx="7" cy="7" r="5.25" />
      {state === 'live' && <path d="m4.6 7.2 1.7 1.7 3.2-3.6" />}
      {(state === 'news' || state === 'trouble') && <circle cx="7" cy="7" r="2" className="dot-in" />}
    </svg>
  );
}

export const PostDot = ({ post }: { post: Post }) => <Dot state={useStanding(post)} />;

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
  const save = () => {
    if (draft === null) { onLeave?.(); return; }
    const checked = check ? check(draft.trim()) : { good: draft.trim() };
    if ('bad' in checked) {
      setBad(checked.bad);
      return;
    }
    if (checked.good !== value) onSave(checked.good);
    setDraft(null);
    onLeave?.();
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
        autoComplete="off"
        autoFocus={autoFocus}
        onChange={(event) => { setBad(null); setDraft(event.target.value); }}
        onBlur={save}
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

/** What the fields of a post are called, by the name before the language. */
export const FIELD_NAMES: Record<string, string> = {
  authors: t('Author'),
  title: t('Title'), excerpt: t('Excerpt'), seoTitle: t('Search title'), seoDescription: t('Search description'), slug: t('Address'), tags: t('Tags'), featured: t('Pin'), visibility: t('Visibility'),
  credits: t('AI credits'), space: t('Space'), under: t('Space'), order: t('Space'), shareImage: t('Cover'), shareImageAlt: t('Cover'), shareImageCaption: t('Cover'), shareImageBy: t('Cover'), canonical: t('Original address'), noindex: t('Indexing'), comments: t('Comments'), langs: t('Language'), publishedAt: t('Date'), archivedAt: t('Archive'), lang: t('Language'),
};

/** Where a place in a line is after others wrote in it. */
function follow(was: string, now: string, at: number): number {
  let start = 0;
  while (start < was.length && was[start] === now[start]) start += 1;
  if (at <= start) return at;
  let end = 0;
  while (end < was.length - start && end < now.length - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end += 1;
  return Math.max(start, at >= was.length - end ? at + now.length - was.length : now.length - end);
}

/** Text that grows with what is in it and is saved as it is typed. */
export function Area({ value, onChange, label, placeholder, lang, className = '', lines, fixed, onDown, onBlur, ref }: {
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
  /** Enter, or ↓ from the end: on to whatever comes next. */
  onDown?: () => void;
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
  React.useLayoutEffect(() => {
    const element = field.current;
    if (!element || CSS.supports('field-sizing', 'content')) return;
    const fit = () => {
      element.style.height = 'auto';
      element.style.height = `${element.scrollHeight}px`;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(element.parentElement!);
    return () => watch.disconnect();
  }, [shown, field]);
  const clean = (text: string) => (lines ? text : text.replace(/\s*\n\s*/gu, ' '));
  return (
    <textarea
      ref={field}
      rows={1}
      lang={lang}
      className={`area ${className}`}
      data-lines={lines || undefined}
      value={shown}
      readOnly={fixed}
      placeholder={placeholder}
      aria-label={label}
      spellCheck={!lang?.startsWith('zh')}
      // Half-typed pinyin is nobody else's business yet.
      onCompositionStart={(event) => { composing.current = true; from.current = value; setDraft(event.currentTarget.value); }}
      onCompositionEnd={(event) => {
        composing.current = false;
        setDraft(null);
        const text = clean(event.currentTarget.value);
        onChange(mixWords(from.current, text, value) ?? text);
      }}
      onSelect={(event) => note(event.currentTarget)}
      onChange={(event) => { note(event.target); if (composing.current) setDraft(event.target.value); else onChange(clean(event.target.value)); }}
      onBlur={onBlur}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229 || lines) return;
        const { selectionStart, selectionEnd, value: text } = event.currentTarget;
        const atEnd = selectionStart === text.length && selectionEnd === text.length;
        if (event.key === 'Enter' || (event.key === 'ArrowDown' && atEnd && onDown)) {
          event.preventDefault();
          onDown?.();
        }
      }}
    />
  );
}

/** One of a few, all of them in sight. */
export function Tabs<Id extends string>({ label, value, options, onChange, className = '' }: {
  label: string;
  value: Id | null;
  options: [Id, string][];
  onChange: (id: Id) => void;
  className?: string;
}) {
  return (
    <div className={`tabs ${className}`} role="group" aria-label={label}>
      {options.map(([id, name]) => <button key={id} type="button" data-id={id} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  );
}

export type Level = Permission;
/** What an agent may do. */
export const MAY: Record<Level, string> = { read: t('Read@may'), suggest: t('Suggest@may'), write: t('Edit@may'), publish: t('Everything@may') };
/** None is lit when it is something in between. */
export const Levels = ({ value, names = MAY, onChange }: { value: Level | null; names?: Record<Level, string>; onChange: (level: Level) => void }) =>
  <Tabs label={t('Permission')} className="levels" value={value} options={Object.entries(names) as [Level, string][]} onChange={onChange} />;

// --- Rows of settings ------------------------------------------------------------

/** A group of rows; named only where a page has more than one. */
export const Group = ({ name, children }: { name?: string; children: React.ReactNode }) => (
  <section className="set" data-name={name}>{name && <h2>{name}</h2>}{children}</section>
);
export const SetRow = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div className="set-row" data-name={name}><span>{name}</span><div>{children}</div></div>
);

/** In place of what the server was asked and did not say. Without a network it comes by itself later. */
export function NoAnswer({ to: asked }: { to: Pick<UseQueryResult, 'data' | 'isError' | 'isPaused' | 'refetch'> }) {
  if (asked.data !== undefined || !(asked.isPaused || asked.isError)) return null;
  return <p className="set-note set-none">{asked.isPaused ? t('Offline') : <>{t('Did not load')}<Button kind="plain" onClick={() => void asked.refetch()}>{t('Try again')}</Button></>}</p>;
}

export function Copied({ name, text }: { name: string; text: string }) {
  return (
    <div className="set-copy">
      <span>{name}</span>
      <code>{text}</code>
      <Button icon="copy" label={t('Copy {name}', { name })} onClick={() => void navigator.clipboard.writeText(text).then(() => say(t('Copied')))} />
    </div>
  );
}
