// What an agent asks leave for is asked of the owner as it would be where they do the same themselves.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Offer } from '#core/server/agents.ts';
import { ASKABLE } from '#core/shared/may.ts';
import { asksFor, losesCopies } from '../src/client/leave.ts';
import { Place } from './fakes.ts';

const at = new Place();
beforeAll(async () => { writeFileSync(join(at.folder, 'index.html'), '<title></title>'); await at.start({ copies: true }); });
afterAll(() => at.stop());

const AUTHORS = [{ id: 'ada', name: 'Ada' }, { id: 'li', name: 'Li' }];
/** How sure they have to be: not asked, asked, or with something to turn on first. */
const asked = (what: string, given: Record<string, unknown>) => { const asks = asksFor({ what, given }, AUTHORS); return asks ? (asks.forGood ? 'for good' : 'asks') : 'at once'; };

/** All an agent can give with what it asks leave for. In front of the bar what is asked about, with what makes it so where that is not all of it. */
const TAKES: Record<string, string> = {
  answer_suggestion: '| comment take',
  // Either is asked in a way of its own, or does not go out by this.
  publish_post: '| post at already_out note',
  retry_release: '* | post',
  unpublish_post: '* | post',
  share_note: '* | post space open comments below code new_link',
  delete: '* | post with_notes_under tag space comment block',
  redraw_blocks: '* | block',
  save_space: '| space name icon kind sort steps conventions_page template address time_zone reader markdown translation pages draft draws order card card_theme card_over fields',
  save_block: '| file was',
  connect_site: 'site="" hook="" repository="" send_all stop_notifying="one" drop_key | space site hook repository repository_key branch generator place front notify try_notifying new_key',
  connect_storage: 'shrink | endpoint bucket key secret region folder public here again move',
  set_settings: 'authors=[{"id":"li"}] | name logo logo_is_ink accent languages translate authors font music credits comments',
  set_preferences: '| accent tab_badge opens dates help_buttons sidebar_hides insert_menu_hides bar_hides post_list font text_size line_height line_width indent space_between_scripts focus markdown_mode length spelling smart_punctuation full_width_signs floating_tools agent_changes join_reminders reminders shortcuts author',
  set_backups: 'keep=1 every="week" | every keep now',
  make_speech: 'out | post lang parts again',
  set_speech: '| model voice style pronunciation reads make_on_publish player try',
};

test('whatever can be given with it has its grade', () => {
  const agent = { id: 'wren', name: 'Wren', may: 'write', without: [], asks: [...ASKABLE], spaces: null, places: {} };
  const offers = (at.up!.app as { agents: { offers: (agent: unknown) => Offer[] } }).agents.offers(agent).filter(({ way }) => way === 'ask');
  // One more: does it take something away, or do readers have it at once? Then asksFor in src/client/leave.ts says what comes of it.
  const names = (list: string) => [...new Set(list.match(/(?<=^|\s)[a-z_]+/gu) ?? [])].toSorted();
  expect(Object.fromEntries(offers.map(({ name, schema }) => [name, Object.keys(schema.properties).toSorted()]))).toEqual(Object.fromEntries(Object.entries(TAKES).map(([name, list]) => [name, names(list)])));

  for (const [what, list] of Object.entries(TAKES)) {
    const [asks, once] = list.split('|').map((part) => part.trim().split(' ').filter(Boolean)) as [string[], string[]];
    if (asks[0] === '*') { expect([what, asked(what, {})]).toEqual([what, 'asks']); continue; }
    for (const one of asks) {
      const [name, value = 'true'] = one.split('=') as [string, string?];
      expect([what, one, asked(what, { [name]: JSON.parse(value) })]).toEqual([what, one, what === 'set_backups' ? 'for good' : 'asks']);
    }
    // Not for what is only set: nobody reads a question that always comes.
    const plain = Object.fromEntries(once.map((name) => [name, name === 'authors' ? AUTHORS : name === 'keep' ? null : 'x']));
    expect([what, asked(what, plain)]).toEqual([what, 'at once']);
  }
});

test('and says all that comes of it', () => {
  const says = (what: string, given: object) => asksFor({ what, given: given as never }, AUTHORS)?.asks;
  expect(says('connect_site', { repository: ' ', drop_key: true, send_all: false })).toBe('The repository or Ghost is disconnected, The site can no longer read its posts here');
  expect(says('set_settings', { authors: [{ name: 'New' }, { id: 'li' }] })).toBe('Removed authors: Ada');
  expect(says('share_note', { open: true })).toContain('Anyone');
  expect(says('share_note', { open: true, new_link: true })).toContain('The old link stops working');
  // Not even to ask: it leads nowhere.
  expect(says('share_note', { open: false, new_link: true })).toContain('The old link stops working');
  expect(says('share_note', { open: false })).toContain('ask first');
});

test('backups that a change to the plan takes are asked about, and those that go anyway are not', () => {
  /** From a Monday on, one a day, the last one first. */
  const days = (n: number) => Array.from({ length: n }, (_, at) => new Date(Date.UTC(2026, 0, 5 + at, 3)).toISOString()).toReversed();
  const here = (n: number) => days(n).map((when) => ({ name: when, bytes: 1, at: when }));
  const away = (n: number) => ({ copies: days(n).map((when) => ({ id: `drive ${when}`, at: when })) }) as never;
  const plan = { every: 'day', keep: 14, copies: here(7), drive: null } as const;
  expect(losesCopies(plan, { keep: 7 })).toBe(false);
  expect(losesCopies(plan, { keep: 6 })).toBe(true);
  expect(losesCopies(plan, { every: 'week' })).toBe(false);
  // A drive keeps one of each week from then on.
  const both = { ...plan, drive: away(7) };
  expect(losesCopies(both, { every: 'week' })).toBe(true);
  expect(losesCopies({ ...both, drive: away(1) }, { every: 'week' })).toBe(false);
  expect(losesCopies(both, { every: 'week', keep: null })).toBe(false);
  expect(losesCopies(both, { every: 'off', keep: 1 })).toBe(false);
  // What was changed while there were none comes of it once there are again.
  expect(losesCopies({ ...both, every: 'off', keep: 3 }, { every: 'day' })).toBe(true);
  // One over is on its way out already.
  expect(losesCopies({ ...plan, copies: here(15) }, { keep: 14 })).toBe(false);
  // Half past midnight at a server eight hours ahead: two of one week there, and of two by the clock of London.
  const there = ['2026-01-12T16:30:00.000Z', '2026-01-11T16:30:00.000Z', '2026-01-04T16:30:00.000Z'].map((when) => ({ id: when, at: when }));
  const drive = { copies: there } as never;
  expect(losesCopies({ ...plan, copies: [], drive }, { every: 'week' })).toBe(true);
  expect(losesCopies({ ...plan, copies: [], drive: { copies: there.slice(1) } as never }, { every: 'week' })).toBe(false);
  // Two of one day: a drive keeps the oldest of all as long as it may keep more than the days there are.
  const twice = ['2026-01-12T12:02:00.000Z', '2026-01-12T12:01:00.000Z'].map((when) => ({ id: when, at: when }));
  expect(losesCopies({ ...plan, copies: [], drive: { copies: twice } as never }, { keep: 1 })).toBe(true);
  expect(losesCopies({ ...plan, copies: [], drive: { copies: twice } as never }, { keep: 2 })).toBe(false);
});
