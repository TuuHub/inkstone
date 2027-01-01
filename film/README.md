# The film

A minute about Inkstone, in one take: one plane, one camera, no cuts.

```sh
bun install          # here, in film/, and in the repository's root
bun run preview      # Remotion Studio
bun run render       # out/inkstone.mp4, 1080p60
bun run render:4k    # out/inkstone-4k.mp4
```

The sound needs Python with `numpy` and `mido`, `ffmpeg`, and `fluidsynth` with
`fluid-soundfont-gm`.

- `src/timeline.json` says when everything happens. The picture and the sound both go by it.
- `src/camera.ts` is the one camera.
- The windows are drawn for the film, with the app's own tokens and icons (`packages/ui`).
  When the app changes, they do not by themselves.
- The Board is filmed as it is on the branch `claude/board-6-bench`, which is not in `main` yet.

## Whose it is

The music is written in `audio/compose.py` and played with FluidR3 GM (MIT). The noises
are made there too. Pictures: `demo/media/credits.ts`. Letters: Inter and Source Serif 4
(OFL). [Remotion](https://www.remotion.dev/license) is free for people and for companies
of up to three; a larger company needs a licence of it.
