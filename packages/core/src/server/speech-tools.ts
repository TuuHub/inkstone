// Reading out, for agents: how a text sounds stretch by stretch, and making it.
// Whose service is asked, where it is and its key are the owner's alone, and
// neither the key nor the address is told.

import { inLang, langsOf, type Post } from '../shared/model.ts';
import { CUES } from '../../../speech/src/text.ts';
import { VOICES } from '../../../speech/src/voices.ts';
import { READS, type Choice, type Reading, type Trouble } from '../shared/speech.ts';
import { may, type Agent } from './auth.ts';
import type { Config } from './config.ts';
import { Mistake } from './mistake.ts';
import type { Releases } from './release.ts';
import type { PartChange, Speech } from './speech/index.ts';
import { flag, list, string, type Input, type Tool } from './tool.ts';

export interface Desk {
  speech: Speech;
  releases: Releases;
  config: Config;
  post: (input: Input, agent: Agent) => Post;
  lang: (input: Input, post: Post) => string;
}

/** `now`: which one that is, of a name that always means the newest. */
interface Model { model: string; always_the_newest?: boolean; now?: string }

const TROUBLE: Record<Trouble['kind'], string> = {
  key: 'The service turned the key down. The owner can put in another under Settings, Speech.',
  missing: 'No service is set up. The owner can do that under Settings, Speech.',
  limit: 'The limit for this month is reached. The owner can raise it under Settings, Speech.',
  full: 'There is no room for more files here. Whoever runs the server can make some.',
  busy: 'The service takes no more right now. Try again later.',
  inside: 'The address is inside this network. Whoever runs the server can allow it.',
  unreachable: 'The service does not answer.',
  strayed: 'The voice said something else than the text. Try again, or make the stretch shorter.',
  demo: 'This is a demo, which only has readings made in advance, of its own posts as they came.',
  other: 'The service could not do it.',
};
const troubleOf = ({ kind, said }: Trouble) => `${TROUBLE[kind]}${said ? ` It says: ${said}` : ''}`;

export function speechTools({ speech, releases, config, post: postOf, lang: langOf }: Desk, agent: Agent): Tool[] {
  const { choice } = speech;
  const of = (input: Input) => {
    const post = postOf(input, agent);
    const lang = langOf(input, post);
    if (!langsOf(post).includes(lang)) throw new Mistake('The post does not come in this language.');
    return { post, lang };
  };
  const absolute = (url: string | null) => url && new URL(url, config.origin).href;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  const describe = (post: Post, lang: string) => {
    const now: Reading = speech.reading(post, lang);
    const readers = releases.heard(post, lang);
    return {
      title: inLang(post, 'title', lang), lang, voice: now.voice || choice.voices[choice.maker], style: now.style || choice.style,
      parts: now.parts.map(({ source, own, behind, style, skip, stand, url, seconds }, part) => ({
        part, text: source, ...(own === null ? {} : { spoken: own }), ...(behind ? { note: 'The text was changed at words that `spoken` has otherwise. Look whether it still fits.' } : {}), ...(style ? { style } : {}), ...(skip ? { skip } : {}),
        state: ({ made: 'made', old: 'changed since it was made', none: 'not made', making: 'being made' } as const)[stand], seconds: Math.round(seconds), ...(url ? { audio: absolute(url) } : {}),
      })),
      left: { ...now.left, seconds: Math.round(now.left.seconds), ...(now.left.cost === null ? {} : { cost: round(now.left.cost) }) },
      ...(now.whole ? { audio: absolute(now.whole.url), seconds: Math.round(now.whole.seconds) } : {}),
      ...(readers ? { readers_have: ({ none: 'no reading', same: 'this reading', other: 'not this reading yet' } as const)[readers] } : {}),
      ...(now.trouble ? { trouble: troubleOf(now.trouble) } : {}),
    };
  };
  const setup = () => {
    const { choice } = speech;
    const { spent, tries, models } = speech.settings(false);
    return {
      ready: speech.ready, service: choice.maker, model: choice.models[choice.maker], models: [...models.lines.map(({ id, now }): Model => ({ model: id, always_the_newest: true, now })), ...models.fixed.map((id): Model => ({ model: id }))],
      voice: choice.voices[choice.maker], voices: VOICES[choice.maker].map(({ id, tone }) => ({ voice: id, sounds: tone.toLowerCase() })),
      style: choice.style, pronunciation: choice.says.map(([written, spoken]) => ({ written, spoken })), reads: choice.reads, make_on_publish: choice.auto, player: choice.player,
      this_month: { minutes: round(spent.seconds / 60), dollars: round(spent.cost), limit: choice.limit || null },
      tries: tries.slice(0, 5).map(({ text, voice, style, url }) => ({ text, voice, style, audio: absolute(url) })),
    };
  };
  const whole = () => { if (agent.spaces !== null) throw new Mistake('This is for the whole library, and you may only work in some spaces of it.'); };

  return [
    {
      name: 'read_speech',
      description: 'How a post is read out: its stretches in order, what is said for each, which are made, and what the rest would cost in dollars. Without a post: the voice, the style and the rest of what holds for all of them.',
      needs: 'read',
      properties: { post: string('The post or note: its id, its slug, or its title.'), lang: string('Its own language when left out.') },
      run: (input) => { if (input.post === undefined) return setup(); const { post, lang } = of(input); return describe(post, lang); },
    },
    {
      name: 'edit_speech',
      description: `Says how a post is to be read out. The text stays as it is. Makes nothing and costs nothing. In spoken words, directions stand in brackets: ${Object.values(CUES).map((names) => `[${names.at(-1)}]`).join(' ')}.`,
      needs: 'write',
      properties: {
        post: string('The post or note: its id, its slug, or its title.'), lang: string('Its own language when left out.'),
        voice: string('For this post. Empty for the usual one.'), style: string('How to read this post, in words. Empty for the usual style.'),
        parts: list('Stretches to change.', {
          type: 'object', required: ['part'],
          properties: { part: { type: 'integer', description: 'Its number from read_speech.' }, text: string('Its text from read_speech, to be sure it is still the one.'), spoken: string('What is said in place of the text. Empty for the text itself.'), style: string('How to read this stretch.'), skip: flag('Leaves it out.') },
        }),
      },
      required: ['post'],
      run: (input) => {
        const { post, lang } = of(input);
        const change = (what: Parameters<Speech['change']>[2]) => {
          const bad = speech.change(post, lang, what);
          if (bad === 'gone') throw new Mistake('The text was changed since you read it. Ask read_speech again.');
          if (bad) throw new Mistake(bad === 'voice' ? 'There is no such voice. read_speech without a post names them.' : `The value for "${bad}" cannot be used.`);
        };
        const { parts: now } = speech.reading(post, lang);
        const wanted = (Array.isArray(input.parts) ? input.parts as { part: number; text?: string; spoken?: string; style?: string; skip?: boolean }[] : []).map(({ part, text, spoken, style, skip }): PartChange => {
          const there = now[Number(part)];
          if (!there || (text !== undefined && text !== there.source)) throw new Mistake('The text was changed since you read it. Ask read_speech again.');
          return { at: Number(part), source: there.source, own: spoken === undefined ? undefined : spoken || null, style, skip };
        });
        if (input.voice !== undefined || input.style !== undefined) change({ voice: input.voice, style: input.style });
        for (const part of wanted) change({ part });
        return describe(post, lang);
      },
    },
    {
      name: 'make_speech',
      description: 'Reads a post out: what is not made yet, or only the stretches named. This spends the owner\'s money, so ask before you do, with the cost from read_speech. With out, readers of a post that is published get the reading, once it is whole. Waits until it is done.',
      // Until there is an ability of its own for it.
      needs: 'manage',
      outside: true,
      properties: {
        post: string('The post or note: its id, its slug, or its title.'), lang: string('Its own language when left out.'),
        parts: list('Only these, by their numbers from read_speech.', { type: 'integer' }), again: flag('With parts: another reading of what is there already.'),
        out: flag('Gives it to readers of a post that is out. Its words stay as they are.'),
      },
      required: ['post'],
      run: async (input) => {
        const { post, lang } = of(input);
        if (input.out === true && !may(agent, 'publish')) throw new Mistake('You may not publish here.');
        await speech.start(post, lang, agent.name, { only: Array.isArray(input.parts) ? input.parts.map(Number) : undefined, again: input.again === true });
        await speech.gather(post, lang);
        const given = input.out === true && langsOf(post).includes(lang) ? await releases.sound(post.id) : null;
        return { ...describe(post, lang), ...(given === null ? {} : { given_to_readers: given || releases.heard(post, lang) === 'same' }) };
      },
    },
    {
      name: 'set_speech',
      description: 'Sets the voice, the style and the rest of how all posts are read out, or reads a line out to hear how that sounds. The service, its address and its key are the owner\'s to set.',
      needs: 'manage',
      outside: true,
      properties: {
        model: string('One of those read_speech names.'), voice: string('One of those read_speech names.'), style: string('How to read, in words: tone, pace, pauses.'),
        pronunciation: list('Words that are said otherwise than written. Replaces the list.', { type: 'object', properties: { written: string('As in the text.'), spoken: string('As it is said.') }, required: ['written', 'spoken'] }),
        reads: { type: 'object', description: 'What is read besides the paragraphs.', properties: Object.fromEntries(READS.map((name) => [name, { type: 'boolean' }])) },
        make_on_publish: flag('Makes what is missing whenever a post goes out.'), player: string('Where readers find it: at the start of the text, or wherever the site puts it.', { enum: ['start', 'site'] }),
        try: string('A line to read out with the voice and style given, or the usual ones. Nothing is set then. It costs as much as any other.'),
      },
      run: async (input) => {
        whole();
        const { model, voice, style, reads, player } = input;
        if (input.try !== undefined) {
          const made = await speech.try({ text: String(input.try).slice(0, 500), voice: voice === undefined ? undefined : String(voice), style: style === undefined ? undefined : String(style) }, agent.name);
          if ('trouble' in made) throw new Mistake(troubleOf(made.trouble));
          return { audio: absolute(speech.settings(false).tries[0]!.url) };
        }
        if (voice !== undefined && choice.maker !== 'custom' && !VOICES[choice.maker].some(({ id }) => id === voice)) throw new Mistake('There is no such voice. read_speech names them.');
        const set: Partial<Record<keyof Choice, unknown>> = {
          ...(model === undefined ? {} : { models: { [choice.maker]: model } }), ...(voice === undefined ? {} : { voices: { [choice.maker]: voice } }), ...(style === undefined ? {} : { style }), ...(reads === undefined ? {} : { reads }), ...(player === undefined ? {} : { player }),
          ...(input.make_on_publish === undefined ? {} : { auto: input.make_on_publish }),
          ...(Array.isArray(input.pronunciation) ? { says: (input.pronunciation as { written: string; spoken: string }[]).map(({ written, spoken }) => [written, spoken]) } : {}),
        };
        const bad = await speech.choose(set, false);
        if (bad) throw new Mistake(`The value for "${bad}" cannot be used.`);
        return setup();
      },
    },
  ];
}
