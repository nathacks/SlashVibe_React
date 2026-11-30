import { createRequire } from 'node:module';
import path from 'node:path';
import type { FontWeight } from '../render/raster';

const require = createRequire(import.meta.url);

function packageDir(name: string): string {
  return path.dirname(require.resolve(`${name}/package.json`));
}

function fontsourceFile(pkg: string, file: string): string {
  return path.join(packageDir(`@fontsource/${pkg}`), 'files', file);
}

export interface FontSpec {
  name: string;
  weight: FontWeight;
  style?: 'normal' | 'italic';
  path: string;
}

export interface FontEntry {
  name: string;
  weight: FontWeight;
  style?: 'normal' | 'italic';
  file: string;
}

export const DEFAULT_FONTS: FontSpec[] = [
  { name: 'Geist', weight: 400, path: fontsourceFile('geist-sans', 'geist-sans-latin-400-normal.woff') },
  { name: 'Geist', weight: 600, path: fontsourceFile('geist-sans', 'geist-sans-latin-600-normal.woff') },
  { name: 'Geist', weight: 700, path: fontsourceFile('geist-sans', 'geist-sans-latin-700-normal.woff') },
  { name: 'Geist Mono', weight: 400, path: fontsourceFile('geist-mono', 'geist-mono-latin-400-normal.woff') },
];

export const FONT_LICENSES = [path.join(packageDir('@fontsource/geist-sans'), 'LICENSE')];

export function wasmPaths() {
  return {
    layout: require.resolve('satori/layout.wasm'),
    resvg: require.resolve('@resvg/resvg-wasm/index_bg.wasm'),
  };
}
