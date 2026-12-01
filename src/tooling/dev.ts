import '../render/dom-globals';
import fs from 'node:fs';
import type { ReactElement } from 'react';
import { createElement } from 'react';
import type { SlashVibeHost } from '../core/host';
import { createStateStore } from '../core/signal';
import { createSimulatedServices, type SimulatedHost } from '../core/simulated';
import { SlashVibeProvider } from '../react';
import { DomKeyRouter } from '../render/dom';
import { initRaster, rasterize } from '../render/raster';
import { createScreenRoot, type Renderer } from '../render/screen-root';
import { createWasmBackend } from '../render/wasm-backend';
import { loadBackend } from '../runtime/native-backend';
import { DEFAULT_FONTS, type FontSpec, wasmPaths } from './assets';

export type Pipeline = 'native' | 'wasm';

export async function initRasterForDev(
  fonts: FontSpec[] = DEFAULT_FONTS,
  pipeline: Pipeline = 'native',
): Promise<string> {
  const wasm = wasmPaths();
  const resvgWasm = fs.readFileSync(wasm.resvg);

  const backend =
    pipeline === 'wasm'
      ? await createWasmBackend(resvgWasm)
      : await loadBackend(resvgWasm, (reason) => console.warn(`slashvibe-react: using the WASM pipeline (${reason})`));

  await initRaster({
    layoutWasm: fs.readFileSync(wasm.layout),
    backend,
    fonts: fonts.map((font) => ({
      name: font.name,
      weight: font.weight,
      style: font.style,
      data: fs.readFileSync(font.path),
    })),
  });

  return backend.name;
}

export function createHeadlessHost(
  config: Record<string, unknown> = {},
  overrides: Partial<SimulatedHost> = {},
): SimulatedHost {
  const noop = () => {};
  const subscribeNoop = () => noop;
  const saved = new Map<string, unknown>();
  const keys = new DomKeyRouter();

  return {
    keys,
    config: {
      get: (key) => config[key],
      onChange: subscribeNoop,
    },
    state: createStateStore({ get: (key) => saved.get(key), set: (key, value) => saved.set(key, value) }),
    ...createSimulatedServices(keys, {
      warn: (message) => console.warn(`slashvibe-react: ${message}`),
      onLinkSend: noop,
    }),
    log: noop,
    setBadge: noop,
    page: {
      post: noop,
      onMessage: subscribeNoop,
    },
    playSpeaker: noop,
    listen: subscribeNoop,
    ...overrides,
  };
}

export function renderHeadless(
  element: ReactElement,
  host: SlashVibeHost = createHeadlessHost(),
  { renderer = 'dom' }: { renderer?: Renderer } = {},
) {
  const root = createScreenRoot(renderer, () => {});

  root.render(createElement(SlashVibeProvider, { host, children: element }));

  return {
    host,

    text: () => root.text(),

    jpeg: (options: { rotated?: boolean; quality?: number } = {}) => {
      const screen = root.screen();

      if (!screen) {
        throw new Error('slashvibe-react: the screen must render one root element');
      }

      return rasterize(screen, { rotated: false, ...options });
    },

    unmount: () => root.unmount(),
  };
}

export { rasterize } from '../render/raster';
export type { Renderer } from '../render/screen-root';
export { DEFAULT_FONTS, type FontSpec } from './assets';
