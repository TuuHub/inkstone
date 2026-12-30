// What there is only on purpose: a setting, a cookie, a place that is asked over the
// network, a package. Each is written down here, so that one more is a decision that
// somebody made and not something that came along.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { NEW_SETTINGS, NEW_SPACE } from '#core/shared/model.ts';
import { NEW_PREFS, ON_SCREEN } from '#core/shared/prefs.ts';

const files = (...places: string[]) => [...new Set(places.flatMap((place) => [...new Bun.Glob(place).scanSync({ dot: true })]))].filter((file) => !/node_modules|\/dist\//u.test(file)).toSorted();
const read = async (...places: string[]) => Promise.all(files(...places).map(async (file) => [file, await Bun.file(file).text()] as const));
const bare = (code: string) => code.replaceAll(/(?<=^|[\s{(,;])\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, '');
/** Says what to do about it, where a list alone would only be made longer. */
function same(now: Iterable<string>, known: Iterable<string>, why: string) {
  const [is, was] = [new Set(now), new Set(known)];
  const [more, gone] = [is.difference(was), was.difference(is)];
  if (more.size) throw new Error(`${why}\n  New: ${[...more].join(', ')}`);
  if (gone.size) throw new Error(`Take out what is no longer there: ${[...gone].join(', ')}`);
}

const CODE = ['src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}', 'packages/reach.ts', 'demo/**/*.{ts,tsx}', 'public/*.js'];

describe('settings', () => {
  const WHY = 'The right default is better than a choice. Ask first whether this is to be a setting. If it is, give it a default and a check, say it in the manual, and add it here.';
  test('of everybody', () => same(Object.keys(NEW_SETTINGS), ['name', 'logo', 'logoInk', 'accent', 'languages', 'translate', 'authors', 'font', 'music', 'credits', 'comments'], WHY));
  test('of a space', () => same(Object.keys(NEW_SPACE), ['name', 'icon', 'kind', 'order', 'address', 'zone', 'translation', 'pages', 'draft', 'draws', 'card', 'cardTheme', 'cardOver', 'fields'], WHY));
  test('of one person', () => same(Object.keys(NEW_PREFS), [
    'accent', 'badge', 'opens', 'dates', 'hidden', 'out', 'more', 'list', 'font', 'size', 'leading', 'width', 'indent', 'spaced', 'focus', 'markdown', 'count', 'spell', 'quotes', 'wide', 'tools', 'marks', 'asks', 'remind', 'remindJoin', 'keys', 'author',
    // Remembered by itself, and never asked about.
    'folds', 'recent', 'code', 'stacked', 'maths', 'sheet', 'desk', 'touch',
  ], WHY));
  test('of one screen', () => same(ON_SCREEN, ['theme', 'scale', 'tongue', 'side', 'width:side', 'width:aside', 'properties', 'beside', 'preview', 'block-code', 'text'], WHY));
});

describe('what the privacy policy has to say', () => {
  const TONGUES = ['en', 'zh', 'ja'];
  const policy = Object.fromEntries(TONGUES.map((tongue) => [tongue, Bun.file(`demo/privacy/${tongue}.md`).text()]));
  const says = async (what: string) => { for (const tongue of TONGUES) expect([tongue, (await policy[tongue]!).includes(what) ? what : `nothing about ${what}`]).toEqual([tongue, what]); };
  const WHY = 'Say it in demo/privacy, in every language and with today\'s date, and add it here.';

  test('it says as much in every language', async () => {
    const shape = async (tongue: string) => (await policy[tongue]!).split('\n').map((line) => line.match(/^(?:##? |- )/u)?.[0] ?? (line && 'words'));
    for (const tongue of TONGUES) expect([tongue, await shape(tongue)]).toEqual([tongue, await shape('en')]);
  });

  test('cookies, and how long they last', async () => {
    const made = (await read('src/**/*.ts', 'packages/core/src/**/*.ts', 'demo/**/*.ts')).flatMap(([file, code]) => [...bare(code).matchAll(/=\$\{[^}]+(?:\([^)]*\))?\}; Path=|\bsessionCookie\(/gu)].map((_one, at) => `${file} ${at + 1}`));
    // Of who is signed in, of the demo's copy, and of a guest: the code they typed, and who they are.
    same(made, ['packages/core/src/server/auth.ts 1', 'demo/visitors.ts 1', 'packages/core/src/server/guests.ts 1', 'packages/core/src/server/guests.ts 2'], WHY);
    expect(await Bun.file('packages/core/src/server/auth.ts').text()).toContain('SESSION_MS = 90 * DAY');
    expect(await Bun.file('demo/visitors.ts').text()).toContain('Max-Age=${30 * 24 * 3600}');
    expect(await Bun.file('packages/core/src/server/guests.ts').text()).toContain('YEAR_S = 365 * 24 * 60 * 60');
    for (const days of ['30', '90']) await says(days);
  });

  test('what a browser keeps', async () => {
    const uses = (await read('src/client/**/*.{ts,tsx}', 'packages/{core,ui,widgets,tiptap}/src/**/*.{ts,tsx}', 'demo/landing/*.ts', 'public/*.js'))
      .flatMap(([file, code]) => [...new Set(bare(code).match(/\b(?:localStorage|sessionStorage|indexedDB|caches)(?=\.(?:setItem|open)\b|;)/gu) ?? [])].map((where) => `${file} ${where}`));
    same(uses, KEPT, `The policy says that a browser keeps a copy of what is written, and that Start over takes it out. If this is something else, or stays after that: ${WHY}`);
  });
  const KEPT = [
    // How it looks here, and the way back.
    'packages/core/src/shared/words.ts localStorage', 'demo/landing/client.ts localStorage', 'src/client/theme.ts localStorage', 'src/client/screen.ts localStorage', 'src/client/ui/Edge.tsx localStorage', 'src/client/prefs.ts localStorage', 'src/client/keyboard.ts localStorage',
    'src/client/start.ts localStorage', 'src/client/places.ts localStorage', 'src/client/route.ts sessionStorage', 'src/client/Margin.tsx localStorage', 'src/client/Login.tsx sessionStorage', 'src/client/sync/renew.ts sessionStorage',
    // What was written, to go on without a network, and the pages that show it.
    'src/client/main.tsx localStorage', 'src/client/main.tsx caches', 'src/client/copies.ts localStorage', 'src/client/api.ts localStorage', 'src/client/sync/offline.ts localStorage', 'src/client/sync/offline.ts caches', 'src/client/sync/files.ts indexedDB', 'src/client/sync/disk.ts indexedDB', 'src/client/sync/disk.ts localStorage', 'src/client/sync/renew.ts caches', 'public/sw.js caches', 'src/client/editor/piece.ts caches',
    // What went wrong, for the owner to send if they like.
    'src/client/log.ts localStorage',
  ];

  /** Who is asked by the server or the page, and what the policy calls them. */
  const ASKED: Record<string, string> = {
    'api.unsplash.com': 'Unsplash', 'api.github.com': 'GitHub', 'models.dev': 'models.dev', 'og.tuuhub.com': 'og.tuuhub.com',
    'itunes.apple.com': 'Apple Music', 'music.apple.com': 'Apple Music', 'audio-ssl.itunes.apple.com': 'Apple Music', 'is1-ssl.mzstatic.com': 'Apple Music', 'www.youtube.com': 'YouTube', 'www.youtube-nocookie.com': 'YouTube',
  };
  /** Who only gets what a person connected or put into a text, which the policy says of all of them together. */
  const CHOSEN = ['graph.microsoft.com', 'api.openai.com', 'api.anthropic.com', 'api.deepseek.com', 'openrouter.ai', 'generativelanguage.googleapis.com', 'api.day.app', 'doi.org', 'arxiv.org', 'player.vimeo.com', 'player.bilibili.com', 'open.spotify.com', 'music.163.com', 'i.y.qq.com', 'c.y.qq.com', 'soundcloud.com', 'w.soundcloud.com', 'embed.music.apple.com', 'bandcamp.com', 'v.qq.com', 'open.douyin.com', 'www.douyin.com', 'www.tiktok.com', 'www.acfun.cn', 'embed.ted.com', 'www.ted.com', 'embed.podcasts.apple.com', 'podcasts.apple.com', 'm.ximalaya.com', 'www.ximalaya.com', 'embed.tidal.com', 'tidal.com', 'widget.deezer.com', 'www.deezer.com', 'widget.kkbox.com', 'music.amazon', 'www.loom.com', 'codepen.io', 'www.figma.com'];
  /** Who is only linked to, or only named. */
  const NAMED = ['platform.openai.com', 'platform.claude.com', 'platform.deepseek.com', 'aistudio.google.com', 'github.com', 'gist.github.com', 'unsplash.com', 'tuuhub.com', 'inkstone.tuuhub.com', 'www.pexels.com', 'freesound.org', 'archive.org', 'creativecommons.org', 'twitter.com', 'vimeo.com', 'www.bilibili.com', 'www.instagram.com', 'purl.org', 'schema.org', 'wordpress.org', 'www.sitemaps.org', 'www.w3.org'];
  test('whoever is asked over the network', async () => {
    const hosts = (await read(...CODE)).flatMap(([, code]) => [...bare(code).matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gu)].map(([, host]) => host!)).filter((host) => !/(?:^|\.)example\.com$|\.(?:example|invalid|test)$/u.test(host));
    same(hosts, [...Object.keys(ASKED), ...CHOSEN, ...NAMED], WHY);
    for (const name of new Set(Object.values(ASKED))) await says(name);
  });
});

describe('packages', () => {
  type Listed = { private?: boolean; dependencies?: Record<string, string>; devDependencies?: Record<string, string>; peerDependencies?: Record<string, string> };
  const app = JSON.parse(readFileSync('package.json', 'utf8')) as Listed;
  const [run, build] = [Object.keys(app.dependencies!), Object.keys(app.devDependencies!)];

  test('no more than there are', () => {
    // Look first whether a browser, Bun or one of these does it, or a few lines of our own.
    // If none does, say in the pull request what it is for and what you looked at.
    expect(run.length).toBeLessThanOrEqual(78);
    expect(build.length).toBeLessThanOrEqual(32);
  });

  test('the app has exact versions, and what is published has ranges', async () => {
    expect(Object.entries({ ...app.dependencies, ...app.devDependencies }).filter(([, version]) => !/^(?:npm:@?[\w/-]+@)?\d+\.\d+\.\d+(?:-[\w.]+)?$/u.test(version))).toEqual([]);
    for (const [file, text] of await read('packages/*/package.json')) {
      expect([file, Object.entries((JSON.parse(text) as Listed).dependencies ?? {}).filter(([, version]) => !version.startsWith('^'))]).toEqual([file, []]);
    }
  });

  test('each is used', async () => {
    // Asked for by others: @tiptap/y-tiptap, recharts, oxlint.
    const OTHERS = ['y-protocols', 'react-is', 'oxlint-tsgolint'];
    const all = (await read('{src,packages,demo,tests,cloudflare}/**/*.{ts,tsx,css,mjs,py}', '*.{ts,json,html}')).filter(([file]) => file !== 'package.json' && file !== 'tests/asked.test.ts').map(([, code]) => code).join('\n');
    expect([...run, ...build].filter((name) => !name.startsWith('@types/') && !OTHERS.includes(name) && !new RegExp(`['"\`(/ ]${RegExp.escape(name)}['"\`/)]`, 'u').test(all))).toEqual([]);
  });

  test('what is held back says why', async () => {
    const lines = (await Bun.file('.github/dependabot.yml').text()).split('\n');
    expect(lines.filter((line, at) => line.includes('dependency-name:') && !/^\s*#/u.test(lines[at - 1]!))).toEqual([]);
  });
});

test('what the demo and the tests are about is made up', async () => {
  const all = await read('{demo,tests,src/manual,packages}/**/*.{ts,tsx,md,json,astro,html}');
  const addresses = all.flatMap(([file, text]) => [...text.matchAll(/[\w.+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})\b/giu)].map(([said, host]) => [file, said, host!.toLowerCase()] as const));
  // Two that look like one: a file called `a@b.md`, and the shortest there can be.
  expect(addresses.filter(([, , host]) => !/^(?:example\.(?:com|org|net)|tuuhub\.com|b\.md|b\.com)$|\.(?:example|test|invalid)$/u.test(host))).toEqual([]);
});

test('what goes on by itself, with nobody there', async () => {
  // Each of these costs power and requests for as long as a server runs. Look when somebody opens
  // the page that shows it, or when something fails, and not once a day.
  const WHY = 'Does this need a clock? If it does, add it here.';
  const clocks = (await read('packages/core/src/server/**/*.ts', 'src/server/**/*.ts', 'cloudflare/**/*.ts')).flatMap(([file, code]) => [...bare(code).matchAll(/\bsetInterval\(/gu)].map((_one, at) => `${file.split('/').at(-1)} ${at + 1}`));
  // What is due, and texts read again in small pieces; a stream that is held open; backups.
  same(clocks, ['machine.ts 1', 'machine.ts 2', 'machine.ts 3', 'events.ts 1', 'backup.ts 1'], WHY);
});

describe('how sure somebody has to be', () => {
  /** What each door of the server is to whoever presses for it. The more it takes to have it back, the more it asks. */
  const GRADES = {
    // It is set again where it was set, or a notice has Undo, and no reader sees it. It is done at once.
    'at once': [
      'useLink', 'useKey', 'loginOptions', 'login', 'loginWith', 'saveAccount', 'keepFace', 'savePrefs', 'passkeyOptions', 'addPasskey', 'loginLink', 'askedIn', 'testWay', 'testListener', 'linkFor',
      'allowPerson', 'lend', 'allowAgent', 'sayNo', 'approve', 'decline', 'dismiss', 'keep', 'unkeep', 'restore', 'putBack', 'bringBack', 'nameVersion', 'adopt', 'restate', 'draft', 'without', 'translate',
      'lookAt', 'feedAt', 'hearSite', 'setHook', 'newSiteKey', 'leaveBucket', 'useBucket', 'moveFiles', 'driveSignIn', 'driveKeySafe', 'copyToDrive', 'linkTo',
      'designBlock', 'makeWidget', 'designWidget', 'widgetSizes', 'chooseSpeech', 'trySpeech', 'dropTry', 'changeReading', 'read', 'chooseModel', 'testModel', 'usePhoto', 'piece', 'ask', 'takeMedia', 'keepPreview', 'keepMedia',
      'openNote', 'joinNote', 'askNote', 'sayOnNote', 'changeOnNote',
    ],
    // A panel or a form was opened for it, says what comes of it, and is its question.
    'said': ['report', 'publish', 'schedule', 'unschedule', 'retry', 'share', 'shareAll', 'shareWith', 'invite', 'letIn', 'addAgent', 'addWay', 'addListener', 'connectOutlet', 'connectBucket', 'connectDrive', 'setPassword', 'setSpeechKey', 'setModelKey', 'setPhotoKey'],
    // It takes something away, or readers or another place have it at once: `sure`.
    'asks': [
      'dropPassword', 'removePasskey', 'signOutDevice', 'logout', 'dropDemo', 'dropWay', 'dropListener', 'removePerson', 'removeAgent', 'forgetSite', 'dropSiteKey', 'leaveOutlet', 'leaveDrive', 'newDriveKey',
      'removeOnNote', 'takeBack', 'unpublish', 'sayYes', 'update', 'sendAll', 'redraw', 'readOut', 'shrinkPictures',
    ],
    // Nothing brings back what somebody wrote or kept: `sureForGood`, with something to turn on first.
    'for good': ['forget', 'emptyTrash', 'clearUnused', 'goBackTo', 'goBackToDrive', 'planBackups'],
  };
  /** What takes away by what it is given, or without a door of its own. */
  const ALSO: Partial<Record<keyof typeof GRADES, string[]>> = {
    'asks': [String.raw`\bapi\.lend\([^()]*, null\)`, String.raw`\bapi\.linkTo\([^()]*, true\)`, String.raw`\bremove\(sync,`, String.raw`\bsync\.update\('post', [\w.]+, \{ archivedAt: new`, String.raw`\bsave\(''\)`],
  };
  /** By the file, and where it was asked instead. */
  const ELSEWHERE: Record<string, string> = {
    'src/client/guest.ts api.removeOnNote': 'in Margin.tsx, which every comment is drawn by',
    'src/client/Jobs.tsx api.takeBack': 'at the button, and held until the notice is gone',
  };

  test('every door that changes something has its grade', async () => {
    const doors = (await Bun.file('src/client/api.ts').text()).split('export const api = {')[1]!.split('\n').flatMap((line) => /^  (\w+): (?!.*=> (?:get[<(]|ask(?:<.*>)?\('GET'))/u.exec(line)?.[1] ?? []);
    // These only ask, in more than one line.
    const known = [...Object.values(GRADES).flat(), 'version', 'song'];
    expect(known.length).toBe(new Set(known).size);
    same(doors, known, 'What does it take to have it back, and who sees it at once? Put it under the grade that says so.');
  });

  /** From where a function begins to the call in it. */
  const before = (text: string, at: number) => text.slice(0, at).split(/\n(?=\}|  \};|  return \(|  const \w+ = (?:async )?\()/u).at(-1)!;
  /** Handed to a function of the same file that asks, as in `goBack(at, () => api.goBackTo(name))`. */
  const handed = (text: string, at: number, how: RegExp) => {
    const to = /\b(\w+)\([^()]*\(\) => $/u.exec(text.slice(0, at))?.[1];
    const begins = to ? text.indexOf(`const ${to} = async (`) : -1;
    return begins >= 0 && how.test(text.slice(begins).split(/\n  \};/u)[0]!);
  };
  test('and is asked as that says', async () => {
    const all = (await read('src/client/**/*.{ts,tsx}')).filter(([file]) => file !== 'src/client/api.ts');
    const unasked = (['asks', 'for good'] as const).flatMap((grade) => {
      const how = grade === 'asks' ? /\bsure\w*\(/u : /\bsureForGood\(/u;
      const takes = new RegExp([...GRADES[grade].map((door) => String.raw`\bapi\.${door}\b`), ...ALSO[grade] ?? []].join('|'), 'gu');
      return all.flatMap(([file, text]) => [...text.matchAll(takes)].filter(({ index }) => !how.test(before(text, index)) && !handed(text, index, how)).map(([call]) => `${file} ${call}`));
    });
    expect([...new Set(unasked)].toSorted()).toEqual(Object.keys(ELSEWHERE).toSorted());
  });
});

test('what the bar over chosen words holds', async () => {
  const bar = (await Bun.file('src/client/editor/Toolbar.tsx').text()).split('role="toolbar"')[1]!;
  const shown = [...bar.matchAll(/(?:mark\('(\w+)'|turns\('(\w+)'|<BarButton label=\{t\('([^']+)'\)\})/gu)].map(([, mark, menu, button]) => mark ?? menu ?? button!);
  same(shown, ['text', 'list', 'bold', 'italic', 'underline', 'highlight', 'strike', 'code', 'Link', 'Comment@margin', 'Save as snippet'], 'It is for what is done to words many times a day. Put this one step further in, such as in the menu of text styles. If it does belong here, add it.');
});

test('the themes of blogs draw their first words at once', async () => {
  // A Chinese font from the network comes in dozens of slices, and the text shakes with each.
  const theme = await read('packages/theme/src/**/*.{astro,css,ts}', 'packages/theme/{package.json,astro.config.ts}');
  expect(theme.length).toBeGreaterThan(20);
  expect(theme.filter(([, text]) => /@font-face|fontsource|webfont|fonts\.(?:googleapis|bunny)|ClientRouter|@view-transition/u.test(text)).map(([file]) => file)).toEqual([]);
});

test('nothing here is of one person’s own site', async () => {
  const all = (await read('{src,packages,demo,tests,public,cloudflare}/**/*.{ts,tsx,css,js,json,md,astro,html}', '*.{md,json,ts,html,sh}')).filter(([file]) => file !== 'tests/asked.test.ts');
  // Its packages have a home, and so has what draws the share images.
  const own = all.flatMap(([file, text]) => [...text.matchAll(/\bbuxx\b|(?<!@)\bbunizao\b(?!\/ogis)|\/(?:Users|home)\/(?!you\b)[a-z]\w+\//gu)].map(([said]) => `${file}: ${said}`));
  expect(own).toEqual([]);
});

test('a convention is a test, and the documents say only how to work here', async () => {
  // What somebody has to remember is forgotten. Write it as a test instead: tests/rules.test.ts,
  // tests/copy.test.ts, tests/browser/looks.browser.ts or here.
  const [contributing, agents] = await Promise.all(['CONTRIBUTING.md', 'AGENTS.md'].map((file) => Bun.file(file).text()));
  expect([...contributing!.matchAll(/^## (.+)$/gmu)].map(([, name]) => name)).toEqual(['Run it', 'What the tests hold', 'A release', 'Where things are', 'Licence of what you send']);
  expect(agents!.split('\n').length).toBeLessThanOrEqual(12);
});
