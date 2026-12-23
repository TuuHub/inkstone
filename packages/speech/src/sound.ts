// Sound as readers get it. Makers send waves of any kind or MP3; everything is
// kept as MP3, which every browser and feed reader plays, and whose pieces can
// be put behind one another without making them again.

/** Bits a second. Plenty for a voice. */
const KBITS = 64;
const STEP = 1152 * 16;

export interface Sound { mp3: Uint8Array; seconds: number }

export const joined = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const whole = new Uint8Array(parts.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of parts) { whole.set(part, at); at += part.length; }
  return whole;
};
const word = (bytes: Uint8Array, at: number, letters: string) => [...letters].every((letter, index) => bytes[at + index] === letter.charCodeAt(0));

// --- Waves ---------------------------------------------------------------------------

/** Lets others have a turn: a long text takes a second or two. */
const rest = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });

/** `pcm`: 16 bits each, the lower half first, one channel. */
export async function encodeMp3(pcm: Uint8Array, rate: number): Promise<Uint8Array> {
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const all = Int16Array.from({ length: Math.floor(pcm.length / 2) }, (_, index) => view.getInt16(index * 2, true));
  // It is large, and only needed where sound comes in as waves.
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const encoder = new Mp3Encoder(1, rate, KBITS);
  const out: Uint8Array[] = [];
  const add = (piece: Int8Array | Uint8Array) => { if (piece.length) out.push(new Uint8Array(piece.buffer, piece.byteOffset, piece.byteLength).slice()); };
  for (let at = 0; at < all.length; at += STEP) {
    add(encoder.encodeBuffer(all.subarray(at, at + STEP)));
    if (at % (STEP * 8) === 0) await rest();
  }
  add(encoder.flush());
  return joined(out);
}

/** What MP3 can hold. Anything else is brought to 24 kHz. */
const RATES = [48000, 44100, 32000, 24000, 22050, 16000];

/** A wave file, or null when it is not one that can be read. Several channels become one. */
export function readWave(bytes: Uint8Array): { pcm: Uint8Array; rate: number } | null {
  if (!word(bytes, 0, 'RIFF') || !word(bytes, 8, 'WAVE')) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let form: { kind: number; channels: number; rate: number; bits: number } | null = null;
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true);
    if (word(bytes, at, 'fmt ') && at + 24 <= bytes.length) {
      const kind = view.getUint16(at + 8, true);
      form = { kind: kind === 0xfffe && at + 34 <= bytes.length ? view.getUint16(at + 32, true) : kind, channels: view.getUint16(at + 10, true), rate: view.getUint32(at + 12, true), bits: view.getUint16(at + 22, true) };
    } else if (word(bytes, at, 'data')) {
      if (!form?.channels || !form.rate) return null;
      const { kind, channels, bits, rate } = form;
      const read = kind === 1 && bits === 16 ? (place: number) => view.getInt16(place, true)
        : kind === 1 && bits === 24 ? (place: number) => view.getInt16(place + 1, true)
          : kind === 3 && bits === 32 ? (place: number) => Math.max(-1, Math.min(1, view.getFloat32(place, true))) * 32767 : null;
      if (!read) return null;
      const from = at + 8;
      const wide = channels * bits / 8;
      // One that is sent as it is made does not know how long it will be.
      const count = Math.floor(Math.min(size, bytes.length - from) / wide);
      const own = (index: number) => { let sum = 0; for (let channel = 0; channel < channels; channel += 1) sum += read(from + index * wide + channel * bits / 8); return sum / channels; };
      const to = RATES.includes(rate) ? rate : 24000;
      const pcm = new DataView(new ArrayBuffer(Math.floor(count * to / rate) * 2));
      for (let index = 0; index < pcm.byteLength / 2; index += 1) {
        const place = index * rate / to;
        const low = Math.floor(place);
        const value = to === rate ? own(index) : own(low) + (own(Math.min(low + 1, count - 1)) - own(low)) * (place - low);
        pcm.setInt16(index * 2, Math.round(value), true);
      }
      return { pcm: new Uint8Array(pcm.buffer), rate: to };
    }
    at += 8 + size + (size % 2);
  }
  return null;
}

// --- MP3 -------------------------------------------------------------------------------

const BITS = [[0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]] as const;

interface Frame { at: number; size: number; samples: number; rate: number; mono: boolean; old: boolean }
/** The piece that begins at `at`, or null when none does. */
function frameAt(bytes: Uint8Array, at: number): Frame | null {
  const [a = 0, b = 0, c = 0, d = 0] = bytes.subarray(at, at + 4);
  const version = (b >> 3) & 3;
  if (a !== 0xff || (b & 0xe0) !== 0xe0 || version === 1 || ((b >> 1) & 3) !== 1) return null;
  const old = version === 3;
  const kbits = BITS[old ? 0 : 1][c >> 4];
  const base = [44100, 48000, 32000][(c >> 2) & 3];
  if (!kbits || !base) return null;
  const rate = old ? base : version === 2 ? base / 2 : base / 4;
  const samples = old ? 1152 : 576;
  return { at, size: Math.floor(samples / 8 * kbits * 1000 / rate) + ((c >> 1) & 1), samples, rate, mono: (d >> 6) === 3, old };
}
const sides = ({ old, mono }: Frame) => 4 + (old ? (mono ? 17 : 32) : mono ? 9 : 17);
/** Says how long the whole is, and holds no sound. */
const tells = (bytes: Uint8Array, frame: Frame) => ['Xing', 'Info'].some((name) => word(bytes, frame.at + sides(frame), name)) || word(bytes, frame.at + 36, 'VBRI');

export interface Track { sound: Uint8Array; frames: Frame[]; seconds: number }
/** Only what sounds: no covers, no names, nothing about a whole that it will be a part of. Null when it is not MP3. */
export function readMp3(bytes: Uint8Array): Track | null {
  let at = 0;
  if (word(bytes, 0, 'ID3')) at = 10 + ((bytes[6]! & 127) << 21 | (bytes[7]! & 127) << 14 | (bytes[8]! & 127) << 7 | (bytes[9]! & 127));
  const frames: Frame[] = [];
  while (at + 4 <= bytes.length) {
    const frame = frameAt(bytes, at);
    // The first has another behind it, or it is only bytes that look like one.
    if (!frame || (!frames.length && at + frame.size + 4 <= bytes.length && !frameAt(bytes, at + frame.size))) {
      if (frames.length || at > 1 << 16) break;
      at += 1;
      continue;
    }
    if (at + frame.size > bytes.length) break;
    if (frames.length || !tells(bytes, frame)) frames.push(frame);
    at += frame.size;
  }
  if (!frames.length) return null;
  let to = 0;
  const own = frames.map((frame) => { const now = { ...frame, at: to }; to += frame.size; return now; });
  return { sound: joined(frames.map((frame) => bytes.subarray(frame.at, frame.at + frame.size))), frames: own, seconds: frames.reduce((sum, { samples, rate }) => sum + samples / rate, 0) };
}

/** Sound of any kind makers send, as it is kept. Null when it is none. `raw`: how fast bare samples are, when they are that. */
export async function toMp3(bytes: Uint8Array, raw: number | null = null): Promise<Sound | null> {
  const wave = raw ? { pcm: bytes, rate: raw } : readWave(bytes);
  const track = readMp3(wave ? await encodeMp3(wave.pcm, wave.rate) : bytes);
  return track && { mp3: track.sound, seconds: track.seconds };
}

/**
 * One MP3 behind another without making them again, with so many seconds of `pause` between, and a table on top by which
 * a player can jump. Says from when to when each is heard. All have to be of one kind, as they are from one voice.
 */
export async function joinMp3(sounds: Uint8Array[], { pause = 0.45 }: { pause?: number } = {}): Promise<Sound & { times: [number, number][] }> {
  const tracks = sounds.map((sound) => readMp3(sound)).filter((track) => track !== null);
  const first = tracks[0]?.frames[0];
  if (!first) throw new Error('There is nothing to hear');
  const quiet = first.mono && pause > 0 ? readMp3(await encodeMp3(new Uint8Array(Math.round(first.rate * pause) * 2), first.rate)) : null;
  const row = tracks.flatMap((track, index) => (index && quiet ? [quiet, track] : [track]));
  const times: [number, number][] = [];
  let now = 0;
  for (const track of row) { if (track !== quiet) times.push([now, now + track.seconds]); now += track.seconds; }
  const sound = joined(row.map((track) => track.sound));
  return { mp3: joined([heading(sound, first, row, now), sound]), seconds: now, times };
}

/** A silent piece on top that says how long it is and what lies where, or a browser has to guess when somebody jumps. */
function heading(sound: Uint8Array, like: Frame, row: Track[], seconds: number): Uint8Array {
  // The smallest that has room for it.
  const about = sides(like) + 4 + 4 + 4 + 4 + 100;
  const head = sound.slice(like.at, like.at + 4);
  let bits = 1;
  for (; bits < 15; bits += 1) {
    head[2] = (bits << 4) | (head[2]! & 0b1100);
    if (frameAt(head, 0)!.size >= about) break;
  }
  // Without a sum to check, which would be wrong now.
  head[1]! |= 1;
  const frame = new Uint8Array(frameAt(head, 0)!.size);
  frame.set(head);
  const view = new DataView(frame.buffer);
  const at = sides(like);
  for (const [index, letter] of [...'Xing'].entries()) frame[at + index] = letter.charCodeAt(0);
  view.setUint32(at + 4, 0b111);
  view.setUint32(at + 8, row.reduce((sum, { frames }) => sum + frames.length, 0));
  const size = frame.length + sound.length;
  view.setUint32(at + 12, size);
  let [time, place, step] = [0, frame.length, 0];
  for (const { frames } of row) for (const one of frames) {
    while (step < 100 && time >= seconds * step / 100) { frame[at + 16 + step] = Math.min(255, Math.floor(place / size * 256)); step += 1; }
    time += one.samples / one.rate;
    place += one.size;
  }
  for (; step < 100; step += 1) frame[at + 16 + step] = 255;
  return frame;
}
