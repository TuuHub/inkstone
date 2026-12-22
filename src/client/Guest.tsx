// What somebody sees who was given a link to a note.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { wordsIn } from '../shared/text/markdown.ts';
import { t } from '../shared/words.ts';
import { HostProvider } from './editor/host.ts';
import { placesOf } from './editor/remarks.ts';
import { Writing } from './editor/Writing.tsx';
import { GuestRoom, NOTE } from './guest.ts';
import { useWorld, WorldProvider, type World } from './library.tsx';
import { useLook, writeIn } from './look.ts';
import { Dock, DRAFT, Margin, useShown, useThreads, type Draft } from './Margin.tsx';
import { Logo } from './Marks.tsx';
import { lengthOf } from './parts.tsx';
import type { Post } from '../shared/model.ts';
import { ago, Button, NARROW, useLatest, useMedia } from './ui/ui.tsx';

export function GuestDoor({ of: key }: { of: string }) {
  const [world, setWorld] = React.useState<World | 'gone' | null>(null);
  React.useEffect(() => {
    GuestRoom.enter(key).then(async (found) => {
      if (found) await writeIn(found.sync.settings.font);
      setWorld(found ?? 'gone');
    }, () => setWorld('gone'));
  }, [key]);
  if (!world) return null;
  if (world === 'gone') return <Gone />;
  return <WorldProvider value={world}><HostProvider value={world.host}><Note /></HostProvider></WorldProvider>;
}

const Gone = () => <main className="login"><h1>{t('This link no longer works')}</h1></main>;

function Note() {
  const world = useWorld();
  const room = world.guest!;
  const note = React.useSyncExternalStore(room.subscribe, () => room.note);
  const settings = React.useSyncExternalStore(room.subscribe, () => room.settings);
  const gone = React.useSyncExternalStore(room.subscribe, () => room.gone);
  const speaks = React.useSyncExternalStore(room.subscribe, () => room.open);
  useLook(settings);
  const narrow = useMedia(NARROW);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const threads = useThreads(NOTE);
  const [active, setActive] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  /** Open while there is something in it, until somebody decides. */
  const [wanted, setWanted] = React.useState<boolean | null>(null);
  const shown = useShown(threads, draft);
  const beside = !narrow && speaks && (wanted ?? threads.length > 0);
  const title = note.title.trim() || t('Untitled');
  React.useEffect(() => { document.title = `${title} · ${settings.name}`; }, [title, settings.name]);

  const look = useLatest((id: string | null) => { setActive(id); if (id) setWanted(true); });
  const begin = useLatest((place: Draft) => { setActive(null); setDraft(place); setWanted(true); });
  const goTo = (id: string | null) => {
    setActive(id);
    const at = id && editor && placesOf(editor.view).get(id);
    if (!at || !scroller) return;
    const frame = scroller.getBoundingClientRect();
    const { top } = editor.view.coordsAtPos(at.from);
    if (top < frame.top + 48 || top > frame.top + frame.height * (narrow ? 0.45 : 0.85)) scroller.scrollBy({ top: top - frame.top - frame.height * (narrow ? 0.2 : 0.3), behavior: 'smooth' });
  };
  const undock = () => { setActive(null); setDraft(null); };
  const docked = narrow && (draft !== null || active !== null);
  const margin = { post: { id: NOTE } as Post, body: NOTE, editor, threads, active, onActive: goTo, draft, onDraft: setDraft };
  const words = editor ? wordsIn(editor.state.doc) : 0;

  if (gone) return <Gone />;
  return (
    <div className="guest">
      <header className="head">
        <Logo of={settings} />
        <span className="head-title">{settings.name}</span>
        <span className="head-space" />
        {room.own && <Button onClick={() => window.location.assign(`/p/${room.own}`)}>{t('Open in the editor')}</Button>}
        {speaks && (!narrow || threads.length > 0) && (
          <Button icon="comment" label={t('Comments@margin')} aria-pressed={beside || docked} onClick={() => { if (!narrow) setWanted(!beside); else if (docked) undock(); else goTo(threads[0]!.first.id); }}>{threads.length || undefined}</Button>
        )}
      </header>
      <div className="desk" data-side={beside ? 'margin' : 'none'}>
        <div ref={setScroller} className="scroll spread">
          <div className="page"><article className="column">
            <h1 className="title" lang={note.lang}>{title}</h1>
            <p className="meta"><span>{lengthOf(words, note.lang)}</span><span>{t('Edited {when}', { when: ago(note.updatedAt) })}</span></p>
            <Writing
              body={NOTE}
              doc={room.doc}
              lang={note.lang}
              editable={false}
              scroller={scroller}
              onEditor={setEditor}
              remarks={speaks ? { shown, active: draft ? DRAFT : active, onPick: look, onRemark: begin, onTaken: () => undefined } : undefined}
            />
          </article></div>
          {!narrow && speaks && <Margin {...margin} shown={beside} />}
        </div>
      </div>
      {docked && <Dock {...margin} onClose={undock} />}
    </div>
  );
}
