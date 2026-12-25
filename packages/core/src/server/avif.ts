// Pictures as AVIF, which Bun writes only where the system does. One at a time and in
// the background: until one is there, readers get the WebP.

import type { Tools } from './avif-worker.ts';

/** The writer lets go of no room it once took, so it goes when there has been nothing to do for so long. */
const IDLE_MS = 20_000;

/** Files that go along with the server, as they are. */
const beside = async (file: Promise<unknown>): Promise<string> => new URL((await file as { default: string }).default, import.meta.url).href;

/** One at a time, please: whoever asks waits for the one before. */
export class AvifWriter {
  private worker: Worker | null = null;
  private tools: Promise<Tools> | null = null;
  private idle: ReturnType<typeof setTimeout> | undefined;

  /** A PNG that the server made, as AVIF. */
  async write(picture: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
    clearTimeout(this.idle);
    const tools = await (this.tools ??= (async () => ({
      png: await beside(import('./png.ts', { with: { type: 'file' } })),
      writer: await beside(import('@jsquash/avif/codec/enc/avif_enc.js', { with: { type: 'file' } })),
      engine: await beside(import('@jsquash/avif/codec/enc/avif_enc.wasm', { with: { type: 'file' } })),
    }))());
    const worker = this.worker ??= new Worker(await beside(import('./avif-worker.ts', { with: { type: 'file' } })));
    // A server that is told to stop does not wait for a picture.
    (worker as unknown as { unref(): void }).unref();
    try {
      return await new Promise((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<{ made: Uint8Array<ArrayBuffer> } | { trouble: string }>) => { if ('made' in data) resolve(data.made); else reject(new Error(data.trouble)); };
        worker.onerror = ({ message }) => reject(new Error(message));
        worker.postMessage({ tools, picture });
      });
    } catch (error) {
      // What is left of it after that is anybody's guess.
      this.end();
      throw error;
    } finally {
      this.idle = setTimeout(() => this.end(), IDLE_MS);
      this.idle.unref();
    }
  }

  private end(): void {
    this.worker?.terminate();
    this.worker = null;
  }
}
