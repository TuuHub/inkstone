import * as React from 'react';

import { DESCRIPTION_ROOM, room, TITLE_ROOM } from '../shared/checks.ts';
import { inLang, langField, said, type Post, type PostFields } from '../shared/model.ts';
import { atWidth } from '../shared/pictures.ts';
import { CoverPicker, NO_COVER } from './Cover.tsx';
import { Icon } from './icons.tsx';
import { publicUrl, useSettings, useWorld } from './library.tsx';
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
  const { sync, library } = useWorld();
  const settings = useSettings();
  const { name } = settings;
  const [picking, setPicking] = React.useState(false);
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, fields);
  const seen = said(post, lang, opening);
  const url = URL.parse(publicUrl(library, post, lang));
  const path = url ? decodeURIComponent(url.pathname).split('/').filter(Boolean) : [];
  const hidden = post.noindex || post.visibility === 'unlisted';

  return (
    <div className="seo">
      {hidden
        ? <p className="prop-note">{post.visibility === 'unlisted' ? '不公开，不会被收录' : '不收录'}</p>
        : (
          <figure className="look">
            <div className="serp" lang={lang}>
              <span className="serp-site"><i>{settings.logo ? <Logo of={settings} size={16} /> : name.charAt(0)}</i><span><b>{name}</b><span>{[url?.host, ...path].join(' › ')}</span></span></span>
              <strong>{cut(seen.title || '标题', TITLE_ROOM)}</strong>
              <p data-empty={!seen.description || undefined}>{cut(seen.description || '描述', DESCRIPTION_ROOM)}</p>
            </div>
            <figcaption>搜索结果</figcaption>
          </figure>
        )}
      <figure className="look">
        <div className="share" lang={lang}>
          <button type="button" className="share-image" data-field="shareImage" aria-label={post.shareImage ? '换封面' : '选封面'} onClick={() => setPicking(true)}>
            {post.shareImage ? <img src={atWidth(post.shareImage, 800)} alt="" referrerPolicy="no-referrer" /> : <span><Icon name="image" />选封面</span>}
          </button>
          <span className="share-text"><span>{url?.host}</span><b>{seen.title || '标题'}</b></span>
        </div>
        <figcaption>
          分享卡片
          {post.shareImage && <Button onClick={() => set(NO_COVER)}>移除</Button>}
        </figcaption>
      </figure>
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      {post.shareImage && (
        <div className="prop prop-tall" data-field="shareImageAlt">
          <span className="prop-name">封面描述</span>
          <Area label="封面描述" className="field" value={post.shareImageAlt} onChange={(shareImageAlt) => set({ shareImageAlt })} />
        </div>
      )}
      <div className="prop prop-tall" data-field="seoTitle">
        <span className="prop-name">搜索标题<Room text={seen.title} most={TITLE_ROOM} /></span>
        <Area label="搜索标题" lang={lang} className="field" placeholder={inLang(post, 'title', lang) } value={inLang(post, 'seoTitle', lang)} onChange={(text) => set({ [langField(post, 'seoTitle', lang)]: text })} />
      </div>
      <div className="prop prop-tall" data-field="seoDescription">
        <span className="prop-name">搜索描述<Room text={seen.description} most={DESCRIPTION_ROOM} /></span>
        <Area label="搜索描述" lang={lang} className="field" placeholder={inLang(post, 'excerpt', lang) || opening} value={inLang(post, 'seoDescription', lang)} onChange={(text) => set({ [langField(post, 'seoDescription', lang)]: text })} />
      </div>
      <div className="prop prop-tall" data-field="canonical">
        <span className="prop-name">首发地址</span>
        <span className="field"><Line
          label="首发地址"
          placeholder="https://"
          value={post.canonical}
          check={(text) => (!text || /^https?:\/\/\S+\.\S+$/u.test(text) ? { good: text } : { bad: '网址不完整' })}
          onSave={(canonical) => set({ canonical })}
        /></span>
      </div>
      <div className="prop" data-field="noindex"><span className="prop-name prop-name-long">搜索引擎收录</span><div className="prop-value prop-end"><Switch label="搜索引擎收录" on={!post.noindex} onChange={(on) => set({ noindex: !on })} /></div></div>
    </div>
  );
}
