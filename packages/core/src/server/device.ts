/** What a browser says it runs on, in a few words: `Safari · iPhone`. */
export function deviceOf(agent: string | null): string {
  const said = agent ?? '';
  const pick = (names: [RegExp, string][]) => names.find(([pattern]) => pattern.test(said))?.[1] ?? '';
  // Every one of them also claims to be Safari, and most to be Chrome.
  const browser = pick([[/\bEdgA?\//u, 'Edge'], [/\bOPR\//u, 'Opera'], [/\bSamsungBrowser\//u, 'Samsung Internet'], [/\b(?:Firefox|FxiOS)\//u, 'Firefox'], [/\b(?:Chrome|CriOS|HeadlessChrome)\//u, 'Chrome'], [/\bSafari\//u, 'Safari']]);
  const system = pick([[/\biPhone\b/u, 'iPhone'], [/\biPad\b/u, 'iPad'], [/\bAndroid\b/u, 'Android'], [/\bMac OS X\b/u, 'Mac'], [/\bWindows\b/u, 'Windows'], [/\bCrOS\b/u, 'ChromeOS'], [/\bLinux\b/u, 'Linux']]);
  return [browser, system].filter(Boolean).join(' · ');
}
