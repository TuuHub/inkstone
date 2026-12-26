// Whose models can be asked, and where. The AI SDK knows what each maker wants
// to be asked in and what it answers. The key goes to them and to nobody else.

import { createAnthropic } from '@ai-sdk/anthropic';
import { createDeepSeek } from '@ai-sdk/deepseek';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { injectJsonInstructionIntoMessages } from '@ai-sdk/provider-utils';
import { extractJsonMiddleware, extractReasoningMiddleware, wrapLanguageModel, type LanguageModelMiddleware } from 'ai';

import type { ModelMaker } from './names.ts';
import { Inside } from './trouble.ts';

export interface Model {
  maker: ModelMaker;
  model: string;
  key?: string;
  /** Only of `custom`: what stands before `/chat/completions`. */
  address?: string;
  /** `address` is all of it, with nothing to be put behind. */
  whole?: boolean;
  /** Whether that address may be asked. Where people can type one in on your server, keep them out of your own network here. Asked again each time: where a name leads may have changed. */
  mayAsk?: (address: string) => boolean | Promise<boolean>;
}

/** Said here, or the AI SDK would take some of them from the environment, and the key would go there. */
const AT: Record<Exclude<ModelMaker, 'custom'>, string> = {
  openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1', google: 'https://generativelanguage.googleapis.com/v1beta', deepseek: 'https://api.deepseek.com', openrouter: 'https://openrouter.ai/api/v1',
};

/** Sent on, the key would go somewhere nobody said. */
export const stays = ((input, init) => fetch(input, { ...init, redirect: 'manual' })) as typeof fetch;

/** What stands before what is asked for, however much of the address somebody pasted. */
export const beforeOf = (address: string, path: string): string => {
  const typed = address.trim();
  // Looked for from the end: a pattern takes the square of the time for a long row of them with something after it.
  let end = typed.length;
  while (typed.endsWith('/', end)) end -= 1;
  const bare = typed.slice(0, end);
  return bare.endsWith(path) ? bare.slice(0, -path.length) : bare;
};

/** `fetch` for an address that was typed in. */
export const guarded = (address: string, mayAsk: Model['mayAsk'], whole = false): typeof fetch => (async (input, init) => {
  if (mayAsk && !await mayAsk(address)) throw new Inside();
  return stays(whole ? address : input, init);
}) as typeof fetch;

/** Nobody knows of these whether they can be held to a form, so they are told of it in words. */
const inWords: LanguageModelMiddleware = {
  specificationVersion: 'v4',
  transformParams: ({ params }) => Promise.resolve(params.responseFormat?.type === 'json'
    ? { ...params, responseFormat: undefined, prompt: injectJsonInstructionIntoMessages({ messages: params.prompt, schema: params.responseFormat.schema }) }
    : params),
};
/** OpenAI keeps what it was asked for 30 days, unless it is told not to. */
const unkept: LanguageModelMiddleware = {
  specificationVersion: 'v4',
  transformParams: ({ params }) => Promise.resolve({ ...params, providerOptions: { ...params.providerOptions, openai: { store: false, ...params.providerOptions?.openai } } }),
};
/** Some put a fence around a form, also where a blank line is left before it of what was thought. */
const bare = (text: string) => text.trim().replace(/^```(?:json)?\s*/u, '').replace(/\s*```$/u, '');

function askedOf({ maker, model, key = '', address = '', whole, mayAsk }: Model) {
  const given = { apiKey: key, fetch: stays, ...(maker === 'custom' ? {} : { baseURL: AT[maker] }) };
  switch (maker) {
    case 'openai': return createOpenAI(given)(model);
    case 'anthropic': return createAnthropic(given)(model);
    case 'google': return createGoogle(given)(model);
    case 'deepseek': return createDeepSeek(given)(model);
    default: return createOpenAICompatible({
      name: maker, ...(key ? { apiKey: key } : {}),
      ...(maker === 'custom' ? { baseURL: beforeOf(address, '/chat/completions'), fetch: guarded(address, mayAsk, whole) } : { baseURL: AT[maker], fetch: stays }),
    })(model);
  }
}

/** A model of the AI SDK, for whatever that can do. `isForm`: what it answers is to be JSON. */
export function modelOf(model: Model, isForm = false) {
  const isLoose = model.maker === 'custom' || model.maker === 'openrouter';
  return wrapLanguageModel({ model: askedOf(model), middleware: [
    ...(model.maker === 'openai' ? [unkept] : []),
    ...(isForm && isLoose ? [inWords] : []),
    ...(isForm ? [extractJsonMiddleware({ transform: bare })] : []),
    // Some say what they think as well.
    extractReasoningMiddleware({ tagName: 'think' }),
  ] });
}
