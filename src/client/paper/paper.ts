// The pages of a post. The server says it in Typst, and here it is laid out.

import { openTypst, type Laid, type Made, type Source } from '#typst/browser.ts';

const typst = openTypst('/parts', { worker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) });

/** The source of a post, as the server has it now. */
async function sourceOf(post: string, lang: string): Promise<Source> {
  const answer = await fetch(`/api/pages/${encodeURIComponent(post)}?lang=${encodeURIComponent(lang)}`);
  if (!answer.ok) throw new Error(String(answer.status));
  return answer.json() as Promise<Source>;
}

export const layOut = async (post: string, lang: string): Promise<Laid> => typst.lay(await sourceOf(post, lang));
export const drawPage = typst.draw;
export const makePdf = async (post: string, lang: string): Promise<Made> => typst.pdf(await sourceOf(post, lang));
