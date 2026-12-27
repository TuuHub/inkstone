// The letters a board takes with it, read into its script as a data address (build.ts).
declare module '*.woff2' { const data: string; export default data; }
// And what finds the ways of its lines. The app's types know of it already, those of the kit do not.
declare module '*.wasm' { const file: unknown; export default file; }
