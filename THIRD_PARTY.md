# Work of others

These parts are not under the TuuHub License. Each keeps its own.

## In this repository

| What | Whose | Licence |
| --- | --- | --- |
| Names and shapes of controls for widgets, `packages/widgets/parts/ui.tsx` | [shadcn/ui](https://github.com/shadcn-ui/ui), copyright (c) 2023 shadcn | MIT |
| Marks of Next.js, Astro, Hugo, Hexo and MCP, `src/client/signs.tsx` | [Simple Icons](https://github.com/simple-icons/simple-icons). The marks belong to their projects | CC0 |
| Styles for formulas, `packages/text/src/maths-style.ts` | [Temml](https://github.com/ronkok/Temml), copyright (c) 2020 Ron Kok | MIT |
| Pairs of traditional and simplified characters, `packages/core/src/shared/han.ts` | [OpenCC](https://github.com/BYVoid/OpenCC), copyright (c) Carbo Kuo and contributors. Put into another form, one simplified character for each | Apache License 2.0 |
| Pictures, film and sound of the demo, `demo/media`, and where they appear in `.github/images` | Named one by one in [`demo/media/credits.ts`](demo/media/credits.ts) | [Unsplash](https://unsplash.com/license), [Pexels](https://www.pexels.com/license/), CC0 |

The MIT licence:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## In what is built from it

`bun run build` puts the libraries named in `package.json` into the app, and their licences, word for word, into `dist/licences.txt`. A running Inkstone shows that file at `/licences.txt`. The typefaces Inter, Geist Mono, Noto Sans SC, Noto Serif SC, Source Serif 4, STIX Two Math and LXGW WenKai stay under the SIL Open Font License 1.1. For a Linux without Chinese letters Noto Sans SC is also cut to three weights in between its own. So do those that only the public demo's first page is set in: [Fraunces](https://github.com/undercasetype/Fraunces), copyright 2020 The Fraunces Project Authors, MaokenFengYaSong (猫啃网风雅宋), copyright 2020 Maoken and XinYuGong, and, for Japanese, Zen Antique Soft, copyright 2021 The Zen Antique Project Authors, and Shippori Mincho B1, copyright 2021 The Shippori Mincho Project Authors. The kana of Zen Antique Soft are cut closer there than it draws them. The capitals TRY IT at its end are drawn after Rock Salt, copyright Font Diner, under the Apache License 2.0. The marks of Claude and ChatGPT on that page belong to Anthropic and OpenAI, and are there only to say which agents can be asked in. GitHub's mark belongs to GitHub, and is there only on the link to the source.

Pages are laid out by [Typst](https://github.com/typst/typst), copyright (c) The Typst Project Developers, under the Apache License 2.0, as built for browsers by [typst.ts](https://github.com/Myriad-Dreamin/typst.ts).

Pictures are written as AVIF by [libavif](https://github.com/AOMediaCodec/libavif), copyright 2019 Joe Drago, and [libaom](https://aomedia.googlesource.com/aom/), copyright (c) 2016, Alliance for Open Media, both under the BSD 2-Clause licence, whose words are at the end of this file. They come as built for the web by [Squoosh](https://github.com/GoogleChromeLabs/squoosh) and [jSquash](https://github.com/jamsinclair/jSquash), under the Apache License 2.0.

The sound of speech is written as MP3 by [lamejs](https://github.com/shijinyu/lamejs), a port of [LAME](https://lame.sourceforge.io), under the GNU Lesser General Public License 3.0. It is used unchanged from the package `@breezystack/lamejs`. To run Inkstone with another version of it, change that line in `package.json` and build again. The texts of the LGPL and the GPL are in `src/parts/licences`.

The components of a board are those of [Astryx](https://www.npmjs.com/package/@astryxdesign/core), copyright (c) Meta Platforms, Inc. and affiliates, under the MIT licence above, which its package names and does not bring.

The ways of the lines on a board are found by libavoid, of [Adaptagrams](https://github.com/mjwybrow/adaptagrams), as built for browsers by [libavoid-js](https://github.com/Aksem/libavoid-js), under the GNU Lesser General Public License 2.1 or later. It is used unchanged from the package `libavoid-js`. To run Inkstone with another version of it, change that line in `package.json` and build again; 0.5 of it writes functions out of words as it loads, which the app does not let a page do.

## Beside it in the image

Two programs come with the Docker image and run on their own when a backup goes to a drive. They are built from their own sources, without the drives and commands that Inkstone has no use for:

| What | Whose | Licence |
| --- | --- | --- |
| [restic](https://github.com/restic/restic) | Copyright (c) 2014, Alexander Neumann | BSD 2-Clause |
| [rclone](https://github.com/rclone/rclone) | Copyright (C) 2019 by Nick Craig-Wood | MIT |

The libraries in them are under the MIT, BSD, ISC, Apache 2.0, Mozilla Public 2.0 and CC0 licences. The image has all of these word for word in `/usr/local/share/licences`. The sources are at the addresses above, under the versions named in `drives`, which also says what is left out.

The BSD 2-Clause licence, of restic, libavif and libaom:

> Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:
>
> 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.
> 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.
>
> THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
