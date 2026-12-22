# Work of others

These parts are not under the TuuHub License. Each keeps its own.

## In this repository

| What | Whose | Licence |
| --- | --- | --- |
| Shapes of drawn faces, `src/shared/face/draw.ts` | [boring-avatars](https://github.com/boringdesigners/boring-avatars), copyright (c) 2021 boringdesigners | MIT |
| Their colours, `src/shared/face/palettes.ts` | [Nice Color Palettes](https://github.com/Jam3/nice-color-palettes), copyright (c) 2016 Jam3 | MIT |
| Names and shapes of controls for widgets, `src/parts/ui.tsx` | [shadcn/ui](https://github.com/shadcn-ui/ui), copyright (c) 2023 shadcn | MIT |
| Marks of Next.js, Astro, Hugo, Hexo and MCP, `src/client/signs.tsx` | [Simple Icons](https://github.com/simple-icons/simple-icons). The marks belong to their projects | CC0 |
| Styles for formulas, `src/shared/text/maths-style.ts` | [Temml](https://github.com/ronkok/Temml), copyright (c) 2020 Ron Kok | MIT |
| Pictures, film and sound of the demo, `demo/media`, and where they appear in `.github/images` | Named one by one in [`demo/media/credits.ts`](demo/media/credits.ts) | [Unsplash](https://unsplash.com/license), [Pexels](https://www.pexels.com/license/), CC0 |

The MIT licence:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## In what is built from it

`bun run build` puts the libraries named in `package.json` into the app, and their licences, word for word, into `dist/licences.txt`. A running Inkstone shows that file at `/licences.txt`. The typefaces Inter, Noto Serif SC, Source Serif 4, STIX Two Math and LXGW WenKai stay under the SIL Open Font License 1.1.

The sound of speech is written as MP3 by [lamejs](https://github.com/shijinyu/lamejs), a port of [LAME](https://lame.sourceforge.io), under the GNU Lesser General Public License 3.0. It is used unchanged from the package `@breezystack/lamejs`. To run Inkstone with another version of it, change that line in `package.json` and build again. The texts of the LGPL and the GPL are in `src/parts/licences`.
