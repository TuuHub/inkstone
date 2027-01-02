// The second window: a post with a board in it, written in three ways, and then by several.

import type { ReactNode } from 'react';

import { Board } from './Board.tsx';
import { Header, Sidebar } from './Shell.tsx';
import { along, pop, settle, T, typed } from './lib.ts';
import { At, Avatar, Icon, PEOPLE, type Person } from './parts.tsx';
import { BLOCK, BOARD_K } from './world.ts';

/** Signs that stand there or not, and push the words aside as they come. */
function Signs({ p, wide, children }: { p: number; wide: number; children: ReactNode }) {
  return <i className="signs" style={{ maxWidth: `${p * wide}em`, opacity: p }}>{children}</i>;
}

const NEW = 'Add the photos from the hills';
const NAME = (who: Person) => ({ color: PEOPLE[who].colour });

/** Around the board: 1 while the film is inside it. */
export const insideBoard = (t: number): number => along(t, T.dive + 0.6, T.dive + 2.1) * (1 - along(t, T.rise - 0.1, T.rise + 1));

export function Second({ t }: { t: number }) {
  const inside = insideBoard(t);
  const around = 1 - inside;
  const md = along(t, T.markdown, T.markdown + 0.45, settle) * (1 - along(t, T.rich, T.rich + 0.45, settle));
  const raw = along(t, T.source, T.source + 0.45, settle) * (1 - along(t, T.rich, T.rich + 0.45, settle));
  const line = typed(NEW, t, T.typing.from, T.typing.to);
  const wren = along(t, T.friends + 1.9, T.friends + 2.5);
  const note = pop(t, T.friends + 2.5, 0.5, 0.75);
  const suggest = along(t, T.suggest, T.suggest + 0.5, settle);
  const accept = along(t, T.accept, T.accept + 0.45, settle);
  const card = pop(t, T.suggest + 0.3, 0.5, 0.75) * (1 - along(t, T.accept + 0.1, T.accept + 0.4));
  const link = pop(t, T.friends - 0.35, 0.45, 0.75) * (1 - along(t, T.friends + 1.5, T.friends + 1.9));
  const blink = Math.floor(t * 1.8) % 2 === 0;

  const task = (y: number, text: ReactNode, shown = 1) => (
    <At x={440} y={y} h={28} className="prose" style={{ gap: 0, opacity: shown }}>
      <span style={{ position: 'relative', display: 'inline-block', width: `${26 + raw * 24}px`, height: 28 }}>
        <span style={{ position: 'absolute', left: 0, top: 6, width: 16, height: 16, borderRadius: 4, boxShadow: 'inset 0 0 0 1.5px var(--ink-3)', opacity: 1 - raw }} />
        <span style={{ position: 'absolute', left: 0, top: 0, color: 'var(--ink-3)', opacity: raw }}>- [ ]</span>
      </span>
      {text}
    </At>
  );

  return (
    <div className="window" style={{ borderRadius: 14, overflow: 'visible', background: `color-mix(in oklab, var(--ground) ${around * 100}%, transparent)`, boxShadow: `0 50px 140px light-dark(rgb(0 0 0 / ${0.17 * around}), rgb(0 0 0 / ${0.7 * around}))` }}>
      <div className="edge" style={{ opacity: around, zIndex: 20 }} />
      <div style={{ opacity: around }}>
      <div className="sheet" style={{ left: 249, top: 9, width: 1022, height: 782, borderRadius: 12 }} />
      <Sidebar />
      <Header
        source={raw}
        people={(
          <>
            {(['moss', 'wren', 'claude'] as const).map((who, i) => {
              const p = pop(t, T.friends + i * 0.45, 0.45, 0.62);
              return p > 0 ? <At key={who} x={915 + i * 30} y={21} style={{ transform: `scale(${p})`, borderRadius: 14, boxShadow: '0 0 0 2px var(--page)' }}><Avatar who={who} size={24} /></At> : null;
            })}
          </>
        )}
        publish={<At x={1170} y={17} w={86} h={32} className="press">Publish</At>}
      />
      {/* A link for a friend, before they come. */}
      {link > 0.01 && (
        <div className="float" style={{ left: 816, top: 56, width: 228, height: 44, opacity: Math.min(1, link * 1.4), transform: `translateY(${(1 - link) * -10}px)` }}>
          <At x={14} y={12} style={{ font: 'var(--font-ui)', fontWeight: 550 }}><Icon name="check" />Invite link copied</At>
        </div>
      )}
      <h1 className="words title" style={{ left: 440, top: 78 }}>Sketching the idea</h1>
      <At x={440} y={126} className="chip"><Avatar who="ada" size={16} />Ada</At>

      <p className="words prose" style={{ left: 440, top: 174, width: 632 }}>
        A good idea starts
        {' '}
        <Signs p={md} wide={1.3}>**</Signs>
        <strong>
          <span style={{ display: 'inline-block', maxWidth: `${(1 - accept) * 4}em`, overflow: 'hidden', verticalAlign: 'bottom', textDecoration: suggest > 0 ? 'line-through' : 'none', textDecorationColor: 'var(--danger)', color: suggest > 0 ? 'var(--danger)' : 'inherit', opacity: 1 - accept }}>rough</span>
          <span style={{ display: 'inline-block', maxWidth: `${suggest * 12}em`, overflow: 'hidden', verticalAlign: 'bottom', whiteSpace: 'pre', background: `color-mix(in oklab, var(--added-soft) ${(1 - accept) * 100}%, transparent)`, color: accept > 0.5 ? 'var(--ink)' : 'var(--added)' }}>
            {accept < 0.5 ? ' ' : ''}
            a little rough
          </span>
        </strong>
        <Signs p={md} wide={1.3}>**</Signs>
        . Draw it first, then say it
        {' '}
        <Signs p={md} wide={0.7}>*</Signs>
        <em style={{ background: `color-mix(in oklab, #d76a12 ${wren * 16}%, transparent)`, boxShadow: `0 2px 0 color-mix(in oklab, #d76a12 ${wren * 80}%, transparent)` }}>in whatever way you think</em>
        <Signs p={md} wide={0.7}>*</Signs>
        . See
        {' '}
        <Signs p={md} wide={0.5}>[</Signs>
        <span style={{ textDecoration: 'underline', textDecorationColor: 'var(--line-2)', textUnderlineOffset: 5 }}>the plan</span>
        <Signs p={md} wide={0.5}>]</Signs>
        <Signs p={raw} wide={5}>(/p/plan)</Signs>
        .
      </p>

      <h2 className="words" style={{ left: 440, top: 252, font: '650 21px/30px var(--sans)', display: 'flex' }}>
        <span style={{ display: 'inline-block', width: raw * 38, overflow: 'hidden', color: 'var(--ink-3)', opacity: raw }}>##</span>
        What comes next
        <span style={{ position: 'absolute', left: -34, top: 0, color: 'var(--ink-3)', fontWeight: 420, fontSize: 16, opacity: md * (1 - raw) }}>##</span>
      </h2>
      {task(292, 'Share the draft with Moss')}
      {task(324, 'Publish on Friday')}
      {t > T.typing.from - 0.3 && task(356, (
        <span>
          {line}
          {t < T.typing.to + 0.4 && <span className="caret" style={{ opacity: t < T.typing.to ? 1 : Number(blink) }} />}
        </span>
      ), along(t, T.typing.from - 0.3, T.typing.from))}
      {t > T.typing.from - 0.2 && t < T.typing.to + 1.2 && (
        <At x={440 + 26 + line.length * 7.65} y={337} h={18} style={{ padding: '0 6px', borderRadius: '5px 5px 5px 0', background: PEOPLE.moss.colour, color: '#fff', font: '600 11px/18px var(--sans)', opacity: along(t, T.typing.from - 0.2, T.typing.from) * (1 - along(t, T.typing.to + 0.8, T.typing.to + 1.2)) }}>Moss</At>
      )}

      {note > 0 && (
        <div className="float" style={{ left: 1092, top: 168, width: 164, height: 70, opacity: Math.min(1, note * 1.4), transform: `scale(${0.85 + note * 0.15})`, transformOrigin: '0 20%' }}>
          <At x={12} y={10} style={{ font: '600 12px/20px var(--sans)', ...NAME('wren') }}><Avatar who="wren" size={18} />Wren</At>
          <At x={12} y={36} style={{ font: 'var(--font-ui)' }}>Love this line.</At>
        </div>
      )}
      {card > 0.01 && (
        <div className="float" style={{ left: 1092, top: 250, width: 164, height: 112, opacity: Math.min(1, card * 1.4), transform: `scale(${0.85 + card * 0.15})`, transformOrigin: '0 20%' }}>
          <At x={12} y={10} style={{ font: '600 12px/20px var(--sans)', ...NAME('claude') }}><Avatar who="claude" size={18} />Claude</At>
          <At x={12} y={36} style={{ font: 'var(--font-ui)', color: 'var(--ink-2)' }}>A gentler opening?</At>
          <At x={12} y={68} w={78} className="press solid" style={{ height: 30, transform: `scale(${1 - along(t, T.accept - 0.08, T.accept) * (1 - along(t, T.accept, T.accept + 0.2)) * 0.08})` }}><Icon name="check" small />Accept</At>
          <At x={98} y={68} w={54} className="press" style={{ height: 30, background: 'var(--hover)' }}><Icon name="close" small /></At>
        </div>
      )}

      </div>

      {/* The board, as its post holds it. From inside it is all there is, a card lit on the dark. */}
      <div style={{ position: 'absolute', left: BLOCK.x, top: BLOCK.y, width: BLOCK.w, height: BLOCK.h, borderRadius: 10, overflow: 'hidden', boxShadow: `0 0 0 1px color-mix(in oklab, var(--line-2) ${around * 100}%, light-dark(rgb(0 0 0 / 0.1), rgb(255 255 255 / 0.22))), 0 ${24 * inside}px ${70 * inside}px light-dark(rgb(0 0 0 / ${0.16 * inside}), rgb(0 0 0 / ${0.7 * inside}))`, opacity: 1 - raw * 0.75 }}>
        <div style={{ position: 'absolute', transform: `scale(${BOARD_K})`, transformOrigin: '0 0' }}><Board t={t} chrome={inside} /></div>
      </div>
    </div>
  );
}
