import fs from 'node:fs';
import path from 'node:path';
import type { LogLevel } from '../core/host';
import { initRaster } from '../render/raster';
import type { FontEntry } from '../tooling/assets';
import { loadBackend } from './native-backend';

export function defaultAssetsDir(): string {
  const script = process.argv[1] ?? '';

  // A compiled Bun plugin runs from a virtual file system: its assets sit next to the executable.
  const compiled = script.startsWith('/$bunfs/') || script.includes('~BUN');
  const pluginDir = compiled ? path.dirname(process.execPath) : path.dirname(script);

  return path.join(pluginDir, 'assets');
}

export async function loadAssets(dir: string, log: (message: string, level: LogLevel) => void): Promise<void> {
  const read = (...parts: string[]) => fs.readFileSync(path.join(dir, ...parts));

  const fontEntries: FontEntry[] = JSON.parse(read('fonts', 'fonts.json').toString('utf8'));

  const fonts = fontEntries.map((font) => ({
    name: font.name,
    weight: font.weight,
    style: font.style,
    data: read('fonts', font.file),
  }));

  const backend = await loadBackend(read('resvg.wasm'), (reason) => {
    log(`render: native pipeline unavailable (${reason}), using the slower WASM one`, 'warn');
  });

  await initRaster({ layoutWasm: read('layout.wasm'), fonts, backend });
  log(`render: ${backend.name} pipeline`, 'info');
}
