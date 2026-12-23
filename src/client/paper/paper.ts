// Whatever wants pages asks here. Typst is a program of its own, started when
// it is first needed and let go some time after the last.

import type { Typst } from '#core/server/sheets/typst.ts';
import type { Answer, Asked, Drawing, Drawn, Laid } from './worker.ts';

const IDLE_MS = 3 * 60_000;
let worker: Worker | null = null;
let idle = 0;
let count = 0;
const waiting = new Map<number, { then: (answer: Answer) => void; fail: (error: Error) => void }>();

function stop(why?: string): void {
  worker?.terminate();
  worker = null;
  for (const { fail } of waiting.values()) fail(new Error(why ?? 'stopped'));
  waiting.clear();
}

/** Sharp on a page that is seen large, and no larger. */
const LONGEST = 2000;
async function draw({ svg, number }: Drawing): Promise<Drawn> {
  const address = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    const [w, h] = [image.naturalWidth || 300, image.naturalHeight || 150];
    const by = LONGEST / Math.max(w, h);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * by));
    canvas.height = Math.max(1, Math.round(h * by));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { number, bitmap: await createImageBitmap(canvas) };
  } catch (error) {
    console.warn('svg', error);
    return { number, bitmap: null };
  } finally { URL.revokeObjectURL(address); }
}

type Without<T> = T extends unknown ? Omit<T, 'id'> : never;
function ask(what: Without<Asked>): Promise<Answer> {
  if (!worker) {
    const started = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker = started;
    worker.addEventListener('message', ({ data }: MessageEvent<Answer | Drawing>) => {
      if ('svg' in data) { void draw(data).then((drawn) => started.postMessage(drawn, drawn.bitmap ? [drawn.bitmap] : [])); return; }
      const one = waiting.get(data.id);
      waiting.delete(data.id);
      if ('failed' in data) one?.fail(new Error(data.failed)); else one?.then(data);
    });
    worker.addEventListener('error', (event) => stop(event.message));
  }
  window.clearTimeout(idle);
  idle = window.setTimeout(() => { if (!waiting.size) stop(); }, IDLE_MS);
  const id = ++count;
  return new Promise((then, fail) => { waiting.set(id, { then, fail }); worker!.postMessage({ id, ...what }); });
}

/** The source of a post, as the server has it now. */
async function sourceOf(post: string, lang: string): Promise<Typst> {
  const answer = await fetch(`/api/pages/${encodeURIComponent(post)}?lang=${encodeURIComponent(lang)}`);
  if (!answer.ok) throw new Error(String(answer.status));
  return answer.json() as Promise<Typst>;
}

export async function layOut(post: string, lang: string): Promise<Laid> {
  const said = await ask({ ask: 'lay', text: await sourceOf(post, lang) });
  return (said as { laid: Laid }).laid;
}
export const drawPage = async (page: number, scale: number): Promise<ImageBitmap | null> => (await ask({ ask: 'draw', page, scale }) as { drawn: ImageBitmap | null }).drawn;
export async function makePdf(post: string, lang: string): Promise<{ pdf: Uint8Array<ArrayBuffer>; lacks: string }> {
  return await ask({ ask: 'pdf', text: await sourceOf(post, lang) }) as unknown as { pdf: Uint8Array<ArrayBuffer>; lacks: string };
}
