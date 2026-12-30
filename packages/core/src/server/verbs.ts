// What an agent is given over MCP: a few verbs, where a script has an operation
// for each thing. One verb is one kind of consequence, since that is what an
// owner says yes or no to: looking, writing, saying something in the margin,
// putting it before readers, taking back, deleting. What there is besides texts
// is all set up the same way, and says by itself what can be set.
//
// Nothing is done here. Every verb leads to operations of agents.ts, which look
// at who may, and tests/verbs.test.ts sees that none is out of reach.

import type { Offer } from './agents.ts';
import { plain } from '../shared/find.ts';
import { TRASH_DAYS } from '../shared/model.ts';
import { Mistake } from './mistake.ts';
import { flag, list, string, type Input } from './tool.ts';
import type { News } from './wants.ts';

/** One operation, as it is asked for. */
export interface Step {
  name: string;
  input: Input;
  /** What has to be said when this one fails and the ones before did not. */
  after?: string;
  /** What to do when there is no such post. */
  missing?: string;
  /** Of a list that is always given whole: only what has these words in it. */
  words?: string;
}
export interface Verb {
  name: string;
  description: string;
  schema: { type: 'object'; properties: Record<string, object>; required: string[]; additionalProperties: false };
  hints: { readOnlyHint: boolean; destructiveHint: boolean; openWorldHint: boolean };
  /** All it can lead to. */
  leads: string[];
  /** What it would take from one who may do more. */
  held: string[];
  /** What it comes to. */
  steps: (input: Input) => Step[];
}

/** Each with the operations it is good for: where none of them is offered, it is not there either. */
type Said = [schema: object, ...operations: string[]];
type Plan = Pick<Verb, 'name' | 'leads' | 'steps'> & { description: () => string; properties: Record<string, Said>; required?: string[] };

/** By what an agent looks for something in: the operation, and what that takes, each by the name it has here. */
const PLACES: Record<string, { name: string; takes: Record<string, string>; /** It is given whole, and the words are looked for here. */ whole?: true }> = {
  posts: { name: 'list_posts', takes: { words: 'query', space: 'space', under: 'under', status: 'status', stage: 'stage', kept_as: 'kept_as', changed_since: 'changed_since', limit: 'limit' } },
  comments: { name: 'list_comments', takes: { post: 'post', for_me: 'for_me', closed: 'closed' } },
  versions: { name: 'list_versions', takes: { post: 'post', lang: 'lang' } },
  spaces: { name: 'list_spaces', takes: {}, whole: true },
  tags: { name: 'list_tags', takes: {}, whole: true },
  blocks: { name: 'list_blocks', takes: {}, whole: true },
  trash: { name: 'list_trash', takes: {}, whole: true },
  photos: { name: 'find_photos', takes: { words: 'query', lang: 'lang' } },
  songs: { name: 'find_songs', takes: { words: 'query' } },
  works: { name: 'find_work', takes: { words: 'at' } },
  models: { name: 'find_models', takes: { words: 'query' } },
};

/** What is set up: how it is looked at, how it is changed, and by which name one of several is meant. */
const SETUP: Record<string, { look: string; set: string; one?: string }> = {
  settings: { look: 'get_settings', set: 'set_settings' },
  preferences: { look: 'set_preferences', set: 'set_preferences' },
  space: { look: 'list_spaces', set: 'save_space', one: 'space' },
  tag: { look: 'list_tags', set: 'save_tag', one: 'tag' },
  site: { look: 'connect_site', set: 'connect_site', one: 'space' },
  storage: { look: 'connect_storage', set: 'connect_storage' },
  backups: { look: 'set_backups', set: 'set_backups' },
  block: { look: 'list_blocks', set: 'save_block', one: 'block' },
  speech: { look: 'read_speech', set: 'set_speech' },
};

const without = (input: Input, ...names: string[]): Input => Object.fromEntries(Object.entries(input).filter(([name]) => !names.includes(name)));
const only = (input: Input, ...names: string[]): Input => Object.fromEntries(names.filter((name) => input[name] !== undefined).map((name) => [name, input[name]]));
const given = (input: Input) => Object.keys(input).length > 0;
const object = (value: unknown, name: string): Input => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Mistake(`${name} is an object: each name with its value.`);
  return value as Input;
};
/** The same for each of several, one after the other. */
const forEach = (posts: unknown, name: string, input: Input): Step[] => {
  if (input.post !== undefined) throw new Mistake('Give post for one or posts for several, not both.');
  if (!Array.isArray(posts) || !posts.length) throw new Mistake('posts is a list of titles, slugs or ids.');
  return posts.map((post) => ({ name, input: { post, ...input } }));
};
/** How far several came before one could not be done. */
export function cameTo(of: number, done: number, waiting: number): string {
  const so = [done && `${done} of the ${of} ${done === 1 ? 'is' : 'are'} done`, waiting && `${waiting} of the ${of} ${waiting === 1 ? 'waits' : 'wait'} for the owner's yes`].filter(Boolean);
  return `${so.join(' and ')}, but not the rest`;
}
/** What of `write` is the text itself. */
/** Said here and not in what every agent hears, since few texts have them. */
const PAPER = 'TeX: $x$, or $$ on its own lines. [@key] cites a work in the fenced block "bibtex references", which stands at the end. "$$ {#eq:x}", a line ": caption {#tbl:x}" under a table and "caption {#fig:x}" on a picture give a number; [@eq:x] refers to it.';
const TEXT = ['edits', 'markdown'];
const NEW = 'To write a new one, leave post out and give a title.';
/** Looked at before any step is taken, so none of them is given it. */
const CONVENTIONS = string('Of the conventions you have read, as read or find in spaces gave it.');

function plans(offers: Map<string, Offer>): Plan[] {
  const has = (name: string) => offers.has(name);
  const of = (operation: string, property: string): object => offers.get(operation)?.schema.properties[property] ?? {};
  const POST = string('The post or note: title, slug or id.');
  const LANG = [of('read_post', 'lang'), 'read_post', 'write'] as const;
  const places = Object.keys(PLACES).filter((place) => has(PLACES[place]!.name));
  const setups = Object.keys(SETUP).filter((what) => has(SETUP[what]!.set));
  const takes = (what: string) => [...Object.keys(offers.get(SETUP[what]!.set)!.schema.properties).filter((name) => name !== SETUP[what]!.one), ...(what === 'block' && has('redraw_blocks') ? ['redraw'] : [])];

  return [
    {
      name: 'find',
      leads: Object.values(PLACES).map(({ name }) => name),
      description: () => 'Lists or searches one kind of thing. Posts and notes come last changed first, with their fields. Comments are those in the margin and suggestions, not readers\'.',
      properties: {
        in: [string('What to look through. posts, notes among them, when left out.', { enum: places })],
        words: [string('In posts: words in the title, slug or text. In photos: what to show, best in English. In songs: title or artist. In works, to cite one: its DOI, arXiv number or address.')],
        ...Object.fromEntries(['space', 'under', 'status', 'stage', 'kept_as', 'changed_since'].map((name) => [name, [of('list_posts', name), 'list_posts']])),
        limit: [of('list_posts', 'limit'), 'list_posts'],
        post: [string('In comments or versions: only of this one, by title, slug or id.'), 'list_comments', 'list_versions'],
        for_me: [flag('In comments: only what you were asked and have not answered.'), 'list_comments'],
        closed: [flag('In comments: also those done with.'), 'list_comments'],
        lang: [of('read_post', 'lang'), 'list_versions', 'find_photos'],
      },
      steps: (input) => {
        // Notes are found where posts are.
        const place = String(input.in ?? 'posts').replace(/^notes$/u, 'posts');
        const { name, takes: known, whole } = PLACES[place] ?? {};
        if (!name || !known) throw new Mistake(`There is nothing called "${place}" to look through. There are: ${places.join(', ')}.`);
        // Of one post in any case, so words can only be what it is called.
        if (place === 'versions') { const post = input.post ?? input.words; if (post === undefined) throw new Mistake('Say of which post: its title, slug or id.'); return [{ name, input: { post, ...only(input, 'lang') } }]; }
        const words = whole && input.words ? { words: String(input.words) } : {};
        const strange = Object.keys(input).find((one) => one !== 'in' && !known[one] && !(whole && one === 'words'));
        if (strange) throw new Mistake(`"${strange}" does not go with ${place}. These do: ${[...(whole ? ['words'] : []), ...Object.keys(known)].join(', ')}.`);
        return [{ name, input: Object.fromEntries(Object.entries(without(input, 'in', ...(whole ? ['words'] : []))).map(([one, value]) => [known[one]!, value])), ...words }];
      },
    },
    {
      name: 'read',
      leads: ['read_post', 'check_post', 'release_status', 'read_version', 'preview_post', 'export_post', 'export_all', 'read_widget', 'how_to_make_a_block', 'how_to_make_a_widget', 'read_speech', 'get_settings', 'list_blocks'],
      description: () => 'One thing in full. A post or note: its fields, its text in Markdown, what stands in the way of publishing it (issues), and whether the last publish has reached readers (release).',
      properties: {
        post: [POST],
        lang: [...LANG],
        version: [{ type: 'integer', description: 'With post: an earlier text of it, by its number from find in versions.' }, 'read_version'],
        as: [string('preview: an address that shows the post as readers see it, good for 12 h. file: Markdown with the fields on top, or without a post everything as one zip. word, pdf: an address for the owner to fetch it from. speech: how it is read out, and what the rest would cost.', { enum: ['text', 'preview', 'file', 'word', 'pdf', ...(has('read_speech') ? ['speech'] : [])] })],
        setup: [string('Instead of a post: how one of these stands, and in can_set what set_up takes.', { enum: Object.keys(SETUP).filter((what) => has(SETUP[what]!.look)) })],
        name: [string('With setup: which space, tag, site or block.')],
        widget: [string('Instead: the code of a widget, by its address in the text.'), 'read_widget'],
        guide: [string('Instead: how to write a block, for set_up, or a widget, for attach. Read before the first.', { enum: ['block', 'widget'] }), 'how_to_make_a_block', 'how_to_make_a_widget'],
      },
      steps: (input) => {
        const about = ['post', 'version', 'setup', 'widget', 'guide'].filter((name) => input[name] !== undefined && !(name === 'post' && input.version !== undefined));
        if (about.length > 1) throw new Mistake(`One thing at a time: ${about.join(' or ')}.`);
        if (input.setup !== undefined) {
          const what = SETUP[String(input.setup)];
          if (!what) throw new Mistake(`Nothing is called "${String(input.setup)}". There are: ${Object.keys(SETUP).join(', ')}.`);
          return [{ name: what.look, input: what.one && input.name !== undefined && ['connect_site', 'list_blocks'].includes(what.look) ? { [what.one]: input.name } : {} }];
        }
        if (input.version !== undefined) return [{ name: 'read_version', input: only(input, 'version', 'post') }];
        if (input.widget !== undefined) return [{ name: 'read_widget', input: { address: input.widget } }];
        if (input.guide !== undefined) return [{ name: `how_to_make_a_${String(input.guide)}`, input: {} }];
        const post = only(input, 'post', 'lang');
        switch (input.as ?? 'text') {
          case 'text': if (!input.post) throw new Mistake('Say what: post, setup, version, widget or guide. find shows the posts.'); return [{ name: 'read_post', input: post }];
          case 'preview': return [{ name: 'preview_post', input: post }];
          case 'file': return [input.post === undefined ? { name: 'export_all', input: {} } : { name: 'export_post', input: post }];
          case 'word': case 'pdf': case 'typst': if (!input.post) throw new Mistake('Say which post.'); return [{ name: 'export_post', input: { ...post, as: input.as } }];
          case 'speech': return [{ name: 'read_speech', input: post }];
          default: throw new Mistake('as is text, preview, file, word, pdf or speech.');
        }
      },
    },
    {
      name: 'write',
      leads: ['create_post', 'edit_post', 'set_post'],
      description: () => 'Writes a new draft or note, or changes the text and the fields of the one given: at once, in the owner\'s sight, and they can take it back. Always say why. For small changes give edits; each find must occur once in the Markdown from read. Readers see nothing of it. To translate, give lang with title and markdown.',
      properties: {
        post: [string('The one to change: title, slug or id. Left out: a new one, with a title.'), 'edit_post', 'set_post'],
        posts: [list('Instead of post: several, for the same fields.'), 'set_post'],
        lang: [...LANG],
        markdown: [string(`The whole text. Align lines in :::center or :::right. ${PAPER}`)],
        edits: [of('edit_post', 'edits'), 'edit_post'],
        version: [string('With markdown for a text that is there: the version from read or your last write. What others wrote stays.'), 'edit_post'],
        why: [of('set_post', 'why')],
        conventions_version: [CONVENTIONS],
        ...Object.fromEntries(Object.entries({ ...offers.get('create_post')?.schema.properties, ...offers.get('set_post')?.schema.properties }).filter(([name]) => !['post', 'posts', 'lang', 'markdown', 'why'].includes(name)).map(([name, schema]) => [name, [schema] as Said])),
      },
      steps: ({ conventions_version: _, why, posts, ...input }) => {
        const matter = why === undefined ? {} : { why };
        if (posts !== undefined) {
          if (given(only(input, 'version', ...TEXT))) throw new Mistake('posts all get the same fields. Change the text of each by itself, with post.');
          if (!given(without(input, 'post', 'lang'))) throw new Mistake('Say what to change: a field such as space or tags.');
          return forEach(posts, 'set_post', { ...input, ...matter });
        }
        if (input.post === undefined) {
          if (input.edits !== undefined || input.version !== undefined) throw new Mistake('Say which post. Without one this writes a new one, and there is nothing in it to edit yet.');
          if (input.title === undefined && !input.from) throw new Mistake('A new one needs a title. To change one that is there, say which with post.');
          return [{ name: 'create_post', input }];
        }
        const text = only(input, ...TEXT);
        const fields = without(input, 'post', 'lang', 'version', ...TEXT);
        const steps = [
          ...(given(text) ? [{ name: 'edit_post', input: { ...only(input, 'post', 'lang', 'version'), ...text, ...matter }, missing: NEW }] : []),
          ...(given(fields) ? [{ name: 'set_post', input: { ...only(input, 'post', 'lang'), ...fields, ...matter }, after: 'The text was changed, but not the fields', missing: NEW }] : []),
        ];
        if (!steps.length) throw new Mistake('Say what to change: edits, markdown, or a field such as title or tags.');
        return steps;
      },
    },
    {
      name: 'comment',
      leads: ['add_comment', 'suggest_edits', 'resolve_comment', 'answer_suggestion'],
      description: () => 'Says something in the margin and changes nothing, for a review. With instead, a note becomes a suggestion, to be taken or left. Also answers a comment and closes it. Readers never see it.',
      properties: {
        post: [POST],
        lang: [...LANG],
        notes: [list('On a post: one for each matter.', { type: 'object', properties: {
          on: string('The words it is about, as they stand and only once in the text. The whole post when left out.'),
          instead: string('What should stand there. Empty takes the words out.'),
          text: string('A sentence or two. With instead: why in a few words, or nothing for a slip.'),
        } })],
        conventions_version: [CONVENTIONS, 'suggest_edits'],
        to: [string('Instead of post: the id of the comment you answer.')],
        text: [string('With to: the answer.')],
        for: [string('A person it is for, by name. Everybody when left out.'), 'add_comment'],
        done: [flag('With to: closes it when nothing is left to decide, or takes back a suggestion of yours.'), 'resolve_comment'],
        take: [flag('With to: takes a suggestion for the owner, or turns it down. Only when they asked for it.'), 'answer_suggestion'],
      },
      steps: (input) => {
        if (input.to !== undefined) {
          if (input.post !== undefined || input.notes !== undefined) throw new Mistake('Give to for an answer, or post with notes, not both.');
          if (input.take !== undefined) return [{ name: 'answer_suggestion', input: { comment: input.to, take: input.take } }];
          if (input.done === true) return [{ name: 'resolve_comment', input: { comment: input.to, ...only(input, 'text') } }];
          if (!input.text) throw new Mistake('Say something in text, or close it with done.');
          return [{ name: 'add_comment', input: { reply_to: input.to, ...only(input, 'text', 'for') } }];
        }
        if (input.post === undefined) throw new Mistake('Give post with notes, or to for an answer.');
        const notes = (Array.isArray(input.notes) ? input.notes : input.text ? [{ text: input.text }] : []).map((note) => object(note, 'Each note'));
        if (!notes.length) throw new Mistake('Give notes: a list, each with text, and on and instead where it is about some words.');
        const place = only(input, 'post', 'lang', 'for');
        const edits = notes.filter(({ instead }) => instead !== undefined);
        if (edits.some(({ on }) => !on)) throw new Mistake('A note with instead needs on: the words it would take the place of.');
        const said = notes.filter(({ instead }) => instead === undefined);
        if (said.some(({ text }) => !text)) throw new Mistake('A note without instead needs text.');
        return [
          ...(edits.length ? [{ name: 'suggest_edits', input: { ...place, edits: edits.map(({ on, instead, text }) => ({ find: on, replace: instead, ...(text ? { why: text } : {}) })) } }] : []),
          ...said.map(({ on, text }, index) => ({ name: 'add_comment', input: { ...place, ...(on ? { on } : {}), text }, after: `${[edits.length && 'The suggestions are there', index && `${index} of the comments`].filter(Boolean).join(', and ')}, but not the rest` })),
        ];
      },
    },
    {
      name: 'publish',
      leads: ['publish_post', 'retry_release', 'unpublish_post', 'share_note'],
      description: () => 'Puts a post, or its changes since it went out, before readers, now or at a time. Also takes it back. Only when the owner asked. Without the permission this asks them.',
      properties: {
        post: [POST],
        at: [of('publish_post', 'at'), 'publish_post'],
        note: [of('publish_post', 'note'), 'publish_post'],
        off: [flag('Takes it away from readers. It is a draft again, and nothing is lost.'), 'unpublish_post'],
        again: [flag('Sends the last publish once more, after read said that its release failed or is late.'), 'retry_release'],
        already_out: [of('publish_post', 'already_out'), 'publish_post'],
        link: [flag('For a note: true lets anybody with its link read it, false ends that.'), 'share_note'],
        below: [flag('With link: all pages under it come along, also later ones.'), 'share_note'],
        code: [flag('With link: with a short access code, which the answer has.'), 'share_note'],
        new_link: [flag('With link: another one, and the old one ends.'), 'share_note'],
        space: [string('With link, instead of a post: a whole space in manual order, by id or name.'), 'share_note'],
        comments: [flag('With link: false keeps them from writing in the margin.'), 'share_note'],
      },
      steps: (input) => {
        const post = only(input, 'post');
        if (input.space !== undefined && input.link === undefined) throw new Mistake('A space is only shared by a link. Say link too.');
        if (input.post === undefined && input.space === undefined) throw new Mistake('Say which post.');
        const ways = [input.off === true && 'off', input.again === true && 'again', input.link !== undefined && 'link'].filter(Boolean);
        if (ways.length > 1) throw new Mistake(`One thing at a time: ${ways.join(' or ')}.`);
        if (ways[0] === 'off') return [{ name: 'unpublish_post', input: post }];
        if (ways[0] === 'again') return [{ name: 'retry_release', input: post }];
        if (ways[0] === 'link') return [{ name: 'share_note', input: { ...post, open: input.link, ...only(input, 'comments', 'below', 'code', 'new_link', 'space') } }];
        return [{ name: 'publish_post', input: without(input, 'off', 'again') }];
      },
    },
    {
      name: 'undo',
      leads: ['undo_changes', 'restore_version', 'name_version', 'restore_post'],
      description: () => 'Takes back what agents changed since the owner last looked, and nothing the owner wrote: in one post, or with by or why in all. Or brings a text back to an earlier version, and keeps how it is now. Or brings back what was deleted.',
      properties: {
        post: [POST, 'undo_changes'],
        by: [string('Only what this agent did, by name.'), 'undo_changes'],
        why: [string('Only what was changed for this, in the words of agents_changed.'), 'undo_changes'],
        to: [{ type: 'integer', description: 'To this version of the text, by number from find in versions.' }, 'restore_version'],
        name: [string('Undoes nothing: names that version, or the text as it is now, to keep it for good.'), 'name_version'],
        lang: [string('With name: in this language.'), 'name_version'],
        deleted: [string('A deleted post or note to bring back, by title, or id from find in trash.'), 'restore_post'],
      },
      steps: (input) => {
        if (input.deleted !== undefined) return [{ name: 'restore_post', input: { post: input.deleted } }];
        if (input.name !== undefined) return [{ name: 'name_version', input: { ...only(input, 'post', 'name', 'lang'), ...(input.to === undefined ? {} : { version: input.to }) } }];
        if (input.to !== undefined) return [{ name: 'restore_version', input: { version: input.to, ...only(input, 'post') } }];
        if (!given(only(input, 'post', 'by', 'why'))) throw new Mistake('Say which post, or for every post at once whose changes with by, or what they were for with why. In deleted, say which one is to come back.');
        return [{ name: 'undo_changes', input: only(input, 'post', 'by', 'why') }];
      },
    },
    {
      name: 'delete',
      leads: ['delete'],
      description: () => `Removes only what the owner asked to have deleted. A post or note can be had back for ${TRASH_DAYS} days with undo. All else is gone for good. What readers have has to be unpublished first, and a space has to be empty.`,
      properties: {
        ...Object.fromEntries(Object.entries(offers.get('delete')?.schema.properties ?? {}).map(([name, schema]) => [name, [schema] as Said])),
        posts: [list('Instead of post: several.')],
      },
      steps: ({ posts, ...input }) => (posts === undefined ? [{ name: 'delete', input }] : forEach(posts, 'delete', input)),
    },
    {
      name: 'attach',
      leads: ['add_file', 'make_link_card', 'make_widget', 'crop_picture'],
      description: () => 'Gives Markdown for write to put in: a file kept here, a link card, a widget, or part of a picture.',
      properties: {
        file: [string('Address of a picture, sound, film or paper to fetch and keep.'), 'add_file'],
        data: [string('Or the file in base64, with type.'), 'add_file'],
        type: [of('add_file', 'type'), 'add_file'],
        name: [of('add_file', 'name'), 'add_file'],
        shows: [string('What a picture shows, for whoever cannot see it.'), 'add_file', 'crop_picture'],
        link: [string('A page to make a card of, or music to play.'), 'make_link_card'],
        code: [string('A widget: all of its code, React (JSX) or HTML. guide of read says how. To change one, make it again and use the new address.'), 'make_widget'],
        title: [string('With code: what it is, in a few words, in the language of the text.'), 'make_widget'],
        picture: [string('Address of a picture to cut a part from. The whole one stays.'), 'crop_picture'],
        part: [{ type: 'object', description: 'With picture: a shape, or left, top, width and height as shares of it from 0 to 1, from its top left.', properties: Object.fromEntries(Object.entries(offers.get('crop_picture')?.schema.properties ?? {}).filter(([name]) => !['picture', 'shows'].includes(name)).map(([name, schema]) => [name, ['left', 'top', 'width', 'height'].includes(name) ? { type: 'number' } : schema])) }, 'crop_picture'],
      },
      steps: (input) => {
        const about = ['file', 'data', 'link', 'code', 'picture'].filter((name) => input[name] !== undefined);
        if (about.length !== 1) throw new Mistake('Give one of file, data, link, code or picture.');
        switch (about[0]) {
          case 'link': return [{ name: 'make_link_card', input: { url: input.link } }];
          case 'code': return [{ name: 'make_widget', input: only(input, 'code', 'title') }];
          case 'picture': return [{ name: 'crop_picture', input: { ...only(input, 'picture', 'shows'), ...object(input.part ?? {}, 'part') } }];
          default: return [{ name: 'add_file', input: { ...only(input, 'data', 'type', 'name', 'shows'), ...(input.file === undefined ? {} : { url: input.file }) } }];
        }
      },
    },
    {
      name: 'set_up',
      leads: [...Object.values(SETUP).map(({ set }) => set), 'redraw_blocks'],
      description: () => `Changes how this is set up, leaving the rest. Only when the owner asked. What each means and is now: read with setup. ${setups.map((what) => `${what}: ${takes(what).join(', ')}.`).join(' ')}`,
      properties: {
        what: [string('A block is a module: a thing with fields that stands in texts.', { enum: setups })],
        name: [string('Which space, tag or site. Left out: a new space or tag, or the first site.'), 'save_space', 'save_tag', 'connect_site'],
        set: [{ type: 'object', description: 'Each name with its value.' }],
      },
      required: ['what', 'set'],
      steps: (input) => {
        const what = SETUP[String(input.what)];
        if (!what) throw new Mistake(`Nothing is called "${String(input.what)}". There are: ${setups.join(', ')}.`);
        const set = object(input.set, 'set');
        if (input.what === 'block' && set.redraw === true) return [{ name: 'redraw_blocks', input: { ...only(set, 'block'), ...(input.name === undefined ? {} : { block: input.name }) } }];
        return [{ name: what.set, input: { ...(what.one && input.what !== 'block' && input.name !== undefined ? { [what.one]: input.name } : {}), ...set } }];
      },
    },
    {
      name: 'speak',
      leads: ['edit_speech', 'make_speech'],
      description: () => `Says how a post is to be read out, and with make has it read. Making spends the owner's money: tell them the cost first, which read with as: speech gives. ${/In spoken words.*$/su.exec(offers.get('edit_speech')?.description ?? '')?.[0] ?? ''}`.trim(),
      properties: {
        post: [POST],
        lang: [string('Its own language when left out.')],
        voice: [of('edit_speech', 'voice'), 'edit_speech'],
        style: [of('edit_speech', 'style'), 'edit_speech'],
        parts: [of('edit_speech', 'parts'), 'edit_speech'],
        make: [flag('Makes what is not made yet, and waits until it is done.'), 'make_speech'],
        only: [list('With make: only these stretches, by their numbers.', { type: 'integer' }), 'make_speech'],
        again: [flag('With only: another reading of what is there.'), 'make_speech'],
        out: [flag('With make: gives it to readers of a post that is out, once it is whole.'), 'make_speech'],
      },
      required: ['post'],
      steps: (input) => {
        const place = only(input, 'post', 'lang');
        const how = only(input, 'voice', 'style', 'parts');
        const steps = [
          ...(given(how) ? [{ name: 'edit_speech', input: { ...place, ...how } }] : []),
          ...(input.make === true ? [{ name: 'make_speech', input: { ...place, ...only(input, 'again', 'out'), ...(input.only === undefined ? {} : { parts: input.only }) }, after: 'How it is read was changed, but it was not made' }] : []),
        ];
        if (!steps.length) throw new Mistake('Say how it is to be read, or make.');
        return steps;
      },
    },
    {
      name: 'wait',
      leads: ['wait_for_comments'],
      description: () => 'Waits until there is something for you: a comment, the owner\'s answer to what you asked for, or how your publishing went. Call again to go on.',
      properties: { seconds: [of('wait_for_comments', 'seconds')] },
      steps: (input) => [{ name: 'wait_for_comments', input }],
    },
  ];
}

const FIRST = 'The owner is asked first, and it is done when they say yes.';

/** Those that lead anywhere, for one who is offered this. */
export function verbs(offers: Offer[]): Verb[] {
  const known = new Map(offers.map((offer) => [offer.name, offer]));
  return plans(known).flatMap(({ name, leads, description, properties, required = [], steps }) => {
    const there = leads.flatMap((operation) => known.get(operation) ?? []);
    // What can be looked at stands under looking, and is no reason to offer the rest.
    const reads = ['find', 'read'].includes(name);
    if (!there.some(({ needs }) => reads || needs !== 'read')) return [];
    const asks = (some: Offer[]) => some.length > 0 && some.every((offer) => offer.way === 'ask' && offer.name !== 'publish_post');
    const shown = Object.entries(properties).flatMap(([property, [schema, ...operations]]) => {
      const good = operations.filter((operation) => known.has(operation) || operation === name);
      if (operations.length && !good.length) return [];
      const waits = operations.length > 0 && !asks(there) && asks(operations.flatMap((operation) => known.get(operation) ?? []));
      return [[property, worded(waits ? { ...schema, description: `${(schema as { description?: string }).description ?? ''} ${FIRST}` } : schema)] as const];
    });
    return [{
      name,
      description: description() + (asks(there) ? ` ${FIRST}` : ''),
      schema: { type: 'object' as const, properties: Object.fromEntries(shown), required, additionalProperties: false as const },
      hints: { readOnlyHint: reads, destructiveHint: there.some(({ final }) => final), openWorldHint: there.some(({ outside }) => outside) },
      leads, steps, held: Object.keys(properties).filter((property) => !shown.some(([name]) => name === property)),
    }];
  });
}

/** What can be set where this was looked at, as the operation behind it has it. */
export function canSet(what: string, offers: Offer[]): Record<string, object> | null {
  const { set, one } = SETUP[what] ?? {};
  const offer = offers.find(({ name }) => name === set);
  if (!offer) return null;
  const redraw = what === 'block' ? offers.find(({ name }) => name === 'redraw_blocks') : undefined;
  return worded({ ...Object.fromEntries(Object.entries(offer.schema.properties).filter(([name]) => name !== one)), ...(redraw ? { redraw: flag(redraw.description) } : {}) }) as Record<string, object>;
}

/** Each operation as an agent asks for it here. */
const CALLED: Record<string, string> = {
  ...Object.fromEntries(Object.entries(PLACES).map(([place, { name }]) => [name, place === 'posts' ? 'find' : `find in ${place}`])),
  ...Object.fromEntries(Object.entries(SETUP).flatMap(([what, { look, set }]) => [...(look === set || look.startsWith('list_') ? [] : [[look, `read with setup: ${what}`]]), [set, `set_up for ${what}`]])),
  read_post: 'read', check_post: 'read', release_status: 'read', read_version: 'read', read_widget: 'read', preview_post: 'read with as: preview', export_post: 'read with as: file', export_all: 'read with as: file', read_speech: 'read with as: speech',
  how_to_make_a_block: 'read with guide: block', how_to_make_a_widget: 'read with guide: widget',
  create_post: 'write', edit_post: 'write', set_post: 'write',
  suggest_edits: 'comment', add_comment: 'comment', resolve_comment: 'comment with done', answer_suggestion: 'comment with take', wait_for_comments: 'wait',
  publish_post: 'publish', unpublish_post: 'publish with off', retry_release: 'publish with again', share_note: 'publish with link',
  undo_changes: 'undo', restore_version: 'undo', name_version: 'undo with name', restore_post: 'undo with deleted',
  add_file: 'attach', crop_picture: 'attach', make_link_card: 'attach', make_widget: 'attach', redraw_blocks: 'set_up for block',
  edit_speech: 'speak', make_speech: 'speak',
};
const NAMES = new RegExp(`\\b(?:${Object.keys(CALLED).join('|')})\\b`, 'gu');
/** Something this server says about its operations, in the words of the verbs. */
export const inVerbs = (text: string): string => text.replace(NAMES, (name) => CALLED[name]!);
/** The same for all the descriptions in a schema. */
function worded(schema: unknown): object {
  if (Array.isArray(schema)) return schema.map((one) => (typeof one === 'object' && one ? worded(one) : one));
  return Object.fromEntries(Object.entries(schema as object).map(([key, value]) => [key, key === 'description' && typeof value === 'string' ? inVerbs(value) : typeof value === 'object' && value ? worded(value) : value]));
}
/** What an operation says of itself, beside what it found: that is put in the words of the verbs, and nothing somebody wrote. */
export function toldInVerbs(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, said]) => [key,
    ['message', 'note', 'why_suggested', 'left_out'].includes(key) && typeof said === 'string' ? inVerbs(said)
      : key === 'answers' && Array.isArray(said) ? (said as News[]).map((news) => ({ ...toldInVerbs(news) as News, what: inVerbs(news.what), ...('result' in news ? { result: toldInVerbs(news.result) } : {}) }))
        : said]));
}
/** Of what a list gave, only the entries with all these words in them. */
export function withWords(value: unknown, words: string): unknown {
  const wanted = plain(words).split(/\s+/u).filter(Boolean);
  const has = (entry: unknown) => { const text = plain(JSON.stringify(entry)); return wanted.every((word) => text.includes(word)); };
  return Object.fromEntries(Object.entries(value as object).map(([name, entries]) => [name,
    Array.isArray(entries) ? entries.filter(has) : typeof entries === 'object' && entries ? Object.fromEntries(Object.entries(entries).filter(has)) : entries]));
}
