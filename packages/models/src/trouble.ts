// Why a model did not answer, in a word that can be told to somebody, and never with the key in it.

import { AISDKError, APICallError, RetryError } from 'ai';

/** The address leads somewhere it may not. */
export class Inside extends Error { override name = 'Inside'; }

/**
 * `key`: it is not a good one. `busy`: asked too often, or nothing is left to pay with. `missing`: there is no such model.
 * `unreachable`: no answer. `inside`: `mayAsk` said no. `other`: see `said`, which has the maker's own words.
 */
export interface ModelTrouble { kind: 'key' | 'busy' | 'missing' | 'unreachable' | 'inside' | 'other'; said?: string }

/** What they say went wrong, in one line. */
export const wordsOf = (said: unknown, key = ''): string | undefined => {
  const text = typeof said === 'string' ? said.replace(/\s+/gu, ' ').trim() : '';
  return (key ? text.replaceAll(key, '…') : text).slice(0, 300) || undefined;
};

/** Makers put it in one place, and those that only speak like them in others. */
function saidIn({ data, message, responseBody, statusCode }: APICallError): string {
  if (data !== undefined || statusCode === undefined) return message;
  try {
    const { error, message: said, detail } = JSON.parse(responseBody ?? '') as { error?: { message?: string } | string; message?: string; detail?: string };
    const words = typeof error === 'string' ? error : error?.message ?? said ?? detail;
    if (typeof words === 'string' && words) return words;
  } catch { /* It is no JSON, or none of these. */ }
  return `HTTP ${statusCode}`;
}

export function troubleFrom(error: unknown, key = ''): ModelTrouble {
  if (RetryError.isInstance(error)) return troubleFrom(error.lastError, key);
  if (error instanceof Inside || (error instanceof Error && error.cause instanceof Inside)) return { kind: 'inside' };
  const said = wordsOf(APICallError.isInstance(error) ? saidIn(error) : error instanceof Error ? error.message : '', key);
  const about = said ? { said } : {};
  if (!APICallError.isInstance(error)) return error instanceof Error && error.name === 'TimeoutError' ? { kind: 'unreachable' } : { kind: 'other', ...about };
  const { statusCode: status } = error;
  if (status === undefined) return { kind: 'unreachable' };
  if (status === 401 || status === 403 || /api[ _]key not valid|invalid.{0,20}(?:api.?key|token)/iu.test(said ?? '')) return { kind: 'key', ...about };
  if (status === 402 || status === 429) return { kind: 'busy', ...about };
  return { kind: status === 404 ? 'missing' : 'other', ...about };
}

/** For a log: an error of a model holds all that it was sent. */
export const forLog = (error: unknown): unknown => (AISDKError.isInstance(error) ? `${error.name}: ${JSON.stringify(troubleFrom(error))}` : error);
