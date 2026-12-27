// What flies, one show after the other, and what a word calls up. Each show has
// its own colours, its own small bits, its own large things and its own sound.

import { CONFETTI, DROP, PIXEL, SPARK, STAR } from './flight.ts';
import type { Drawn } from './pictures.ts';
import type { SoundName } from './sound.ts';

export interface Show {
  name: 'fireworks' | 'type' | 'coins' | 'sea' | 'ducks' | 'pixels' | 'fruit' | 'space' | 'new year';
  /** On a dark page they are a little lighter, and on a light one a little deeper. */
  colours: string[];
  bits: number;
  /** Fewer of them than the fireworks have. */
  less?: number;
  sound: SoundName;
  /** How loud its sound is over that of the blow. */
  loud: number;
  drawn?: Drawn[];
  emoji?: string[];
  /** So many large ones with each blow, and how large, in px. */
  many: number;
  size: [least: number, most: number];
  /** How much of the earth they feel. */
  pull?: number;
}

export const SHOWS: Show[] = [
  { name: 'fireworks', colours: ['#ff3158', '#ff8a1e', '#ffd230', '#1fe08f', '#22a9ff', '#a55cff', '#ff5fc4'], bits: SPARK, sound: 'crackle', loud: 0.5, many: 0, size: [0, 0] },
  { name: 'type', colours: ['#ff4d4f', '#2f7bff', '#ffb800', '#00c48c', '#8b46ff', '#ff6fb5'], bits: CONFETTI, less: 0.8, sound: 'click', loud: 0.6, many: 3, size: [15, 31] },
  { name: 'coins', colours: ['#ffc21a', '#ffdf6b', '#ff9500', '#ff3d5a', '#14c98b', '#3d9bff'], bits: SPARK, sound: 'coin', loud: 0.3, drawn: ['coin', 'coin', 'coin', 'coin', 'coin', 'coin'], emoji: ['💎'], many: 5, size: [11, 19] },
  { name: 'sea', colours: ['#42c9ff', '#36e0c8', '#8f8bff', '#ff8fd0', '#ffc46b', '#7fe3ff'], bits: DROP, less: 0.4, sound: 'bloop', loud: 0.6, emoji: ['🐠', '🐟', '🐡', '🐙', '🦀', '🐳'], many: 1, size: [15, 25] },
  { name: 'ducks', colours: ['#ffd21c', '#ffd21c', '#ffd21c', '#ff7fb6', '#4cc6ff', '#7be06a', '#b58bff'], bits: DROP, less: 0.55, sound: 'quack', loud: 0.32, many: 2, size: [17, 32] },
  { name: 'pixels', colours: ['#00e0c0', '#ff3fa4', '#ffe02e', '#15a8ff', '#a04bff', '#ff7a1f'], bits: PIXEL, less: 0.8, sound: 'blip', loud: 0.26, drawn: ['alien', 'ghost', 'heart', 'bolt'], many: 3, size: [14, 26] },
  { name: 'fruit', colours: ['#ff2f4f', '#ff8f1f', '#ffd52e', '#7bd63a', '#c13bd6', '#ff5f8a'], bits: DROP, less: 0.75, sound: 'splat', loud: 0.55, emoji: ['🍉', '🍓', '🍊', '🍋', '🥝', '🍒', '🍇', '🍑'], many: 3, size: [16, 28] },
  { name: 'space', colours: ['#7c5cff', '#22c8ff', '#ff5fd2', '#ffd83d', '#3fe6a0', '#ff8a4c'], bits: STAR, less: 0.7, sound: 'laser', loud: 0.28, emoji: ['🚀', '🛸', '🪐', '👽', '🌍', '🌙', '🛰️', '⭐'], many: 2, size: [16, 30], pull: 0.13 },
  { name: 'new year', colours: ['#ff2430', '#ff2430', '#e0001f', '#ffb81c', '#ffd75e', '#ff7a1a'], bits: CONFETTI, sound: 'cracker', loud: 0.5, emoji: ['🧧', '🏮', '🧨', '🐲', '🍊', '🥟'], many: 3, size: [16, 28] },
];

/** So many blows, and the next one begins. */
export const EACH = 25;

/** Each of them once before any comes again. The fireworks open it. */
export function programme(random: () => number = Math.random): Show[] {
  const [first, ...rest] = SHOWS;
  for (let n = rest.length - 1; n > 0; n--) { const other = Math.floor(random() * (n + 1)); [rest[n], rest[other]] = [rest[other]!, rest[n]!]; }
  return [first!, ...rest];
}

const CALLED: [words: string[], comes: string[]][] = [
  [['哈哈', '笑死', 'haha', 'lol'], ['😂', '🤣', '😆']],
  [['牛逼', '牛批', '厉害', 'awesome'], ['🐮', '🍺', '👍']],
  [['爱', '喜欢', 'love'], ['❤️', '💖', '💘', '😍']],
  [['钱', '发财', '红包', 'money'], ['🧧', '💰', '💵', '🤑']],
  [['猫', '喵', 'cat', 'meow'], ['🐱', '😺', '🐾', '🐈']],
  [['狗', '汪', 'dog', 'woof'], ['🐶', '🦴', '🐾', '🐕']],
  [['鸭', 'duck'], ['🦆', '🐥', '🐤']],
  [['生日', 'birthday'], ['🎂', '🎁', '🎈', '🥳']],
  [['雪', 'snow'], ['❄️', '⛄', '🌨️']],
  [['雨', 'rain'], ['🌧️', '☔', '💧']],
  [['火', 'fire'], ['🔥', '🚒', '🧯']],
  [['咖啡', 'coffee'], ['☕', '🥐', '🍩']],
  [['吃', '饿', '饭', 'hungry'], ['🍚', '🍜', '🥟', '🍗']],
  [['困', '睡', '晚安', 'sleep'], ['😴', '💤', '🌙', '🐑']],
  [['新年', '过年', 'new year'], ['🧨', '🧧', '🏮', '🎆']],
  [['加油', '冲', 'go go'], ['💪', '🚀', '🏁']],
  [['下班', '放假', 'holiday'], ['🏖️', '🍹', '🎉', '🏃']],
  [['bug'], ['🐛', '🪲', '🐞']],
];

/** What comes down for the word that was just finished. `typed`: the last letters, whichever way they came. */
export function calledUp(typed: string): string[] | null {
  const text = typed.toLowerCase();
  return CALLED.find(([words]) => words.some((word) => text.endsWith(word)))?.[1] ?? null;
}
