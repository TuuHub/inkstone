// Asking one, for a few words or for a form that is filled in.

import { generateText, Output } from 'ai';
import type { z } from 'zod';

import { modelOf, type Model } from './makers.ts';

const TIMEOUT = 60_000;
export interface Turn { role: 'user' | 'assistant'; content: string }
export interface Wish { instructions?: string; messages: Turn[]; /** Milliseconds. */ timeout?: number }
const asked = (model: Model, isForm: boolean, { instructions, messages, timeout = TIMEOUT }: Wish) => ({ model: modelOf(model, isForm), instructions, messages, abortSignal: AbortSignal.timeout(timeout) });

/** What it says to that. */
export const say = async (model: Model, wish: Wish): Promise<string> => (await generateText(asked(model, false, wish))).text;
/** The same in a form that is asked for. It throws where the answer has another one. */
export const fill = async <Form>(model: Model, wish: Wish, schema: z.ZodType<Form>): Promise<Form> =>
  (await generateText({ ...asked(model, true, wish), output: Output.object({ schema }) })).output;
