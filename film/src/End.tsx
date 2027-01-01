// The end: all of it becomes one drop of ink. The drop opens in water as the app's own
// does, the inkstone comes up out of it, water runs in, a second drop falls into the
// well, and beside it the name is written as ink takes to paper.

import { Inkstone, Wash } from './shaders.tsx';
import { along, glide, mix, pop, settle, soft, T } from './lib.ts';

/** Where the name stands once the stone has made room. */
const LEFT = 1130;

function Name({ t }: { t: number }) {
  const written = along(t, T.word, T.word + 1.6, soft);
  /** The ink creeps outwards at first and then lies still. */
  const wet = 1 - along(t, T.word + 0.2, T.word + 2.1, settle);
  if (written <= 0) return null;
  return (
    <svg width="1920" height="1080" style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <filter id="torn" filterUnits="userSpaceOnUse" x="900" y="150" width="1000" height="500">
          <feTurbulence type="fractalNoise" baseFrequency="0.014 0.018" numOctaves="4" seed="8" result="paper" />
          <feDisplacementMap in="SourceGraphic" in2="paper" scale="150" xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id="bleeds" filterUnits="userSpaceOnUse" x="900" y="150" width="1000" height="500">
          <feTurbulence type="fractalNoise" baseFrequency="0.045" numOctaves="3" seed="2" result="paper" />
          <feDisplacementMap in="SourceGraphic" in2="paper" scale={wet * 46} xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation={wet * 4} />
        </filter>
        <mask id="reached" maskUnits="userSpaceOnUse" x="0" y="0" width="1920" height="1080">
          <g filter="url(#torn)" fill="#fff">
            <rect x={LEFT - 260} y="270" width={Math.max(0, written * 1050)} height="260" />
          </g>
        </mask>
      </defs>
      <g mask={written < 1 ? 'url(#reached)' : undefined}>
        <text x={LEFT - 6} y="450" filter={wet > 0.002 ? 'url(#bleeds)' : undefined} style={{ font: '650 156px Inter Variable', letterSpacing: '-0.046em', fill: 'var(--say)' }}>Inkstone</text>
      </g>
    </svg>
  );
}

export function End({ t }: { t: number }) {
  /** The drop is let go so that it touches as the note is struck. */
  const inked = t - (T.ring - 0.55);
  if (inked < 0) return null;
  /** The water's own clock, which starts when the stone is there. */
  const clock = t - T.ring + 4;
  const there = along(t, T.ring + 0.35, T.ring + 1.35, soft);
  const aside = along(t, T.word - 0.55, T.word + 0.75, glide);
  const x = mix(960, 590, aside);
  const reach = mix(470, 400, aside) * mix(1.16, 1, along(t, T.ring + 0.35, T.ring + 1.9, settle)) * mix(1, 1.025, along(t, T.word + 1, T.length));
  /** What is left of the first drop goes on turning behind the stone. */
  const wash = mix(1, 0.2, along(t, T.ring + 0.7, T.ring + 2.2, soft));
  const line = along(t, T.line, T.line + 1, settle);
  const address = pop(t, T.address, 0.6, 0.7);
  /** The light crosses the gold once as the stone comes, and once with the address. */
  const across = t < T.address - 0.4 ? along(t, T.ring + 0.9, T.ring + 2.9, soft) : along(t, T.address - 0.4, T.address + 2, soft);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Wash time={inked} seed={11.4} style={{ left: x - 960, top: 0, transform: 'scale(1.75)', opacity: wash }} />
      {there > 0.001 && (
        <Inkstone
          time={clock}
          drop={4 + 0.75}
          x={x}
          y={540}
          reach={reach}
          level={1 - (1 - along(t, T.ring + 0.35, T.ring + 1.7)) ** 3}
          much={0.9 * along(t, T.ring + 1.6, T.ring + 4.6, soft)}
          rain={0.75 * along(t, T.ring + 2, T.ring + 3)}
          stir={[mix(-2, 2, across), 0.15, 0.45]}
          taps={[[-0.35, 0.2, T.ripples[0]! - T.ring + 4], [0.4, -0.3, T.ripples[1]! - T.ring + 4]]}
          style={{ opacity: there, filter: there < 1 ? `blur(${(1 - there) * 14}px)` : undefined }}
        />
      )}
      <Name t={t} />
      <div className="say" style={{ left: LEFT, textAlign: 'left', top: 500, fontSize: 56, lineHeight: '72px', fontWeight: 430, letterSpacing: '-0.028em', color: 'var(--say-2)', opacity: line, transform: `translateY(${(1 - line) * 20}px)` }}>Your next editor.</div>
      <div style={{ position: 'absolute', left: LEFT, top: 634, opacity: Math.min(1, address * 1.4), transform: `scale(${0.92 + address * 0.08})`, transformOrigin: '0 50%' }}>
        <div style={{ padding: '17px 32px', borderRadius: 40, background: 'var(--say)', color: 'var(--stage)', font: '550 24px/30px var(--sans)', letterSpacing: '-0.01em' }}>Try it at inkstone.tuuhub.com →</div>
      </div>
      <div className="eyebrow" style={{ position: 'absolute', left: LEFT, top: 742, fontSize: 15, opacity: along(t, T.address + 0.4, T.address + 1.2) }}>Open source · Your own server or Cloudflare</div>
    </div>
  );
}
