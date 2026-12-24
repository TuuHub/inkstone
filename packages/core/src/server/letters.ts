// A few words to an address somebody gave: a line to a chat that is known by
// where it is, and to everybody else a signed event as Standard Webhooks has it.

import { createHmac } from 'node:crypto';

import { sendOut, type Send } from './hooks.ts';

const PATIENCE = 10_000;

/** Chats that want their own words for it, by where they are. */
const CHATS: { name: string; is: RegExp; says: (line: string) => object }[] = [
  // `<`, `>` and `&` are its own marks.
  { name: 'Slack', is: /^https:\/\/hooks\.slack(?:-gov)?\.com\//u, says: (line) => ({ text: line.replace(/&/gu, '&amp;').replace(/</gu, '&lt;').replace(/>/gu, '&gt;') }) },
  // A title is no way to call everybody.
  { name: 'Discord', is: /^https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\//u, says: (line) => ({ content: line.slice(0, 2000), allowed_mentions: { parse: [] } }) },
  { name: '飞书', is: /^https:\/\/open\.feishu\.cn\/open-apis\/bot\//u, says: (line) => ({ msg_type: 'text', content: { text: line.replace(/<(?=\/?at\b)/giu, '＜') } }) },
  { name: 'Lark', is: /^https:\/\/open\.larksuite\.com\/open-apis\/bot\//u, says: (line) => ({ msg_type: 'text', content: { text: line.replace(/<(?=\/?at\b)/giu, '＜') } }) },
];
export const chatOf = (url: string) => CHATS.find(({ is }) => is.test(url));

/** Null for what is no address. */
export const isPlace = (address: string): URL | null => {
  const url = address.length <= 2000 ? URL.parse(address) : null;
  return url && /^https?:$/u.test(url.protocol) ? url : null;
};

/** The rest of it is as good as a key. */
export const hint = (address: string) => {
  const { host, pathname, search } = new URL(address);
  return `${host}${pathname === '/' && !search ? '' : '/…'}`;
};

export const newSecret = () => `whsec_${Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64')}`;

const sendAnywhere: Send = async (address, headers, body) => {
  const response = await fetch(address, { method: 'POST', redirect: 'manual', headers, body, signal: AbortSignal.timeout(PATIENCE) });
  return { status: response.status, text: await response.text() };
};
/** `owned`: the owner put it there, so it may lead into their own network. */
export const sendTo = (owned: boolean): Send => (owned ? sendAnywhere : sendOut);

export interface Addressed { url: string; secret: string; owned: number }
/** What went wrong, or null. `line`: the same in words, for a chat. */
export async function tellAt({ url, secret, owned }: Addressed, id: string, told: object, line: string): Promise<string | null> {
  const chat = chatOf(url);
  const body = JSON.stringify(chat ? chat.says(line) : told);
  const at = String(Math.floor(Date.now() / 1000));
  const signed = createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${id}.${at}.${body}`).digest('base64');
  try {
    const headers = { 'Content-Type': 'application/json', 'User-Agent': 'Inkstone', ...(chat ? {} : { 'webhook-id': id, 'webhook-timestamp': at, 'webhook-signature': `v1,${signed}` }) };
    const { status, text } = await sendTo(owned === 1)(url, headers, body);
    if (status < 200 || status > 299) return `It answered ${status}`;
    // These say no with a 200.
    if (chat && /^https:\/\/open\./u.test(url)) {
      const { code = 0, msg = '' } = JSON.parse(text) as { code?: number; msg?: string };
      return code ? `It answered ${code} ${msg}`.trim().slice(0, 200) : null;
    }
    return null;
  } catch {
    return 'It did not answer';
  }
}
