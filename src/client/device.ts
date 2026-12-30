// What somebody has in front of them, as far as a fault may lie in it: kinds and
// versions, and nothing that is theirs alone.

const AGENTS: [RegExp, string][] = [[/Edg(?:iOS|A)?\/(\d+)/u, 'Edge'], [/(?:Firefox|FxiOS)\/(\d+)/u, 'Firefox'], [/(?:Chrome|CriOS)\/(\d+)/u, 'Chrome'], [/Version\/([\d.]+).*Safari/u, 'Safari']];
const SYSTEMS: [RegExp, string][] = [[/iPhone OS ([\d_]+)/u, 'iPhone, iOS'], [/iPad; CPU OS ([\d_]+)/u, 'iPad, iPadOS'], [/Android ([\d.]+)/u, 'Android'], [/Mac OS/u, 'macOS'], [/Windows/u, 'Windows'], [/Linux/u, 'Linux']];
const agent = navigator.userAgent;
const matches = (query: string) => matchMedia(query).matches;
const named = (list: [RegExp, string][]) => list.map(([sign, name]) => { const found = sign.exec(agent); return found && [name, found[1]?.replaceAll('_', '.')].filter(Boolean).join(' '); }).find(Boolean);

/** An iPad says that it is a Mac, which has no screen to touch. Of a Mac and of Windows only Chrome tells the version, and only when it is asked. */
export async function deviceNow(): Promise<string> {
  const hints = await (navigator as { userAgentData?: { getHighEntropyValues(names: string[]): Promise<{ platform?: string; platformVersion?: string; model?: string }> } }).userAgentData?.getHighEntropyValues(['platformVersion', 'model']).catch(() => null);
  const system = hints?.platform ? [hints.platform, hints.platformVersion, hints.model].filter(Boolean).join(' ') : navigator.maxTouchPoints > 1 && /Macintosh/u.test(agent) ? 'iPad' : named(SYSTEMS);
  return [named(AGENTS), system, `${window.innerWidth}x${window.innerHeight} at ${Math.round(window.devicePixelRatio * 100) / 100}`, matches('(pointer: coarse)') ? 'touch' : 'pointer', matches('(display-mode: standalone)') && 'as an app', document.documentElement.lang].filter(Boolean).join(', ');
}
