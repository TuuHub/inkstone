#!/usr/bin/env python3
"""Ink in Water: the film's music, written note by note.

Written for the music-production skill (github.com/owoevan-dev/music-skill), which checks
it, plays it on sampled instruments and mixes it. What comes out is kept beside this file
as ../music.ogg, so that the film needs none of that to be built; ../compose.py adds the
noises. To make the music again, see README.md here.

The times are the picture's, from ../../src/timeline.json.
"""

import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SKILL = Path(os.environ['MUSIC_SKILL'])
sys.path.insert(0, str(SKILL / 'scripts'))

from musiclib import blocks, expression  # noqa: E402
from musiclib.builder import Song  # noqa: E402

T = json.loads((HERE / '../../src/timeline.json').read_text())
BEAT = 60 / T['bpm']
TITLE = 'Ink in Water'

# The bar before the last three is taken broadly, so that home is reached on the moment
# the ink opens: beat 84 is at 50.4 s, and beat 88 has to be at T['ring'].
BROAD_FROM = 84
BROAD = (T['ring'] - BROAD_FROM * BEAT) / 4


def pos(seconds):
    """(bar, beat) of a moment of the picture, both counted from 1."""
    if seconds <= BROAD_FROM * BEAT:
        beat = seconds / BEAT
    elif seconds <= T['ring']:
        beat = BROAD_FROM + (seconds - BROAD_FROM * BEAT) / BROAD
    else:
        beat = BROAD_FROM + 4 + (seconds - T['ring']) / BEAT
    return int(beat // 4) + 1, round(beat % 4 + 1, 3)


song = Song(
    TITLE, bars=25, tempo=[[0, T['bpm']], [BROAD_FROM, round(60 / BROAD, 3)], [BROAD_FROM + 4, T['bpm']]],
    tail_seconds=3, config=os.environ['MUSIC_SKILL_CONFIG'],
)
song.section('drop', 2, 'one string for the drop, then the idea bare while the title is written')
song.section('write', 5, 'the piano states and answers the idea; it is published')
song.section('gather', 3, 'the erhu takes the idea and climbs with it as the pages gather')
song.section('board', 4, 'all thins to the zither, which goes where the pencil goes')
song.section('modes', 4, 'one three-note figure in three voices, as one text in three modes')
song.section('together', 4, 'players come in one by one, as people do; a held breath')
song.section('home', 3, 'arrival, and the idea once more up to the highest note')


def part(ident, role, instrument, level, send, pan=0.0, **mix):
    return song.part(ident, role, instrument, mix={'level_dbfs': level, 'reverb_db': send + 5, 'pan': pan, **mix})


# A plucked bridge string is bright: it is rounded off, so that nothing of it stings.
zither = part('zither', 'melody', 'vcsl_world 0:107', -23, -15, 0.22, lowpass=2300, eq=[[3600, -8]])
piano = part('piano', 'melody', 'piano_salamander 0:0', -21, -17, -0.08, lowpass=5500)
hand = part('hand', 'harmony', 'piano_salamander 0:0', -27, -18, -0.16)
erhu = part('erhu', 'melody', 'erhu 2:110', -23, -14, 0.08)
flute = part('flute', 'melody', 'vsco 0:73', -27, -14, -0.22)
violins = part('violins', 'harmony', 'vsco_strings 0:40', -30, -13, -0.3, lowpass=3600)
violas = part('violas', 'harmony', 'vsco_strings 0:41', -30, -13, 0.12)
cellos = part('cellos', 'harmony', 'vsco_strings 0:42', -28, -14, 0.28)
harp = part('harp', 'harmony', 'vcsl 0:46', -26, -14, -0.3)
vibes = part('vibes', 'harmony', 'vcsl 0:11', -27, -13, 0.3)
bass = part('bass', 'bass', 'vsco_strings 2:42', -24, -24)
drums = part('drums', 'drums', 'vcsl_world 128:25', -28, -18, lowpass=3500)


def note(who, bar, beat, pitch, beats, velocity):
    who.note(bar, beat, pitch, beats, velocity=int(velocity))


def hit(who, seconds, pitch, beats, velocity):
    note(who, *pos(seconds), pitch, beats, velocity)


def line(who, bar, written, velocity, arch=8):
    """(beat counted from 0, pitch, beats), swelling to the highest note of the phrase."""
    order = [p[:-1] for p in ('C0', 'C#0', 'D0', 'D#0', 'E0', 'F0', 'F#0', 'G0', 'G#0', 'A0', 'Bb0', 'B0')]
    height = [12 * int(p[-1]) + order.index(p[:-1]) for _, p, _ in written]
    for (beat, pitch, beats), h in zip(written, height):
        swell = arch * (h - min(height)) / max(1, max(height) - min(height))
        note(who, bar, beat + 1, pitch, beats, velocity + swell)


# --- Harmony --------------------------------------------------------------------------

# Where the left hand starts, whether it is minor, and how the strings hold it.
CHORD = {
    'D': ('D3', False, ['A3', 'D4', 'F#4']),
    'Bm': ('B2', True, ['B3', 'D4', 'F#4']),
    'G': ('G2', False, ['B3', 'D4', 'G4']),
    'A': ('A2', False, ['A3', 'C#4', 'E4']),
    'F#m': ('F#2', True, ['A3', 'C#4', 'F#4']),
}
BARS = ['D', 'D', 'D', 'Bm', 'G', 'D', 'A', 'G', 'A', 'Bm', 'Bm', 'G', 'D', 'A', 'G', 'D', 'F#m', 'Bm', 'D', 'Bm', 'G']
for bar, symbol in enumerate(BARS, 1):
    song.harmony(bar, 1, symbol)
for bar, beat, symbol in ((22, 1, 'Asus4'), (22, 2, 'A'), (22, 3, 'Bb'), (22, 4, 'C'), (23, 1, 'D')):
    song.harmony(bar, beat, symbol)

SEMITONE = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def number(name):
    return 12 * (int(name[-1]) + 1) + SEMITONE[name[0]] + name.count('#') - name[1:].count('b')


for bar, symbol in enumerate(BARS, 1):
    root, minor, (low, mid, high) = CHORD[symbol]
    board = 11 <= bar <= 14
    # The left hand turns like a lathe: up through the chord and down again.
    if 3 <= bar <= 21 and not board:
        third = 15 if minor else 16
        soft = 38 if bar < 5 else 54 if bar >= 19 else 46
        for i, step in enumerate([0, 7, 12, third, 19, third, 12, 7]):
            note(hand, bar, 1 + i / 2, number(root) + step, 0.9 if i < 7 else 0.5, soft + (8 if i == 0 else 0))
    # Strings come in by steps: the cellos with the writing, all three with the gathering.
    if 5 <= bar <= 7:
        note(cellos, bar, 1, number(root), 4, 42)
    if 8 <= bar <= 10 or 15 <= bar <= 21:
        swell = 58 if bar >= 19 else 52 if bar <= 10 else 42
        note(cellos, bar, 1, number(root), 4, swell)
        note(violas, bar, 1, low, 4, swell - 4)
        note(violins, bar, 1, mid, 4, swell - 6)
        note(violins, bar, 1, high, 4, swell - 4)
    if board:
        note(violas, bar, 1, low, 4, 28)
        note(cellos, bar, 1, number(root), 4, 30)
    # The plucked bass under the beat.
    if 5 <= bar <= 10 or 15 <= bar <= 21:
        for beat, length in ((1, 1.4), (2.5, 0.45), (3, 0.9), (4, 0.9)):
            note(bass, bar, beat, number(root) - (12 if number(root) >= 48 else 0), length, 62 if beat == 1 else 48)
    elif board:
        note(bass, bar, 1, number(root), 1, 50)
        note(bass, bar, 3.5, number(root) + 7, 0.5, 38)
    # Time: a frame drum, none on the board; a shaker once everybody is there.
    if 3 <= bar <= 21 and not board:
        for beat in (1, 3) if bar < 8 or 15 <= bar <= 18 else (1, 2, 3, 4):
            note(drums, bar, beat, 35, 0.5, 58 if beat == 1 else 44)
    if 19 <= bar <= 21:
        for i in range(4):
            note(drums, bar, 1.5 + i, 71, 0.25, 40)

# --- The drop -------------------------------------------------------------------------

note(cellos, 1, 1, 'D2', 8, 30)
note(cellos, 1, 1, 'A2', 8, 28)
hit(zither, T['drop'], 'D5', 3, 78)
for i, pitch in enumerate(['A4', 'B4', 'D5', 'E5']):
    hit(zither, T['title']['from'] + i * BEAT * 0.75, pitch, 2.2, 54 + i * 6)

# --- The idea: it rises, falls and asks; then it is said again and answered ------------

ASKS = ([(0, 'F#5', 1.5), (1.5, 'E5', 0.5), (2, 'D5', 1), (3, 'A4', 1)], [(0, 'B4', 1.5), (1.5, 'D5', 0.5), (2, 'E5', 1.75)])
ANSWERS = ([(0, 'F#5', 1.5), (1.5, 'E5', 0.5), (2, 'D5', 1), (3, 'E5', 1)], [(0, 'E5', 1.5), (1.5, 'F#5', 0.5), (2, 'E5', 1), (3, 'C#5', 0.9)])
for bar, written, velocity in ((4, ASKS[0], 62), (5, ASKS[1], 60), (6, ANSWERS[0], 66), (7, ANSWERS[1], 62)):
    line(piano, bar, written, velocity)
# It is out.
hit(vibes, T['live'], 'D5', 3, 66)
hit(vibes, T['live'] + 0.12, 'A5', 3, 72)

# --- Gathering: the turn a step higher each time, then down to rest --------------------

CLIMB = (
    [(0, 'D5', 1.5), (1.5, 'E5', 0.5), (2, 'G5', 1.9)],
    [(0, 'E5', 1.5), (1.5, 'F#5', 0.5), (2, 'A5', 1.9)],
    [(0, 'G5', 0.5), (0.5, 'F#5', 1), (1.5, 'E5', 0.5), (2, 'D5', 1.9)],
)
for bar, written in zip((8, 9, 10), CLIMB):
    line(erhu, bar, written, 58, 14)
    line(piano, bar, written, 46)

# --- The board: the zither alone --------------------------------------------------------

for (start, end), pitches in zip(T['stroke']['lines'], (['A4', 'B4', 'D5', 'E5'], ['F#5', 'E5'], ['D5', 'B4'])):
    for i, pitch in enumerate(pitches):
        hit(zither, start + (end - start) * i / len(pitches), pitch, 1.5, 50 + i * 4)
for when, pitch in zip(T['notes'], ['D5', 'E5', 'F#5']):
    hit(zither, when, pitch, 1.5, 58)
for i, pitch in enumerate(['D5', 'F#5', 'A5']):
    hit(harp, T['chart'] + i * 0.08, pitch, 0.75, 54 + i * 4)
line(zither, 14, [(0, 'E5', 1), (1, 'F#5', 0.5), (1.5, 'E5', 0.5), (2, 'B4', 1), (3, 'A4', 1)], 52)

# --- One sentence, three ways of writing it ---------------------------------------------

line(piano, 15, [(1, 'D5', 1), (2, 'E5', 1), (3, 'F#5', 1)], 60)
for who, when, velocity in ((zither, T['markdown'], 56), (vibes, T['source'], 72), (piano, T['rich'], 68)):
    for i, pitch in enumerate(['F#5', 'E5', 'D5']):
        hit(who, when + i * BEAT / 2, pitch, 2 if i == 2 else 0.6, velocity - i * 4)

# --- Together: one comes in after another -----------------------------------------------

line(piano, 19, ASKS[0], 72)
line(piano, 20, ASKS[1], 70)
line(piano, 21, [(0, 'B4', 1), (1, 'D5', 1), (2, 'G5', 1.5), (3.5, 'F#5', 0.5)], 74)
for i, pitch in enumerate(['D5', 'F#5', 'A5', 'F#5', 'D5', 'F#5', 'B5', 'F#5', 'B4', 'D5']):
    hit(zither, T['friends'] + 0.45 + i * BEAT, pitch, 1, 50)
line(flute, 19, [(1.5, 'A5', 2.4)], 50)
line(flute, 20, [(0, 'F#5', 2), (2, 'B4', 1.9)], 50)
line(flute, 21, [(0, 'D5', 2), (2, 'E5', 1.9)], 56)
# The one who suggests has a voice of its own, and what it says is taken.
hit(erhu, T['suggest'], 'A5', 2, 60)
hit(erhu, T['suggest'] + 1.2, 'G5', 1.5, 56)
hit(erhu, T['suggest'] + 2.1, 'F#5', 0.5, 52)
hit(vibes, T['accept'] + 0.05, 'F#5', 2, 64)
hit(vibes, T['accept'] + 0.16, 'A5', 2, 68)

# A held breath: the fourth over A falling to the third, with no time kept.
note(cellos, 22, 1, 'A2', 2, 46)
note(violas, 22, 1, 'A3', 2, 42)
note(violins, 22, 1, 'E4', 2, 40)
note(violins, 22, 1, 'D4', 1, 46)
note(violins, 22, 2, 'C#4', 1, 42)
note(hand, 22, 1, 'A2', 2, 40)
line(erhu, 22, [(0, 'D5', 1), (1, 'C#5', 1)], 52)

# --- Home, by the lowered sixth and seventh, arriving as the ink does -------------------

for beat, held, top, low, loud in ((3, ['Bb3', 'D4', 'F4'], 'D5', 'Bb2', 62), (4, ['C4', 'E4', 'G4'], 'E5', 'C3', 74)):
    note(cellos, 22, beat, low, 1, loud)
    note(violas, 22, beat, held[0], 1, loud - 4)
    note(violins, 22, beat, held[1], 1, loud - 4)
    note(violins, 22, beat, held[2], 1, loud)
    note(hand, 22, beat, low, 1, loud - 8)
    note(erhu, 22, beat, top, 1, loud)
    note(flute, 22, beat, top, 1, loud - 14)
for i, pitch in enumerate(['E4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'G5']):
    note(harp, 22, 4 + i / 8, pitch, 0.5, 44 + i * 4)

note(cellos, 23, 1, 'D2', 9, 50)
note(cellos, 23, 1, 'A2', 9, 42)
note(violas, 23, 1, 'F#3', 9, 44)
note(violas, 23, 1, 'D4', 9, 44)
note(violins, 23, 1, 'A4', 9, 52)
note(violins, 23, 1, 'F#5', 9, 42)
for pitch, velocity in (('D2', 74), ('A2', 66), ('D3', 64)):
    note(hand, 23, 1, pitch, 9, velocity)
note(piano, 23, 1, 'D5', 3, 64)
note(piano, 23, 1, 'F#5', 3, 68)
for i, pitch in enumerate(['D4', 'F#4', 'A4', 'D5', 'E5', 'F#5', 'A5']):
    note(zither, 23, 1 + i * 0.11, pitch, 5, 56 + i * 3)
    note(harp, 23, 1.05 + i * 0.11, pitch, 5, 46 + i * 2)
note(erhu, 23, 1, 'F#5', 3.5, 82)
note(bass, 23, 1, 'D2', 4, 74)
note(drums, 23, 1, 35, 2, 78)

# The name, and the idea once more, ending on the highest note there is in all of it.
hit(piano, T['word'], 'F#5', 0.6, 58)
hit(piano, T['word'] + 0.4, 'E5', 0.6, 52)
hit(piano, T['line'], 'D5', 5, 58)
hit(vibes, T['line'], 'A5', 5, 58)
hit(vibes, T['address'], 'D6', 4, 64)

# --- What it is -------------------------------------------------------------------------

project = song.project
project['mix']['target_lufs'] = -16
project['association'] = {
    **{k: v for k, v in json.loads((HERE / 'association.json').read_text()).items() if k in ('source', 'seed', 'words')},
    'whole': 'A writer camping under a blanket lifts a collage out of a cardboard wardrobe drawer, dunks a bamboo brush, and the ink spreads at the fringe; the page goes down a wire to a mailbox; friends come to the campsite one by one; the stone, turned true on a lathe, takes the last touchdown.',
    'gives': [
        {'level': 'sounds', 'what': 'bamboo: a bridged zither and a flute; the erhu beside them', 'where': 'zither, flute, erhu'},
        {'level': 'rhythm', 'what': 'the lathe: a left hand that turns up and down in even eighths', 'where': 'hand, bars 3-21'},
        {'level': 'form', 'what': 'collage: one figure pasted in three voices', 'where': 'modes'},
        {'level': 'harmony', 'what': 'touchdown: down onto D by the lowered sixth and seventh', 'where': 'bars 22-23'},
    ],
}
project['plan'] = {
    'identity': 'a pentatonic turn that rises, falls and asks, on plucked and bowed strings over a piano that keeps turning',
    'high_point': {'section': 'home', 'means': 'every player, the widest range, and home reached by Bb and C as the ink opens'},
    'sections': [
        {'section': 'drop', 'leads': 'zither'},
        {'section': 'write', 'leads': 'piano'},
        {'section': 'gather', 'leads': 'erhu'},
        {'section': 'board', 'leads': 'zither', 'dynamics': 'softer'},
        {'section': 'modes'},
        {'section': 'together', 'leads': 'piano', 'dynamics': 'louder'},
        {'section': 'home', 'dynamics': 'louder'},
    ],
}
song.decisions_from('decisions.md')
expression.apply(project, seed=blocks.seed(TITLE), drift='time')
print(song.save(str(HERE / 'song.json')))
