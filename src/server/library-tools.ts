// The rest of what the owner can do, for agents: what holds the posts, and how
// the whole of it is set up. Who gets in, and how, is not among it.

import { CARD_SERVICE, CARD_THEMES, readCard } from '../shared/card.ts';
import { below, MAIN, slugify, type Models, type Post, type SettingsFields, type Shared, type Space } from '../shared/model.ts';
import type { LinkFace } from '../shared/text/cards.ts';
import type { Agent } from './auth.ts';
import type { Config } from './config.ts';
import { faceOf, fetchOut, leadsOut } from './face.ts';
import type { Files } from './files.ts';
import { Mistake } from './mistake.ts';
import { searchModels } from './outside.ts';
import type { Outlets } from './outlets.ts';
import { BLANKS, GENERATORS } from './pages.ts';
import type { Sites } from './sites.ts';
import type { Songs } from './songs.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import { flag, list, string, type Input, type Outcome, type Tool } from './tool.ts';

const FILE_LIMIT = 50 * 1024 * 1024;
const FILE_TIMEOUT = 60_000;

export interface Desk {
  store: Store;
  sites: Sites;
  outlets: Outlets;
  files: Files;
  texts: Texts;
  config: Config;
  songs: Songs;
  post: (input: Input, agent: Agent) => Post;
  /** The posts and notes this agent may know of. */
  posts: (agent: Agent) => Post[];
  /** Opens a note to whoever has its link, or shuts it. */
  share: (id: string, open: boolean, remarks: boolean | undefined, by: string) => Shared | null | undefined;
  change: (tx: { model: 'space' | 'tag' | 'settings' | 'post' | 'remark' | 'block'; record: string; op: 'create' | 'update' | 'delete'; set: Record<string, unknown> }, agent: Agent) => Outcome;
}

export const nameOf = (store: Store, space: Space) => space.name || (space.id === MAIN ? store.settings.name : space.kind === 'site' ? 'Site' : 'Notes');
export const sees = (agent: Pick<Agent, 'spaces'>, space: string) => agent.spaces === null || agent.spaces.includes(space);

/** By id or by name, among those the agent may see. */
export function spaceOf(store: Store, name: unknown, agent: Agent): Space {
  const wanted = String(name).trim().toLowerCase();
  const open = store.list('space').filter((space) => sees(agent, space.id));
  const found = open.find(({ id }) => id.toLowerCase() === wanted) ?? open.find((space) => nameOf(store, space).toLowerCase() === wanted);
  if (!found) throw new Mistake(`There is no space "${String(name)}". There ${open.length === 1 ? 'is' : 'are'}: ${open.map((space) => nameOf(store, space)).join(', ') || 'none'}.`);
  return found;
}

const SETTINGS: Record<string, [keyof SettingsFields, object]> = {
  name: ['name', string('What the whole of it is called.')],
  logo: ['logo', string('Address of the mark in the corner. Empty for the usual one.')],
  logo_is_ink: ['logoInk', flag('The mark is one colour on nothing, so it takes the colour of the text.')],
  accent: ['accent', string('#rrggbb, or empty for plain ink.')],
  languages: ['languages', list('Codes such as zh and en, the usual one first.')],
  translate: ['translate', flag('Whether a new post starts out in every language.')],
  authors: ['authors', list('Whoever posts can be by, the usual one first. Replaces the list: read it before and keep the ids.', {
    type: 'object', properties: { id: string('Left out for somebody new.'), name: string('As readers see it.'), url: string('Their page.'), avatar: string('Address of a picture.'), bio: string('A line about them.') }, required: ['name'],
  })],
  font: ['font', string('What texts are written in here.', { enum: ['sans', 'serif', 'kai', 'mono'] })],
  music: ['music', flag('Songs in texts.')],
  credits: ['credits', flag('Naming the AI that helped.')],
  comments: ['comments', flag('Whether the site has comments by readers.')],
};
const readSettings = (settings: SettingsFields) => Object.fromEntries(Object.entries(SETTINGS).map(([name, [field]]) => [name, settings[field]]));

/** Where a note that is handed out can be read. */
export const linkTo = (config: Config, { key }: Shared) => `${config.origin}/n/${key}`;

export function libraryTools({ store, sites, outlets, files, texts, config, songs: shop, post, posts, share, change }: Desk, agent: Agent): Tool[] {
  const { languages, music, credits } = store.settings;
  const tagOf = (name: unknown): Models['tag'] => {
    const wanted = String(name).trim().toLowerCase();
    const found = store.list('tag').find((tag) => tag.id === name || [tag.name, tag.slug].some((other) => other.toLowerCase() === wanted));
    if (!found) throw new Mistake(`There is no tag "${String(name)}". list_tags shows them.`);
    return found;
  };
  /** What it goes by, also where the owner has set that up outside. */
  const addresses = ({ id, address, translation }: Space) => {
    const home = id === MAIN && !address ? config.site : null;
    return { address: home?.post ?? address, translation: home?.translation ?? translation, draft: sites.draft(id) ?? '' };
  };
  const describe = (space: Space) => ({
    space: space.id, name: nameOf(store, space), kind: space.kind, icon: space.icon, ...(space.kind === 'site' ? { ...addresses(space), draws: space.draws, card: space.card ?? '', card_theme: space.cardTheme ?? '', hook: sites.links(space.id).hook, key: sites.links(space.id).key, repository: sites.links(space.id).outlet } : {}),
    holds: posts(agent).filter((entry) => entry.space === space.id && !entry.archivedAt).length,
  });

  const tools: Tool[] = [
    {
      name: 'list_spaces',
      description: 'Where things are kept. A site\'s space holds drafts and what readers have; a space for notes is the owner\'s own and never goes out.',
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
        kind: string('For a new one. It stays what it is.', { enum: ['notes', 'site'] }), address: string('For a site: where its posts end up, such as https://example.com/blog/{slug}. Empty for pages of this server.'),
        translation: string('For a site: the same for a translation, with {lang} in it too.'), draft: string('For a site: its page for a post that is not out yet, such as https://example.com/draft/{key}/{lang}.'), draws: list('For a site: names of the blocks it draws in its own way, `cards` for galleries, link cards and the like, or `*` for all. It gets those as they were written, and every other block finished.'), order: { type: 'number', description: 'The lowest stands first.' },
        card: string(`For a site: the service that draws the picture shared links show for a post without a cover. The address of an OGIS, or any address with {title} in it, and {excerpt}, {site}, {author}, {tag}, {date}, {lang} or {ts} where wanted. ${CARD_SERVICE} when never set. Empty for none.`),
        card_theme: string(`For a site with an OGIS: the look, one of ${CARD_THEMES.map(([id]) => id).join(', ')}.`),
      },
      run: (input) => {
        const { space: name, card_theme: cardTheme, ...rest } = input;
        const set = { ...rest, ...(cardTheme === undefined ? {} : { cardTheme }), ...(typeof input.card === 'string' ? { card: readCard(input.card.trim()) ?? input.card } : {}) };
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
        hook: string('A deploy hook or any address that takes a POST. Empty for none.'),
        repository: string('Address of the site\'s repository at GitHub, Gitea or Forgejo, such as https://github.com/ada/blog. Empty to stop writing there; the pages stay.'),
        repository_key: string('An access token that may write there. Can be left out to change something else about the same repository.'),
        branch: string('The usual one of the repository when left out.'),
        generator: string('What the site is built with. Found out when left out.', { enum: [...GENERATORS] }),
        place: string('Where a post goes, such as content/posts/{slug}.{lang}.md. The site\'s usual language does without the {lang} part.'),
        front: string(`The lines on top of a page, in YAML, as the site's theme wants them. Blanks: ${BLANKS.map((name) => `{${name}}`).join(' ')}. A line with nothing to say is left out.`),
        send_all: flag('Writes every published post to the repository, in one commit. For after connecting it or changing how pages are written.'),
        new_key: flag('Makes a key and gives it, this once. The one before goes on until a day after the site first used the new one.'),
      },
      run: async (input) => {
        const { id, kind } = spaceOf(store, input.space ?? MAIN, agent);
        if (kind !== 'site') throw new Mistake('That is a space for notes. Those never go out.');
        if (input.hook !== undefined) {
          const hook = String(input.hook).trim();
          // What only this machine can reach is the owner's to point at.
          if (hook && !await leadsOut(hook)) throw new Mistake('A hook has to be an https address out on the web. The owner can set one inside their own network under settings.');
          if (!sites.setHook(id, hook)) throw new Mistake('That is not an address.');
        }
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
        const key = input.new_key === true ? { new_key: sites.newKey(id) } : {};
        return { ...describe(store.get('space', id)!), reads_from: `${config.origin}/api/site/posts`, ...key, ...(sent ? { sent: sent.sent } : {}) };
      },
    },
    {
      name: 'connect_storage',
      description: 'Where pictures, sound and film are kept: on this server, or in a bucket that speaks S3, such as Cloudflare R2. Says how it stands when nothing is given. A bucket is tried before it is used. Addresses in texts stay the same whatever is chosen.',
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
        move: flag('Brings the files that lie elsewhere to where new ones go. Goes on by itself; ask again to see how far it is.'),
      },
      run: async (input) => {
        if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
        if (input.here === true && input.endpoint !== undefined) throw new Mistake('Give either here or a bucket.');
        if (input.here === true) files.leave();
        if (input.endpoint !== undefined) {
          for (const address of [input.endpoint, input.public]) {
            const there = String(address ?? '').trim();
            // What only this machine can reach is the owner's to point at.
            if (there && !await leadsOut(/^https?:/iu.test(there) ? there : `https://${there}`)) throw new Mistake('A bucket has to be out on the web. The owner can connect one inside their own network under settings.');
          }
          const refused = await files.connect({ ...input, prefix: input.folder });
          if (refused) throw new Mistake('field' in refused ? `The bucket was not taken: check ${refused.field}.` : `The bucket was not taken: ${{ unreachable: 'nothing answers at that address', denied: 'the key may not read and write there', public: 'the public address does not show its files', other: `it answered ${refused.code}` }[refused.trouble]}.`);
        }
        if (input.move === true) files.move();
        const { bucket, ...rest } = files.storage();
        return { kept: bucket ? 'in a bucket' : 'here', ...(bucket ? { bucket: { address: bucket.address, folder: bucket.prefix, public: bucket.public } } : {}), ...rest };
      },
    },
    {
      name: 'share_note',
      description: 'Lets whoever has the link read a note, without signing in, or takes that back. Shared again it gets another link. Only that note: not what lies under it.',
      needs: 'publish',
      properties: { post: string('The note: its id.'), open: flag('false ends it at once.'), comments: flag('Whether they may write in the margin, under a name they give. They may when left out.') },
      required: ['post', 'open'],
      run: (input) => {
        const shared = share(post(input, agent).id, input.open === true, input.comments === undefined ? undefined : input.comments === true, agent.name);
        if (shared === undefined) throw new Mistake('Only notes are shared by a link. A post is published, or shown early with preview_post.');
        return shared ? { shared: true, url: linkTo(config, shared), comments: shared.remarks } : { shared: false };
      },
    },
    {
      name: 'save_tag',
      description: 'Makes a tag, or changes the one given wherever it is used.',
      needs: 'write',
      properties: { tag: string('The one to change: its name, slug or id. A new one when left out.'), name: string('What readers see, in the given language.'), lang: string('The first of the languages when left out.', { enum: languages }), slug: string('The last part of its address.') },
      run: (input) => {
        const set: Record<string, unknown> = {};
        if (input.name !== undefined) set[input.lang === undefined || input.lang === languages[0] ? 'name' : `name:${String(input.lang)}`] = String(input.name).trim();
        if (input.slug !== undefined) set.slug = input.slug;
        if (set.name === '') throw new Mistake('A tag needs a name.');
        // One that is there already is not made twice.
        const known = input.tag === undefined ? store.list('tag').find(({ name }) => name.toLowerCase() === String(set.name ?? '').toLowerCase()) : tagOf(input.tag);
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
      run: () => readSettings(store.settings),
    },
    {
      name: 'set_settings',
      description: 'Changes the settings given and leaves the others.',
      needs: 'manage',
      properties: Object.fromEntries(Object.entries(SETTINGS).map(([name, [, about]]) => [name, about])),
      run: (input) => {
        const set = Object.fromEntries(Object.entries(input).map(([name, value]) => [SETTINGS[name]![0], value]));
        if (Array.isArray(set.authors)) {
          const blank = { id: '', name: '', url: '', avatar: '', bio: '' };
          set.authors = (set.authors as object[]).map((author) => { const whole = { ...blank, ...author }; return { ...whole, id: whole.id || crypto.randomUUID() }; });
        }
        const said = change({ model: 'settings', record: 'settings', op: 'update', set }, agent);
        return { ...readSettings(store.settings), ...said };
      },
    },
    {
      name: 'add_file',
      description: 'Keeps a picture, sound or film here and gives its address and the Markdown that puts it in a text.',
      needs: 'write',
      outside: true,
      properties: { url: string('Where to get it from.'), data: string('The file itself in base64, instead of url.'), type: string('With data: such as image/png.'), shows: string('What a picture shows, for whoever cannot see it.') },
      run: async (input) => {
        if ((input.url === undefined) === (input.data === undefined)) throw new Mistake('Give either url or data.');
        let file: Response;
        if (input.url !== undefined) {
          const found = await fetchOut(String(input.url), AbortSignal.timeout(FILE_TIMEOUT), { Accept: 'image/*,audio/*,video/*' }).catch(() => null);
          if (!found?.response.ok) throw new Mistake('There is no file to be had at that address.');
          file = found.response;
        } else file = new Response(Buffer.from(String(input.data), 'base64'), { headers: { 'Content-Type': String(input.type ?? '') } });
        const kept = await files.keep(file, FILE_LIMIT);
        if ('error' in kept) throw new Mistake(kept.error === 'type' ? 'Only pictures, sound and film can be kept.' : kept.error === 'demo' ? 'This is a demo and takes no files. Name the address of a picture instead.' : 'The file is empty, or larger than 50 MB.');
        const src = new URL(kept.url, config.origin).href;
        const kind = kept.type.split('/')[0]!;
        return { address: src, markdown: texts.blockMarkdown(kind === 'image' ? { type: 'figure', attrs: { src, alt: String(input.shows ?? '') } } : { type: kind, attrs: { src } }) };
      },
    },
    {
      name: 'make_link_card',
      description: 'Looks at a page and gives the Markdown of a card that links to it, with its title, a line about it and its picture.',
      needs: 'read',
      outside: true,
      properties: { url: string('The page.') },
      required: ['url'],
      run: async (input) => {
        const face: LinkFace | null = await faceOf(String(input.url));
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
      description: 'Removes one thing for good; nothing brings it back. Only when the owner asked for that very thing to be deleted. A post or note has to be archived first (set_post), a space has to be empty.',
      needs: 'delete',
      final: true,
      properties: { post: string('A post or note: its id.'), with_notes_under: flag('Needed when other notes lie under it: they go too.'), tag: string('Its name, slug or id.'), space: string('Its id or name.'), comment: string('Its id.'), block: string('One made here: its name. Texts that hold it keep its words.') },
      run: (input) => {
        const { with_notes_under: under, ...which } = input;
        const [[model, name] = [], more] = Object.entries(which);
        if (!model || more) throw new Mistake('Name one thing to delete.');
        if (model === 'post') {
          const entry = post(input, agent);
          if (!entry.archivedAt) throw new Mistake('Archive it first with set_post. From there it can still be brought back.');
          const inside = below(store.list('post'), entry.id);
          if (inside.length && under !== true) throw new Mistake(`${inside.length} more lie under it and would go too: ${inside.slice(0, 10).map(({ title }) => title || 'Untitled').join(', ')}. Move them, or say with_notes_under.`);
          change({ model, record: entry.id, op: 'delete', set: {} }, agent);
        } else if (model === 'tag') {
          const { id, name: called } = tagOf(name);
          const used = store.list('post').filter((entry) => entry.tags.includes(id));
          if (used.length) throw new Mistake(`"${called}" is on ${used.length} ${used.length === 1 ? 'post' : 'posts'}. Take it off them first.`);
          change({ model, record: id, op: 'delete', set: {} }, agent);
        } else if (model === 'space') change({ model, record: spaceOf(store, name, agent).id, op: 'delete', set: {} }, agent);
        else if (model === 'block') {
          const block = store.list('block').find((entry) => entry.name === String(name).toLowerCase());
          if (!block) throw new Mistake(`There is no block "${String(name)}" that was made here.`);
          if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.');
          change({ model, record: block.id, op: 'delete', set: {} }, agent);
        } else {
          const remark = store.get('remark', String(name));
          if (!remark || !posts(agent).some(({ id }) => id === remark.post)) throw new Mistake(`There is no comment "${String(name)}".`);
          change({ model: 'remark', record: remark.id, op: 'delete', set: {} }, agent);
        }
        return { deleted: true };
      },
    },
  ];
  return tools;
}
