import * as React from 'react';

import { langsOf, SLUG, slugify, type Tag } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { languageName, usePosts, useSettings, useStatus, useTags, useWorld } from './library.tsx';
import { Head, useLarge } from './Head.tsx';
import { Entries, howListed } from './Posts.tsx';
import { Line, Row } from './parts.tsx';
import { usePrefs } from './prefs.ts';
import { go, Link, to } from './route.ts';
import { rowKeys, usePageKeys } from './shortcuts.ts';
import { nameTag, tagMenu, takeNaming, useTagCounts } from './tags.ts';
import { openMenu } from '#ui/Over.tsx';
import { NARROW, useMedia, Button, Menu, Pop } from './ui/ui.tsx';

export function Tags({ sideOpen }: { sideOpen: boolean }) {
  const world = useWorld();
  const narrow = useMedia(NARROW);
  const status = useStatus();
  const counts = useTagCounts();
  const [middle, large] = useLarge(t('Tags'));
  const tags = useTags().toSorted((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  return (
    <>
      <Head sideOpen={sideOpen} middle={middle} end={<Button icon="plus" kind="plain" label={t('New tag')} onClick={() => nameTag(world.sync.createTag({ name: t('New tag'), slug: '' }))}>{!narrow && t('New tag')}</Button>}>
        {!narrow && <h1 className="head-title">{t('Tags')}</h1>}
      </Head>
      <div className="scroll">
        {narrow && <h1 ref={large} className="shelf">{t('Tags')}</h1>}
        {tags.length === 0 ? <div className="blank"><p>{status !== 'starting' && t('No tags yet')}</p></div> : (
          <ul className="tag-list">
            {tags.map((tag) => (
              <li key={tag.id} {...rowKeys(() => tagMenu(world, tag), tag.name)} onContextMenu={(event) => openMenu(event, tagMenu(world, tag), tag.name)}>
                <Icon name="tag" />
                <Link to={to.tag(tag.id)}>{tag.name}</Link>
                {tag.slug !== tag.name && <span className="tag-slug">{tag.slug}</span>}
                <span className="tag-count">{t('{n} post|{n} posts', { n: counts.get(tag.id) ?? 0 })}</span>
                <Pop label={tag.name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
                  {(close) => <Menu items={tagMenu(world, tag)} onDone={close} />}
                </Pop>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

/** One tag: what it is called, and what is under it. */
export function TagPage({ id, sideOpen }: { id: string; sideOpen: boolean }) {
  const tag = useTags().find((entry) => entry.id === id);
  const status = useStatus();
  if (tag) return <Open tag={tag} sideOpen={sideOpen} />;
  return (
    <>
      <Head sideOpen={sideOpen}>{null}</Head>
      {status !== 'starting' && <div className="blank" data-late=""><p>{t('No such tag')}</p><Button kind="plain" onClick={() => go(to.tags())}>{t('Tags')}</Button></div>}
    </>
  );
}

function Open({ tag, sideOpen }: { tag: Tag; sideOpen: boolean }) {
  const world = useWorld();
  const { sync } = world;
  const prefs = usePrefs();
  const { languages, translate } = useSettings();
  const all = usePosts();
  const tags = useTags();
  const posts = all.filter((post) => post.tags.includes(tag.id));
  // A name per language that is in use somewhere.
  const others = [...new Set([...languages.slice(1).filter((lang) => translate || all.some((post) => langsOf(post).includes(lang))), ...Object.keys(tag).filter((key) => key.startsWith('name:') && tag[key as `name:${string}`]).map((key) => key.slice(5))])];
  const name = React.useRef<HTMLInputElement>(null);
  const narrow = useMedia(NARROW);
  const [middle, large] = useLarge(tag.name);
  const hold = React.useCallback((node: HTMLInputElement | null) => { name.current = node; large(node); }, [large]);
  usePageKeys(() => tagMenu(world, tag).filter(({ id }) => id !== 'open').map((item) => (item.id === 'name' ? { ...item, run: () => { name.current?.focus(); name.current?.select(); } } : item)));
  React.useEffect(() => {
    if (!takeNaming(tag.id)) return;
    name.current?.focus();
    name.current?.select();
  }, [tag.id]);
  const readSlug = (text: string) => {
    if (!SLUG.test(text)) return { bad: t('Only lowercase letters, numbers and hyphens') };
    return tags.some((other) => other.id !== tag.id && other.slug === text) ? { bad: t('Taken') } : { good: text };
  };
  return (
    <>
      <Head
        sideOpen={sideOpen}
        back={narrow ? to.tags() : undefined}
        middle={middle}
        end={(
          <Pop label={t('More')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
            {(close) => <Menu items={tagMenu(world, tag).filter((item) => item.id === 'new' || item.id === 'delete').map((item, index) => ({ ...item, apart: index > 0 }))} onDone={close} />}
          </Pop>
        )}
      >
        {!narrow && <><Link to={to.tags()} className="head-up">{t('Tags')}</Link><Icon name="right" size={12} /><h1 className="head-title">{tag.name}</h1></>}
      </Head>
      <div className="scroll">
        <div className="entries tag-page" {...howListed(prefs)}>
          <Line
            ref={hold}
            label={t('Name')}
            value={tag.name}
            check={(text) => (text ? { good: text } : { bad: t('Cannot be empty') })}
            onSave={(text) => sync.update('tag', tag.id, { name: text, ...(tag.slug ? {} : { slug: slugify(text) }) })}
          />
          <div className="tag-fields">
            <Row icon="link" name={t('Address')}><Line label={t('Address')} value={tag.slug} check={readSlug} onSave={(slug) => sync.update('tag', tag.id, { slug })} /></Row>
            {others.map((lang) => (
              <Row key={lang} icon="tongue" name={languageName(lang)}>
                <Line label={languageName(lang)} lang={lang} placeholder={t('Add')} value={tag[`name:${lang}`] ?? ''} onSave={(text) => sync.update('tag', tag.id, { [`name:${lang}`]: text })} />
              </Row>
            ))}
          </div>
          {posts.length ? <Entries posts={posts} /> : <p className="tag-none">{t('Nothing here yet')}</p>}
        </div>
      </div>
    </>
  );
}
