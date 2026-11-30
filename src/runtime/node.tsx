import type { ReactNode } from 'react';
import sv from 'slashvibe';
import { type SlashVibeHost, SPEAKER_CHUNK_BYTES } from '../core/host';
import { type Key, KeyRouter } from '../core/keys';
import { SlashVibeProvider } from '../react';
import { rasterize } from '../render/raster';
import { createRoot, toElement } from '../render/reconciler';
import { defaultAssetsDir, loadAssets } from './assets';

export interface PluginApp {
  element: ReactNode;
  stop?: () => void | Promise<void>;
}

export interface RunOptions {
  assetsDir?: string;
  fps?: 15 | 30 | 45 | 60;
}

type Screen = ReturnType<typeof toElement>;

const DEFAULT_FPS = 15;
const KEEPALIVE_MS = 1000;
const SPEAKER_CHUNK_MS = 20;
const ARROWS = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

export function runPlugin(setup: (host: SlashVibeHost) => PluginApp, options: RunOptions = {}): void {
  const fps = options.fps ?? DEFAULT_FPS;
  const frameMs = 1000 / fps;
  const keys = new KeyRouter();

  let app: PluginApp | null = null;
  let root: ReturnType<typeof createRoot> | null = null;
  let visible = false;
  let keepalive: ReturnType<typeof setInterval> | undefined;

  let speakerQueue: Buffer[] = [];
  let speakerTimer: ReturnType<typeof setInterval> | undefined;

  function queueSpeaker(pcm: Uint8Array) {
    // The device takes fixed-size chunks: the last one is padded with silence.
    for (let offset = 0; offset < pcm.length; offset += SPEAKER_CHUNK_BYTES) {
      const length = Math.min(SPEAKER_CHUNK_BYTES, pcm.length - offset);
      const chunk = Buffer.alloc(SPEAKER_CHUNK_BYTES);

      Buffer.from(pcm.buffer, pcm.byteOffset + offset, length).copy(chunk);
      speakerQueue.push(chunk);
    }

    speakerTimer ??= setInterval(sendNextSpeakerChunk, SPEAKER_CHUNK_MS);
  }

  function sendNextSpeakerChunk() {
    const chunk = speakerQueue.shift();

    if (!chunk || !visible) {
      clearInterval(speakerTimer);
      speakerTimer = undefined;
      speakerQueue = [];
      return;
    }

    sv.device.sendSpeaker(chunk);
  }

  const host: SlashVibeHost = {
    keys,

    config: {
      get: (key) => sv.config.get(key),

      onChange: (listener) => {
        const subscription = sv.config.onChange((change) => listener(change.key));
        return () => subscription.dispose();
      },
    },

    log: (message, level) => sv.log(message, level),

    setBadge: (text) => sv.sidebar.setBadge(text),

    page: {
      post: (message) => sv.page.post(message as never),

      onMessage: (listener) => {
        const subscription = sv.page.onMessage(listener);
        return () => subscription.dispose();
      },
    },

    playSpeaker(pcm) {
      if (visible) {
        queueSpeaker(pcm);
      }
    },

    listen(onFrame, onUnavailable) {
      const frames = sv.mic.onFrame((pcm) => onFrame(pcm));
      const denied = sv.mic.onDenied((reason) => onUnavailable?.(reason));

      sv.mic.subscribe('deviceMic');

      return () => {
        frames.dispose();
        denied.dispose();
        sv.mic.unsubscribe();
      };
    },
  };

  let pendingScreen: Screen = null;
  let painting = false;
  let lastPaintAt = 0;
  let lastFrame: Buffer | null = null;

  function sendLastFrame() {
    if (visible && lastFrame) {
      sv.device.sendFrame(lastFrame);
    }
  }

  async function paint(screen: Screen) {
    pendingScreen = screen;

    // A paint is already running: it will pick up this screen when it is done.
    if (painting) {
      return;
    }

    painting = true;

    while (pendingScreen) {
      // PluginLink asks plugins to self-throttle to their fps tier; commits in between collapse into the latest.
      const wait = lastPaintAt + frameMs - performance.now();
      if (wait > 0) {
        await sleep(wait);
      }

      const next = pendingScreen;
      pendingScreen = null;
      lastPaintAt = performance.now();

      try {
        const frame = await rasterize(next);

        // rasterize() returns the very same buffer when the screen did not change.
        if (frame === lastFrame) {
          continue;
        }

        lastFrame = frame;
        sendLastFrame();
      } catch (error) {
        sv.log(`render: ${(error as Error).message}`, 'error');
      }
    }

    painting = false;
  }

  function listenToDevice() {
    sv.device.onVisible(() => {
      visible = true;
      sendLastFrame();
    });

    sv.device.onHidden(() => {
      visible = false;
    });

    sv.device.onKeyEvent((event) => {
      const key = `KEY${event.key}` as Key;

      if (event.pressed) {
        keys.press(key);
      } else {
        keys.release(key);
      }
    });

    sv.device.onKey((click) => {
      if (ARROWS.includes(click.key)) {
        keys.click(click.key as Key);
      }
    });

    sv.device.onJoystick((event) => {
      if (event.reset) {
        keys.reset();
      }
    });
  }

  sv.run({
    async activate() {
      await loadAssets(options.assetsDir ?? defaultAssetsDir(), (message, level) => sv.log(message, level));

      listenToDevice();
      keepalive = setInterval(sendLastFrame, KEEPALIVE_MS);

      app = setup(host);
      root = createRoot((children) => paint(toElement(children)));
      root.render(<SlashVibeProvider host={host}>{app.element}</SlashVibeProvider>);

      sv.device.start(fps);
    },

    async deactivate() {
      clearInterval(keepalive);
      clearInterval(speakerTimer);
      keys.reset();

      await app?.stop?.();
      root?.unmount();
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
