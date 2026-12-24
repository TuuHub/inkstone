# Work by others

`@tuuhub/inkstone/typst/worker` has in it what starts [Typst](https://github.com/typst/typst) in a browser, from the packages `@myriaddreamin/typst-ts-web-compiler` and `@myriaddreamin/typst-ts-renderer` 0.7.0 of [typst.ts](https://github.com/Myriad-Dreamin/typst.ts), copyright 2023-2025 Myriad-Dreamin, unchanged but for being put into one file. `npx @tuuhub/inkstone typst` copies the WebAssembly of these packages, packed with gzip, into a folder of yours. Typst is copyright (c) The Typst Project Developers. Both are under the [Apache License 2.0](APACHE-2.0.txt).

What unpacks the fonts comes from [wawoff2](https://github.com/fontello/wawoff2) 2.0.1, copyright 2013-2017 by the WOFF2 Authors, with Brotli, copyright 2009-2016 by the Brotli Authors, both under the MIT license. Three of its functions are written another way, so that a page needs no `'unsafe-eval'` for them.

The fonts it copies are Inter, Source Serif 4, Geist Mono, Noto Sans SC, Noto Serif SC, LXGW WenKai and STIX Two Math, each under the SIL Open Font License 1.1. Their licences are in the packages they come from.
