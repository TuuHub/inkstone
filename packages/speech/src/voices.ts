// Who can read a text out, in what voices, and for how much.

/** `custom` is any service that speaks the audio part of OpenAI's protocol. */
export type Maker = 'gemini' | 'openai' | 'custom';
export const MAKERS: readonly Maker[] = ['gemini', 'openai', 'custom'];

/** How a voice sounds, in one word. */
export type Tone = 'Bright' | 'Upbeat' | 'Informative' | 'Firm' | 'Excitable' | 'Youthful' | 'Breezy' | 'Easy-going' | 'Breathy' | 'Clear' | 'Smooth' | 'Gravelly' | 'Soft' | 'Even' | 'Mature' | 'Forward' | 'Friendly' | 'Casual' | 'Gentle' | 'Lively' | 'Knowledgeable' | 'Warm' | 'Natural' | 'Calm' | 'Low';
export interface Voice { id: string; tone: Tone }

/** The first few are shown first. */
const GEMINI: Voice[] = ([
  ['Achernar', 'Soft'], ['Sulafat', 'Warm'], ['Vindemiatrix', 'Gentle'], ['Kore', 'Firm'], ['Aoede', 'Breezy'], ['Enceladus', 'Breathy'],
  ['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Fenrir', 'Excitable'], ['Leda', 'Youthful'], ['Orus', 'Firm'], ['Callirrhoe', 'Easy-going'], ['Autonoe', 'Bright'],
  ['Iapetus', 'Clear'], ['Umbriel', 'Easy-going'], ['Algieba', 'Smooth'], ['Despina', 'Smooth'], ['Erinome', 'Clear'], ['Algenib', 'Gravelly'], ['Rasalgethi', 'Informative'], ['Laomedeia', 'Upbeat'],
  ['Alnilam', 'Firm'], ['Schedar', 'Even'], ['Gacrux', 'Mature'], ['Pulcherrima', 'Forward'], ['Achird', 'Friendly'], ['Zubenelgenubi', 'Casual'], ['Sadachbia', 'Lively'], ['Sadaltager', 'Knowledgeable'],
] as const).map(([id, tone]) => ({ id, tone }));
const OPENAI: Voice[] = ([
  ['marin', 'Natural'], ['cedar', 'Calm'], ['coral', 'Bright'], ['sage', 'Gentle'], ['ash', 'Low'], ['verse', 'Lively'], ['alloy', 'Even'], ['ballad', 'Warm'], ['echo', 'Clear'], ['shimmer', 'Soft'],
] as const).map(([id, tone]) => ({ id, tone }));

/** Models come and go every few months, so what is chosen is a line of them, and the newest of it reads. */
export interface Line { id: string; name: string; /** With its version as the first group. */ fits: RegExp; /** Until its maker was asked which there are. */ known: string }
export const LINES: Record<Maker, Line[]> = {
  gemini: [
    { id: 'flash', name: 'Gemini Flash TTS', fits: /^gemini-(\d+(?:\.\d+)?)-flash-tts$/u, known: 'gemini-3.8-flash-tts' },
    { id: 'flash-lite', name: 'Gemini Flash-Lite TTS', fits: /^gemini-(\d+(?:\.\d+)?)-flash-lite-tts$/u, known: 'gemini-3.8-flash-lite-tts' },
  ],
  openai: [
    { id: 'mini', name: 'GPT-Realtime mini', fits: /^gpt-realtime-(\d+(?:\.\d+)?)-mini$/u, known: 'gpt-realtime-2.1-mini' },
    { id: 'full', name: 'GPT-Realtime', fits: /^gpt-realtime-(\d+(?:\.\d+)?)$/u, known: 'gpt-realtime-2.1' },
  ],
  custom: [],
};
/** As numbers: 3.10 comes after 3.9. */
const versionOf = ({ fits }: Line, id: string): number[] | null => id.match(fits)?.[1]!.split('.').map(Number) ?? null;
const later = (a: number[], b: number[]) => a[0]! - b[0]! || (a[1] ?? 0) - (b[1] ?? 0);
/** Those of a line, the newest first. `there`: what its maker offers, or null while nobody has asked. */
export function newestOf(line: Line, there: readonly string[] | null): string[] {
  const own = (there ?? []).flatMap((id) => { const version = versionOf(line, id); return version ? [{ id, version }] : []; });
  return own.length ? own.sort((a, b) => later(b.version, a.version)).map(({ id }) => id) : [line.known];
}
export const lineOf = (maker: Maker, model: string): Line | undefined => LINES[maker].find(({ id }) => id === model);

export const VOICES: Record<Maker, Voice[]> = { gemini: GEMINI, openai: OPENAI, custom: [] };

/** Dollars for so many seconds as their makers ask for them, or null where nobody knows. Nobody can be asked: a newer model counts like the one before it. */
export function priceOf(maker: Maker, model: string, seconds: number, now = Date.now()): number | null {
  // Dollars a million pieces of sound, and pieces a second.
  if (maker === 'openai') return seconds * 20 * (model.includes('mini') ? 20 : 64) / 1e6;
  if (maker === 'gemini') return seconds * 25 * (model.includes('lite') ? 6 : 9) * (now < Date.UTC(2027, 0, 1) ? 1 : 2) / 1e6;
  return null;
}
