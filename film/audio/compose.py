#!/usr/bin/env python3
"""The film's sound: a piece written for it, and a noise for each thing that happens.

The notes are played by fluidsynth with FluidR3 GM (MIT licence; Debian and Ubuntu
have it as `fluid-soundfont-gm`). The noises are made here. Both go by
src/timeline.json, so that what is moved in the picture is moved in the sound.

Needs numpy, mido, fluidsynth and ffmpeg.
"""

import json
import subprocess
import tempfile
import wave
from pathlib import Path

import mido
import numpy as np

HERE = Path(__file__).resolve().parent.parent
T = json.loads((HERE / 'src/timeline.json').read_text())
FONT = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
RATE = 48000
BEAT = 60 / T['bpm']
BAR = BEAT * 4
LENGTH = T['length']
rng = np.random.default_rng(11)

# --- The piece ------------------------------------------------------------------------

PIANO, PAD, STRINGS, BASS, BELL, MALLET, DRUMS = 0, 1, 2, 3, 4, 5, 9
PROGRAMS = {PIANO: 0, PAD: 89, STRINGS: 49, BASS: 32, BELL: 8, MALLET: 12}
VOLUMES = {PIANO: 104, PAD: 70, STRINGS: 72, BASS: 92, BELL: 82, MALLET: 84, DRUMS: 78}

# D major, slowly round: home, the sorrow beside it, the open one, and the one that asks.
CHORDS = {
    'D': (38, [62, 66, 69, 73, 76]),
    'Bm': (35, [59, 62, 66, 69, 73]),
    'G': (43, [59, 62, 66, 69, 71]),
    'A': (45, [57, 62, 64, 69, 71]),
    'Em': (40, [59, 62, 64, 67, 71]),
}
ROUND = ['D', 'Bm', 'G', 'A']

notes = []  # (seconds, channel, pitch, velocity, length in seconds)


def note(at, channel, pitch, velocity, length):
    if at < LENGTH:
        loose = rng.normal(0, 0.004) if channel in (PIANO, MALLET) else 0
        notes.append((max(0, at + loose), channel, pitch, int(np.clip(velocity + rng.integers(-4, 5), 1, 127)), length))


def bar_of(n):
    return n * BAR


def chord_of(n):
    if n >= 22:
        return CHORDS['D']
    if n < 2:
        return CHORDS['D']
    return CHORDS[ROUND[(n - 2) % 4]]


for n in range(22):
    at = bar_of(n)
    root, tones = chord_of(n)
    # A warm floor under everything.
    for p in tones[:3]:
        note(at, PAD, p - (12 if n < 2 else 0), 38 if n < 7 else 46, BAR * 1.05)

    if 2 <= n < 10 or 14 <= n < 22:
        # The piano walks up and down the chord, in eighths.
        walk = [tones[0] - 12, tones[2] - 12, tones[0], tones[1], tones[3], tones[2], tones[1], tones[2]]
        for i, p in enumerate(walk):
            note(at + i * BEAT / 2, PIANO, p, (46 if n < 4 else 58) + (10 if i == 0 else 0), BEAT * 1.4)
    if 10 <= n < 14:
        # On the board, something lighter under the hand.
        for i, p in enumerate([tones[0], tones[2], tones[3], tones[4], tones[2], tones[3], tones[4], tones[1] + 12]):
            note(at + i * BEAT / 2, MALLET, p, 56 if i % 2 else 68, BEAT * 0.5)
        note(at, PIANO, tones[0] - 12, 54, BAR)
        note(at, PIANO, tones[2] - 12, 44, BAR)

    if 4 <= n < 22:
        note(at, BASS, root, 72, BEAT * 1.8)
        note(at + BEAT * 2.5, BASS, root, 54, BEAT * 0.6)
        if n >= 7:
            note(at + BEAT * 3, BASS, root + 7, 58, BEAT * 0.9)

    if 7 <= n < 10 or 18 <= n < 22:
        for p in (tones[1] + 12, tones[3]):
            note(at, STRINGS, p, 54 if n < 18 else 66, BAR)

    # Time is kept softly: a low beat, a rim, and something like sand.
    if 4 <= n < 22:
        loud = 1.0 if n >= 7 else 0.6
        if n not in (10, 14):
            note(at, DRUMS, 36, 66 * loud, 0.2)
            note(at + BEAT * 2, DRUMS, 36, 54 * loud, 0.2)
        note(at + BEAT, DRUMS, 37, 38 * loud, 0.1)
        note(at + BEAT * 3, DRUMS, 37, 46 * loud, 0.1)
        for i in range(8):
            note(at + i * BEAT / 2, DRUMS, 70, (28 if i % 2 else 18) * loud, 0.08)

# The tune, where there is room for one: (bar, beat, pitch, beats).
TUNE = [
    (7, 0, 78, 1.5), (7, 1.5, 76, 0.5), (7, 2, 74, 2), (8, 0, 76, 1.5), (8, 1.5, 78, 0.5), (8, 2, 81, 2),
    (9, 0, 83, 1), (9, 1, 81, 1), (9, 2, 78, 2),
    (18, 0, 78, 1.5), (18, 1.5, 81, 0.5), (18, 2, 85, 2), (19, 0, 83, 1.5), (19, 1.5, 81, 0.5), (19, 2, 78, 2),
    (20, 0, 79, 1), (20, 1, 81, 1), (20, 2, 83, 2), (21, 0, 81, 1.5), (21, 1.5, 83, 0.5), (21, 2, 85, 2),
]
for bar, beat, pitch, beats in TUNE:
    at = bar_of(bar) + beat * BEAT
    note(at, PIANO, pitch, 76, beats * BEAT * 1.2)
    note(at, BELL, pitch, 34, beats * BEAT)

# The opening: one note for the drop, and a few while the title is written.
note(T['drop'], PIANO, 74, 62, 3.0)
note(T['drop'], PIANO, 50, 44, 3.4)
for i, p in enumerate([69, 73, 76, 78]):
    note(T['title']['from'] + i * BEAT, PIANO, p, 46 + i * 4, 1.6)

# It is out: two bells.
note(T['live'], BELL, 81, 78, 1.2)
note(T['live'] + 0.14, BELL, 86, 86, 1.8)
# It is taken on.
note(T['accept'] + 0.05, BELL, 78, 70, 1.0)
note(T['accept'] + 0.19, BELL, 83, 74, 1.4)

# The end: all fall silent but one chord, as the ring closes.
for i, p in enumerate([38, 50, 57, 62, 66, 69, 73, 76]):
    note(T['ring'] + i * 0.035, PIANO, p, 66, 5.4)
for p in (62, 66, 69, 76):
    note(T['ring'], PAD, p, 52, LENGTH - T['ring'] - 0.6)
    note(T['ring'], STRINGS, p + 12, 34, 3.6)
note(T['word'], BELL, 86, 52, 2.0)
note(T['line'], PIANO, 78, 54, 2.4)
note(T['line'] + BEAT, PIANO, 81, 52, 2.4)
note(T['address'], PIANO, 86, 46, 2.6)


def play(into):
    song = mido.MidiFile(ticks_per_beat=480)
    track = mido.MidiTrack()
    song.tracks.append(track)
    track.append(mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(T['bpm']), time=0))
    for channel, program in PROGRAMS.items():
        track.append(mido.Message('program_change', channel=channel, program=program, time=0))
    for channel, volume in VOLUMES.items():
        track.append(mido.Message('control_change', channel=channel, control=7, value=volume, time=0))
        track.append(mido.Message('control_change', channel=channel, control=91, value=60, time=0))
    events = []
    for at, channel, pitch, velocity, length in notes:
        events.append((at, 1, mido.Message('note_on', channel=channel, note=pitch, velocity=velocity)))
        events.append((at + length, 0, mido.Message('note_off', channel=channel, note=pitch, velocity=0)))
    now = 0
    for at, _, message in sorted(events, key=lambda e: (e[0], e[1])):
        tick = round(mido.second2tick(at, 480, mido.bpm2tempo(T['bpm'])))
        track.append(message.copy(time=tick - now))
        now = tick
    midi = Path(into).with_suffix('.mid')
    song.save(midi)
    subprocess.run(['fluidsynth', '-ni', '-q', '-g', '0.55', '-r', str(RATE), '-F', str(into), FONT, str(midi)], check=True)


# --- The noises -----------------------------------------------------------------------

noises = np.zeros((int(RATE * (LENGTH + 2)), 2))


def put(sound, at, loud=1.0, pan=0.0):
    i = int(at * RATE)
    sound = sound[: max(0, len(noises) - i)]
    noises[i:i + len(sound), 0] += sound * loud * min(1, 1 - pan)
    noises[i:i + len(sound), 1] += sound * loud * min(1, 1 + pan)


def span(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def band(sound, low, high):
    spectrum = np.fft.rfft(sound)
    f = np.fft.rfftfreq(len(sound), 1 / RATE)
    spectrum *= 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
    return np.fft.irfft(spectrum, len(sound))


def level(sound):
    return sound / (np.max(np.abs(sound)) + 1e-9)


def drop():
    t = span(0.5)
    pitch = 420 + 900 * (1 - np.exp(-t * 28))
    plink = np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 13) * np.minimum(1, t * 900)
    splash = level(band(rng.standard_normal(len(t)), 900, 5000)) * np.exp(-t * 40) * 0.25
    return plink + splash


def key():
    t = span(0.05)
    click = level(band(rng.standard_normal(len(t)), 1400 + rng.uniform(-300, 500), 5200)) * np.exp(-t * 160)
    thud = np.sin(2 * np.pi * rng.uniform(150, 210) * t) * np.exp(-t * 110) * 0.5
    return click + thud


def click():
    t = span(0.09)
    return level(band(rng.standard_normal(len(t)), 1800, 6500)) * np.exp(-t * 200) + np.sin(2 * np.pi * 620 * t) * np.exp(-t * 90) * 0.6


def blip(f):
    t = span(0.18)
    return np.sin(2 * np.pi * np.cumsum(f * (1 + 0.5 * np.exp(-t * 60))) / RATE) * np.exp(-t * 28) * np.minimum(1, t * 600)


def whoosh(seconds, low=160, high=2400):
    t = span(seconds)
    x = t / seconds
    air = rng.standard_normal(len(t))
    # From dull to bright and back, by fading between two bands.
    open_ = np.sin(np.pi * np.clip(x, 0, 1)) ** 2
    return (level(band(air, low, low * 4)) * (1 - open_ * 0.6) + level(band(air, low * 3, high)) * open_ * 0.7) * np.sin(np.pi * x) ** 2.2


def scratch(seconds):
    t = span(seconds)
    grain = level(band(rng.standard_normal(len(t)), 2200, 7500))
    hand = 0.55 + 0.45 * np.sin(2 * np.pi * (5.5 * t + 0.6 * np.sin(2 * np.pi * 1.3 * t)))
    return grain * hand * np.minimum(1, t * 14) * np.minimum(1, (seconds - t) * 14)


put(drop(), T['drop'] - 0.01, 0.5)

for said, start, end, loud in [
    (T['title']['text'], T['title']['from'], T['title']['to'], 0.2),
    ('x' * 34, T['body']['from'], T['body']['to'], 0.09),
    ('walden', T['search']['from'], T['search']['to'], 0.14),
    ('x' * 29, T['typing']['from'], T['typing']['to'], 0.1),
]:
    for i in range(len(said)):
        put(key(), start + (end - start) * i / len(said) + rng.uniform(-0.012, 0.012), loud * rng.uniform(0.7, 1.1), rng.uniform(-0.2, 0.2))

for at in (T['friends'] - 0.35, T['publishOpen'], T['publishGo'], T['markdown'], T['source'], T['rich'], T['accept']):
    put(click(), at, 0.3)

put(blip(300), T['slash'] + 0.02, 0.14)
put(blip(240), T['picture'], 0.22)
for i in range(19):
    put(blip(520 + (i * 137) % 520), T['gather'] + 0.38 + i * 0.075, 0.055, rng.uniform(-0.7, 0.7))
put(blip(330), T['search']['open'], 0.18)
for i, at in enumerate(T['notes']):
    put(blip(330 * 1.26 ** i), at, 0.13, -0.4 + i * 0.4)
put(blip(520), T['chart'], 0.2, 0.5)
for i, at in enumerate((T['friends'], T['friends'] + 0.45, T['friends'] + 0.9, T['friends'] + 2.5, T['suggest'] + 0.3)):
    put(blip(440 * 1.12 ** i), at, 0.17, 0.3)

# The camera moves, and the air with it.
for at, seconds, loud in [
    (T['assemble'] - 0.1, 1.8, 0.16), (9.6, 1.3, 0.09), (T['morph'] - 0.4, 2.0, 0.17), (T['gather'] - 0.1, 2.6, 0.2),
    (T['dive'] - 0.1, 2.5, 0.22), (T['rise'] - 0.3, 2.1, 0.17), (T['collapse'] - 0.8, 2.2, 0.26), (T['ring'] - 0.05, 1.1, 0.12),
]:
    put(whoosh(seconds), at, loud)

put(scratch(1.33), T['stroke']['from'], 0.085, -0.25)
put(scratch(0.44), T['stroke']['from'] + 1.4, 0.06, -0.15)
put(scratch(0.7), T['stroke']['from'] + 1.85, 0.075, 0.2)

# --- Together -------------------------------------------------------------------------


def read(path):
    with wave.open(str(path), 'rb') as w:
        assert w.getframerate() == RATE and w.getsampwidth() == 2
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, w.getnchannels())
    return data.astype(np.float64) / 32768


def room(sound, seconds, wet):
    """A room: noise that dies away, a little other for each ear."""
    t = span(seconds)
    out = sound.copy()
    for ear in range(2):
        tail = band(rng.standard_normal(len(t)), 180, 6000) * np.exp(-t * 6.9 / seconds) * np.minimum(1, t / 0.02)
        tail /= np.sqrt(np.sum(tail ** 2))
        n = len(sound) + len(t)
        size = 1 << int(np.ceil(np.log2(n)))
        echo = np.fft.irfft(np.fft.rfft(sound[:, ear], size) * np.fft.rfft(tail, size), size)[: len(sound)]
        out[:, ear] += echo * wet
    return out


with tempfile.TemporaryDirectory() as work:
    played = Path(work) / 'played.wav'
    play(played)
    music = read(played)
    total = np.zeros_like(noises)
    total[: min(len(total), len(music))] += music[: len(total)]
    total = room(total, 2.2, 0.16) + room(noises, 1.4, 0.12)
    total = total[: int(LENGTH * RATE)]
    # In from nothing, and out to it.
    t = span(LENGTH)
    total *= (np.minimum(1, t / 0.15) * np.clip((LENGTH - t) / 2.2, 0, 1) ** 1.5)[:, None]
    total *= 0.9 / np.max(np.abs(total))
    loud = Path(work) / 'loud.wav'
    with wave.open(str(loud), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((total * 32767).astype(np.int16).tobytes())
    # As loud as what plays beside it on a phone or on YouTube.
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(loud), '-af', 'loudnorm=I=-15:TP=-1.2:LRA=11', '-ar', str(RATE), str(HERE / 'public/score.wav')], check=True)

print('public/score.wav')
