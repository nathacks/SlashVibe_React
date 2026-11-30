# slashvibe-react

Write SlashVibe device screens in React. The device has no browser: it shows
480×800 JPEG frames. This package turns a React tree into those frames, gives
you hooks for the keys, joystick, settings and sidebar, previews the same screen
in a browser, and builds a plugin folder and zip that the SlashVibe app imports.

```
React (hooks, state) → react-reconciler → Satori (flexbox → SVG) → resvg-wasm → rotate → JPEG → device
```

About 40–60 ms per frame, only on commits, plus a 1 s keep-alive. Pure JS and
WASM: nothing is compiled on the user's Mac, and a plugin only needs Node.js 22.4+.

## Install

Not published. Build the tarball here, then depend on it:

```sh
# in this repository
bun install
bun run pack                      # → slashvibe-react.tgz (dist/ only, like a published package)

# in your plugin
bun add react react-dom slashvibe@file:../SlashVibe_APP/sdk/node slashvibe-react@file:../SlashVibe_React/slashvibe-react.tgz
```

`slashvibe` (the official client library from the SlashVibe_APP SDK) and
`react` are peer dependencies: your plugin brings them, so there is one copy of
each. After changing this package, run `bun run pack` again and re-add the
tarball in the plugin.

## Use it

**A screen** (`slashvibe-react`):

```tsx
import { Box, Text, useKeys, useConfig, useBadge } from 'slashvibe-react';

export function Counter() {
  const [n, setN] = useState(0);
  useKeys({
    KEY1: { onPress: () => setN(n + 1), onHold: () => setN(0), holdMs: 1000 },
    LEFT: () => setN(n - 1),
  });
  useBadge(String(n));
  return (
    <Box
      style={{
        width: 800,
        height: 480,
        background: '#000',
        color: '#fff',
        fontFamily: 'Geist',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ fontSize: 72 }}>{String(n)}</Text>
    </Box>
  );
}
```

**The plugin entry** (`slashvibe-react/node`):

```tsx
import { runPlugin } from 'slashvibe-react/node';
runPlugin((host) => ({ element: <Counter />, stop: () => {} }), { fps: 15 });
```

**The browser preview** (`slashvibe-react/browser`), with Vite:

```tsx
import { createBrowserHost, mountPreview } from 'slashvibe-react/browser';
const host = createBrowserHost({ 'my.setting': 3 });
mountPreview(<Counter />, document.getElementById('device')!, host);
```

Keyboard: `1` `2` `3` = KEY1–KEY3 (hold works), arrows = joystick. The speaker
plays through Web Audio, `host.listen` uses the browser microphone.

**The build** (`slashvibe-react/build`, Bun):

```ts
import { buildPlugin } from 'slashvibe-react/build';
await buildPlugin({
  name: 'my-plugin',
  entry: 'src/plugin.tsx',
  manifest: 'manifest.json',
  page: { html: 'src/page/index.html', entry: 'src/page/main.tsx' }, // optional
  zip: true,
});
// → dist/my-plugin/ (Import Plugin… or plugin_sdk.sh sync) and dist/my-plugin.zip
```

**Tests and snapshots** (`slashvibe-react/dev`):

```tsx
import { createHeadlessHost, initRasterForDev, renderHeadless } from 'slashvibe-react/dev';
await initRasterForDev();
const host = createHeadlessHost();
const screen = renderHeadless(<Counter />, host);
host.keys.press('KEY1');
host.keys.release('KEY1');
screen.text(); // the committed tree, to assert on
await screen.jpeg(); // upright 800×480 JPEG; { rotated: true } for the device frame
```

## API

| Export                                                                      | What it does                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useKeys(map, { modal })`                                                   | Binds `KEY1`–`KEY3`, `UP`, `DOWN`, `LEFT`, `RIGHT`. A binding is a function (click) or `{ onPress, onHold, holdMs, onDown, onUp }`. The newest mounted binding wins; `modal` swallows unbound keys, for dialogs. A release reaches the binding that took the press. |
| `useConfig(key)`                                                            | A setting from `manifest.json`, re-rendered when the user changes it                                                                                                                                                                                                |
| `useBadge(text)`                                                            | The plugin's sidebar badge                                                                                                                                                                                                                                          |
| `useHost()`                                                                 | `log`, `page.post/onMessage`, `playSpeaker(pcm32k)`, `listen(onFrame)` (device mic, 16 kHz), `config`, `keys`                                                                                                                                                       |
| `<Box>`, `<Text>`                                                           | A flex box, and one line of text cut with an ellipsis                                                                                                                                                                                                               |
| `runPlugin(setup, { fps, assetsDir })`                                      | Runs the tree as a plugin: display session, frames on commit, keep-alive, keys, speaker pacing (20 ms chunks, dropped while hidden)                                                                                                                                 |
| `buildPlugin(options)`                                                      | Bundles `main.js` (CommonJS) and the page (classic script), copies the WASM modules and fonts to `assets/`, writes the manifest and zips                                                                                                                            |
| `createBrowserHost`, `mountPreview`                                         | The preview                                                                                                                                                                                                                                                         |
| `createHeadlessHost`, `renderHeadless`, `initRasterForDev`, `DEFAULT_FONTS` | Tests and snapshots                                                                                                                                                                                                                                                 |

## What Satori draws

Inline `style` only: flexbox, absolute positioning, borders, radius, colors,
`opacity`, inline `<svg>`, `<img>` with data URLs. Every element with more than
one child needs `display: flex` (`<Box>` sets it). No grid, no CSS files, no
animations. Fonts: Geist and Geist Mono by default (`DEFAULT_FONTS`, OFL); pass
`fonts` to `buildPlugin` and `initRasterForDev` for others (.ttf, .otf or .woff, not .woff2).

## Rules the build already handles

| Rule                                                                                  | How                                                                                  |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| The app runs `main.js` with Node and installs nothing                                 | Everything is bundled into `main.js`; WASM and fonts sit in `assets/`                |
| The page is loaded from `file://`, where module scripts are blocked                   | The page is bundled as a classic script; `type="module"` in the html fails the build |
| A bundler fixes `__dirname` at build time                                             | `runPlugin` finds `assets/` next to `process.argv[1]`                                |
| A parent `package.json` with `"type": "module"` would make Node read `main.js` as ESM | The plugin folder gets its own `{ "type": "commonjs" }`                              |
| `onKeyEvent` reports keys as numbers                                                  | Mapped to `KEY1`–`KEY3`                                                              |

## Develop

```sh
bun run build       # dist/: ESM + .d.ts
bun test
bun run typecheck
bun run pack        # slashvibe-react.tgz
```

`slashvibe` types come from `../SlashVibe_APP/sdk/node` through `tsconfig.json`
`paths`; it is never bundled here.

The name says what it works with; it is not an official SlashVibe package.
