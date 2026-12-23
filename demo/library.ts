// What stands around the demo's posts: who writes, where things are kept, and
// what an agent and a guest have said. The posts themselves are in `posts`.

import type { SettingsFields, SpaceFields, TagFields } from '../src/shared/model.ts';
import type { Song } from '../src/shared/outside.ts';
import type { Says } from '../src/shared/says.ts';

/** Somebody who writes along in the public demo: colleague.ts. */
export const WREN = 'p_0e4a7c52-6b1d-4f38-9c27-5a8e13d0b964';
/** The name says it wherever it stands: at the caret, in the margin, on the face. */
export const WREN_HERE = { zh: 'Wren（演示）', en: 'Wren (demo)', email: 'wren@example.com', avatar: '/face/7.svg' };

export const SETTINGS_HERE: Partial<SettingsFields> = {
  name: 'Rain Check', languages: ['zh', 'en'], music: true, credits: true, comments: true,
  authors: [
    { id: 'demo-yan', name: '阿檐', url: '', avatar: '', bio: '住过几座多雨的城市。', person: 'owner' },
    { id: 'demo-moss', name: 'Moss Keller', url: 'https://example.com/moss', avatar: '', bio: 'Keeps a bucket on the roof.' },
    { id: 'demo-wren', name: 'Wren', url: '', avatar: '', bio: '', person: WREN },
  ],
};
export const OWNER_HERE = { name: '阿檐', email: 'yan@example.com', avatar: 'cat-face.jpg' };

/** By the folder their posts are in. `en`: its name for whoever reads English. */
export const SPACES: Record<string, { id: string; en?: string; set: Partial<SpaceFields> }> = {
  notes: { id: 'demo-notes', en: 'Notes', set: { name: '笔记', icon: '🌧️', kind: 'notes', order: 1 } },
  diary: { id: 'demo-diary', en: 'Diary', set: { name: '日记', kind: 'notes', sort: 'date', order: 2 } },
  gauge: { id: 'demo-gauge', set: { name: 'The Gauge', icon: '🪣', kind: 'site', order: 3 } },
  manual: { id: 'demo-manual', set: { name: 'Gauge Manual', kind: 'site', sort: 'hand', order: 4 } },
};

/** Which page says how things are written in a space, by the space. */
export const CONVENTIONS: Record<string, string> = { default: 'demo-note-conventions' };

/** What the site of The Gauge says of itself: every week has two numbers it shows in a chart. */
export const GAUGE_SAYS: Says = {
  at: 'https://gauge.example.com/.well-known/inkstone.json',
  fields: [
    { key: 'rain', label: 'Rain, mm', type: 'number', min: 0, required: true },
    { key: 'wettest', label: 'Wettest day', type: 'choice', options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
  ],
};

export const TAGS: (TagFields & { slug: string })[] = [
  { slug: 'rain', name: '雨', 'name:en': 'Rain' },
  { slug: 'field-notes', name: '手记', 'name:en': 'Field notes' },
  { slug: 'workshop', name: '工具间', 'name:en': 'Workshop' },
  { slug: 'umbrellas', name: '伞', 'name:en': 'Umbrellas' },
  { slug: 'tin-roofs', name: '铁皮屋顶', 'name:en': 'Tin roofs' },
];

/** Who reads the posts out. What they said lies in `speech`: see speak.ts. */
export const SPEECH_HERE = {
  maker: 'custom', address: 'https://speech.example.com/v1', models: { custom: 'kokoro' }, voices: { custom: 'zf_001' },
  // A village no voice knows.
  says: [['Mawsynram', 'Mousin ram']],
};
/** Texts there is a reading of. `out`: made already, and heard by readers. The others have it once somebody asks for it. */
export const READINGS: { post: string; lang: string; voice?: string; out?: true }[] = [
  { post: 'demo-rain', lang: 'zh', out: true },
  { post: 'demo-rain', lang: 'en', voice: 'af_maple', out: true },
  { post: 'demo-changed', lang: 'en', voice: 'af_maple' },
  { post: 'demo-revising', lang: 'en', voice: 'af_maple' },
  { post: 'demo-ready', lang: 'zh' },
];
/** What the settings offer to try a voice with, in both languages. */
export const TRIED = ['每一滴雨，都是一百万次没有错过。', 'Every drop of rain is a million times of not having missed each other.'];
/** A place that hears of each post, and a repository that is given each. Neither is there: demo/elsewhere.ts answers for both. */
export const LISTENER = 'https://hooks.example.com/rain-check';
export const REPOSITORY = { address: 'https://git.example.com/rain-check/site', key: 'demo' };

/** What Apple's catalogue says of it, so that nobody has to be asked. */
export const SONGS: Song[] = [{
  id: '1481992568', title: '24 Préludes, Op. 28: No. 15 in D-Flat Major. Sostenuto "Raindrop"', artist: 'Lang Lang', album: 'Piano Book (Encore Edition)', year: '2019',
  artwork: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/e9/36/e6/e936e6db-2f0d-6a89-e12e-f7b116fdbb70/19UMGIM71917.rgb.jpg/200x200bb.jpg',
  preview: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/40/f7/42/40f74280-fd24-52c9-47d4-8337c5c58343/mzaf_6389239146424341879.plus.aac.p.m4a',
  url: 'https://music.apple.com/us/album/24-pr%C3%A9ludes-op-28-no-15-in-d-flat-major-sostenuto-raindrop/1481992380?i=1481992568',
}];

/** The post that says what Inkstone does. Whoever comes in for the first time begins there. */
export const FIRST = 'demo-start';

/** What an agent does once everything is there, as it would over MCP. */
export const AGENT = 'Drizzle';
/** Others that work on the same texts, so that there is a crowd somewhere. */
export const MORE_AGENTS = ['Puddle', 'Barometer', 'Eaves'];
export const AGENT_DOES: { by?: string; name: string; arguments: Record<string, unknown> }[] = [
  // Out already, and changed since by somebody else than the owner.
  { name: 'edit_post', arguments: { post: 'demo-changed', edits: [{ find: 'On the third night I bought earplugs.', replace: 'On the third night I bought earplugs.\n\nOn the seventh I slept without them, and missed it when it stopped.' }] } },
  { by: 'Puddle', name: 'edit_post', arguments: { post: 'demo-changed', edits: [{ find: 'to hear what everybody writes songs about', replace: 'to hear for myself what the songs are about' }] } },
  { by: 'Puddle', name: 'set_post', arguments: { post: 'demo-changed', excerpt: 'Four stars for sound, one for sleep, none for the gutter.' } },
  { by: 'Barometer', name: 'set_post', arguments: { post: 'demo-changed', tags: ['Tin roofs', 'Field notes'] } },
  { name: 'set_post', arguments: { post: 'demo-forty', excerpt: 'A log of a wet spring, a heading a day.' } },
  { by: 'Puddle', name: 'set_post', arguments: { post: 'demo-forty', seo_title: 'Forty days of rain' } },
  // One matter in three posts, to be looked over as one.
  ...Object.entries({
    'demo-ready': '四路车、面馆门口、同一个秋天：十二把伞是怎么不见的。',
    'demo-revising': 'A tenant, a bucket that holds four hours of rain, and a roof that still leaks.',
    'demo-someday': 'Four hundred gutters in one old town, and eleven of them walked so far.',
  }).map(([post, seo_description]) => ({ by: 'Barometer', name: 'set_post', arguments: { post, seo_description, why: 'Search descriptions for the drafts' } })),
  { by: 'Eaves', name: 'add_comment', arguments: { post: 'demo-changed', text: 'Is it one week or seven nights? The text says both.' } },
  { by: 'Puddle', name: 'add_comment', arguments: { post: 'demo-changed', text: 'The search title is longer than most results show.' } },
  { name: 'add_comment', arguments: { post: 'demo-asked', on: 'petrichor', text: 'The word is from 1964, by two Australian chemists. Worth half a sentence?' } },
  { name: 'add_comment', arguments: { post: 'demo-asked', text: 'I like where this ends. The title could stop there too: “Before”.' } },
  { name: 'suggest_edits', arguments: { post: 'demo-asked', edits: [
    { find: 'his sign and and lights', replace: 'his sign and lights', why: '“and” is there twice.' },
    { find: 'The dogs knew an hour ago.', replace: 'The dogs **knew** an hour ago.' },
  ] } },
  { name: 'suggest_edits', arguments: { post: FIRST, edits: [{ find: '昨天夜里的雨下得非常非常大。', replace: '昨天夜里的雨，盖过了整条街的声音。', why: '写听见的，比写有多大更具体' }] } },
  { name: 'suggest_edits', arguments: { post: FIRST, lang: 'en', edits: [{ find: 'Last night the rain was very, very heavy.', replace: 'Last night the rain drowned out the whole street.', why: 'What was heard says more than how heavy it was' }] } },
  { name: 'publish_post', arguments: { post: 'demo-asked', note: 'One typo left, see the suggestion. Otherwise ready.' } },
];
/** What it asks the owner for: these two are done only once somebody says yes. */
export const AGENT_ASKS = [
  { name: 'set_settings', arguments: { name: 'Rain Check Weekly' } },
  { name: 'delete', arguments: { post: 'demo-archived' } },
];
export const ANSWERS = [{ post: 'demo-asked', quote: 'petrichor', text: 'Half a sentence, yes. Not more.' }];
export const GUEST = {
  post: 'demo-note-lines',
  zh: { name: '路过的人', on: '伞是一小块可以带走的屋檐', text: '这句可以用。' },
  en: { name: 'Somebody passing', on: 'An umbrella is a small piece of roof', text: 'This one works.' },
};
/** Somebody who may comment on the site's posts, and asks its owner something. */
export const FRIEND = {
  post: 'demo-ready',
  zh: { name: '小满', on: '第二把其实没有丢，是借出去了。', text: '在我这儿。上周这边难得下了一场雨，我撑着它出去走了一圈。要还给你吗？' },
  en: { name: 'Xiaoman', on: 'The second was not lost, only lent.', text: 'I have it. It rained here last week, for once, and I took it out for a walk. Do you want it back?' },
};

/** Something long, to scroll through: forty days, a heading each. */
export function fortyDays(): string {
  const skies = ['Grey from edge to edge.', 'A bright line in the west, gone by ten.', 'Low cloud, sitting on the chimneys.', 'It rained before anybody was up, and went on.', 'Drizzle, the kind that you only see against a dark door.'];
  const streets = ['The baker has put a mat out, and then a second mat for the first one.', 'Someone went by under a tablecloth.', 'The bus came with its lights on and nobody in it.', 'Children have given the big puddle a name.', 'The post was wet, and only the ink on the bills held.', 'A chair stood in the road and was let be.', 'Two people shared an umbrella too small for one.'];
  const roofs = ['The leak over the stairs has moved a step down.', 'I emptied the bucket twice.', 'The gutter holds.'];
  const of = (list: string[], day: number) => list[day % list.length]!;
  return Array.from({ length: 40 }, (_, index) => {
    const day = index + 1;
    return [`## Day ${day}`, `${of(skies, day * 2)} ${of(streets, day * 3)}`, `${of(roofs, day)} ${of(streets, day * 3 + 4)} ${(day * 37) % 61} mm since yesterday.`, ...(day % 8 ? [] : ['> Still.'])].join('\n\n');
  }).join('\n\n');
}
