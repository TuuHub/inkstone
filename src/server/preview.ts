// Asks the site how it will show one block of a text. What is sent is exactly
// what would be published, so the site can answer with the code it has.

import type { PieceAnswer } from '../shared/outside.ts';
import type { Config } from './config.ts';
import type { Texts } from './text.ts';

const TIMEOUT = 8_000;
const LIMIT = 4 * 1024 * 1024;

const isAddress = (value: unknown): value is string => {
  const url = typeof value === 'string' ? URL.parse(value) : null;
  return url?.protocol === 'https:' || url?.protocol === 'http:';
};

export function readAnswer(data: Record<string, unknown>): PieceAnswer | null {
  const problem = typeof data.problem === 'string' && data.problem ? { problem: data.problem.slice(0, 500) } : null;
  if (isAddress(data.frame)) return { frame: data.frame, ...(Number(data.height) > 0 ? { height: Number(data.height) } : {}), ...problem };
  if (typeof data.html === 'string' && data.html.trim()) return { html: data.html, ...problem };
  return problem;
}

/** Null when the site gives no answer that can be used. */
export async function previewPiece(node: object, lang: string, texts: Texts, config: Config): Promise<PieceAnswer | null> {
  if (!config.preview) return null;
  let html: string;
  try {
    html = texts.html(texts.schema.nodeFromJSON({ type: 'doc', content: [node] }));
  } catch {
    return null;
  }
  try {
    const response = await fetch(config.preview, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(config.siteToken ? { Authorization: `Bearer ${config.siteToken}` } : {}) },
      body: JSON.stringify({ html, lang }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    const text = response.ok ? await response.text() : '';
    return text && text.length < LIMIT ? readAnswer(JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
