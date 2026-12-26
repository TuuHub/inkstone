// The picture a shared link shows, as readers get it.

import * as React from 'react';

import { CARD_THEMES, cardAddress, dayIn, drawsOver, sharedImage, type CardFacts } from '#core/shared/card.ts';
import { authorLook } from '#core/shared/face/address.ts';
import { authorsOf, inLang, type Post, type SettingsFields, type Space } from '#core/shared/model.ts';
import { atWidth } from '#core/shared/pictures.ts';
import { placesOf } from '#core/shared/says.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { siteName, usePosts, useSettings, useWorld } from './library.tsx';
import { Button, Dialog, NARROW, Pic, Pics, useMedia } from './ui/ui.tsx';

type World = ReturnType<typeof useWorld>;
/** Typing goes on for a while before another one is worth drawing. */
const TYPED_MS = 700;

/** Where others find it, a service that draws too. */
const atHome = (world: World, address: string): string => (address.startsWith('/') ? new URL(address, world.library.origin).href : address);

function factsOf(world: World, settings: SettingsFields, post: Post, lang: string, excerpt: string): Omit<CardFacts, 'image'> {
  const [author] = authorsOf(post, settings);
  const tag = world.sync.tags.find(({ id }) => id === post.tags[0]);
  const space = world.sync.spaces.find(({ id }) => id === post.space);
  return {
    title: inLang(post, 'title', lang) || t('Title'),
    site: siteName(world, post.space),
    excerpt,
    author: author?.name,
    avatar: author && atHome(world, authorLook(author, world.library.faces ?? {})),
    tag: tag && (tag[`name:${lang}`] || tag.name),
    date: dayIn(post.publishedAt ?? new Date().toISOString(), lang, (space && placesOf(space).zone) || undefined),
    icon: atHome(world, settings.logo),
    accent: settings.accent,
    lang,
  };
}

/** Its address for a post as it stands, or nothing where none is drawn and its cover is shown as it is. */
export function cardOf(world: World, settings: SettingsFields, post: Post, lang: string, excerpt: string): string {
  const space = world.sync.spaces.find(({ id }) => id === post.space);
  if (space?.kind !== 'site') return '';
  const cover = atHome(world, post.shareImage);
  const shared = sharedImage(space, { cover, over: post.cardOver }, factsOf(world, settings, post, lang, excerpt));
  return shared === cover ? '' : shared;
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
  return shown === bad ? <span>{t('No picture returned')}</span> : <img src={shown} alt="" referrerPolicy="no-referrer" onError={() => setBad(shown)} />;
}

/** What each is called here. */
const LOOKS: Record<string, string> = {
  pixel: t('Pixel@look'), modern: t('Modern@look'), editorial: t('Editorial@look'), swiss: t('Swiss@look'), terminal: t('Terminal@look'), gallery: t('Gallery@look'),
  postcard: t('Postcard@look'), bauhaus: t('Bauhaus@look'), blueprint: t('Blueprint@look'), oil: t('Oil@look'), minimal: t('Minimal@look'),
};
const lookOf = ({ cardTheme }: Space) => cardTheme || CARD_THEMES[0]![0];

/** The latest post as each look draws it. */
function useLooks(space: Space): (theme: string) => string {
  const world = useWorld();
  const settings = useSettings();
  const latest = usePosts().filter((post) => post.space === space.id && !post.archivedAt && post.title)
    .reduce<Post | null>((best, post) => (best && best.updatedAt >= post.updatedAt ? best : post), null);
  const facts: CardFacts = latest ? { ...factsOf(world, settings, latest, latest.lang, latest.excerpt), image: drawsOver(space, latest.cardOver) ? atWidth(atHome(world, latest.shareImage), 1200) : '' } : { title: siteName(world, space.id), site: siteName(world, space.id) };
  return (theme) => cardAddress({ card: space.card, cardTheme: theme }, facts);
}
function Look({ src }: { src: string }) {
  const [bad, setBad] = React.useState('');
  return src === bad ? <Icon name="image" /> : <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(src)} />;
}

/** Some of them side by side, the one in use always among them, and the way to the rest. */
export function CardPicks({ space, onPick, onAll }: { space: Space; onPick: (theme: string) => void; onAll: () => void }) {
  const drawn = useLooks(space);
  const narrow = useMedia(NARROW);
  const [row, setRow] = React.useState(['minimal', 'modern', 'editorial']);
  const now = lookOf(space);
  // Those that are there stay where they are while one after the other is tried.
  if (!row.includes(now)) setRow([now, ...row.slice(0, 2)]);
  return (
    <Pics label={t('Share image look')} inRow={narrow ? 2 : 4}>
      {row.map((id) => <Pic key={id} name={LOOKS[id] ?? id} on={now === id} onPick={() => onPick(id)}><Look src={drawn(id)} /></Pic>)}
      <Pic name={t('All looks')} aria-haspopup="dialog" onPick={onAll}><b className="pic-rest">+{CARD_THEMES.length - row.length}</b></Pic>
    </Pics>
  );
}

/** All there are. `children`: what else can be said about them. */
export function CardLooks({ space, onPick, onClose, children }: { space: Space; onPick: (theme: string) => void; onClose: () => void; children?: React.ReactNode }) {
  const drawn = useLooks(space);
  return (
    <Dialog label={t('Share image look')} className="dialog-looks" onClose={onClose}>
      <div className="dialog-head"><h2>{t('Share image look')}</h2><Button icon="close" label={t('Close')} onClick={onClose} /></div>
      <div className="looks">
        {CARD_THEMES.map(([id]) => (
          <button key={id} type="button" aria-pressed={lookOf(space) === id} onClick={() => { onPick(id); onClose(); }}>
            <span className="card"><Look src={drawn(id)} /></span>
            {LOOKS[id]}
          </button>
        ))}
      </div>
      {children}
    </Dialog>
  );
}
