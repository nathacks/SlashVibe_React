import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_FONTS, FONT_LICENSES, type FontEntry, type FontSpec, wasmPaths } from './assets';

export interface BuildOptions {
  entry: string;
  manifest: string;
  name: string;
  outDir?: string;
  page?: { html: string; entry: string };
  fonts?: FontSpec[];
  zip?: boolean;
  minify?: boolean;
}

const production = { 'process.env.NODE_ENV': '"production"' };

async function bundle(options: Parameters<typeof Bun.build>[0]) {
  const result = await Bun.build({ define: production, ...options });
  if (!result.success) throw new AggregateError(result.logs, 'slashvibe-react: bundling failed');
}

export async function buildPlugin(options: BuildOptions): Promise<{ dir: string; zip: string | null }> {
  const outDir = path.resolve(options.outDir ?? 'dist');
  const dir = path.join(outDir, options.name);
  const fonts = options.fonts ?? DEFAULT_FONTS;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, 'assets', 'fonts'), { recursive: true });

  await bundle({
    entrypoints: [path.resolve(options.entry)],
    target: 'node',
    format: 'cjs',
    outdir: dir,
    naming: 'main.js',
    minify: options.minify,
  });

  if (options.page) {
    mkdirSync(path.join(dir, 'page'), { recursive: true });
    await bundle({
      entrypoints: [path.resolve(options.page.entry)],
      target: 'browser',
      format: 'iife',
      minify: true,
      outdir: path.join(dir, 'page'),
      naming: 'main.js',
    });
    const html = readFileSync(options.page.html, 'utf8');
    if (/type=["']module["']/.test(html))
      throw new Error('slashvibe-react: the page html must load ./main.js as a classic script, not type="module"');
    writeFileSync(path.join(dir, 'page', 'index.html'), html);
  }

  const wasm = wasmPaths();
  cpSync(wasm.layout, path.join(dir, 'assets/layout.wasm'));
  cpSync(wasm.resvg, path.join(dir, 'assets/resvg.wasm'));
  const entries: FontEntry[] = fonts.map((f, i) => {
    const file = `${i}-${path.basename(f.path)}`;
    cpSync(f.path, path.join(dir, 'assets/fonts', file));
    return { name: f.name, weight: f.weight, style: f.style, file };
  });
  writeFileSync(path.join(dir, 'assets/fonts/fonts.json'), `${JSON.stringify(entries, null, 2)}\n`);
  if (!options.fonts)
    FONT_LICENSES.filter(existsSync).forEach((l, i) => cpSync(l, path.join(dir, `assets/fonts/LICENSE-${i}.txt`)));

  cpSync(path.resolve(options.manifest), path.join(dir, 'manifest.json'));
  writeFileSync(path.join(dir, 'package.json'), '{ "type": "commonjs", "private": true }\n');

  let zip: string | null = null;
  if (options.zip) {
    zip = path.join(outDir, `${options.name}.zip`);
    rmSync(zip, { force: true });
    const proc = Bun.spawnSync(['ditto', '-c', '-k', '--norsrc', '--noextattr', '--noqtn', '--keepParent', dir, zip]);
    if (proc.exitCode !== 0) throw new Error(`ditto: ${proc.stderr.toString()}`);
  }
  return { dir, zip };
}

export { DEFAULT_FONTS, type FontSpec } from './assets';
