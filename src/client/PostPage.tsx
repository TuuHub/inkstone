import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import * as React from 'react';

import type { Issue } from '../shared/checks.ts';
import { bodyId, inLang, langField, langsOf, type Post } from '../shared/model.ts';
import { archive, copyUrl } from './actions.ts';
import { api } from './api.ts';
import { Cover, CoverPicker } from './Cover.tsx';
import { Writing } from './editor/Writing.tsx';
import { Icon } from './icons.tsx';
import {
  languageName, ownName, publicUrl, titleOf, usePost, usePresence, useReading, useSettings, useStatus, useText, useWorld, type Reading,
} from './library.tsx';
import { AgentMark } from './Marks.tsx';
import { Panel } from './Panel.tsx';
import { Area, Head } from './parts.tsx';
import { Publish } from './Publish.tsx';
import { go } from './route.ts';
import { useKept } from './theme.ts';
import { ago, Button, Menu, NARROW, Pop, say, useMedia, type MenuItem } from './ui/ui.tsx';

export function PostPage({ id, lang, sideOpen }: { id: string; lang: string | null; sideOpen: boolean }) {
  const post = usePost(id);
  const status = useStatus();
  // A language can be taken off a post while its text is open.
  const gone = post && lang && !langsOf(post).includes(lang);
  React.useEffect(() => { if (gone) go(`/p/${id}`, 'replace'); }, [gone, id]);
  if (!post) {
    return (
      <>
        <Head sideOpen={sideOpen}>{null}</Head>
        {status !== 'starting' && <div className="blank"><p>文章不存在</p><Button kind="plain" onClick={() => go('/')}>全部文章</Button></div>}
      </>
    );
  }
  return <Open post={post} lang={gone ? post.lang : lang ?? post.lang} sideOpen={sideOpen} />;
}

function Open({ post, lang, sideOpen }: { post: Post; lang: string; sideOpen: boolean }) {
  const world = useWorld();
  const { sync } = world;
  const { name } = useSettings();
  const narrow = useMedia(NARROW);
  const wide = useMedia('(min-width: 1180px)');
  const reading = useReading(post);
  const text = useText(bodyId(post, lang));
  const [panel, setPanel] = useKept('panel', true);
  const [sheet, setSheet] = React.useState(false);
  const [beside, setBeside] = useKept('beside', false);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = React.useState(false);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [before, setBefore] = React.useState<object | null>(null);
  const [focusField, setFocusField] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(false);
  const [picking, setPicking] = React.useState(false);
  const title = React.useRef<HTMLTextAreaElement>(null);
  const main = lang === post.lang;
  const panelOpen = narrow ? sheet : panel;
  const besideOpen = beside && !main && wide;

  React.useEffect(() => { document.title = `${titleOf(post, lang)} · ${name}`; }, [post, lang, name]);
  // A post just begun starts at its title.
  React.useEffect(() => { if (!inLang(post, 'title', lang)) title.current?.focus({ preventScroll: true }); }, [post.id, lang]);
  React.useEffect(() => setBefore(null), [lang, post.unread?.at]);

  React.useEffect(() => {
    if (!scroller) return;
    // Once the title has left at the top, whatever stands over it.
    const read = () => setScrolled((title.current?.getBoundingClientRect().bottom ?? 0) < scroller.getBoundingClientRect().top + 4);
    scroller.addEventListener('scroll', read, { passive: true });
    return () => scroller.removeEventListener('scroll', read);
  }, [scroller]);

  const openField = (field: string) => {
    if (field === 'title') {
      title.current?.focus();
      return;
    }
    if (narrow) setSheet(true);
    else setPanel(true);
    setFocusField(field);
  };
  const showIssue = (issue: Issue) => {
    setPublishing(false);
    if (issue.lang !== lang) go(issue.lang === post.lang ? `/p/${post.id}` : `/p/${post.id}/${issue.lang}`);
    // After the other language, or the panel, is there.
    window.setTimeout(() => {
      if (issue.field) openField(issue.field);
      else if (issue.at && editor && issue.lang === lang) {
        const dom = editor.view.nodeDOM(issue.at.from) ?? editor.view.domAtPos(issue.at.from).node;
        const block = dom instanceof HTMLElement ? dom : dom.parentElement;
        block?.scrollIntoView({ block: 'center' });
        block?.classList.add('ed-found');
        window.setTimeout(() => block?.classList.remove('ed-found'), 1400);
      } else editor?.commands.focus('end');
    }, 60);
  };

  React.useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'p') {
        event.preventDefault();
        setPublishing(true);
      }
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, []);

  const info = reading.texts[lang];
  const panelNode = <Panel post={post} lang={lang} reading={reading} focus={focusField} onFocused={() => setFocusField(null)} />;
  return (
    <>
      <Head sideOpen={sideOpen}>
        <Languages post={post} lang={lang} reading={reading} />
        <span className="head-now" data-shown={scrolled || undefined} aria-hidden={!scrolled}>{titleOf(post, lang)}</span>
        <Around post={post} sideOpen={sideOpen} />
        {!main && wide && <Button icon="split" label={beside ? '收起原文' : '对照原文'} aria-pressed={beside} onClick={() => setBeside(!beside)} />}
        <Publish post={post} reading={reading} open={publishing} onOpen={setPublishing} onIssue={showIssue} />
        <More post={post} lang={lang} />
        <Button icon="panel" label={panelOpen ? '收起属性' : '打开属性'} aria-pressed={panelOpen} onClick={() => (narrow ? setSheet(!sheet) : setPanel(!panel))} />
      </Head>
      <div className="desk" data-panel={(panelOpen && !narrow) || undefined} data-beside={besideOpen || undefined}>
        {besideOpen && <Original post={post} />}
        <div ref={setScroller} className="scroll page">
          <article className="column">
            <Cover post={post} onChange={() => setPicking(true)} onDown={() => title.current?.focus()} />
            <Area
              ref={title}
              className="title"
              label="标题"
              lang={lang}
              placeholder={main ? '标题' : `${languageName(lang)}标题`}
              value={inLang(post, 'title', lang)}
              onChange={(value) => sync.update('post', post.id, { [langField(post, 'title', lang)]: value })}
              onDown={() => {
                if (!editor) return;
                // At once: Tiptap's own focus waits a frame, and a fast typist does not.
                editor.view.dispatch(editor.state.tr.setSelection(Selection.atStart(editor.state.doc)).scrollIntoView());
                editor.view.focus();
              }}
            />
            <p className="meta">
              <span>{(info?.words ?? 0).toLocaleString('zh')} {/^(?:zh|ja)/u.test(lang) ? '字' : '词'}</span>
              <span>{ago(post.updatedAt)}</span>
              {post.madeBy && <span>{post.madeBy} 起草</span>}
              {!post.shareImage && <button type="button" onClick={() => setPicking(true)}><Icon name="image" size={14} />加封面</button>}
            </p>
            {text && !main && info?.empty && <Translate post={post} lang={lang} editor={editor} />}
            {text && (
              <Writing
                key={bodyId(post, lang)}
                body={bodyId(post, lang)}
                doc={text.doc}
                lang={lang}
                scroller={scroller}
                before={before}
                onEditor={setEditor}
                onTop={() => {
                  title.current?.focus();
                  title.current?.setSelectionRange(title.current.value.length, title.current.value.length);
                }}
                onCredit={() => openField('credits')}
              />
            )}
          </article>
        </div>
        {!narrow && <aside className="panel" aria-label="属性" inert={!panelOpen}>{panelNode}</aside>}
      </div>
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      <Agents post={post} lang={lang} looking={before !== null} onLook={setBefore} onPublish={() => setPublishing(true)} />
      {narrow && sheet && (
        <div className="under" onPointerDown={(event) => { if (event.target === event.currentTarget) setSheet(false); }}>
          <aside className="panel" aria-label="属性">
            <div className="under-top"><h2>属性</h2><Button icon="close" label="收起" onClick={() => setSheet(false)} /></div>
            {panelNode}
          </aside>
        </div>
      )}
    </>
  );
}

/** What else is going on: an agent at work, a line that is down. */
function Around({ post, sideOpen }: { post: Post; sideOpen: boolean }) {
  const agent = usePresence(post.id);
  const status = useStatus();
  return (
    <span className="around" role="status">
      {agent && <span className="around-agent"><AgentMark name={agent} />{agent} 在看</span>}
      {status === 'offline' && !sideOpen && <span>离线</span>}
    </span>
  );
}

function Languages({ post, lang, reading }: { post: Post; lang: string; reading: Reading }) {
  const all = langsOf(post);
  if (all.length < 2) return null;
  return (
    <div className="tabs" role="group" aria-label="语言">
      {all.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === lang}
          data-blank={(code !== post.lang && (reading.texts[code]?.empty ?? true)) || undefined}
          onClick={() => go(code === post.lang ? `/p/${post.id}` : `/p/${post.id}/${code}`)}
        >
          {ownName(code)}
        </button>
      ))}
    </div>
  );
}

function More({ post, lang }: { post: Post; lang: string }) {
  const world = useWorld();
  const { sync, library } = world;
  const items: MenuItem[] = [
    { id: 'copy', label: '复制链接', icon: 'copy', disabled: !post.slug, run: () => void copyUrl(world, post, lang) },
    ...(post.live ? [{ id: 'open', label: '打开网页', icon: 'out' as const, run: () => void window.open(publicUrl(library, post, lang), '_blank', 'noopener') }] : []),
    post.archivedAt
      ? { id: 'back', label: '取消归档', icon: 'archive', apart: true, run: () => sync.update('post', post.id, { archivedAt: null }) }
      : { id: 'archive', label: '归档', icon: 'archive', apart: true, disabled: Boolean(post.live), hint: post.live ? '先撤下' : undefined, run: () => { archive(world, post); go('/'); } },
    ...(post.archivedAt ? [{
      id: 'delete', label: '删除', icon: 'trash' as const, danger: true,
      run: () => {
        if (!window.confirm(`删除《${titleOf(post)}》？无法恢复。`)) return;
        sync.remove('post', post.id);
        go('/');
      },
    }] : []),
  ];
  return (
    <Pop label="更多" placement="bottom-end" button={(props) => <Button icon="more" label="更多" {...props} />}>
      {(close) => <Menu items={items} onDone={close} />}
    </Pop>
  );
}

/** The other language to read from, live beside the one being written. */
function Original({ post }: { post: Post }) {
  const text = useText(post.id);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  return (
    <div ref={setScroller} className="scroll page original" aria-label="原文" role="region" tabIndex={0}>
      <article className="column">
        <p className="title" lang={post.lang}>{titleOf(post)}</p>
        <p className="meta"><span>{ownName(post.lang)}</span></p>
        {text && <Writing key={post.id} body={post.id} doc={text.doc} lang={post.lang} editable={false} scroller={scroller} />}
      </article>
    </div>
  );
}

function Translate({ post, lang, editor }: { post: Post; lang: string; editor: Editor | null }) {
  const { sync, read } = useWorld();
  const from = async () => {
    const held = sync.open(post.id);
    await held.ready;
    editor?.commands.setContent(read(held.doc).toJSON() as object, { emitUpdate: true });
    held.release();
    if (!inLang(post, 'title', lang)) sync.update('post', post.id, { [langField(post, 'title', lang)]: post.title });
    editor?.commands.focus('start');
  };
  return (
    <p className="translate">
      <button type="button" onClick={() => void from()}>从{languageName(post.lang)}版复制</button>
    </p>
  );
}

const FIELD_NAMES: Record<string, string> = {
  title: '标题', excerpt: '摘要', seoTitle: '搜索标题', seoDescription: '搜索描述', slug: '网址', tags: '标签', featured: '置顶', visibility: '公开',
  credits: 'AI 声明', shareImage: '封面', shareImageAlt: '封面', shareImageCaption: '封面', shareImageBy: '封面', canonical: '原文地址', noindex: '收录', comments: '评论', langs: '语言', publishedAt: '日期', archivedAt: '归档', lang: '语言',
};

/** Waits at the foot of the page until the owner has looked at what an agent did. */
function Agents({ post, lang, looking, onLook, onPublish }: { post: Post; lang: string; looking: boolean; onLook: (before: object | null) => void; onPublish: () => void }) {
  const { unread, asked } = post;
  const [busy, setBusy] = React.useState(false);
  if (!unread && !asked) return null;
  const run = (work: Promise<unknown>, done?: string) => {
    setBusy(true);
    work.then(() => { if (done) say(done); }, () => say('没有成功，再试一次', { bad: true })).finally(() => setBusy(false));
  };
  const body = bodyId(post, lang);
  const here = unread?.bodies.includes(body);
  const elsewhere = unread?.bodies.find((other) => other !== body);
  const parts = [...(unread?.bodies.length ? ['正文'] : []), ...new Set((unread?.fields ?? []).map((field) => FIELD_NAMES[field.split(':')[0]!] ?? field))];
  return (
    <div className="agent-bar" role="region" aria-label="Agent 的改动">
      <AgentMark name={unread?.by[0] ?? asked!.by} />
      {unread ? (
        <>
          <p>{unread.by.join('、')} 改了{parts.slice(0, 3).join('、')}{parts.length > 3 ? ' 等' : ''}<span>{ago(unread.at)}</span></p>
          {here && (
            <Button disabled={busy} aria-pressed={looking} onClick={() => (looking ? onLook(null) : run(api.without(post.id, body).then(({ doc }) => onLook(doc))))}>
              {looking ? '收起' : '看改动'}
            </Button>
          )}
          {!here && elsewhere && <Button onClick={() => go(elsewhere === post.id ? `/p/${post.id}` : `/p/${post.id}/${elsewhere.split(':')[1]}`)}>查看</Button>}
          <Button disabled={busy} onClick={() => run(api.takeBack(post.id), '已撤回')}>撤回</Button>
          <Button kind="plain" disabled={busy} onClick={() => run(api.keep(post.id))}>保留</Button>
        </>
      ) : (
        <>
          <p>{asked!.by} 请求发布{asked!.note && `：${asked!.note}`}</p>
          <Button disabled={busy} onClick={() => run(api.dismiss(post.id))}>忽略</Button>
          <Button kind="plain" disabled={busy} onClick={onPublish}>查看</Button>
        </>
      )}
    </div>
  );
}
