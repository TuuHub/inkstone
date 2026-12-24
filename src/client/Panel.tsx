import { useQueries, useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { ownKey } from '#core/shared/fields.ts';
import { authorsOf, bodyId, hasSteps, inLang, isLent, langField, langsOf, SLUG, slugFor, slugify, type Credit, type Post, type PostFields } from '#core/shared/model.ts';
import { t, titled } from '#core/shared/words.ts';
import { takeDown } from './actions.ts';
import { ask, heard, useSettled } from './answers.ts';
import { Answer } from './Fields.tsx';
import { Icon } from '#ui/icons.tsx';
import { allows, languageName, publicUrl, useFields, useGlimpses, usePosts, useRoom, useSettings, useStatus, useTags, titleOf, useWorld, type Reading } from './library.tsx';
import { Mark } from './Marks.tsx';
import { Area, Dot, Face, Line, Names, PostDot, Row, STATE_NAMES, useStanding } from './parts.tsx';
import { turn, useTurned } from './prefs.ts';
import { go, Link, to } from './route.ts';
import { moveTo, openTo, SpaceIcon, spaceName, useSpaces } from './spaces.tsx';
import { Seo } from './Seo.tsx';
import { StageWord } from './stage.tsx';
import { Button, Menu, moment, Picker, Pop, Switch, Unfold } from './ui/ui.tsx';

function Section({ name, id, count, shut = false, force = false, children }: {
  name: string;
  id: string;
  count?: number;
  /** Until somebody opens it. */
  shut?: boolean;
  /** Open for now, however it was left. */
  force?: boolean;
  children: React.ReactNode;
}) {
  const [forced, setForced] = React.useState(force);
  React.useEffect(() => { if (force) setForced(true); }, [force]);
  const key = `panel:${id}${shut ? ':open' : ''}`;
  const open = useTurned(key) === shut || forced;
  return (
    <section className="prop-section">
      <h2><button type="button" aria-expanded={open} onClick={() => { setForced(false); turn([key], open !== shut); }}>{name}{count !== undefined && <small>{count}</small>}<Icon name="right" small /></button></h2>
      <Unfold open={open} className="prop-fold">{children}</Unfold>
    </section>
  );
}

const SEO_FIELDS = ['seoTitle', 'seoDescription', 'shareImage', 'shareImageAlt', 'shareImageCaption', 'canonical', 'noindex'];

export function Panel({ post, lang, reading, open, focus, onFocused }: {
  post: Post;
  lang: string;
  reading: Reading;
  /** It is there while it is out of sight too. */
  open: boolean;
  /** A field to bring the writer to. */
  focus: string | null;
  onFocused: () => void;
}) {
  const world = useWorld();
  const { sync } = world;
  const room = useRoom(post);
  const note = room.kind === 'notes';
  const { languages, credits, comments } = useSettings();
  const fields = useFields(post);
  const glimpses = useGlimpses();
  const posts = usePosts();
  const root = React.useRef<HTMLDivElement>(null);
  const set = (fields: Partial<PostFields>) => sync.update('post', post.id, fields);

  React.useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() => {
      const row = root.current?.querySelector(`[data-field="${focus}"]`);
      row?.scrollIntoView({ block: 'nearest' });
      row?.querySelector<HTMLElement>('input, textarea, button')?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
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
  const offer = post.title.trim() ? slugFor(post, posts) : '';
  // Pages of this server lead on by themselves.
  const own = publicUrl(world, post).startsWith(`${world.library.origin}/read/`);
  const moved = post.live && post.live.fields.slug !== post.slug;

  const others = [...new Set([...langsOf(post), ...languages])].filter((code) => code !== post.lang);
  // Which language is the original is settled once there is another to tell it from.
  const settled = others.some((code) => glimpses[bodyId(post, code)]?.words);

  return (
    <div ref={root} className="panel-in">
      {/* What it is, and then what its readers get of it. */}
      <div className="props">
        {(!note || hasSteps(room)) && <Status post={post} lang={lang} />}
        <Place post={post} />
        {!note && <Row name={t('Author')} field="authors"><Authors post={post} onChange={(authors) => set({ authors })} /></Row>}
        <Row name={t('Tags')} field="tags"><Tags post={post} onChange={(tags) => set({ tags })} /></Row>
        {note && <Row name={t('Created')}><span className="prop-text">{moment(post.createdAt)}</span></Row>}
      </div>
      {!note && (
        <>
          <div className="props">
            <Row name={t('Address')} field="slug">
              <Line label={t('Address')} value={post.slug} placeholder={offer || 'my-post'} check={readSlug} onSave={(slug) => set({ slug })} />
              {!post.slug && offer && <Button className="prop-use" onClick={() => set({ slug: offer })}>{t('Use this')}</Button>}
              {moved && <p className="prop-note">{t(own ? 'Old links will lead here' : 'The site has to redirect the old address')}</p>}
            </Row>
            <Row name={t('Date')} field="publishedAt"><When post={post} onChange={(publishedAt) => set({ publishedAt })} /></Row>
            {!isLent(post.space) && <Row name={t('Visibility')} field="visibility">
              <Choose
                label={t('Who can read')}
                value={post.visibility}
                options={[{ id: 'public', label: t('Everyone') }, { id: 'page', label: t('Page'), hint: t('In no list') }, { id: 'unlisted', label: t('Unlisted'), hint: t('Anyone with the link') }]}
                onChange={(visibility) => set({ visibility })}
              />
            </Row>}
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
            {!isLent(post.space) && <Row name={t('Pin')} field="featured"><Switch label={t('Pin')} on={post.featured} onChange={(featured) => set({ featured })} /></Row>}
          </div>
          {others.length > 0 && (
            <div className="props">
              {!settled && (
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
                <Row key={code} name={t('{language} version', { language: languageName(code) })} field="langs">
                  <Switch label={t('{language} version', { language: languageName(code) })} on={post.langs.includes(code)} onChange={(on) => set({ langs: on ? [...post.langs, code] : post.langs.filter((other) => other !== code) })} />
                </Row>
              ))}
            </div>
          )}
          <div className="prop prop-tall" data-field="excerpt">
            <span className="prop-name">{t('Excerpt')}</span>
            <Area
              label={t('Excerpt')}
              lang={lang}
              className="field"
              placeholder={reading.texts[lang]?.opening}
              value={inLang(post, 'excerpt', lang)}
              onChange={(text) => set({ [langField(post, 'excerpt', lang)]: text })}
            />
          </div>
          {(credits || post.credits.length > 0) && <Credits credits={post.credits} onChange={(value) => set({ credits: value })} />}
          {fields.length > 0 && (
            <Section name={t('Fields')} id="own" force={focus?.startsWith('own:')}>
              {fields.map((field) => <Answer key={field.key} post={post} field={field} onChange={(answer) => set({ [ownKey(field.key)]: answer })} />)}
            </Section>
          )}
        </>
      )}
      <LinkedFrom key={post.id} post={post} open={open} />
      {!note && (
        <Section name={t('Search and sharing')} id="seo" shut force={focus !== null && SEO_FIELDS.includes(focus)}>
          <Seo post={post} lang={lang} opening={reading.texts[lang]?.opening ?? ''} />
        </Section>
      )}
    </div>
  );
}

/** How many are listed at first. */
const SOME = 6;

/** What was written that leads here, once anything does. */
function LinkedFrom({ post, open }: { post: Post; open: boolean }) {
  const posts = usePosts();
  const [all, setAll] = React.useState(false);
  const { data = [] } = useQuery({ ...ask.linked(post.id), enabled: open });
  const from = data.flatMap((id) => posts.find((other) => other.id === id) ?? []);
  if (!from.length) return null;
  return (
    <Section name={t('Linked from')} id="linked" count={from.length} shut>
      <ul className="prop-links">
        {(all ? from : from.slice(0, SOME)).map((other) => <li key={other.id}><Link to={to.post(other.id)}><PostDot post={other} /><span>{titleOf(other)}</span></Link></li>)}
      </ul>
      {!all && from.length > SOME && <Button className="prop-use" onClick={() => setAll(true)}>{t('More')}</Button>}
    </Section>
  );
}

/** The space it is kept in, once there is another. */
function Place({ post }: { post: Post }) {
  const world = useWorld();
  const space = useSpaces().find(({ id }) => id === post.space);
  const spaces = openTo(world);
  if (!space || !spaces.some(({ id }) => id !== space.id)) return null;
  return (
    <Row name={t('Space')} field="space">
      <Pop label={t('Space')} button={(props) => <button type="button" className="prop-button" disabled={Boolean(post.live) || isLent(post.space)} title={post.live ? t('Unpublish first') : undefined} {...props}>{spaceName(space)}</button>}>
        {(close) => <Menu onDone={close} items={spaces.map((other) => ({ id: other.id, label: spaceName(other), icon: <SpaceIcon space={other} />, checked: other.id === post.space, run: () => void moveTo(world, post, other) }))} />}
      </Pop>
    </Row>
  );
}

/** Where it stands, and what can be done about that. */
function Status({ post, lang }: { post: Post; lang: string }) {
  const world = useWorld();
  const standing = useStanding(post);
  const status = useStatus();
  return (
    <Row name={t('Status')} field="status">
      {post.live ? (
        <Pop label={t('Status')} button={(props) => <button type="button" className="prop-button prop-state" {...props}><Dot state={standing} />{STATE_NAMES[standing]}</button>}>
          {(close) => (
            <Menu
              onDone={close}
              items={[
                { id: 'open', label: t('Open page'), icon: 'out', run: () => void window.open(publicUrl(world, post, lang), '_blank', 'noopener') },
                ...(allows(world, 'publish', post) ? [{ id: 'down', label: t('Unpublish'), icon: 'down-tray' as const, danger: true, apart: true, disabled: status === 'offline', run: () => void takeDown(post) }] : []),
              ]}
            />
          )}
        </Pop>
      ) : <StageWord post={post} fixed={standing === 'archived'} className={standing === 'archived' ? 'prop-state' : 'prop-button prop-state'} />}
    </Row>
  );
}

/** Who the readers are told wrote it. */
function Authors({ post, onChange }: { post: Post; onChange: (authors: string[]) => void }) {
  const settings = useSettings();
  if (!settings.authors.length) return <button type="button" className="prop-button" data-blank="" onClick={() => go(to.settings('site'))}>{t('Add')}</button>;
  return <AuthorPick post={post} onChange={onChange} className="prop-button"><Names of={authorsOf(post, settings)} /></AuthorPick>;
}

export function AuthorPick({ post, onChange, className, children }: { post: Post; onChange: (authors: string[]) => void; className?: string; children: React.ReactNode }) {
  const settings = useSettings();
  const them = authorsOf(post, settings);
  const now = them.map(({ id }) => id);
  const label = [t('Author'), them.map(({ name }) => name || t('Untitled')).join(', ')].filter(Boolean).join(': ');
  return (
    <Pop label={t('Author')} button={(props) => <button type="button" className={className} aria-label={label} {...props}>{children}</button>}>
      {(close) => (
        <Menu
          onDone={close}
          items={[
            ...settings.authors.map((author) => ({
              id: author.id, label: author.name || t('Untitled'), icon: <Face of={author} size={18} />, checked: now.includes(author.id),
              // Several can have written it; somebody has to have.
              run: () => onChange(now.includes(author.id) ? (now.length > 1 ? now.filter((id) => id !== author.id) : now) : [...now, author.id]),
            })),
            { id: 'edit', label: t('Edit authors'), icon: 'pencil', apart: true, run: () => go(to.settings('site')) },
          ]}
        />
      )}
    </Pop>
  );
}

function Choose<Id extends string>({ label, value, options, onChange }: { label: string; value: Id; options: { id: Id; label: string; hint?: string }[]; onChange: (id: Id) => void }) {
  const now = options.find((option) => option.id === value)?.label ?? value;
  return (
    <Pop label={label} button={(props) => <button type="button" className="prop-button" aria-label={`${label}: ${now}`} {...props}>{now}</button>}>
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
        <button key={tag.id} type="button" className="chip" title={t('Remove {name}', { name: tag.name })} onClick={() => onChange(post.tags.filter((id) => id !== tag.id))}>{tag.name}<Icon name="close" small /></button>
      ))}
      <Pop label={t('Add tag')} className="hang-picker" onOpen={() => setQuery('')} button={(props) => (mine.length ? <Button icon="plus" label={t('Add tag')} className="chip-add" {...props} /> : <button type="button" className="prop-button" data-blank="" {...props}>{t('Add')}</button>)}>
        {() => (
          <Picker
            placeholder={t('Search or create')}
            query={query}
            onQuery={setQuery}
            choices={[
              ...found.map((tag) => ({ id: tag.id, label: tag.name, hint: tag['name:en'], checked: post.tags.includes(tag.id) })),
              ...(words && !exact ? [{ id: 'new', label: t('Create {name}', { name: titled(query.trim()) }) }] : []),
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

function Credits({ credits, onChange }: { credits: Credit[]; onChange: (credits: Credit[]) => void }) {
  const [query, setQuery] = React.useState('');
  const [picking, setPicking] = React.useState(false);
  const models = useQueries({ queries: credits.map((credit) => ask.model(credit.ai)) });
  const { data: found = [], isSuccess, isError } = useQuery({ ...ask.models(useSettled(query.trim(), 120)), enabled: picking });
  return (
    <div className="credits" data-field="credits">
      <Row name={t('AI credits')}>
        <Pop
          label={t('Add model')}
          className="hang-picker"
          onOpen={(open) => { setPicking(open); setQuery(''); }}
          button={(props) => <button type="button" className="prop-button" data-blank="" aria-label={t('Add model')} {...props}>{t('Add')}</button>}
        >
          {(close) => (
            <Picker
              placeholder={t('Search models')}
              query={query}
              onQuery={setQuery}
              note={isError ? t('Did not load') : isSuccess && !found.length ? t('No results') : null}
              choices={found.map((model) => ({ id: model.id, label: model.name, hint: model.providerName, checked: credits.some((credit) => credit.ai === model.id), icon: <Mark provider={model.provider} name={model.providerName} /> }))}
              onPick={(id) => {
                const model = found.find((entry) => entry.id === id);
                if (model) void heard(ask.model(id), model);
                onChange(credits.some((credit) => credit.ai === id) ? credits.filter((credit) => credit.ai !== id) : [...credits, { ai: id, note: '' }]);
                close();
                setPicking(false);
              }}
            />
          )}
        </Pop>
      </Row>
      {credits.map((credit, index) => {
        const model = models[index]?.data;
        const name = model?.name ?? credit.ai.split('/').at(-1)!;
        return (
          <div className="credit" key={credit.ai} data-bad={model === null || undefined}>
            <div className="credit-top">
              <Mark provider={credit.ai.split('/')[0]!} name={name} />
              <span title={model === null ? t('Unknown model') : credit.ai}>{name}</span>
              <Button icon="close" label={t('Remove {name}', { name })} onClick={() => onChange(credits.filter((_, at) => at !== index))} />
            </div>
            <Area label={t('What {name} helped with', { name })} placeholder={t('What it helped with')} value={credit.note} onChange={(text) => onChange(credits.map((other, at) => (at === index ? { ...other, note: text.slice(0, 500) } : other)))} />
          </div>
        );
      })}
    </div>
  );
}
