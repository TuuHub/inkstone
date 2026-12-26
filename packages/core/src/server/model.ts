// Which model is asked, and how. The AI SDK knows what each maker wants to be
// asked in and what it answers. Whose it is and which one is chosen under
// settings, or comes from the environment. The keys stay in here.

import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { injectJsonInstructionIntoMessages } from '@ai-sdk/provider-utils';
import { AISDKError, APICallError, extractJsonMiddleware, extractReasoningMiddleware, generateText, Output, RetryError, wrapLanguageModel, type LanguageModelMiddleware, type ModelMessage } from 'ai';
import type { z } from 'zod';

import { MODEL_MAKERS, NEW_MODEL_CHOICE, readModelChoice, type ModelChoice, type ModelMaker, type ModelSettings, type ModelTrouble } from '../shared/models.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import type { Lock } from './lock.ts';
import { allModels } from './outside.ts';

export interface Model {
  maker: ModelMaker | 'server';
  /** Of `custom` what stands before `/chat/completions`, of `server` the whole of it. */
  address: string;
  key: string;
  model: string;
  /** Asked again each time: where a name leads may have changed since it was typed in. */
  mayAsk?: (address: string) => Promise<boolean>;
}
/** It leads into the server's own network. */
class Inside extends Error {}

/** `schema`: whether it can be held to the form of an answer. The others are told of it in words. */
const PLACES: Record<Exclude<ModelMaker, 'anthropic' | 'custom'>, { address: string; schema: boolean }> = {
  openai: { address: 'https://api.openai.com/v1', schema: true },
  google: { address: 'https://generativelanguage.googleapis.com/v1beta/openai', schema: true },
  deepseek: { address: 'https://api.deepseek.com/v1', schema: false },
  openrouter: { address: 'https://openrouter.ai/api/v1', schema: false },
};

/** An address somebody typed in could send the key on to anywhere. */
const stays = ((input, init) => fetch(input, { ...init, redirect: 'manual' })) as typeof fetch;

const inWords: LanguageModelMiddleware = {
  specificationVersion: 'v4',
  transformParams: ({ params }) => Promise.resolve(params.responseFormat?.type === 'json'
    ? { ...params, responseFormat: undefined, prompt: injectJsonInstructionIntoMessages({ messages: params.prompt, schema: params.responseFormat.schema }) }
    : params),
};
/** Also where a blank line is left before it of what was thought. */
const bare = (text: string) => text.trim().replace(/^```(?:json)?\s*/u, '').replace(/\s*```$/u, '');
/** Some say what they think as well, and put a fence around a form. */
const around = (isForm: boolean, schema: boolean) => [...(isForm && !schema ? [inWords] : []), ...(isForm ? [extractJsonMiddleware({ transform: bare })] : []), extractReasoningMiddleware({ tagName: 'think' })];

function speaker({ maker, address, key, model, mayAsk }: Model, isForm: boolean) {
  if (maker === 'anthropic') return wrapLanguageModel({ model: createAnthropic({ apiKey: key, fetch: stays })(model), middleware: around(isForm, true) });
  const place = maker === 'custom' || maker === 'server' ? { address, schema: false } : PLACES[maker];
  const made = createOpenAICompatible({
    name: maker, baseURL: place.address, ...(key ? { apiKey: key } : {}), supportsStructuredOutputs: place.schema,
    fetch: (async (input, init) => {
      if (mayAsk && !await mayAsk(address)) throw new Inside();
      // What the environment names is asked as it stands there.
      return stays(maker === 'server' ? address : input, init);
    }) as typeof fetch,
  })(model);
  return wrapLanguageModel({ model: made, middleware: around(isForm, place.schema) });
}

const TIMEOUT = 60_000;
export interface Wish { instructions?: string; messages: ModelMessage[]; timeout?: number }
const asked = (model: Model, isForm: boolean, { instructions, messages, timeout = TIMEOUT }: Wish) => ({ model: speaker(model, isForm), instructions, messages, abortSignal: AbortSignal.timeout(timeout) });

/** What it says to that. */
export const say = async (model: Model, wish: Wish): Promise<string> => (await generateText(asked(model, false, wish))).text;
/** The same in a form that is asked for. It throws where the answer has another one. */
export const fill = async <Form>(model: Model, wish: Wish, schema: z.ZodType<Form>): Promise<Form> =>
  (await generateText({ ...asked(model, true, wish), output: Output.object({ schema }) })).output;

/** Why it did not answer, without the key in it. */
export function troubleFrom(error: unknown, key = ''): ModelTrouble {
  if (RetryError.isInstance(error)) return troubleFrom(error.lastError, key);
  if (error instanceof Inside) return { kind: 'inside' };
  const words = error instanceof Error ? error.message.replace(/\s+/gu, ' ').trim() : '';
  const said = (key ? words.replaceAll(key, '…') : words).slice(0, 300);
  if (!APICallError.isInstance(error)) return error instanceof Error && error.name === 'TimeoutError' ? { kind: 'unreachable' } : { kind: 'other', ...(said ? { said } : {}) };
  const { statusCode: status } = error;
  if (status === undefined) return { kind: 'unreachable' };
  const about = said ? { said } : {};
  if (status === 401 || status === 403 || /api[ _]key not valid/iu.test(said)) return { kind: 'key', ...about };
  if (status === 402 || status === 429) return { kind: 'busy', ...about };
  return { kind: status === 404 ? 'missing' : 'other', ...about };
}

/** What goes into the log: an error of a model holds all that it was sent. */
export const forLog = (error: unknown): unknown => (AISDKError.isInstance(error) ? `${error.name}: ${JSON.stringify(troubleFrom(error))}` : error);

export class Models {
  constructor(private db: Database, private config: Config, private lock?: Lock) {}

  get choice(): ModelChoice {
    const row = this.db.query<{ choice: string }, []>('SELECT choice FROM model').get();
    const kept = row ? JSON.parse(row.choice) as Partial<ModelChoice> : {};
    return { ...NEW_MODEL_CHOICE, ...kept, models: { ...NEW_MODEL_CHOICE.models, ...kept.models } };
  }

  /** Where nothing lies outside the database to lock it with, it lies there as the one for speech does. */
  private key(maker: ModelMaker): string {
    const kept = this.db.query<{ key: string; locked: number }, [string]>('SELECT key, locked FROM model_keys WHERE maker = ?').get(maker);
    return (kept?.locked ? this.lock?.open(kept.key) : kept?.key) ?? '';
  }

  private get chosen(): Model | null {
    const { maker, models, address } = this.choice;
    const [key, model] = [this.key(maker), models[maker]];
    return model && (maker === 'custom' ? address : key) ? { maker, address, key, model, ...(maker === 'custom' ? { mayAsk: this.config.mayAsk } : {}) } : null;
  }

  /** The one to ask. What was chosen in the app goes before what the server was given. */
  get now(): Model | null { return this.chosen ?? (this.config.ask && { maker: 'server', ...this.config.ask }); }

  async settings(): Promise<ModelSettings> {
    const { choice, chosen, now } = this;
    const known = choice.maker === 'custom' ? [] : await allModels().catch(() => []);
    return {
      choice,
      keys: Object.fromEntries(MODEL_MAKERS.map((maker) => [maker, Boolean(this.key(maker))])) as Record<ModelMaker, boolean>,
      models: known.filter(({ provider, writes }) => provider === choice.maker && writes).map(({ id, name }) => ({ id: id.slice(choice.maker.length + 1), name })),
      now: now && { from: chosen ? 'app' : 'server', model: now.model },
    };
  }

  /** Null when all of it was taken, or what was not. */
  async choose(input: Record<string, unknown>): Promise<string | null> {
    const read = readModelChoice(input);
    if ('bad' in read) return read.bad;
    const { address } = read.set;
    if (address && !await this.config.mayAsk(address)) return 'inside';
    const { choice } = this;
    this.db.transaction(() => {
      this.db.query('DELETE FROM model').run();
      this.db.query('INSERT INTO model (choice) VALUES (?)').run(JSON.stringify({ ...choice, ...read.set, models: { ...choice.models, ...read.set.models } }));
      // The key to one place is not sent on to another.
      if (address !== undefined && URL.parse(address)?.origin !== URL.parse(choice.address)?.origin) this.setKey('custom', '');
    })();
    return null;
  }

  setKey(maker: ModelMaker, key: string): void {
    if (key) this.db.query('INSERT OR REPLACE INTO model_keys (maker, key, locked) VALUES (?, ?, ?)').run(maker, this.lock?.seal(key) ?? key, this.lock ? 1 : 0);
    else this.db.query('DELETE FROM model_keys WHERE maker = ?').run(maker);
  }

  /** A word with it, to see whether it is there. Null when it is. */
  async test(): Promise<ModelTrouble | null> {
    const { now } = this;
    if (!now) return { kind: 'missing' };
    try { await say(now, { messages: [{ role: 'user', content: 'Answer with the word yes.' }], timeout: 30_000 }); return null; } catch (error) { return troubleFrom(error, now.key); }
  }
}
