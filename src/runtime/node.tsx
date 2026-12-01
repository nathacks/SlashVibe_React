import type { ReactNode } from 'react';
import sv from 'slashvibe';
import {
  type DisplayParameters,
  type MicFormat,
  type MicOrigin,
  type MicStatus,
  type SlashVibeHost,
  SPEAKER_CHUNK_BYTES,
} from '../core/host';
import type { Key, KeyRouter } from '../core/keys';
import { createSignal, createStateStore, type Signal } from '../core/signal';
import { IDLE_MIC } from '../core/simulated';
import { type DeviceView, findList, type ViewNode } from '../core/view';
import { SlashVibeProvider } from '../react';
import { rasterizeWithin } from '../render/raster';
import { builtRenderer, createKeyRouter, createScreenRoot, type ScreenRoot } from '../render/screen-root';
import { defaultAssetsDir, loadAssets } from './assets';

export interface PluginApp {
  element: ReactNode;
  stop?: () => void | Promise<void>;
}

export interface RunOptions {
  assetsDir?: string;
  fps?: 15 | 30 | 45 | 60;
}

const DEFAULT_FPS = 15;
const DEFAULT_QUALITY = 80;
const KEEPALIVE_MS = 1000;
const SPEAKER_CHUNK_MS = 20;
// The app draws at most one tree per 100 ms and drops the rest without telling.
const VIEW_INTERVAL_MS = 100;
const DIRECTIONS: Record<string, Key> = { up: 'UP', down: 'DOWN', left: 'LEFT', right: 'RIGHT' };

function disposer(subscription: { dispose(): void }): () => void {
  return () => subscription.dispose();
}

function createSpeaker(visible: Signal<boolean>) {
  let queue: Buffer[] = [];
  let timer: ReturnType<typeof setInterval> | undefined;

  const stop = () => {
    clearInterval(timer);
    timer = undefined;
    queue = [];
  };

  const sendNext = () => {
    const chunk = queue.shift();

    if (!chunk || !visible.get()) {
      stop();
      return;
    }

    sv.device.sendSpeaker(chunk);
  };

  const play = (pcm: Uint8Array) => {
    if (!visible.get()) {
      return;
    }

    // The device takes fixed-size chunks: the last one is padded with silence.
    for (let offset = 0; offset < pcm.length; offset += SPEAKER_CHUNK_BYTES) {
      const length = Math.min(SPEAKER_CHUNK_BYTES, pcm.length - offset);
      const chunk = Buffer.alloc(SPEAKER_CHUNK_BYTES);

      Buffer.from(pcm.buffer, pcm.byteOffset + offset, length).copy(chunk);
      queue.push(chunk);
    }

    timer ??= setInterval(sendNext, SPEAKER_CHUNK_MS);
  };

  return { play, stop };
}

interface MicListener {
  onFrame: (pcm: Uint8Array, format: MicFormat) => void;
  onUnavailable?: (reason: string) => void;
}

function createMic() {
  const status = createSignal<MicStatus>(IDLE_MIC);
  const listeners = new Set<MicListener>();

  const lost = (reason: string) => {
    status.set(IDLE_MIC);

    for (const listener of listeners) {
      listener.onUnavailable?.(reason);
    }
  };

  sv.mic.onSubscribed((format) => status.set({ subscribed: true, origin: sv.mic.origin, format }));
  sv.mic.onDenied(lost);
  sv.mic.onStopped(lost);

  sv.mic.onFrame((pcm, format) => {
    for (const listener of listeners) {
      listener.onFrame(pcm, format);
    }
  });

  // The app gives a plugin one subscription: listeners share it, the last one to leave ends it.
  const listen = (listener: MicListener, origin: MicOrigin) => {
    listeners.add(listener);
    sv.mic.subscribe(origin);

    return () => {
      listeners.delete(listener);

      if (listeners.size === 0) {
        sv.mic.unsubscribe();
        status.set(IDLE_MIC);
      }
    };
  };

  return { status, listen };
}

function createView(keys: KeyRouter, onModeChange: () => void) {
  const tree = createSignal<ViewNode | null>(null);
  let lastSentAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const send = () => {
    timer = undefined;
    lastSentAt = performance.now();

    const current = tree.get();
    if (current) {
      sv.device.render(current);
    }
  };

  // While a list is on the device, the app's library moves it with up and down: the screen's keys never see them.
  keys.intercept = (key) => (key === 'UP' || key === 'DOWN') && findList(tree.get()) !== null;

  const api: DeviceView = {
    tree,

    render(next) {
      const wasShown = tree.get() !== null;
      tree.set(next);

      if (!next) {
        clearTimeout(timer);
        timer = undefined;

        // The library only leaves a tree by ending the session: ask again, for pixel frames.
        if (wasShown) {
          sv.device.stop();
          onModeChange();
        }
        return;
      }

      const wait = lastSentAt + VIEW_INTERVAL_MS - performance.now();
      if (wait <= 0) {
        send();
      } else {
        timer ??= setTimeout(send, wait);
      }
    },

    onSelect: (listener) => disposer(sv.device.onSelect(listener)),
  };

  return { api, shown: () => tree.get() !== null };
}

function routeInput(keys: KeyRouter) {
  // A new generation voids every key the device reported before it: nothing may stay held.
  let generation: number | null = null;
  let heldArrow: Key | null = null;

  const checkGeneration = (next: number) => {
    if (generation !== null && next !== generation) {
      heldArrow = null;
      keys.reset();
    }

    generation = next;
  };

  sv.device.onKeyEvent((event) => {
    checkGeneration(event.generation);
    const key = `KEY${event.key}` as Key;

    if (event.pressed) {
      keys.press(key);
    } else {
      keys.release(key);
    }
  });

  // The raw joystick, not its clicks: a held direction is a held key, so hold and repeat work like KEY1-3.
  sv.device.onJoystick((event) => {
    checkGeneration(event.generation);

    if (event.reset) {
      heldArrow = null;
      keys.reset();
      return;
    }

    const arrow = DIRECTIONS[event.direction ?? ''] ?? null;
    if (arrow === heldArrow) {
      return;
    }

    if (heldArrow) {
      keys.release(heldArrow);
    }
    heldArrow = arrow;
    if (arrow) {
      keys.press(arrow);
    }
  });
}

export function runPlugin(setup: (host: SlashVibeHost) => PluginApp, options: RunOptions = {}): void {
  const fps = options.fps ?? DEFAULT_FPS;
  // buildPlugin({ renderer }) picks the runtime at build time, like the engine.
  const renderer = builtRenderer();
  const keys = createKeyRouter(renderer);

  let app: PluginApp | null = null;
  let root: ScreenRoot | null = null;
  let pluginState: { get(key: string): unknown; set(key: string, value: unknown): void } | null = null;
  let keepalive: ReturnType<typeof setInterval> | undefined;

  const visible = createSignal(false);
  const parameters = createSignal<DisplayParameters | null>(null);
  const ready = createSignal(sv.ready);
  const capabilities = createSignal<ReadonlySet<string>>(new Set(sv.capabilities));
  const language = createSignal(sv.env.language);

  sv.env.onLanguageChange((next) => language.set(next));
  sv.onReady(() => {
    capabilities.set(new Set(sv.capabilities));
    ready.set(true);
  });

  const speaker = createSpeaker(visible);
  const mic = createMic();
  let wantScreen = true;

  const view = createView(keys, () => {
    if (wantScreen) {
      sv.device.start(fps);
    }
  });

  let dirty = false;
  let painting = false;
  let lastPaintAt = 0;
  let lastFrame: Buffer | null = null;
  let quality = DEFAULT_QUALITY;

  const host: SlashVibeHost = {
    keys,

    config: {
      get: (key) => sv.config.get(key),
      onChange: (listener) => disposer(sv.config.onChange((change) => listener(change.key))),
    },

    // setup() runs in activate(), once the context holds the state.
    state: createStateStore({
      get: (key) => pluginState?.get(key),
      set: (key, value) => pluginState?.set(key, value),
    }),

    visible,
    language,
    ready,
    capabilities,
    dataPath: sv.env.dataPath,
    configPath: sv.env.configPath,

    onHostError: (listener) => disposer(sv.onHostError(listener)),

    screen: {
      parameters,

      start() {
        wantScreen = true;
        const tree = view.api.tree.get();

        if (tree) {
          sv.device.render(tree);
        } else {
          sv.device.start(fps);
        }
      },

      stop() {
        wantScreen = false;
        sv.device.stop();
      },
    },

    view: view.api,

    input: {
      onKey: (listener) => disposer(sv.device.onKey(listener)),
      onKeyEvent: (listener) => disposer(sv.device.onKeyEvent(listener)),
      onJoystick: (listener) => disposer(sv.device.onJoystick(listener)),
    },

    link: {
      send: (op, fields) => sv.link.send(op, fields),
      onMessage: (listener) => disposer(sv.link.onMessage(listener)),
    },

    mic: mic.status,

    log: (message, level) => sv.log(message, level),

    setBadge: (text) => sv.sidebar.setBadge(text),

    page: {
      post: (message) => sv.page.post(message as never),
      onMessage: (listener) => disposer(sv.page.onMessage(listener)),
    },

    playSpeaker: speaker.play,

    listen: (onFrame, onUnavailable, origin = 'deviceMic') => mic.listen({ onFrame, onUnavailable }, origin),
  };

  // Pixel frames only: while a component tree is on the device, the app's library resends that tree.
  function drawsFrames() {
    return visible.get() && !view.shown();
  }

  function sendLastFrame() {
    if (drawsFrames() && lastFrame) {
      sv.device.sendFrame(lastFrame);
    }
  }

  async function drawFrame() {
    const screen = root ? root.screen() : null;

    if (!screen) {
      return;
    }

    const session = parameters.get();
    const maxBytes = session?.maxFrameBytes ?? Number.POSITIVE_INFINITY;
    const size = { maxBytes, width: session?.logicalWidth, height: session?.logicalHeight };
    const fitted = await rasterizeWithin(screen, size, quality);

    if (fitted.quality !== quality) {
      quality = fitted.quality;
      sv.log(`frames over ${maxBytes} bytes: JPEG quality lowered to ${quality}`, 'warn');
    }

    // rasterize() returns the very same buffer when the screen did not change.
    if (fitted.jpeg !== lastFrame) {
      lastFrame = fitted.jpeg;
      sendLastFrame();
    }
  }

  async function paint() {
    dirty = true;

    // A paint is already running: it will pick up this change when it is done.
    if (painting) {
      return;
    }

    painting = true;

    while (dirty) {
      // PluginLink asks plugins to keep to the frame rate the app granted; DOM changes in between collapse into one frame.
      const frameMs = 1000 / (parameters.get()?.fps ?? fps);
      const wait = lastPaintAt + frameMs - performance.now();
      if (wait > 0) {
        await sleep(wait);
      }

      dirty = false;

      // Nobody sees a hidden screen: the next onVisible paints the screen as it is then.
      if (!drawsFrames()) {
        continue;
      }

      lastPaintAt = performance.now();

      try {
        await drawFrame();
      } catch (error) {
        sv.log(`render: ${(error as Error).message}`, 'error');
      }
    }

    painting = false;
  }

  function listenToDisplay() {
    sv.device.onVisible(() => {
      parameters.set(sv.device.parameters);
      visible.set(true);
      sendLastFrame();
      paint();
    });

    sv.device.onHidden(() => {
      visible.set(false);
      parameters.set(null);
      speaker.stop();
    });

    sv.device.onDenied((reason) => sv.log(`screen denied: ${reason}`, 'warn'));
    sv.device.onStopped((reason) => sv.log(`screen stopped: ${reason}`, 'info'));
    sv.device.onFrameRejected((reason) => sv.log(`frame rejected: ${reason}`, 'warn'));
  }

  sv.run({
    async activate(context) {
      pluginState = context.state;

      await loadAssets(options.assetsDir ?? defaultAssetsDir(), (message, level) => sv.log(message, level));

      listenToDisplay();
      routeInput(keys);
      keepalive = setInterval(sendLastFrame, KEEPALIVE_MS);

      app = setup(host);
      root = createScreenRoot(renderer, paint);
      root.render(<SlashVibeProvider host={host}>{app.element}</SlashVibeProvider>);

      if (!view.shown()) {
        sv.device.start(fps);
      }
    },

    async deactivate() {
      clearInterval(keepalive);
      speaker.stop();
      keys.reset();

      await app?.stop?.();
      root?.unmount();
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
