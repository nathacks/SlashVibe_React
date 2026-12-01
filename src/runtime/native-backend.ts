import type { Pixels, RasterBackend } from '../render/raster';
import { createWasmBackend } from '../render/wasm-backend';

type ResvgModule = typeof import('@resvg/resvg-js');
type SharpModule = typeof import('sharp');

const PROBE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#fff"/></svg>';
const BMP_HEADER_BYTES = 122;

export async function loadBackend(
  resvgWasm: Uint8Array,
  onFallback: (reason: string) => void = () => {},
): Promise<RasterBackend> {
  try {
    return await loadNativeBackend();
  } catch (error) {
    onFallback((error as Error).message);
    return createWasmBackend(resvgWasm);
  }
}

export async function loadNativeBackend(): Promise<RasterBackend> {
  const renderAsync = await loadResvg();
  const backend = typeof Bun !== 'undefined' ? bunImageBackend(renderAsync) : await sharpBackend(renderAsync);

  // A binary for another platform or one the OS refuses can load and still fail on first use.
  await backend.encode(await backend.render(PROBE_SVG), { quality: 80, rotated: true });

  return backend;
}

async function loadResvg(): Promise<ResvgModule['renderAsync']> {
  const module = (await import('@resvg/resvg-js')) as ResvgModule & { default?: ResvgModule };

  return module.renderAsync ?? module.default?.renderAsync;
}

function renderWith(renderAsync: ResvgModule['renderAsync']) {
  return async (svg: string): Promise<Pixels> => {
    // On a worker thread: React and the animations keep the main thread while resvg draws (~6 ms a frame).
    // Satori already turned text into paths: scanning system fonts would cost ~150 ms per frame.
    const image = await renderAsync(svg, { background: '#000000', font: { loadSystemFonts: false } });

    return { rgba: image.pixels, width: image.width, height: image.height };
  };
}

function bunImageBackend(renderAsync: ResvgModule['renderAsync']): RasterBackend {
  if (!('Image' in Bun)) {
    throw new Error('Bun.Image needs Bun 1.4 or later');
  }

  return {
    name: 'bun-image',
    render: renderWith(renderAsync),

    encode(pixels, { quality, rotated }) {
      // Bun.Image only reads encoded images: a BMP header around the raw pixels is the cheapest one.
      const image = new Bun.Image(toBmp(pixels));
      const oriented = rotated ? image.rotate(270) : image;

      return oriented.jpeg({ quality }).bytes();
    },
  };
}

async function sharpBackend(renderAsync: ResvgModule['renderAsync']): Promise<RasterBackend> {
  const module = (await import('sharp')) as SharpModule & { default?: SharpModule };
  const sharp = module.default ?? module;

  return {
    name: 'sharp',
    render: renderWith(renderAsync),

    encode({ rgba, width, height }, { quality, rotated }) {
      const image = sharp(rgba, { raw: { width, height, channels: 4 } });
      const oriented = rotated ? image.rotate(-90) : image;

      // The device decoder only takes baseline JPEG.
      return oriented.removeAlpha().jpeg({ quality, progressive: false, mozjpeg: false }).toBuffer();
    },
  };
}

// A top-down 32-bit BMP whose bit masks match RGBA byte order, so the pixels go in untouched.
function toBmp({ rgba, width, height }: Pixels): Buffer {
  const header = Buffer.alloc(BMP_HEADER_BYTES);

  header.write('BM', 0);
  header.writeUInt32LE(BMP_HEADER_BYTES + rgba.length, 2);
  header.writeUInt32LE(BMP_HEADER_BYTES, 10);

  header.writeUInt32LE(108, 14);
  header.writeInt32LE(width, 18);
  header.writeInt32LE(-height, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(32, 28);
  header.writeUInt32LE(3, 30);
  header.writeUInt32LE(rgba.length, 34);

  header.writeUInt32LE(0x000000ff, 54);
  header.writeUInt32LE(0x0000ff00, 58);
  header.writeUInt32LE(0x00ff0000, 62);
  header.writeUInt32LE(0xff000000, 66);
  header.write('BGRs', 70);

  return Buffer.concat([header, rgba]);
}
