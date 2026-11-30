import { createRequire } from 'node:module';
import path from 'node:path';
import type { FontWeight } from '../render/raster';

const require = createRequire(import.meta.url);
const fontsource = (pkg: string, file: string) =>
  path.join(path.dirname(require.resolve(`@fontsource/${pkg}/package.json`)), 'files', file);

export interface FontSpec {
  name: string;
  weight: FontWeight;
  style?: 'normal' | 'italic';
  path: string;
}

export const DEFAULT_FONTS: FontSpec[] = [
  { name: 'Geist', weight: 400, path: fontsource('geist-sans', 'geist-sans-latin-400-normal.woff') },
  { name: 'Geist', weight: 600, path: fontsource('geist-sans', 'geist-sans-latin-600-normal.woff') },
  { name: 'Geist', weight: 700, path: fontsource('geist-sans', 'geist-sans-latin-700-normal.woff') },
  { name: 'Geist Mono', weight: 400, path: fontsource('geist-mono', 'geist-mono-latin-400-normal.woff') },
];

export const FONT_LICENSES = [
  path.join(path.dirname(require.resolve('@fontsource/geist-sans/package.json')), 'LICENSE'),
];

export function wasmPaths() {
  return {
    layout: require.resolve('satori/layout.wasm'),
    resvg: path.join(path.dirname(require.resolve('@resvg/resvg-wasm/package.json')), 'index_bg.wasm'),
  };
}

export interface FontEntry {
  name: string;
  weight: FontWeight;
  style?: 'normal' | 'italic';
  file: string;
}
