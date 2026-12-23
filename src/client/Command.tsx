import * as React from 'react';

import { isLent, MAIN, langsOf, postOfBody, type Post } from '#core/shared/model.ts';
import { t, titled } from '#core/shared/words.ts';
import { archive, copyUrl, newPost } from './actions.ts';
import { useShell } from './shell.ts';
import { DOCS } from './Docs.tsx';
import { Icon, type IconName } from '#ui/icons.tsx';
import { openTo, spaceName, spacesOf } from './spaces.tsx';
import { setSpace } from './SpaceSettings.tsx';
import { allows, languageName, titleOf, useKeptPosts, usePosts, useSettings, useWorld } from './library.tsx';
import { FONT_NAMES } from './look.ts';
import { PostDot } from './parts.tsx';
import { prefer, prefs } from './prefs.ts';
import { go, to, useRoute } from './route.ts';
import { findSettings, openSetting, SECTION_NAMES } from './settings.ts';
import { KEYS, onPage } from './shortcuts.ts';
import { openShortcuts } from './Shortcuts.tsx';
import { setTheme } from './theme.ts';
import { iconOf, newAs, templatesOf, titleIn } from './templates.ts';
import { Dialog, Picker, type Choice } from './ui/ui.tsx';

interface Act extends Choice { words: string; name: IconName; run: () => void }

/** What is on the panel of a space. The first site always goes out. */
const MANNERS = [t('Publish to site'), t('Manual order'), t('Writing status'), t('Start from template'), t('Writing conventions')];

export function Command({ onClose }: { onClose: () => void }) {
  const world = useWorld();
  const { sync, read } = world;
  const { openHelp } = useShell();
  const settings = useSettings();
  const route = useRoute();
  const posts = usePosts();
  const kept = [...useKeptPosts('template'), ...useKeptPosts('snippet')];
  const [query, setQuery] = React.useState('');
  const here = route.page === 'post' ? posts.find((post) => post.id === route.id) : undefined;
  const words = query.trim().toLowerCase();

  const writes = here !== undefined && allows(world, 'write', here);
  const placed = here !== undefined && !isLent(here.space);
  const [room] = openTo(world);
  const find = here && onPage('find');
  const acts: Act[] = [
    ...(here ? [
      ...[...new Set([...langsOf(here), ...(writes ? settings.languages : [])])].filter((lang) => lang !== (route.page === 'post' ? route.lang ?? here.lang : ''))
        .map((lang): Act => ({
          id: `lang:${lang}`,
          name: 'split',
          label: langsOf(here).includes(lang) ? t('Switch to {language}', { language: languageName(lang) }) : t('Add {language}', { language: languageName(lang) }),
          words: 'language translate yuyan qiehuan fanyi',
          run: () => {
            if (!langsOf(here).includes(lang)) sync.update('post', here.id, { langs: [...here.langs, lang] });
            go(to.text(here, lang));
          },
        })),
      ...(find ? [{ id: 'find', keys: KEYS.find, name: 'search', label: writes ? t('Find and replace') : find.label, words: 'find search replace chazhao tihuan sousuo 查找 替换', run: () => find.run?.() } satisfies Act] : []),
      ...(!placed ? [] : [{ id: 'copy', keys: KEYS.copy, name: 'copy', label: t('Copy link'), words: 'copy url link wangzhi fuzhi', run: () => void copyUrl(world, here) } satisfies Act]),
      ...(!writes || !placed ? [] : [{ id: 'feature', keys: KEYS.pin, name: 'pin', label: here.featured ? t('Unpin') : t('Pin'), words: 'featured pin zhiding', run: () => sync.update('post', here.id, { featured: !here.featured }) } satisfies Act,
      { id: 'list', keys: KEYS.unlisted, name: 'hidden', label: here.visibility === 'public' ? t('Make unlisted') : here.visibility === 'page' ? t('Make a post') : t('Make public'), words: 'unlisted hidden public bugongkai gongkai', run: () => sync.update('post', here.id, { visibility: here.visibility === 'public' ? 'unlisted' : 'public' }) } satisfies Act,
      ...(here.live || here.archivedAt ? [] : [{ id: 'archive', keys: KEYS.archive, name: 'archive', label: t('Archive'), words: 'archive guidang', run: () => { archive(world, here); go(to.shelf()); } } satisfies Act]),
      ]),
    ] : []),
    ...(room ? [{ id: 'new', keys: KEYS.create, name: 'compose', label: t('New post'), words: 'new post xinwenzhang xie', run: () => newPost(world, { space: room.id }) } satisfies Act] : []),
    ...(room && words ? templatesOf(world).map((template): Act => ({ id: `as:${template.id}`, name: iconOf(template), label: t('New from {title}', { title: titled(titleIn(template)) }), words: 'new template moban muban xinjian', run: () => newAs(world, template) })) : []),
    { id: 'templates', name: 'template', label: t('Templates and snippets'), words: 'templates snippets moban muban pianduan', run: () => go(to.templates()) },
    { id: 'tags', keys: KEYS.tags, name: 'tag', label: t('Manage tags'), words: 'tags biaoqian', run: () => go(to.tags()) },
    ...(sync.trash.length ? [{ id: 'trash', name: 'trash', label: t('Trash'), words: 'trash deleted restore huishouzhan shanchu', run: () => go(to.trash()) } satisfies Act] : []),
    { id: 'settings', keys: KEYS.settings, name: 'gear', label: t('Settings'), words: 'settings shezhi', run: () => go(to.settings()) },
    { id: 'help', keys: KEYS.help, name: 'help', label: t('Writing help'), words: 'help syntax markdown yufa bangzhu', run: openHelp },
    ...DOCS.map(([doc, label, name], index): Act => ({ id: `doc:${doc}`, name: index ? name : 'book', label: index ? `${t('Docs')} › ${label}` : t('Docs'), words: 'docs manual help wendang bangzhu', run: () => go(to.doc(doc)) })).slice(0, words ? undefined : 1),
    { id: 'shortcuts', keys: KEYS.guide, name: 'keyboard', label: t('Shortcuts'), words: 'shortcuts keyboard kuaijiejian', run: openShortcuts },
    ...findSettings(world, query).map((found): Act => ({ id: `set:${found.section}:${found.name}`, name: found.icon, label: `${SECTION_NAMES[found.section]} › ${found.name}`, words, run: () => openSetting(found) })),
    // What a space is like is on a panel of its own, which its menu opens.
    ...(words && allows(world, 'manage', 'all') ? spacesOf(world).filter(({ id }) => !isLent(id)).map((space): Act => ({
      id: `space:${space.id}`, name: 'gear', label: `${spaceName(space)} › ${MANNERS.slice(space.id === MAIN ? 1 : 0).find((name) => name.toLowerCase().includes(words)) ?? t('Settings')}`,
      words: 'space settings sort order status template conventions kongjian paixu zhuangtai muban yueding shezhi 空间 设置',
      run: () => setSpace(space.id),
    })) : []),
    ...FONT_NAMES.filter(([font]) => font !== (prefs().font ?? settings.font)).map(([font, label]): Act => ({ id: `font:${font}`, name: 'text', label: t('Font: {name}', { name: label }), words: `font ${font} ziti`, run: () => prefer({ font }) })),
    { id: 'light', name: 'sun', label: t('Light'), words: 'light theme qianse', run: () => setTheme('light') },
    { id: 'dark', name: 'moon', label: t('Dark'), words: 'dark theme shense', run: () => setTheme('dark') },
  ];

  // Texts are searched too, from this browser's own copy.
  const [texts, setTexts] = React.useState<Map<string, string>>(new Map());
  React.useEffect(() => {
    let current = true;
    void (async () => {
      const found = new Map<string, string>();
      for (const body of sync.copies().keys()) {
        const post = postOfBody(body);
        found.set(post, `${found.get(post) ?? ''} ${await sync.glance(body, (doc) => read(doc).textContent)}`);
        if (!current) return;
      }
      setTexts(found);
    })();
    return () => { current = false; };
  }, [sync, read]);

  const names = (post: Post) => Object.entries(post).filter(([key]) => /^(?:title|slug)/u.test(key)).map(([, value]) => value).join(' ').toLowerCase();
  // What is kept to be used again is no post, but whoever asks for it by name wants it.
  const all = words ? [...posts, ...kept] : posts;
  const inTitle = all.filter((post) => !words || names(post).includes(words)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const inText = words.length > 1 ? all.filter((post) => !inTitle.includes(post) && texts.get(post.id)?.toLowerCase().includes(words)) : [];
  const markOf = (post: Post) => (post.keptAs ? <Icon name={post.keptAs} /> : <PostDot post={post} />);
  const around = (post: Post) => {
    const text = texts.get(post.id) ?? '';
    const at = text.toLowerCase().indexOf(words);
    return `…${text.slice(Math.max(0, at - 8), at + words.length + 16)}…`;
  };
  const actions = acts.filter((act) => !words || `${act.label} ${act.words}`.toLowerCase().includes(words));
  const choices: Choice[] = [
    ...(words ? [] : actions.slice(0, here ? 5 : 1).map((act) => ({ ...act, group: here ? titleOf(here) : t('Actions') }))),
    ...inTitle.slice(0, words ? 8 : 6).map((post) => ({ id: `post:${post.id}`, label: titleOf(post), icon: markOf(post), hint: post.slug, group: t('Posts') })),
    ...inText.slice(0, 6).map((post) => ({ id: `post:${post.id}`, label: titleOf(post), icon: markOf(post), hint: around(post), group: t('Text') })),
    ...(words ? actions : actions.slice(here ? 5 : 1)).map((act) => ({ ...act, group: t('Actions') })),
  ].map((choice) => ('name' in choice ? { ...choice, icon: <Icon name={choice.name as IconName} /> } : choice));

  return (
    <Dialog label={t('Commands')} className="dialog-command" onClose={onClose}>
      <Picker
        placeholder={t('Search posts and actions')}
        query={query}
        onQuery={setQuery}
        choices={choices}
        note={choices.length ? null : t('No results')}
        onPick={(id) => {
          onClose();
          if (id.startsWith('post:')) go(to.post(id.slice(5)));
          else acts.find((act) => act.id === id)?.run();
        }}
      />
    </Dialog>
  );
}
