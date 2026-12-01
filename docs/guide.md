# slashvibe-react guide

How to write, preview, test, build and ship a SlashVibe device plugin with
`@nathacks/slashvibe-react`. The [README](../README.md) is the short version;
this guide covers every part of the package.

- [1. How it works](#1-how-it-works)
- [2. Quick start](#2-quick-start)
- [3. The device](#3-the-device)
- [4. Writing screens](#4-writing-screens)
- [5. Keys and joystick](#5-keys-and-joystick)
- [6. Host services](#6-host-services)
- [7. The plugin entry: `runPlugin`](#7-the-plugin-entry-runplugin)
- [8. Renderers: `dom` and `reconciler`](#8-renderers-dom-and-reconciler)
- [9. Animation and frame budget](#9-animation-and-frame-budget)
- [10. Browser preview](#10-browser-preview)
- [11. Tests and snapshots](#11-tests-and-snapshots)
- [12. Building the plugin](#12-building-the-plugin)
- [13. Installing in SlashVibe](#13-installing-in-slashvibe)
- [14. Troubleshooting](#14-troubleshooting)
- [15. API reference](#15-api-reference)

## 1. How it works

The SlashVibe device has no browser. A plugin is a process the SlashVibe app
starts on the Mac; it sends the device JPEG frames and receives its key presses.
This package lets you write that screen in React:

```
your React tree
  → react-dom into happy-dom (the default `dom` renderer)
  → the DOM, translated into the flexbox subset Satori draws
  → Satori (layout + SVG) → resvg (pixels) → rotate + JPEG
  → the SlashVibe app → the device
```

- A frame is drawn only when the screen changes, at most at the frame rate you
  ask for, plus a keep-alive every second. A change that moves no pixel sends
  nothing.
- Every frame is redrawn whole. Its cost decides how smooth animations are
  (see [section 9](#9-animation-and-frame-budget)).
- The same React tree runs in three places: the plugin, the browser preview,
  and the headless renderer for tests and snapshots.
- The user installs nothing: the build produces a self-contained plugin.

The package has one entry point per place:

| Import                              | Use it in                                       |
| ----------------------------------- | ----------------------------------------------- |
| `@nathacks/slashvibe-react`         | Screens: `Box`, `Text`, `useKeys`, `useConfig`… |
| `@nathacks/slashvibe-react/node`    | The plugin entry: `runPlugin`                   |
| `@nathacks/slashvibe-react/browser` | A browser preview page                          |
| `@nathacks/slashvibe-react/preview` | Starting the preview server from a script       |
| `@nathacks/slashvibe-react/dev`     | Tests and snapshots                             |
| `@nathacks/slashvibe-react/build`   | The build script                                |

## 2. Quick start

### Start from a template

```sh
bunx slashvibe-react init my-plugin
```

`init` writes a project into an empty folder: `manifest.json`, typed settings
(`src/settings.ts`), a screen, the plugin entry, a build script, a test and the
`.npmrc`, then prints the commands that install the packages. The manifest id
starts as `com.example.<name>`: change it to a domain you own before you
release, it can never change after.

### Install

The package is on GitHub Packages. Point the scope at the registry with a token
that has `read:packages`:

```sh
# .npmrc
@nathacks:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
```

```sh
bun add react react-dom @nathacks/slashvibe-react
# or
npm install react react-dom @nathacks/slashvibe-react
```

Install [Bun](https://bun.sh) even if your project uses npm: the build, the
preview server and the `slashvibe-react` CLI run on Bun. `slashvibe`, the
client library of the SlashVibe_APP SDK, is a peer dependency that is not
published: install it from your SlashVibe_APP checkout.

### A minimal plugin

```
my-plugin/
  manifest.json
  scripts/build.ts
  src/Counter.tsx
  src/plugin.tsx
```

`manifest.json`, read by the SlashVibe app. Never change `id` once users have
installed the plugin: settings and data are kept by `id`.

```json
{
  "id": "dev.example.counter",
  "displayName": "Counter",
  "entry": "main.js",
  "version": "0.1.0",
  "config": [{ "key": "counter.step", "title": "Step", "type": "number", "defaultValue": 1 }]
}
```

`src/Counter.tsx`, the screen:

```tsx
import { useState } from 'react';
import { Box, Text, useBadge, useConfig, useKeys } from '@nathacks/slashvibe-react';

export default function Counter() {
  const step = useConfig<number>('counter.step') ?? 1;
  const [count, setCount] = useState(0);

  useKeys({
    KEY2: () => setCount((value) => value + step), // ENTER
    KEY3: { onPress: () => setCount((value) => value - step), onHold: () => setCount(0) }, // STOP; hold resets
  });
  useBadge(String(count));

  return (
    <Box
      style={{
        width: 800,
        height: 480,
        alignItems: 'center',
        justifyContent: 'center',
        background: '#000',
        color: '#fff',
        fontFamily: 'Geist',
      }}
    >
      <Text style={{ fontSize: 96, fontWeight: 700 }}>{String(count)}</Text>
    </Box>
  );
}
```

`src/plugin.tsx`, the entry the app runs:

```tsx
import { runPlugin } from '@nathacks/slashvibe-react/node';
import Counter from './Counter';

runPlugin(() => ({ element: <Counter /> }), { fps: 30 });
```

`scripts/build.ts`:

```ts
import { buildPlugin } from '@nathacks/slashvibe-react/build';

await buildPlugin({
  name: 'counter',
  entry: 'src/plugin.tsx',
  manifest: 'manifest.json',
  engine: 'bun',
  zip: true,
});
```

Then:

```sh
bunx slashvibe-react preview src/Counter.tsx   # see it in the browser, hot reload
bun scripts/build.ts                            # dist/counter/ and dist/counter.zip
```

Import `dist/counter.zip` in the SlashVibe app (see [section 13](#13-installing-in-slashvibe)).

## 3. The device

### The canvas

- You draw an **800 × 480** landscape screen (`LOGICAL_WIDTH`, `LOGICAL_HEIGHT`).
- The device takes 480 × 800 portrait JPEGs: the plugin rotates each frame
  before encoding. You never deal with the rotation.
- The root element must be **one** element, usually a `Box` of exactly 800 × 480
  with a background color. Satori's default text color is black: set `color`.

### The controls

Under the screen, left to right:

| Physical key | Key in your code           | Glyph on the key      | Usual meaning                                  |
| ------------ | -------------------------- | --------------------- | ---------------------------------------------- |
| ⇆            | `KEY4`                     | two arrows            | The app's source switch: never reaches plugins |
| **STOP**     | `KEY3`                     | ⊘ circle with a slash | Stop, cancel, dismiss (hold: stronger action)  |
| **ENTER**    | `KEY2`                     | ↵ return arrow        | Open, confirm, send                            |
| **VOICE**    | `KEY1`                     | sound wave            | Hold to talk                                   |
| joystick     | `UP` `DOWN` `LEFT` `RIGHT` |                       | Select, switch tabs, go back                   |

The numbers run **right to left**: the app numbers the keys 4 · 3 · 2 · 1 from
the left, and the package passes that number as `KEY<n>`. `KEY1` is VOICE, not
the leftmost key.

If you draw a key bar at the bottom of the screen, put its slots in the same
order as the keys (STOP, ENTER, VOICE) and say what each key does on this
screen. The device is used with these controls only: do not show keyboard
hints such as "press 1".

## 4. Writing screens

### `Box` and `Text`

- `<Box style>` is a `div` with `display: flex`.
- `<Text style>` is one line of text: `white-space: nowrap`, and cut with an
  ellipsis when it is too long (`overflow: hidden`, `text-overflow: ellipsis`).
  Give it a `maxWidth` or a flex parent that limits it.

Any element works with the default `dom` renderer (`div`, `span`, `img`, `svg`,
`button`…); `Box` and `Text` are shortcuts. With the `reconciler` renderer use
`Box`, `Text`, `img` and inline `svg` only.

### What Satori draws

Satori draws a subset of CSS. The [browser preview](#10-browser-preview) uses a
real browser and can look right while the device does not: check with
[snapshots](#11-tests-and-snapshots).

| Works                                                                      | Does not work                               |
| -------------------------------------------------------------------------- | ------------------------------------------- |
| Flexbox, `position: absolute` / `relative`, `gap`, margins, paddings       | Grid, floats, `display: block` flow as such |
| Borders, `borderRadius`, colors, `opacity`                                 | CSS animations and transitions              |
| `linear-gradient` and `radial-gradient` backgrounds, with `backgroundSize` | `filter`, `backdrop-filter`                 |
| `transform`: translate, scale, rotate                                      | Fonts you did not register                  |
| `boxShadow` (costly when blurred, see section 9)                           | `.woff2` fonts                              |
| Inline `<svg>` (with `style` for positioning), `<img>` with a data URL     | Images loaded from a URL or a file path     |

Rules that save time:

- **Every element with more than one child needs `display: flex`.** `Box` sets
  it. With the `dom` renderer, a block element is translated to a column and an
  inline one to a wrapping row, but explicit flex is clearer.
- **Sizes do not include padding by default.** A `Box` with `width: 240` and
  `padding: '0 20px'` is 280 px wide. Add `boxSizing: 'border-box'` when you
  set a fixed size and a padding.
- **Number values are pixels**: `fontSize: 18`, `width: 240`.
- **One root element** for the whole screen.

### Fonts

Geist (400, 600, 700) and Geist Mono (400) are bundled by default
(`DEFAULT_FONTS`, OFL). To use others, give the same list to the build and to
the dev renderer:

```ts
// scripts/fonts.ts
import { createRequire } from 'node:module';
import { DEFAULT_FONTS, type FontSpec } from '@nathacks/slashvibe-react/build';

const require = createRequire(import.meta.url);

function outfit(weight: 400 | 500 | 600): FontSpec {
  return {
    name: 'Outfit',
    weight,
    path: require.resolve(`@fontsource/outfit/files/outfit-latin-${weight}-normal.woff`),
  };
}

export const FONTS: FontSpec[] = [...DEFAULT_FONTS, outfit(400), outfit(500), outfit(600)];
```

```ts
await buildPlugin({ ...options, fonts: FONTS });
await initRasterForDev(FONTS); // tests and snapshots
```

Fonts are `.ttf`, `.otf` or `.woff`, not `.woff2`. Refer to them by `name` in
`fontFamily`. In the browser preview, load the same font with CSS (for example
`import '@fontsource/outfit/400.css'`). When you pass `fonts`, the default fonts'
license is no longer copied: ship the licenses of your own fonts.

### Images and SVG

- Inline `<svg>` is drawn by resvg: icons, gauges, charts. Give it `width`,
  `height` and `viewBox`. `style` on the `<svg>` (for example
  `position: 'absolute'`) works.
- `<img>` needs a `data:` URL (PNG, JPEG or SVG) and explicit `width` and
  `height`. There is no network or file access at render time.

## 5. Keys and joystick

### `useKeys(map, options)`

```tsx
useKeys({
  KEY2: () => open(), // a function: called on release (a click)
  KEY3: {
    onPress: () => stop(), // released before holdMs
    onHold: () => askRemove(), // still held after holdMs
    holdMs: 1200, // default 1000
  },
  KEY1: {
    onDown: () => startRecording(), // pressed
    onUp: () => stopRecording(), // released
  },
  LEFT: () => back(), // a function on the joystick: called on the push
  UP: { onPress: () => move(-1), repeat: true }, // again and again while held
  DOWN: { onPress: () => move(1), repeat: true },
});
```

| Binding                 | When it fires                                                                      |
| ----------------------- | ---------------------------------------------------------------------------------- |
| a function              | On release for `KEY1`–`KEY3`; on the push for the joystick                         |
| `onDown` / `onUp`       | On press / on release                                                              |
| `onPress`               | On release, unless `onHold` already fired                                          |
| `onHold` with `holdMs`  | Once, when the key is still held after `holdMs` (default 1000 ms)                  |
| `onPress` with `repeat` | On the push, then every 100 ms after 400 ms held, until release (`onHold` ignored) |

- **The joystick is held like a key.** A direction is pressed when the stick
  leaves the center and released when it comes back, so `onDown`, `onUp`,
  `onHold` and `repeat` work on `UP`, `DOWN`, `LEFT`, `RIGHT` too.
- **A repeat calls the latest handlers** of the layer that took the press, so a
  closure over state that changed between two repeats is not stale.
- **The newest mounted `useKeys` wins.** Each call registers a layer; a key
  goes to the most recent layer that binds it.
- **`{ modal: true }` stops keys from falling through.** A dialog that binds
  only `KEY2` and `KEY3` with `modal` also swallows `LEFT`, `KEY1` and the rest,
  so the screen below does not react.
- **A release goes to the binding that took the press**, even if the screen
  changed in between.
- The handlers can change on every render: the layer always calls the latest
  ones.

### Showing the press: `usePressedKeys(map, options)`

The same as `useKeys`, and it also returns the last press of `KEY1`–`KEY3`, so
the screen can light the key the device took and fill a hold button:

```tsx
import { KEY_GLYPHS, usePressedKeys } from '@nathacks/slashvibe-react';

const pressed = usePressedKeys({
  KEY3: { onPress: stop, onHold: remove, holdMs: 1200 },
  KEY2: open,
});
// pressed: { key: 'KEY3', at: 1733069712000, holdMs?: 950 } | null
```

- `at` is when the key went down: start a short press animation from it.
- `holdMs` appears 250 ms after a hold key goes down, so a click never starts
  the fill, and it is the time left until the hold fires: animate a fill over
  it and it ends exactly as the hold fires. It goes away when the key is
  released or the hold fires.
- `KEY_GLYPHS.stop`, `.enter` and `.voice` are the symbols printed on the
  keys, as SVG paths in a 32 × 32 box, to draw a key bar that matches them.

### Lists: `useWindowedList(rows, visible)`

The screen shows a few rows at a time. `useWindowedList` keeps the selection
(by each row's `key`, so it follows its row when the data refreshes) and the
window of rows to draw: the window stays put while the selection moves inside
it, and scrolls only once the selection leaves it.

```tsx
const list = useWindowedList(containers, 5);

useKeys({
  UP: { onPress: () => list.select(-1), repeat: true },
  DOWN: { onPress: () => list.select(1), repeat: true },
  KEY2: () => open(containers[list.index]),
});

// list.rows: the rows to draw; list.selected: the selected one among them.
```

When the selection lives elsewhere (in your own state, to survive a change of
screen), call `windowed(rows, selectedKey, visible, previousStart)` and keep
the returned `start` for the next call.

### Ready-made components

They draw on the black screen in white, take their keys with `useKeys`, and
render the same in Satori and in the browser.

```tsx
<Menu items={[{ key: 'ps', label: 'Containers', detail: '12' }]} onSelect={open} onBack={close} visible={6} />;
```

| Component or hook                                                              | What it does                                                                                                                                                                                                    |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `<Menu items onSelect onBack? visible? rowHeight? active? renderItem?>`        | A list on `useWindowedList`: joystick up and down (held, it repeats), ENTER picks, STOP calls `onBack`. `active={false}` releases its keys.                                                                     |
| `<Confirm title message? confirmLabel? cancelLabel? tone? onConfirm onCancel>` | A question over the screen: ENTER confirms, STOP cancels. It is modal: the screen under it gets no key.                                                                                                         |
| `<OnScreenKeyboard onSubmit onCancel? initial? title? maxLength?>`             | Text entry with the joystick: ENTER types the key under the cursor (`ABC` shifts, `OK` submits), STOP erases, a held STOP calls `onCancel`. Modal.                                                              |
| `<FocusGroup axis?>` and `useFocus(id)`                                        | Moves the focus between parts of a screen: left and right (`axis="vertical"`: up and down) walk the parts in render order. `useFocus` returns `{ focused, focus }`; pass `active={focused}` to a `Menu` inside. |
| `<ProgressBar value tone?>`                                                    | A bar from 0 to 1                                                                                                                                                                                               |
| `<Spinner size? tone?>`                                                        | Three dots that take turns, four steps a second                                                                                                                                                                 |
| `<StatusMessage tone?>` and `useToast(durationMs?)`                            | A message with a colored edge; `useToast` returns `{ toast, show(text, tone?) }` and clears it after `durationMs` (2 s)                                                                                         |

`tone` is `normal`, `accent`, `success`, `warning` or `error` (colors in
`TONE_COLORS`).

A modal component opened **after** the screen took its keys sits on top of
them, which is what happens when a key opens it. One that is on the screen
from the first render registers before its parents: show it from state set by
a key or an event, not unconditionally.

### Keyboard events (the `dom` renderer)

With the `dom` renderer the keys also reach the focused DOM element as keyboard
events, so components written for the browser react to them:

| Device key     | `KeyboardEvent.key`                               |
| -------------- | ------------------------------------------------- |
| STOP (`KEY3`)  | `Escape`                                          |
| ENTER (`KEY2`) | `Enter`                                           |
| VOICE (`KEY1`) | none                                              |
| joystick       | `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight` |

`useKeys` works with both renderers; prefer it for your own screens.

## 6. Host services

`useHost()` returns the host the screen runs in: the real app in a plugin, a
browser stand-in in the preview, a headless one in tests.

### Settings: `useConfig(key)`

```tsx
const interval = useConfig<number>('my.interval') ?? 3;
```

Settings are declared in `manifest.json` under `config`: `key`, `title`,
`type` (`string`, `secret`, `number`, `boolean`, `choice` with `options`) and
`defaultValue`. The user edits them in the app; `useConfig` re-renders when one
changes. Outside React, use `host.config.get(key)` and
`host.config.onChange(listener)` (it returns an unsubscribe function).

**Typed settings.** Declare them once in code and let the build write the
manifest's `config`:

```ts
// src/settings.ts
import { defineSettings } from '@nathacks/slashvibe-react';

export const settings = defineSettings({
  'counter.step': { title: 'Step', type: 'number', defaultValue: 1 },
  'counter.theme': { title: 'Theme', type: 'choice', options: ['dark', 'light'] },
});
```

```tsx
const step = useSetting(settings, 'counter.step'); // number
const theme = useSetting(settings, 'counter.theme'); // 'dark' | 'light'
```

```ts
await buildPlugin({ ...options, settings }); // writes manifest.config, checks keys and choices
```

`useSetting` falls back to the declared default, then to the app's own (the
first choice, `''`, `0`, `false`): the app always writes every key, so the
fallback only shows in the preview and in tests. With `settings`, leave
`config` out of `manifest.json`: the build refuses two lists.

Read a `secret` with `config.get` only when you need it. Never log it, never put
it on a command line or in a URL: logs land on the plugin's Output tab.

### Persistent state: `usePersistentState(key, initial)`

```tsx
const [favorites, setFavorites] = usePersistentState<string[]>('favorites', []);
setFavorites((current) => [...current, id]);
```

Like `useState`, but the value survives a restart and an upgrade: the app
stores it in `state.json` in the plugin's data directory. Values must be JSON.
Every component reading the same key re-renders together. Outside React:
`host.state.get(key)`, `host.state.set(key, value)`. In the preview the state
lives in `localStorage`; in tests, in memory. For files, write to
`host.dataPath` (the data directory, `null` in the preview), never next to the
plugin: an upgrade replaces that folder.

### Shown or hidden: `useVisible()`

`true` while the device shows the plugin. It turns `false` when the user
switches the device to something else or another plugin takes the screen. The
plugin already stops drawing frames while hidden; use `useVisible` to pause
your own work too (polling, timers, endless animations).

### The app's native components: `<DeviceView>`

Besides pixel frames, the app can draw a tree of its own components in its
native style (cards, Space Grotesk, a green accent). While a `<DeviceView>` is
mounted, the device shows its tree instead of your React screen; once it
unmounts, the plugin goes back to pixel frames.

```tsx
const tree: ViewNode = {
  type: 'stack',
  children: [
    { type: 'text', text: 'Builds', style: 'title' },
    { type: 'list', items: builds.map((build) => ({ title: build.name, caption: build.status, tone: 'accent' })) },
  ],
};

return <DeviceView tree={tree} onSelect={(index) => setRow(index)} />;
```

- Components: `stack`, `text`, `list`, `stat`, `progress`, `timer`, `icon`,
  `image`, `hints`, typed as `ViewNode` (see the SDK's `display.md` for every
  field).
- Joystick up and down move the first `list` and call `onSelect(index)`; they
  never reach your `useKeys` while a list is shown. Set `selected` yourself to
  move it: a new value wins over the joystick's row.
- The tree is sent when its content changes, at most every 100 ms (the app
  drops faster trees); the app's library resends it every second.
- Limits: 200 nodes, 50 items per list, 500 characters per string. The preview
  and the headless host warn about a tree past them (`viewProblems(tree)`); the
  app would reject it (`frame rejected: invalidView` in the Output tab).
- In the preview, `ViewScreen` draws the tree over your screen in a close
  imitation of the app's style (Geist instead of Space Grotesk, placeholders
  for icons and images). In tests, read `host.view.tree.get()`.
- Without React: `host.view.render(tree)`, `host.view.render(null)`,
  `host.view.onSelect(fn)`.

### The screen session: `host.screen`

`host.screen.parameters` holds what the app granted for the session (`width`,
`height`, `logicalWidth`, `logicalHeight`, `format`, `maxFrameBytes`, `fps`),
`null` while hidden; frames are drawn at that size and paced at that rate.
`host.screen.stop()` gives the screen back to the app; `host.screen.start()`
asks for it again. Read the parameters in a screen with
`useWatched(useHost().screen.parameters)`.

### Language: `useLanguage()` and `useMessages(messages)`

```tsx
const text = useMessages({
  en: { title: 'Containers', empty: 'Nothing running' },
  'zh-Hans': { title: '容器' },
});
// text.empty falls back to English
```

The app's language: `'en'` or `'zh-Hans'`. It changes while the plugin runs
only for plugins with a page. Geist has no Chinese glyphs: bundle a CJK font
(`fonts` in `buildPlugin`) before you show Chinese on the device.

### Logs: `host.log(message, level)`

Levels: `debug`, `info` (default), `warn`, `error`. In the app they appear on
the plugin's Output tab; in the preview, in the browser console.

### Sidebar badge: `useBadge(text)`

A short text next to the plugin in the app's sidebar (a count, a status);
`null` removes it. In the preview it shows in the tab title.

### The plugin page: `host.page`

A plugin can have a settings page, an HTML page the app shows on the plugin's
screen (`page` in the manifest, built by `buildPlugin({ page })`). The page and
the plugin exchange JSON messages:

```ts
// in the plugin
host.page.post({ type: 'state', containers: 3 });
const stop = host.page.onMessage((message) => {
  /* from the page */
});
```

```ts
// in the page (a classic script, see section 12)
window.slashvibe.post({ type: 'refresh' });
window.slashvibe.onMessage((message) => {
  /* from the plugin */
});
```

### Speaker: `host.playSpeaker(pcm)`

`pcm` is 16-bit little-endian mono PCM at 32 kHz (`SPEAKER_RATE`). The plugin
sends it to the device in 20 ms chunks and pads the last one with silence.
Sound plays only while the device shows the plugin: anything queued while it is
hidden is dropped.

`tone(notes, volume?)` makes the PCM of a short sound from `[frequency, seconds]`
notes (`0` is a silence), with a fade on each edge so it does not click:

```ts
host.playSpeaker(
  tone([
    [880, 0.12],
    [1320, 0.18],
  ]),
);
```

### Microphone: `host.listen(onFrame, onUnavailable)`

```ts
const stop = host.listen(
  (pcm) => frames.push(pcm), // 16-bit mono PCM at 16 kHz (MIC_RATE), from the device mic
  (reason) => host.log(`no microphone: ${reason}`, 'warn'),
);
// later
stop();
```

The host may reuse the buffer it hands you: copy a frame you keep. In the
preview, `listen` uses the browser microphone. A third argument picks the
source: `'deviceMic'` (default) or `'systemMic'`, the Mac's default input.
`onUnavailable` gets the reason the source was refused or lost
(`permissionDenied`, `deviceUnavailable`, `interrupted`…); the app's library
subscribes again on its own, and frames resume when it succeeds.

`onFrame` also gets the format of the subscription (`{ sampleRate, channels,
encoding }`). The app gives a plugin one subscription: every `listen` shares
it, the last stop ends it, and the last origin asked for is the one heard.
`host.mic` holds its status: `{ subscribed, origin, format }`.

In a screen, `useMic({ origin?, enabled?, onFrame? })` listens while it is
mounted and `enabled`, and returns `{ level, error, subscribed, origin, format }`:
the loudness of the last frame (0 to 1, for a meter), the last reason the
source failed (cleared by the next frame), and the subscription's status.

### Raw input: `host.input`

`useKeys` is built on the raw events; they are there when you need the device's
own data:

| Member                 | Gets                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `input.onKeyEvent(fn)` | Every press and release of KEY1–KEY3: `{ key, pressed, sequence, eventTimeMs, generation }`                              |
| `input.onJoystick(fn)` | Every joystick change: `{ direction or reset, sequence, eventTimeMs, generation }`                                       |
| `input.onKey(fn)`      | The app library's clicks: KEY1–KEY3 on release, a direction once per push (not up and down while a native list is shown) |

When `generation` changes, the device voids the keys it reported before: the
plugin releases every held key, so no hold or repeat survives a reconnection.
In the preview and in tests the events are rebuilt from the keys, with
`generation` 0.

### Connection: `host.ready`, `host.capabilities`, `host.onHostError`

`host.ready` turns `true` once the plugin is connected to the app;
`host.capabilities` then lists what this version of the app offers (`display`,
`input`, `mic`, `speaker`, `page`, `view`). `host.onHostError(fn)` gets the
errors the app sends before closing the connection (`unauthorized`,
`unsupportedVersion`, `invalidMessage`); the app's library already writes them
to the Output tab. `host.configPath` and `host.dataPath` are the paths of the
settings file and of the data directory (`null` in the preview and in tests).

### Raw protocol: `host.link`

For a message this package and the app's library do not know yet:
`host.link.send(op, fields)` and `host.link.onMessage(fn)` (every message the
app sends). Never send `hello`, `ready` or `pong`. In the preview, `send` goes
to the console.

## 7. The plugin entry: `runPlugin`

```tsx
import { runPlugin } from '@nathacks/slashvibe-react/node';

runPlugin(
  (host) => {
    const store = new Store(host); // your logic, with the host's config, log, page…
    store.start();

    return {
      element: <App store={store} />,
      stop: () => store.stop(), // timers, sockets, child processes
    };
  },
  { fps: 30 },
);
```

| Option      | Default                             | What it does                                                   |
| ----------- | ----------------------------------- | -------------------------------------------------------------- |
| `fps`       | `15`                                | The frame rate tier asked to the app: `15`, `30`, `45` or `60` |
| `assetsDir` | next to the executable or `main.js` | Where the fonts and WASM modules are (set by the build)        |

What happens:

1. **Activate**: the app starts the plugin; `runPlugin` loads fonts and WASM,
   calls your `setup(host)`, renders `element` and asks the app for the display.
2. **Frames**: each change of the screen schedules a frame. Changes that arrive
   faster than the frame rate collapse into one frame. A frame identical to the
   last one is not sent. The last frame is re-sent every second as a keep-alive.
3. **Deactivate**: the app stops the plugin; `runPlugin` calls your `stop` and
   unmounts the tree.

The app kills and restarts a plugin that misses its heartbeat or takes more than
about 2 s to deactivate: never block the event loop for seconds, never call
`process.exit()`, and keep `stop` short.

Keep your logic (data, timers, I/O) outside the components, in an object you
create in `setup` and hand to the tree. The same tree then runs with fake data
in the preview and in tests.

## 8. Renderers: `dom` and `reconciler`

The renderer is chosen at build time, like the engine:

```ts
await buildPlugin({ ...options, renderer: 'dom' }); // default
await buildPlugin({ ...options, renderer: 'reconciler' }); // no DOM
```

`runPlugin` reads the choice from the build; there is nothing to pass at
runtime.

|                                           | `dom` (default)                        | `reconciler`                       |
| ----------------------------------------- | -------------------------------------- | ---------------------------------- |
| How it renders                            | react-dom into happy-dom, DOM → Satori | A React reconciler → Satori        |
| Libraries written for react-dom (motion…) | Yes                                    | No                                 |
| Stylesheets, `<style>`, `className`       | Yes (CSS cascade)                      | No, inline `style` only            |
| Keyboard events, focus                    | Yes (see section 5)                    | No, `useKeys` only                 |
| Elements                                  | Any                                    | `Box`, `Text`, `img`, inline `svg` |
| Cost per frame                            | About 2 ms more (DOM translation)      | Lowest                             |

Choose `reconciler` for a simple screen where every millisecond counts and you
need no browser library; otherwise keep `dom`.

In tests and snapshots, pass the same choice to `renderHeadless`:

```ts
renderHeadless(<App />, host, { renderer: 'reconciler' });
```

## 9. Animation and frame budget

### Animating

The device only shows frames you send. An animation is a series of screen
changes, each one drawn as a full frame.

- **With the `dom` renderer, use [motion](https://motion.dev)** for opacity,
  position, scale and colors. motion writes styles straight into the DOM, so an
  animation costs no React render per frame.

  ```tsx
  import { motion } from 'motion/react';

  <motion.div
    style={{ display: 'flex' }}
    initial={{ opacity: 0, y: 14 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.35, delay: 0.1 }}
  />;
  ```

- **For values drawn inside an SVG** (a gauge, an arc), use `useTween(target,
  durationMs, initial)` in a small component that draws only the SVG: it eases
  to the target and re-renders that component on each animation frame until it
  settles. A re-render of the whole screen on every frame halves the frame rate.
  `useElapsed(trigger, totalMs)` gives the milliseconds since `trigger` last
  changed, up to `totalMs`, for a one-shot effect; `ease(progress)` is the
  cubic ease-out both use. In the plugin, animation frames run at 60 Hz, in
  step with motion, so every device frame gets a fresh value.
- **Make animations finite.** Once nothing moves, no frame is drawn. An endless
  animation keeps the plugin drawing all the time.
- Ask for `fps: 30` in `runPlugin` for smooth motion. The app accepts 15, 30, 45
  or 60; the USB link to the device sustains about 30 to 40 frames a second.

### The budget

At 30 fps a frame has about **33 ms**: translating the DOM, Satori, resvg and
the JPEG encoding together. On the native pipeline resvg and the encoding run
on worker threads, and an element whose style attribute and inherited values did
not change keeps its computed style (unless the document has style sheets), so
Satori is most of what is left on the main thread. Every frame is redrawn whole, so the cost of a
screen is the cost of everything on it, even what does not move. Measured on an
M-series Mac:

| On the screen                                | Cost per frame | Cheaper alternative                              |
| -------------------------------------------- | -------------- | ------------------------------------------------ |
| `boxShadow` with a large blur                | ~50 ms         | A few stacked translucent shapes, no blur        |
| A full-screen SVG `<pattern>`                | ~10 ms         | `radial-gradient` with `backgroundSize`          |
| Each `<Text>` (it clips to add the ellipsis) | ~0.5–1 ms      | A plain `Box` for labels that cannot be too long |
| A rotated, encoded empty frame               | ~4 ms          |                                                  |

Each frame must fit the app's size limit (`maxFrameBytes`, 512 KB today). When
one does not, the plugin lowers the JPEG quality from 80 in steps of 10, down to
40, keeps that quality for the next frames and logs a warning. It logs the
reason of any frame the app still rejects.

When a screen feels slow, measure it: render it headless, change something, and
time `screen.jpeg()` (an unchanged screen is served from cache and looks
falsely fast).

## 10. Browser preview

The preview renders your screen in a real browser, at 800 × 480, with the
device's buttons under it. It is for fast iteration: the final look comes from
Satori, so check details with [snapshots](#11-tests-and-snapshots).

### With the CLI (Bun)

```sh
bunx slashvibe-react preview src/Counter.tsx --port 5173
```

The entry default-exports the screen component. The CLI writes a
`.slashvibe-preview/` folder in your project (git-ignored) and serves it with
hot reload. From a script, use `startPreview({ entry, port, config })` from
`@nathacks/slashvibe-react/preview`, where `config` gives the settings values.

### In your own page (Vite or any bundler)

```tsx
import { createBrowserHost, mountControls, mountPreview } from '@nathacks/slashvibe-react/browser';
import { App } from './App';

const host = createBrowserHost({ 'counter.step': 2 }); // settings values
mountPreview(<App />, document.getElementById('device')!, host);
mountControls(document.getElementById('controls')!, host); // optional: STOP, ENTER, VOICE, joystick
```

### Controls in the preview

| Device         | Keyboard                | On screen                                   |
| -------------- | ----------------------- | ------------------------------------------- |
| STOP (`KEY3`)  | `3` (hold works)        | STOP button                                 |
| ENTER (`KEY2`) | `2`                     | ENTER button                                |
| VOICE (`KEY1`) | `1` (hold works)        | VOICE button                                |
| joystick       | arrow keys (hold works) | drag the knob, or press arrows (hold works) |

The speaker plays through Web Audio and `host.listen` uses the browser
microphone. `host.log` writes to the console and `useBadge` to the tab title.

Under the buttons, **SCREEN SHOWN / HIDDEN** plays what the app does when the
device leaves the plugin (`useVisible`, the screen is dimmed), and **EN / 中文**
switches the language (`useLanguage`). `createBrowserHost` returns them as
`host.visible.set(…)` and `host.language.set(…)` for your own page.

## 11. Tests and snapshots

`@nathacks/slashvibe-react/dev` renders a screen headless, through the same
pipeline as the plugin.

```tsx
import { beforeAll, expect, test } from 'bun:test';
import { createHeadlessHost, initRasterForDev, renderHeadless } from '@nathacks/slashvibe-react/dev';
import Counter from '../src/Counter';

const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

beforeAll(() => initRasterForDev()); // or initRasterForDev(FONTS) with your fonts

test('ENTER adds the step', async () => {
  const host = createHeadlessHost({ 'counter.step': 2 });
  const screen = renderHeadless(<Counter />, host);
  await settle();

  host.keys.click('KEY2');
  await settle();

  expect(screen.text()).toContain('2');
  expect((await screen.jpeg()).length).toBeGreaterThan(1000);

  screen.unmount();
});
```

| Function                                             | What it does                                                                           |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `initRasterForDev(fonts?, pipeline?)`                | Loads fonts and the raster pipeline once per process: `'native'` (default) or `'wasm'` |
| `createHeadlessHost(config?, overrides?)`            | A host with these settings values; `overrides` replaces any member (`log`, `page`…)    |
| `renderHeadless(element, host?, { renderer? })`      | Renders the screen; `renderer` matches the build (`'dom'` by default)                  |
| `screen.text()`                                      | The rendered tree as text (the DOM's HTML with the `dom` renderer), to assert on       |
| `screen.jpeg({ rotated?, quality? })`                | A JPEG: upright 800 × 480 by default, `rotated: true` for the 480 × 800 device frame   |
| `screen.unmount()`                                   | Unmounts the tree                                                                      |
| `host.keys.press(key)`, `release(key)`, `click(key)` | Drive the keys like the device                                                         |
| `host.state`                                         | The persistent state, in memory                                                        |

The headless host is visible and in English. To test the other cases, pass your
own signals: `createHeadlessHost(config, { visible: createSignal(false), language: createSignal('zh-Hans') })`,
then call `.set(…)` on them during the test.

Tips:

- React commits asynchronously: wait a few milliseconds after rendering or
  pressing a key before reading `text()` or `jpeg()`.
- **Snapshots**: render each screen, wait until animations have finished, then
  write `jpeg()` to a file and look at it. That is what the device will show.
- Test with a fake of your I/O (a fixture data source), never against real
  services or workloads.

## 12. Building the plugin

`buildPlugin` (run it with Bun) bundles everything the plugin runs into one
folder, and optionally a zip:

```ts
import { ALL_TARGETS, buildPlugin } from '@nathacks/slashvibe-react/build';

const built = await buildPlugin({
  name: 'counter',
  entry: 'src/plugin.tsx',
  manifest: 'manifest.json',
  page: { html: 'src/page/index.html', entry: 'src/page/main.tsx' },
  fonts: FONTS,
  engine: 'bun',
  renderer: 'dom',
  zip: true,
});
// built: [{ target: 'darwin-arm64', dir: 'dist/counter', zip: 'dist/counter.zip' }]
```

| Option     | Default      | What it does                                                                         |
| ---------- | ------------ | ------------------------------------------------------------------------------------ |
| `name`     | (required)   | The output folder name                                                               |
| `entry`    | (required)   | The file that calls `runPlugin`                                                      |
| `manifest` | (required)   | Your `manifest.json`; the build writes `entry` (and `engine`) for you                |
| `outDir`   | `dist`       | Where the folders and zips go                                                        |
| `engine`   | `node`       | `bun`: one self-contained executable; `node`: `main.js` for the user's Node.js 22.4+ |
| `renderer` | `dom`        | `dom` or `reconciler`, see [section 8](#8-renderers-dom-and-reconciler)              |
| `page`     | none         | The plugin page: an HTML file and its script entry                                   |
| `fonts`    | Geist        | The fonts to bundle, see [section 4](#fonts)                                         |
| `targets`  | this machine | Platforms to build for, for example `ALL_TARGETS`                                    |
| `zip`      | `false`      | Also writes `<name>.zip` (uses macOS `ditto`)                                        |
| `minify`   | `false`      | Minifies the plugin bundle (the page is always minified)                             |
| `settings` | none         | Typed settings from `defineSettings`: written as the manifest's `config`             |

### Engines

| Engine | The plugin is                             | The user installs |
| ------ | ----------------------------------------- | ----------------- |
| `bun`  | One executable per platform, Bun included | Nothing           |
| `node` | `main.js` and its native packages         | Node.js 22.4+     |

With `bun`, the manifest has no `engine` field: SlashVibe only knows `node` and
`python`, and runs the executable directly. With `node`, the build adds the
`engine` field and a `package.json` with `"type": "commonjs"` next to `main.js`.

If the native rendering packages cannot load on the user's machine, the plugin
falls back to WASM (about 3–4× slower) and logs a warning.

### Targets

Without `targets` the build is for the machine that runs it. With targets
(`darwin-arm64`, `darwin-x64`, `linux-x64`, `linux-arm64`, `win32-x64`), each
target gets its own folder and zip (`dist/counter-darwin-arm64/`…). The native
packages of each platform are downloaded once into a cache, so every platform
builds from one Mac. Each user imports the zip of their own platform.

### The output

```
dist/counter/
  plugin            (bun) or main.js + node_modules/ + package.json (node)
  manifest.json     entry (and engine) written by the build
  assets/           fonts (fonts.json + files) and the WASM modules
  page/             index.html + main.js, when `page` is set
```

### The page

The app loads the page from `file://`, where module scripts are blocked. The
build bundles `page.entry` as a classic script (`page/main.js`) and copies your
HTML: load it with `<script src="./main.js"></script>`, not `type="module"`
(the build fails if it finds one).

### Rules the build handles for you

| Constraint                                                        | How the build handles it                                    |
| ----------------------------------------------------------------- | ----------------------------------------------------------- |
| The app never runs a package manager on the user's machine        | Everything is bundled; native packages are copied in        |
| A bundler fixes `__dirname` at build time                         | `runPlugin` finds `assets/` next to the executable          |
| A parent `"type": "module"` would make Node read `main.js` as ESM | The plugin folder gets its own `package.json`               |
| The app reports keys as numbers                                   | They arrive as `KEY1`–`KEY3`                                |
| Libraries read `requestAnimationFrame` when they load             | With `dom`, the DOM exists before your entry's first import |

Never use `__dirname` for runtime paths in your own code either: it points at
your source folder once bundled.

## 13. Installing in SlashVibe

- **Import**: in the app, **Import Plugin…**, then pick the zip or the plugin
  folder.
- **During development**: copy the built folder into
  `~/.slashvibe/plugins/<name>`, then **Restart Plugin** in the app. Restart the
  app itself after changing `manifest.json`.

  ```sh
  bun scripts/build.ts && rsync -a --delete dist/counter/ ~/.slashvibe/plugins/counter/
  ```

- The plugin's **Output** tab shows `host.log` messages and errors; check it
  first when something does not show.

## 14. Troubleshooting

| Symptom                                                   | Cause and fix                                                                                       |
| --------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `the screen must render one root element`                 | The tree renders nothing or several roots: wrap the screen in one `Box`                             |
| Elements pile up or vanish on the device only             | An element with several children lacks `display: flex`; or a CSS feature Satori does not draw       |
| A box is wider than its `width`                           | Padding is added to the size: set `boxSizing: 'border-box'`                                         |
| Text in the wrong font                                    | The font is not registered (`fonts`), the name differs, or it is a `.woff2`                         |
| Text is black or invisible                                | Satori's default color is black: set `color` on the root                                            |
| A key does nothing                                        | Check the number: STOP is `KEY3`, VOICE is `KEY1`; a newer `useKeys` (or a modal) may take the key  |
| Holding the joystick moves only once                      | A function or `onPress` fires once per push: add `repeat: true`                                     |
| Animations stutter                                        | A frame takes more than ~33 ms: see [section 9](#9-animation-and-frame-budget)                      |
| `native pipeline unavailable … using the slower WASM one` | The native packages did not load for this platform: build for the user's target                     |
| `JPEG quality lowered to …`                               | Frames were over the app's size cap: simplify the screen (large gradients and noise compress badly) |
| The page is blank in the app                              | The page HTML loads a module script: use a classic `<script src="./main.js">`                       |
| The preview fails with `NODE_ENV=production`              | Run the preview in development; the CLI restarts itself in development for you                      |

## 15. API reference

### `@nathacks/slashvibe-react`

| Export                                                                | Description                                                                                                     |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `Box`                                                                 | A `div` with `display: flex`                                                                                    |
| `Text`                                                                | One line of text with an ellipsis                                                                               |
| `useKeys(map, { modal? })`                                            | Binds keys and the joystick, see [section 5](#5-keys-and-joystick)                                              |
| `useConfig<T>(key)`                                                   | A setting's value, re-rendered on change                                                                        |
| `defineSettings`, `useSetting`                                        | Typed settings, see [section 6](#6-host-services)                                                               |
| `usePersistentState(key, initial)`                                    | State saved across restarts                                                                                     |
| `useVisible()`                                                        | Whether the device shows the plugin                                                                             |
| `useLanguage()`, `useMessages()`                                      | The app's language and the matching texts                                                                       |
| `useWatched(value)`                                                   | The current value of a watched host value (`screen.parameters`, `ready`, `mic`…)                                |
| `DeviceView`, `ViewScreen`, `viewProblems`, `findList`, `VIEW_LIMITS` | The app's native components, see [section 6](#the-apps-native-components-deviceview)                            |
| `useMic(options?)`                                                    | The microphone, with its level and error                                                                        |
| `tone(notes, volume?)`                                                | PCM of a short sound for `playSpeaker`                                                                          |
| `Menu`, `Confirm`, `OnScreenKeyboard`, `FocusGroup`, `useFocus`       | See [ready-made components](#ready-made-components)                                                             |
| `ProgressBar`, `Spinner`, `StatusMessage`, `useToast`, `TONE_COLORS`  | See [ready-made components](#ready-made-components)                                                             |
| `createSignal`, `createStateStore`                                    | The observable values a host is made of, to write a host or a test                                              |
| `useBadge(text \| null)`                                              | The sidebar badge                                                                                               |
| `useHost()`                                                           | The `SlashVibeHost`                                                                                             |
| `SlashVibeProvider`                                                   | Provides the host to a tree (used by `runPlugin`, the preview and `renderHeadless`)                             |
| `KeyRouter`                                                           | The key layers behind `useKeys`; `host.keys` is one                                                             |
| `LOGICAL_WIDTH`, `LOGICAL_HEIGHT`                                     | `800`, `480`                                                                                                    |
| `SPEAKER_RATE`, `MIC_RATE`                                            | `32000`, `16000`                                                                                                |
| Types                                                                 | `SlashVibeHost`, `Key`, `Binding`, `KeyMap`, `LogLevel`, `Language`, `MicOrigin`, `Setting`, `Settings`, `Tone` |

### `SlashVibeHost`

| Member                                                            | Description                                                   |
| ----------------------------------------------------------------- | ------------------------------------------------------------- |
| `keys`                                                            | The `KeyRouter`: `press`, `release`, `click`, `reset`         |
| `config.get(key)`, `config.onChange(fn)`                          | Settings                                                      |
| `log(message, level?)`                                            | The Output tab                                                |
| `setBadge(text \| null)`                                          | The sidebar badge                                             |
| `page.post(message)`, `page.onMessage(fn)`                        | Messages with the plugin page                                 |
| `playSpeaker(pcm)`                                                | 32 kHz mono PCM16 to the device speaker                       |
| `listen(onFrame, onUnavailable?, origin?)`                        | 16 kHz mono PCM16 from the mic; returns a stop function       |
| `state.get(key)`, `state.set(key, value)`, `state.onChange(fn)`   | State saved across restarts                                   |
| `visible.get()`, `visible.onChange(fn)`                           | Whether the device shows the plugin                           |
| `language.get()`, `language.onChange(fn)`                         | `'en'` or `'zh-Hans'`                                         |
| `dataPath`, `configPath`                                          | The data directory and the settings file, or `null`           |
| `ready`, `capabilities`, `onHostError(fn)`                        | The connection to the app                                     |
| `screen.parameters`, `screen.start()`, `screen.stop()`            | The display session                                           |
| `view.render(tree \| null)`, `view.onSelect(fn)`, `view.tree`     | The app's native components                                   |
| `input.onKey(fn)`, `input.onKeyEvent(fn)`, `input.onJoystick(fn)` | Raw input                                                     |
| `link.send(op, fields?)`, `link.onMessage(fn)`                    | The raw protocol                                              |
| `mic`                                                             | The microphone subscription: `{ subscribed, origin, format }` |

`visible`, `language`, `ready`, `capabilities`, `mic`, `screen.parameters` and
`view.tree` are watched values: `get()` and `onChange(fn)`, or `useWatched(value)`
in a screen.

### Coverage of the `slashvibe` library

Every member of the app's library has its place in the host:

| `slashvibe`                                          | `slashvibe-react`                                                 |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| `run`, `activate(context)`, `deactivate`             | `runPlugin(setup)`, `PluginApp.stop`                              |
| `ready`, `onReady`, `capabilities`                   | `host.ready`, `host.capabilities`                                 |
| `onHostError`                                        | `host.onHostError`                                                |
| `device.start`, `device.stop`, `device.parameters`   | `runPlugin({ fps })`, `host.screen`                               |
| `device.sendFrame`                                   | the React screen, drawn by `runPlugin`                            |
| `device.render`, `device.onSelect`                   | `<DeviceView>`, `host.view`                                       |
| `device.sendSpeaker`                                 | `host.playSpeaker`, `tone`                                        |
| `device.onKey`, `onKeyEvent`, `onJoystick`           | `useKeys`, `host.input`                                           |
| `device.onVisible`, `onHidden`                       | `useVisible`, `host.visible`                                      |
| `device.onDenied`, `onStopped`, `onFrameRejected`    | the Output tab; frames over the size cap get a lower JPEG quality |
| `mic.*`                                              | `host.listen`, `host.mic`, `useMic`                               |
| `page.post`, `page.onMessage`                        | `host.page`                                                       |
| `sidebar.setBadge`                                   | `useBadge`, `host.setBadge`                                       |
| `config.get`, `config.onChange`                      | `useConfig`, `useSetting`, `host.config`                          |
| `env.language`, `env.onLanguageChange`               | `useLanguage`, `useMessages`, `host.language`                     |
| `env.configPath`, `env.dataPath`, `context.dataPath` | `host.configPath`, `host.dataPath`                                |
| `context.state`                                      | `usePersistentState`, `host.state`                                |
| `link.send`, `link.onMessage`                        | `host.link`                                                       |
| `log`                                                | `host.log`                                                        |

### `@nathacks/slashvibe-react/node`

| Export                       | Description                                                               |
| ---------------------------- | ------------------------------------------------------------------------- |
| `runPlugin(setup, options?)` | Runs the plugin, see [section 7](#7-the-plugin-entry-runplugin)           |
| Types                        | `PluginApp` (`{ element, stop? }`), `RunOptions` (`{ fps?, assetsDir? }`) |

### `@nathacks/slashvibe-react/browser`

| Export                                   | Description                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------- |
| `createBrowserHost(config?)`             | A host for the browser (`PreviewHost`: `visible` and `language` can be set)  |
| `mountPreview(element, container, host)` | Renders the screen at 800 × 480 in `container`, dimmed while hidden          |
| `mountControls(container, host)`         | Draws STOP, ENTER, VOICE, the joystick, and the screen and language switches |
| `DeviceControls`                         | The same controls as a React component                                       |

### `@nathacks/slashvibe-react/preview`

| Export                                    | Description                              |
| ----------------------------------------- | ---------------------------------------- |
| `startPreview({ entry, port?, config? })` | Serves the preview with hot reload (Bun) |

### `@nathacks/slashvibe-react/dev`

| Export                                          | Description                                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------------- |
| `initRasterForDev(fonts?, pipeline?)`           | See [section 11](#11-tests-and-snapshots)                                       |
| `createHeadlessHost(config?, overrides?)`       | A headless host                                                                 |
| `renderHeadless(element, host?, { renderer? })` | A headless screen                                                               |
| `rasterize(element, { quality?, rotated? })`    | Draws a React element to a JPEG (quality 80, rotated for the device by default) |
| `DEFAULT_FONTS`                                 | Geist and Geist Mono                                                            |
| Types                                           | `FontSpec`, `Renderer`                                                          |

### `@nathacks/slashvibe-react/build`

| Export                     | Description                                                               |
| -------------------------- | ------------------------------------------------------------------------- |
| `buildPlugin(options)`     | See [section 12](#12-building-the-plugin); returns `BuiltPlugin[]`        |
| `manifestConfig(settings)` | The manifest `config` for typed settings; throws on what the app rejects  |
| `ALL_TARGETS`              | Every supported platform                                                  |
| `DEFAULT_FONTS`            | Geist and Geist Mono                                                      |
| Types                      | `BuildOptions`, `BuiltPlugin`, `Engine`, `Target`, `FontSpec`, `Renderer` |

### CLI

```sh
slashvibe-react preview <entry.tsx> [--port 5173]
slashvibe-react init <dir>
```
