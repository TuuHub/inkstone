import { useEffect, useRef, useState } from 'react';
import { CloudLightning, CloudRain, Droplet, Pause, Play, Wind } from 'lucide-react';

const LANG = 'zh';
const SAY = {
  zh: { play: '听', pause: '停', rain: '雨', drip: '檐下的水滴', wind: '风', thunder: '远处的雷' },
  en: { play: 'Listen', pause: 'Pause', rain: 'Rain', drip: 'Drops off the eave', wind: 'Wind', thunder: 'Thunder, far off' },
}[LANG];
const TRACKS = [['rain', CloudRain, 60], ['drip', Droplet, 45], ['wind', Wind, 20], ['thunder', CloudLightning, 15]];

/** All of it is made here, out of noise. `levels` gives each its loudness. */
function weather(levels) {
  const context = new AudioContext();
  const noise = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let at = 0; at < data.length; at += 1) data[at] = Math.random() * 2 - 1;
  const from = (type, frequency, q = 0.7) => {
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    const filter = new BiquadFilterNode(context, { type, frequency, Q: q });
    source.connect(filter);
    source.start(0, Math.random() * 4);
    return filter;
  };
  const gains = Object.fromEntries(TRACKS.map(([name]) => { const gain = new GainNode(context, { gain: 0 }); gain.connect(context.destination); return [name, gain]; }));

  from('highpass', 1800).connect(new GainNode(context, { gain: 0.16 })).connect(gains.rain);
  from('lowpass', 500).connect(new GainNode(context, { gain: 0.12 })).connect(gains.rain);
  const gust = from('bandpass', 420, 2.5);
  gust.connect(new GainNode(context, { gain: 0.5 })).connect(gains.wind);
  const breath = new OscillatorNode(context, { frequency: 0.13 });
  breath.connect(new GainNode(context, { gain: 220 })).connect(gust.frequency);
  breath.start();

  const plop = () => {
    const at = context.currentTime;
    const pitch = 500 + Math.random() * 900;
    const tone = new OscillatorNode(context, { frequency: pitch });
    const fade = new GainNode(context, { gain: 0 });
    tone.frequency.exponentialRampToValueAtTime(pitch * 1.7, at + 0.07);
    fade.gain.linearRampToValueAtTime(0.25, at + 0.004);
    fade.gain.exponentialRampToValueAtTime(0.001, at + 0.12);
    tone.connect(fade).connect(gains.drip);
    tone.start(at);
    tone.stop(at + 0.13);
  };
  const roll = () => {
    const at = context.currentTime;
    const fade = new GainNode(context, { gain: 0.0001 });
    fade.gain.exponentialRampToValueAtTime(1.6, at + 0.5);
    fade.gain.exponentialRampToValueAtTime(0.4, at + 1.6);
    fade.gain.exponentialRampToValueAtTime(0.9, at + 2.2);
    fade.gain.exponentialRampToValueAtTime(0.0001, at + 6);
    const rumble = from('lowpass', 90);
    rumble.connect(fade).connect(gains.thunder);
    setTimeout(() => fade.disconnect(), 7000);
  };
  const timers = new Set();
  const again = (sound, soonest, latest) => { const timer = setTimeout(() => { timers.delete(timer); if (context.state === 'running') sound(); again(sound, soonest, latest); }, soonest + Math.random() * (latest - soonest)); timers.add(timer); };
  again(plop, 180, 900);
  again(roll, 5000, 16_000);
  setTimeout(roll, 1200);

  const set = (name, value) => gains[name].gain.setTargetAtTime((value / 100) ** 1.6, context.currentTime, 0.08);
  for (const [name, value] of Object.entries(levels)) set(name, value);
  return { context, set, end: () => { timers.forEach(clearTimeout); void context.close(); } };
}

export default function Mixer() {
  const [levels, setLevels] = useState(Object.fromEntries(TRACKS.map(([name, , level]) => [name, level])));
  const [on, setOn] = useState(false);
  const sound = useRef(null);
  useEffect(() => () => sound.current?.end(), []);

  const toggle = () => {
    sound.current ??= weather(levels);
    if (on) void sound.current.context.suspend(); else void sound.current.context.resume();
    setOn(!on);
  };
  const change = (name, value) => {
    setLevels((before) => ({ ...before, [name]: value }));
    sound.current?.set(name, value);
  };
  const Icon = on ? Pause : Play;

  return (
    <div className="text-foreground">
      <div className="grid gap-3">
        {TRACKS.map(([name, Mark]) => (
          <label key={name} className="grid grid-cols-[1.25rem_minmax(6rem,9rem)_1fr] items-center gap-3 text-sm">
            <Mark size={18} className="text-muted-foreground" aria-hidden />
            <span>{SAY[name]}</span>
            <input type="range" min="0" max="100" value={levels[name]} onChange={(event) => change(name, Number(event.target.value))} className="w-full accent-sky-600" />
          </label>
        ))}
      </div>
      <button type="button" onClick={toggle} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-muted px-5 text-sm">
        <Icon size={16} aria-hidden />{on ? SAY.pause : SAY.play}
      </button>
    </div>
  );
}
