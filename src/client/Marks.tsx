// Whose is whose: the site's mark, and the marks of the AIs that work on it.

import * as React from 'react';

import { makerOf } from '../shared/outside.ts';

/** The site's own mark, or Inkstone's: a round stone, its pool at the top. */
export function Logo({ of: { logo: src, logoInk }, size = 20 }: { of: { logo: string; logoInk: boolean }; size?: number }) {
  const [bad, setBad] = React.useState('');
  if (src && logoInk) return <i className="logo logo-ink" style={{ width: size, height: size, maskImage: `url(${JSON.stringify(src)})` }} aria-hidden="true" />;
  return src && src !== bad
    ? <img className="logo" src={src} width={size} height={size} alt="" referrerPolicy="no-referrer" onError={() => setBad(src)} />
    : <svg className="logo" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d="M16 1a15 15 0 1 0 0 30 15 15 0 0 0 0-30ZM5.15 16.3a10.85 10.85 0 1 1 21.7 0 12.4 12.4 0 0 0-21.7 0Z" /></svg>;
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
