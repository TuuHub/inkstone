// A question about how to write something, for a model to answer, and blocks
// and widgets for it to make.

import { say, type Turn } from '../../../models/src/ask.ts';
import type { Model } from '../../../models/src/makers.ts';
import { codeIn, kindOf } from '../../../widgets/src/code.ts';
import { readBlock, writeBlock } from '../shared/blocks/file.ts';
import { promptFor } from '../shared/blocks/guide.ts';
import { widgetPrompt, type WidgetWish } from '../shared/text/widget-guide.ts';
import type { Texts } from './text.ts';

/** Longer than an answer to a question takes. */
const PATIENCE = 180_000;
const LIMIT = 4_000;

/** Whom to ask, if there is anybody, and where this is. */
export interface Asks { origin: string; ask: Model | null }

/** What is said, and what can go into the text as it is. */
export type Part = { said: string } | { markdown: string; nodes: object[] };

const TASK = `You help somebody who is writing in this editor and does not know how to write something in it. Answer the question in one or two short sentences, in the language it is asked in. When there is something to put into the text, give it whole after that, as one fenced block marked "insert" holding exactly what belongs in the text and nothing else, made from what they are writing when that is given. A fence inside it takes fewer backticks than the one around it. Use only what is described below. Say so when there is no way to do what they want.`;

/** A block as somebody described it, as a file. What is wrong with the first try goes back once. */
export async function designBlock({ wish, file }: { wish: string; file?: string }, { origin, ask }: Asks): Promise<string | null> {
  if (!ask) return null;
  const messages: Turn[] = [{ role: 'user', content: promptFor(origin, wish.slice(0, LIMIT), file?.slice(0, 100_000)) }];
  for (let left = 1; ; left -= 1) {
    const said = await say(ask, { messages, timeout: PATIENCE });
    const read = readBlock(said);
    if (read?.block && !read.trouble.length) return writeBlock(read.block);
    if (!left) return null;
    messages.push({ role: 'assistant', content: said }, { role: 'user', content: read ? `This is wrong with it:\n${read.trouble.map(({ line, message }) => `${line ? `Line ${line}: ` : ''}${message}`).join('\n')}\n\nGive the whole file again.` : 'There is no block in this. Give the whole file, in one code block.' });
  }
}

/** A widget as somebody described it. `make` says what is wrong with one, and that goes back once. */
export async function designWidget<Made>({ wish, code, trouble, around }: WidgetWish, make: (code: string) => Promise<Made | { wrong: string }>, { origin, ask }: Asks): Promise<Made | null> {
  if (!ask) return null;
  const messages: Turn[] = [{ role: 'user', content: widgetPrompt(origin, { wish: wish.slice(0, LIMIT), code: code?.slice(0, 200_000), trouble: trouble?.slice(0, LIMIT), around: around?.slice(0, LIMIT) }) }];
  for (let left = 1; ; left -= 1) {
    const said = await say(ask, { messages, timeout: PATIENCE });
    const written = codeIn(said);
    const made = kindOf(written) ? await make(written) : { wrong: 'There is no code in this. Give all of it, in one code block.' };
    if (!(made && typeof made === 'object' && 'wrong' in made)) return made as Made;
    if (!left) return null;
    messages.push({ role: 'assistant', content: said }, { role: 'user', content: `${made.wrong}

Give all of it again.` });
  }
}

export async function answerQuestion({ question, around, problem, lang }: { question: string; around?: string; problem?: string; lang?: string }, notes: string, texts: Texts, { ask }: Asks): Promise<Part[] | null> {
  if (!ask) return null;
  const asked = [
    question.slice(0, LIMIT),
    around ? `They are writing here:\n${around.slice(0, LIMIT)}` : '',
    problem ? `The editor says about it: ${problem.slice(0, 500)}` : '',
    lang ? `The text is in: ${lang.slice(0, 20)}` : '',
  ].filter(Boolean).join('\n\n');
  const said = await say(ask, { instructions: `${TASK}\n\n${notes}`, messages: [{ role: 'user', content: asked }] });
  return readParts(said, texts);
}

export function readParts(said: string, texts: Texts): Part[] {
  const parts: Part[] = [];
  let at = 0;
  const add = (text: string) => { if (text.trim()) parts.push({ said: text.trim() }); };
  for (const match of said.matchAll(/^(`{3,})insert[^\S\n]*\n([\s\S]*?)\n\1[^\S\n]*$/gmu)) {
    add(said.slice(at, match.index));
    at = match.index + match[0].length;
    const markdown = match[2]!;
    parts.push({ markdown, nodes: (texts.piece(markdown).toJSON() as { content?: object[] }).content ?? [] });
  }
  add(said.slice(at));
  return parts;
}
