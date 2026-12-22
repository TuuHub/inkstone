// `bun demo/speak.ts https://…/v1`: makes the readings the demo has not got yet,
// and throws away those it no longer needs. Any server will do that speaks the
// audio part of OpenAI's protocol and knows the voices in library.ts. What is
// there now was made with Kokoro 1.1, whose sound is free to use.

import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createApp } from '../src/server/app.ts';
import { configFrom } from '../src/server/config.ts';
import { Folder, openDatabase, pagesFrom } from '../src/server/machine.ts';
import { readTrack } from '../src/server/speech/sound.ts';
import { withCues } from '../src/shared/speech.ts';
import { fill } from './fill.ts';
import { SPEECH_HERE } from './library.ts';
import { keyOf, saidIn, SOUNDS, soundsHere, type Sounds } from './ready.ts';

const [service] = process.argv.slice(2);
if (!service) throw new Error('Say who reads: bun demo/speak.ts https://example.com/v1');
const ground = mkdtempSync(join(tmpdir(), 'inkstone-speak-'));
// The address belongs to nobody, so it is not looked up.
const app = createApp(configFrom({}, { SPEECH_INSIDE: SPEECH_HERE.address }), { db: openDatabase(':memory:'), ground: new Folder(ground), pages: pagesFrom(join(import.meta.dir, '../dist')) });
await fill(app);

const before = soundsHere();
const sounds: Sounds = {};
mkdirSync(SOUNDS, { recursive: true });
for (const { said, voice } of saidIn(app)) {
  const key = keyOf(said, voice);
  if (!before[key]) {
    const answer = await fetch(`${service}/audio/speech`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: SPEECH_HERE.models.custom, voice, input: withCues(said, () => ' '), response_format: 'mp3' }) });
    if (!answer.ok) throw new Error(`${answer.status} for “${said}”: ${await answer.text()}`);
    const track = readTrack(await answer.bytes());
    if (!track) throw new Error(`No MP3 for “${said}”`);
    const file = `${createHash('sha256').update(track.sound).digest('hex').slice(0, 16)}.mp3`;
    writeFileSync(join(SOUNDS, file), track.sound);
    before[key] = { file, seconds: Math.round(track.seconds * 1000) / 1000 };
    console.log(`${track.seconds.toFixed(1)} s  ${said.slice(0, 60).replaceAll('\n', ' ')}`);
  }
  sounds[key] = before[key];
}
writeFileSync(join(SOUNDS, 'sounds.json'), `${JSON.stringify(sounds, null, 1)}\n`);
const kept = new Set(Object.values(sounds).map(({ file }) => file));
for (const file of readdirSync(SOUNDS)) if (file.endsWith('.mp3') && !kept.has(file)) rmSync(join(SOUNDS, file));
rmSync(ground, { recursive: true, force: true });
process.exit(0);
