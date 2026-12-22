// Whose is whose: the site's mark, and the marks of the AIs that work on it.

import * as React from 'react';

import { isPerson } from '../shared/model.ts';
import { makerOf } from '../shared/outside.ts';
import { Drawn } from './face/FacePicker.tsx';
import { Face } from './parts.tsx';
import { nameOf, useSettings, useWorld } from './library.tsx';

/** The site's own mark, or Inkstone's: a round stone, the ink gathered at its low end. */
export function Logo({ of: { logo: src, logoInk }, size = 20 }: { of: { logo: string; logoInk: boolean }; size?: number }) {
  const [bad, setBad] = React.useState('');
  if (src && logoInk) return <i className="logo logo-ink" style={{ width: size, height: size, maskImage: `url(${JSON.stringify(src)})` }} aria-hidden="true" />;
  return src && src !== bad
    ? <img className="logo" src={src} width={size} height={size} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} />
    : <svg className="logo" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="M16 2a14 14 0 1 0 0 28 14 14 0 0 0 0-28Zm1.2 1.9a9.6 9.6 0 1 1 0 19.2 9.6 9.6 0 0 1 0-19.2Z" /></svg>;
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

/** Whoever did something: a person's picture or drawn face, an agent's mark. */
export function ByMark({ by, guest, size = 16 }: { by: string; guest?: string; size?: number }) {
  const world = useWorld();
  const settings = useSettings();
  if (guest !== undefined || !isPerson(by)) return <AgentMark name={guest ?? by} guest={guest !== undefined} />;
  const name = nameOf(world, by);
  // A guest is told what the site is called, not who its people are.
  if (world.guest) return <Logo of={settings} size={size} />;
  const avatar = settings.authors.find((author) => author.name === name)?.avatar;
  const face = world.library.faces?.[by];
  return avatar || face === undefined ? <Face of={{ name, avatar: avatar ?? '' }} size={size} /> : <Drawn face={face} size={size} />;
}
