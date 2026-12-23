// A whole text as one MP3: cut where a voice should rest, read a few pieces at a
// time, and put together again.

import { joinMp3, type Sound } from './sound.ts';
import { speak, type Reach } from './makers.ts';
import { pronounced, splitText } from './text.ts';
import { LINES, lineOf, VOICES, type Maker } from './voices.ts';

export interface ReadOptions extends Reach {
  /** Who reads. Without one, Gemini. */
  maker?: Maker;
  key?: string;
  /** One of `LINES`, such as `flash`, or a model by its own name. */
  model?: string;
  voice?: string;
  /** How to read, in words. */
  style?: string;
  /** Only for `custom`: what stands before `/audio/speech`. */
  address?: string;
  /** What is written, and what is said for it. */
  says?: readonly (readonly [string, string])[];
  /** Seconds of quiet between two pieces. */
  pause?: number;
  /** How many pieces are read at one time. Makers turn away whoever asks for all of it together. */
  atOnce?: number;
  /** Called with each piece once it is there, in whatever order they come. */
  onPart?: (part: { at: number; of: number; text: string } & Sound) => void;
}
export interface ReadPart { text: string; /** Seconds into the whole. */ from: number; to: number }

/** Reads out a text, whose paragraphs have an empty line between, or that comes as a list of them. The first piece that cannot be read stops all of it, with a `SpeechError`. */
export async function readAloud(text: string | readonly string[], options: ReadOptions = {}): Promise<Sound & { parts: ReadPart[] }> {
  const { maker = 'gemini', key = '', style, address, says = [], pause, atOnce = 3, onPart } = options;
  const model = options.model ?? LINES[maker][0]?.id ?? '';
  const voice = options.voice ?? VOICES[maker][0]?.id ?? '';
  const pieces = (typeof text === 'string' ? text.split(/\n[^\S\n]*\n/u) : text).flatMap((one) => splitText(one.trim())).filter(Boolean);
  if (!pieces.length) throw new TypeError('There is nothing to read');
  const sounds: Uint8Array[] = [];
  let next = 0;
  let stop = false;
  const work = async () => {
    while (next < pieces.length && !stop) {
      const at = next;
      next += 1;
      try {
        const sound = await speak({ maker, model: lineOf(maker, model)?.known ?? model, voice, text: pronounced(pieces[at]!, says), style, address }, key, options);
        sounds[at] = sound.mp3;
        onPart?.({ at, of: pieces.length, text: pieces[at]!, ...sound });
      } catch (error) {
        stop = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(atOnce, pieces.length)) }, work));
  const { mp3, seconds, times } = await joinMp3(sounds, { pause });
  return { mp3, seconds, parts: pieces.map((one, at) => ({ text: one, from: times[at]![0], to: times[at]![1] })) };
}
