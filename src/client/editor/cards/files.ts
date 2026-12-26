// Files from this device, dropped on the text, pasted into it or picked.

import { Extension } from '@tiptap/core';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import { endingOf, PAPERS, titleFrom } from '#core/shared/attachments.ts';
import { t } from '#core/shared/words.ts';
import { insertBlock } from '../blocks.ts';
import { isPicture, whyNot } from '../../sync/files.ts';

export interface FilesOptions {
  /** Each takes a file in and gives the attributes to show it by. */
  picture: (file: File) => Promise<{ src: string; w: number; h: number }>;
  film: (file: File) => Promise<{ src: string; poster: string; w: number | null; h: number | null }>;
  sound: (file: File) => Promise<{ src: string }>;
  paper: (file: File) => Promise<{ src: string; name: string; size: number }>;
  /** Code for the widget that is about to be there. */
  hand: (code: string) => void;
  onTrouble: (message: string) => void;
}

const kindOf = ({ name, type }: File) => (isPicture({ name, type }) ? 'image' : type.match(/^(video|audio)\//u)?.[1] ?? (PAPERS[endingOf(name)] && 'paper')) as 'image' | 'video' | 'audio' | 'paper' | undefined;
const isCode = ({ name, type }: File) => /\.(?:jsx|tsx|html?)$/iu.test(name) || type === 'text/html';
const known = (list: FileList | undefined | null) => [...(list ?? [])].filter((file) => kindOf(file) || isCode(file));
/** A drawing that does something is no picture. */
const codeOf = async (file: File) => {
  if (isCode(file)) return await file.text();
  if (file.type !== 'image/svg+xml') return null;
  const text = await file.text();
  // A saved board is a picture, whatever the words on it look like.
  if (text.includes('<!-- payload-type:application/vnd.excalidraw+json -->')) return null;
  return /<script\b|<animate|@keyframes|\son\w+=/iu.test(text) ? text : null;
};

/** Pictures that came together stand together. */
export async function insertFiles(view: EditorView, all: File[], { picture, film, sound, paper, hand, onTrouble }: FilesOptions): Promise<void> {
  const { schema } = view.state;
  const put = (name: string, attrs: object, said?: string) => {
    if (view.isDestroyed) return;
    const { tr } = view.state;
    insertBlock(schema.nodes[name]!.create(attrs, said ? schema.text(said) : null))({ tr, dispatch: () => undefined } as never);
    view.dispatch(tr);
  };
  const codes = await Promise.all(all.map(codeOf));
  const files = all.filter((_, index) => codes[index] === null);
  for (const code of codes) if (code) { hand(code); put('widget', {}); }
  const pictures = files.filter((file) => kindOf(file) === 'image');
  const tell = (file: File) => onTrouble(whyNot(file, t('This file')));
  const taken = (await Promise.all(pictures.map((file) => picture(file).catch(() => { tell(file); return null; })))).filter((one) => one !== null);
  if (taken.length > 1) put('gallery', { pictures: taken.map((one) => ({ ...one, alt: '' })), width: 'wide' });
  else if (taken[0]) put('figure', taken[0]);
  for (const file of files) {
    try {
      if (kindOf(file) === 'video') put('video', await film(file));
      if (kindOf(file) === 'audio') put('audio', await sound(file), titleFrom(file.name));
      if (kindOf(file) === 'paper') put('file', await paper(file), titleFrom(file.name));
    } catch {
      tell(file);
    }
  }
}

export const Files = Extension.create<FilesOptions>({
  name: 'files',
  addProseMirrorPlugins() {
    const { options } = this;
    return [
      new Plugin({
        props: {
          handlePaste(view, event) {
            const files = known(event.clipboardData?.files);
            // Word and Pages also put a picture of the text on the clipboard.
            const written = event.clipboardData?.getData('text/html').replace(/<img\b[^>]*>|<meta\b[^>]*>/giu, '').replace(/<[^>]+>/gu, '').trim();
            if (!files.length || written) return false;
            void insertFiles(view, files, options);
            return true;
          },
          handleDrop(view, event, _slice, moved) {
            if (moved) return false;
            const all = event.dataTransfer?.files;
            if (!all?.length) return false;
            // Left alone, the browser would open it in place of this page.
            event.preventDefault();
            const files = known(all);
            if (files.length < all.length) options.onTrouble(t('Unsupported format'));
            if (!files.length) return true;
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
            void insertFiles(view, files, options);
            return true;
          },
        },
      }),
    ];
  },
});
