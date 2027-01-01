#!/usr/bin/env python3
"""The film's sound: a piece written for it, and a noise for each thing that happens.

Everything is made here from sines and chance, so there is nothing of anybody else's in
it. Both go by src/timeline.json, so that what is moved in the picture is moved in the
sound. It is soft on purpose, and what is written is refused if it is sharp (see the end).

Needs numpy and ffmpeg.
"""

import json
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
T = json.loads((HERE / 'src/timeline.json').read_text())
RATE = 48000
BEAT = 60 / T['bpm']
BAR = BEAT * 4
LENGTH = T['length']
SIZE = int(RATE * (LENGTH + 4))
rng = np.random.default_rng(11)


def span(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def hz(pitch):
    return 440 * 2 ** ((pitch - 69) / 12)


def band(sound, low, high):
    """What lies between two pitches, the edges falling off softly."""
    size = 1 << int(np.ceil(np.log2(len(sound) + 1)))
    spectrum = np.fft.rfft(sound, size)
    f = np.fft.rfftfreq(size, 1 / RATE)
    spectrum *= 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
    return np.fft.irfft(spectrum, size)[: len(sound)]


def level(sound):
    return sound / (np.max(np.abs(sound)) + 1e-9)


def track():
    return np.zeros((SIZE, 2))


def put(into, sound, at, loud=1.0, pan=0.0):
    i = max(0, int(at * RATE))
    sound = sound[: max(0, SIZE - i)]
    into[i:i + len(sound), 0] += sound * loud * min(1, 1 - pan)
    into[i:i + len(sound), 1] += sound * loud * min(1, 1 + pan)


def edges(t, seconds, rise, fall):
    """In and out without a click."""
    return np.minimum(1, t / rise) * np.clip((seconds - t) / fall, 0, 1)


# --- The instruments ------------------------------------------------------------------

def pad(pitch, seconds):
    t = span(seconds + 0.9)
    out = np.zeros((len(t), 2))
    for ear, lean in enumerate((-1, 1)):
        for detune in (-0.07, 0.0, 0.08):
            f = hz(pitch + detune + lean * 0.015)
            phase = rng.uniform(0, 2 * np.pi)
            for k in range(1, 6):
                if f * k < 2600:
                    out[:, ear] += np.sin(2 * np.pi * f * k * t + phase * k) / k ** 1.9
    return out * (edges(t, seconds + 0.9, 0.55, 0.9) / 3)[:, None]


def pluck(pitch, seconds=0.5, decay=7.5):
    t = span(seconds)
    f = hz(pitch)
    tone = np.sin(2 * np.pi * f * t) + 0.28 * np.sin(4 * np.pi * f * t) * np.exp(-t * 14) + 0.08 * np.sin(6 * np.pi * f * t) * np.exp(-t * 24)
    return tone * np.exp(-t * decay) * edges(t, seconds, 0.006, 0.05)


def bass(pitch, seconds):
    t = span(seconds)
    f = hz(pitch)
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t) + 0.08 * np.sin(6 * np.pi * f * t)) * edges(t, seconds, 0.015, 0.09)


def kick():
    t = span(0.42)
    pitch = 46 + 78 * np.exp(-t * 30)
    return np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 10) * edges(t, 0.42, 0.004, 0.05)


def clap():
    t = span(0.2)
    body = level(band(rng.standard_normal(len(t)), 700, 2100))
    return body * (np.exp(-t * 34) + 0.6 * np.exp(-np.maximum(0, t - 0.018) * 60) * (t > 0.018)) * edges(t, 0.2, 0.003, 0.03)


def shaker():
    t = span(0.09)
    return level(band(rng.standard_normal(len(t)), 2600, 5200)) * np.sin(np.pi * t / 0.09) ** 2


def bell(pitch, seconds=1.6):
    t = span(seconds)
    f = hz(pitch)
    return (np.sin(2 * np.pi * f * t) + 0.16 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 9)) * np.exp(-t * 3.4) * edges(t, seconds, 0.008, 0.2)


# --- The piece ------------------------------------------------------------------------

# D major, round and round: home, the sorrow beside it, the open one, and the one that asks.
CHORDS = [
    (38, [62, 66, 69, 73, 76]),
    (35, [59, 62, 66, 69, 73]),
    (43, [59, 62, 67, 71, 74]),
    (45, [57, 62, 64, 69, 71]),
]

under = track()   # pad and bass: they duck under the beat
over = track()    # everything that is struck
drums = track()
beats_at = []

for n in range(22):
    at = n * BAR
    root, tones = CHORDS[0] if n < 2 else CHORDS[(n - 2) % 4]
    opening, board, full = n < 2, 10 <= n < 14, 7 <= n < 10 or 18 <= n < 22
    for p in tones[:4]:
        sound = pad(p - 12 if opening else p, BAR)
        i = int(at * RATE)
        under[i:i + len(sound)] += sound[: SIZE - i] * (0.05 if opening else 0.062)

    if not opening:
        # The plucked figure, with an echo that answers from the other side.
        walk = [0, 2, 3, 1, 4, 2, 3, 1]
        for i, step in enumerate(walk):
            p = tones[step] + (12 if board and i % 2 else 0)
            loud = (0.085 if i % 2 == 0 else 0.06) * (0.7 if n < 4 else 1)
            put(over, pluck(p), at + i * BEAT / 2, loud, -0.25)
            put(over, pluck(p), at + i * BEAT / 2 + BEAT * 0.75, loud * 0.34, 0.5)

    if 4 <= n:
        for beat, length in ((0, 1.4), (1.5, 0.45), (2, 0.9), (3, 0.9)):
            if not board or beat == 0:
                put(under, bass(root, BEAT * (3.6 if board else length)), at + beat * BEAT, 0.17)
    # Time: every other beat as it begins, each beat once it is under way, and hardly any on the board.
    if 2 <= n:
        for beat in (0, 2) if n < 4 else (0,) if board else (0, 1, 2, 3):
            put(drums, kick(), at + beat * BEAT, 0.34 if not board else 0.22)
            beats_at.append(at + beat * BEAT)
    if 4 <= n and not board:
        for beat in (1, 3):
            put(drums, clap(), at + beat * BEAT, 0.07)
        for i in range(4):
            put(drums, shaker(), at + (i + 0.5) * BEAT, 0.018 if full else 0.012, 0.3)

# The tune, where there is room for one: (bar, beat, pitch, beats).
TUNE = [
    (7, 0, 78, 1.5), (7, 1.5, 76, 0.5), (7, 2, 74, 2), (8, 0, 76, 1.5), (8, 1.5, 78, 0.5), (8, 2, 81, 2),
    (9, 0, 83, 1), (9, 1, 81, 1), (9, 2, 78, 2),
    (18, 0, 78, 1.5), (18, 1.5, 81, 0.5), (18, 2, 85, 2), (19, 0, 83, 1.5), (19, 1.5, 81, 0.5), (19, 2, 78, 2),
    (20, 0, 79, 1), (20, 1, 81, 1), (20, 2, 83, 2), (21, 0, 81, 1.5), (21, 1.5, 83, 0.5), (21, 2, 85, 2),
]
for bar, beat, pitch, beats in TUNE:
    put(over, pluck(pitch - 12, beats * BEAT + 0.3, 3.0), bar * BAR + beat * BEAT, 0.1, 0.1)

# The opening: one note for the drop, and a few while the title is written.
put(over, bell(74, 2.6), T['drop'], 0.13)
for i, p in enumerate([69, 73, 76, 78]):
    put(over, pluck(p, 1.4, 3.2), T['title']['from'] + i * BEAT * 0.75, 0.07 + i * 0.008, -0.3 + i * 0.2)

# It is out, and it is taken on: two notes each.
for at, low, high in ((T['live'], 81, 86), (T['accept'] + 0.05, 78, 83)):
    put(over, bell(low), at, 0.09, -0.2)
    put(over, bell(high), at + 0.13, 0.1, 0.2)

# The end: all gathers into one low stroke and one chord.
ring = T['ring']
put(drums, kick(), ring, 0.5)
put(under, bass(38, 4.5) * np.exp(-span(4.5) * 0.7), ring, 0.24)
for p in (62, 66, 69, 73, 76):
    sound = pad(p, LENGTH - ring - 0.5)
    i = int(ring * RATE)
    under[i:i + len(sound)] += sound[: SIZE - i] * 0.075
for i, p in enumerate([50, 57, 62, 66, 69, 74, 78]):
    put(over, pluck(p, 3.5, 1.5), ring + i * 0.05, 0.07, -0.4 + i * 0.13)
for at, p in ((T['word'], 86), (T['line'], 81), (T['address'], 78), (T['address'] + 0.16, 86)):
    put(over, bell(p, 2.4), at, 0.055)

# The beat pushes what lies under it aside for a moment.
duck = np.ones(SIZE)
dip = 1 - 0.42 * np.exp(-span(0.5) * 9) * np.minimum(1, span(0.5) / 0.012)
for at in beats_at:
    i = int(at * RATE)
    duck[i:i + len(dip)] = np.minimum(duck[i:i + len(dip)], dip[: SIZE - i])
under *= duck[:, None]

# --- The noises -----------------------------------------------------------------------

noises = track()


def drop():
    t = span(0.6)
    pitch = 330 + 520 * (1 - np.exp(-t * 24))
    return np.sin(2 * np.pi * np.cumsum(pitch) / RATE) * np.exp(-t * 11) * edges(t, 0.6, 0.006, 0.1)


def key():
    t = span(0.06)
    f = rng.uniform(240, 340)
    return (np.sin(2 * np.pi * f * t) + 0.3 * level(band(rng.standard_normal(len(t)), 500, 1500))) * np.exp(-t * 110) * edges(t, 0.06, 0.003, 0.01)


def click():
    t = span(0.09)
    return (np.sin(2 * np.pi * 740 * t) + 0.5 * np.sin(2 * np.pi * 370 * t)) * np.exp(-t * 75) * edges(t, 0.09, 0.003, 0.02)


def blip(pitch):
    t = span(0.24)
    return np.sin(2 * np.pi * np.cumsum(hz(pitch) * (1 + 0.1 * np.exp(-t * 50))) / RATE) * np.exp(-t * 20) * edges(t, 0.24, 0.01, 0.05)


def whoosh(seconds):
    t = span(seconds)
    x = t / seconds
    air = rng.standard_normal(len(t))
    opened = np.sin(np.pi * x) ** 2
    return (level(band(air, 110, 420)) * (1 - opened * 0.5) + level(band(air, 380, 1300)) * opened * 0.6) * np.sin(np.pi * x) ** 2.2


def scratch(seconds):
    t = span(seconds)
    grain = level(band(rng.standard_normal(len(t)), 500, 1700))
    hand = 0.65 + 0.35 * np.sin(2 * np.pi * (4.5 * t + 0.6 * np.sin(2 * np.pi * 1.3 * t)))
    return grain * hand * edges(t, seconds, 0.12, 0.12)


put(noises, drop(), T['drop'] - 0.01, 0.2)

# The end is water: the first drop, the stone filling, a drop into the well, and two small ones.
put(noises, drop(), T['ring'] - 0.01, 0.17)
put(noises, whoosh(1.4), T['ring'] + 0.35, 0.03)
put(noises, drop(), T['ring'] + 1.24, 0.15, -0.2)
put(noises, drop(), T['line'] + 0.5, 0.06, -0.4)
put(noises, drop(), T['address'] + 0.5, 0.06, -0.25)

for said, start, end, loud in [
    (T['title']['text'], T['title']['from'], T['title']['to'], 0.06),
    ('x' * 34, T['body']['from'], T['body']['to'], 0.028),
    ('walden', T['search']['from'], T['search']['to'], 0.05),
    ('x' * 29, T['typing']['from'], T['typing']['to'], 0.032),
]:
    for i in range(len(said)):
        put(noises, key(), start + (end - start) * i / len(said) + rng.uniform(-0.012, 0.012), loud * rng.uniform(0.7, 1.1), rng.uniform(-0.2, 0.2))

for at in (T['friends'] - 0.35, T['publishOpen'], T['publishGo'], T['markdown'], T['source'], T['rich'], T['accept']):
    put(noises, click(), at, 0.08)

# What appears sounds in the key of the piece.
SCALE = [62, 64, 66, 69, 71, 74, 76, 78]
put(noises, blip(69), T['slash'] + 0.02, 0.05)
put(noises, blip(62), T['picture'], 0.07)
for i in range(19):
    put(noises, blip(SCALE[(i * 3) % len(SCALE)]), T['gather'] + 0.38 + i * 0.075, 0.022, rng.uniform(-0.7, 0.7))
put(noises, blip(64), T['search']['open'], 0.06)
for i, at in enumerate(T['notes']):
    put(noises, blip(SCALE[i * 2]), at, 0.055, -0.4 + i * 0.4)
put(noises, blip(76), T['chart'], 0.05, 0.5)
for i, at in enumerate((T['friends'], T['friends'] + 0.45, T['friends'] + 0.9, T['friends'] + 2.5, T['suggest'] + 0.3)):
    put(noises, blip(SCALE[i + 2]), at, 0.06, 0.3)

# The camera moves, and the air with it.
for at, seconds, loud in [
    (T['assemble'] - 0.1, 1.8, 0.05), (9.6, 1.3, 0.028), (T['morph'] - 0.4, 2.0, 0.055), (T['gather'] - 0.1, 2.6, 0.06),
    (T['dive'] - 0.1, 2.5, 0.065), (T['rise'] - 0.3, 2.1, 0.05), (T['collapse'] - 0.8, 2.2, 0.085),
]:
    put(noises, whoosh(seconds), at, loud)

for (start, end), gain, side in zip(T['stroke']['lines'], (0.017, 0.013, 0.015), (-0.25, -0.15, 0.2)):
    put(noises, scratch(end - start), start, gain, side)


# --- Together -------------------------------------------------------------------------

def room(sound, seconds, wet):
    """A room: noise that dies away, a little other for each ear."""
    t = span(seconds)
    out = sound.copy()
    for ear in range(2):
        tail = band(rng.standard_normal(len(t)), 220, 3600) * np.exp(-t * 6.9 / seconds) * np.minimum(1, t / 0.03)
        tail /= np.sqrt(np.sum(tail ** 2))
        size = 1 << int(np.ceil(np.log2(len(sound) + len(t))))
        echo = np.fft.irfft(np.fft.rfft(sound[:, ear], size) * np.fft.rfft(tail, size), size)[: len(sound)]
        out[:, ear] += echo * wet
    return out


def soften(sound):
    """Less of where the ear is tender (about 4 kHz), and nothing much above 10 kHz."""
    size = 1 << int(np.ceil(np.log2(len(sound) + 1)))
    f = np.fft.rfftfreq(size, 1 / RATE)
    shape = (1 - 0.45 * np.exp(-np.log2(np.maximum(f, 1) / 4000) ** 2)) / (1 + (f / 10000) ** 4) / (1 + (28 / np.maximum(f, 1)) ** 4)
    return np.stack([np.fft.irfft(np.fft.rfft(sound[:, ear], size) * shape, size)[: len(sound)] for ear in range(2)], axis=1)


def sharpness(sound):
    """The share of it all that lies from 2.5 to 9 kHz, and the loudest twentieth of a second there, in dB."""
    mono = sound.mean(axis=1)
    n = RATE // 20
    high = whole = loudest = 0.0
    for i in range(0, len(mono) - n, n):
        power = np.abs(np.fft.rfft(mono[i:i + n] * np.hanning(n))) ** 2
        f = np.fft.rfftfreq(n, 1 / RATE)
        there = power[(f > 2500) & (f < 9000)].sum()
        high, whole, loudest = high + there, whole + power.sum(), max(loudest, there)
    return high / whole, 10 * np.log10(loudest / n / n * 4 + 1e-12)


total = soften(room(under + over, 2.0, 0.17) + room(noises, 1.2, 0.1) + drums)
total = total[: int(LENGTH * RATE)]
# In from nothing, and out to it.
t = span(LENGTH)
total *= (np.minimum(1, t / 0.4) * np.clip((LENGTH - t) / 2.4, 0, 1) ** 1.5)[:, None]
total *= 0.85 / np.max(np.abs(total))

with tempfile.TemporaryDirectory() as work:
    loud = Path(work) / 'loud.wav'
    with wave.open(str(loud), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((total * 32767).astype(np.int16).tobytes())
    made = Path(work) / 'score.wav'
    # As loud as what plays beside it, with room left at the top for what squeezing it adds.
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(loud), '-af', 'loudnorm=I=-16:TP=-2.5:LRA=11', '-ar', str(RATE), str(made)], check=True)
    with wave.open(str(made), 'rb') as w:
        heard = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2) / 32768
    share, peak = sharpness(heard)
    print(f'from 2.5 to 9 kHz: {share:.4f} of all, {peak:.1f} dB at the loudest')
    # Somebody found it sharp once, at 0.030 and -24 dB. It does not go out like that again.
    if share > 0.01 or peak > -34:
        raise SystemExit('Too sharp: soften what is new in the high range.')
    (HERE / 'public').mkdir(exist_ok=True)
    (HERE / 'public/score.wav').write_bytes(made.read_bytes())

print('public/score.wav')
