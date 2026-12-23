// Two that write in one text apart, at random and thousands of times over.
// Whatever either of them wrote is in what comes of it, or beside it, unless
// `reconcile` says that it found no place for something.

import * as Y from 'yjs';

import { reconcile } from '../src/yjs.ts';
import { drop, joinUp, line, part, plain, swap, turn, words, write } from './hands.ts';

const dice = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const from = (...updates: Uint8Array[]) => { const doc = new Y.Doc(); for (const update of updates) Y.applyUpdate(doc, update); return doc; };
const wordsIn = (text: string) => new Set(text.match(/w\d+/gu) ?? []);

/** What is wrong with one such meeting, or null. */
export function meeting(seed: number): string | null {
  const random = dice(seed);
  const roll = (sides: number) => Math.floor(random() * sides);
  let count = 0;
  const word = () => `w${count += 1}`;
  const start = new Y.Doc();
  for (let lines = 1 + roll(3); lines > 0; lines -= 1) write(start, Array.from({ length: 1 + roll(6) }, word).join(' '));
  const state = Y.encodeStateAsUpdate(start);
  const said: string[] = [];
  const act = (doc: Y.Doc, who: string) => {
    const size = doc.getXmlFragment('default').length;
    const at = roll(size);
    const text = size ? plain(line(doc, at)) : '';
    const there = [...text.matchAll(/w\d+(?: +w\d+)?/gu)].map(([one]) => one);
    const how = random();
    const one = there[roll(there.length)];
    if (!size || how < 0.12) write(doc, ` ${word()} `);
    else if (how < 0.42 && one) swap(one, word(), at)(doc);
    else if (how < 0.72) { const cut = text.indexOf(' ', roll(text.length + 1)); line(doc, at).insert(cut < 0 ? text.length : cut, ` ${word()} `); }
    else if (how < 0.82 && one && text.indexOf(one) > 0) part(one, at)(doc);
    else if (how < 0.88) turn('heading', at)(doc);
    else if (how < 0.94 && at > 0) joinUp(at)(doc);
    else if (size > 1) drop(at)(doc);
    said.push(`${who}: ${words(doc)}  ${how.toFixed(2)}`);
  };
  const [here, there] = [from(state), from(state)];
  for (let steps = 1 + roll(4); steps > 0; steps -= 1) act(here, 'mine  ');
  for (let steps = 1 + roll(4); steps > 0; steps -= 1) act(there, 'theirs');
  // The server knows what a letter was that somebody took out, unless that was long ago.
  const forgets = roll(3) === 0;
  const [mine, theirs] = [Y.encodeStateAsUpdate(here), forgets ? Y.encodeStateAsUpdate(there) : Y.mergeUpdates([state, Y.encodeStateAsUpdate(there, Y.encodeStateVector(start))])];
  Y.applyUpdate(here, theirs);
  said.push(`both  : ${words(here)}`);
  const both = words(here);
  if (roll(4) === 0) act(here, 'since ');
  const came = Y.encodeStateAsUpdate(here, Y.encodeStateVector(there));
  const stands = roll(2) ? 'mine' : 'theirs';
  const met = reconcile(mine, theirs, came, stands);
  const after = from(theirs, came, ...(met.change ? [met.change] : []));
  const beside = met.wished ? words(from(met.wished)) : '';
  const [old, now, laid, my, their] = [wordsIn(words(start)), wordsIn(words(after)), wordsIn(beside), wordsIn(words(from(mine))), wordsIn(words(from(theirs)))];
  // What was taken out again once both were together is not lost.
  const times = (text: string, one: string) => text.match(new RegExp(`${one}(?!\\d)`, 'gu'))?.length ?? 0;
  const since = [...wordsIn(both)].filter((one) => times(words(here), one) < times(both, one));
  const lost = met.left ? [] : [...my, ...their].filter((one) => !now.has(one) && !laid.has(one) && !since.includes(one) && (!old.has(one) || (my.has(one) && their.has(one))));
  // Words that nobody wrote, or half of one.
  const known = new Set([old, my, their, wordsIn(words(here))].flatMap((all) => [...all]));
  const mixed = [words(after), beside].join('|').split(/[ |]+/u).filter((token) => token && ((token.match(/w\d+/gu) ?? []).join('') !== token || token.match(/w\d+/gu)!.some((one) => !known.has(one))));
  const again = reconcile(Y.encodeStateAsUpdate(after), Y.encodeStateAsUpdate(after), new Uint8Array([0, 0]), stands);
  if (!lost.length && !mixed.length && !again.change) return null;
  return [`${seed}: ${lost.length ? `lost ${lost.join()}` : mixed.length ? `mixed ${mixed.join()}` : 'not settled'}`, `start : ${words(start)}${forgets ? ' (forgotten)' : ''}`, ...said, `raw   : ${words(here)}`, `after : ${words(after)} (${stands})`, `beside: ${beside}`].join('\n');
}

if (import.meta.main) {
  const [first = 1, last = 20_000] = process.argv.slice(2).map(Number);
  let bad = 0;
  for (let seed = first; seed <= last; seed += 1) { const wrong = meeting(seed); if (wrong) { bad += 1; console.log(bad <= 8 ? `${wrong}\n` : wrong.split("\n", 1)[0]); } }
  console.log(`${bad} of ${last - first + 1}`);
  process.exit(bad ? 1 : 0);
}
