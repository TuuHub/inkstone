import * as React from 'react';

import { langsOf, SLUG, slugify, type Tag } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { languageName, usePosts, useSettings, useStatus, useTags, useWorld } from './library.tsx';
import { Head, useLarge } from './Head.tsx';
import { Entries, howListed } from './Posts.tsx';
import { Line, Row } from './parts.tsx';
import { OnePicture } from './Pictures.tsx';
import { usePrefs } from './prefs.ts';
import { go, Link, to, useUntilLeft } from './route.ts';
import { rowKeys, usePageKeys } from './shortcuts.ts';
import { pictureUrl } from './sync/files.ts';
import { mayPicture, nameTag, setPicture, tagMenu, takeNaming, useTagCounts } from './tags.ts';
import { openMenu } from '#ui/Over.tsx';
import { Img, inSmall } from './ui/Img.tsx';
import { NARROW, useMedia, Button, Menu, Pop } from './ui/ui.tsx';

/** What stands behind its name, as far as it can be opened. */
function Picture({ tag }: { tag: Tag }) {
  const [bad, setBad] = React.useState<string | null>(null);
  const src = pictureUrl(tag.image);
  if (!src || bad === src) return <span className="tag-picture"><Icon name="image" small /></span>;
  return <Img className="tag-picture" src={inSmall(src)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBad(src)} />;
}

function Choose({ tag, onClose }: { tag: Tag; onClose: () => void }) {
  const world = useWorld();
  return <OnePicture label={t('Choose a background')} onClose={onClose} onChoose={({ src, by }) => setPicture(world, tag, { image: src, imageBy: by })} />;
}

export function Tags({ sideOpen }: { sideOpen: boolean }) {
  const world = useWorld();
  const narrow = useMedia(NARROW);
  const status = useStatus();
  const counts = useTagCounts();
  const [middle, large] = useLarge(t('Tags'));
  const [picking, setPicking] = React.useState<Tag | null>(null);
  const tags = useTags().toSorted((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || a.name.localeCompare(b.name));
  // A row has a place for one as soon as any of them has a picture.
  const pictured = tags.some(({ image }) => image);
  const menu = (tag: Tag) => tagMenu(world, tag, () => setPicking(tag));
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
              <li key={tag.id} {...rowKeys(() => menu(tag), tag.name)} onContextMenu={(event) => openMenu(event, menu(tag), tag.name)}>
                {pictured && <Picture tag={tag} />}
                <Link to={to.tag(tag.id)}>{tag.name}</Link>
                <span className="tag-count" data-tip={t('{n} post|{n} posts', { n: counts.get(tag.id) ?? 0 })}>{counts.get(tag.id) ?? 0}</span>
                <Pop label={tag.name} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
                  {(close) => <Menu items={menu(tag)} onDone={close} />}
                </Pop>
              </li>
            ))}
          </ul>
        )}
      </div>
      {picking && <Choose tag={picking} onClose={() => setPicking(null)} />}
    </>
  );
}

/** One tag: what it is called, and what is under it. */
export function TagPage({ id, sideOpen }: { id: string; sideOpen: boolean }) {
  const tag = useUntilLeft(`/tags/${id}`, useTags().find((entry) => entry.id === id));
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
  const [picking, setPicking] = React.useState(false);
  const pictures = mayPicture(world);
  const [middle, large] = useLarge(tag.name);
  const hold = React.useCallback((node: HTMLInputElement | null) => { name.current = node; large(node); }, [large]);
  usePageKeys(() => tagMenu(world, tag, () => setPicking(true)).filter(({ id }) => id !== 'open').map((item) => (item.id === 'name' ? { ...item, run: () => { name.current?.focus(); name.current?.select(); } } : item)));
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
        {!narrow && <><Link to={to.tags()} className="head-up">{t('Tags')}</Link><Icon name="right" small /><h1 className="head-title">{tag.name}</h1></>}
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
            <Row name={t('Address')}><Line label={t('Address')} placeholder={t('Add')} value={tag.slug} check={readSlug} onSave={(slug) => sync.update('tag', tag.id, { slug })} /></Row>
            {others.map((lang) => (
              <Row key={lang} name={languageName(lang)}>
                <Line label={languageName(lang)} lang={lang} placeholder={t('Add')} value={tag[`name:${lang}`] ?? ''} onSave={(text) => sync.update('tag', tag.id, { [`name:${lang}`]: text })} />
              </Row>
            ))}
            {(pictures || tag.image) && (
              <Row name={t('Background')} field="image">
                {!pictures ? <Picture tag={tag} /> : tag.image ? (
                  <button type="button" className="tag-change" aria-label={t('Change background')} data-tip={t('Change background')} onClick={() => setPicking(true)}><Picture tag={tag} /></button>
                ) : <button type="button" className="prop-button" data-blank="" onClick={() => setPicking(true)}>{t('Add')}</button>}
                {tag.imageBy && <a className="tag-by" href={tag.imageBy.url || undefined} target="_blank" rel="noreferrer">{tag.imageBy.name}</a>}
                {pictures && tag.image && <Button icon="close" label={t('Remove background')} onClick={() => setPicture(world, tag)} />}
              </Row>
            )}
          </div>
          {posts.length ? <Entries posts={posts} tag={tag.id} /> : <p className="tag-none">{t('Nothing here yet')}</p>}
        </div>
      </div>
      {picking && <Choose tag={tag} onClose={() => setPicking(false)} />}
    </>
  );
}
