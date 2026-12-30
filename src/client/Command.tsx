import * as React from 'react';
import { flushSync } from 'react-dom';

import { isLent, MAIN, langsOf, postOfBody, type Post } from '#core/shared/model.ts';
import { plain, saidIn } from '#core/shared/find.ts';
import { t, titled } from '#core/shared/words.ts';
import { openText } from './editor/here.ts';
import { putLink, targetsIn } from './editor/posts.ts';
import { readAddress } from './editor/Toolbar.tsx';
import { seek } from './FindBar.tsx';
import { newTitled } from './conventions.tsx';
import { archive, copyUrl, newPost } from './actions.ts';
import { useShell } from './shell.ts';
import { DOCS } from './Docs.tsx';
import { Icon, type IconName } from '#ui/icons.tsx';
import { openTo, spaceName, spacesOf } from './spaces.tsx';
import { setSpace } from './SpaceSettings.tsx';
import { allows, languageName, ownName, roomOf, titleOf, useKeptPosts, usePosts, useSettings, useWorld } from './library.tsx';
import { FONT_NAMES } from './look.ts';
import { PostDot } from './parts.tsx';
import { prefer, prefs } from './prefs.ts';
import { go, leaveTo, to, useRoute } from './route.ts';
import { findSettings, openSetting, SECTION_NAMES } from './settings.ts';
import { KEYS, onPage } from './shortcuts.ts';
import { openReport } from './Report.tsx';
import { openShortcuts } from './Shortcuts.tsx';
import { hitOf, readied } from './search.ts';
import { beginSmash, endSmash, isSmashing } from './smash.ts';
import { setTheme } from './theme.ts';
import { beginsAs, iconOf, newAs, templatesOf, titleIn } from './templates.ts';
import { Dialog, Picker, type Choice } from './ui/ui.tsx';

const NO_TEXTS: ReadonlyMap<string, string> = new Map();

interface Act extends Choice { words: string; name: IconName; run: () => void }

/** What is on the panel of a space. The first site always goes out. */
const MANNERS = [t('Publish to site'), t('Manual order'), t('Writing status'), t('Start from template'), t('Writing conventions')];

/** What the page of a post can do too. It has buttons for it, so it is only there for whoever asks by name. */
const ON_POST: [id: string, icon: IconName, words: string][] = [
  ['publish', 'upload', 'publish fabu'], ['preview', 'eye', 'preview yulan'], ['source', 'code', 'markdown source raw yuanma daima 源码'], ['export', 'down-tray', 'export download daochu xiazai 下载'],
  ['history', 'clock', 'versions history banben lishi'], ['panel', 'panel', 'properties fields shuxing ziduan 字段'], ['speech', 'wave', 'speech listen langdu'],
];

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
  const words = plain(query).trim();
  // The text somebody was writing in, unless it can hold no link there.
  const [text] = React.useState(() => { const open = openText(); const line = open?.editor.state.selection.$from.parent; return open?.editor.isFocused && line?.inlineContent && line.type.spec.marks !== '' ? open : null; });
  const address = text && /^(?:https?:\/\/|www\.)/iu.test(words) ? readAddress(query) : null;
  const link = text && address && 'href' in address ? { id: 'link', name: 'link', label: t('Insert link'), words, run: () => {
    const { editor, body, lang } = text;
    editor.view.focus();
    if (editor.state.selection.empty) putLink(editor, targetsIn(world, postOfBody(body), lang).at(address.href) ?? { title: query.trim(), address: address.href });
    else editor.commands.setLink({ href: address.href });
  } } satisfies Act : null;

  const writes = here !== undefined && allows(world, 'write', here);
  /** A note is in one language, as its page shows. */
  const isNote = here !== undefined && !here.keptAs && roomOf(world, here).kind === 'notes';
  const placed = here !== undefined && !isLent(here.space);
  const [room] = openTo(world);
  const find = here && onPage('find');
  const acts: Act[] = [
    ...(here ? [
      ...[...new Set([...langsOf(here), ...(writes && !isNote ? settings.languages : [])])].filter((lang) => lang !== (route.page === 'post' ? route.lang ?? here.lang : ''))
        .map((lang): Act => ({
          id: `lang:${lang}`,
          name: 'split',
          label: langsOf(here).includes(lang) ? t('Switch to {language}', { language: languageName(lang) }) : t('Add {language}', { language: languageName(lang) }),
          words: `language translate translation yuyan qiehuan fanyi 语言 翻译 译文 双语 言語 翻訳 ${lang} ${ownName(lang)} ${languageName(lang).replace('语', '文')}`,
          run: () => {
            if (!langsOf(here).includes(lang)) sync.update('post', here.id, { langs: [...here.langs, lang] });
            go(to.text(here, lang));
          },
        })),
      ...(find ? [{ id: 'find', keys: KEYS.find, name: 'search', label: writes ? t('Find and replace') : find.label, words: 'find search replace chazhao tihuan sousuo 查找 替换', run: () => find.run?.() } satisfies Act] : []),
      ...(!words ? [] : ON_POST.flatMap(([id, name, also]): Act[] => {
        const item = onPage(id);
        if (!item || item.disabled) return [];
        return (item.more ?? [item]).map((one) => ({ id: `post-${id}-${one.id}`, name, keys: one.keys, label: one === item ? item.label : `${item.label} › ${one.label}`, words: also, run: () => one.run?.() }));
      })),
      ...(!placed ? [] : [{ id: 'copy', keys: KEYS.copy, name: 'copy', label: t('Copy link'), words: 'copy url link wangzhi fuzhi', run: () => void copyUrl(world, here) } satisfies Act]),
      ...(!writes || !placed ? [] : [{ id: 'feature', keys: KEYS.pin, name: 'pin', label: here.featured ? t('Unpin') : t('Pin'), words: 'featured pin zhiding', run: () => sync.update('post', here.id, { featured: !here.featured }) } satisfies Act,
      { id: 'list', keys: KEYS.unlisted, name: 'hidden', label: here.visibility === 'public' ? t('Make unlisted') : here.visibility === 'page' ? t('Make a post') : t('Make public'), words: 'unlisted hidden public bugongkai gongkai', run: () => sync.update('post', here.id, { visibility: here.visibility === 'public' ? 'unlisted' : 'public' }) } satisfies Act,
      ...(here.live || here.archivedAt ? [] : [{ id: 'archive', keys: KEYS.archive, name: 'archive', label: t('Archive'), words: 'archive guidang', run: () => { archive(world, [here]); leaveTo(to.shelf('all', here.space)); } } satisfies Act]),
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
    { id: 'report', name: 'comment', label: t('Report a problem'), words: 'report problem bug feedback issue fankui wenti 反馈 问题', run: () => openReport() },
    // One that is turned on right here needs no way to where that could be done too.
    ...findSettings(world, query).filter(({ name }) => name !== t('Markdown mode')).map((found): Act => ({ id: `set:${found.section}:${found.name}`, name: found.icon, label: `${SECTION_NAMES[found.section]} › ${found.name}`, words, run: () => openSetting(found) })),
    // What a space is like is on a panel of its own, which its menu opens.
    ...(words && allows(world, 'manage', 'all') ? spacesOf(world).filter(({ id }) => !isLent(id)).map((space): Act => ({
      id: `space:${space.id}`, name: 'gear', label: `${spaceName(space)} › ${MANNERS.slice(space.id === MAIN ? 1 : 0).find((name) => plain(name).includes(words)) ?? t('Settings')}`,
      words: 'space settings sort order status template conventions kongjian paixu zhuangtai muban yueding shezhi 空间 设置',
      run: () => setSpace(space.id),
    })) : []),
    ...FONT_NAMES.filter(([font]) => font !== (prefs().font ?? settings.font)).map(([font, label]): Act => ({ id: `font:${font}`, name: 'text', label: t('Font: {name}', { name: label }), words: `font ${font} ziti`, run: () => prefer({ font }) })),
    { id: 'smash', name: 'bolt', label: isSmashing() ? t('Turn off smash mode') : t('Turn on smash mode'), words: 'duang smash power impact zhongji 重击 特效 彩蛋', run: () => (isSmashing() ? endSmash() : beginSmash()) },
    { id: 'markdown', name: 'code', label: prefs().markdown ? t('Turn off Markdown mode') : t('Turn on Markdown mode'), words: 'markdown mode typora signs syntax moshi yufa 模式 语法 符号', run: () => prefer({ markdown: !prefs().markdown }) },
    { id: 'light', name: 'sun', label: t('Light'), words: 'light theme qianse', run: () => setTheme('light') },
    { id: 'dark', name: 'moon', label: t('Dark'), words: 'dark theme shense', run: () => setTheme('dark') },
  ];

  // Texts are searched too, from this browser's own copy.
  const [texts, setTexts] = React.useState<ReadonlyMap<string, ReadonlyMap<string, string>>>(new Map());
  // On a new device they come in one after the other, also while somebody looks. Revisions only grow.
  const held = React.useSyncExternalStore(sync.subscribe, () => { let sum = 0; for (const rev of sync.copies().values()) sum += 1 + (rev ?? 0); return sum; });
  const seen = React.useRef(new Map<string, { rev: number | null; text: string }>());
  React.useEffect(() => {
    let current = true;
    void (async () => {
      const copies = sync.copies();
      for (const [body, rev] of copies) {
        // Only what is new: with a thousand of them, reading all for each that comes in would never end.
        if (rev !== null && seen.current.get(body)?.rev === rev) continue;
        const text = await sync.glance(body, (doc) => saidIn(read(doc)));
        seen.current.set(body, { rev, text });
        if (!current) return;
      }
      const found = new Map<string, Map<string, string>>();
      for (const [body, { text }] of seen.current) if (copies.has(body)) {
        const post = postOfBody(body);
        found.set(post, (found.get(post) ?? new Map<string, string>()).set(body, text));
      }
      React.startTransition(() => setTexts(found));
    })();
    return () => { current = false; };
  }, [sync, read, held]);

  // What is kept to be used again is no post, but whoever asks for it by name wants it.
  const all = words ? [...posts, ...kept] : posts;
  const { tags } = sync;
  const looked = React.useMemo(() => {
    const said = (post: Post, of: RegExp) => Object.entries(post).filter(([key, value]) => of.test(key) && typeof value === 'string').map(([, value]) => value).join(' ');
    return new Map(all.map((post) => [post.id, readied({
      names: said(post, /^(?:title|slug)/u),
      about: [said(post, /^excerpt/u), ...post.tags.map((id) => tags.find((tag) => tag.id === id)).map((tag) => (tag ? Object.entries(tag).filter(([key]) => key.startsWith('name')).map(([, name]) => name).join(' ') : ''))].join(' '),
      texts: texts.get(post.id) ?? NO_TEXTS,
    })]));
  }, [posts, words === '', tags, texts]);
  const byDate = (a: Post, b: Post) => b.updatedAt.localeCompare(a.updatedAt);
  const hits = words ? all.flatMap((post) => { const hit = hitOf(query, looked.get(post.id)!, texts.get(post.id)); return hit ? [{ post, hit }] : []; }).sort((a, b) => b.hit.rank - a.hit.rank || byDate(a.post, b.post)) : [];
  const inTitle = words ? hits.filter(({ hit }) => hit.named).map(({ post }) => post) : all.toSorted(byDate);
  const inText = hits.filter(({ hit }) => !hit.named);
  const markOf = (post: Post) => (post.keptAs ? <Icon name={post.keptAs} /> : <PostDot post={post} />);
  // Nothing is called that yet. Where all that is new begins as a template, the template gives the title.
  const make = room && !link && words.length > 1 && !inTitle.length && !beginsAs(world, room.id) ? { id: 'make', icon: <Icon name="compose" />, label: t('New post: {title}', { title: query.trim() }), group: t('Actions') } satisfies Choice : null;
  const actions = acts.filter((act) => !words || plain(`${act.label} ${act.words}`).includes(words));
  // What is called so, or nearly, comes before the texts that only mention it: they come in a moment later, and would slip under an Enter.
  const isCalled = ({ label }: Act) => words !== '' && plain(label).includes(words) && words.length * 2 >= label.length;
  const choices: Choice[] = [
    ...(link ? [link] : []),
    ...(words ? [] : actions.slice(0, here ? 5 : 1).map((act) => ({ ...act, ...(here && { group: titleOf(here) }) }))),
    ...inTitle.slice(0, words ? 8 : 6).map((post) => ({ id: `post:${post.id}`, label: titleOf(post), icon: markOf(post), hint: words && !plain(titleOf(post)).includes(words) ? post.slug : undefined, group: t('Posts') })),
    ...actions.filter(isCalled).map((act) => ({ ...act, group: t('Actions') })),
    ...inText.slice(0, 12).map(({ post, hit: { text } }) => ({ id: `post:${post.id}`, label: titleOf(post), icon: markOf(post), hint: text?.around ?? post.slug, group: t('Text') })),
    ...(words ? actions.filter((act) => !isCalled(act)) : actions.slice(here ? 5 : 1)).map((act) => ({ ...act, group: t('Actions') })),
    ...(make ? [make] : []),
  ].map((choice) => ('name' in choice ? { ...choice, icon: <Icon name={choice.name as IconName} /> } : choice));

  return (
    <Dialog label={t('Commands')} className="dialog-command" onClose={onClose}>
      <Picker
        placeholder={t('Search posts and actions')}
        query={query}
        onQuery={setQuery}
        choices={choices}
        note={choices.length > (make ? 1 : 0) ? null : t('No results')}
        onPick={(id) => {
          // Nothing can be put into a text while this is over it.
          if (id === 'link') { flushSync(onClose); link?.run(); return; }
          onClose();
          if (id.startsWith('post:')) {
            const { post, hit } = hits.find((found) => found.post.id === id.slice(5)) ?? {};
            if (!post || !hit?.text) { go(to.post(id.slice(5))); return; }
            // Straight to where it says so, in the language that says it.
            seek(hit.text.body, hit.text.words);
            go(to.text(post, hit.text.body.split(':')[1] ?? post.lang));
          }
          else if (id === 'make') newTitled(world, room!.id, query.trim());
          else acts.find((act) => act.id === id)?.run();
        }}
      />
    </Dialog>
  );
}
