import { expect, test } from 'bun:test';

import { ABILITIES, abilitiesOf, flip, leaveFor } from '../src/client/abilities.ts';

test('every set of switches survives being kept as a level', () => {
  for (let bits = 0; bits < 2 ** ABILITIES.length; bits += 1) {
    const on = ABILITIES.filter((_, index) => bits & (1 << index));
    expect(abilitiesOf(leaveFor(on))).toEqual(on);
  }
});

test('the plain levels take nothing out', () => {
  expect(leaveFor([])).toEqual({ may: 'read', without: [] });
  expect(leaveFor(['suggest', 'write'])).toEqual({ may: 'write', without: [] });
  expect(leaveFor([...ABILITIES])).toEqual({ may: 'publish', without: [] });
  expect(flip({ may: 'publish', without: [] }, 'delete')).toEqual({ may: 'publish', without: ['delete'] });
  expect(flip({ may: 'publish', without: ['publish', 'manage'] }, 'delete')).toEqual({ may: 'write', without: [] });
});
