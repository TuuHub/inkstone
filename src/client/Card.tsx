// The picture a shared link shows where a post has no cover, as the service the
// owner named draws it.

import * as React from 'react';

import { CARD_THEMES, cardAddress, cardDay, type CardFacts } from '../shared/card.ts';
import { authorsOf, inLang, type Post, type SettingsFields, type Space } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { siteName, usePosts, useSettings, useWorld } from './library.tsx';
import { Button, Dialog } from './ui/ui.tsx';

type World = ReturnType<typeof useWorld>;
/** Typing goes on for a while before another one is worth drawing. */
const TYPED_MS = 700;

function factsOf(world: World, settings: SettingsFields, post: Post, lang: string, excerpt: string): CardFacts {
  const [author] = authorsOf(post, settings);
  const tag = world.sync.tags.find(({ id }) => id === post.tags[0]);
  const absolute = (address = '') => (address.startsWith('/') ? new URL(address, world.library.origin).href : address);
  return {
    title: inLang(post, 'title', lang) || t('Title'),
    site: siteName(world, post.space),
    excerpt,
    author: author?.name,
    avatar: absolute(author?.avatar),
    tag: tag && (tag[`name:${lang}`] || tag.name),
    date: cardDay(post.publishedAt ?? new Date().toISOString(), lang),
    icon: absolute(settings.logo),
    accent: settings.accent,
    lang,
  };
}

/** Its address for a post as it stands, or nothing without a service. */
export function cardOf(world: World, settings: SettingsFields, post: Post, lang: string, excerpt: string): string {
  const space = world.sync.spaces.find(({ id }) => id === post.space);
  return space?.kind === 'site' ? cardAddress(space, factsOf(world, settings, post, lang, excerpt)) : '';
}

/** `children` stand there while there is none. */
export function Card({ src, children }: { src: string; children: React.ReactNode }) {
  const [settled, setSettled] = React.useState(src);
  const [bad, setBad] = React.useState('');
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSettled(src), TYPED_MS);
    return () => window.clearTimeout(timer);
  }, [src]);
  // Taken away or named just now shows at once.
  const shown = src && (settled || src);
  if (!shown) return <span>{children}</span>;
  return shown === bad ? <span>{t('No picture came back')}</span> : <img src={shown} alt="" referrerPolicy="no-referrer" onError={() => setBad(shown)} />;
}

/** Which look, chosen from pictures of the latest post in each. */
export function CardLook({ space, onPick }: { space: Space; onPick: (theme: string) => void }) {
  const world = useWorld();
  const settings = useSettings();
  const posts = usePosts();
  const [open, setOpen] = React.useState(false);
  const theme = space.cardTheme ?? '';
  const latest = posts.filter((post) => post.space === space.id && !post.archivedAt && post.title)
    .reduce<Post | null>((best, post) => (best && best.updatedAt >= post.updatedAt ? best : post), null);
  const facts: CardFacts = latest ? factsOf(world, settings, latest, latest.lang, latest.excerpt) : { title: siteName(world, space.id), site: siteName(world, space.id) };
  return (
    <>
      <Button kind="plain" onClick={() => setOpen(true)}>{CARD_THEMES.find(([id]) => id === theme)?.[1] ?? (theme || t('Usual'))}</Button>
      {open && (
        <Dialog label={t('Share image look')} className="dialog-looks" onClose={() => setOpen(false)}>
          <div className="dialog-head"><h2>{t('Share image look')}</h2><Button icon="close" label={t('Close')} onClick={() => setOpen(false)} /></div>
          <div className="looks">
            {CARD_THEMES.map(([id, name]) => (
              <button key={id} type="button" aria-pressed={theme === id} onClick={() => { onPick(id); setOpen(false); }}>
                <span className="card"><Look src={cardAddress({ card: space.card, cardTheme: id }, facts)} /></span>
                {name}
              </button>
            ))}
          </div>
        </Dialog>
      )}
    </>
  );
}

const Look = ({ src }: { src: string }) => <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />;
