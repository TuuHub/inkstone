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
export const HUSH = 0.022;

export class Sound {
  #context: AudioContext | null = null;
  #out: AudioNode | null = null;
  readonly #made = new Map<SoundName, AudioBuffer>();
  #playing = 0;
  /** The one before, unless it is to ring on. */
  #before: GainNode | null = null;

  #open(): AudioContext {
    if (this.#context) return this.#context;
    const context = new AudioContext({ latencyHint: 'interactive' });
    // Many at once are to be dense, and not louder and louder.
    const press = new DynamicsCompressorNode(context, { threshold: -11, knee: 8, ratio: 5, attack: 0.004, release: 0.12 });
    press.connect(new GainNode(context, { gain: 0.7 })).connect(context.destination);
    this.#out = press;
    this.#context = context;
    return context;
  }

  /** `heat`: the hotter, the higher. */
  play(name: SoundName, heat = 0, loud = 1): void {
    if (this.#playing >= MOST) return;
    const context = this.#open();
    // A browser holds it back until a key was pressed, and a phone after it was away.
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    let buffer = this.#made.get(name);
    if (!buffer) {
      const points = WAVES[name]();
      buffer = new AudioBuffer({ length: points.length, sampleRate: RATE });
      buffer.copyToChannel(points, 0);
      this.#made.set(name, buffer);
    }
    const source = new AudioBufferSourceNode(context, { buffer, playbackRate: (0.93 + Math.random() * 0.14) * (1 + heat * 0.22) });
    const gain = new GainNode(context, { gain: loud });
    source.connect(gain).connect(this.#out!);
    // The next one takes its place, or many of them would be one long roar and not a blow each.
    this.#before?.gain.setTargetAtTime(0, context.currentTime, HUSH);
    this.#before = name === 'burst' ? null : gain;
    this.#playing++;
    source.onended = () => { this.#playing--; };
    source.start();
  }

  end(): void { void this.#context?.close().catch(() => undefined); this.#context = null; }
}
