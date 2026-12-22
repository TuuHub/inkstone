// A WordPress export (Tools → Export), and the texts in it: made of blocks, or
// older ones with bare lines and [shortcodes].

import { BLANK, dateOf, type Incoming, type Shelf } from './shelf.ts';

const SPACES = { wp: 'http://wordpress.org/export/', content: 'http://purl.org/rss/1.0/modules/content/', excerpt: 'http://wordpress.org/export/' };
const PLAIN_LINES = /^<(?:address|article|aside|blockquote|details|div|dl|figure|figcaption|footer|form|h[1-6]|header|hr|iframe|main|nav|ol|p|pre|script|section|style|table|ul|video|audio|!--)\b/iu;

/** `[name a="b" c=d]`, whatever kind of quotes it has. */
function attributesOf(text: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const [, name, a, b, c] of text.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s\]"']+))/gu)) found[name!.toLowerCase()] = a ?? b ?? c ?? '';
  return found;
}
const quoted = (text: string) => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;');

/** Names come with their signs spelled out. */
const plain = (html: string) => new DOMParser().parseFromString(html.replaceAll('<', '&lt;'), 'text/html').body.textContent.trim();
/** What a block without words of its own says about itself. */
const said = (json: string): Record<string, unknown> => { try { return JSON.parse(json) as Record<string, unknown>; } catch { return {}; } };

/** Bare lines, the way WordPress shows them: an empty one ends a paragraph. */
export function paragraphs(text: string): string {
  const kept: string[] = [];
  // What is in a <pre> or a table keeps its line ends.
  const whole = text.replace(/\r\n?/gu, '\n').replace(/<(pre|table|script|style|figure|ul|ol|blockquote|div)\b[\s\S]*?<\/\1>/giu, (block, tag: string) => {
    // Lines in a quote are lines too.
    const inside = /^(?:blockquote|div)$/iu.test(tag) ? block.replace(/^(<[^>]+>)([\s\S]*)(<\/\w+>)$/u, (_match, open: string, text: string, close: string) => `${open}${paragraphs(text)}${close}`) : block;
    return `\n\n\u0000${kept.push(inside) - 1}\u0000\n\n`;
  });
  return whole.split(/\n\s*\n/u).map((part) => part.trim()).filter(Boolean).map((part) => {
    const block = part.match(/^\u0000(\d+)\u0000$/u);
    if (block) return kept[Number(block[1])]!;
    const line = part.replace(/\u0000(\d+)\u0000/gu, (_match, index: string) => kept[Number(index)]!);
    return PLAIN_LINES.test(line) ? line : `<p>${line.replace(/(?<!<br\s*\/?>)\n/giu, '<br>')}</p>`;
  }).join('\n');
}

interface Attached { under?: string; src: string; alt: string; caption: string; w: number | null; h: number | null }

function shortcodes(text: string, attached: Map<string, Attached>, id?: string): string {
  /** Without a list, what was uploaded to the post itself. */
  const listOf = (attributes: string, kind: RegExp) => attributesOf(attributes).ids?.split(/[\s,]+/u).filter(Boolean) ?? [...attached].filter(([, { under, src }]) => id && under === id && kind.test(src)).map(([one]) => one);
  const image = (id: string, linked = true) => {
    const { src, alt, caption, w, h } = attached.get(id) ?? {} as Attached;
    return src ? `<figure><img src="${quoted(src)}" alt="${quoted(alt)}"${w && h ? ` width="${w}" height="${h}"` : ''}>${linked && caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>` : '';
  };
  return text
    // Doubled ones are only spoken of.
    .replace(/\[(\[[a-z][\w-]*[^\]]*\])\]/giu, (_match, code: string) => code.replace('[', '&#91;'))
    .replace(/\[playlist([^\]]*)\]/giu, (_match, attributes: string) => listOf(attributes, /\.(?:mp3|m4a|ogg|wav|mp4|webm|mov)$/iu).flatMap((one) => {
      const src = attached.get(one)?.src;
      const tag = attributesOf(attributes).type === 'video' ? 'video' : 'audio';
      return src ? [`\n\n<${tag} src="${quoted(src)}"></${tag}>\n\n`] : [];
    }).join(''))
    .replace(/\[caption([^\]]*)\]([\s\S]*?)\[\/caption\]/giu, (_match, attributes: string, inside: string) => {
      const [picture = ''] = inside.match(/(?:<a\b[^>]*>\s*)?<img\b[^>]*>(?:\s*<\/a>)?/iu) ?? [];
      const said = inside.replace(picture, '').trim() || attributesOf(attributes).caption || '';
      return `\n\n<figure>${picture}${said ? `<figcaption>${said}</figcaption>` : ''}</figure>\n\n`;
    })
    .replace(/\[gallery([^\]]*)\]/giu, (_match, attributes: string) => {
      const pictures = listOf(attributes, /\.(?:jpe?g|png|gif|webp|avif|svg)$/iu).map((id) => image(id)).join('');
      return pictures ? `\n\n<figure class="wp-block-gallery">${pictures}</figure>\n\n` : '';
    })
    .replace(/\[embed[^\]]*\]([\s\S]*?)\[\/embed\]/giu, (_match, address: string) => `\n\n<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">${address.trim()}</div></figure>\n\n`)
    .replace(/\[(video|audio)([^\]]*)\](?:\s*\[\/\1\])?/giu, (_match, tag: string, attributes: string) => {
      const given = attributesOf(attributes);
      const src = given.src ?? given.mp4 ?? given.webm ?? given.mp3 ?? given.m4a ?? given.ogg ?? given.wav;
      return src ? `\n\n<${tag.toLowerCase()} src="${quoted(src)}"${given.poster ? ` poster="${quoted(given.poster)}"` : ''}${given.width && given.height ? ` width="${given.width}" height="${given.height}"` : ''}></${tag.toLowerCase()}>\n\n` : '';
    })
    .replace(/\[(?:youtube|vimeo)[=\s]+(https?:\/\/[^\s\]]+)[^\]]*\]/giu, (_match, address: string) => `\n\n${address}\n\n`)
    .replace(/\[(?:sourcecode|code)([^\]]*)\]([\s\S]*?)\[\/(?:sourcecode|code)\]/giu, (_match, attributes: string, inside: string) => {
      const { language, lang } = attributesOf(attributes);
      return `\n\n<pre><code${language ?? lang ? ` class="language-${quoted((language ?? lang)!)}"` : ''}>${inside.trim().replaceAll('<', '&lt;')}</code></pre>\n\n`;
    });
}

/** Notes are numbers in the text, and a list beside it. */
function footnotes(text: string, notes: string | undefined): string {
  let list: { id: string; content: string }[] = [];
  try { list = JSON.parse(notes ?? '[]') as typeof list; } catch { /* None then. */ }
  if (!Array.isArray(list) || !list.length) return text;
  const numbers = new Map(list.map(({ id }, index) => [id, index + 1]));
  const marked = text.replace(/<sup\b[^>]*data-fn="([^"]+)"[^>]*>[\s\S]*?<\/sup>/giu, (whole, id: string) => (numbers.has(id) ? `[^${numbers.get(id)}]` : whole))
    .replace(/<!--\s*wp:footnotes\s*\/-->/gu, '');
  return `${marked}\n\n${list.map(({ id, content }) => `<p>[^${numbers.get(id)}]: ${content}</p>`).join('\n\n')}`;
}

/** What only the comments around a block know. */
const fromComments = (text: string) => text
  .replace(/(<!--\s*wp:buttons\s+\{[^\n]*?"justifyContent":"center"[^\n]*?-->\s*<div class=")/gu, '$1is-content-justification-center ')
  .replace(/<!--\s*wp:playlist-track\s+(\{[\s\S]*?\})\s*\/-->/gu, (_match, json: string) => {
    const { src, title } = said(json);
    return typeof src === 'string' ? `<figure><audio src="${quoted(src)}"></audio>${typeof title === 'string' ? `<figcaption>${title}</figcaption>` : ''}</figure>` : '';
  })
  .replace(/<ol class="[^"]*wp-block-playlist__tracklist[^"]*">([\s\S]*?)<\/ol>/gu, '$1')
  .replace(/<figure class="wp-block-playlist[^"]*">([\s\S]*?)<\/figure>\s*(?=<!--\s*\/wp:playlist\s*-->)/gu, '$1')
  .replace(/<!--\s*wp:social-link\s+(\{[\s\S]*?\})\s*\/-->/gu, (_match, json: string) => {
    const { url, service, label } = said(json);
    const name = String(label || service || url);
    return typeof url === 'string' ? `<li><a href="${quoted(url)}">${name.charAt(0).toUpperCase()}${name.slice(1)}</a></li>` : '';
  });

/** A small copy of a picture, by the picture itself. */
const whole = (text: string, attached: Map<string, Attached>) => text.replace(/<img\b[^>]*\bwp-image-(\d+)\b[^>]*>/gu, (image, id: string) => {
  const full = attached.get(id);
  const now = image.match(/\bsrc="([^"]*)-\d+x\d+(\.\w+)"/u);
  if (!full || !now || full.src.replace(/^https?:/u, '').replace(/(?:-scaled)?\.\w+$/u, '') !== now[1]!.replace(/^https?:/u, '')) return image;
  return image.replace(/\s(?:width|height)="[^"]*"/gu, '').replace(/\bsrc="[^"]*"/u, `src="${quoted(full.src)}"${full.w && full.h ? ` width="${full.w}" height="${full.h}"` : ''}`);
});

export function readWordPressText(text: string, { attached = new Map(), notes, id }: { attached?: Map<string, Attached>; notes?: string; id?: string } = {}): string {
  const spelled = footnotes(shortcodes(whole(fromComments(text), attached), attached, id), notes).replace(/<!--more[\s\S]*?-->|<!--nextpage-->/gu, '');
  // Blocks bring their own paragraphs. An address on a line of its own is shown.
  const lines = /<!--\s*wp:/u.test(text) ? spelled : paragraphs(spelled);
  return lines.replace(/<p>\s*(https?:\/\/[^\s<]+)\s*<\/p>/gu, (_match, address: string) => `<figure class="wp-block-embed"><div class="wp-block-embed__wrapper">${address}</div></figure>`);
}

export function readWordPress(text: string): Shelf {
  // Exports now and then carry letters XML does not allow.
  const file = new DOMParser().parseFromString(text.replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/gu, ''), 'text/xml');
  if (file.querySelector('parsererror') || !file.querySelector('rss channel')) throw new Error('not a WordPress export');
  const space = [...file.documentElement.attributes].find((attribute) => attribute.name === 'xmlns:wp')?.value ?? SPACES.wp;
  const wp = (item: Element, name: string) => item.getElementsByTagNameNS(space, name)[0]?.textContent ?? '';
  const encoded = (item: Element, prefix: 'content' | 'excerpt') => [...item.children].find((child) => child.nodeName === `${prefix}:encoded`)?.textContent ?? '';
  const metaOf = (item: Element) => new Map([...item.getElementsByTagNameNS(space, 'postmeta')].map((meta) => [wp(meta, 'meta_key'), wp(meta, 'meta_value')]));
  const items = [...file.querySelectorAll('channel > item')];

  const attached = new Map<string, Attached>();
  for (const item of items) {
    if (wp(item, 'post_type') !== 'attachment') continue;
    // PHP's own notation: `s:5:"width";i:1200;s:6:"height";i:800;`.
    const size = metaOf(item).get('_wp_attachment_metadata')?.match(/"width";i:(\d+);s:6:"height";i:(\d+)/u);
    attached.set(wp(item, 'post_id'), { under: wp(item, 'post_parent'), src: wp(item, 'attachment_url'), alt: metaOf(item).get('_wp_attachment_image_alt') ?? '', caption: encoded(item, 'excerpt'), w: Number(size?.[1]) || null, h: Number(size?.[2]) || null });
  }

  const people = new Map([...file.getElementsByTagNameNS(space, 'author')].map((person) => {
    const full = [wp(person, 'author_first_name'), wp(person, 'author_last_name')].filter(Boolean).join(' ');
    return [wp(person, 'author_login'), plain(wp(person, 'author_display_name')) || full || wp(person, 'author_login')];
  }));
  const kept = items.filter((item) => !['trash', 'auto-draft', 'inherit'].includes(wp(item, 'status')));
  // The page a theme lists the posts on has nothing in it.
  const isPage = (item: Element) => wp(item, 'post_type') === 'page';
  const isEmpty = (item: Element) => !encoded(item, 'content').trim();
  const posts = kept.filter((item) => wp(item, 'post_type') === 'post' || (isPage(item) && !isEmpty(item))).map((item): Incoming => {
    const meta = metaOf(item);
    const terms = [...item.children].filter((child) => child.nodeName === 'category' && child.textContent.trim() && child.getAttribute('nicename') !== 'uncategorized');
    const cover = attached.get(meta.get('_thumbnail_id') ?? '');
    const status = wp(item, 'status');
    const closed = status === 'private' || Boolean(wp(item, 'post_password'));
    const by = [...item.children].find((child) => child.nodeName === 'dc:creator')?.textContent ?? '';
    let slug = wp(item, 'post_name');
    try { slug = decodeURIComponent(slug); } catch { /* As it is then. */ }
    return {
      ...BLANK,
      title: plain(item.querySelector(':scope > title')?.textContent ?? ''),
      address: item.querySelector(':scope > link')?.textContent.trim() ?? '',
      authors: people.get(by) ? [people.get(by)!] : [],
      closed,
      slug,
      html: readWordPressText(encoded(item, 'content'), { attached, notes: meta.get('footnotes'), id: wp(item, 'post_id') }),
      excerpt: plain(encoded(item, 'excerpt').replace(/<[^>]+>/gu, '')),
      seoTitle: (meta.get('_yoast_wpseo_title') ?? meta.get('rank_math_title') ?? '').replace(/%%?\w+%%?/gu, '').trim(),
      seoDescription: meta.get('_yoast_wpseo_metadesc') ?? meta.get('rank_math_description') ?? '',
      featured: wp(item, 'is_sticky') === '1',
      unlisted: closed,
      page: isPage(item),
      // Those with a line in front are WordPress's and its plugins' own.
      more: Object.fromEntries([...meta].filter(([key]) => !key.startsWith('_'))),
      // Categories first: they say more than tags do.
      tags: [...terms].sort((a, b) => Number(a.getAttribute('domain') !== 'category') - Number(b.getAttribute('domain') !== 'category'))
        .map((term) => ({ name: plain(term.textContent), slug: term.getAttribute('nicename') ?? '' })),
      cover: { src: cover?.src ?? '', alt: cover?.alt ?? '', caption: plain(cover?.caption.replace(/<[^>]+>/gu, '') ?? ''), by: null },
      publishedAt: status === 'draft' || status === 'pending' ? null : dateOf(`${wp(item, 'post_date_gmt').replace(' ', 'T')}Z`) ?? dateOf(item.querySelector(':scope > pubDate')?.textContent),
      live: status === 'publish' && !closed,
    };
  });
  const base = [...file.querySelectorAll('channel > *')].find((child) => child.localName === 'base_blog_url')?.textContent.trim() ?? '';
  const keeps = new Set([...attached.values()].flatMap(({ src }) => src.match(/^https?:\/\/.*?\/uploads\//u)?.[0] ?? src.match(/^https?:\/\/[^/]+\//u)?.[0] ?? []));
  if (base) keeps.add(`${base.replace(/\/$/u, '')}/wp-content/uploads/`);
  const wrote = new Set(posts.flatMap(({ authors }) => authors));
  return {
    from: 'WordPress', posts, home: null, files: new Map(), keeps: [...keeps],
    people: [...new Set(people.values())].filter((name) => wrote.has(name)).map((name) => ({ name, url: '', avatar: '', bio: '' })),
    left: { pages: kept.filter((item) => isPage(item) && isEmpty(item)).length, comments: items.reduce((sum, item) => sum + item.getElementsByTagNameNS(space, 'comment').length, 0) },
  };
}
