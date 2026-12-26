// A question about how to write something, for a model to answer. Any server
// that speaks the chat completions protocol will do.

import { codeIn, kindOf } from '../../../widgets/src/code.ts';
import { readBlock, writeBlock } from '../shared/blocks/file.ts';
import { promptFor } from '../shared/blocks/guide.ts';
import { widgetPrompt, type WidgetWish } from '../shared/text/widget-guide.ts';
import type { Config } from './config.ts';
import type { Texts } from './text.ts';

export const TIMEOUT = 60_000;
const LIMIT = 4_000;

/** What is said, and what can go into the text as it is. */
export type Part = { said: string } | { markdown: string; nodes: object[] };

const TASK = `You help somebody who is writing in this editor and does not know how to write something in it. Answer the question in one or two short sentences, in the language it is asked in. When there is something to put into the text, give it whole after that, as one fenced block marked "insert" holding exactly what belongs in the text and nothing else, made from what they are writing when that is given. A fence inside it takes fewer backticks than the one around it. Use only what is described below. Say so when there is no way to do what they want.`;

export interface Turn { role: 'system' | 'user' | 'assistant'; content: string }
export async function ask({ address, key, model }: NonNullable<Config['ask']>, messages: Turn[], timeout = TIMEOUT): Promise<string> {
  const response = await fetch(address, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model, messages }),
    signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}`);
  return ((await response.json()) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? '';
}

/** A block as somebody described it, as a file. What is wrong with the first try goes back once. */
export async function designBlock({ wish, file }: { wish: string; file?: string }, config: Config): Promise<string | null> {
  if (!config.ask) return null;
  const turns: Turn[] = [{ role: 'user', content: promptFor(config.origin, wish.slice(0, LIMIT), file?.slice(0, 100_000)) }];
  for (let left = 1; ; left -= 1) {
    const said = await ask(config.ask, turns, 3 * TIMEOUT);
    const read = readBlock(said);
    if (read?.block && !read.trouble.length) return writeBlock(read.block);
    if (!left) return null;
    turns.push({ role: 'assistant', content: said }, { role: 'user', content: read ? `This is wrong with it:\n${read.trouble.map(({ line, message }) => `${line ? `Line ${line}: ` : ''}${message}`).join('\n')}\n\nGive the whole file again.` : 'There is no block in this. Give the whole file, in one code block.' });
  }
}

/** A widget as somebody described it. `make` says what is wrong with one, and that goes back once. */
export async function designWidget<Made>({ wish, code, trouble, around }: WidgetWish, make: (code: string) => Promise<Made | { wrong: string }>, config: Config): Promise<Made | null> {
  if (!config.ask) return null;
  const turns: Turn[] = [{ role: 'user', content: widgetPrompt(config.origin, { wish: wish.slice(0, LIMIT), code: code?.slice(0, 200_000), trouble: trouble?.slice(0, LIMIT), around: around?.slice(0, LIMIT) }) }];
  for (let left = 1; ; left -= 1) {
    const said = await ask(config.ask, turns, 3 * TIMEOUT);
    const written = codeIn(said);
    const made = kindOf(written) ? await make(written) : { wrong: 'There is no code in this. Give all of it, in one code block.' };
    if (!(made && typeof made === 'object' && 'wrong' in made)) return made as Made;
    if (!left) return null;
    turns.push({ role: 'assistant', content: said }, { role: 'user', content: `${made.wrong}

Give all of it again.` });
  }
}

export async function answerQuestion({ question, around, problem, lang }: { question: string; around?: string; problem?: string; lang?: string }, notes: string, texts: Texts, config: Config): Promise<Part[] | null> {
  if (!config.ask) return null;
  const asked = [
    question.slice(0, LIMIT),
    around ? `They are writing here:\n${around.slice(0, LIMIT)}` : '',
    problem ? `The editor says about it: ${problem.slice(0, 500)}` : '',
    lang ? `The text is in: ${lang.slice(0, 20)}` : '',
  ].filter(Boolean).join('\n\n');
  const said = await ask(config.ask, [{ role: 'system', content: `${TASK}\n\n${notes}` }, { role: 'user', content: asked }]);
  return readParts(said, texts);
}

export function readParts(said: string, texts: Texts): Part[] {
  const parts: Part[] = [];
  let at = 0;
  const say = (text: string) => { if (text.trim()) parts.push({ said: text.trim() }); };
  for (const match of said.matchAll(/^(`{3,})insert[^\S\n]*\n([\s\S]*?)\n\1[^\S\n]*$/gmu)) {
    say(said.slice(at, match.index));
    at = match.index + match[0].length;
    const markdown = match[2]!;
    parts.push({ markdown, nodes: (texts.piece(markdown).toJSON() as { content?: object[] }).content ?? [] });
  }
  say(said.slice(at));
  return parts;
}
