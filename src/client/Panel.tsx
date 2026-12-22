import * as React from 'react';
import * as Y from 'yjs';

import { bodyId, inLang, langField, langsOf, SLUG, slugify, type Credit, type Post, type PostFields } from '../shared/model.ts';
import type { CreditModel } from '../shared/outside.ts';
import { t } from '../shared/words.ts';
import { api, type VersionInfo } from './api.ts';
import { Writing } from './editor/Writing.tsx';
import { Icon } from './icons.tsx';
import { languageName, titleOf, useGlimpses, usePosts, useSettings, useTags, useWorld, type Reading } from './library.tsx';
import { Mark } from './Marks.tsx';
import { Area, Line } from './parts.tsx';
import { Seo } from './Seo.tsx';
import { Button, Dialog, Menu, moment, Picker, Pop, say, Switch } from './ui/ui.tsx';

export function Row({ name, field, children }: { name: string; field?: string; children: React.ReactNode }) {
  return <div className="prop" data-field={field}><span className="prop-name">{name}</span><div className="prop-value">{children}</div></div>;
}

function Section({ name, id, start = false, force, children }: { name: string; id: string; start?: boolean; force?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(() => (localStorage.getItem(`section:${id}`) ?? (start ? '1' : '0')) === '1');
  React.useEffect(() => { if (force) setOpen(true); }, [force]);
  return (
    <section className="prop-section">
      <h3><button type="button" aria-expanded={open} onClick={() => { localStorage.setItem(`section:${id}`, open ? '0' : '1'); setOpen(!open); }}>{name}<Icon name="right" size={12} /></button></h3>
      {open && children}
    </section>
  );
}

const SEO_FIELDS = ['seoTitle', 'seoDescription', 'shareImage', 'shareImageAlt', 'shareImageCaption', 'canonical', 'noindex'];

export function Panel({ post, lang, reading, focus, onFocused }: {
  post: Post;
  lang: string;
  reading: Reading;
  /** A field to bring the writer to. */
  focus: string | null;
  onFocused: () => void;
}) {
  const { sync } = useWorld();
  const { languages, credits, comments } = useSettings();
  const glimpses = useGlimpses();
  const posts = usePosts();
  const root = React.useRef<HTMLDivElement>(null);
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, fields);

  React.useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const row = root.current?.querySelector(`[data-field="${focus}"]`);
      row?.scrollIntoView({ block: 'nearest' });
      row?.querySelector<HTMLElement>('input, textarea, button')?.focus({ preventScroll: true });
      onFocused();
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, onFocused]);

  const readSlug = (raw: string) => {
    const text = raw.replace(/^.*\//u, '').toLowerCase().replace(/\s+/gu, '-');
    if (text && !SLUG.test(text)) return { bad: t('Only lowercase letters, numbers and hyphens') };
    if (text && posts.some((other) => other.id !== post.id && other.slug === text)) return { bad: t('Taken') };
    return { good: text };
  };
  const suggested = slugify(post['title:en'] || post.title).split('-').slice(0, 8).join('-');
  const free = suggested && !posts.some((other) => other.id !== post.id && other.slug === suggested);
  const moved = post.live && post.live.fields.slug !== post.slug;

  const others = [...new Set([...langsOf(post), ...languages])].filter((code) => code !== post.lang);
  // Which language is the original is settled once there is another to tell it from.
  const settled = others.some((code) => glimpses[bodyId(post, code)]?.words);

  return (
    <div ref={root} className="panel-in">
      <Row name={t('Address')} field="slug">
        <Line label={t('Address')} value={post.slug} placeholder={free ? suggested : 'my-post'} check={readSlug} onSave={(slug) => set({ slug })} />
        {!post.slug && free && <Button className="prop-use" onClick={() => set({ slug: suggested })}>{t('Use this')}</Button>}
        {moved && <p className="prop-note">{t('The old address stops working')}</p>}
      </Row>
      <Row name={t('Tags')} field="tags"><Tags post={post} onChange={(tags) => set({ tags })} /></Row>
      <Row name={t('Date')} field="publishedAt"><When post={post} onChange={(publishedAt) => set({ publishedAt })} /></Row>
      <Row name={t('Visibility')} field="visibility">
        <Choose
          label={t('Who can read')}
          value={post.visibility}
          options={[{ id: 'public', label: t('Everyone') }, { id: 'unlisted', label: t('Unlisted'), hint: t('Anyone with the link') }]}
          onChange={(visibility) => set({ visibility })}
        />
      </Row>
      <Row name={t('Pin')} field="featured"><Switch label={t('Pin')} on={post.featured} onChange={(featured) => set({ featured })} /></Row>
      {comments && (
        <Row name={t('Comments')} field="comments">
          <Choose
            label={t('Who can comment')}
            value={post.comments}
            options={[{ id: 'open', label: t('Everyone') }, { id: 'verified', label: t('Verified people') }, { id: 'closed', label: t('Close') }]}
            onChange={(value) => set({ comments: value })}
          />
        </Row>
      )}
      {others.length > 0 && !settled && (
        <Row name={t('Language')} field="lang">
          <Choose
            label={t('Language')}
            value={post.lang}
            options={[post.lang, ...others].map((code) => ({ id: code, label: languageName(code) }))}
            onChange={(code) => set({ lang: code, langs: post.langs.map((other) => (other === code ? post.lang : other)) })}
          />
        </Row>
      )}
      {others.map((code) => (
        <Row key={code} name={`${languageName(code)}版`} field="langs">
          <Switch label={`${languageName(code)}版`} on={post.langs.includes(code)} onChange={(on) => set({ langs: on ? [...post.langs, code] : post.langs.filter((other) => other !== code) })} />
        </Row>
      ))}
      {(credits || post.credits.length > 0) && <Row name={t('AI credits')} field="credits"><Credits credits={post.credits} onChange={(value) => set({ credits: value })} /></Row>}
      <div className="prop prop-tall" data-field="excerpt">
        <span className="prop-name">{lang === post.lang ? t('Excerpt') : `${languageName(lang)}摘要`}</span>
        <Area
          label={t('Excerpt')}
          lang={lang}
          className="field"
          placeholder={reading.texts[lang]?.opening }
          value={inLang(post, 'excerpt', lang)}
          onChange={(text) => set({ [langField(post, 'excerpt', lang)]: text })}
        />
      </div>
      <Section name={t('Search and sharing')} id="seo" start force={focus !== null && SEO_FIELDS.includes(focus)}>
        <Seo post={post} lang={lang} opening={reading.texts[lang]?.opening ?? ''} />
      </Section>
      <Section name={t('Version history')} id="history"><History key={bodyId(post, lang)} body={bodyId(post, lang)} post={post} /></Section>
    </div>
  );
}

function Choose<Id extends string>({ label, value, options, onChange }: { label: string; value: Id; options: { id: Id; label: string; hint?: string }[]; onChange: (id: Id) => void }) {
  return (
    <Pop label={label} button={(props) => <button type="button" className="prop-button" aria-label={label} {...props}>{options.find((option) => option.id === value)?.label ?? value}</button>}>
      {(close) => <Menu onDone={close} items={options.map((option) => ({ ...option, checked: option.id === value, run: () => onChange(option.id) }))} />}
    </Pop>
  );
}

function When({ post, onChange }: { post: Post; onChange: (date: string | null) => void }) {
  const local = post.publishedAt ? new Date(Date.parse(post.publishedAt) - new Date(post.publishedAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : '';
  return (
    <Pop label={t('Date')} button={(props) => <button type="button" className="prop-button" data-blank={post.publishedAt ? undefined : ''} {...props}>{post.publishedAt ? moment(post.publishedAt) : t('When published')}</button>}>
      {(close) => (
        <div className="when">
          <input
            type="datetime-local"
            aria-label={t('Date')}
            value={local}
            max={new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)}
            onChange={(event) => { if (event.target.value) onChange(new Date(event.target.value).toISOString()); }}
          />
          {!post.live && post.publishedAt && <Button onClick={() => { onChange(null); close(); }}>{t('Back to when published')}</Button>}
        </div>
      )}
    </Pop>
  );
}

function Tags({ post, onChange }: { post: Post; onChange: (tags: string[]) => void }) {
  const { sync } = useWorld();
  const tags = useTags();
  const [query, setQuery] = React.useState('');
  const mine = post.tags.flatMap((id) => tags.find((tag) => tag.id === id) ?? []);
  const words = query.trim().toLowerCase();
  const found = tags.filter((tag) => !words || Object.entries(tag).some(([key, value]) => (key.startsWith('name') || key === 'slug') && String(value).toLowerCase().includes(words)));
  const exact = tags.some((tag) => tag.name.toLowerCase() === words);
  return (
    <span className="chips">
      {mine.map((tag) => (
        <button key={tag.id} type="button" className="chip" title={`移除「${tag.name}」`} onClick={() => onChange(post.tags.filter((id) => id !== tag.id))}>{tag.name}<Icon name="close" size={10} /></button>
      ))}
      <Pop label={t('Add tag')} className="hang-picker" onOpen={() => setQuery('')} button={(props) => (mine.length ? <Button icon="plus" label={t('Add tag')} className="chip-add" {...props} /> : <button type="button" className="prop-button" data-blank="" {...props}>{t('Add')}</button>)}>
        {() => (
          <Picker
            placeholder={t('Search or create')}
            query={query}
            onQuery={setQuery}
            choices={[
              ...found.map((tag) => ({ id: tag.id, label: tag.name, hint: tag['name:en'], checked: post.tags.includes(tag.id) })),
              ...(words && !exact ? [{ id: 'new', label: `新建「${query.trim()}」` }] : []),
            ]}
            onPick={(id) => {
              const tag = id === 'new' ? sync.createTag({ name: query.trim(), slug: slugify(query) }) : id;
              onChange(post.tags.includes(tag) ? post.tags.filter((other) => other !== tag) : [...post.tags, tag]);
              setQuery('');
            }}
          />
        )}
      </Pop>
    </span>
  );
}

const models = new Map<string, CreditModel | null>();
function Credits({ credits, onChange }: { credits: Credit[]; onChange: (credits: Credit[]) => void }) {
  const [query, setQuery] = React.useState('');
  const [found, setFound] = React.useState<CreditModel[]>([]);
  const [note, setNote] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState(false);
  const [, redraw] = React.useReducer((count: number) => count + 1, 0);
  const ids = credits.map((credit) => credit.ai).join(',');
  React.useEffect(() => {
    for (const id of ids.split(',').filter((entry) => entry && !models.has(entry))) {
      api.model(id).then((model) => { models.set(id, model); redraw(); }, () => undefined);
    }
  }, [ids]);
  React.useEffect(() => {
    if (!picking) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      api.searchModels(query.trim(), abort.signal).then(
        (list) => { setFound(list); setNote(list.length ? null : t('No results')); },
        () => { if (!abort.signal.aborted) setNote(t('Did not load')); },
      );
    }, query ? 120 : 0);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [picking, query]);
  return (
    <div className="credits">
      {credits.map((credit, index) => {
        const model = models.get(credit.ai);
        const name = model?.name ?? credit.ai.split('/').at(-1)!;
        return (
          <div className="credit" key={credit.ai} data-bad={model === null || undefined}>
            <Mark provider={credit.ai.split('/')[0]!} name={name} />
            <div>
              <span title={model === null ? t('Unknown model') : credit.ai}>{name}</span>
              <Line label={`${name} 的用途`} placeholder={t('What it helped with')} value={credit.note} onSave={(text) => onChange(credits.map((other, at) => (at === index ? { ...other, note: text } : other)))} />
            </div>
            <Button icon="close" label={`移除 ${name}`} onClick={() => onChange(credits.filter((_, at) => at !== index))} />
          </div>
        );
      })}
      <Pop
        label={t('Add model')}
        className="hang-picker"
        onOpen={(open) => { setPicking(open); setQuery(''); }}
        button={(props) => <button type="button" className="prop-button" data-blank="" {...props}>{t('Add')}</button>}
      >
        {(close) => (
          <Picker
            placeholder={t('Search models')}
            query={query}
            onQuery={setQuery}
            note={note}
            choices={found.map((model) => ({ id: model.id, label: model.name, hint: model.providerName, checked: credits.some((credit) => credit.ai === model.id), icon: <Mark provider={model.provider} name={model.providerName} /> }))}
            onPick={(id) => {
              const model = found.find((entry) => entry.id === id);
              if (model) models.set(id, model);
              onChange(credits.some((credit) => credit.ai === id) ? credits.filter((credit) => credit.ai !== id) : [...credits, { ai: id, note: '' }]);
              close();
              setPicking(false);
            }}
          />
        )}
      </Pop>
    </div>
  );
}

function History({ body, post }: { body: string; post: Post }) {
  const { sync } = useWorld();
  const [versions, setVersions] = React.useState<VersionInfo[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [shown, setShown] = React.useState<{ version: VersionInfo; doc: Y.Doc } | null>(null);
  const load = React.useCallback(() => { api.versions(body).then((list) => { setVersions(list); setFailed(false); }, () => setFailed(true)); }, [body]);
  React.useEffect(load, [load, post.updatedAt]);
  if (failed) return <p className="prop-note">{t('Offline, not available')}</p>;
  if (!versions) return null;
  if (!versions.length) return <p className="prop-note">{t('None yet')}</p>;
  return (
    <>
      <ul className="history">
        {versions.slice(0, 40).map((version) => (
          <li key={version.id}>
            <button type="button" onClick={() => void api.version(version.id).then((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); setShown({ version, doc }); }, () => say(t('This version will not open'), { bad: true }))}>
              <span>{moment(version.at)}</span>
              <span>{version.before === 'owner' ? '' : version.before === 'server' ? t('Before conversion') : `${version.before} 改之前`}</span>
            </button>
          </li>
        ))}
      </ul>
      {shown && (
        <Dialog label={t('Version history')} className="dialog-page" onClose={() => setShown(null)}>
          <header className="dialog-head">
            <h2>{moment(shown.version.at)}</h2>
            <Button onClick={() => setShown(null)}>{t('Close')}</Button>
            <Button
              kind="main"
              disabled={sync.status === 'offline'}
              onClick={() => {
                void api.restore(shown.version.id).then(() => { say(t('Restored')); load(); }, () => say(t('That did not work, try again'), { bad: true }));
                setShown(null);
              }}
            >
              {t('Restore')}
            </Button>
          </header>
          <div className="scroll page">
            <article className="column version">
              <p className="title">{shown.version.title || titleOf(post)}</p>
              <Writing body={`version:${shown.version.id}`} doc={shown.doc} lang={body.split(':')[1] ?? post.lang} editable={false} scroller={null} />
            </article>
          </div>
        </Dialog>
      )}
    </>
  );
}

