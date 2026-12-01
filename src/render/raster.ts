import type { ReactElement } from 'react';
import satori, { init } from 'satori/standalone';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from '../core/host';

export type FontWeight = 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900;

export interface FontData {
  name: string;
  weight: FontWeight;
  style?: 'normal' | 'italic';
  data: Uint8Array;
}

export interface Pixels {
  rgba: Uint8Array;
  width: number;
  height: number;
}

export interface EncodeOptions {
  quality: number;
  rotated: boolean;
}

export interface RasterBackend {
  name: string;
  render(svg: string): Pixels | Promise<Pixels>;
  encode(pixels: Pixels, options: EncodeOptions): Promise<Uint8Array>;
}

export interface RasterInput {
  layoutWasm: Uint8Array;
  fonts: FontData[];
  backend: RasterBackend;
}

interface SatoriFont {
  name: string;
  weight: FontWeight;
  style: 'normal' | 'italic';
  data: ArrayBuffer;
}

interface CachedFrame {
  svg: string;
  options: string;
  jpeg: Buffer;
}

let layoutReady = false;
let fonts: SatoriFont[] = [];
let backend: RasterBackend | null = null;
let lastFrame: CachedFrame | null = null;

export async function initRaster(input: RasterInput): Promise<void> {
  // The layout engine can only be initialised once per process; fonts and backend can be swapped.
  if (!layoutReady) {
    await init(input.layoutWasm);
    layoutReady = true;
  }

  fonts = input.fonts.map((font) => ({
    name: font.name,
    weight: font.weight,
    style: font.style ?? 'normal',
    data: Uint8Array.from(font.data).buffer,
  }));

  backend = input.backend;
  lastFrame = null;
}

export function rasterBackendName(): string | null {
  return backend?.name ?? null;
}

export async function rasterize(element: ReactElement, { quality = 80, rotated = true } = {}): Promise<Buffer> {
  if (!backend) {
    throw new Error('slashvibe-react: call initRaster first');
  }

  const svg = await satori(element, {
    width: LOGICAL_WIDTH,
    height: LOGICAL_HEIGHT,
    fonts,
  });

  const options = `${quality}|${rotated}`;
  if (lastFrame && lastFrame.svg === svg && lastFrame.options === options) {
    return lastFrame.jpeg;
  }

  const pixels = await backend.render(svg);
  const encoded = await backend.encode(pixels, { quality, rotated });
  const jpeg = Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength);

  lastFrame = { svg, options, jpeg };

  return jpeg;
}
