// A page of the manual with a caret in it: the same editor as for a post, with
// nothing behind it but this browser.

import { QueryClientProvider } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import { DOMParser as Reader } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import * as React from 'react';

import { NEW_SETTINGS } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { answers } from './answers.ts';
import { keeper, takenUp } from './desk-kept.ts';
import { toldIn, type Doc } from './docs.ts';
import type { Spot } from './Docs.tsx';
import { Writing } from './editor/Writing.tsx';
import { makeReader, WorldProvider, type World } from './library.tsx';
import { Area } from './parts.tsx';
import type { Sync } from './sync/sync.ts';
import { say, useLatest } from './ui/ui.tsx';

export { fetchGrammars } from './editor/Code.tsx';

const NOTHING: never[] = [];
const reader = makeReader({ songSources: [], directives: {}, code: {}, previews: false });
/** A library with nothing in it, that tells nobody. */
const world = {
  ...reader,
  host: reader.hostOf([]),
  library: { origin: window.location.origin } as World['library'],
  sync: {
    subscribe: () => () => undefined, compose: () => () => undefined,
    blocks: NOTHING, spaces: NOTHING, posts: NOTHING, tags: NOTHING, releases: NOTHING, agents: NOTHING, settings: NEW_SETTINGS, status: 'offline', trouble: null, you: null,
  } as unknown as Sync,
  glimpses: null as never,
  others: null,
} satisfies World;

/** The text of a page as the editor holds it. Its title has a field of its own. */
function textOf({ html }: Doc): object {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  body.querySelector('h1')?.remove();
  for (const block of body.querySelectorAll('.node-codeBlock')) block.replaceWith(block.querySelector('pre')!);
  // There is nothing for keys in a text. Set apart they are still.
  for (const key of body.querySelectorAll('kbd')) { const code = document.createElement('code'); code.textContent = key.textContent; key.replaceWith(code); }
  // Its colours are the editor's to give.
  for (const code of body.querySelectorAll('pre > code')) code.replaceChildren(code.textContent!);
  return Reader.fromSchema(reader.schema).parse(body).toJSON() as object;
}

/** Where the first block begins that is on the screen. With the caret above it, the page would jump there at the first letter. */
function firstSeen(view: Editor['view'], scroller: HTMLElement | null): number {
  const top = scroller?.getBoundingClientRect().top ?? 0;
  const block = [...view.dom.children].find((one) => one.getBoundingClientRect().top >= top);
  return block ? view.posAtDOM(block, 0) : 0;
}

/**
 * `begun`: somebody just asked to write, `spot`: by pressing there. Otherwise the page was already theirs.
 * `onDrawn`: all of it is there, and from then on it is `drawn`, in the place of what was read. Until then nobody sees it.
 */
export function Desk({ id, original, spot, begun, drawn, onDrawn, scroller }: { id: string; original: Doc; spot?: Spot; begun: boolean; drawn: boolean; onDrawn: () => void; scroller: HTMLElement | null }) {
  const [{ doc, first, plain }] = React.useState(() => {
    const plain = { title: original.title, text: textOf(original) };
    const { doc, title } = takenUp(reader.schema, id, plain);
    return { doc, plain, first: title };
  });
  const [title, setTitle] = React.useState(first);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const titled = React.useRef<HTMLTextAreaElement>(null);

  // --- Kept as it is written ---
  const now = React.useRef(title);
  const [keeping] = React.useState(() => keeper(id, plain, () => say(t('This browser cannot save. Keep this page open'), { bad: true })));
  React.useEffect(() => {
    if (!editor) return undefined;
    const { last } = keeping.read(() => ({ title: now.current, text: editor.getJSON() }));
    editor.on('update', keeping.soon);
    window.addEventListener('pagehide', last);
    return () => { editor.off('update', keeping.soon); window.removeEventListener('pagehide', last); last(); };
  }, [editor, keeping]);
  const rename = (next: string) => {
    now.current = next;
    setTitle(next);
    keeping.soon();
  };

  const tell = useLatest(onDrawn);
  React.useEffect(() => {
    if (!editor) return undefined;
    // Its blocks of code come one step after the text.
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => tell()); });
    return () => cancelAnimationFrame(frame);
  }, [editor, tell]);

  // Before the first picture of it, so that the caret comes with it.
  React.useLayoutEffect(() => {
    if (!editor || !begun || !drawn) return;
    const { view, state } = editor;
    const at = spot ? view.posAtCoords({ left: spot.x, top: spot.y })?.pos : firstSeen(view, scroller);
    view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(at ?? 0))));
    // Where they pressed is on the screen already, and the page stays where it is.
    view.dom.focus({ preventScroll: true });
  }, [editor, begun, drawn, spot, scroller]);

  return (
    <QueryClientProvider client={answers}>
      <WorldProvider value={world}>
        <div className="doc-desk" data-drawn={drawn || undefined}>
          <Area ref={titled} className="title" label={t('Title')} placeholder={t('Title')} lang={toldIn} value={title} onChange={rename} onDown={() => editor?.commands.focus('start')} />
          <Writing bare body={`doc:${id}`} doc={doc} lang={toldIn} scroller={scroller} onTop={() => titled.current?.focus()} onEditor={setEditor} />
        </div>
      </WorldProvider>
    </QueryClientProvider>
  );
}
