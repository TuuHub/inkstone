#!/usr/bin/env python3
"""The film's sound: the music, and a noise for each thing that happens.

The music is Ink in Water, written for this film: score/compose.py is the score and
music.ogg what it sounds like. The noises are made here from sines and chance. Both go by
src/timeline.json, so that what is moved in the picture is moved in the sound. It is soft
on purpose, and what is written is refused if it is sharp (see the end).

Needs numpy and ffmpeg.
"""

import json
import re
import subprocess
import wave
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent.parent
T = json.loads((HERE / 'src/timeline.json').read_text())
RATE = 48000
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
for at, side in zip(T['ripples'], (-0.4, -0.25)):
    put(noises, drop(), at, 0.06, side)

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


heard = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', str(HERE / 'audio/music.ogg'), '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-'], check=True, capture_output=True).stdout
music = track()
music[: min(SIZE, len(heard) // 8)] = np.frombuffer(heard, dtype=np.float32).reshape(-1, 2)[:SIZE]

# The noises sit under the music, and keep out of the range where the ear is tender.
total = soften(music + room(noises, 1.2, 0.1) * 1.25)[: int(LENGTH * RATE)]


def through(sound, *arguments):
    """The sound as ffmpeg gives it back, and what it said meanwhile."""
    done = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-f', 'f32le', '-ac', '2', '-ar', str(RATE), '-i', '-', *arguments], input=sound.astype(np.float32).tobytes(), check=True, capture_output=True)
    return done.stdout, done.stderr.decode()


# As loud as what plays beside it: brought up to -16 LUFS, the few peaks held back rather than all of it.
loud = float(re.findall(r'I:\s+(-?[\d.]+) LUFS', through(total, '-af', 'ebur128', '-f', 'null', '-')[1])[-1])
held, _ = through(total, '-af', f'volume={-16 - loud:.2f}dB,alimiter=limit=0.82:attack=5:release=60:level=false', '-f', 'f32le', '-')
total = np.frombuffer(held, dtype=np.float32).reshape(-1, 2).astype(np.float64)

share, peak = sharpness(total)
print(f'from 2.5 to 9 kHz: {share:.4f} of all, {peak:.1f} dB at the loudest')
# Somebody found it sharp once, at 0.030 and -24 dB. It does not go out like that again.
if share > 0.01 or peak > -34:
    raise SystemExit('Too sharp: soften what is new in the high range.')
(HERE / 'public').mkdir(exist_ok=True)
with wave.open(str(HERE / 'public/score.wav'), 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes(np.round(total * 32767).astype(np.int16).tobytes())
print('public/score.wav')
