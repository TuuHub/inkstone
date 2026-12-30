import { expect, test } from 'bun:test';

import { policyFor, policyShowing } from '../../widgets/src/make.ts';

test('the page of a board is let to show the pictures of a site without https, and is no more open for it', () => {
  const shut = policyShowing({ pictures: ['http://a.example/media/'] }, "'self'");
  expect(shut).toContain('; img-src data: blob: https: http://a.example/media/; ');
  expect(shut.replace(' http://a.example/media/', '')).toBe(policyFor("'self'"));
});

test('a board is let to have the letters of its site, and nothing else of it', () => {
  const shut = policyShowing({ site: 'http://a.example' }, "'self'");
  expect(shut).toMatch(/; style-src [^;]* http:\/\/a\.example\/faces\/; font-src data: [^;]* http:\/\/a\.example\/assets\/; /u);
  expect(shut.replace(' http://a.example/faces/', '').replace(' http://a.example/assets/', '')).toBe(policyFor("'self'"));
});
