import fs from 'node:fs';
import type { ReactElement } from 'react';
import { createElement } from 'react';
import type { SlashVibeHost } from '../core/host';
import { KeyRouter } from '../core/keys';
import { SlashVibeProvider } from '../react';
import { initRaster, rasterize } from '../render/raster';
import { createRoot, type HostNode, toElement } from '../render/reconciler';
import { DEFAULT_FONTS, type FontSpec, wasmPaths } from './assets';

export async function initRasterForDev(fonts: FontSpec[] = DEFAULT_FONTS): Promise<void> {
  const wasm = wasmPaths();
  await initRaster({
    layoutWasm: fs.readFileSync(wasm.layout),
    resvgWasm: fs.readFileSync(wasm.resvg),
    fonts: fonts.map((f) => ({ name: f.name, weight: f.weight, style: f.style, data: fs.readFileSync(f.path) })),
  });
}

export function createHeadlessHost(
  config: Record<string, unknown> = {},
  overrides: Partial<SlashVibeHost> = {},
): SlashVibeHost {
  return {
    keys: new KeyRouter(),
    config: { get: (k) => config[k], onChange: () => () => {} },
    log: () => {},
    setBadge: () => {},
    page: { post: () => {}, onMessage: () => () => {} },
    playSpeaker: () => {},
    listen: () => () => {},
    ...overrides,
  };
}

export function renderHeadless(element: ReactElement, host: SlashVibeHost = createHeadlessHost()) {
  let latest: HostNode[] = [];
  const root = createRoot((children) => {
    latest = children;
  });
  root.render(createElement(SlashVibeProvider, { host, children: element }));
  return {
    host,
    text: () => JSON.stringify(latest),
    jpeg: (options: { rotated?: boolean; quality?: number } = {}) => {
      const tree = toElement(latest);
      if (!tree) throw new Error('slashvibe-react: the screen must render one root element');
      return rasterize(tree, { rotated: false, ...options });
    },
    unmount: () => root.unmount(),
  };
}

export { rasterize } from '../render/raster';
export { DEFAULT_FONTS, type FontSpec } from './assets';
