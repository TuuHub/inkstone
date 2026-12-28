// A long text read out by Gemini, OpenAI or any service that speaks OpenAI's protocol, as one MP3.

export { offered, speak, SpeechError, type Fault, type Patience, type Reach, type Wish } from './makers.ts';
export { readAloud, type ReadOptions, type ReadPart } from './read.ts';
export { encodeMp3, joinMp3, readMp3, readWave, toMp3, type Sound, type Track } from './sound.ts';
export { CUES, pronounced, secondsOf, splitText, withCues, type Cue } from './text.ts';
export { LINES, lineOf, MAKERS, newestOf, priceOf, VOICES, type Line, type Maker, type Tone, type Voice } from './voices.ts';
