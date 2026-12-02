# slashvibe-react

Write SlashVibe device screens in React. The device has no browser: it shows
480×800 JPEG frames. This package turns a React tree into those frames, gives
you hooks for the keys, joystick, settings and sidebar, previews the same screen
in a browser, and builds a plugin folder and zip that the SlashVibe app imports.

📖 **[Full guide](docs/guide.md)**: screens, keys, host services, renderers,
animation and frame budget, preview, tests, build, install and troubleshooting.

```
React (any react-dom library) → react-dom → happy-dom (DOM + CSS cascade) → DOM → Satori tree → Satori (flexbox → SVG) → resvg (native) → rotate + JPEG → device
```

The plugin renders with the real react-dom into happy-dom, so libraries written
for the browser run unchanged: stylesheets and classes resolve through the CSS
cascade, animation libraries such as motion write their styles into the DOM, and
the device keys arrive as keyboard events on the focused element (STOP `KEY3` =
Escape, ENTER `KEY2` = Enter, joystick = arrows; VOICE `KEY1` sends none). Each frame translates the DOM into the flexbox
subset Satori draws: block flow becomes a column, inline flow a wrapping row.

Frames are drawn only when the DOM changes, at most at the fps tier, plus a 1 s
keep-alive; a change that moves no pixel sends nothing. A plugin runs on one
of two engines, picked at build time:

| Engine | The plugin is                                          | Rotate + JPEG | Frame (M2 Max) | The user installs |
| ------ | ------------------------------------------------------ | ------------- | -------------- | ----------------- |
| `bun`  | one self-contained executable per platform (~30–40 MB) | `Bun.Image`   | ~5 ms          | nothing           |
| `node` | `main.js` and its native packages (~12–22 MB)          | `sharp`       | ~5.5 ms        | Node.js 22.4+     |

If the native packages cannot load (another platform, a binary the OS
refuses), the plugin falls back to resvg-wasm and jpeg-js, about 3–4× slower,
and logs a warning. Rich screens cost more than these figures: ~17 ms for the
Docker screens, against ~80 ms on the fallback.

## Install

On [npm](https://www.npmjs.com/package/@nathacks/slashvibe-react), no token
or `.npmrc` needed:

```sh
bun add react react-dom @nathacks/slashvibe-react
# or
npm install react react-dom @nathacks/slashvibe-react
```

Or start from a template with `bunx @nathacks/slashvibe-react init my-plugin`
(without a folder, it asks for the folder and the manifest id; `--id com.you.my-plugin` sets the id).

The build, the preview server and the `slashvibe-react` CLI run on
[Bun](https://bun.sh) (they use `Bun.build` and `Bun.serve`), so install Bun
even if your project uses npm. Screens, tests and `runPlugin` need only Node.js
22.4+ or Bun.

`slashvibe` (the official client library from the SlashVibe_APP SDK) and
`react` are peer dependencies: your plugin brings them, so there is one copy of
each. `slashvibe` is not published: install it from your own SlashVibe_APP
checkout.

## Use it

Start a new plugin with `bunx @nathacks/slashvibe-react init my-plugin`. Beyond keys,
settings and the badge, the package has typed settings that write the manifest
(`defineSettings`, `useSetting`), state saved across restarts
(`usePersistentState`), `useVisible`, `useLanguage`/`useMessages`, `useMic`,
`tone`, and ready-made `Menu`, `Confirm`, `OnScreenKeyboard`, `FocusGroup`,
`ProgressBar`, `Spinner`, `StatusMessage` and `useToast`: see the
[guide](docs/guide.md).

**A screen** (`@nathacks/slashvibe-react`):

```tsx
import { Box, Text, useKeys, useConfig, useBadge } from '@nathacks/slashvibe-react';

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

**The plugin entry** (`@nathacks/slashvibe-react/node`):

```tsx
import { runPlugin } from '@nathacks/slashvibe-react/node';
runPlugin((host) => ({ element: <Counter />, stop: () => {} }), { fps: 15 });
```

**The browser preview** (`@nathacks/slashvibe-react/browser`), with Vite:

```tsx
import { createBrowserHost, mountPreview } from '@nathacks/slashvibe-react/browser';
const host = createBrowserHost({ 'my.setting': 3 });
mountPreview(<Counter />, document.getElementById('device')!, host);
```

Or let the package serve it (Bun, hot reload). The entry default-exports your screen component:

```sh
bunx slashvibe-react preview src/Counter.tsx --port 5173
# or, with Bun installed
npx slashvibe-react preview src/Counter.tsx --port 5173
```

or `startPreview({ entry, port, config })` from `@nathacks/slashvibe-react/preview`.

Keyboard: `1` `2` `3` = KEY1–KEY3 (hold works), arrows = joystick. The CLI also draws the
device's buttons under the screen (STOP, ENTER, VOICE, joystick), clickable; `mountControls(container, host)` does it in your own page. The speaker
plays through Web Audio, `host.listen` uses the browser microphone.

**The build**, from the CLI (run `slashvibe-react build --help` for every option):

```sh
bunx slashvibe-react build                       # src/plugin.tsx, manifest.json, settings from src/settings.ts
bunx slashvibe-react build --engine bun --zip
bunx slashvibe-react build --target darwin-arm64 linux-arm64
```

The folder name comes from `package.json` (`--name` to change it). Custom fonts
and the page need the API (`@nathacks/slashvibe-react/build`, run with Bun):

```ts
import { buildPlugin } from '@nathacks/slashvibe-react/build';
await buildPlugin({
  name: 'my-plugin',
  entry: 'src/plugin.tsx',
  manifest: 'manifest.json',
  page: { html: 'src/page/index.html', entry: 'src/page/main.tsx' }, // optional
  zip: true,
  engine: 'bun', // default 'node'
  renderer: 'dom', // default; 'reconciler' for the runtime without a DOM, see below
});
// → dist/my-plugin/ (Import Plugin… or plugin_sdk.sh sync) and dist/my-plugin.zip, for this machine

await buildPlugin({ ...options, targets: ALL_TARGETS });
// → dist/my-plugin-darwin-arm64/, -darwin-x64, -linux-x64, -linux-arm64, -win32-x64, each with its zip
```

Without `targets` the build is for the machine that runs it. With `targets`
the native packages of each platform are downloaded once into a cache
(`bun add --os --cpu`), so every platform builds from one Mac. The manifest's
`entry` and `engine` are written for the engine: a compiled Bun plugin is an
executable with no `engine` field, since SlashVibe only knows `node` and
`python`. The manifest has no platform field: each user must import the zip
for their own platform.

**The renderer.** `renderer: 'dom'` (the default) renders with react-dom into
happy-dom, as described at the top. `renderer: 'reconciler'` turns it off and
uses the previous runtime: a small React reconciler hands the tree straight to
Satori, with no DOM, about 2 ms faster a frame on the bench. It draws `<Box>`,
`<Text>`, inline styles and inline SVG; libraries that need a DOM (motion,
stylesheets and classes, focus and keyboard events) do not work there. The
choice is made at build time, like the engine: `runPlugin` reads it from the
build, nothing to pass at runtime. For tests and snapshots of such a plugin,
pass the same choice to `renderHeadless(element, host, { renderer: 'reconciler' })`.

**Tests and snapshots** (`@nathacks/slashvibe-react/dev`):

```tsx
import { createHeadlessHost, initRasterForDev, renderHeadless } from '@nathacks/slashvibe-react/dev';
await initRasterForDev(); // the native pipeline; initRasterForDev(DEFAULT_FONTS, 'wasm') for the fallback
const host = createHeadlessHost();
const screen = renderHeadless(<Counter />, host);
host.keys.press('KEY1');
host.keys.release('KEY1');
screen.text(); // the committed tree, to assert on
await screen.jpeg(); // upright 800×480 JPEG; { rotated: true } for the device frame
```

## API

| Export                                                                      | What it does                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `useKeys(map, { modal })`                                                   | Binds `KEY1`–`KEY3`, `UP`, `DOWN`, `LEFT`, `RIGHT`. A binding is a function (click; on the push for the joystick) or `{ onPress, onHold, holdMs, onDown, onUp, repeat }`; `repeat` calls `onPress` again while held. The joystick is held like a key. The newest mounted binding wins; `modal` swallows unbound keys, for dialogs. A release reaches the binding that took the press. |
| `usePressedKeys(map, { modal })`                                            | `useKeys`, and returns the last press `{ key, at, holdMs? }` of `KEY1`–`KEY3`; `holdMs` (time left until the hold fires) shows 250 ms after a hold key goes down, for a fill                                                                                                                                                                                                          |
| `useTween(target, ms, initial)`, `useElapsed(trigger, ms)`, `ease`          | Frame-paced values for SVG gauges and one-shot effects                                                                                                                                                                                                                                                                                                                                |
| `KEY_GLYPHS`                                                                | The symbols printed on STOP, ENTER and VOICE, as SVG paths in a 32 × 32 box                                                                                                                                                                                                                                                                                                           |
| `useWindowedList(rows, visible)`, `windowed(…)`                             | A joystick list: the selection by key, and the window of rows that scrolls only once the selection leaves it                                                                                                                                                                                                                                                                          |
| `useConfig(key)`                                                            | A setting from `manifest.json`, re-rendered when the user changes it                                                                                                                                                                                                                                                                                                                  |
| `useBadge(text)`                                                            | The plugin's sidebar badge                                                                                                                                                                                                                                                                                                                                                            |
| `useHost()`                                                                 | `log`, `page.post/onMessage`, `playSpeaker(pcm32k)`, `listen(onFrame)` (device mic, 16 kHz), `config`, `keys`                                                                                                                                                                                                                                                                         |
| `<Box>`, `<Text>`                                                           | A flex box, and one line of text cut with an ellipsis                                                                                                                                                                                                                                                                                                                                 |
| `runPlugin(setup, { fps, assetsDir })`                                      | Runs the tree as a plugin: display session, frames on commit, keep-alive, keys, speaker pacing (20 ms chunks, dropped while hidden)                                                                                                                                                                                                                                                   |
| `buildPlugin(options)`, `ALL_TARGETS`                                       | Builds one plugin per target: a Bun executable or `main.js` with its native packages, the page (classic script), the WASM modules and fonts in `assets/`, the manifest, and the zip                                                                                                                                                                                                   |
| `createBrowserHost`, `mountPreview`, `mountControls`, `startPreview`        | The preview                                                                                                                                                                                                                                                                                                                                                                           |
| `createHeadlessHost`, `renderHeadless`, `initRasterForDev`, `DEFAULT_FONTS` | Tests and snapshots                                                                                                                                                                                                                                                                                                                                                                   |

## What Satori draws

Inline `style` only: flexbox, absolute positioning, borders, radius, colors,
`opacity`, inline `<svg>`, `<img>` with data URLs. Every element with more than
one child needs `display: flex` (`<Box>` sets it). No grid, no CSS files, no
animations. Fonts: Geist and Geist Mono by default (`DEFAULT_FONTS`, OFL); pass
`fonts` to `buildPlugin` and `initRasterForDev` for others (.ttf, .otf or .woff, not .woff2).

## Rules the build already handles

| Rule                                                                                  | How                                                                                  |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| The app runs the plugin and installs nothing                                          | Bun: one executable. Node: `main.js` plus `node_modules/` with the native packages   |
| The page is loaded from `file://`, where module scripts are blocked                   | The page is bundled as a classic script; `type="module"` in the html fails the build |
| A bundler fixes `__dirname` at build time                                             | `runPlugin` finds `assets/` next to `process.argv[1]`, or the Bun executable         |
| A parent `package.json` with `"type": "module"` would make Node read `main.js` as ESM | The plugin folder gets its own `{ "type": "commonjs" }`                              |
| `onKeyEvent` reports keys as numbers                                                  | Mapped to `KEY1`–`KEY3`                                                              |

## Develop

```sh
bun run build       # dist/: ESM + .d.ts
bun test            # Bun and fallback pipelines, and plugin builds (downloads natives once)
bun run test:node   # the sharp pipeline, on Node
bun run typecheck
bun run bench       # frame cost on Bun; bench:node on Node
bun run pack        # slashvibe-react.tgz, to try a change in a plugin before a release
```

To release, bump the version (`[Release] Update version to X.Y.Z`), push it to
`main`, then push the `vX.Y.Z` tag: the Publish workflow publishes it to npm
through trusted publishing, with provenance. No npm token is stored.

`npm run <script>` works the same (`npm run build`, `npm test`, `npm run test:node`…):
the scripts call Bun themselves, so Bun must be installed either way.

`slashvibe` is never bundled here. Its types are a hand-copied subset in
`src/slashvibe.d.ts`, because the SDK is not published: re-sync it when the
SDK API changes.

The name says what it works with; it is not an official SlashVibe package.

## Official SlashVibe repositories

- 🖥️ Mac app: [SlashVibeTeam/SlashVibe_APP](https://github.com/SlashVibeTeam/SlashVibe_APP)
- 📟 Screen firmware SDK (ESP32-P4): [SlashVibeTeam/SlashVibe_Screen](https://github.com/SlashVibeTeam/SlashVibe_Screen)
