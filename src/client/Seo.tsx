import * as React from 'react';

import { DESCRIPTION_ROOM, room, TITLE_ROOM } from '../shared/checks.ts';
import { inLang, langField, said, type Post, type PostFields } from '../shared/model.ts';
import { atWidth } from '../shared/pictures.ts';
import { CoverPicker, NO_COVER } from './Cover.tsx';
import { Icon } from './icons.tsx';
import { publicUrl, useWorld } from './library.tsx';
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
  return <span className="room" data-over={used > most || undefined}>{used > most ? `超了 ${Math.ceil((used - most) / 2)} 个字` : `还能写 ${Math.floor((most - used) / 2)} 个字`}</span>;
}

export function Seo({ post, lang, opening }: { post: Post; lang: string; opening: string }) {
  const { sync, library } = useWorld();
  const [picking, setPicking] = React.useState(false);
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, fields);
  const seen = said(post, lang, opening);
  const url = URL.parse(publicUrl(library, post, lang));
  const path = url ? decodeURIComponent(url.pathname).split('/').filter(Boolean) : [];
  const hidden = post.noindex || post.visibility === 'unlisted';

  return (
    <div className="seo">
      {hidden
        ? <p className="prop-note">{post.visibility === 'unlisted' ? '不公开的文章不会出现在搜索结果里' : '已经请搜索引擎不要收录'}</p>
        : (
          <figure className="look">
            <div className="serp" lang={lang}>
              <span className="serp-site"><i>{library.name.charAt(0)}</i><span><b>{library.name}</b><span>{[url?.host, ...path].join(' › ')}</span></span></span>
              <strong>{cut(seen.title || '标题', TITLE_ROOM)}</strong>
              <p data-empty={!seen.description || undefined}>{cut(seen.description || '写了正文，这里会是它的开头', DESCRIPTION_ROOM)}</p>
            </div>
            <figcaption>搜索结果里</figcaption>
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
          发到聊天和社交平台时
          {post.shareImage && <Button onClick={() => set(NO_COVER)}>去掉封面</Button>}
        </figcaption>
      </figure>
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      {post.shareImage && (
        <div className="prop prop-tall" data-field="shareImageAlt">
          <span className="prop-name">封面上是什么</span>
          <Area label="封面上是什么" className="field" placeholder="读屏和图片搜索会用到" value={post.shareImageAlt} onChange={(shareImageAlt) => set({ shareImageAlt })} />
        </div>
      )}
      <div className="prop prop-tall" data-field="seoTitle">
        <span className="prop-name">搜索标题<Room text={seen.title} most={TITLE_ROOM} /></span>
        <Area label="搜索标题" lang={lang} className="field" placeholder={inLang(post, 'title', lang) || '和标题一样'} value={inLang(post, 'seoTitle', lang)} onChange={(text) => set({ [langField(post, 'seoTitle', lang)]: text })} />
      </div>
      <div className="prop prop-tall" data-field="seoDescription">
        <span className="prop-name">搜索描述<Room text={seen.description} most={DESCRIPTION_ROOM} /></span>
        <Area label="搜索描述" lang={lang} className="field" placeholder={inLang(post, 'excerpt', lang) || opening || '和摘要一样'} value={inLang(post, 'seoDescription', lang)} onChange={(text) => set({ [langField(post, 'seoDescription', lang)]: text })} />
      </div>
      <div className="prop prop-tall" data-field="canonical">
        <span className="prop-name">首发地址</span>
        <span className="field"><Line
          label="首发地址"
          placeholder="在别处首发时才填"
          value={post.canonical}
          check={(text) => (!text || /^https?:\/\/\S+\.\S+$/u.test(text) ? { good: text } : { bad: '要完整的网址，https:// 开头' })}
          onSave={(canonical) => set({ canonical })}
        /></span>
      </div>
      <div className="prop" data-field="noindex"><span className="prop-name prop-name-long">让搜索引擎收录</span><div className="prop-value prop-end"><Switch label="让搜索引擎收录" on={!post.noindex} onChange={(on) => set({ noindex: !on })} /></div></div>
    </div>
  );
}
