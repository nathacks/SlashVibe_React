import { initWasm, Resvg } from '@resvg/resvg-wasm';
import jpeg from 'jpeg-js';
import type { Pixels, RasterBackend } from './raster';

let resvgReady = false;

export async function createWasmBackend(resvgWasm: Uint8Array): Promise<RasterBackend> {
  // resvg-wasm throws when initialised twice in one process.
  if (!resvgReady) {
    await initWasm(resvgWasm);
    resvgReady = true;
  }

  return {
    name: 'wasm',

    render(svg) {
      const image = new Resvg(svg, { background: '#000000' }).render();
      const pixels = { rgba: image.pixels, width: image.width, height: image.height };
      image.free();

      return pixels;
    },

    async encode(pixels, { quality, rotated }) {
      const frame = rotated
        ? { data: rotateQuarter(pixels), width: pixels.height, height: pixels.width }
        : { data: Buffer.from(pixels.rgba), width: pixels.width, height: pixels.height };

      return jpeg.encode(frame, quality).data;
    },
  };
}

// The device panel is mounted in portrait: logical (x, y) lands at physical (y, width - 1 - x).
function rotateQuarter({ rgba, width, height }: Pixels): Buffer {
  const rotated = Buffer.alloc(width * height * 4);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source = (y * width + x) * 4;
      const target = ((width - 1 - x) * height + y) * 4;

      rotated[target] = rgba[source];
      rotated[target + 1] = rgba[source + 1];
      rotated[target + 2] = rgba[source + 2];
      rotated[target + 3] = 255;
    }
  }

  return rotated;
}
