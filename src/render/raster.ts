import { initWasm, Resvg } from '@resvg/resvg-wasm';
import jpeg from 'jpeg-js';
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
export interface RasterInput {
  layoutWasm: Uint8Array;
  resvgWasm: Uint8Array;
  fonts: FontData[];
}

let fonts: { name: string; weight: FontWeight; style: 'normal' | 'italic'; data: ArrayBuffer }[] = [];
let ready = false;

export async function initRaster(input: RasterInput): Promise<void> {
  if (ready) return;
  await init(input.layoutWasm);
  await initWasm(input.resvgWasm);
  fonts = input.fonts.map((f) => ({
    name: f.name,
    weight: f.weight,
    style: f.style ?? 'normal',
    data: Uint8Array.from(f.data).buffer,
  }));
  ready = true;
}

function rotate(rgba: Uint8Array, w: number, h: number): Buffer {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const s = (y * w + x) * 4;
      const d = ((w - 1 - x) * h + y) * 4;
      out[d] = rgba[s];
      out[d + 1] = rgba[s + 1];
      out[d + 2] = rgba[s + 2];
      out[d + 3] = 255;
    }
  }
  return out;
}

export async function rasterize(element: ReactElement, { quality = 80, rotated = true } = {}): Promise<Buffer> {
  if (!ready) throw new Error('slashvibe-react: call initRaster first');
  const svg = await satori(element, { width: LOGICAL_WIDTH, height: LOGICAL_HEIGHT, fonts });
  const image = new Resvg(svg, { background: '#000000' }).render();
  const { pixels, width, height } = image;
  image.free();
  const data = rotated ? rotate(pixels, width, height) : Buffer.from(pixels);
  const size = rotated ? { width: height, height: width } : { width, height };
  return jpeg.encode({ data, ...size }, quality).data;
}
