// A translation by the model behind the server, for whoever has no agent to
// ask. An empty one is written. Where there is one already, what it would
// change is laid beside it, for somebody may have written it by hand.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { forLog, troubleFrom } from '../../../models/src/trouble.ts';
import { forReaders } from '../../../text/src/aside.ts';
import { translate } from '../../../translate/src/translate.ts';
import type { ModelTrouble } from '../shared/models.ts';
import { behindOf, madeFrom, marksOf, MODEL } from '../shared/behind.ts';
import { bodyId, inLang, langField, langsOf, type Post } from '../shared/model.ts';
import { conventionsOf } from './conventions.ts';
import { Mistake } from './mistake.ts';
import type { Models } from './model.ts';
import type { Remarks } from './remarks.ts';
import type { Store } from './store.ts';
import type { Texts } from './text.ts';

/** More than a model gives back in one answer. */
const LONGEST = 60_000;

export type Translated = { done: 'written' } | { done: 'suggested'; places: number; /** The original they were made from. */ marks: string } | { trouble: 'empty' | 'long' | 'begun' } | { trouble: 'answer'; why?: ModelTrouble };

const kindsOf = (node: ProseMirrorNode): string => node.children.filter((block) => !block.isTextblock || block.content.size).map(({ type }) => type.name).join(' ');
const isBare = (node: ProseMirrorNode): boolean => !kindsOf(node);

export class Translator {
  private running = new Map<string, Promise<Translated>>();

  constructor(private store: Store, private texts: Texts, private remarks: Remarks, private models: Models, /** Puts by what was typed, and says whether all of a text is there. */ private settle: (body: string) => boolean = () => true) {}

  /** Asked twice while it is at it, it does it once. */
  translate(post: Post, lang: string): Promise<Translated> {
    const body = bodyId(post, lang);
    const going = this.running.get(body);
    if (going) return going;
    const begun = this.make(post, lang).finally(() => this.running.delete(body));
    this.running.set(body, begun);
    return begun;
  }

  private read = (body: string): ProseMirrorNode => this.texts.read(this.store.doc(body));

  private async make(post: Post, lang: string): Promise<Translated> {
    const original = forReaders(this.read(post.id)).node;
    if (isBare(original)) return { trouble: 'empty' };
    const markdown = this.texts.toMarkdown(original);
    if (markdown.length > LONGEST) return { trouble: 'long' };
    const there = this.read(bodyId(post, lang));
    const isNew = isBare(there);
    const rules = conventionsOf(this.store, this.texts, post.space)?.text;
    const model = this.models.now;
    if (!model) return { trouble: 'answer', why: { kind: 'missing' } };
    const behind = isNew ? null : behindOf(madeFrom(post, lang), post.title, original);
    const markdownAt = (at: number) => this.texts.blockMarkdown(original.child(at).toJSON() as object);
    try {
      const made = await translate(model, {
        from: post.lang, into: lang, title: post.title, text: markdown, rules,
        ...(isNew ? {
          wrong: ({ text }) => {
            const [was, is] = [kindsOf(original), kindsOf(this.texts.fromMarkdown(text, original))];
            return is === was ? null : `The blocks are not those of the original.\nThe original: ${was}\nThis: ${is}`;
          },
          // One that is there already may be laid out in another way, and on purpose.
        } : { now: { title: inLang(post, 'title', lang) ?? '', text: this.texts.toMarkdown(there), changed: behind?.changed.map(markdownAt), gone: Boolean(behind?.gone) } }),
      });
      if (!made) return { trouble: 'answer' };
      const marks = marksOf(post.title, original);
      // What somebody typed meanwhile may not be on the disk yet, and is what it has to stay out of.
      if (!this.settle(bodyId(post, lang))) return { trouble: 'begun' };
      return isNew ? this.write(post.id, lang, made.title, this.texts.fromMarkdown(made.text, original), marks) : this.lay(post.id, lang, behind?.title ? made.title : '', made.text, marks);
    } catch (error) {
      console.error('translate', forLog(error));
      return { trouble: 'answer', why: troubleFrom(error, model.key) };
    }
  }

  /** What was asked for a while ago comes into the text as it is by now. */
  private write(id: string, lang: string, title: string, node: ProseMirrorNode, marks: string): Translated {
    const post = this.store.get('post', id);
    if (!post || post.lang === lang) return { trouble: 'begun' };
    const body = bodyId(post, lang);
    const doc = this.store.doc(body);
    if (!isBare(this.texts.read(doc))) return { trouble: 'begun' };
    const change = this.texts.difference(doc, node);
    if (change) this.store.write(body, change, MODEL);
    this.store.set('post', id, {
      ...(langsOf(post).includes(lang) ? {} : { langs: [...post.langs, lang] }),
      ...(inLang(post, 'title', lang) || !title ? {} : { [langField(post, 'title', lang)]: title }),
      [`madeFrom:${lang}`]: marks,
    }, MODEL);
    return { done: 'written' };
  }

  /** `title`: where that of the original is another by now. */
  private lay(id: string, lang: string, title: string, text: string, marks: string): Translated {
    const post = this.store.get('post', id);
    if (!post || post.lang === lang) return { trouble: 'begun' };
    const there = this.read(bodyId(post, lang));
    const isSame = this.texts.toMarkdown(this.texts.fromMarkdown(text, there)) === this.texts.toMarkdown(there);
    let places = 0;
    try { if (!isSame) places = this.remarks.suggest(post, lang, text, MODEL).length; } catch (error) {
      if (error instanceof Mistake) return { trouble: 'answer' };
      throw error;
    }
    if (title && title !== inLang(post, 'title', lang)) {
      this.store.beside(id, langField(post, 'title', lang), title, MODEL);
      places += 1;
    }
    return { done: 'suggested', places, marks };
  }
}
