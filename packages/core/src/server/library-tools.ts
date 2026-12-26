// The rest of what the owner can do, for agents: what holds the posts, and how
// the whole of it is set up. Who gets in, and how, is not among it.

import { nameAt, titleFrom } from '../shared/attachments.ts';
import { BadChange, changeScene, describeScene, type Changes } from '../shared/board/change.ts';
import { drawScene } from '../shared/board/draw.ts';
import { BadScene, LIMITS, readScene } from '../shared/board/scene.ts';
import { CARD_SERVICE, CARD_THEMES, readCard } from '../shared/card.ts';
import { BLOCK_CHECKS, FIELD_TYPES, whyNot } from '../shared/blocks/define.ts';
import { largest, pixelsOf, shapeOf } from '../shared/crop.ts';
import { authorLook } from '../shared/face/address.ts';
import { below, hasSteps, isByHand, MAIN, OWNER, slugify, TRASH_DAYS, type Author, type Models, type Post, type SettingsFields, type Shared, type ShareHow, type Space } from '../shared/model.ts';
import { cutOf, cutThere, measuresAt, measuresIn } from '../shared/pictures.ts';
import { builtIns } from '../shared/templates.ts';
import type { LinkFace } from '../../../text/src/cards.ts';
import { USUAL } from '../shared/keys.ts';
import { may } from '../shared/may.ts';
import { LEADINGS, REMINDS, SIZES, type Prefs } from '../shared/prefs.ts';
import { drawsWith, fieldsWith, placesOf, SAID, SAYS_AT } from '../shared/says.ts';
import type { Version } from '../shared/version.ts';
import type { Agent } from './auth.ts';
import type { Backups, Plan } from './backup.ts';
import type { Config } from './config.ts';
import { conventionsOf, spacesUnder, toldOf } from './conventions.ts';
import { drawingFrom } from './drawing.ts';
import { faceOf, fetchOut, leadsOut } from './face.ts';
import { asNamed, MEDIA_NAME, type Files, type Refusal } from './files.ts';
import { Mistake, missing } from './mistake.ts';
import { searchModels } from './outside.ts';
import type { Notices } from './notices.ts';
import type { Outlets } from './outlets.ts';
import { looksIn } from './people.ts';
import { BLANKS, GENERATORS } from './pages.ts';
import type { Sites } from './sites.ts';
import type { Songs } from './songs.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import type { Usage } from './usage.ts';
import { BY, flag, list, number, string, type Input, type Outcome, type Tool } from './tool.ts';

const FILE_LIMIT = 50 * 1024 * 1024;
const FILE_TIMEOUT = 60_000;

/** What is said of a picture that has no scene in it. */
const NO_BOARD = 'Nobody has edited this picture as a board, so there is nothing in it to change piece by piece. To change it, attach a new svg and put its address in place of this one.';
/** A drawing up to here is given whole, so that whoever goes on with it does not draw it from memory. */
const GIVEN_WHOLE = 60_000;
const colourOf = (what: string) => string(`${what}: #rrggbb, a name or "transparent".`);
/** What can be said of a thing on a diagram, whether it is new there or not. */
const ON_BOARD = {
  text: string('Its words: of a text, or the label of a shape or an arrow. Empty takes them away.'),
  x: number('Its left edge, as read_board counts.'), y: number('Its top edge.'), width: number('A text wraps at it.'), height: number('Not for a text.'),
  stroke: colourOf('Line and words'), fill: colourOf('Inside'),
};

/** What is the owner's own, and not the library's. */
export interface Own {
  /** Gives them another face, everywhere. False when it cannot be one. */
  wear: (avatar: string) => boolean;
  likes: () => Prefs;
  /** Says what is wrong with it, or nothing. */
  prefer: (set: Record<string, unknown>) => string | null;
  version: () => Promise<Version | null>;
  backups?: Backups;
  usage: Usage;
}

export interface Desk {
  store: Store;
  sites: Sites;
  outlets: Outlets;
  notices: Notices;
  files: Files;
  texts: Texts;
  config: Config;
  songs: Songs;
  post: (input: Input, agent: Agent) => Post;
  /** The posts and notes this agent may know of. */
  posts: (agent: Agent) => Post[];
  /** Opens a note to whoever has its link, or shuts it. */
  share: (model: 'post' | 'space', id: string, open: boolean, how: ShareHow, by: string) => Shared | null | undefined;
  /** Another address for it. */
  rekey: (model: 'post' | 'space', id: string, by: string) => void;
  own: Own;
  change: (tx: { model: 'space' | 'tag' | 'settings' | 'post' | 'remark' | 'block'; record: string; op: 'create' | 'update' | 'delete'; set: Record<string, unknown> }, agent: Agent) => Outcome;
}

export const nameOf = (store: Store, space: Space) => space.name || (space.id === MAIN ? store.settings.name : space.kind === 'site' ? 'Site' : 'Notes');
export const sees = (agent: Pick<Agent, 'spaces'>, space: string) => agent.spaces === null || agent.spaces.includes(space);

/** By id or by name, among those the agent may see. */
const openTo = (store: Store, agent: Agent): Space[] => store.list('space').filter((space) => sees(agent, space.id));
export function spaceNamed(store: Store, name: unknown, agent: Agent): Space | undefined {
  const wanted = String(name).trim().toLowerCase();
  const open = openTo(store, agent);
  return open.find(({ id }) => id.toLowerCase() === wanted) ?? open.find((space) => nameOf(store, space).toLowerCase() === wanted);
}
export function tagNamed(store: Store, name: unknown): Models['tag'] | undefined {
  const wanted = String(name).trim().toLowerCase();
  const all = store.list('tag');
  return all.find(({ id }) => id === name) ?? all.find((tag) => [tag.name, tag.slug].some((other) => other.toLowerCase() === wanted));
}
export function tagOf(store: Store, name: unknown): Models['tag'] {
  const found = tagNamed(store, name);
  if (!found) throw missing(`There is no tag "${String(name)}". list_tags shows them.`);
  return found;
}
export const blockNamed = (store: Store, name: unknown): Models['block'] | undefined => store.get('block', String(name)) ?? store.list('block').find((entry) => entry.name === String(name).toLowerCase());
export function blockOf(store: Store, name: unknown): Models['block'] {
  const found = blockNamed(store, name);
  if (!found) throw missing(`There is no block "${String(name)}" that was made here.`);
  return found;
}
export function spaceOf(store: Store, name: unknown, agent: Agent): Space {
  const open = openTo(store, agent);
  const found = spaceNamed(store, name, agent);
  if (!found) throw missing(`There is no space "${String(name)}". There ${open.length === 1 ? 'is' : 'are'}: ${open.map((space) => nameOf(store, space)).join(', ') || 'none'}.`);
  return found;
}

const SETTINGS = {
  name: ['name', string('What the whole of it is called.')],
  logo: ['logo', string('Address of the mark in the corner. Empty for the usual one.')],
  logo_is_ink: ['logoInk', flag('The mark is one colour on nothing, so it takes the colour of the text.')],
  accent: ['accent', string('#rrggbb, or empty for plain ink.')],
  languages: ['languages', list('Codes such as zh and en, the usual one first.')],
  translate: ['translate', flag('Whether a new post starts out in every language.')],
  authors: ['authors', list('Whoever posts can be by, the usual one first. Replaces the list: read it before and keep the ids.', {
    type: 'object', properties: { id: string('Left out for somebody new.'), name: string('As readers see it.'), url: string('Their page.'), avatar: string('What they look like, everywhere: the address of a picture (add_file gives one), or /face/<number>.svg for a drawn face, any number up to 4294967295.'), bio: string('A line about them.'), person: string('`owner` when it is the owner, whose face it has then. Kept when left out.', { enum: ['owner'] }) }, required: ['name'],
  })],
  font: ['font', string('What texts are written in here.', { enum: ['sans', 'serif', 'kai', 'mono'] })],
  music: ['music', flag('Songs in texts.')],
  credits: ['credits', flag('Naming the AI that helped.')],
  comments: ['comments', flag('Whether the site has comments by readers.')],
} satisfies Named<SettingsFields>;
const orNone = (description: string, more: object = {}) => ({ type: ['string', 'null'], description, ...more });
/** How the owner alone sees it, on every screen of theirs. */
const LIKES = {
  accent: ['accent', orNone('#rrggbb, empty for plain ink, or null for the one of the library.')],
  tab_badge: ['badge', flag('A ring over the icon in the tab.')],
  opens: ['opens', string('What is there when Inkstone is opened.', { enum: ['last', 'spaces', 'all', 'waiting', 'new'] })],
  dates: ['dates', string('How the app writes days: Dec 24, 12/24 or 2026-12-24.', { enum: ['words', 'figures', 'iso'] })],
  help_buttons: ['asks', flag('The question marks that open the manual.')],
  sidebar_hides: ['hidden', { type: 'array', items: { type: 'string' }, description: 'What is left out of the sidebar, all of it: waiting, drafts, deferred, published, pages, unlisted, archived, tags, trash, site, github, or the id of a space.' }],
  insert_menu_hides: ['out', { type: 'array', items: { type: 'string' }, description: 'What is left out of the insert menu, all of it, such as gallery, video, h4, table, html, mark- and the name of a block, or code- and a language. Typing the name after / still finds it.' }],
  bar_hides: ['more', { type: 'array', items: { type: 'string' }, description: 'Buttons over a text that are under More instead: preview, panel, find, share.' }],
  post_list: ['list', string('How much of each post the list says.', { enum: ['full', 'compact', 'titles'] })],
  font: ['font', orNone('What the owner writes in, or null for the one of the library.', { enum: ['sans', 'serif', 'kai', 'mono', null] })],
  text_size: ['size', { type: 'number', description: `In px, ${SIZES.least} to ${SIZES.most}. A phone may have its own.` }],
  line_height: ['leading', { type: 'number', description: `${LEADINGS.least} to ${LEADINGS.most}.` }],
  line_width: ['width', string('How long a line is.', { enum: ['narrow', 'regular', 'wide'] })],
  indent: ['indent', flag('Paragraphs begin two characters in.')],
  space_between_scripts: ['spaced', flag('A little air between Han characters and Latin letters. Nothing is put into the text.')],
  focus: ['focus', string('Keeps the line that is written at one height. With sentence or paragraph, all but that steps back.', { enum: ['off', 'typewriter', 'sentence', 'paragraph'] })],
  length: ['count', flag('How long the text is, over it.')],
  spelling: ['spell', flag('Marks words the browser does not know.')],
  smart_punctuation: ['quotes', flag('Straight quotes, -- and ... become what they stand for as they are typed.')],
  full_width_signs: ['wide', flag('Full-width signs count as those of Markdown: ～～ as ~~, ￥ as $.')],
  floating_tools: ['tools', flag('The bar over selected words, the + and the handle beside a line. Shortcuts and / work without them.')],
  reminders: ['remind', { type: 'array', items: { type: 'string', enum: [...REMINDS] }, description: 'What they are reminded of while they are away, all of it: a deferred draft on its day, comments that wait for them, agents that wait for a yes. Where reminders go is only for them to say, under Settings, Reminders.' }],
  shortcuts: ['keys', { type: 'object', additionalProperties: { type: ['string', 'null'] }, description: `Keys chosen instead of the usual ones, such as {"bold": "⌘⌥B"}. null is the usual one again. The usual ones: ${Object.entries(USUAL).map(([name, keys]) => `${name} ${keys}`).join(', ')}.` }],
  author: ['author', orNone('The id of who a new post is by, or null for the first of them.')],
} satisfies Named<Prefs>;
/** Fields by the names an agent knows them by. */
type Named<All> = Record<string, [keyof All & string, object]>;
const inNames = <All, Names extends Named<All>>(names: Names, all: All) => Object.fromEntries(Object.entries(names).map(([name, [field]]) => [name, all[field]])) as { [Name in keyof Names]: All[Names[Name][0]] };
const inFields = (names: Record<string, [string, object]>, given: Input) => Object.fromEntries(Object.entries(given).map(([name, value]) => [names[name]![0], value]));
const readSettings = ({ settings, db }: Store) => {
  const looks = looksIn(db);
  return { ...inNames(SETTINGS, settings), authors: settings.authors.map(({ person, ...author }) => ({ ...author, ...(person === OWNER ? { person } : {}), avatar: authorLook({ ...author, person }, looks) })) };
};

/** Where a note that is handed out can be read. */
export const linkTo = (config: Config, { key }: Shared) => `${config.origin}/n/${key}`;

export function libraryTools({ store, sites, outlets, notices, files, texts, config, songs: shop, post, posts, share, rekey, own: { wear, likes, prefer, version, backups, usage }, change }: Desk, agent: Agent): Tool[] {
  const { languages, music, credits } = store.settings;
  /** What it goes by, also where the owner has set that up outside. */
  const addresses = (space: Space) => {
    const { address, translation, pages } = placesOf(space);
    const home = space.id === MAIN && !address ? config.site : null;
    return { address: home?.post ?? address, translation: home?.translation ?? translation, pages, draft: sites.draft(space.id) ?? '' };
  };
  /** The one it goes by, or null where there is none or no saying which. */
  const pageAt = (name: unknown): string | null => { try { return post({ post: name }, agent).id; } catch { return null; } };
  const isBuiltIn = (name: string) => builtIns(languages[0]!).some(({ id }) => id === name);
  /** Its id, also of one that is there from the start. */
  const templateAt = (name: string): string => {
    if (!name || isBuiltIn(name)) return name;
    const id = pageAt(name);
    if (!id || store.get('post', id)?.keptAs !== 'template') throw new Mistake(`There is no template "${name}". list_posts shows them with kept_as.`);
    return id;
  };
  /** By its title. Of one that is gone, or that this agent does not see, there is nothing to say. */
  const templateIn = ({ begins = '' }: Space): string => (!begins || isBuiltIn(begins) ? begins : pageAt(begins) ? store.get('post', begins)?.title ?? '' : '');
  const describe = (space: Space) => ({
    space: space.id, name: nameOf(store, space), kind: space.kind, sort: isByHand(space) ? 'hand' as const : 'date' as const, steps: hasSteps(space), icon: space.icon, ...(space.kind === 'site' ? { ...addresses(space), time_zone: placesOf(space).zone || 'UTC', reader: sites.reader(space.id), markdown: space.markdown !== false, draws: drawsWith(space), card: space.card ?? '', card_theme: space.cardTheme ?? '', card_over: space.cardOver === true, fields: fieldsWith(space), ...(space.says ? { says_itself: space.says } : {}), hook: sites.links(space.id).hook, key: sites.links(space.id).key, repository: sites.links(space.id).outlet, ghost: sites.links(space.id).ghost, notifies: notices.all(space.id).map(({ id, name, address, trouble }) => ({ id, name, address, ...(trouble ? { trouble } : {}) })) } : {}),
    holds: posts(agent).filter((entry) => entry.space === space.id && !entry.archivedAt).length,
    ...toldOf(conventionsOf(store, texts, space.id)),
    template: templateIn(space),
  });

  /** A drawing that is kept here, and the board in it: null when nobody has edited it as one. */
  const boardAt = async (address: unknown) => {
    const url = URL.parse(String(address), config.origin);
    const name = url?.href.startsWith(`${config.origin}/media/`) ? url.pathname.slice(7) : '';
    if (!MEDIA_NAME.test(name)) throw new Mistake('Give the address of the diagram\'s picture as it stands in the text, such as /media/….svg. Only pictures kept here can be read or changed.');
    if (!name.endsWith('.svg')) throw new Mistake('That picture is no diagram: only an SVG can be one. To put a diagram in its place, attach a new svg.');
    const file = await files.serve(name, new Request(url!.href));
    if (!file.ok) throw new Mistake('There is no picture at that address. read gives a text with its addresses in it.');
    // Told before it is read: a picture that is kept here may be far larger than a board.
    if (Number(file.headers.get('content-length')) > LIMITS.svg) {
      await file.body?.cancel();
      throw new Mistake('That picture is too large to be read as a board.');
    }
    const svg = await file.text();
    const scene = await readScene(svg).catch((error: unknown) => {
      if (error instanceof BadScene) throw new Mistake(`${error.message} Tell the owner: drawing it anew would lose what they laid out.`);
      throw error;
    });
    return { svg, scene };
  };
  const tools: Tool[] = [
    {
      name: 'list_spaces',
      description: 'Where things are kept. A site\'s space holds drafts and what readers have; what is in a space for notes stays here. conventions is how the owner wants things written there.',
      needs: 'read',
      properties: {},
      run: () => ({ spaces: store.list('space').filter((space) => sees(agent, space.id)).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)).map(describe) }),
    },
    {
      name: 'save_space',
      description: 'Opens a new space, or changes the one given.',
      needs: 'manage',
      properties: {
        space: string('The one to change: its id or name. A new one when left out.'), name: string('What it is called.'), icon: string('One emoji, or empty.'),
        kind: string('site: what is in it goes out to readers once it is published. notes: it stays here. Changing it publishes nothing, and is refused while readers have something from it. The first space is always a site.', { enum: ['notes', 'site'] }),
        sort: string('date: the latest first. hand: in an order of their own, and under one another, as in a book or a manual. What lies under another is kept while it goes by date.', { enum: ['date', 'hand'] }), steps: flag('Whether what is being written there says how far along it is (stage of set_post).'),
        conventions_page: string('The page that says how things are to be written there, such as the tone and how tags are used: its title, slug or id. Every agent is given it before it writes there. Several spaces can have the same. The owner is asked first. Empty for none.'),
        template: string('What the owner begins there starts as this one: a template\'s title or id, or homework, report or meeting. Empty for a blank page. What you write there does not.'),
        address: string('For a site: where its posts end up, such as https://example.com/blog/{slug}. {year}, {month} and {day} are the day it was published. Empty for pages of this server.'),
        time_zone: string('For a site with the day in its addresses: where that day begins and ends, such as Asia/Shanghai. Empty for UTC.'),
        reader: flag('Whether anybody can also read the posts of a site elsewhere here, under /read. Yes when never set.'),
        markdown: flag('Whether agents get its posts as Markdown. Yes when never set.'),
        translation: string('For a site: the same for a translation, with {lang} in it too.'), pages: string('For a site: where its pages are, those posts with visibility page, such as https://example.com/{slug}. Empty for among its posts.'), draft: string('For a site: its page for a post that is not out yet, such as https://example.com/draft/{key}/{lang}.'), draws: list('For a site: names of the blocks it draws in its own way, `cards` for galleries, link cards and the like, or `*` for all. It gets those as they were written, and every other block finished.'), order: { type: 'number', description: 'The lowest stands first.' },
        card: string(`For a site: what draws the picture of shared links where there is no cover: an OGIS (?date= leaves the date off), or any address with {title} in it, and {excerpt}, {site}, {author}, {tag}, {date}, {lang}, {image} or {ts}. ${CARD_SERVICE} when never set. Empty for none.`),
        card_theme: string(`For a site with an OGIS: the look, one of ${CARD_THEMES.map(([id]) => id).join(', ')}.`),
        card_over: flag('Also over covers.'),
        fields: list('For a site: what it asks of each post besides, such as a rating. The site gets the answers by their keys. Replaces the list: read it before and keep the rest. A key that changes leaves the answers given so far behind.', {
          type: 'object', required: ['key', 'label', 'type'],
          properties: { key: string('What the site knows it by: small latin letters, digits and -.'), label: string('What the writer sees.'), type: string('What it takes.', { enum: [...FIELD_TYPES] }), required: flag('A post cannot go out without it.'), options: list('For a choice.'), min: number('For a number.'), max: number('For a number.'), start: string('What the site gets when it is empty. For a switch: on.') },
        }),
      },
      first: ({ conventions_page: page }) => {
        // Nobody is to say yes to what cannot be.
        if (page && !pageAt(page)) throw new Mistake('conventions_page is a page that is there: its title, slug or id. A new one is written with create_post first. What one says is the owner\'s to change, so propose that on the page itself with suggest_edits.');
        return page !== undefined;
      },
      run: (input) => {
        const { space: name, card_theme: cardTheme, card_over: cardOver, time_zone: zone, conventions_page: page, template, ...rest } = input;
        const set = { ...rest, ...(template === undefined ? {} : { begins: templateAt(String(template)) }), ...(page === undefined ? {} : { conventions: page ? pageAt(page) : '' }), ...(zone === undefined ? {} : { zone }), ...(cardTheme === undefined ? {} : { cardTheme }), ...(cardOver === undefined ? {} : { cardOver }), ...(typeof input.card === 'string' ? { card: readCard(input.card.trim()) ?? input.card } : {}) };
        if (input.fields !== undefined && !BLOCK_CHECKS.fields(input.fields)) throw new Mistake(`fields: ${whyNot('fields', input.fields)}.`);
        if (name !== undefined) {
          const { id } = spaceOf(store, name, agent);
          const said = change({ model: 'space', record: id, op: 'update', set }, agent);
          return { ...describe(store.get('space', id)!), ...said };
        }
        if (agent.spaces) throw new Mistake('You are only let into some spaces, so you cannot open another.');
        if (!String(input.name ?? '').trim()) throw new Mistake('A new space needs a name.');
        const id = crypto.randomUUID();
        change({ model: 'space', record: id, op: 'create', set: { order: Math.max(0, ...store.list('space').map(({ order }) => order)) + 1, ...set } }, agent);
        return describe(store.get('space', id)!);
      },
    },
    {
      name: 'connect_site',
      description: 'Ties a site to its space here: the hook that is called when a post goes out or comes back in, and the key the site reads posts with. A site built from files, such as one by Hugo or Hexo, takes a repository instead: each post is then committed there as a page of Markdown. Says how it stands when nothing is given. The addresses are set with save_space.',
      needs: 'manage',
      properties: {
        space: string('Id or name of the site\'s space. The first site when left out.'),
        site: string(`The site's own address, such as https://example.com: it is asked what it says of itself, which then stands for all that save_space leaves empty. It says that in ${SAYS_AT}, a public file of JSON: ${Object.keys(SAID).join(', ')}, all optional. The addresses begin with / and have the blanks of save_space (drafts is its draft); draws and fields are as there. Asked again after each release. Empty to go by it no longer.`),
        hook: string('A deploy hook or any address that takes a POST. Empty for none.'),
        repository: string('Address of the site\'s repository at GitHub, Gitea or Forgejo, such as https://github.com/ada/blog, or of its Ghost. Empty to stop writing there; what is there stays.'),
        repository_key: string('An access token that may write there, or an Admin API key of Ghost. Can be left out to change something else about the same one.'),
        branch: string('The usual one of the repository when left out.'),
        generator: string('What the site is built with. Found out when left out.', { enum: [...GENERATORS] }),
        place: string('Where a post goes, such as content/posts/{slug}.{lang}.md. The site\'s usual language does without the {lang} part.'),
        front: string(`The lines on top of a page, in YAML, as the site's theme wants them. Blanks: ${BLANKS.map((name) => `{${name}}`).join(' ')}, and {fields.rating} for a field of the site's own, which goes in under its name when it is not placed. A line with nothing to say is left out.`),
        send_all: flag('Writes every published post there. For after connecting it or changing how pages are written.'),
        notify: string('An address that is told when a post is out, and unlike the hook only once readers have it: a Slack, Discord, Feishu or Lark webhook gets a line for each new post, any other a signed event for each new, changed or unpublished one. Its secret is given this once. Those there stay.'),
        stop_notifying: string('Id of one of notifies, to take it away.'),
        try_notifying: string('Id of one of notifies: sends it a line to see whether it comes through.'),
        new_key: flag('Makes a key and gives it, this once. The one before goes on until a day after the site first used the new one.'),
        drop_key: flag('Ends every key of the site at once: it can read nothing here until it has a new one.'),
      },
      run: async (input) => {
        const { id, kind } = spaceOf(store, input.space ?? MAIN, agent);
        if (kind !== 'site') throw new Mistake('What is in that space does not go out. kind of save_space changes that.');
        if (input.site === '') sites.forget(id);
        else if (input.site !== undefined) {
          const address = String(input.site).trim();
          const heard = await sites.hear(id, address.includes('://') ? address : `https://${address}`);
          if (!heard) throw new Mistake(`That site says nothing of itself: there is no ${SAYS_AT}. Put one there, or set the addresses with save_space.`);
          if ('wrong' in heard) throw new Mistake(`${SAYS_AT}: ${[heard.wrong.name, heard.wrong.why].filter(Boolean).join(': ')}.`);
        }
        if (input.hook !== undefined) {
          const hook = String(input.hook).trim();
          // What only this machine can reach is the owner's to point at.
          if (hook && !await leadsOut(hook)) throw new Mistake('A hook has to be an https address out on the web. The owner can set one inside their own network under settings.');
          if (!sites.setHook(id, hook)) throw new Mistake('That is not an address.');
        }
        let told: { id: string; secret: string | null } | null = null;
        if (input.notify !== undefined) {
          const address = String(input.notify).trim();
          if (!await leadsOut(address)) throw new Mistake('That has to be an address out on the web. The owner can add one inside their own network under settings.');
          told = notices.add(id, address);
          if (!told) throw new Mistake('That is not an address, or it is there already.');
        }
        if (input.stop_notifying !== undefined && !notices.remove(id, String(input.stop_notifying))) throw missing('Nobody by that id is told. list_spaces shows them.');
        const trouble = input.try_notifying === undefined ? null : await notices.test(id, String(input.try_notifying));
        if (trouble === undefined) throw missing('Nobody by that id is told. list_spaces shows them.');
        if (trouble) throw new Mistake(`It did not come through: ${trouble}.`);
        const about = ['repository', 'repository_key', 'branch', 'generator', 'place', 'front'].filter((name) => input[name] !== undefined);
        if (input.repository === '') outlets.leave(id);
        else if (about.length) {
          const address = input.repository === undefined ? sites.outlet(id)?.web : String(input.repository).trim();
          if (!address) throw new Mistake('Say which repository.');
          if (!await leadsOut(address.includes('://') ? address : `https://${address}`)) throw new Mistake('A repository has to be out on the web. The owner can set one inside their own network under settings.');
          const said = (name: string) => (input[name] === undefined ? undefined : String(input[name]));
          const refused = await outlets.connect(id, { address, key: said('repository_key'), branch: said('branch'), generator: said('generator'), place: said('place'), front: said('front') });
          if (refused) throw new Mistake(`${refused.error}${refused.field ? ` (${refused.field})` : ''}.`);
        }
        const sent = input.send_all === true ? await outlets.sendAll(id) : null;
        if (sent?.error) throw new Mistake(`${sent.error}.`);
        if (input.drop_key === true) sites.dropKey(id);
        const key = input.new_key === true ? { new_key: sites.newKey(id) } : {};
        return { ...describe(store.get('space', id)!), reads_from: `${config.origin}/api/site/posts`, ...key, ...(told ? { notify: { id: told.id, ...(told.secret ? { secret: told.secret } : {}) } } : {}), ...(sent ? { sent: sent.sent } : {}) };
      },
    },
    {
      name: 'connect_storage',
      description: 'Where pictures, sound and film are kept: on this server, or in a bucket that speaks S3, such as Cloudflare R2. When nothing is given, says how it stands and what takes the room. A bucket is tried before it is used. Addresses in texts stay the same whatever is chosen.',
      needs: 'manage',
      outside: true,
      properties: {
        endpoint: string('Address of the S3 API, such as https://<account>.r2.cloudflarestorage.com.'),
        bucket: string('Name of the bucket.'),
        key: string('Access key id.'),
        secret: string('Secret access key.'),
        region: string('Found out from the endpoint when left out.'),
        folder: string('Goes before the name of each file. None when left out.'),
        public: string('Address where anybody can read the bucket. Published posts then take their files from there.'),
        here: flag('Keeps new files on this server again.'),
        again: string('The id of a bucket that was connected before, to put new files there again.'),
        move: flag('Brings the files that lie elsewhere to where new ones go. Goes on by itself; ask again to see how far it is.'),
        shrink: flag('Makes pictures that are larger than a page can show smaller. Their addresses stay. Goes on by itself.'),
      },
      run: async (input) => {
        if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
        if (input.here === true && input.endpoint !== undefined) throw new Mistake('Give either here or a bucket.');
        if (input.here === true) files.leave();
        const say = (refused: Refusal) => new Mistake('field' in refused ? `The bucket was not taken: check ${refused.field}.` : `The bucket was not taken: ${{ unreachable: 'nothing answers at that address', denied: 'the key may not read and write there', public: 'the public address does not show its files', other: `it answered ${refused.code}` }[refused.trouble]}.`);
        if (input.again !== undefined) {
          const refused = await files.use(String(input.again));
          if (refused === undefined) throw missing('There is no bucket with that id. Give nothing to see those there are.');
          if (refused) throw say(refused);
        }
        if (input.endpoint !== undefined) {
          for (const address of [input.endpoint, input.public]) {
            const there = String(address ?? '').trim();
            // What only this machine can reach is the owner's to point at.
            if (there && !await leadsOut(/^https?:/iu.test(there) ? there : `https://${there}`)) throw new Mistake('A bucket has to be out on the web. The owner can connect one inside their own network under settings.');
          }
          const refused = await files.connect({ ...input, prefix: input.folder });
          if (refused) throw say(refused);
        }
        if (input.move === true) files.move();
        if (input.shrink === true && !files.canLighten) throw new Mistake('Nothing here can make pictures smaller. That needs Inkstone on a machine of its own.');
        if (input.shrink === true) files.lighten();
        const { bucket, leaning, saved, ...rest } = files.storage();
        const room = Object.keys(input).length ? null : await usage.look();
        const spaceName = (id: string) => { const space = store.get('space', id); return space ? nameOf(store, space) : id; };
        const titleOf = (id: string) => store.get('post', id)?.title ?? '';
        const takes = room && {
          spaces: room.spaces.map(({ id, files: count, bytes }) => ({ space: spaceName(id), files: count, bytes })),
          largest_posts: room.spaces.flatMap(({ posts: all }) => all).sort((a, b) => b.bytes - a.bytes).slice(0, 20).map(({ id, files: count, bytes }) => ({ post: id, title: titleOf(id), files: count, bytes })),
          trash: room.trash, unused: room.unused, can_shrink: room.advice.pictures,
        };
        return { ...(takes ? { takes } : {}), shrinking: leaning, kept: bucket ? 'in a bucket' : 'here', ...(bucket ? { bucket: { address: bucket.address, folder: bucket.prefix, public: bucket.public } } : {}), ...rest };
      },
    },
    {
      name: 'share_note',
      description: 'Lets whoever has the link read a note, or a whole space in an order of its own, without signing in, or takes that back. The link stays the same whatever is changed about it, also when it is ended and shared again. Letting people in to write by it is for the owner alone.',
      needs: 'publish',
      properties: { post: string('The note: its id.'), space: string('Instead of a note: the space, by its id or name. All that is in it, also what comes later, but no conventions.'), open: flag('false ends it at once: whoever opens the link can only ask the owner to be let in.'), comments: flag('Whether they may write in the margin, under a name they give. They may when left out.'), below: flag('Whether every page under it comes along, also those made later. Only the note itself when left out.'), code: flag('Whether the link asks for a short access code. The answer has it: hand it over with the link.'), new_link: flag('true gives it another link and another code. The one before leads nowhere.') },
      required: ['open'],
      run: (input) => {
        if ((input.post === undefined) === (input.space === undefined)) throw new Mistake('Say which: a post or a space.');
        const room = input.space === undefined ? null : spaceOf(store, input.space, agent);
        if (room && !isByHand(room) && input.open === true) throw new Mistake('Only a space in an order of its own can be shared whole. save_space with sort hand makes it one.');
        const id = room?.id ?? post(input, agent).id;
        if (input.new_link === true) rekey(room ? 'space' : 'post', id, agent.name);
        const shared = share(room ? 'space' : 'post', id, input.open === true, { ...(input.comments === undefined ? {} : { remarks: input.comments === true }), ...(input.below === undefined ? {} : { under: input.below === true }), ...(input.code === undefined ? {} : { code: input.code === true }) }, agent.name);
        if (shared === undefined) throw new Mistake('Only notes are shared by a link. A post is published, or shown early with preview_post.');
        return shared ? { shared: true, url: linkTo(config, shared), comments: shared.remarks, ...(shared.write ? { edit: true } : {}), below: shared.under === true, ...(shared.code ? { code: shared.code } : {}) } : { shared: false };
      },
    },
    {
      name: 'save_tag',
      description: 'Makes a tag, or changes the one given wherever it is used.',
      needs: 'write',
      properties: { tag: string('The one to change: its name, slug or id. A new one when left out.'), name: string('What readers see, in the given language.'), lang: string('The first of the languages when left out.', { enum: languages }), slug: string('The last part of its address.'), image: string('The picture a site puts behind its name, by its address. Empty for none. It takes the permission to publish.'), image_by: BY },
      run: (input) => {
        const set: Record<string, unknown> = {};
        if (input.image !== undefined || input.image_by !== undefined) {
          if (!may(agent, 'publish')) throw new Mistake('Readers see the picture of a tag at once, and you may not publish here.');
          if (input.image !== undefined) set.image = input.image;
          // Whose the last one was says nothing of this one.
          set.imageBy = input.image_by ? { name: '', url: '', ...input.image_by as object } : null;
        }
        if (input.name !== undefined) set[input.lang === undefined || input.lang === languages[0] ? 'name' : `name:${String(input.lang)}`] = String(input.name).trim();
        if (input.slug !== undefined) set.slug = input.slug;
        if (set.name === '') throw new Mistake('A tag needs a name.');
        // One that is there already is not made twice.
        const known = input.tag === undefined ? store.list('tag').find(({ name }) => name.toLowerCase() === String(set.name ?? '').toLowerCase()) : tagOf(store, input.tag);
        if (known && agent.spaces !== null && !posts(agent).some((entry) => entry.tags.includes(known.id)) && store.list('post').some((entry) => entry.tags.includes(known.id))) throw new Mistake('That tag is only on posts you do not see, so it is not yours to change.');
        if (!known && !set.name) throw new Mistake('A new tag needs a name in the first language.');
        const id = known?.id ?? crypto.randomUUID();
        const said = change({ model: 'tag', record: id, op: known ? 'update' : 'create', set: known ? set : { slug: slugify(String(set.name)), ...set } }, agent);
        const { createdAt: _c, updatedAt: _u, ...tag } = store.get('tag', id)!;
        return { ...tag, ...said };
      },
    },
    {
      name: 'get_settings',
      description: 'How all of this is set up: its name and mark, colours, languages, authors, and which extras are on.',
      needs: 'read',
      properties: {},
      run: async () => {
        const runs = await version();
        return { ...readSettings(store), ...(runs && { version: runs.now, ...(runs.newer && { newer_version: runs.newer }) }) };
      },
    },
    {
      name: 'set_settings',
      description: 'Changes the settings given and leaves the others.',
      needs: 'manage',
      properties: Object.fromEntries(Object.entries(SETTINGS).map(([name, [, about]]) => [name, about])),
      run: (input) => {
        if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
        const set = inFields(SETTINGS, input);
        if (Array.isArray(set.authors)) {
          const looks = looksIn(store.db);
          set.authors = (set.authors as Partial<Author>[]).map(({ avatar, person, ...author }) => {
            const known = store.settings.authors.find(({ id }) => id === author.id);
            const whole: Author = { name: '', url: '', bio: '', ...author, ...(person === OWNER || known?.person ? { person: person === OWNER ? person : known!.person } : {}), id: author.id || crypto.randomUUID(), avatar: known?.avatar ?? '' };
            // As it was read, or not said: they stay as they are.
            if (avatar === undefined || avatar === authorLook(whole, looks)) return whole;
            if (!whole.person || !looks[whole.person]) return { ...whole, avatar };
            // Everybody chooses their own face, and an agent stands in for the owner alone.
            if (whole.person !== OWNER) throw new Mistake(`${whole.name} signs in here and chooses their own face.`);
            if (!wear(avatar)) throw new Mistake('avatar has to be the address of a picture, or /face/<number>.svg.');
            return whole;
          });
        }
        const said = change({ model: 'settings', record: 'settings', op: 'update', set }, agent);
        return { ...readSettings(store), ...said };
      },
    },
    {
      name: 'set_preferences',
      description: 'How the owner likes to read and write here: size and face of the text, the list, focus. Theirs alone, on every screen they use, and nothing readers see. Changes what is given, leaves the rest, and says how all of it stands.',
      needs: 'manage',
      properties: Object.fromEntries(Object.entries(LIKES).map(([name, [, about]]) => [name, about])),
      run: (input) => {
        if (agent.spaces !== null) throw new Mistake('This is for all the owner sees here, and you may only work in some spaces of it.');
        const wrong = prefer(inFields(LIKES, input));
        if (wrong) throw new Mistake(`${wrong}.`);
        return inNames(LIKES, likes());
      },
    },
    ...(backups ? [{
      name: 'set_backups',
      description: 'How often all of this is copied, and how many copies stay. Says how it stands and which copies there are: beside the library, and in a drive elsewhere when the owner has connected one. Only the owner can connect a drive, take a copy away or go back to one.',
      needs: 'manage',
      properties: { every: string('A day, a week, or not at all.', { enum: ['day', 'week', 'off'] }), keep: { type: ['integer', 'null'], description: 'How many. null for all of them.' }, now: { type: 'boolean', description: 'Sends a copy to the drive now.' } },
      run: ({ now, ...input }) => {
        if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
        if (!backups.set(input as Partial<Plan>)) throw new Mistake('every is day, week or off, and keep is a number of copies or null.');
        if (now === true && !backups.drive?.state().drive) throw new Mistake('No drive is connected. Only the owner can connect one.');
        if (now === true) backups.drive!.copy();
        const { drive, ...rest } = backups.now();
        return { ...rest, drive: drive?.drive ? { ...drive, kinds: undefined } : null };
      },
    } satisfies Tool] : []),
    {
      name: 'add_file',
      description: 'Keeps a picture, sound, film or paper (PDF, Office, EPUB, zip and the like) here and gives its address and the Markdown that puts it in a text.',
      needs: 'write',
      outside: true,
      properties: { url: string('Where to get it from.'), data: string('The file itself in base64, instead of url.'), svg: string('SVG diagram to edit as a board: rect, ellipse or polygon boxes with text in, marker-end arrows edge to edge; plain fills, no images/scripts.'), type: string('With data: such as image/png.'), shows: string('What a picture shows, for whoever cannot see it.'), name: string('A paper\'s name, such as report.pdf.') },
      run: async (input) => {
        if (['url', 'data', 'svg'].filter((from) => input[from] !== undefined).length !== 1) throw new Mistake('Give one of url, data or svg.');
        let file: Response;
        let name = String(input.name ?? '');
        if (input.url !== undefined) {
          const found = await fetchOut(String(input.url), AbortSignal.timeout(FILE_TIMEOUT), { Accept: 'image/*,audio/*,video/*,*/*;q=0.5' }).catch(() => null);
          if (!found?.response.ok) throw new Mistake('There is no file to be had at that address.');
          file = asNamed(found.response, found.at);
          name ||= nameAt(String(input.url));
        } else if (input.svg !== undefined) {
          const drawn = drawingFrom(String(input.svg));
          if ('wrong' in drawn) throw new Mistake(drawn.wrong);
          file = new Response(drawn.svg, { headers: { 'Content-Type': 'image/svg+xml' } });
        } else file = new Response(Buffer.from(String(input.data), 'base64'), { headers: { 'Content-Type': String(input.type ?? '') } });
        const kept = await files.keep(file, FILE_LIMIT);
        if ('error' in kept) throw new Mistake(kept.error === 'type' ? 'That kind of file cannot be kept.' : kept.error === 'demo' ? 'This is a demo and takes no files. Name the address of a picture instead.' : 'The file is empty, or larger than 50 MB.');
        files.prepare(kept.url);
        const src = new URL(kept.url, config.origin).href;
        const kind = kept.type.split('/')[0]!;
        return { address: src, markdown: texts.blockMarkdown(kind === 'image' ? { type: 'figure', attrs: { src, alt: String(input.shows ?? '') } } : kind === 'audio' || kind === 'video' ? { type: kind, attrs: { src } }
          : { type: 'file', attrs: { src, name, size: kept.size }, ...(titleFrom(name) ? { content: [{ type: 'text', text: titleFrom(name) }] } : {}) }) };
      },
    },
    {
      name: 'read_board',
      description: 'What is on a diagram that is kept here: each thing with its id, type, words, place and size, and what an arrow goes from and to.',
      needs: 'read',
      properties: { board: string('The address of its picture.') },
      required: ['board'],
      run: async (input) => {
        const { scene, svg } = await boardAt(input.board);
        if (scene) return { elements: describeScene(scene) };
        return { note: NO_BOARD, ...(svg.length <= GIVEN_WHOLE ? { svg } : {}) };
      },
    },
    {
      name: 'change_board',
      description: 'Changes a diagram that somebody has edited as a board, piece by piece, and keeps the rest where they put it. Do this instead of drawing it anew. First remove, then add, then set, by the ids read_board gives. Gives a new address and its Markdown: put it in the text in place of the old one.',
      needs: 'write',
      properties: {
        board: string('The address of its picture.'),
        remove: list('Ids to take away, their labels with them. An arrow that joined one stays, loose: take it too if it should go.'),
        add: list('New things. Give each a place, or it goes to the top left corner. A shape without a size fits its words. An arrow takes from and to instead of a place.', { type: 'object', properties: {
          type: string('What it is.', { enum: ['rectangle', 'ellipse', 'diamond', 'text', 'arrow'] }), id: string('One of your own, so that an arrow added with it can join it.'), ...ON_BOARD,
          from: string('Of an arrow: the id it starts at.'), to: string('The id it points to.'),
        }, required: ['type'] }),
        set: list('What is different on things that are there: only what you name changes. Arrows follow what they join, so they are not moved or sized themselves. To join an arrow elsewhere, remove it and add another.', { type: 'object', properties: { id: string('Of the thing.'), ...ON_BOARD }, required: ['id'] }),
        shows: string('What it shows now, for whoever cannot see it.'),
      },
      required: ['board'],
      run: async ({ board, shows, ...changes }) => {
        const { scene } = await boardAt(board);
        if (!scene) throw new Mistake(NO_BOARD);
        if (Object.values(changes).every((some) => Array.isArray(some) && !some.length)) throw new Mistake('Say what to change: remove, add or set.');
        let drawn: { svg: string; added: string[] };
        try {
          const { scene: after, added } = changeScene(scene, changes as Changes);
          drawn = { svg: await drawScene(after), added };
          // What is given out has to open again.
          await readScene(drawn.svg);
        } catch (error) {
          if (error instanceof BadChange) throw new Mistake(error.message);
          if (error instanceof BadScene) throw new Mistake('With these changes the diagram would be more than a board can hold. Add less, or remove something.');
          throw error;
        }
        const kept = await files.keep(new Response(drawn.svg, { headers: { 'Content-Type': 'image/svg+xml' } }), FILE_LIMIT);
        if ('error' in kept) throw new Mistake(kept.error === 'demo' ? 'This is a demo and takes no files.' : 'The picture could not be kept. It may be too large.');
        const src = new URL(kept.url, config.origin).href;
        return { address: src, markdown: texts.blockMarkdown({ type: 'figure', attrs: { src, alt: String(shows ?? '') } }), added: drawn.added, note: 'Put the new address in the text in place of the old one, with write.' };
      },
    },
    ...(files.cuts ? [{
      name: 'crop_picture',
      description: 'Cuts a picture down to a part of it. The whole one stays as it is, so put the new address in the text in place of the old one. Say what is wanted with `shape`, or name the part itself with `left`, `top`, `width` and `height`. All of these are shares of the picture from 0 to 1, counted from its top left.',
      needs: 'write',
      outside: true,
      properties: {
        picture: string('Its address.'),
        shape: string('Width:height, such as 1:1 or 16:9. Takes the largest such part.'),
        focus_x: number('With shape: what should stay in sight, from the left; 0.5 when left out.'),
        focus_y: number('The same from the top.'),
        left: number('Where the part begins.'), top: number('Where the part begins.'), width: number('How wide it is.'), height: number('How high it is.'),
        shows: string('What it shows now, for whoever cannot see it.'),
      },
      required: ['picture'],
      run: async (input) => {
        const src = new URL(String(input.picture), config.origin).href;
        const named = ['left', 'top', 'width', 'height'].filter((name) => input[name] !== undefined);
        const shape = input.shape === undefined ? null : shapeOf(String(input.shape));
        if ((input.shape === undefined) === (named.length === 0) || (named.length && named.length < 4)) throw new Mistake('Give either shape, or all of left, top, width and height.');
        if (input.shape !== undefined && !shape) throw new Mistake('A shape is two numbers, such as 16:9.');
        const share = (name: string, usual = 0.5) => { const n = Number(input[name] ?? usual); if (!(n >= 0 && n <= 1)) throw new Mistake(`${name} is a share of the picture, from 0 to 1.`); return n; };
        const part = shape ? null : { x: share('left'), y: share('top'), w: share('width'), h: share('height') };
        if (part && (!part.w || !part.h || part.x + part.w > 1.0001 || part.y + part.h > 1.0001)) throw new Mistake('That part does not lie within the picture.');
        const near = { x: share('focus_x'), y: share('focus_y') };
        const choose = (w: number, h: number) => pixelsOf(part ?? largest(shape!, w / h, near), w, h);
        const said = (address: string, w: number, h: number) => ({ address, width: w, height: h, markdown: texts.blockMarkdown({ type: 'figure', attrs: { src: address, alt: String(input.shows ?? '') } }) });
        const get = (address: string, accept: string) => fetchOut(address, AbortSignal.timeout(FILE_TIMEOUT), { Accept: accept }).then((found) => (found?.response.ok ? found.response : null), () => null);

        if (cutThere(src, null)) {
          const size = measuresIn(await get(measuresAt(src), 'application/json').then((answer) => answer?.json() ?? {}).catch(() => ({})) as object);
          if (!size) throw new Mistake('That picture cannot be had.');
          // A part of what the address shows now, not of what was cut away before.
          const now = cutOf(src) ?? { x: 0, y: 0, ...size };
          const { x, y, w, h } = choose(now.w, now.h);
          return said(cutThere(src, { x: now.x + x, y: now.y + y, w, h })!, w, h);
        }
        const own = src.startsWith(`${config.origin}/media/`) ? new URL(src).pathname.slice(7) : null;
        const whole = own ? await files.serve(own, new Request(src)) : await get(src, 'image/*');
        if (!whole?.ok) throw new Mistake('That picture cannot be had.');
        const cut = await files.cut(whole, choose, FILE_LIMIT);
        if (!cut) throw new Mistake('Only JPEG, PNG and WebP pictures can be cut, up to 50 MB.');
        if ('error' in cut) throw new Mistake(cut.error === 'demo' ? 'This is a demo and takes no files.' : 'The picture could not be kept.');
        return said(new URL(cut.url, config.origin).href, cut.w, cut.h);
      },
    } satisfies Tool] : []),
    {
      name: 'make_link_card',
      description: 'Looks at a page and gives the Markdown of a card that links to it, with its title, a line about it and its picture.',
      needs: 'read',
      outside: true,
      properties: { url: string('The page.') },
      required: ['url'],
      run: async (input) => {
        const face: LinkFace | null = await faceOf(String(input.url), store.settings.languages, (at) => sites.keyAt(at));
        if (!face) throw new Mistake('That page does not say anything about itself. A plain link will do.');
        return { markdown: texts.blockMarkdown({ type: 'bookmark', attrs: { url: String(input.url), ...face } }) };
      },
    },
    ...(music ? [{
      name: 'find_songs',
      description: 'Searches Apple Music. Each song comes with the line that puts it in a text.',
      needs: 'read',
      outside: true,
      properties: { query: string('Title, artist, or both.') },
      required: ['query'],
      run: async (input) => {
        const songs = await shop.search(String(input.query)).catch(() => { throw new Mistake('Apple Music cannot be asked right now.'); });
        return { songs: songs.map(({ id, title, artist, album, year }) => ({ title, artist, album, year, markdown: `[!music id=${id}]` })) };
      },
    } satisfies Tool] : []),
    ...(credits ? [{
      name: 'find_models',
      description: 'The AI models by the names that credits use.',
      needs: 'read',
      outside: true,
      properties: { query: string('Maker or model.') },
      required: ['query'],
      run: async (input) => ({ models: (await searchModels(String(input.query)).catch(() => { throw new Mistake('The list of models cannot be had right now.'); })).map(({ id, name, providerName }) => ({ model: id, name, by: providerName })) }),
    } satisfies Tool] : []),
    {
      name: 'delete',
      description: `Removes one thing, only when the owner asked for that very thing to be deleted. A post or note can be had back for ${TRASH_DAYS} days with restore_post. All else is gone for good. What readers have has to be unpublished first, and a space has to be empty.`,
      needs: 'delete',
      final: true,
      properties: { post: string('A post or note: its id.'), with_notes_under: flag('Needed when other notes lie under it: they go too.'), tag: string('Its name, slug or id.'), space: string('Its id or name.'), comment: string('Its id.'), block: string('One made here: its name. Texts that hold it keep its words.') },
      first: (input) => {
        const page = input.post === undefined ? null : pageAt(input.post);
        return page !== null && [{ id: page }, ...below(store.list('post'), page)].some((entry) => spacesUnder(store, entry).length > 0);
      },
      run: (input) => {
        const { with_notes_under: under, ...which } = input;
        const [[model, name] = [], more] = Object.entries(which);
        if (!model || more) throw new Mistake('Name one thing to delete.');
        if (model === 'post') {
          const entry = post(input, agent);
          const inside = below(store.list('post'), entry.id);
          if (inside.length && under !== true) throw new Mistake(`${inside.length} more lie under it and would go too: ${inside.slice(0, 10).map(({ title }) => title || 'Untitled').join(', ')}. Move them, or say with_notes_under.`);
          change({ model, record: entry.id, op: 'delete', set: {} }, agent);
          return { deleted: true, ...(store.inTrash(entry.id) ? { can_be_restored_for_days: TRASH_DAYS } : {}) };
        }
        if (model === 'tag') {
          if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
          const { id, name: called } = tagOf(store, name);
          const used = store.list('post').filter((entry) => entry.tags.includes(id));
          if (used.length) throw new Mistake(`"${called}" is on ${used.length} ${used.length === 1 ? 'post' : 'posts'}. Take it off them first.`);
          change({ model, record: id, op: 'delete', set: {} }, agent);
        } else if (model === 'space') change({ model, record: spaceOf(store, name, agent).id, op: 'delete', set: {} }, agent);
        else if (model === 'block') {
          const block = blockOf(store, name);
          if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
          change({ model, record: block.id, op: 'delete', set: {} }, agent);
        } else {
          const remark = store.get('remark', String(name));
          if (!remark || !posts(agent).some(({ id }) => id === remark.post)) throw missing(`There is no comment "${String(name)}".`);
          change({ model: 'remark', record: remark.id, op: 'delete', set: {} }, agent);
        }
        return { deleted: true };
      },
    },
  ];
  return tools;
}
