# Work by others

`dist/worker.js` has in it what starts [Typst](https://github.com/typst/typst) in a browser, from the packages `@myriaddreamin/typst-ts-web-compiler` and `@myriaddreamin/typst-ts-renderer` 0.7.0 of [typst.ts](https://github.com/Myriad-Dreamin/typst.ts), copyright 2023-2025 Myriad-Dreamin, unchanged but for being put into one file. `npx inkstone-typst` copies the WebAssembly of these packages, packed with gzip, into a folder of yours. Typst is copyright (c) The Typst Project Developers. Both are under the [Apache License 2.0](APACHE-2.0.txt).

The fonts it copies are Inter, Source Serif 4, Geist Mono, Noto Sans SC, Noto Serif SC, LXGW WenKai and STIX Two Math, each under the SIL Open Font License 1.1. Their licences are in the packages they come from.
