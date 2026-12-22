import * as React from 'react';

import { langsOf, SLUG, slugify } from '../shared/model.ts';
import { languageName, usePosts, useSettings, useTags, useWorld } from './library.tsx';
import { Head, Line } from './parts.tsx';
import { Button, say } from './ui/ui.tsx';

export function Tags({ sideOpen }: { sideOpen: boolean }) {
  const { sync } = useWorld();
  const { languages, translate } = useSettings();
  const posts = usePosts();
  const [fresh, setFresh] = React.useState<string | null>(null);
  const all = useTags();
  // A column per language that is in use somewhere.
  const others = languages.slice(1).filter((lang) => translate || posts.some((post) => langsOf(post).includes(lang)) || all.some((tag) => tag[`name:${lang}`]));
  const tags = all.map((tag) => ({ tag, count: posts.filter((post) => post.tags.includes(tag.id)).length }))
    .sort((a, b) => Number(b.tag.id === fresh) - Number(a.tag.id === fresh) || b.count - a.count || a.tag.name.localeCompare(b.tag.name, 'zh'));
  const slugs = new Set(tags.map(({ tag }) => tag.slug));
  const readSlug = (text: string, now: string) => {
    if (!SLUG.test(text)) return { bad: '只用小写字母、数字、汉字、连字符' };
    return text !== now && slugs.has(text) ? { bad: '已被占用' } : { good: text };
  };
  return (
    <>
      <Head sideOpen={sideOpen}>
        <h1 className="head-title">标签</h1>
        <span className="head-space" />
        <Button icon="plus" kind="plain" onClick={() => setFresh(sync.createTag({ name: '新标签', slug: '' }))}>新标签</Button>
      </Head>
      <div className="scroll">
        {tags.length === 0 ? <div className="blank"><p>还没有标签</p></div> : (
          <table className="tag-table">
            <thead><tr><th>名字</th>{others.map((lang) => <th key={lang}>{languageName(lang)}</th>)}<th>网址</th><th>文章</th><th /></tr></thead>
            <tbody>
              {tags.map(({ tag, count }) => (
                <tr key={tag.id}>
                  <td>
                    <Line
                      label="名字"
                      value={tag.name}
                      autoFocus={tag.id === fresh}
                      check={(text) => (text ? { good: text } : { bad: '不能为空' })}
                      onSave={(name) => sync.update('tag', tag.id, { name, ...(tag.slug ? {} : { slug: slugify(name) }) })}
                    />
                  </td>
                  {others.map((lang) => (
                    <td key={lang}><Line label={`${languageName(lang)}名字`} lang={lang} value={tag[`name:${lang}`] ?? ''} onSave={(name) => sync.update('tag', tag.id, { [`name:${lang}`]: name })} /></td>
                  ))}
                  <td><Line label="网址" value={tag.slug} check={(text) => readSlug(text, tag.slug)} onSave={(slug) => sync.update('tag', tag.id, { slug })} /></td>
                  <td className="number">{count}</td>
                  <td>
                    <Button
                      icon="trash"
                      label={count ? `${count} 篇在用` : '删除'}
                      disabled={count > 0}
                      onClick={() => { sync.remove('tag', tag.id); say(`标签「${tag.name}」已删除`); }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
