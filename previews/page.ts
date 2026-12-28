// What the door shows, drawn here and only given life in `client.ts`.

import type { Member } from './members.ts';
import type { Settings, Shown } from './settings.ts';

const en = {
  lang: 'en',
  title: 'Previews',
  signInTitle: 'Inkstone previews',
  signInLead: 'Every pull request, running.',
  signIn: 'Sign in with a passkey',
  noKey: 'New here? Ask for an invitation.',
  joinTitle: 'Join the previews',
  joinLead: 'A passkey on this device opens all of them.',
  againLead: 'Add a passkey for this device.',
  name: 'Your name',
  join: 'Create a passkey',
  linkOver: 'This link has been used or is out of date. Ask for a new one.',
  none: 'No open pull requests.',
  waiting: 'Not built yet',
  starting: 'Starting',
  failed: 'Did not start',
  resting: 'Paused',
  stale: 'Update failed',
  people: 'People',
  you: 'You',
  invite: 'Invite',
  remove: 'Remove',
  sure: 'Remove for good?',
  device: 'Add a device',
  out: 'Sign out',
  copied: 'Link copied. It works once, within 7 days.',
  copy: 'Send this link. It works once, within 7 days:',
  gone: 'This preview is closed',
  goneLead: 'Its pull request was merged or closed.',
  soon: 'This preview is not ready yet',
  soonLead: 'It opens by itself once it is built.',
  bad: 'This preview did not start',
  badLead: 'Push a fix, and it is tried again.',
  rests: 'This preview is paused',
  restsLead: 'Newer pull requests took its place. A new commit brings it back.',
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
  signIn: '使用通行密钥登录',
  noKey: '尚无账户？请向团队成员索取邀请链接。',
  joinTitle: '加入预览',
  joinLead: '在此设备上创建通行密钥，即可打开所有预览。',
  againLead: '为此设备添加通行密钥。',
  name: '姓名',
  join: '创建通行密钥',
  linkOver: '链接已使用或已过期，请重新索取。',
  none: '没有打开的 PR。',
  waiting: '尚未构建',
  starting: '启动中',
  failed: '启动失败',
  resting: '已暂停',
  stale: '更新失败',
  people: '成员',
  you: '你',
  invite: '邀请',
  remove: '移除',
  sure: '确认移除',
  device: '添加设备',
  out: '退出登录',
  copied: '链接已复制，7 天内有效，仅可使用一次。',
  copy: '发送此链接，7 天内有效，仅可使用一次：',
  gone: '预览已关闭',
  goneLead: '对应的 PR 已合并或关闭。',
  soon: '预览尚未就绪',
  soonLead: '构建完成后自动打开。',
  bad: '预览启动失败',
  badLead: '推送修复后会自动重试。',
  rests: '预览已暂停',
  restsLead: '已让位于较新的 PR，推送新提交即可恢复。',
  all: '所有预览',
  source: '查看 PR',
  errors: { unknown: '此处没有该通行密钥的记录。', refused: '验证失败，请重试。', name: '请填写姓名。', taken: '该姓名已被使用。', had: '此设备已有通行密钥，请直接登录。', other: '出现错误，请重试。' },
};
export const wordsFor = (asked: string | null): Words => (/^\s*zh\b/iu.test(asked ?? '') ? zh : en);

const quote = (text: string) => text.replaceAll(/[&<>"']/gu, (letter) => `&#${letter.charCodeAt(0)};`);

function ago(words: Words, at: string | null, now: number): string {
  const seconds = at ? Math.round((Date.parse(at) - now) / 1000) : NaN;
  if (Number.isNaN(seconds)) return '';
  const say = new Intl.RelativeTimeFormat(words.lang, { numeric: 'auto' });
  for (const [unit, length] of [['day', 86_400], ['hour', 3600], ['minute', 60]] as const) if (Math.abs(seconds) >= length) return say.format(Math.round(seconds / length), unit);
  return say.format(0, 'minute');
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
<main>${body}</main>
</body>
</html>`;

const LOGO = '<img class="logo" src="/icon.svg" alt="" width="56" height="56" />';
const small = (inner: string) => `<div class="small">${LOGO}${inner}</div>`;

export const drawSignIn = (words: Words) => draw(words, words.signInTitle, 'in', small(`
<h1>${words.signInTitle}</h1>
<p>${words.signInLead}</p>
<button type="button" class="main" data-do="in">${words.signIn}</button>
<p class="wrong" role="alert"></p>
<p class="note">${words.noKey}</p>`));

export const drawJoin = (words: Words) => draw(words, words.joinTitle, 'join', small(`
<h1>${words.joinTitle}</h1>
<p data-lead>${words.joinLead}</p>
<form hidden>
<label for="name">${words.name}</label>
<input id="name" name="name" autocomplete="name" maxlength="40" required />
<button class="main">${words.join}</button>
</form>
<p class="wrong" role="alert"></p>`), { again: words.againLead, over: words.linkOver });

/** In place of a preview that is not there. */
export function drawNone(words: Words, one: Shown | null, set: Settings): string {
  const [title, lead] = one === null ? [words.gone, words.goneLead]
    : one.state === 'failed' ? [words.bad, words.badLead]
      : one.state === 'resting' ? [words.rests, words.restsLead] : [words.soon, words.soonLead];
  // It has no script of the door's own to run, being under another address, so it asks again by itself.
  const again = one && one.state !== 'resting' && one.state !== 'failed' ? '<meta http-equiv="refresh" content="5" />' : '';
  return draw(words, title, 'none', small(`
<h1>${title}</h1>
<p>${lead}</p>
<p class="links"><a href="${quote(set.door)}/">${words.all}</a>${one ? `<a href="https://github.com/${quote(set.repo)}/pull/${one.pr}">${words.source}</a>` : ''}</p>`)).replace('<title>', `${again}<title>`);
}

export function drawList(words: Words, me: Member, people: Member[], shown: Shown[], set: Settings, now: number): string {
  const rows = shown.map((one) => {
    const state = one.state === 'up' ? '' : one.commit && one.state === 'failed' ? words.stale : words[one.state];
    const inner = `<b>${quote(one.title)}</b><span class="meta">${[`#${one.pr}`, quote(one.author), one.commit ? `<code>${quote(one.commit.slice(0, 7))}</code>` : '', ago(words, one.at, now)].filter(Boolean).join('<i></i>')}</span>${state ? `<em data-state="${one.state}">${state}</em>` : ''}`;
    return `<li>${one.commit ? `<a href="/open?pr=${one.pr}">${inner}</a>` : `<div>${inner}</div>`}</li>`;
  }).join('\n');
  const members = people.map((one) => `<li><div><b>${quote(one.name)}</b>${one.id === me.id ? `<span class="you">${words.you}</span>` : me.first ? `<button type="button" data-do="remove" data-id="${quote(one.id)}">${words.remove}</button>` : ''}</div></li>`).join('\n');
  return draw(words, words.title, 'list', `
<header>${LOGO}<h1>${words.title}</h1></header>
<section data-live>${rows ? `<ul class="card">${rows}</ul>` : `<p class="none">${words.none}</p>`}</section>
<section>
<div class="head"><h2>${words.people}</h2>${me.first ? `<button type="button" data-do="invite">${words.invite}</button>` : ''}</div>
<ul class="card">${members}</ul>
<p class="said" role="status"></p>
<p class="wrong" role="alert"></p>
<div class="foot"><button type="button" data-do="device">${words.device}</button><button type="button" data-do="out">${words.out}</button></div>
</section>
<a class="repo" href="https://github.com/${quote(set.repo)}/pulls">${quote(set.repo)}</a>`, { copied: words.copied, copy: words.copy, sure: words.sure });
}
