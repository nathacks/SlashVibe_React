import fs from 'node:fs';
import path from 'node:path';
import type { ReactNode } from 'react';
import sv from 'slashvibe';
import { type SlashVibeHost, SPEAKER_CHUNK_BYTES } from '../core/host';
import { type Key, KeyRouter } from '../core/keys';
import { SlashVibeProvider } from '../react';
import { initRaster, rasterize } from '../render/raster';
import { createRoot, toElement } from '../render/reconciler';
import type { FontEntry } from '../tooling/assets';

export interface PluginApp {
  element: ReactNode;
  stop?: () => void | Promise<void>;
}

export interface RunOptions {
  assetsDir?: string;
  fps?: 15 | 30 | 45 | 60;
}

const defaultAssetsDir = () => path.join(path.dirname(process.argv[1]), 'assets');

async function loadAssets(dir: string) {
  const read = (...p: string[]) => fs.readFileSync(path.join(dir, ...p));
  const entries: FontEntry[] = JSON.parse(read('fonts', 'fonts.json').toString('utf8'));
  await initRaster({
    layoutWasm: read('layout.wasm'),
    resvgWasm: read('resvg.wasm'),
    fonts: entries.map((f) => ({ name: f.name, weight: f.weight, style: f.style, data: read('fonts', f.file) })),
  });
}

const KEEPALIVE_MS = 1000;

export function runPlugin(setup: (host: SlashVibeHost) => PluginApp, options: RunOptions = {}): void {
  let visible = false;
  let lastFrame: Buffer | null = null;
  let rendering = false;
  let pending: ReturnType<typeof toElement> = null;
  let keepalive: ReturnType<typeof setInterval> | undefined;
  let speakerTimer: ReturnType<typeof setInterval> | undefined;
  let speakerQueue: Buffer[] = [];
  let app: PluginApp | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  const keys = new KeyRouter();
  const host: SlashVibeHost = {
    keys,
    config: {
      get: (key) => sv.config.get(key),
      onChange: (listener) => {
        const s = sv.config.onChange((c) => listener(c.key));
        return () => s.dispose();
      },
    },
    log: (message, level) => sv.log(message, level),
    setBadge: (text) => sv.sidebar.setBadge(text),
    page: {
      post: (message) => sv.page.post(message as never),
      onMessage: (listener) => {
        const s = sv.page.onMessage(listener);
        return () => s.dispose();
      },
    },
    playSpeaker(pcm) {
      if (!visible) return;
      for (let at = 0; at < pcm.length; at += SPEAKER_CHUNK_BYTES) {
        const chunk = Buffer.alloc(SPEAKER_CHUNK_BYTES);
        Buffer.from(pcm.buffer, pcm.byteOffset + at, Math.min(SPEAKER_CHUNK_BYTES, pcm.length - at)).copy(chunk);
        speakerQueue.push(chunk);
      }
      speakerTimer ??= setInterval(() => {
        const chunk = speakerQueue.shift();
        if (!chunk || !visible) {
          clearInterval(speakerTimer);
          speakerTimer = undefined;
          speakerQueue = [];
          return;
        }
        sv.device.sendSpeaker(chunk);
      }, 20);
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

  async function paint(element: ReturnType<typeof toElement>) {
    pending = element;
    if (rendering) return;
    rendering = true;
    while (pending) {
      const next = pending;
      pending = null;
      try {
        lastFrame = await rasterize(next);
        if (visible) sv.device.sendFrame(lastFrame);
      } catch (error) {
        sv.log(`render: ${(error as Error).message}`, 'error');
      }
    }
    rendering = false;
  }

  sv.run({
    async activate() {
      await loadAssets(options.assetsDir ?? defaultAssetsDir());
      sv.device.onVisible(() => {
        visible = true;
        if (lastFrame) sv.device.sendFrame(lastFrame);
      });
      sv.device.onHidden(() => {
        visible = false;
      });
      sv.device.onKeyEvent((e) => (e.pressed ? keys.press(`KEY${e.key}` as Key) : keys.release(`KEY${e.key}` as Key)));
      sv.device.onKey((click) => {
        if (click.key === 'UP' || click.key === 'DOWN' || click.key === 'LEFT' || click.key === 'RIGHT')
          keys.click(click.key);
      });
      sv.device.onJoystick((e) => {
        if (e.reset) keys.reset();
      });
      keepalive = setInterval(() => {
        if (visible && lastFrame) sv.device.sendFrame(lastFrame);
      }, KEEPALIVE_MS);

      app = setup(host);
      root = createRoot((children) => paint(toElement(children)));
      root.render(<SlashVibeProvider host={host}>{app.element}</SlashVibeProvider>);
      sv.device.start(options.fps ?? 15);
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
