// What a blow sounds like: duang. Worked out here once and then played, each time
// a little higher or lower. There is no file to fetch, so it is there without a
// network too.

const RATE = 44_100;
const TURN = Math.PI * 2;

/** `seconds` of a sound, each point of it by its time. */
function wave(seconds: number, at: (t: number, noise: number) => number): Float32Array<ArrayBuffer> {
  const points = new Float32Array(Math.ceil(seconds * RATE));
  for (let n = 0; n < points.length; n++) {
    const t = n / RATE;
    // It ends in silence, or it would end with a click.
    points[n] = Math.tanh(at(t, Math.random() * 2 - 1)) * Math.min(1, (seconds - t) * 40);
  }
  return points;
}
/** A tone that falls from one height to another, faster or slower. */
const fall = (t: number, from: number, to: number, speed: number) => Math.sin(TURN * (to * t + ((from - to) / speed) * (1 - Math.exp(-speed * t))));
/** Metal on a spring: it wavers, and settles. */
const spring = (t: number, height: number, slow: number) => {
  const bent = t - (0.013 * Math.exp(-7 * t) * Math.cos(TURN * 15 * t)) / 1.6;
  return [[1, 0.6], [2.02, 0.3], [2.76, 0.2], [5.4, 0.07]].reduce((all, [part, loud]) => all + Math.sin(TURN * height * part! * bent) * loud! * Math.exp(-t * slow * (0.7 + part! * 0.3)), 0);
};

/** Low noise, as of something large that gives way. */
const rumble = () => { let low = 0; return (noise: number) => { low += (noise - low) * 0.045; return low * 5; }; };

export const WAVES = {
  hit: () => wave(0.42, (t, noise) => 2.2 * fall(t, 270, 54, 36) * Math.exp(-19 * t) + 0.7 * spring(t, 164, 13) + 1.1 * noise * Math.exp(-170 * t)),
  heavy: () => { const low = rumble(); return wave(0.95, (t, noise) => 2.6 * fall(t, 230, 38, 21) * Math.exp(-5.6 * t) + 1.05 * spring(t, 98, 4.6) + 1.2 * noise * Math.exp(-90 * t) + low(noise) * 0.9 * Math.exp(-6 * t)); },
  shatter: () => { let grain = 0; return wave(0.34, (t, noise) => { if (Math.random() < 0.012) grain = 1; grain *= 0.992; return noise * (0.95 * grain + Math.exp(-70 * t)) * Math.exp(-9 * t) + 0.9 * fall(t, 420, 70, 16) * Math.exp(-15 * t); }); },
  burst: () => { const low = rumble(); return wave(2.4, (t, noise) => 2.8 * fall(t, 180, 29, 7) * Math.exp(-2.1 * t) + 0.95 * spring(t, 73, 1.9) + 0.4 * spring(t, 219, 3) + 1.4 * noise * Math.exp(-28 * t) + low(noise) * 1.3 * Math.exp(-2.4 * t)); },
} as const;
export type SoundName = keyof typeof WAVES;

/** More at once than this is only noise. */
const MOST = 10;
/** So fast the one before makes room, in seconds. */
const HUSH = 0.022;
/** Whatever is struck, it is in tune: five notes that go with each other in any order, a low one first. */
const NOTES = [-5, -3, 0, 2, 4, 7, 9].map((half) => 2 ** (half / 12));

/** A small room, or it would sound as if there were nothing around it. */
function room(context: BaseAudioContext): ConvolverNode {
  const buffer = new AudioBuffer({ length: Math.ceil(0.7 * RATE), sampleRate: RATE, numberOfChannels: 2 });
  for (const side of [0, 1]) {
    const points = buffer.getChannelData(side);
    let dull = 0;
    for (let n = 0; n < points.length; n++) {
      const t = n / RATE;
      // The longer it goes on, the duller it is.
      dull += (Math.random() * 2 - 1 - dull) * (0.1 + 0.55 * Math.exp(-t * 14));
      points[n] = t < 0.011 ? 0 : dull * Math.exp(-t * 8.5);
    }
  }
  return new ConvolverNode(context, { buffer });
}

/** What all of it goes through, on its way out. */
export function wire(context: BaseAudioContext): AudioNode {
  // Many at once are to be dense, and not louder and louder.
  const press = new DynamicsCompressorNode(context, { threshold: -11, knee: 8, ratio: 5, attack: 0.004, release: 0.12 });
  press.connect(new GainNode(context, { gain: 0.85 })).connect(context.destination);
  const all = new GainNode(context);
  all.connect(press);
  // The low end stays dry, or the room would boom.
  all.connect(new BiquadFilterNode(context, { type: 'highpass', frequency: 170 })).connect(room(context)).connect(new GainNode(context, { gain: 0.3 })).connect(press);
  return all;
}

/** One sound at a time of the context, which is hushed by the next. */
export function strike(context: BaseAudioContext, out: AudioNode, { name, at, rate, loud, side, before }: { name: SoundName; at: number; rate: number; loud: number; side: number; before: GainNode | null }, made: Map<SoundName, AudioBuffer>): { source: AudioBufferSourceNode; gain: GainNode } {
  let buffer = made.get(name);
  if (!buffer) {
    const points = WAVES[name]();
    buffer = new AudioBuffer({ length: points.length, sampleRate: RATE });
    buffer.copyToChannel(points, 0);
    made.set(name, buffer);
  }
  const source = new AudioBufferSourceNode(context, { buffer, playbackRate: rate });
  const gain = new GainNode(context, { gain: loud });
  source.connect(gain).connect(new StereoPannerNode(context, { pan: Math.max(-1, Math.min(1, side)) })).connect(out);
  // The next one takes its place, or many of them would be one long roar and not a blow each.
  before?.gain.setTargetAtTime(0, at, HUSH);
  source.start(at);
  return { source, gain };
}

export class Sound {
  #context: AudioContext | null = null;
  #out: AudioNode | null = null;
  readonly #made = new Map<SoundName, AudioBuffer>();
  #playing = 0;
  /** The one before, unless it is to ring on. */
  #before: GainNode | null = null;
  #note = 2;

  /** `heat`: the hotter, the higher. `side`: from -1 on the left to 1 on the right. */
  play(name: SoundName, heat = 0, loud = 1, side = 0): void {
    if (this.#playing >= MOST) return;
    const context = this.#context ??= new AudioContext({ latencyHint: 'interactive' });
    const out = this.#out ??= wire(context);
    // A browser holds it back until a key was pressed, and a phone after it was away.
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    // Up or down by a note or two, as a tune goes, and never the same twice.
    const step = 1 + Math.floor(Math.random() * 2);
    this.#note += this.#note - step < 0 || (this.#note + step < NOTES.length && Math.random() < 0.5) ? step : -step;
    const rate = name === 'hit' ? NOTES[this.#note]! * (1 + heat * 0.12) : (0.97 + Math.random() * 0.06) * (1 + heat * 0.12);
    const { source, gain } = strike(context, out, { name, at: context.currentTime, rate, loud, side, before: this.#before }, this.#made);
    this.#before = name === 'burst' ? null : gain;
    this.#playing++;
    source.onended = () => { this.#playing--; };
  }

  end(): void { void this.#context?.close().catch(() => undefined); this.#context = null; }
}
