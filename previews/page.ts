// What the door shows, drawn here and only given life in `client.ts`.

import { iconHtml, type IconName } from '../packages/ui/src/icons.tsx';
import type { Checks, Standing } from './checks.ts';
import { WAVE } from './mark.ts';
import type { Invited, Member } from './members.ts';
import type { Settings, Shown } from './settings.ts';

const en = {
  lang: 'en',
  title: 'Previews',
  signInTitle: 'Inkstone previews',
  signInLead: 'Every pull request, running.',
  owner: 'Continue with {name}',
  passkey: 'Use a passkey',
  noKey: 'New here? Ask for an invitation.',
  joinTitle: 'Join Inkstone previews',
  joinLead: '{name} invited you. A passkey on this device opens every preview.',
  againLead: 'Add a passkey for this device.',
  name: 'Name',
  join: 'Create a passkey',
  linkOver: 'This link has been used or is out of date. Ask for a new one.',
  none: 'No open pull requests',
  noneLead: 'A new one gets a preview by itself.',
  without: 'No preview yet',
  withoutLead: 'A push builds one.',
  draft: 'Draft',
  ci: { passed: 'CI passed', running: 'CI running', failed: 'CI failed', stopped: 'CI cancelled' },
  building: 'Building',
  notBuilt: 'Build failed',
  starting: 'Starting',
  failed: 'Did not start',
  stale: 'Update failed',
  justNow: 'just now',
  running: '{count} of {most} running',
  sleeping: '{count} running, {asleep} asleep',
  people: 'People',
  isOwner: 'Owner',
  joined: 'Joined {when}',
  invited: 'Invited',
  expires: 'Expires {when}',
  invite: 'Invite',
  inviteTitle: 'Invite somebody',
  inviteLead: 'They can open every preview, and nothing at {name}.',
  makeLink: 'Create link',
  handTitle: 'Send this link to {name}',
  handLead: 'It works once, within 7 days.',
  deviceTitle: 'Open this on your other device',
  copy: 'Copy',
  copied: 'Copied',
  done: 'Done',
  cancel: 'Cancel',
  link: 'Link',
  remove: 'Remove',
  sure: 'Remove {name}?',
  sureLead: 'They can no longer open any preview.',
  revoke: 'Revoke',
  account: 'Account',
  device: 'Add a device',
  out: 'Sign out',
  gone: 'This preview is closed',
  goneLead: 'Its pull request was merged or closed.',
  soon: 'Building this preview',
  soonLead: 'It opens by itself once it is ready.',
  wakes: 'Waking this preview',
  wakesLead: 'It was idle. It opens by itself in a few seconds.',
  bad: 'This preview did not start',
  badLead: 'Push a fix, and it is tried again.',
  rests: 'This preview is paused',
  restsLead: 'Newer pull requests took its place. A push brings it back.',
  all: 'All previews',
  source: 'Pull request',
  errors: { unknown: 'This passkey is not known here.', refused: 'That did not work. Try again.', name: 'Enter a name.', taken: 'Somebody has that name already.', had: 'This device has a passkey already. Sign in with it.', other: 'Something went wrong. Try again.' },
};
export type Words = typeof en;
const zh: Words = {
  lang: 'zh-CN',
  title: '预览',
  signInTitle: 'Inkstone 预览',
  signInLead: '每个 PR，都有一份正在运行的 Inkstone。',
  owner: '使用 {name} 登录',
  passkey: '使用通行密钥',
  noKey: '尚未加入？请索取邀请链接。',
  joinTitle: '加入 Inkstone 预览',
  joinLead: '{name} 邀请你加入。在此设备上创建通行密钥，即可打开所有预览。',
  againLead: '为此设备添加通行密钥。',
  name: '姓名',
  join: '创建通行密钥',
  linkOver: '链接已使用或已过期，请重新索取。',
  none: '没有打开的 PR',
  noneLead: '新的 PR 会自动生成预览。',
  without: '尚无预览',
  withoutLead: '推送提交后自动构建。',
  draft: '草稿',
  ci: { passed: 'CI 已通过', running: 'CI 运行中', failed: 'CI 未通过', stopped: 'CI 已取消' },
  building: '构建中',
  notBuilt: '构建失败',
  starting: '启动中',
  failed: '启动失败',
  stale: '更新失败',
  justNow: '刚刚',
  running: '运行中 {count} / {most}',
  sleeping: '运行中 {count}，休眠 {asleep}',
  people: '成员',
  isOwner: '所有者',
  joined: '{when}加入',
  invited: '待接受的邀请',
  expires: '{when}过期',
  invite: '邀请',
  inviteTitle: '邀请成员',
  inviteLead: '受邀者可打开所有预览，但无法进入 {name}。',
  makeLink: '生成链接',
  handTitle: '将此链接发送给 {name}',
  handLead: '7 天内有效，仅可使用一次。',
  deviceTitle: '在另一台设备上打开此链接',
  copy: '复制',
  copied: '已复制',
  done: '完成',
  cancel: '取消',
  link: '链接',
  remove: '移除',
  sure: '移除 {name}？',
  sureLead: '移除后将无法打开任何预览。',
  revoke: '撤回',
  account: '账户',
  device: '添加设备',
  out: '退出登录',
  gone: '预览已关闭',
  goneLead: '对应的 PR 已合并或关闭。',
  soon: '预览构建中',
  soonLead: '就绪后自动打开。',
  wakes: '正在唤醒预览',
  wakesLead: '闲置时已休眠，几秒后自动打开。',
  bad: '预览启动失败',
  badLead: '推送修复后会自动重试。',
  rests: '预览已暂停',
  restsLead: '已让位于较新的 PR，推送新提交即可恢复。',
  all: '所有预览',
  source: '查看 PR',
  errors: { unknown: '此处没有该通行密钥的记录。', refused: '登录失败，请重试。', name: '请填写姓名。', taken: '该姓名已被使用。', had: '此设备已有通行密钥，请直接登录。', other: '出现错误，请重试。' },
};
export const wordsFor = (asked: string | null): Words => (/^\s*zh\b/iu.test(asked ?? '') ? zh : en);

const quote = (text: string) => text.replaceAll(/[&<>"']/gu, (letter) => `&#${letter.charCodeAt(0)};`);
const fill = (text: string, by: Record<string, string | number>) => text.replaceAll(/\{(\w+)\}/gu, (_, name: string) => String(by[name]));

/** “5 min ago”, “in 7 days”, and in Chinese with a blank between figures and Han. */
function when(words: Words, at: number, now: number): string {
  const seconds = Math.round((at - now) / 1000);
  const say = new Intl.RelativeTimeFormat(words.lang, { numeric: 'auto', style: 'short' });
  const [unit, length] = ([['day', 86_400], ['hour', 3600], ['minute', 60]] as const).find(([, one]) => Math.abs(seconds) >= one) ?? [];
  if (!unit) return words.justNow;
  return say.format(Math.round(seconds / length), unit).replace('.', '').replace(/(\d)(\p{Script=Han})/u, '$1 $2');
}

const draw = (words: Words, title: string, kind: string, body: string, says: Record<string, unknown> = {}) => `<!doctype html>
<html lang="${words.lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${quote(title)}</title>
<link rel="icon" href="/icon.svg" />
<link rel="stylesheet" href="/style.css" />
<script type="module" src="/client.js"></script>
</head>
<body data-page="${kind}" data-says="${quote(JSON.stringify({ ...says, errors: words.errors }))}">
${body}
</body>
</html>`;

const logo = (size: number) => `<img class="logo" src="/icon.svg" alt="" width="${size}" height="${size}" />`;
/** Whose it is, at the foot of every page. */
const foot = (more = '') => `<footer><div><a class="maker" href="https://tuuhub.com">${WAVE}TuuHub</a>${more}</div></footer>`;
const small = (inner: string) => `<main class="small">${logo(48)}${inner}</main>\n${foot()}`;
const iconButton = (icon: IconName, name: string, more: string) => `<button type="button" class="button button-icon" title="${quote(name)}" aria-label="${quote(name)}" ${more}>${iconHtml(icon)}</button>`;
/** Whoever has no picture. */
const initial = (name: string) => `<span class="face" aria-hidden="true">${quote([...name][0]?.toUpperCase() ?? '')}</span>`;

// --- The door itself, and what stands in for a preview ------------------------------------

/** `last` is how they came in the time before, and `here` where they were going. */
export function drawSignIn(words: Words, set: Settings, last: string | null, here: string, wrong = ''): string {
  const rank = (way: string) => ((last ?? 'owner') === way ? 'button-main' : 'button-plain');
  const ways = [
    `<a class="button button-end ${rank('owner')}" href="/owner?to=${quote(encodeURIComponent(here))}">${fill(words.owner, { name: quote(new URL(set.owner).host) })}</a>`,
    `<button type="button" class="button button-end ${rank('passkey')}" data-do="in">${words.passkey}</button>`,
  ];
  return draw(words, words.signInTitle, 'in', small(`
<h1>${words.signInTitle}</h1>
<p>${words.signInLead}</p>
<div class="ways">${(last === 'passkey' ? ways.toReversed() : ways).join('\n')}</div>
<p class="wrong" role="alert">${wrong}</p>
<p class="hint">${words.noKey}</p>`), { to: here });
}

export const drawJoin = (words: Words) => draw(words, words.joinTitle, 'join', small(`
<h1>${words.joinTitle}</h1>
<p data-lead></p>
<form class="ways" hidden>
<label for="name">${words.name}</label>
<input class="field" id="name" name="name" autocomplete="name" maxlength="40" required />
<button class="button button-end button-main">${words.join}</button>
</form>
<p class="wrong" role="alert"></p>`), { lead: words.joinLead, again: words.againLead, over: words.linkOver });

/** In place of a preview that is not there. */
export function drawNone(words: Words, one: (Shown & { checks: Checks }) | null, set: Settings): string {
  const builds = one?.state === 'starting' || one?.state === 'up' || one?.checks.preview === 'running';
  const [title, lead] = one === null ? [words.gone, words.goneLead]
    : one.asleep ? [words.wakes, words.wakesLead]
    : builds ? [words.soon, words.soonLead]
      : one.state === 'failed' ? [words.bad, words.badLead]
        : one.state === 'resting' ? [words.rests, words.restsLead]
          : one.checks.preview === 'failed' ? [words.notBuilt, words.badLead] : [words.without, words.withoutLead];
  // It has no script of the door's own to run, being under another address, so it asks again by itself.
  const again = one && one.state !== 'resting' ? `<meta http-equiv="refresh" content="${one.asleep ? 2 : 5}" />` : '';
  return draw(words, title, 'none', small(`
<h1>${title}</h1>
<p>${lead}</p>
<div class="links"><a class="button button-plain" href="${quote(set.door)}/">${words.all}</a>${one ? `<a class="button" href="https://github.com/${quote(set.repo)}/pull/${one.pr}">${words.source}</a>` : ''}</div>`)).replace('<title>', `${again}<title>`);
}

// --- Once they are in ------------------------------------------------------------------------

/** How something stands: each has a shape of its own as well as a colour. */
const SIGNS: Record<Standing, string> = {
  passed: '<circle cx="8" cy="8" r="6.5"/><path d="m5.200 8.300 2 2 3.700-4.300"/>',
  failed: '<circle cx="8" cy="8" r="6.5"/><path d="m5.900 5.900 4.200 4.200M10.100 5.900l-4.200 4.200"/>',
  running: '<circle cx="8" cy="8" r="5.7"/><path d="M8 2.300a5.700 5.700 0 0 1 5.700 5.700"/>',
  stopped: '<circle cx="8" cy="8" r="5.7"/><path d="M5.500 8h5"/>',
};
const state = (of: 'preview' | 'ci', is: Standing, word: string, { url = null, title = word }: { url?: string | null; title?: string } = {}) => {
  const inner = `<svg class="sign" viewBox="0 0 16 16" aria-hidden="true">${SIGNS[is]}</svg><span>${word}</span>`;
  const said = `class="button state" data-of="${of}" data-is="${is}"${title === word ? '' : ` title="${quote(title)}" aria-label="${quote(title)}"`}`;
  return url ? `<a ${said} href="${quote(url)}">${inner}</a>` : `<span ${said}>${inner}</span>`;
};

const dialog = (id: string, body: string) => `<dialog class="dialog dialog-sure" id="${id}" aria-labelledby="${id}-title"><form class="dialog-in" method="dialog">${body}</form></dialog>`;
/** What is sent to somebody, once it is made. */
const hand = (words: Words) => dialog('hand', `
<h2 id="hand-title"></h2>
<p>${words.handLead}</p>
<div class="hand"><input class="field" readonly aria-label="${words.link}" /><button type="button" class="button button-main" data-do="copy">${iconHtml('copy')}${iconHtml('check')}<span>${words.copy}</span></button></div>
<div class="dialog-foot"><button class="button button-plain">${words.done}</button></div>`);

interface In { words: Words; me: Member; set: Settings }
function drawIn({ words, me, set }: In, at: '/' | '/people', title: string, body: string, count: string, dialogs = '', says: Record<string, unknown> = {}): string {
  const place = (path: string, name: string) => `<a class="button" href="${path}"${path === at ? ' aria-current="page"' : ''}>${name}</a>`;
  const repo = quote(set.repo);
  return draw(words, `${title} · Inkstone`, at === '/' ? 'list' : 'people', `
<header class="bar"><div>
<a class="home" href="/" aria-label="${words.title}">${logo(24)}</a>
<nav>${place('/', words.title)}${place('/people', words.people)}</nav>
<button type="button" class="button account" popovertarget="account" title="${words.account}">${initial(me.name)}<span>${quote(me.name)}</span>${iconHtml('down').replace('class="icon"', 'class="icon" data-small')}</button>
</div></header>
<div class="menu" id="account" popover>
${me.owner ? '' : `<button type="button" class="row" data-do="device">${iconHtml('device')}<span class="row-label">${words.device}</span></button>`}
<button type="button" class="row" data-do="out">${iconHtml('out')}<span class="row-label">${words.out}</span></button>
</div>
<main>${body}</main>
${foot(`<span data-foot>${count}</span><a class="button button-icon" href="https://github.com/${repo}" title="${repo}" aria-label="${repo}">${iconHtml('github')}</a>`)}
${dialogs}${hand(words)}
<p class="note-over" role="alert"></p>`, { copied: words.copied, copy: words.copy, handTitle: words.handTitle, deviceTitle: words.deviceTitle, ...says });
}

export type Listed = Shown & { checks: Checks };

function drawRow({ words, set }: In, one: Listed, now: number): string {
  const { checks } = one;
  const github = `https://github.com/${quote(set.repo)}/pull/${one.pr}`;
  const face = one.face?.startsWith('https://avatars.githubusercontent.com/') ? `<img class="face" src="${quote(`${one.face}${one.face.includes('?') ? '&' : '?'}s=64`)}" alt="${quote(one.author)}" title="${quote(one.author)}" width="32" height="32" />` : initial(one.author);
  const preview = checks.preview === 'running' ? state('preview', 'running', words.building, { url: checks.previewUrl })
    : one.state === 'starting' ? state('preview', 'running', words.starting)
      : checks.preview === 'failed' ? state('preview', 'failed', words.notBuilt, { url: checks.previewUrl })
        : one.state === 'failed' ? state('preview', 'failed', one.commit ? words.stale : words.failed) : '';
  const ci = checks.all && state('ci', checks.all, 'CI', { url: checks.all === 'failed' ? checks.url : `${github}/checks`, title: words.ci[checks.all] + (checks.failed.length ? `: ${checks.failed.join(', ')}` : '') });
  const at = one.at ? Date.parse(one.at) : NaN;
  return `<li${one.commit ? '' : ' data-off'}>
${face}
<div class="what"><h3><a class="whole" href="${one.commit ? `/open?pr=${one.pr}` : github}">${quote(one.title)}</a>${one.draft ? ` <span class="draft">${words.draft}</span>` : ''}</h3>
<p><span class="branch" title="${quote(one.branch)}">${iconHtml('branch')}<span>${quote(one.branch)}</span></span><code>${quote((one.commit ?? one.head).slice(0, 7))}</code>${Number.isNaN(at) ? '' : `<time datetime="${quote(one.at!)}">${when(words, at, now)}</time>`}</p></div>
<div class="ends">${preview}${ci ?? ''}<a class="button button-icon" href="${github}" title="${words.source} #${one.pr}" aria-label="${words.source} #${one.pr}">${iconHtml('github')}</a></div>
</li>`;
}

export function drawList(words: Words, me: Member, listed: Listed[], set: Settings, now: number): string {
  const all = { words, me, set };
  const without = (one: Listed) => !one.commit && (one.state === 'waiting' || one.state === 'resting') && one.checks.preview !== 'running' && one.checks.preview !== 'failed';
  const card = (rows: Listed[]) => `<ul class="card">${rows.map((one) => drawRow(all, one, now)).join('\n')}</ul>`;
  const asleep = listed.filter((one) => one.asleep).length;
  const [there, not] = [listed.filter((one) => !without(one)), listed.filter(without)];
  return drawIn(all, '/', words.title, `
<h1 class="unseen">${words.title}</h1>
<div data-live>
${listed.length ? '' : `<div class="none"><h2>${words.none}</h2><p>${words.noneLead}</p></div>`}
${there.length ? `<section>${card(there)}</section>` : ''}
${not.length ? `<section><div class="over"><h2>${words.without}</h2><p>${words.withoutLead}</p></div>${card(not)}</section>` : ''}
</div>`, fill(asleep ? words.sleeping : words.running, { count: listed.filter(({ commit }) => commit).length - asleep, asleep, most: set.most }));
}

export function drawPeople(words: Words, me: Member, people: Member[], invited: Invited[], set: Settings, now: number): string {
  const row = (id: string, name: string, line: string, end: string, more = '') => `<li${more} data-id="${quote(id)}" data-name="${quote(name)}">${initial(name)}<div class="what"><h3>${quote(name)}</h3><p>${line}</p></div>${end ? `<div class="ends">${end}</div>` : ''}</li>`;
  const host = quote(new URL(set.owner).host);
  const rows = people.map((one) => row(one.id, one.name, one.owner ? words.isOwner : fill(words.joined, { when: when(words, one.since, now) }), me.owner && !one.owner ? iconButton('trash', words.remove, 'data-do="sure"') : '')).join('\n');
  const asked = invited.map((one) => row(one.id, one.name, fill(words.expires, { when: when(words, one.until, now) }), `<button type="button" class="button" data-do="revoke">${words.revoke}</button>`, ' data-off')).join('\n');
  return drawIn({ words, me, set }, '/people', words.people, `
<section><div class="over"><h1>${words.people}</h1>${me.owner ? `<button type="button" class="button button-main" data-do="ask-invite">${iconHtml('plus')}${words.invite}</button>` : ''}</div>
<ul class="card">${rows}</ul></section>
${asked ? `<section><div class="over"><h2>${words.invited}</h2></div><ul class="card">${asked}</ul></section>` : ''}`, '', me.owner ? `
${dialog('invite', `
<h2 id="invite-title">${words.inviteTitle}</h2>
<p>${fill(words.inviteLead, { name: host })}</p>
<label for="who">${words.name}</label>
<input class="field" id="who" maxlength="40" autocomplete="off" required />
<p class="wrong" role="alert"></p>
<div class="dialog-foot"><button type="button" class="button button-plain" data-do="close">${words.cancel}</button><button class="button button-main">${words.makeLink}</button></div>`)}
${dialog('sure', `
<h2 id="sure-title"></h2>
<p>${words.sureLead}</p>
<div class="dialog-foot"><button type="button" class="button button-plain" data-do="close">${words.cancel}</button><button type="button" class="button button-danger" data-do="remove">${words.remove}</button></div>`)}` : '', { sure: words.sure });
}
