// Every script, and every address somebody may open it at.

import { expect, test } from 'bun:test';

import { madeId } from '../src/client/plain.ts';
import { dirOf, slugify, SLUG } from '#core/shared/model.ts';

test('an address keeps the whole word, in whatever script', () => {
  const made: Record<string, string> = {
    'हिन्दी में लेख': 'हिन्दी-में-लेख',
    'น้ำใจ': 'น้ำใจ',
    'தமிழ்': 'தமிழ்',
    'مرحبا بالعالم': 'مرحبا-بالعالم',
    'Tiếng Việt': 'tiếng-việt',
    'İstanbul': 'istanbul',
    '砚台 与 墨': '砚台-与-墨',
    'Don’t panic: it’s 2.0': 'dont-panic-its-2-0',
    '🎉': '',
  };
  for (const [title, slug] of Object.entries(made)) {
    expect(slugify(title)).toBe(slug.normalize('NFKC').replaceAll('\u0e4d\u0e32', '\u0e33'));
    if (slug) expect(slugify(title)).toMatch(SLUG);
  }
  for (const bad of ['-a', 'a-', 'a--b', 'A', 'a b', 'a/b', '\u0301a']) expect(bad).not.toMatch(SLUG);
});

test('which way a language runs', () => {
  for (const lang of ['ar', 'he', 'fa-IR', 'ur', 'pa-Arab']) expect(dirOf(lang)).toBe('rtl');
  for (const lang of ['en', 'zh', 'art', 'ku', 'uz-Latn', 'ug-Latn']) expect(dirOf(lang)).toBe('ltr');
});

test('an id made without the browser is one like its own', () => {
  const made = new Set(Array.from({ length: 200 }, madeId));
  expect(made.size).toBe(200);
  for (const id of made) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
});
