# The film

A minute about Inkstone, in one take: one plane, one camera, no cuts. It looks as the pages of
Linear and Vercel do: near black, hairlines, black and white, no serifs and no purple.

```sh
bun install          # here, in film/, and in the repository's root
bun run preview      # Remotion Studio
bun run render       # out/inkstone.mp4, 1080p60
bun run render:4k    # out/inkstone-4k.mp4
```

The sound needs Python with `numpy`, and `ffmpeg`.

- `src/timeline.json` says when everything happens. The picture and the sound both go by it.
- `src/camera.ts` is the one camera.
- The windows are drawn for the film, in the app's dark theme, with its own tokens and icons (`packages/ui`).
  When the app changes, they do not by themselves.
- The Board is filmed as it is on the branch `claude/board-6-bench`, which is not in `main` yet.

## Whose it is

The music and the noises are made from sines and chance in `audio/compose.py`, which refuses
to write a sound that is sharp. Pictures: `demo/media/credits.ts`. Letters: Inter and Geist Mono
(OFL). [Remotion](https://www.remotion.dev/license) is free for people and for companies
of up to three; a larger company needs a licence of it.
