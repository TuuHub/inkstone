// The languages of a post: those it comes in, how far each one is, and how it comes in more.

import * as React from 'react';

import { madeFrom, MODEL } from '#core/shared/behind.ts';
import { bodyId, isKeptBack, langsOf, MOST_LANGS, type Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { languageName, ownName, useSettings, useWorld, type Reading } from './library.tsx';
import { offers, threadsIn } from './Margin.tsx';
import { go, to } from './route.ts';
import { begin, catchUp, useGoing, useHelper, waitsFor } from './Translation.tsx';
import { Button, Hang, Menu, Picker, type MenuItem } from './ui/ui.tsx';

const LANGUAGES = [
  'zh', 'zh-Hant', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'uk', 'pl', 'cs', 'sv', 'da', 'nb', 'fi', 'hu', 'ro', 'el', 'tr',
  'ar', 'he', 'fa', 'hi', 'bn', 'ta', 'th', 'vi', 'id', 'ms', 'tl',
];

export function PickLanguage({ without, onPick }: { without: string[]; onPick: (lang: string) => void }) {
  const [query, setQuery] = React.useState('');
  const words = query.trim().toLowerCase();
  const found = LANGUAGES.filter((code) => !without.includes(code) && `${code} ${ownName(code)} ${languageName(code)}`.toLowerCase().includes(words));
  return (
    <Picker
      placeholder={t('Search languages')}
      query={query}
      onQuery={setQuery}
      note={found.length ? null : t('No results')}
      choices={found.map((code) => ({ id: code, label: ownName(code), hint: ownName(code) === languageName(code) ? undefined : languageName(code) }))}
      onPick={onPick}
    />
  );
}

/** The languages it could come in as well: those of the library at once, and any other by its name. */
export function useMoreLanguages(post: Post, onOther: () => void): { item: MenuItem; pick: (code: string) => void } {
  const world = useWorld();
  const { languages } = useSettings();
  const helper = useHelper(post);
  const add = (codes: string[]) => world.sync.update('post', post.id, { langs: [...post.langs, ...codes] });
  const pick = (code: string) => { add([code]); go(to.text(post, code)); };
  const room = MOST_LANGS - post.langs.length;
  const near = languages.filter((code) => !langsOf(post).includes(code)).slice(0, Math.max(room, 0));
  return {
    pick,
    item: {
      id: 'add-language',
      label: t('Add translation'),
      icon: 'plus',
      apart: true,
      disabled: room <= 0,
      more: [
        ...near.map((code) => ({ id: `add-${code}`, label: ownName(code), hint: ownName(code) === languageName(code) ? undefined : languageName(code), run: () => pick(code) })),
        ...(helper && near.length > 1 ? [{
          id: 'add-all', label: t('Have {name} translate into all {n}', { name: helper.name, n: near.length }), icon: 'tongue' as const, apart: true, run: () => { add(near); begin(world, post, helper, near, () => true); },
        }] : []),
        { id: 'add-other', label: t('Other languages…'), icon: 'search', apart: near.length > 0, run: onOther },
      ],
    },
  };
}

/** The language in sight. The others it comes in are behind it, each with how far it is, and after them what can be done for all of them at once. */
export function Languages({ post, lang, reading, writes, narrow }: { post: Post; lang: string; reading: Reading; writes: boolean; narrow: boolean }) {
  const world = useWorld();
  const { sync } = world;
  const helper = useHelper(post);
  const going = useGoing();
  const remarks = React.useSyncExternalStore(sync.subscribe, () => sync.remarks);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [open, setOpen] = React.useState<'menu' | 'pick' | null>(null);
  const { item, pick } = useMoreLanguages(post, () => setOpen('pick'));
  const all = langsOf(post);
  if (all.length < 2) return null;

  const others = all.filter((code) => code !== post.lang).map((code) => {
    const threads = threadsIn(remarks, bodyId(post, code));
    const text = reading.texts[code];
    const asked = waitsFor(threads);
    const offered = threads.filter((thread) => thread.first.by === MODEL && offers(thread)).length;
    const busy = going.has(bodyId(post, code));
    return {
      code,
      isEmpty: Boolean(text?.empty),
      isBusy: busy,
      /** There is something to do for it that nobody is doing yet. */
      isLeft: Boolean(text && (text.empty || text.behind)) && !busy && !asked && !offered,
      hint: busy ? t('Translating') : offered ? t('{n} suggestion|{n} suggestions', { n: offered }) : asked && (text?.empty || text?.behind) ? t('Waiting for {name}', { name: asked })
        : text?.empty ? t('Not written yet') : text?.behind ? t('Original changed') : isKeptBack(post, code) ? t('Kept back') : undefined,
    };
  });
  const left = others.filter(({ isLeft }) => isLeft);
  const names = { name: helper?.name ?? '', n: left.length };
  const items: MenuItem[] = [
    ...all.map((code) => ({ id: code, label: ownName(code), checked: code === lang, hint: others.find((other) => other.code === code)?.hint, run: () => go(to.text(post, code)) })),
    ...(writes && helper && left.length ? [{
      id: 'all',
      label: left.length === 1 && left[0]!.code === lang ? left[0]!.isEmpty ? t('Have {name} translate it', names) : t('Have {name} update it', names)
        : left.every(({ isEmpty }) => isEmpty) ? t('Have {name} translate {n} language|Have {name} translate {n} languages', names)
        : left.some(({ isEmpty }) => isEmpty) ? t('Have {name} translate and update {n} languages', names)
          : t('Have {name} update {n} language|Have {name} update {n} languages', names),
      icon: 'tongue' as const,
      apart: true,
      run: () => begin(world, post, helper, left.map(({ code }) => code), (code) => left.some((one) => one.code === code && one.isEmpty)),
    }] : []),
    ...(writes ? [item] : []),
    // One from before this was noted, or brought in from elsewhere.
    ...(writes && lang !== post.lang && reading.texts[lang] && !reading.texts[lang].empty && !madeFrom(post, lang) ? [{
      id: 'watch', label: t('Tell me when the original changes'), icon: 'bell' as const, apart: true, run: () => sync.update('post', post.id, catchUp(lang, reading.marks)),
    }] : []),
  ];
  /** Another one than that in sight, which says so itself. */
  const isBehind = all.some((code) => code !== lang && reading.texts[code]?.behind) || undefined;
  const isBusy = others.some((other) => other.isBusy);
  const props = {
    'ref': setAnchor,
    'aria-label': [t('Language'), ownName(lang), ...(isBusy ? [t('Translating')] : isBehind ? [t('Original changed')] : [])].join(' '),
    'aria-haspopup': 'dialog' as const,
    'aria-expanded': open !== null,
    'data-behind': isBehind,
    'data-going': isBusy || undefined,
    'onClick': () => setOpen(open ? null : 'menu'),
  };
  const close = () => setOpen(null);
  return (
    <>
      {narrow
        ? <button type="button" {...props}><Icon name="tongue" /><span lang={lang}>{ownName(lang)}</span></button>
        : <Button icon="tongue" {...props}><span lang={lang}>{ownName(lang)}</span></Button>}
      {open === 'menu' && anchor && <Hang key="menu" anchor={anchor} label={t('Language')} onClose={close}><Menu items={items} onDone={close} /></Hang>}
      {open === 'pick' && anchor && <Hang key="pick" anchor={anchor} label={t('Add translation')} className="hang-picker" onClose={close}><PickLanguage without={all} onPick={(code) => { close(); pick(code); }} /></Hang>}
    </>
  );
}
