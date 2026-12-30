// What becomes of writing when changes made apart are brought together.
// Letters put into one paragraph from both sides all survive. A paragraph that
// one side threw out, or turned into a heading, takes along whatever the other
// side was writing in it, without a word. This finds that out.
//
// Whoever throws a block out names everything in it that they knew of. What
// goes with it and is not named is what they never saw.

import * as Y from 'yjs';

interface Span { clock: number; len: number }
type Spans = Map<number, Span[]>;
export interface Overruled {
  /** Something that stood in the text is gone, by one who did not know it was there. */
  gone: boolean;
  /** The same, for what was written in this very document. */
  own: boolean;
  /** Something that came was dead on arrival: its place had been thrown out here. */
  unborn: boolean;
  /** All that had come before and waited for what it stands on, when some of it was dead by the time that came. */
  late: Uint8Array[];
}

/** `spans` without what `known` covers. */
function without(spans: Span[], known: Span[] = []): Span[] {
  let left = spans;
  for (const { clock, len } of known) {
    left = left.flatMap((span) => {
      const end = span.clock + span.len;
      if (clock + len <= span.clock || clock >= end) return [span];
      return [{ clock: span.clock, len: clock - span.clock }, { clock: clock + len, len: end - clock - len }].filter((rest) => rest.len > 0);
    });
  }
  return left;
}

const structsOf = (doc: Y.Doc): Map<number, (Y.Item | Y.GC)[]> => (doc.store as unknown as { clients: Map<number, (Y.Item | Y.GC)[]> }).clients;

/** Words, pictures and the like. Space and empty lines are no loss. */
const matters = ({ content }: Y.Item): boolean =>
  (content instanceof Y.ContentString ? content.str.trim() !== '' : content instanceof Y.ContentAny || content instanceof Y.ContentEmbed);

const isMeasure = (value: unknown): boolean => typeof value === 'number' || typeof value === 'boolean' || (Array.isArray(value) && value.every(isMeasure));
/**
 * A number or a yes set under a name in a map: where a thing lies, or how large it is. Two who move one thing at once
 * lose no words to one another. What a part of the text itself has under a name, such as the level of a heading, is not that,
 * and neither is what went because all that it was said of was thrown out.
 */
const isPlace = (content: Y.Item['content'], { parent, parentSub }: Y.Item): boolean =>
  parentSub !== null && !(parent as Y.AbstractType<unknown>)._item?.deleted && !(parent instanceof Y.XmlElement || parent instanceof Y.XmlText) && content instanceof Y.ContentAny && content.arr.every(isMeasure);

/** Yjs keeps a `bigint`, which JSON has no way to write. Words begin with another sign, so that none is taken for one. */
const saying = ({ arr }: Y.ContentAny): string => JSON.stringify(arr, (_, value: unknown) => (typeof value === 'bigint' ? `n${value}` : typeof value === 'string' ? `"${value}` : value));
/** Whether what now stands under its name says the same as it did: one that gave way to its like took nothing with it. */
const stands = (content: Y.Item['content'], { parent, parentSub }: Y.Item): boolean => {
  if (parentSub === null || !(content instanceof Y.ContentAny)) return false;
  const now = (parent as Y.AbstractType<unknown>)._map.get(parentSub);
  return Boolean(now && !now.deleted && now.content instanceof Y.ContentAny && saying(now.content) === saying(content));
};

/** Whether one of a writer's structs that lie in these spans is so. They are in order, and there can be very many. */
function among(structs: (Y.Item | Y.GC)[] | undefined, spans: Span[], is: (struct: Y.Item | Y.GC) => boolean): boolean {
  const last = structs?.at(-1);
  if (!structs || !last) return false;
  const end = last.id.clock + last.length;
  return spans.some(({ clock, len }) => {
    if (clock >= end) return false;
    for (let at = Y.findIndexSS(structs as Y.Item[], clock); at < structs.length && structs[at]!.id.clock < clock + len; at += 1) if (is(structs[at]!)) return true;
    return false;
  });
}

/** Whether a change takes anything away, which is all that has to be looked at closely. */
export const takesAway = (update: Uint8Array): boolean => Y.decodeUpdate(update).ds.clients.size > 0;

/** What changes put in that matters, and what they say is gone. */
function said(updates: Uint8Array[]): { named: Spans; came: Y.Item[] } {
  const named: Spans = new Map();
  const came: Y.Item[] = [];
  for (const update of updates) {
    const { structs, ds } = Y.decodeUpdate(update);
    const add = (client: number, spans: Span[]) => named.set(client, [...(named.get(client) ?? []), ...spans]);
    for (const [client, spans] of ds.clients as Spans) add(client, spans);
    for (const struct of structs) {
      if (struct instanceof Y.GC || (struct instanceof Y.Item && struct.content instanceof Y.ContentDeleted)) add(struct.id.client, [{ clock: struct.id.clock, len: struct.length }]);
      else if (struct instanceof Y.Item && matters(struct)) came.push(struct);
    }
  }
  return { named, came };
}

/** Whether whoever made these changes says of a letter that it is gone. That something around it went is not saying so. */
export function namedIn(updates: Uint8Array[]): (id: Y.ID) => boolean {
  const { named } = said(updates);
  return ({ client, clock: at }) => (named.get(client) ?? []).some(({ clock, len }) => at >= clock && at < clock + len);
}

/** What a document was given and cannot place yet, since something before it has not come. */
const waitingIn = ({ store: { pendingStructs, pendingDs } }: Y.Doc): Uint8Array[] => [pendingStructs?.update, pendingDs].flatMap((update) => (update ? [Y.convertUpdateFormatV2ToV1(update)] : []));

/** Does `work`, which brings in `updates`, and tells what was thrown out unseen. */
export function overruledBy(doc: Y.Doc, updates: Uint8Array[], work: () => void): Overruled {
  const waited = waitingIn(doc);
  const { came } = said(updates);
  const { came: late } = said(waited);
  const { named } = said([...updates, ...waited]);
  const found: Overruled = { gone: false, own: false, unborn: false, late: [] };
  const look = (transaction: Y.Transaction) => {
    for (const [client, spans] of transaction.deleteSet.clients as Spans) {
      const before = transaction.beforeState.get(client) ?? 0;
      const unseen = without(spans, [...(named.get(client) ?? []), { clock: before, len: Infinity }]);
      if (!among(structsOf(doc).get(client), unseen, (struct) => struct instanceof Y.Item && matters(struct) && !isPlace(struct.content, struct) && !stands(struct.content, struct))) continue;
      found.gone = true;
      if (client === doc.clientID) found.own = true;
    }
  };
  const had = new Map([...came, ...late].map(({ id: { client } }) => [client, Y.getState(doc.store, client)]));
  doc.on('afterTransaction', look);
  try { work(); } finally { doc.off('afterTransaction', look); }
  // Where its place is long cleared away, it never became part of the text at all.
  const dead = ({ id: { client, clock }, length, content }: Y.Item) => deadIn(doc, client, without([{ clock, len: length }], [...(named.get(client) ?? []), { clock: 0, len: had.get(client)! }]), content);
  found.unborn = came.some(dead);
  if (late.some(dead)) found.late = waited;
  return found;
}
const deadIn = (doc: Y.Doc, client: number, spans: Span[], content: Y.Item['content']) => among(structsOf(doc).get(client), spans, (there) => there.deleted && !(there instanceof Y.Item && (isPlace(content, there) || stands(content, there))));

/** Whether `doc` has anything a side with this state vector lacks. */
export function ahead(doc: Y.Doc, vector: Uint8Array): boolean {
  const seen = Y.decodeStateVector(vector);
  return [...Y.decodeStateVector(Y.encodeStateVector(doc))].some(([client, clock]) => clock > (seen.get(client) ?? 0));
}

/**
 * Whether something was taken out of `doc` that a side which said `answer` still has. A state vector does not tell:
 * it counts what was written, and not what was thrown out.
 */
export function thrownOutOf(doc: Y.Doc, answer: Uint8Array): boolean {
  const theirs = Y.decodeUpdate(answer).ds.clients as Spans;
  for (const [client, structs] of structsOf(doc)) {
    const named = [...(theirs.get(client) ?? [])].sort((a, b) => a.clock - b.clock);
    let at = 0;
    for (const struct of structs) {
      if (!(struct instanceof Y.Item) || !struct.deleted) continue;
      // What went along with something around it, or gave way to another value, nobody has to name.
      if ((struct.parent as Y.AbstractType<unknown>)._item?.deleted || (struct.parentSub !== null && struct.right)) continue;
      // Both go up, so each is gone through once.
      let upTo = struct.id.clock;
      while (at < named.length && named[at]!.clock <= upTo) {
        upTo = Math.max(upTo, named[at]!.clock + named[at]!.len);
        if (upTo >= struct.id.clock + struct.length) break;
        at += 1;
      }
      if (upTo < struct.id.clock + struct.length) return true;
    }
  }
  return false;
}

/**
 * Does `work` in a document and gives the change it made, or null for none. Put together afterwards from the whole of
 * it, a change says of everything that is gone there that it was taken out just now, by somebody who had read it.
 */
export function changeIn(doc: Y.Doc, work: () => void): Uint8Array | null {
  const made: Uint8Array[] = [];
  const hear = (update: Uint8Array) => { made.push(update); };
  doc.on('update', hear);
  try { work(); } finally { doc.off('update', hear); }
  return made.length > 1 ? Y.mergeUpdates(made) : made[0] ?? null;
}

/** Many changes as one, without what was typed and deleted again. */
export function compact(updates: Uint8Array[]): Uint8Array {
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  const whole = Y.encodeStateAsUpdate(doc);
  doc.destroy();
  return whole;
}

/** How many bytes a number takes up in an update. */
const sizeOf = (number: number): number => { let size = 1; for (let rest = number; rest > 127; rest = Math.floor(rest / 128)) size += 1; return size; };

/** What a change puts in, without what it takes away: that stands at its end, and nothing at all is a zero. */
function written(update: Uint8Array): Uint8Array {
  const { structs, ds } = Y.decodeUpdate(update);
  const clients = [...ds.clients as Spans];
  if (!clients.length) return update;
  const size = clients.reduce((sum, [client, spans]) => sum + sizeOf(client) + sizeOf(spans.length) + spans.reduce((all, { clock, len }) => all + sizeOf(clock) + sizeOf(len), 0), sizeOf(clients.length));
  const rest = new Uint8Array(update.length - size + 1);
  rest.set(update.subarray(0, -size));
  const check = Y.decodeUpdate(rest);
  if (check.structs.length !== structs.length || check.ds.clients.size) throw new Error('An update that ends otherwise than thought');
  return rest;
}

/** Puts all that was written before all that was thrown out, for how the text stood before each change that threw out something unseen. What has no place left at all goes to the end. */
export function lostIn(updates: Uint8Array[], { field = 'default' }: { field?: string } = {}): Uint8Array[] {
  return before(updates, field);
}

/**
 * The same for what came into `doc` and was dead on arrival. That its place was thrown out may be known to `doc` alone,
 * and any state of it taken since says that these words are gone as well, as if somebody had read them and meant it.
 * `beside`: what else there is of the text, for the words to stand where they were written.
 */
export function lostOnArrival(doc: Y.Doc, came: Uint8Array[], beside: Uint8Array[] = [], { field = 'default' }: { field?: string } = {}): Uint8Array[] {
  const { named, came: items } = said(came);
  const gone: Spans = new Map([...structsOf(doc)].map(([client, structs]) => [client, structs.flatMap((struct) => (struct.deleted ? [{ clock: struct.id.clock, len: struct.length }] : []))]));
  const dead: Spans = new Map();
  for (const { id: { client, clock }, length } of items) {
    const unseen = without([{ clock, len: length }], named.get(client));
    // Of these, what is gone here.
    const stands = without(unseen, gone.get(client));
    dead.set(client, [...(dead.get(client) ?? []), ...without(unseen, stands)]);
  }
  const meant: Spans = new Map([...gone].map(([client, spans]) => [client, without(spans, dead.get(client))]));
  // First, before any that says more than was meant, or knows the words as gone only. Last what is here, or words
  // that stand on something not put by yet would wait for it, and nobody would hear of them.
  return before([taking(meant), ...came, ...beside, Y.encodeStateAsUpdate(doc)], field, dead);
}

/** A change that takes these away and does nothing else. */
function taking(all: Spans): Uint8Array {
  const bytes = [0];
  const put = (number: number) => { for (let rest = number; ; rest = Math.floor(rest / 128)) { bytes.push(rest > 127 ? (rest % 128) + 128 : rest); if (rest <= 127) return; } };
  const clients = [...all].filter(([, spans]) => spans.length);
  put(clients.length);
  for (const [client, spans] of clients) {
    put(client);
    put(spans.length);
    for (const { clock, len } of spans) { put(clock); put(len); }
  }
  return Uint8Array.from(bytes);
}

/** `unseen`: what nobody meant to throw out, whatever is said of it. */
function before(updates: Uint8Array[], field: string, unseen: Spans = new Map()): Uint8Array[] {
  const doc = new Y.Doc();
  const states: Uint8Array[] = [];
  // One change can do both, as when Enter moves half a paragraph into a new one.
  for (const update of updates) Y.applyUpdate(doc, written(update));
  // Written into what was cleared away so long ago that nobody has it any more. The words are all there is left.
  const { named, came } = said(updates);
  const meant = (client: number) => without(named.get(client) ?? [], unseen.get(client));
  const words = came.flatMap(({ id: { client, clock }, length, content }) => (content instanceof Y.ContentString && deadIn(doc, client, without([{ clock, len: length }], meant(client)), content) ? [content.str] : [])).join('');
  for (const update of updates.filter(takesAway)) {
    const work = () => Y.applyUpdate(doc, update);
    const stood = Y.encodeStateAsUpdate(doc);
    if (overruledBy(doc, [update], work).gone) states.push(stood);
  }
  if (words.trim()) {
    const paragraph = new Y.XmlElement('paragraph');
    paragraph.insert(0, [new Y.XmlText(words)]);
    doc.getXmlFragment(field).push([paragraph]);
    states.push(Y.encodeStateAsUpdate(doc));
  }
  doc.destroy();
  return states;
}
