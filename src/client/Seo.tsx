import * as React from 'react';

import { DESCRIPTION_ROOM, room, TITLE_ROOM } from '#core/shared/checks.ts';
import { inLang, langField, said, type Post, type PostFields } from '#core/shared/model.ts';
import { atWidth } from '#core/shared/pictures.ts';
import { t } from '#core/shared/words.ts';
import { Card, cardOf } from './Card.tsx';
import { CoverPicker, removeCover } from './Cover.tsx';
import { Icon } from '#ui/icons.tsx';
import { publicUrl, siteName, useSettings, useWorld } from './library.tsx';
import { Logo } from './Marks.tsx';
import { Area, Line } from './parts.tsx';
import { Button, Switch } from './ui/ui.tsx';

/** Cuts where a results page would. */
const cut = (text: string, most: number) => {
  let used = 0;
  let end = 0;
  for (const letter of text) {
    used += room(letter);
    if (used > most) return `${text.slice(0, end).trimEnd()}…`;
    end += letter.length;
  }
  return text;
};

function Room({ text, most }: { text: string; most: number }) {
  const used = room(text);
  // A count only once it matters.
  if (used < most * 0.8) return null;
  return <span className="room" data-over={used > most || undefined}>{Math.ceil(used / 2)}/{most / 2}</span>;
}

export function Seo({ post, lang, opening }: { post: Post; lang: string; opening: string }) {
  const world = useWorld();
  const { sync } = world;
  const settings = useSettings();
  const name = siteName(world, post.space);
  const [picking, setPicking] = React.useState(false);
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, fields);
  const seen = said(post, lang, opening);
  const url = URL.parse(publicUrl(world, post, lang));
  const path = url ? decodeURIComponent(url.pathname).split('/').filter(Boolean) : [];
  const card = cardOf(world, settings, post, lang, seen.description);
  const hidden = post.noindex || post.visibility === 'unlisted';

  return (
    <div className="seo">
      {hidden
        ? <p className="prop-note">{post.visibility === 'unlisted' ? t('Unlisted, so not indexed') : t('Not indexed')}</p>
        : (
          <figure className="look">
            <div className="serp" lang={lang}>
              <span className="serp-site"><i>{settings.logo ? <Logo of={settings} size={16} /> : name.charAt(0)}</i><span><b>{name}</b><span>{[url?.host, ...path].join(' › ')}</span></span></span>
              <strong>{cut(seen.title || t('Title'), TITLE_ROOM)}</strong>
              <p data-empty={!seen.description || undefined}>{cut(seen.description || t('Description'), DESCRIPTION_ROOM)}</p>
            </div>
            <figcaption>{t('Search result')}</figcaption>
          </figure>
        )}
      <figure className="look">
        <div className="share" lang={lang}>
          <button type="button" className="share-image" data-field="shareImage" aria-label={post.shareImage ? t('Change cover') : t('Choose a cover')} onClick={() => setPicking(true)}>
            {post.shareImage ? <img src={atWidth(post.shareImage, 800)} alt="" referrerPolicy="no-referrer" /> : <Card src={card}><Icon name="image" />{t('Choose a cover')}</Card>}
          </button>
          <span className="share-text"><span>{url?.host}</span><b>{seen.title || t('Title')}</b></span>
        </div>
        <figcaption>
          {t('Share card')}
          {post.shareImage && <Button onClick={() => removeCover(sync, post)}>{t('Remove')}</Button>}
        </figcaption>
      </figure>
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      {post.shareImage && (
        <div className="prop prop-tall" data-field="shareImageAlt">
          <span className="prop-name">{t('Cover alt text')}</span>
          <Area label={t('Cover alt text')} className="field" value={post.shareImageAlt} onChange={(shareImageAlt) => set({ shareImageAlt })} />
        </div>
      )}
      <div className="prop prop-tall" data-field="seoTitle">
        <span className="prop-name">{t('Search title')}<Room text={seen.title} most={TITLE_ROOM} /></span>
        <Area label={t('Search title')} lang={lang} className="field" placeholder={inLang(post, 'title', lang) } value={inLang(post, 'seoTitle', lang)} onChange={(text) => set({ [langField(post, 'seoTitle', lang)]: text })} />
      </div>
      <div className="prop prop-tall" data-field="seoDescription">
        <span className="prop-name">{t('Search description')}<Room text={seen.description} most={DESCRIPTION_ROOM} /></span>
        <Area label={t('Search description')} lang={lang} className="field" placeholder={inLang(post, 'excerpt', lang) || opening} value={inLang(post, 'seoDescription', lang)} onChange={(text) => set({ [langField(post, 'seoDescription', lang)]: text })} />
      </div>
      <div className="prop prop-tall" data-field="canonical">
        <span className="prop-name">{t('First published at')}</span>
        <span className="field"><Line
          label={t('First published at')}
          placeholder="https://"
          value={post.canonical}
          check={(text) => (!text || /^https?:\/\/\S+\.\S+$/u.test(text) ? { good: text } : { bad: t('Incomplete address') })}
          onSave={(canonical) => set({ canonical })}
        /></span>
      </div>
      <div className="prop" data-field="noindex"><span className="prop-name prop-name-long">{t('Search engines')}</span><div className="prop-value prop-end"><Switch label={t('Search engines')} on={!post.noindex} onChange={(on) => set({ noindex: !on })} /></div></div>
    </div>
  );
}
