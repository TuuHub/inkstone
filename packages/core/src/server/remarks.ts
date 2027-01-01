// What is said in the margin, as an agent sees it: where the owner sees a line
// marked in the text, an agent gives and gets the words themselves.

import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { applyHunk, diff, splitHunk, type Hunk } from '../../../tiptap/src/diff.ts';
import { reconcile, type Reconciled } from '../../../merge/src/yjs.ts';
import { bodyId, isPerson, NEW_REMARK, type Post, type Remark, type RemarkFields } from '../shared/model.ts';
import type { BodyFrame } from '../shared/protocol.ts';
import { findPlace, findWords, letters, makePlace, type Range } from '../../../text/src/places.ts';
import type { People } from './people.ts';
import { Mistake, missing } from './mistake.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

const MOST = 200;
const LINE = '\n';

/** What agents call a field of a post. */
export const argumentFor = (field: string): string => field.startsWith('own:') ? `fields.${field.slice(4)}` : ({ langs: 'translations', keptBack: 'keep_back', lang: 'language' })[field] ?? field.split(':', 1)[0]!.replace(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`);

const once = (all: string, part: string) => (part ? all.split(part).length - 1 : 0);

export class Remarks {
  constructor(private store: Store, private texts: Texts, private people: People) {}

  private open(body: string) {
    const doc = this.store.doc(body);
    return { fragment: this.texts.fragment(doc), node: this.texts.read(doc) };
  }

  /** The first of the thread a comment is in. */
  get(id: string): Remark {
    const remark = this.store.get('remark', id);
    if (!remark) throw missing(`There is no comment "${id}". list_comments shows them.`);
    return remark.parent ? this.get(remark.parent) : remark;
  }

  openOn = (post: Post): number => this.store.by('remark', 'post', post.id).filter((remark) => !remark.parent && !remark.closed).length;

  /** The words given, where they stand. Written in Markdown or as they read. */
  private find(node: ProseMirrorNode, words: string): Range {
    const said = [words.trim(), letters(this.texts.piece(words)).text.trim()];
    const found = findWords(node, said[0]!) ?? findWords(node, said[1]!);
    if (found) return found;
    // Something without words, such as a picture.
    const same: Range[] = [];
    node.forEach((block, from) => { if (this.texts.blockMarkdown(block.toJSON() as object) === words.trim()) same.push({ from, to: from + block.nodeSize }); });
    if (same.length === 1) return same[0]!;
    const times = Math.max(same.length, once(letters(node).text, said[1]!));
    throw new Mistake(times ? `Those words occur ${times} times. Add some from around them.` : 'Those words are not in the text. Read the post again; it may have changed.');
  }

  private make(set: Partial<RemarkFields>, by: string): string {
    const id = crypto.randomUUID();
    this.store.add('remark', id, { ...NEW_REMARK, ...set, by }, by);
    return id;
  }

  private said(text: string): string {
    const said = text.trim();
    if (!said) throw new Mistake('text is empty.');
    if (said.length > 5000) throw new Mistake('text is too long for a comment.');
    return said;
  }

  /** `whom`: the person it is put to, by name. */
  add(post: Post, lang: string, on: string | null, text: string, by: string, whom?: string): string {
    const body = bodyId(post, lang);
    const said = this.said(text);
    const asks = this.meant(post, whom);
    if (on === null) return this.make({ post: post.id, body, text: said, asks }, by);
    const { fragment, node } = this.open(body);
    const range = this.find(node, on);
    return this.make({ post: post.id, body, ...makePlace(fragment, node, range), quote: this.quote(node, range), text: said, asks }, by);
  }

  private meant = (post: Post, whom: string | undefined) => (whom === undefined ? null : this.people.meant(whom, post));

  reply(to: string, text: string, by: string, whom?: string): string {
    const { id, post, body } = this.get(to);
    return this.make({ post, body, parent: id, text: this.said(text), asks: this.meant(this.store.get('post', post)!, whom) }, by);
  }

  close(id: string, text: string | null, by: string): void {
    const thread = this.get(id);
    const suggests = thread.edit ?? thread.wish;
    if (suggests && thread.by !== by && !thread.closed) throw new Mistake('Only a person takes or leaves a suggestion.');
    if (text?.trim()) this.reply(id, text, by);
    // Somebody else may have done it already.
    if (!thread.closed) this.store.set('remark', thread.id, { closed: suggests ? 'left' : 'done' }, by);
  }

  /** Makes a suggested change in the text, as the owner does with a click. Gives back what was written. A second yes changes nothing. */
  take(id: string, by: string): { body: string; state: Uint8Array; change: Uint8Array } | { before: Post; set: Record<string, string> } | null {
    const { id: thread, post, body, edit, wish, closed, ...place } = this.get(id);
    if (!edit && !wish) throw new Mistake('That is a comment, not a suggestion.');
    if (closed === 'taken') return null;
    if (wish) {
      const [before, set] = [this.store.get('post', post)!, { [wish.field]: wish.words }];
      const done = this.store.apply({ id: crypto.randomUUID(), model: 'post', record: post, op: 'update', set, at: new Date().toISOString() }, by);
      if ('refused' in done) throw new Mistake('Those words cannot stand there.');
      this.store.set('remark', thread, { closed: 'taken' }, by);
      return { before, set };
    }
    const { state } = this.store.body(body);
    const doc = this.store.docFrom(state);
    const node = this.texts.read(doc);
    const range = findPlace(this.texts.fragment(doc), node, place);
    if (!range || (place.quote && range.from === range.to)) throw new Mistake('The words it was about have changed since.');
    const content = Fragment.fromJSON(this.texts.schema, edit!.content);
    const change = this.texts.difference(doc, splitHunk(node, { ...range, content, inline: edit!.inline }).reduce(applyHunk, node));
    // For an agent it is kept with the text as it was before, in one row.
    if (change && !isPerson(by)) this.store.room(state.length + change.length);
    if (change) this.store.write(body, change, by);
    this.store.set('remark', thread, { closed: 'taken' }, by);
    return change && { body, state, change };
  }

  /** Gives back how it stands: one that was taken before is in the text. */
  leave(id: string, by: string): 'taken' | 'left' {
    const { id: thread, edit, wish, closed } = this.get(id);
    if (!edit && !wish) throw new Mistake('That is a comment, not a suggestion.');
    if (closed === 'taken') return closed;
    if (!closed) this.store.set('remark', thread, { closed: 'left' }, by);
    return 'left';
  }

  private quote = (node: ProseMirrorNode, { from, to }: Range) => node.textBetween(from, to, LINE).slice(0, 2000);

  /** One suggestion for each spot that would differ. All of them, or a mistake and none. */
  suggest(post: Post, lang: string, wanted: string | { find?: unknown; replace?: unknown; why?: unknown; markdown?: string }[], by: string, whom?: string): { comment: string; was: string; becomes: string }[] {
    const body = bodyId(post, lang);
    const { fragment, node } = this.open(body);
    const before = this.texts.toMarkdown(node);
    const whole = typeof wanted === 'string' ? [{ markdown: wanted, why: '' }] : wanted.map((edit, index) => {
      if (edit.markdown !== undefined) return { markdown: edit.markdown, why: this.why(edit.why) };
      const find = String(edit.find ?? '');
      const times = once(before, find);
      if (times !== 1) throw new Mistake(`Edit ${index + 1}: its find text occurs ${times} times, so nothing was suggested. ${times ? 'Add words around it.' : 'Read the post again; it may have changed.'}`);
      return { markdown: before.replace(find, () => String(edit.replace ?? '')), why: this.why(edit.why) };
    });
    const asks = this.meant(post, whom);
    const found = whole.map(({ markdown, why }, index) => {
      const changes = diff(node, this.texts.fromMarkdown(markdown, node));
      if (!changes.length) throw new Mistake(typeof wanted === 'string' ? 'That is how the text reads already.' : `Edit ${index + 1} changes nothing.`);
      return { changes, why };
    });
    const count = found.reduce((sum, { changes }) => sum + changes.length, 0);
    if (count > MOST) throw new Mistake(`That is ${count} separate changes. Suggest at most ${MOST} at once.`);

    const mine = this.store.by('remark', 'body', body).filter((remark) => remark.edit && !remark.closed && remark.by === by)
      .map((remark) => ({ id: remark.id, at: findPlace(fragment, node, remark) }));
    const meets = (a: Range, b: Range) => (a.from === a.to || b.from === b.to ? a.from <= b.to && b.from <= a.to : a.from < b.to && b.from < a.to);
    return found.flatMap(({ changes, why }) => changes.map((change, index) => {
      for (const { id, at } of mine) if (!at || meets(at, change)) this.store.set('remark', id, { closed: 'left' }, by);
      mine.splice(0, mine.length, ...mine.filter(({ id }) => !this.store.get('remark', id)!.closed));
      const id = this.make({
        post: post.id, body, ...makePlace(fragment, node, change), quote: this.quote(node, change),
        text: index === 0 ? why : '', asks, edit: { content: change.content.toJSON() as object[] ?? [], inline: change.inline },
      }, by);
      return { comment: id, was: this.quote(node, change), becomes: this.becomes(change) };
    }));
  }

  /** The same for what an agent could not write itself. Null when there is too much of it. */
  lay(post: Post, lang: string, markdown: string, by: string) {
    try { return this.suggest(post, lang, markdown, by); } catch (error) { if (error instanceof Mistake) return null; throw error; }
  }

  /**
   * Takes in what a browser wrote while somebody else wrote in the same text.
   * Where both changed the same words, those written later stand and the others
   * are laid beside. `change` is what that takes, on top of what came.
   */
  bringTogether({ body, data, vector, by: at }: BodyFrame, by: string, from: unknown, history?: ReturnType<Store['commonText']>): { rev: number | null; change?: Uint8Array | null; left?: boolean } {
    const { rev: had, state } = this.store.body(body);
    const hand = history ?? this.store.lastHand(body);
    const last = hand?.by ?? by;
    const stands = this.store.older(body, at, hand) ? 'theirs' : 'mine';
    const choose = history ? (letters: Y.ID[]) => {
      const writer = history.writer(letters);
      return this.store.older(body, at, writer)
        ? { side: 'theirs' as const, by }
        : { side: 'mine' as const, by: writer.by };
    } : undefined;
    let met: Reconciled | null = null;
    // Letter by letter it is still all there.
    try { if (had) met = reconcile(vector, state, data, stands, { choose }); } catch (error) { console.error('Not brought together:', body, error); }
    if (met?.left) this.store.keepBoth(body, vector, by);
    const rev = this.store.write(body, met?.change ? Y.mergeUpdates([data, met.change]) : data, by, from, at);
    if (rev === null || !met) return { rev };
    let { left } = met;
    const alternatives = met.alternatives ?? new Map<string, Uint8Array>();
    if (met.wished) alternatives.set(stands === 'mine' ? last : by, met.wished);
    for (const [author, wished] of alternatives) try { this.layState(body, wished, author); } catch (error) {
      console.error('Not laid beside:', body, error);
      this.store.keepBoth(body, wished, author);
      left = true;
    }
    return { rev, change: met.change, left };
  }

  /** Lays beside a text how it would read in this state of it, a suggestion for each spot. */
  private layState(body: string, state: Uint8Array, by: string): void {
    const post = this.store.get('post', body.split(':')[0]!)!;
    const { fragment, node } = this.open(body);
    const open = this.store.by('remark', 'body', body).filter((remark) => remark.edit && !remark.closed);
    for (const change of diff(node, this.texts.read(this.store.docFrom(state)))) {
      const edit = { content: change.content.toJSON() as object[] ?? [], inline: change.inline };
      const quote = this.quote(node, change);
      if (!open.some((remark) => remark.quote === quote && JSON.stringify(remark.edit) === JSON.stringify(edit))) this.make({ post: post.id, body, ...makePlace(fragment, node, change), quote, edit }, by);
    }
  }

  private why = (why: unknown) => String(why ?? '').trim().slice(0, 1000);

  private becomes({ content, inline }: Pick<Hunk, 'content' | 'inline'>): string {
    if (!content.childCount) return '';
    if (inline) return this.texts.blockMarkdown({ type: 'paragraph', content: content.toJSON() as object[] });
    return content.content.map((block) => this.texts.blockMarkdown(block.toJSON() as object)).join('\n\n');
  }

  /** In one post, or in every one that `sees` lets through. */
  threads(post: Post | null, closed: boolean, sees: (post: Post) => boolean, only: Set<string> | null = null) {
    const seen = new Map(this.store.list('post').filter(sees).map((entry) => [entry.id, entry]));
    const all = this.store.list('remark').filter((remark) => (post ? remark.post === post.id : seen.has(remark.post)));
    const texts = new Map<string, ReturnType<Remarks['open']>>();
    return all.filter((remark) => !remark.parent && (closed || !remark.closed) && (!only || only.has(remark.id))).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, MOST).map((remark) => {
      if (!texts.has(remark.body)) texts.set(remark.body, this.open(remark.body));
      const { fragment, node } = texts.get(remark.body)!;
      const range = findPlace(fragment, node, remark);
      const about = post ?? seen.get(remark.post)!;
      const now = range && this.quote(node, range);
      return {
        comment: remark.id,
        ...(post ? {} : { post: about.id, title: about.title }),
        lang: remark.body.split(':')[1] ?? about.lang,
        ...this.people.voice(remark.by, about),
        // Whoever has the link reads along.
        ...(remark.guest ? { guest: remark.guest.name } : {}),
        ...(remark.asks ? { for: this.people.called(remark.asks) } : {}),
        at: remark.createdAt,
        on: remark.quote || null,
        ...(remark.quote && now !== remark.quote ? { reads_now: now || null } : {}),
        ...(remark.text ? { text: remark.text } : {}),
        ...(remark.edit ? { suggests: this.becomes({ inline: remark.edit.inline, content: Fragment.fromJSON(this.texts.schema, remark.edit.content) }) } : {}),
        ...(remark.wish ? { field: argumentFor(remark.wish.field), reads_now: about[remark.wish.field as 'title'] ?? '', suggests: remark.wish.words } : {}),
        replies: all.filter((reply) => reply.parent === remark.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map(({ by, guest, asks, createdAt, text }) => ({ ...this.people.voice(by, about), ...(guest ? { guest: guest.name } : {}), ...(asks ? { for: this.people.called(asks) } : {}), at: createdAt, text })),
        ...(remark.closed ? { closed: { done: 'resolved', taken: 'taken', left: 'left' }[remark.closed] } : {}),
      };
    });
  }
}
