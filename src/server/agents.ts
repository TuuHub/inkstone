// What an agent can do here. Not a side door: the same posts, the same checks
// and the same history the owner has, under the agent's own name, so what it
// wrote can be seen and undone. Spoken over MCP at /mcp.

import { bodyId, inLang, langField, langsOf, newLangs, postOfBody, slugify, type Post, type PostFields, type SettingsFields, type Tag } from '../shared/model.ts';
import { photoBlock } from '../shared/pictures.ts';
import type { Presence, Tx } from '../shared/protocol.ts';
import { may, type Agent, type Permission } from './auth.ts';
import type { Config } from './config.ts';
import { Mistake } from './mistake.ts';
import type { Photos } from './photos.ts';
import type { Releases } from './release.ts';
import type { Remarks } from './remarks.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';
import type { UnreadEdits } from './unread.ts';

type Input = Record<string, unknown>;
export interface Message { id?: string | number | null; method?: string; params?: Input }
export type Answer = { result: Record<string, unknown> } | { error: { code: number; message: string } };
const VERSION = '0.1.0';
interface Tool {
  name: string;
  description: string;
  needs: Permission;
  properties: Record<string, object>;
  required?: string[];
  run: (input: Input, agent: Agent) => unknown;
  /** Answers from somewhere else, so the answer may be new each time. */
  outside?: boolean;
}

const string = (description: string, more: object = {}) => ({ type: 'string', description, ...more });
const POST = string('The post: its id or its slug.');

export const instructions = ({ music, credits }: SettingsFields) => `This is where the owner writes and publishes. You are a user here with a name of your own: the owner sees what you change as it happens and can undo it.

Texts are Markdown on the way in and out. Read a post before you edit it. Prefer edit_post with small find/replace edits over sending the whole text: the owner may be typing in it at the same moment, and small edits merge.

Writing notes:
- The title is a field, not a heading. Headings in the text are ## to ####.
- Chinese needs no space around **bold**, links or code.
${music ? '- A song is a line of its own: [!music id=<Apple Music song id>]\n' : ''}- A picture is ![what it shows](address "caption"). Say what it shows.
- Other blocks open with ::: and a name and close with a line of :::. What stands between is their text:
  - :::gallery holds one picture per line, then an empty line and the caption.
  - :::video {src="…"} and :::embed {src="…"} hold a caption. :::audio {src="…"} holds a title.
  - :::bookmark {url="…" title="…" description="…" image="…"} is a link with a face. It holds a caption.
  - :::callout 💡 {color="blue"} is a short note set apart. :::toggle Title hides what it holds until it is opened.
  - :::button {href="…"} holds the words on it.
  - Tables are GitHub's.
- A footnote is [^1] in the text and a paragraph "[^1]: note".
- A fenced block marked "html raw" is kept as it is. Leave those alone unless asked.

Working with the owner:
- Asked to write or change something: edit_post does it at once. Asked for a review, a proofread or your opinion: suggest_edits and add_comment leave it in the margin, and the owner takes or leaves each one. Without edit_post, every change goes as a suggestion.
- One suggestion, one matter, with a short why unless it is plain to see. Do not repeat in a comment what a suggestion shows.
- list_comments has what the owner left for you, in every post or in one. Do what it asks, answer in a line, and resolve_comment.

Before you call a post done, run check_post and fix what says stop.${credits ? ' If you wrote or rewrote a good part of a text, add yourself to its credits.' : ''} You may only publish when your key allows it; otherwise publish_post asks the owner for you.`;

/** The blocks only this site has, so an agent can use them as the owner does. */
export function ownBlocks({ directives, code }: Config): string {
  const lines = [
    ...Object.entries(directives).filter(([, rule]) => !rule.moves).map(([name, { kind, attributes = {}, about }]) => {
      const takes = Object.entries(attributes).map(([key, rule]) => (rule.required ? ` ${key}=…` : ` (${key}=…)`)).join('');
      return `- [!${name}${takes}] ${kind === 'inline' ? 'opens the first line of a quote' : 'on a line of its own'}${about ? `. ${about}` : ''}`;
    }),
    ...Object.entries(code).map(([language, { about, start }]) => `- A fenced block marked "${language}"${about ? `. ${about}` : ''}${start ? ` For example:\n\`\`\`${language}\n${start}\n\`\`\`` : ''}`),
  ];
  return lines.length ? `\n\nThis site also has:\n${lines.join('\n')}` : '';
}

export class Agents {
  constructor(
    private store: Store,
    private texts: Texts,
    private releases: Releases,
    private config: Config,
    private unread: UnreadEdits,
    private present: (presence: Presence) => void,
    private photos: Photos,
    private remarks: Remarks,
  ) {}

  // --- Helpers ---------------------------------------------------------------

  private post(input: Input): Post {
    const name = String(input.post ?? '');
    const post = this.store.get('post', name) ?? this.store.postsBySlug(name)[0];
    if (!post) throw new Mistake(`There is no post "${name}". list_posts shows them.`);
    return post;
  }

  private lang(input: Input, post: Post): string {
    if (input.lang === undefined) return post.lang;
    const lang = String(input.lang);
    const { languages } = this.store.settings;
    if (lang !== post.lang && !languages.includes(lang)) {
      throw new Mistake(`Posts here come in ${languages.join(', ')}, not "${lang}".`);
    }
    return lang;
  }

  /** Writing in a language is how a post comes to have it. */
  private withLang(post: Post, lang: string): Partial<PostFields> {
    return langsOf(post).includes(lang) ? {} : { langs: [...post.langs, lang] };
  }

  private change(tx: Pick<Tx, 'model' | 'record' | 'op' | 'set'>, agent: Agent): void {
    const before = tx.model === 'post' ? this.store.get('post', tx.record) : null;
    const done = this.store.apply({ ...tx, id: crypto.randomUUID(), at: new Date().toISOString() }, agent.name);
    if ('refused' in done) {
      throw new Mistake(done.refused === 'slug' ? 'Another post already has this slug.' : `The value for "${done.refused}" cannot be used.`);
    }
    if (before) this.unread.noteFields(before, tx.set, agent.name);
  }

  private tagIds(names: unknown, agent: Agent): string[] {
    if (!Array.isArray(names)) throw new Mistake('tags is a list of tag names.');
    const known = this.store.list('tag');
    return names.map((raw) => {
      const name = String(raw).trim();
      const found = known.find((tag) => [tag.name, tag.slug, ...Object.entries(tag).flatMap(([key, value]) => (key.startsWith('name:') ? [value] : []))]
        .some((other) => String(other).toLowerCase() === name.toLowerCase()));
      if (found) return found.id;
      const id = crypto.randomUUID();
      this.change({ model: 'tag', record: id, op: 'create', set: { name, slug: slugify(name) } }, agent);
      return id;
    });
  }

  private readField(input: Input, post: Post | null, lang: string, agent: Agent): Partial<PostFields> {
    const set: Record<string, unknown> = {};
    const at = post ?? { lang };
    for (const [from, to] of [['title', 'title'], ['excerpt', 'excerpt'], ['seo_title', 'seoTitle'], ['seo_description', 'seoDescription']] as const) {
      if (input[from] !== undefined) set[langField(at, to, lang)] = String(input[from]);
    }
    for (const [from, to] of [['slug', 'slug'], ['visibility', 'visibility'], ['featured', 'featured'], ['share_image', 'shareImage'], ['share_image_alt', 'shareImageAlt'], ['share_image_caption', 'shareImageCaption'], ['canonical', 'canonical'], ['noindex', 'noindex'], ['credits', 'credits'], ['comments', 'comments'], ['translations', 'langs']] as const) {
      if (input[from] !== undefined) set[to] = input[from];
    }
    if (Array.isArray(set.credits)) set.credits = set.credits.map((credit: { model?: string; note?: string }) => ({ ai: String(credit.model ?? ''), note: String(credit.note ?? '') }));
    if (set.shareImage !== undefined) {
      const photo = this.photos.about(String(set.shareImage));
      set.shareImageBy = photo?.by ?? null;
      set.shareImageAlt ??= photo?.alt ?? '';
      if (photo) this.photos.use(photo.src);
    }
    if (input.tags !== undefined) set.tags = this.tagIds(input.tags, agent);
    return set as Partial<PostFields>;
  }

  private write(post: Post, lang: string, agent: Agent, make: (markdown: string) => string, isNew = false): boolean {
    const body = bodyId(post, lang);
    const { state } = this.store.body(body);
    const doc = this.store.docFrom(state);
    const before = this.texts.read(doc);
    const was = this.texts.toMarkdown(before);
    const markdown = make(was);
    const change = this.texts.difference(doc, this.texts.fromMarkdown(markdown, before));
    if (!change) return false;
    this.store.write(body, change, agent.name);
    this.photos.useNew(was, markdown);
    if (!isNew) this.unread.noteBody(post.id, body, state, change, agent.name);
    const set = this.withLang(post, lang);
    if (set.langs) this.change({ model: 'post', record: post.id, op: 'update', set }, agent);
    return true;
  }

  private describe(post: Post) {
    const tags = this.store.list('tag');
    return {
      id: post.id,
      title: post.title,
      slug: post.slug,
      status: post.archivedAt ? 'archived' : post.status,
      visibility: post.visibility,
      featured: post.featured,
      tags: post.tags.map((id) => tags.find((tag) => tag.id === id)?.name).filter(Boolean),
      lang: post.lang,
      translations: langsOf(post).slice(1),
      updated_at: post.updatedAt,
      published_at: post.publishedAt,
      url: post.live?.url ?? null,
      open_comments: this.remarks.openOn(post),
    };
  }

  private issues(post: Post) {
    return this.releases.check(post).map(({ level, lang, message, field }) => ({ level, lang, message, ...(field ? { field } : {}) }));
  }

  private lastRelease(post: Post) {
    const release = this.store.list('release').filter((entry) => entry.post === post.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return release ? { release: release.id, kind: release.kind, state: release.state, url: release.url, error: release.error, live_at: release.liveAt } : null;
  }

  // --- Tools -------------------------------------------------------------------

  /** Made anew each time: what is on offer follows the settings. */
  private get tools(): Tool[] {
    const { languages, credits, comments } = this.store.settings;
    const LANG = string(`Which language of it: ${languages.join(', ')}. The post's own when left out.`, { enum: languages });
    const FIELDS = {
      title: string('In the given language.'),
      excerpt: string('One or two sentences for lists and search results.'),
      seo_title: string('Only when search results should say something else than the title.'),
      seo_description: string('Only when search results should say something else than the excerpt.'),
      slug: string('The last part of the address, one for all languages. Words joined by hyphens.'),
      tags: { type: 'array', items: { type: 'string' }, description: 'Tag names, the main one first. New names become new tags; look at list_tags before making one.' },
      featured: { type: 'boolean', description: 'Kept at the top of lists.' },
      visibility: string('unlisted: anyone with the address can read it, no list or search shows it.', { enum: ['public', 'unlisted'] }),
      share_image: string('The cover: address of the picture for lists, link previews and the top of the page.'),
      share_image_alt: string('What the cover shows.'),
      canonical: string('Where this text first appeared, when that is elsewhere.'),
      noindex: { type: 'boolean', description: 'Ask search engines to leave it out.' },
      translations: { type: 'array', items: { type: 'string', enum: languages }, description: 'The languages it comes in besides its own. Writing in one adds it; one taken out keeps its text but is not published.' },
      ...(comments ? { comments: string('Who may comment.', { enum: ['open', 'verified', 'closed'] }) } : {}),
      ...(credits ? {
        credits: {
          type: 'array',
          description: 'The AI models that helped, replacing the present list.',
          items: { type: 'object', properties: { model: string('provider/model, as models.dev names it'), note: string('What it helped with, in a few words') }, required: ['model'] },
        },
      } : {}),
    };
    return [
      {
        name: 'list_posts',
        description: 'Posts with their fields, the last changed first.',
        needs: 'read',
        properties: { status: string('Only these.', { enum: ['draft', 'published', 'archived'] }), query: string('Words in the title, slug or text.'), limit: { type: 'integer', description: '50 when left out.' } },
        run: (input) => {
          const words = String(input.query ?? '').toLowerCase().split(/\s+/u).filter(Boolean);
          const posts = this.store.list('post')
            .filter((post) => (input.status ? (post.archivedAt ? 'archived' : post.status) === input.status : !post.archivedAt))
            .filter((post) => {
              if (!words.length) return true;
              const text = `${Object.entries(post).filter(([key]) => /^(?:title|slug|excerpt)/u.test(key)).map(([, value]) => value).join(' ')} ${this.texts.read(this.store.doc(post.id)).textContent}`.toLowerCase();
              return words.every((word) => text.includes(word));
            })
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
          return { total: posts.length, posts: posts.slice(0, Math.min(200, Number(input.limit) || 50)).map((post) => this.describe(post)) };
        },
      },
      {
        name: 'read_post',
        description: 'One post: its fields, its text in Markdown, and what still stands in the way of publishing it.',
        needs: 'read',
        properties: { post: POST, lang: LANG },
        required: ['post'],
        run: (input, agent) => {
          const post = this.post(input);
          const lang = this.lang(input, post);
          this.present({ by: agent.name, post: post.id, doing: 'reading' });
          const node = this.texts.read(this.store.doc(bodyId(post, lang)));
          return {
            ...this.describe(post),
            reading: lang,
            title: inLang(post, 'title', lang),
            excerpt: inLang(post, 'excerpt', lang),
            seo_title: inLang(post, 'seoTitle', lang),
            seo_description: inLang(post, 'seoDescription', lang),
            credits: post.credits.map((credit) => ({ model: credit.ai, note: credit.note })),
            words: this.texts.words(node),
            markdown: this.texts.toMarkdown(node),
            issues: this.issues(post),
          };
        },
      },
      {
        name: 'create_post',
        description: 'A new draft. Nobody but the owner sees it until it is published.',
        needs: 'write',
        properties: { ...FIELDS, markdown: string('The text.'), lang: LANG },
        required: ['title'],
        run: (input, agent) => {
          const lang = input.lang === undefined ? languages[0]! : String(input.lang);
          if (!languages.includes(lang)) throw new Mistake(`Posts here come in ${languages.join(', ')}.`);
          const id = crypto.randomUUID();
          this.change({ model: 'post', record: id, op: 'create', set: { ...newLangs(this.store.settings, lang), ...this.readField(input, null, lang, agent) } }, agent);
          const post = this.store.get('post', id)!;
          this.present({ by: agent.name, post: id, doing: 'writing' });
          if (input.markdown) this.write(post, lang, agent, () => String(input.markdown), true);
          return { ...this.describe(this.store.get('post', id)!), issues: this.issues(this.store.get('post', id)!) };
        },
      },
      {
        name: 'edit_post',
        description: 'Changes the text. Give edits (each find must occur exactly once in the Markdown read_post returned) or the whole markdown. To translate a post, write its other language with lang and markdown.',
        needs: 'write',
        properties: {
          post: POST,
          lang: LANG,
          edits: { type: 'array', items: { type: 'object', properties: { find: string('Exact text.'), replace: string('What takes its place. Empty deletes it.') }, required: ['find', 'replace'] } },
          markdown: string('The whole text, instead of edits.'),
        },
        required: ['post'],
        run: (input, agent) => {
          const post = this.post(input);
          const lang = this.lang(input, post);
          this.present({ by: agent.name, post: post.id, doing: 'writing' });
          if ((input.markdown === undefined) === (input.edits === undefined)) throw new Mistake('Give either edits or markdown.');
          const changed = this.write(post, lang, agent, (before) => {
            if (input.markdown !== undefined) return String(input.markdown);
            let text = before;
            for (const [index, edit] of (input.edits as { find?: unknown; replace?: unknown }[]).entries()) {
              const find = String(edit.find ?? '');
              const times = find ? text.split(find).length - 1 : 0;
              if (times !== 1) throw new Mistake(`Edit ${index + 1}: its find text occurs ${times} times, so nothing was changed. ${times ? 'Add words around it.' : 'Read the post again; it may have changed.'}`);
              text = text.replace(find, () => String(edit.replace ?? ''));
            }
            return text;
          });
          return { changed, issues: this.issues(this.store.get('post', post.id)!) };
        },
      },
      {
        name: 'suggest_edits',
        description: 'Proposes changes to the text without making them. The owner sees each in place, struck out and written in, and takes or leaves it. Give edits as for edit_post, or the whole markdown as it should read: every spot that differs becomes a suggestion of its own. A new one over an old one of yours takes its place.',
        needs: 'suggest',
        properties: {
          post: POST,
          lang: LANG,
          edits: { type: 'array', items: { type: 'object', properties: { find: string('Exact text. Occurs exactly once in the Markdown read_post returned.'), replace: string('What should stand there. Empty takes it out.'), why: string('The reason, in a few words. Leave it out for a plain slip.') }, required: ['find', 'replace'] } },
          markdown: string('The whole text, instead of edits.'),
        },
        required: ['post'],
        run: (input, agent) => {
          const post = this.post(input);
          const lang = this.lang(input, post);
          this.present({ by: agent.name, post: post.id, doing: 'reading' });
          if ((input.markdown === undefined) === (input.edits === undefined)) throw new Mistake('Give either edits or markdown.');
          return { suggested: this.remarks.suggest(post, lang, input.edits === undefined ? String(input.markdown) : input.edits as object[], agent.name) };
        },
      },
      {
        name: 'add_comment',
        description: 'Says something in the margin, to the owner alone. Readers never see it. Either on words of the text, on the post as a whole, or in answer to a comment.',
        needs: 'suggest',
        properties: { post: POST, lang: LANG, on: string('The words it is about, exactly as they stand and only once in the text. The whole post when left out.'), reply_to: string('Instead of post: the comment this answers.'), text: string('A sentence or two.') },
        required: ['text'],
        run: (input, agent) => {
          if (input.reply_to !== undefined) return { comment: this.remarks.reply(String(input.reply_to), String(input.text), agent.name) };
          if (input.post === undefined) throw new Mistake('Give post, or reply_to.');
          const post = this.post(input);
          const lang = this.lang(input, post);
          this.present({ by: agent.name, post: post.id, doing: 'reading' });
          return { comment: this.remarks.add(post, lang, input.on === undefined ? null : String(input.on), String(input.text), agent.name) };
        },
      },
      {
        name: 'list_comments',
        description: 'What the owner and agents said in the margin and suggestions still waiting, the newest thread first. These are not the comments of readers.',
        needs: 'read',
        properties: { post: string('Only in this one: its id or its slug. Every post when left out.'), closed: { type: 'boolean', description: 'Also the ones that are done with.' } },
        run: (input) => ({ threads: this.remarks.threads(input.post === undefined ? null : this.post(input), input.closed === true) }),
      },
      {
        name: 'resolve_comment',
        description: 'Closes a thread that is done with, or takes back a suggestion of your own.',
        needs: 'suggest',
        properties: { comment: string('The id of the comment that opened the thread.'), text: string('A last word, such as what you did.') },
        required: ['comment'],
        run: (input, agent) => {
          this.remarks.close(String(input.comment), input.text === undefined ? null : String(input.text), agent.name);
          return { closed: true };
        },
      },
      {
        name: 'set_post',
        description: 'Changes fields of a post: titles, address, tags, search and sharing, visibility.',
        needs: 'write',
        properties: { post: POST, lang: LANG, ...FIELDS },
        required: ['post'],
        run: (input, agent) => {
          const post = this.post(input);
          const lang = this.lang(input, post);
          this.present({ by: agent.name, post: post.id, doing: 'writing' });
          this.change({ model: 'post', record: post.id, op: 'update', set: { ...this.withLang(post, lang), ...this.readField(input, post, lang, agent) } }, agent);
          const now = this.store.get('post', post.id)!;
          return { ...this.describe(now), issues: this.issues(now) };
        },
      },
      {
        name: 'list_tags',
        description: 'The tags in use, with how many posts carry each.',
        needs: 'read',
        properties: {},
        run: () => {
          const posts = this.store.list('post');
          return { tags: this.store.list('tag').map((tag: Tag) => ({ name: tag.name, slug: tag.slug, posts: posts.filter((post) => post.tags.includes(tag.id)).length })) };
        },
      },
      ...(this.photos.ready ? [{
        name: 'find_photos',
        description: 'Searches Unsplash. Each picture comes with the Markdown that puts it in a text, credit included (keep the credit), and an address for share_image. English words find the most.',
        needs: 'read',
        outside: true,
        properties: { query: string('What it should show.'), lang: LANG },
        required: ['query'],
        run: async (input) => {
          const answer = await this.photos.search(String(input.query));
          if (!answer.ok) throw new Mistake(answer.reason === 'limit' ? 'The searches for this hour are used up. Try again later.' : 'Unsplash cannot be asked right now.');
          const lang = String(input.lang ?? languages[0]);
          return { photos: answer.photos.slice(0, 12).map((photo) => ({ shows: photo.alt, by: photo.by.name, size: `${photo.w}x${photo.h}`, share_image: photo.src, markdown: this.texts.blockMarkdown(photoBlock(photo, lang)) })) };
        },
      } satisfies Tool] : []),
      {
        name: 'check_post',
        description: 'What stands in the way of publishing (stop) and what is worth a look (warn).',
        needs: 'read',
        properties: { post: POST },
        required: ['post'],
        run: (input) => ({ issues: this.issues(this.post(input)) }),
      },
      {
        name: 'publish_post',
        description: 'Puts the post, or the changes made since it went out, before readers. Without the permission for it this asks the owner instead.',
        needs: 'write',
        properties: { post: POST, note: string('For the owner: what changed and why it is ready.') },
        required: ['post'],
        run: (input, agent) => {
          const post = this.post(input);
          if (!may(agent, 'publish')) {
            const stops = this.issues(post).filter((issue) => issue.level === 'stop');
            if (stops.length) return { published: false, issues: stops };
            this.store.set('post', post.id, { asked: { by: agent.name, at: new Date().toISOString(), note: String(input.note ?? '').slice(0, 500) } }, agent.name);
            return { published: false, asked: true, message: 'The owner has been asked to publish it.' };
          }
          const done = this.releases.publish(post.id, agent.name)!;
          if ('issues' in done) return { published: false, issues: done.issues };
          return { published: true, release: done.release, message: 'On its way. release_status says when readers can see it.' };
        },
      },
      {
        name: 'release_status',
        description: 'Whether the last publish has reached readers: sent, live, late or failed.',
        needs: 'read',
        properties: { post: POST },
        required: ['post'],
        run: (input) => this.lastRelease(this.post(input)) ?? { state: 'never published' },
      },
      {
        name: 'list_versions',
        description: 'Earlier states of a text, each from just before someone changed it.',
        needs: 'read',
        properties: { post: POST, lang: LANG },
        required: ['post'],
        run: (input) => {
          const post = this.post(input);
          return { versions: this.store.versions(bodyId(post, this.lang(input, post))).slice(0, 30).map(({ id, at, before }) => ({ version: id, at, then_changed_by: before })) };
        },
      },
      {
        name: 'restore_version',
        description: 'Brings a text back to an earlier version. The present state is kept as a version too.',
        needs: 'write',
        properties: { version: { type: 'integer', description: 'From list_versions.' } },
        required: ['version'],
        run: (input, agent) => ({ changed: this.restore(Number(input.version), agent.name) }),
      },
    ];
  }

  restore(id: number, by: string): boolean {
    const version = this.store.version(id);
    if (!version) throw new Mistake('There is no such version.');
    const { state } = this.store.body(version.body);
    const change = this.texts.difference(this.store.docFrom(state), this.texts.read(this.store.docFrom(version.state)));
    if (!change) return false;
    this.store.write(version.body, change, by);
    if (by !== 'owner') this.unread.noteBody(postOfBody(version.body), version.body, state, change, by);
    return true;
  }

  // --- MCP ---------------------------------------------------------------------

  /** One JSON-RPC message in, one answer out (none for a notification). */
  about = () => ({ name: 'inkstone', title: this.store.settings.name, version: VERSION });

  instructions = () => instructions(this.store.settings) + ownBlocks(this.config);

  async answer({ method, params = {} }: Message, agent: Agent): Promise<Answer> {
    const error = (code: number, message: string) => ({ error: { code, message } });
    switch (method) {
      case 'tools/list':
        return { result: {
          tools: this.tools.filter((tool) => may(agent, tool.needs)).map((tool) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: { type: 'object', properties: tool.properties, required: tool.required ?? [], additionalProperties: false },
            annotations: { readOnlyHint: tool.needs === 'read', destructiveHint: false, openWorldHint: tool.outside === true || tool.name === 'publish_post' },
          })),
        } };
      case 'tools/call': {
        const tool = this.tools.find((entry) => entry.name === params.name);
        if (!tool || !may(agent, tool.needs)) return error(-32602, `No tool "${String(params.name)}"`);
        const input = (params.arguments ?? {}) as Input;
        const missing = tool.required?.find((name) => input[name] === undefined);
        const strange = Object.keys(input).find((name) => !Object.hasOwn(tool.properties, name));
        try {
          if (missing) throw new Mistake(`"${missing}" is missing.`);
          if (strange) throw new Mistake(`"${strange}" is not something ${tool.name} takes.`);
          return { result: { content: [{ type: 'text', text: JSON.stringify(await tool.run(input, agent), null, 2) }] } };
        } catch (trouble) {
          if (!(trouble instanceof Mistake)) console.error(trouble);
          return { result: { isError: true, content: [{ type: 'text', text: trouble instanceof Mistake ? trouble.message : 'That did not work. The text may hold something this cannot write.' }] } };
        }
      }
      default:
        return error(-32601, `No method "${String(method)}"`);
    }
  }
}
