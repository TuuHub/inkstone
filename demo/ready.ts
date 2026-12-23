// What stands in for services that cost money or want a key: readings made ahead
// (see speak.ts), and the demo's own pictures for whoever looks for one.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { App } from '#core/server/app.ts';
import type { Ready } from '#core/server/config.ts';
import { bodyId, inLang } from '#core/shared/model.ts';
import { partsOf } from '#core/shared/speech.ts';
import { pronounced } from '#speech/text.ts';
import { READINGS, SPEECH_HERE, TRIED } from './library.ts';
import { CREDITS } from './media/credits.ts';
import { SEEN } from './media/seen.ts';

export const SOUNDS = join(import.meta.dir, 'speech');
/** By voice and words: the file it lies in, and how long it is. */
export type Sounds = Record<string, { file: string; seconds: number }>;
const LIST = join(SOUNDS, 'sounds.json');
export const soundsHere = (): Sounds => (existsSync(LIST) ? JSON.parse(readFileSync(LIST, 'utf8')) as Sounds : {});
export const keyOf = (said: string, voice: string) => `${voice} ${said}`;

/** `address`: where a file of the demo is found, by its name. */
export function readyHere(address: (name: string) => string): Ready {
  const sounds = new Map(Object.entries(soundsHere()));
  return {
    read: (said, voice) => {
      const sound = sounds.get(keyOf(said, voice));
      return sound ? { mp3: readFileSync(join(SOUNDS, sound.file)), seconds: sound.seconds } : null;
    },
    // Asked for only once the demo is there, and has its files.
    get photos() {
      return Object.entries(SEEN).map(([name, { alt, words, color }]) => {
        const { by, url, size } = CREDITS[name]!;
        return { src: address(name), w: size![0], h: size![1], color, alt, by: { name: by, url }, words: `${words} ${alt}`.toLowerCase() };
      });
    },
  };
}

/** All that is to be read out in a demo that was filled. */
export function saidIn({ store, texts, speech }: App): { said: string; voice: string }[] {
  const { choice } = speech;
  const usual = SPEECH_HERE.voices.custom;
  const all = READINGS.flatMap(({ post: id, lang, voice = usual }) => {
    const post = store.get('post', id)!;
    return partsOf(texts.read(store.doc(bodyId(post, lang))), inLang(post, 'title', lang), choice.reads).map(({ source }) => ({ said: pronounced(source, choice.says), voice }));
  });
  return [...TRIED.map((said) => ({ said, voice: usual })), ...all];
}
