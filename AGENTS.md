# Agent instructions for slashvibe-react

This package turns React into SlashVibe device frames and builds plugins. Its
consumers install the packed tarball, so a change only reaches them after
`bun run pack` here and a re-install there (`bun run update-layer` in Docker Guard).

- Keep React, react-dom and `slashvibe` as peer dependencies. A second React copy breaks hooks; `slashvibe` is a local `file:` package that Bun cannot resolve transitively.
- `render/`, `core/` and `react/` end up in plugin bundles: no `node:fs`, no `createRequire` there. File access belongs in `runtime/node.tsx` (reads `assets/`) and `tooling/` (build and test time).
- Device screens must look the same in Satori and in the browser: inline styles, flexbox, `display: flex` on multi-child elements.
- Verify: `bun run typecheck`, `bun test`, then in a consumer: its tests, a snapshot, and the SlashVibe_APP real-host smoke test on the built plugin.
