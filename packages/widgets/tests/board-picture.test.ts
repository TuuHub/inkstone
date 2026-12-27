import { expect, test } from 'bun:test';

import { policyFor, policyShowing } from '../src/make.ts';

test('the page of a board is let to show the pictures of a site without https, and is no more open for it', () => {
  const shut = policyShowing(['http://a.example/media/'], "'self'");
  expect(shut).toContain('; img-src data: blob: https: http://a.example/media/; ');
  expect(shut.replace(' http://a.example/media/', '')).toBe(policyFor("'self'"));
});
