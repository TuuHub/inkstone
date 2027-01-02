# The film

A minute about Inkstone, in one take: one plane, one camera, no cuts. It looks as the pages of
Linear and Vercel do: hairlines, black and white, no serifs, no letters of one width and no
purple. There are two of it: by night (`Film`) and by day (`FilmByDay`).

```sh
bun install          # here, in film/, and in the repository's root
bun run preview      # Remotion Studio
bun run render       # out/inkstone.mp4, 1080p60
bun run render:by-day
bun run render:4k    # out/inkstone-4k.mp4
```

The sound needs Python with `numpy`, and `ffmpeg`.

- The music is *Ink in Water*, written for the film: `audio/score/` has the score and says how it
  is played again, `audio/music.ogg` is how it sounds. `audio/compose.py` adds the noises.

- `src/timeline.json` says when everything happens. The picture and the sound both go by it.
- `src/camera.ts` is the one camera.
- The end is the product's own: the ink of `ui/Ink.tsx`, and the inkstone of `ui/water.ts` and
  `ui/stone/`, drawn at the moments the film names (`src/shaders.tsx`).
- The windows are drawn for the film, with the app's own tokens and icons (`packages/ui`).
  When the app changes, they do not by themselves.
- The Board is filmed as it is on the branch `claude/board-6-bench`, which is not in `main` yet.

## Whose it is

The music is this project's own. It is played on the Salamander Grand Piano (Alexander Holm,
public domain), on instruments of VCSL and VSCO 2 Community Edition (Versilian Studios, CC0) and
on a CC0 erhu, as [music-production](https://github.com/owoevan-dev/music-skill) builds them. The
noises are made from sines and chance in `audio/compose.py`, which refuses to write a sound that
is sharp. Pictures: `demo/media/credits.ts`. Letters: Inter (OFL).
[Remotion](https://www.remotion.dev/license) is free for people and for companies of up to
three; a larger company needs a licence of it.
