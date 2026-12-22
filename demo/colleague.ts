// Somebody else in a visitor's library. There is nobody: what Wren does is
// written down here, and the texts say so. It goes the way of anybody who
// writes along: a line to the server, a caret, and one letter after another
// into the same shared text.

import * as Y from 'yjs';

import type { App, Line } from '../src/server/app.ts';
import { isBody, OWNER, postOfBody, type Remark } from '../src/shared/model.ts';
import { BLOCKS } from '../src/shared/protocol.ts';
import { AGENT, WREN } from './library.ts';

type Step =
  /** Puts the caret behind words that are there, and writes on. */
  | { after: string; type: string }
  /** Goes on in a line of its own below those words, once the visitor has written something in theirs and stopped. */
  | { below: string; type: string }
  /** What an agent suggests about it. */
  | { find: string; replace: string; why: string }
  /** What is said to the last suggestion, before waiting until somebody takes or leaves it. */
  | { say: string }
  | { rest: number };

/** By post and language, in the order they happen. A part whose words are there already is not done again. */
const DOES: Record<string, Step[][]> = {
  'demo-start:zh': [[{ after: '昨天夜里的雨下得非常非常大。', type: '天亮以后，屋檐还在往下滴。' }], [{ below: '天亮以后，屋檐', type: '猫还在窗台上，等它再下一场。' }]],
  'demo-start:en': [[{ after: 'Last night the rain was very, very heavy.', type: ' In the morning the eaves were still dripping.' }], [{ below: ' In the morning the eaves', type: 'The cat is still on the sill, waiting for more.' }]],
  'demo-paper:zh': [
    [
      { after: '一组权重只能表达一种关系。', type: '于是把 512 维分给 8 个头，每个头 512 维，各自计算，再拼接起来：' }, { rest: 1200 },
      { find: '每个头 512 维', replace: '每个头 64 维', why: '512 分给 8 个头，每个头是 64 维' }, { rest: 2600 }, { say: '是我写错了，接受吧。' },
    ],
    [{ after: '大模型在两项任务上都超过了此前的单个模型。', type: '英译德比最好的集成模型还高出 2 分。' }],
  ],
  'demo-paper:en': [
    [
      { after: 'One set of weights can only express one kind of relation.', type: ' So the 512 dimensions are split among 8 heads of 512 each, which work side by side and are joined again:' }, { rest: 1200 },
      { find: '8 heads of 512 each', replace: '8 heads of 64 each', why: '512 split among 8 heads is 64 each' }, { rest: 2600 }, { say: 'My mistake. Please accept it.' },
    ],
    [{ after: 'the big model beats every earlier single model on both tasks.', type: ' On German it is 2 points above the best ensemble, too.' }],
  ],
};

/** What Wren asked in the margin, and what an answer to it leads to. */
export const ASKS: { post: string; lang: string; on: string; text: string; adds: string; done: string; not: string }[] = [
  { post: 'demo-paper', lang: 'zh', on: '训练也更快', text: '要不要写上具体的数字？', adds: '，只用了 3.5 天', done: '写上了。', not: '好，那就不写。' },
  { post: 'demo-paper', lang: 'en', on: 'trains faster', text: 'Shall we give the number here?', adds: ', in 3.5 days', done: 'Done.', not: 'All right, we leave it out.' },
];
const NO = /不(?:用|要|必|写|加|需|行|好)|别|算了|\b(?:no|not|don['’]t|leave it|skip)\b/iu;

/** How long after a letter of the visitor's Wren waits, wherever it was: a line that grows would move theirs. */
const GIVES_WAY = 1500;
const COMES = 2400;

export class Colleague {
  private line: Line | null = null;
  private body = '';
  private docs = new Map<string, Y.Doc>();
  private caret: Y.RelativePosition | null = null;
  /** When somebody else wrote last, and which lines they wrote in. */
  private others = { at: 0, lines: new Set<unknown>() };
  /** Counts up whenever what is going on is to end. */
  private turn = 0;
  private pen: Promise<unknown> = Promise.resolve();
  private waits = new Map<ReturnType<typeof setTimeout>, () => void>();

  /** `pace` is for tests: 0 does everything at once. */
  constructor(private app: App, private pace = 1) {
    app.store.onBody(({ body, data, from }) => { const doc = this.docs.get(body); if (doc && from !== this) Y.applyUpdate(doc, data, 'others'); });
    app.store.onActions((actions) => { for (const { model, op, record, by } of actions) if (model === 'remark' && op === 'create' && by === OWNER) this.hear(record); });
  }

  /** Called whenever the visitor may have gone somewhere else. */
  look(): void {
    const there = [...this.app.lines].filter((line) => line !== this.line).flatMap(({ here }) => (here?.body ? [here.body] : []));
    if (this.body && there.includes(this.body)) return;
    const next = there.find((body) => this.does(body));
    if (this.body) this.go();
    if (next && this.app.people.member(WREN)) { this.body = next; void this.work(next, this.turn); }
  }

  /** Wren leaves, whatever was being done. */
  go(): void {
    this.turn += 1;
    this.body = '';
    this.caret = null;
    for (const [wait, end] of this.waits) { clearTimeout(wait); end(); }
    this.waits.clear();
    if (this.line) { const { line } = this; this.line = null; this.app.leave(line); }
    for (const doc of this.docs.values()) doc.destroy();
    this.docs.clear();
    this.others = { at: 0, lines: new Set() };
  }

  /** Which language a text without a suffix is in, the post says. */
  private lang = (body: string) => body.split(':')[1] ?? this.app.store.get('post', postOfBody(body))?.lang;
  private does = (body: string) => DOES[`${postOfBody(body)}:${this.lang(body)}`];

  // --- Being there ------------------------------------------------------------------

  private rest = (ms: number, turn: number) => new Promise<boolean>((resolve) => {
    const wait = setTimeout(() => { this.waits.delete(wait); resolve(turn === this.turn); }, ms * this.pace);
    this.waits.set(wait, () => resolve(false));
  });

  private async work(body: string, turn: number): Promise<void> {
    if (!(await this.rest(COMES, turn))) return;
    this.come();
    for (const part of this.does(body)!) if (!(await this.part(body, part, turn))) return;
  }

  private come(): void {
    if (this.line) return;
    const { auth, config } = this.app;
    const cookie = auth.startSession(new Request(config.origin), WREN).split(';')[0]!;
    const session = auth.sessionOf(new Request(config.origin, { headers: { cookie } }))!;
    const line: Line = { id: crypto.randomUUID(), session, ready: false, here: null, send: () => undefined, close: () => { if (this.line === line) this.go(); } };
    this.line = line;
    this.app.lines.add(line);
    this.app.hear(line, JSON.stringify({ type: 'hello', sync: 0, db: '', blocks: BLOCKS }));
    this.tell();
  }
  private tell(): void {
    if (!this.line) return;
    const place = this.caret && Buffer.from(Y.encodeRelativePosition(this.caret)).toString('base64');
    this.app.hear(this.line, JSON.stringify({ type: 'here', body: this.body, ...(place ? { caret: [place, place] } : {}) }));
  }

  // --- Writing ----------------------------------------------------------------------

  private doc(body: string): Y.Doc {
    const known = this.docs.get(body);
    if (known) return known;
    const doc = new Y.Doc();
    Y.applyUpdate(doc, this.app.store.body(body).state, 'others');
    this.app.texts.fragment(doc).observeDeep((events, { origin }) => { if (origin !== 'others') return; this.others.at = Date.now(); for (const { target } of events) this.others.lines.add(target); });
    doc.on('update', (change: Uint8Array, origin: unknown) => { if (origin !== 'others') this.app.store.write(body, change, WREN, this); });
    this.docs.set(body, doc);
    return doc;
  }

  private find(body: string, words: string): { line: Y.XmlText; at: number } | null {
    const look = (node: Y.XmlFragment | Y.XmlElement): { line: Y.XmlText; at: number } | null => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlText) {
          const at = wordsOf(child).indexOf(words);
          if (at >= 0) return { line: child, at: at + words.length };
        } else if (child instanceof Y.XmlElement) { const found = look(child); if (found) return found; }
      }
      return null;
    };
    return look(this.app.texts.fragment(this.doc(body)));
  }

  /** False when somebody left, and what comes after it is not to be done either. */
  private async part(body: string, steps: Step[], turn: number): Promise<boolean> {
    const [first] = steps;
    // It was done before, or the visitor took away what it was about.
    if (first && 'below' in first) return this.below(body, first, turn);
    if (!first || !('after' in first) || this.find(body, first.type.trim().slice(0, 12)) || !this.find(body, first.after)) return true;
    let last: string | null = null;
    for (const step of steps) {
      if (turn !== this.turn) return false;
      if ('after' in step) {
        if (!(await this.write(body, step.after, step.type, turn))) return false;
      } else if ('rest' in step) {
        if (!(await this.rest(step.rest, turn))) return false;
      } else if ('find' in step) {
        last = await this.suggest(body, step);
        if (!last) return true;
      } else if ('say' in step && last) {
        const thread = last;
        if (!this.open(thread)) continue;
        this.app.remarks.reply(thread, step.say, WREN);
        while (this.open(thread)) if (!(await this.rest(700, turn))) return false;
        if (!(await this.rest(1200, turn))) return false;
      }
    }
    return turn === this.turn;
  }
  private async below(body: string, { below, type }: { below: string; type: string }, turn: number): Promise<boolean> {
    if (this.find(body, type.slice(0, 12))) return true;
    for (;;) {
      const found = this.find(body, below);
      if (!found) return true;
      if (this.others.lines.has(found.line) && this.quiet(2)) break;
      if (!(await this.rest(400, turn))) return false;
    }
    const line = this.find(body, below)!.line.parent;
    const around = line?.parent;
    if (!(line instanceof Y.XmlElement) || !(around instanceof Y.XmlFragment)) return true;
    const [next, words] = [new Y.XmlElement('paragraph'), new Y.XmlText()];
    next.insert(0, [words]);
    around.insert(around.toArray().indexOf(line) + 1, [next]);
    this.caret = Y.createRelativePositionFromTypeIndex(words, 0, -1);
    this.tell();
    return (await this.rest(700, turn)) && this.type(body, type, turn);
  }
  private quiet = (times = 1) => Date.now() - this.others.at >= GIVES_WAY * times * this.pace;
  private open = (id: string) => { const thread = this.app.store.get('remark', id); return Boolean(thread && !thread.closed); };

  /** One thing at a time: the pen is with whatever asked for it first. */
  private write(body: string, after: string, words: string, turn: number): Promise<boolean> {
    const done = this.pen.then(async () => {
      const found = turn === this.turn ? this.find(body, after) : null;
      if (!found) return turn === this.turn;
      this.caret = Y.createRelativePositionFromTypeIndex(found.line, found.at, -1);
      this.tell();
      return (await this.rest(900, turn)) && this.type(body, words, turn);
    });
    this.pen = done.catch(() => false);
    return done;
  }

  private async type(body: string, words: string, turn: number): Promise<boolean> {
    for (const letter of words) {
      const doc = this.doc(body);
      let place = this.caret && Y.createAbsolutePositionFromRelativePosition(this.caret, doc);
      // The visitor goes first.
      while (place && !this.quiet()) {
        if (!(await this.rest(300, turn))) return false;
        place = this.caret && Y.createAbsolutePositionFromRelativePosition(this.caret, doc);
      }
      if (!place || !(place.type instanceof Y.XmlText)) return true;
      const { type: line, index } = place;
      line.insert(index, letter);
      this.caret = Y.createRelativePositionFromTypeIndex(line, index + 1, -1);
      this.tell();
      const wide = /[\u2E80-\uFFEF]/u.test(letter);
      const stops = /[，。：,.:]/u.test(letter);
      if (!(await this.rest((wide ? 130 : 55) * (0.6 + Math.random() * 0.9) + (stops ? 260 : 0), turn))) return false;
    }
    return true;
  }

  // --- In the margin -------------------------------------------------------------------

  private async suggest(body: string, { find, replace, why }: { find: string; replace: string; why: string }): Promise<string | null> {
    const agent = this.app.auth.agents().find(({ name }) => name === AGENT);
    if (!agent) return null;
    const lang = body.split(':')[1];
    const before = new Set(this.app.store.list('remark').map(({ id }) => id));
    await this.app.agents.answer({ method: 'tools/call', params: { name: 'suggest_edits', arguments: { post: postOfBody(body), ...(lang ? { lang } : {}), edits: [{ find, replace, why }] } } }, agent);
    return this.app.store.list('remark').find(({ id, by }) => !before.has(id) && by === AGENT)?.id ?? null;
  }

  /** The visitor said something: to Wren, or to an agent with no model behind it. */
  private hear(id: string): void {
    const remark = this.app.store.get('remark', id);
    const { line, turn } = this;
    if (!remark?.parent || !line || !isBody(remark.body)) return;
    const first = this.app.store.get('remark', remark.parent);
    const asked = ASKS.find(({ post, text }) => post === remark.post && first?.by === WREN && first.text === text);
    if (first && asked) void this.answer(first, remark.text, asked, turn);
  }

  private async answer(thread: Remark, said: string, { on, adds, done, not }: (typeof ASKS)[number], turn: number): Promise<void> {
    if (!(await this.rest(1600, turn)) || !this.open(thread.id)) return;
    const { body } = thread;
    const no = NO.test(said);
    if (!no && !this.find(body, on + adds) && !(await this.write(body, on, adds, turn))) return;
    if (await this.rest(600, turn)) this.app.remarks.reply(thread.id, no ? not : done, WREN);
  }
}

const wordsOf = (line: Y.XmlText): string => (line.toDelta() as { insert: unknown }[]).map(({ insert }) => (typeof insert === 'string' ? insert : '\uFFFC')).join('');
