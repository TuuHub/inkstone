# Ink in Water

The film's music. `compose.py` is the score, every note of it written there; `decisions.md`
answers what the skill's review asked of it; `association.json` is the draw of words it began
from. `../music.ogg` is what it sounds like, kept so that the film builds without any of this.

To change it, with [music-production](https://github.com/owoevan-dev/music-skill) 0.20.0
cloned, its environment set up as its `references/setup.md` says and these banks fetched
(`--tier lite --only piano_salamander,vcsl_world,vcsl,vsco,vsco_strings,erhu`):

```sh
export MUSIC_SKILL=<clone>/skills/music-production MUSIC_SKILL_CONFIG=<the configuration with the banks>
python compose.py                                                   # song.json
python $MUSIC_SKILL/scripts/studio.py review song.json --output <new folder>
python $MUSIC_SKILL/scripts/studio.py render song.json --output <new folder>
ffmpeg -i <that folder>/master.wav -t 60 -af afade=t=out:st=57.6:d=2.4 -c:a libvorbis -q:a 6 ../music.ogg
```

`python` is the one of the skill's environment. Then `../compose.py` says whether the whole is
still soft enough.
