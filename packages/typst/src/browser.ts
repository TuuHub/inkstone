// Whatever wants pages asks here. Typst is a program of its own, started when
// it is first needed and let go some time after the last.

import type { Answer, Asked, Drawing, Drawn, Home, Laid, Made } from './worker.ts';
import type { Source } from './write.ts';

export type { Laid, Made } from './worker.ts';
export type { Source } from './write.ts';

export interface Typst {
  /** Lays it out, and says how many pages that comes to and how large they are. */
  lay(source: Source): Promise<Laid>;
  /** One of the pages that were laid out last, the first being 0. `scale`: pixels to a point. */
  draw(page: number, scale?: number): Promise<ImageBitmap | null>;
  pdf(source: Source): Promise<Made>;
  /** Lets go of it. It starts again when it is asked. */
  close(): void;
}
export interface Options {
  /** Starts it, where it does not lie beside its letters. */
  worker?: () => Worker;
  /** How long it stays when nobody asks, in milliseconds. */
  idle?: number;
}

/** Sharp on a page that is seen large, and no larger. */
const LONGEST = 2000;
async function drawn({ svg, number }: Drawing): Promise<Drawn> {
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

/** `at`: the folder `npx @tuuhub/inkstone typst` filled, as the page has it. Nothing is fetched before something is asked. */
export function openTypst(at: string, { worker: start, idle = 3 * 60_000 }: Options = {}): Typst {
  let worker: Worker | null = null;
  let timer = 0;
  let count = 0;
  const waiting = new Map<number, { then: (answer: Answer) => void; fail: (error: Error) => void }>();
  const here = (address: string) => new URL(address, document.baseURI).href;

  function close(why = 'closed'): void {
    window.clearTimeout(timer);
    worker?.terminate();
    worker = null;
    for (const { fail } of waiting.values()) fail(new Error(why));
    waiting.clear();
  }

  function started(): Worker {
    const folder = here(at.replace(/\/?$/u, '/'));
    const one = start?.() ?? new Worker(`${folder}worker.js`, { type: 'module' });
    one.postMessage({ list: `${folder}letters.json` } satisfies Home);
    one.addEventListener('message', ({ data }: MessageEvent<Answer | Drawing>) => {
      if ('svg' in data) { void drawn(data).then((picture) => one.postMessage(picture, picture.bitmap ? [picture.bitmap] : [])); return; }
      const asked = waiting.get(data.id);
      waiting.delete(data.id);
      if ('failed' in data) asked?.fail(new Error(data.failed)); else asked?.then(data);
    });
    one.addEventListener('error', (event) => { if (one === worker) close(event.message || 'the worker did not start'); });
    return one;
  }

  function ask(what: Without<Asked>): Promise<Answer> {
    worker ??= started();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { if (!waiting.size) close(); }, idle);
    const id = ++count;
    return new Promise((then, fail) => { waiting.set(id, { then, fail }); worker!.postMessage({ id, ...what }); });
  }
  /** The worker has another address than the page, and pictures are named from here. */
  const seen = ({ main, pictures }: Source): Source => ({ main, pictures: Object.fromEntries(Object.entries(pictures).map(([name, address]) => [name, here(address)])) });

  return {
    lay: async (source) => (await ask({ ask: 'lay', text: seen(source) }) as { laid: Laid }).laid,
    draw: async (page, scale = 2) => (await ask({ ask: 'draw', page, scale }) as { drawn: ImageBitmap | null }).drawn,
    pdf: async (source) => { const { pdf, lacks } = await ask({ ask: 'pdf', text: seen(source) }) as Answer & Made; return { pdf, lacks }; },
    close: () => close(),
  };
}
