// A cover does not say how large it is, so it is asked while the site is built:
// the page then keeps the room for all of it.
import { readFile } from 'node:fs/promises';
import { imageMetadata, inferRemoteSize } from 'astro/assets/utils';

/** How wide it is for its height. Undefined when nobody can tell. */
export async function shapeOf(src: string): Promise<number | undefined> {
  try {
    const { width, height } = /^https?:/u.test(src) ? await inferRemoteSize(src) : await imageMetadata(await readFile(`public${src}`), src);
    return width && height ? width / height : undefined;
  } catch {
    return undefined;
  }
}
