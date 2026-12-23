// What agents would do and may do only once the owner has said yes: a row for
// each, over the posts that wait. It is said in words what will happen, with
// all it was given that those do not say.

import * as React from 'react';

import { MAIN } from '#core/shared/model.ts';
import type { Want } from '#core/shared/protocol.ts';
import { listed, locale, relay, sentence, t, titled } from '#core/shared/words.ts';
import { api } from './api.ts';
import { Icon, type IconName } from './icons.tsx';
import { titleOf, usePosts, useWorld } from './library.tsx';
import { Link, to } from './route.ts';
import { spaceName } from './spaces.tsx';
import { ago, Button, say } from './ui/ui.tsx';

type World = ReturnType<typeof useWorld>;
const NONE: Want[] = [];

/** Only the owner is asked, and all of it in one place: with the posts of the first site. */
export function useWants(space: string = MAIN): Want[] {
  const { sync, library, guest } = useWorld();
  const wants = React.useSyncExternalStore(sync.subscribe, () => sync.wants);
  return library.owner && !guest && space === MAIN ? wants : NONE;
}

/** What it is about, and which of what was given the words have said. */
interface Told { said: string; icon: IconName; told: string[]; danger?: boolean }

const text = (value: unknown) => String(value ?? '').trim();
/** Whatever a post, a tag or a space is given by. */
const lineIn = (file: string, name: string) => new RegExp(`^${name}:\\s*(.+?)\\s*$`, 'mu').exec(file)?.[1];

function tell(world: World, { what, given }: Want): Told {
  const { sync } = world;
  const post = () => { const found = sync.posts.find(({ id }) => id === given.post); return titled(found ? titleOf(found) : text(given.post)); };
  const space = (by: unknown = MAIN) => { const found = sync.spaces.find(({ id, name }) => id === by || name.toLowerCase() === text(by).toLowerCase()); return found ? spaceName(found) : text(by); };
  switch (what) {
    case 'delete': {
      const danger = { icon: 'trash', danger: true } as const;
      if (given.post !== undefined) return { ...danger, said: t('Delete {title}', { title: post() }), told: ['post'] };
      if (given.tag !== undefined) return { ...danger, said: t('Delete the tag {name}', { name: sync.tags.find(({ id, slug }) => id === given.tag || slug === given.tag)?.name ?? text(given.tag) }), told: ['tag'] };
      if (given.space !== undefined) return { ...danger, said: t('Delete the space {name}', { name: space(given.space) }), told: ['space'] };
      if (given.block !== undefined) return { ...danger, said: t('Delete the block {name}', { name: sync.blocks.find(({ name }) => name === text(given.block).toLowerCase())?.label || text(given.block) }), told: ['block'] };
      const remark = sync.remarks.find(({ id }) => id === given.comment);
      return { ...danger, said: remark?.text ? t('Delete the comment {title}', { title: titled(remark.text.slice(0, 60)) }) : t('Delete a comment'), told: ['comment'] };
    }
    case 'retry_release': return { icon: 'again', said: t('Publish {title} again', { title: post() }), told: ['post'] };
    case 'unpublish_post': return { icon: 'hidden', said: t('Unpublish {title}', { title: post() }), told: ['post'] };
    case 'share_note': return given.open === true
      ? { icon: 'link', said: t('Share {title} by link', { title: post() }), told: ['post', 'open'] }
      : { icon: 'link', said: t('Stop sharing {title}', { title: post() }), told: ['post', 'open'] };
    case 'save_space': {
      if (given.space !== undefined && given.conventions_page !== undefined && Object.keys(given).length === 2) {
        const page = sync.posts.find(({ id }) => id === given.conventions_page);
        const [name, told] = [space(given.space), ['space', 'conventions_page']];
        return { icon: 'bot', told, said: given.conventions_page ? t('Use {title} as the writing conventions of {name}', { title: titled(page ? titleOf(page) : text(given.conventions_page)), name }) : t('Remove the writing conventions of {name}', { name }) };
      }
      return given.space === undefined
      ? { icon: 'grid', said: given.kind === 'site' ? t('Add the site {name}', { name: text(given.name) }) : t('Add the space {name}', { name: text(given.name) }), told: ['name', 'kind'] }
      : { icon: 'grid', said: t('Change the space {name}', { name: space(given.space) }), told: ['space'] };
    }
    case 'connect_site': return { icon: 'link', said: t('Change the connection of {name}', { name: space(given.space) }), told: ['space'] };
    case 'connect_storage': return { icon: 'disk', said: t('Change where files are stored'), told: [] };
    case 'set_settings': return Object.keys(given).length === 1 && given.name !== undefined
      ? { icon: 'text', said: t('Rename the site to {name}', { name: text(given.name) }), told: ['name'] }
      : { icon: 'gear', said: t('Change the site settings'), told: [] };
    case 'set_preferences': return { icon: 'gear', said: t('Change your preferences'), told: [] };
    case 'set_backups': return { icon: 'archive', said: t('Change the backups'), told: [] };
    case 'save_block': {
      const file = text(given.file);
      const name = lineIn(file, 'block') ?? '';
      const known = sync.blocks.some((block) => block.name === name || block.name === given.was);
      return { icon: 'block', said: known ? t('Change the block {name}', { name: lineIn(file, 'label') ?? name }) : t('Add the block {name}', { name: lineIn(file, 'label') ?? name }), told: ['file', 'was'] };
    }
    case 'redraw_blocks': return { icon: 'block', said: given.block === undefined ? t('Update the blocks in published posts') : t('Update {name} in published posts', { name: text(given.block) }), told: ['block'] };
    case 'make_speech': return { icon: 'wave', said: t('Generate the speech of {title}', { title: post() }), told: ['post'] };
    case 'set_speech': return { icon: 'wave', said: given.try === undefined ? t('Change the speech settings') : t('Read a line out'), told: [] };
    default: return { icon: 'bot', said: what, told: [] };
  }
}

/** What a field is called here. One that has no word goes by the name the agent gave. */
const NAMES: Record<string, string> = {
  name: t('Name'), icon: t('Icon'), logo: t('Icon'), accent: t('Accent'), languages: t('Language'), translate: t('Translate new posts'), authors: t('Authors'), font: t('Writing font'),
  music: 'Apple Music', credits: t('AI credits'), comments: t('Comments'), address: t('Post address'), translation: t('Translation address'), draft: t('Draft preview'), card: t('Share images'), card_theme: t('Share image look'),
  hook: t('Deploy hook'), conventions_page: t('Writing conventions'), repository: t('Repository'), branch: t('Branch'), generator: t('Generator'), new_key: t('Access key@site'), drop_key: t('Revoke the access key'), notify: t('Notifications'), stop_notifying: t('Remove the notification'), try_notifying: t('Send a test'), endpoint: t('Endpoint'), bucket: t('Bucket'), region: t('Region'), folder: t('Folder'), public: t('Public address'),
  every: t('Back up'), keep: t('Keep@copies'), with_notes_under: t('With the notes under it'), opens: t('Open at start'), list_is_dense: t('Compact'), list_covers: t('Cover'), list_excerpts: t('Excerpt'), list_tags: t('Tags'), text_size: t('Font size'), line_height: t('Line height'), line_width: t('Line width'),
  indent: t('First-line indent'), space_between_scripts: t('Space between Chinese and Latin'), focus: t('Focus mode'), typewriter: t('Typewriter scrolling'), length: t('Word count'), spelling: t('Spell check'), author: t('Author'),
  lang: t('Language'), out: t('Publish'), model: t('Model'), voice: t('Voice'), style: t('Reading style'), pronunciation: t('Pronunciation'), reads: t('What is read'), make_on_publish: t('Generate on publishing'), player: t('Player'), try: t('Preview text'),
};
function shown(value: unknown): string {
  if (typeof value === 'boolean') return value ? t('On') : t('Off');
  if (Array.isArray(value)) return listed(value.map(shown));
  if (value && typeof value === 'object') return text((value as { name?: unknown }).name) || JSON.stringify(value);
  return value === null || value === '' ? t('Not set') : typeof value === 'number' ? value.toLocaleString(locale) : text(value);
}

function Row({ want }: { want: Want }) {
  const world = useWorld();
  usePosts();
  const [busy, setBusy] = React.useState<'yes' | 'no' | null>(null);
  const { said, icon, told, danger } = tell(world, want);
  const rest = Object.entries(want.given).filter(([name, value]) => !told.includes(name) && value !== undefined);
  const post = want.post && world.sync.posts.find(({ id }) => id === want.post);
  const answer = async (yes: boolean) => {
    setBusy(yes ? 'yes' : 'no');
    try {
      const came = yes ? await api.sayYes(want.id) : void await api.sayNo(want.id);
      if (came && !came.done) say(sentence([t('That did not work'), relay(came.why)]), { bad: true });
    } catch {
      say(t('That did not work, try again'), { bad: true });
      setBusy(null);
    }
  };
  return (
    <li className="want">
      <span className="want-mark"><Icon name={icon} /></span>
      <div className="want-text">
        <b>{post ? <Link to={to.post(post.id)}>{said}</Link> : said}</b>
        {rest.length > 0 && <dl>{rest.map(([name, value]) => <div key={name}><dt>{NAMES[name] ?? name}</dt><dd title={shown(value)}>{shown(value)}</dd></div>)}</dl>}
        <small>{sentence([want.agent, ago(want.at)])}</small>
      </div>
      <Button kind="plain" disabled={busy !== null} onClick={() => void answer(false)}>{t('Refuse')}</Button>
      <Button kind={danger ? 'danger' : 'main'} disabled={busy !== null} onClick={() => void answer(true)}>{danger ? t('Delete') : t('Allow')}</Button>
    </li>
  );
}

export function Wants({ wants }: { wants: Want[] }) {
  if (!wants.length) return null;
  return (
    <section>
      <h2>{t('Agent requests')}</h2>
      <ul className="wants">{wants.map((want) => <Row key={want.id} want={want} />)}</ul>
    </section>
  );
}
