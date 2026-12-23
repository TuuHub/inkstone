// A reading in the text it belongs to: a player that needs nothing but a
// browser, on any theme. `/speech.js` makes more of it where a page takes that.

import { escapeHtml } from '../../shared/blocks/safe.ts';
import type { Audio } from '../../shared/speech.ts';
import type { PublishedText } from '../release.ts';

export const SPEECH = 'speech';
/** Whoever listens is told that nobody is speaking, in the language of the text. */
export const labelOf = (lang: string): string => (/^zh-(?:hant|tw|hk|mo)/iu.test(lang) ? 'AI 朗讀' : /^zh/iu.test(lang) ? 'AI 朗读' : /^ja/iu.test(lang) ? 'AI 音声' : 'AI narration');

function player({ url, parts }: Audio, lang: string): string {
  const said = JSON.stringify(parts.map(({ from, to, begins }) => [from, to, begins]));
  return `<figure class="ink-speech" data-speech="${escapeHtml(said)}" style="margin:0 0 2em"><figcaption style="margin:0 0 .5em;text-align:start">${labelOf(lang)}</figcaption><audio controls preload="none" src="${escapeHtml(url)}" style="display:block;width:100%"></audio></figure>`;
}

/** The text with this reading and no other. Without one, with none. */
export function withAudio<Text extends Pick<PublishedText, 'html' | 'blocks' | 'audio'>>(text: Text, audio: Audio | null, lang: string, shown: boolean): Text {
  const { audio: _, ...rest } = text;
  const old = text.blocks?.find(({ name }) => name === SPEECH);
  const cut = old ? old.at[1] - old.at[0] : 0;
  const html = old ? text.html.slice(0, old.at[0]) + text.html.slice(old.at[1]) : text.html;
  const blocks = text.blocks?.filter((block) => block !== old).map((block) => ({ ...block, at: (old && block.at[0] >= old.at[1] ? [block.at[0] - cut, block.at[1] - cut] : block.at) as [number, number] }));
  if (!audio) return { ...rest, html, blocks } as Text;
  // What went out before texts had parts has no place to put it in.
  if (!shown || !blocks) return { ...rest, html, blocks, audio } as Text;
  const own = player(audio, lang);
  return {
    ...rest, audio, html: own + html,
    blocks: [
      { name: SPEECH, at: [0, own.length], source: '', plain: `<p><a href="${escapeHtml(audio.url)}">${labelOf(lang)}</a></p>` },
      ...blocks.map((block) => ({ ...block, at: [block.at[0] + own.length, block.at[1] + own.length] as [number, number] })),
    ],
  } as Text;
}
