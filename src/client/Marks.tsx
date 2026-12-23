// Whose is whose: the site's mark, and the marks of the AIs that work on it.

import * as React from 'react';

import { lookOf } from '#core/shared/face/address.ts';
import { isPerson } from '#core/shared/model.ts';
import { makerOf } from '#core/shared/outside.ts';
import { Portrait } from './face/FacePicker.tsx';
import { useSettings, useWorld } from './library.tsx';
import { Ring } from './signs.tsx';

/** The site's own mark, or Inkstone's. */
export function Logo({ of: { logo: src, logoInk }, size = 20 }: { of: { logo: string; logoInk: boolean }; size?: number }) {
  const [bad, setBad] = React.useState('');
  if (src && logoInk) return <i className="logo logo-ink" style={{ width: size, height: size, maskImage: `url(${JSON.stringify(src)})` }} aria-hidden="true" />;
  return src && src !== bad
    ? <img className="logo" src={src} width={size} height={size} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} />
    : <Ring size={size} />;
}

/** A maker's mark, or a first letter where it has none. */
export function Mark({ provider, name }: { provider: string; name: string }) {
  const [missing, setMissing] = React.useState(false);
  return missing || !provider
    ? <span className="mark mark-letter" aria-hidden="true">{name.charAt(0)}</span>
    : <span className="mark" aria-hidden="true"><i style={{ maskImage: `url("/api/mark/${encodeURIComponent(provider)}")` }} /><img src={`/api/mark/${encodeURIComponent(provider)}`} alt="" onError={() => setMissing(true)} /></span>;
}

/** An agent goes by its maker's mark, which its name usually tells. A guest can say any name, so theirs stays a letter. */
export const AgentMark = ({ name, guest = false }: { name: string; guest?: boolean }) => <Mark key={name} provider={guest ? '' : makerOf(name)} name={name} />;

/** Whoever did something: a person's face, an agent's mark. */
export function ByMark({ by, guest, size = 16 }: { by: string; guest?: string; size?: number }) {
  const world = useWorld();
  const settings = useSettings();
  if (guest !== undefined || !isPerson(by)) return <AgentMark name={guest ?? by} guest={guest !== undefined} />;
  // A guest is told what the site is called, not who its people are.
  if (world.guest) return <Logo of={settings} size={size} />;
  return <Portrait look={world.library.faces?.[by] ?? lookOf(by)} size={size} />;
}
