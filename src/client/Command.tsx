import * as React from 'react';

import { langsOf, postOfBody, type Post } from '../shared/model.ts';
import { archive, copyUrl, newPost } from './actions.ts';
import { Icon, type IconName } from './icons.tsx';
import { languageName, titleOf, usePosts, useSettings, useWorld } from './library.tsx';
import { FONT_NAMES } from './look.ts';
import { PostDot } from './parts.tsx';
import { go, useRoute } from './route.ts';
import { setTheme } from './theme.ts';
import { Dialog, Picker, type Choice } from './ui/ui.tsx';

interface Act extends Choice { words: string; name: IconName; run: () => void }

export function Command({ onClose }: { onClose: () => void }) {
  const world = useWorld();
  const { sync, read } = world;
  const settings = useSettings();
  const route = useRoute();
  const posts = usePosts();
  const [query, setQuery] = React.useState('');
  const here = route.page === 'post' ? posts.find((post) => post.id === route.id) : undefined;
  const words = query.trim().toLowerCase();

  const acts: Act[] = [
    ...(here ? [
      ...[...new Set([...langsOf(here), ...settings.languages])].filter((lang) => lang !== (route.page === 'post' ? route.lang ?? here.lang : ''))
        .map((lang): Act => ({
          id: `lang:${lang}`,
          name: 'split',
          label: langsOf(here).includes(lang) ? `切到${languageName(lang)}` : `加${languageName(lang)}版`,
          words: 'language translate yuyan qiehuan fanyi',
          run: () => {
            if (!langsOf(here).includes(lang)) sync.update('post', here.id, { langs: [...here.langs, lang] });
            go(lang === here.lang ? `/p/${here.id}` : `/p/${here.id}/${lang}`);
          },
        })),
      { id: 'copy', name: 'copy', label: '复制链接', words: 'copy url link wangzhi fuzhi', run: () => void copyUrl(world, here) } satisfies Act,
      { id: 'feature', name: 'pin', label: here.featured ? '取消置顶' : '置顶', words: 'featured pin zhiding', run: () => sync.update('post', here.id, { featured: !here.featured }) } satisfies Act,
      { id: 'list', name: 'hidden', label: here.visibility === 'public' ? '设为不公开' : '设为公开', words: 'unlisted hidden public bugongkai gongkai', run: () => sync.update('post', here.id, { visibility: here.visibility === 'public' ? 'unlisted' : 'public' }) } satisfies Act,
      ...(here.live || here.archivedAt ? [] : [{ id: 'archive', name: 'archive', label: '归档', words: 'archive guidang', run: () => { archive(world, here); go('/'); } } satisfies Act]),
    ] : []),
    { id: 'new', name: 'compose', label: '新文章', words: 'new post xinwenzhang xie', run: () => newPost(world) },
    { id: 'tags', name: 'tag', label: '管理标签', words: 'tags biaoqian', run: () => go('/tags') },
    { id: 'settings', name: 'gear', label: '设置', words: 'settings shezhi agent import ghost daoru passkey', run: () => go('/settings') },
    ...FONT_NAMES.filter(([font]) => font !== settings.font).map(([font, label]): Act => ({ id: `font:${font}`, name: 'text', label: `字体：${label}`, words: `font ${font} ziti`, run: () => sync.set({ font }) })),
    { id: 'light', name: 'sun', label: '浅色', words: 'light theme qianse', run: () => setTheme('light') },
    { id: 'dark', name: 'moon', label: '深色', words: 'dark theme shense', run: () => setTheme('dark') },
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
  const inTitle = posts.filter((post) => !words || names(post).includes(words)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const inText = words.length > 1 ? posts.filter((post) => !inTitle.includes(post) && texts.get(post.id)?.toLowerCase().includes(words)) : [];
  const around = (post: Post) => {
    const text = texts.get(post.id) ?? '';
    const at = text.toLowerCase().indexOf(words);
    return `…${text.slice(Math.max(0, at - 8), at + words.length + 16)}…`;
  };
  const actions = acts.filter((act) => !words || `${act.label} ${act.words}`.toLowerCase().includes(words));
  const choices: Choice[] = [
    ...(words ? [] : actions.slice(0, here ? 5 : 1).map((act) => ({ ...act, group: here ? titleOf(here) : '操作' }))),
    ...inTitle.slice(0, words ? 8 : 6).map((post) => ({ id: `post:${post.id}`, label: titleOf(post), icon: <PostDot post={post} />, hint: post.slug, group: '文章' })),
    ...inText.slice(0, 6).map((post) => ({ id: `post:${post.id}`, label: titleOf(post), icon: <PostDot post={post} />, hint: around(post), group: '正文' })),
    ...(words ? actions : actions.slice(here ? 5 : 1)).map((act) => ({ ...act, group: '操作' })),
  ].map((choice) => ('name' in choice ? { ...choice, icon: <Icon name={choice.name as IconName} /> } : choice));

  return (
    <Dialog label="命令" className="dialog-command" onClose={onClose}>
      <Picker
        placeholder="搜索文章或操作"
        query={query}
        onQuery={setQuery}
        choices={choices}
        note={choices.length ? null : '没有结果'}
        onPick={(id) => {
          onClose();
          if (id.startsWith('post:')) go(`/p/${id.slice(5)}`);
          else acts.find((act) => act.id === id)?.run();
        }}
      />
    </Dialog>
  );
}
