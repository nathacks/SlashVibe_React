# Agent instructions for slashvibe-react

This package turns React into SlashVibe device frames and builds plugins. It is
published on npm as `@nathacks/slashvibe-react` by the Publish workflow when a
`v*` tag on `main` is pushed (trusted publishing, no token). To try a change in a
consumer before a release, `bun run pack` here and re-install the tarball there
(`bun run update-layer` in Docker Guard).

- Keep React, react-dom and `slashvibe` as peer dependencies. A second React copy breaks hooks; `slashvibe` is a local `file:` package that Bun cannot resolve transitively.
- `render/`, `core/` and `react/` end up in plugin bundles: no `node:fs`, no `createRequire` there. File access belongs in `runtime/assets.ts` (reads `assets/`) and `tooling/` (build and test time).
- Two engines draw frames: `bun` (resvg native + `Bun.Image`) and `node` (resvg native + `sharp`), with resvg-wasm + jpeg-js as the fallback. Native packages are only loaded in `runtime/native-backend.ts`, through `import()` with a literal name, so the Bun compiler embeds them and the Node bundle keeps them external.
- Device screens must look the same in Satori and in the browser: inline styles, flexbox, `display: flex` on multi-child elements.
- Verify: `bun run typecheck`, `bun test`, `bun run test:node`, then in a consumer: its tests, a snapshot, and the SlashVibe_APP real-host smoke test on the built plugin, for each engine. Frame cost: `bun run bench` and `bun run bench:node`.

## Code style

Write code a human reads in one pass, not dense one-liners.

- One step per block: separate validate / compute / output with a blank line.
- Braces on every `if`, even a one-line `return`.
- Full names (`font`, `event`, `source`), no `f`, `e`, `s`. Name a dense expression with a variable instead of nesting it.
- A long function is split into small named functions.
- Comments: only inside a function, and only for a "why" the code cannot show (a hardware constraint, a non-obvious order, a cache). No JSDoc, no section banners, no comment that repeats the code.
