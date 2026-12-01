import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Settings } from '../core/settings';
import type { Renderer } from '../render/screen-root';
import { DEFAULT_FONTS, FONT_LICENSES, type FontEntry, type FontSpec, wasmPaths } from './assets';
import { hostTarget, NATIVE_PACKAGES, stageNatives, type Target, targetInfo } from './natives';

export type Engine = 'node' | 'bun';

export interface BuildOptions {
  entry: string;
  manifest: string;
  name: string;
  outDir?: string;
  page?: { html: string; entry: string };
  fonts?: FontSpec[];
  zip?: boolean;
  minify?: boolean;
  engine?: Engine;
  renderer?: Renderer;
  targets?: Target[];
  settings?: Settings;
}

export interface BuiltPlugin {
  target: Target;
  dir: string;
  zip: string | null;
}

const NODE_ENGINE = { type: 'node', version: '22.4' };

// No extension: the source tree has dom-globals.ts, the published package dom-globals.js.
const DOM_GLOBALS = fileURLToPath(new URL('../render/dom-globals', import.meta.url));

export async function buildPlugin(options: BuildOptions): Promise<BuiltPlugin[]> {
  const outDir = path.resolve(options.outDir ?? 'dist');
  const engine = options.engine ?? 'node';

  // Without explicit targets the plugin keeps its plain name, for local installs and smoke tests.
  const targets = options.targets ?? [hostTarget()];
  const suffixed = options.targets !== undefined;

  const built: BuiltPlugin[] = [];
  const entryDir = writeEntry(options.entry, options.renderer ?? 'dom');
  const bundled = { ...options, entry: path.join(entryDir, 'entry.ts') };

  try {
    for (const target of targets) {
      built.push(await buildTarget(bundled, outDir, engine, target, suffixed));
    }
  } finally {
    rmSync(entryDir, { recursive: true, force: true });
  }

  return built;
}

function writeEntry(entry: string, renderer: Renderer): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'slashvibe-entry-'));
  const plugin = `import ${JSON.stringify(path.resolve(entry))};`;

  // Animation libraries read requestAnimationFrame when they load: the DOM must exist before the plugin's first import.
  if (renderer === 'dom') {
    writeFileSync(path.join(dir, 'entry.ts'), `import ${JSON.stringify(DOM_GLOBALS)};\n${plugin}\n`);
    return dir;
  }

  // ES imports run before the module body, so the choice is set in a module of its own, imported first.
  const choice = `globalThis[Symbol.for('slashvibe-react.renderer')] = ${JSON.stringify(renderer)};\n`;
  writeFileSync(path.join(dir, 'renderer.ts'), choice);
  writeFileSync(path.join(dir, 'entry.ts'), `import './renderer.ts';\n${plugin}\n`);

  return dir;
}

async function buildTarget(
  options: BuildOptions,
  outDir: string,
  engine: Engine,
  target: Target,
  suffixed: boolean,
): Promise<BuiltPlugin> {
  const folderName = suffixed ? `${options.name}-${target}` : options.name;
  const dir = path.join(outDir, folderName);

  rmSync(dir, { recursive: true, force: true });
  mkdirSync(path.join(dir, 'assets', 'fonts'), { recursive: true });

  const natives = stageNatives(target);
  const entry =
    engine === 'bun' ? await compileForBun(options, dir, target, natives) : await bundleForNode(options, dir, natives);

  if (options.page) {
    await buildPage(dir, options.page);
  }

  copyAssets(dir, options.fonts);
  writeManifest(options.manifest, dir, engine, entry, options.settings);

  const zip = options.zip ? zipFolder(dir, outDir, folderName) : null;

  return { target, dir, zip };
}

async function bundleForNode(options: BuildOptions, dir: string, natives: string): Promise<string> {
  await bundle({
    entrypoints: [path.resolve(options.entry)],
    target: 'node',
    format: 'cjs',
    outdir: dir,
    naming: 'main.js',
    minify: options.minify,
    external: NATIVE_PACKAGES,
  });

  // Node loads the native packages at run time, next to main.js; .bin only holds dev launchers.
  cpSync(natives, path.join(dir, 'node_modules'), {
    recursive: true,
    dereference: true,
    filter: (source) => path.basename(source) !== '.bin',
  });

  writeFileSync(path.join(dir, 'package.json'), '{ "type": "commonjs", "private": true }\n');

  return 'main.js';
}

async function compileForBun(options: BuildOptions, dir: string, target: Target, natives: string): Promise<string> {
  const info = targetInfo(target);
  const resvgBinding = path.join(natives, info.resvgBinding);

  await bundle({
    entrypoints: [path.resolve(options.entry)],
    compile: { target: info.bunTarget, outfile: path.join(dir, info.executable) },
    minify: options.minify,
    // The Bun pipeline encodes with Bun.Image: sharp is never loaded there.
    external: ['sharp'],
    plugins: [embedResvgBinding(resvgBinding)],
  });

  return info.executable;
}

// resvg-js picks its binary at run time from process.platform; a cross build must point it at the target's one.
function embedResvgBinding(bindingPath: string): Bun.BunPlugin {
  return {
    name: 'slashvibe-resvg-binding',

    setup(build) {
      build.onResolve({ filter: /^\.\/js-binding\.js$/ }, (args) => {
        if (!args.importer.includes(`${path.sep}@resvg${path.sep}resvg-js${path.sep}`)) {
          return undefined;
        }

        return { path: bindingPath };
      });
    },
  };
}

// The app's own limits on a config key: it rejects the whole manifest otherwise.
const SETTING_KEY = /^[A-Za-z0-9._-]{1,64}$/;

export function manifestConfig(settings: Settings) {
  return Object.entries(settings).map(([key, setting]) => {
    if (!SETTING_KEY.test(key)) {
      throw new Error(`slashvibe-react: setting key "${key}" must be 1-64 letters, digits, ".", "_" or "-"`);
    }

    if (setting.type === 'choice') {
      checkChoice(key, setting.options, setting.defaultValue);
    }

    return { key, ...setting };
  });
}

function checkChoice(key: string, options: readonly string[], defaultValue: string | undefined): void {
  if (options.length === 0) {
    throw new Error(`slashvibe-react: setting "${key}" is a choice without options`);
  }

  if (defaultValue !== undefined && !options.includes(defaultValue)) {
    throw new Error(`slashvibe-react: setting "${key}" defaults to "${defaultValue}", which is not one of its options`);
  }
}

function writeManifest(source: string, dir: string, engine: Engine, entry: string, settings?: Settings): void {
  const manifest = JSON.parse(readFileSync(path.resolve(source), 'utf8'));
  manifest.entry = entry;

  if (settings) {
    // Two lists of settings would drift apart: the code's typed list is the only one.
    if (manifest.config) {
      throw new Error('slashvibe-react: remove "config" from the manifest, buildPlugin({ settings }) writes it');
    }

    manifest.config = manifestConfig(settings);
  }

  // SlashVibe only knows node and python as engines: a compiled Bun plugin is a self-contained executable.
  if (engine === 'bun') {
    delete manifest.engine;
  } else {
    manifest.engine = manifest.engine?.type === 'node' ? manifest.engine : NODE_ENGINE;
  }

  writeFileSync(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

async function bundle(options: Parameters<typeof Bun.build>[0]): Promise<void> {
  const result = await Bun.build({
    define: { 'process.env.NODE_ENV': '"production"' },
    ...options,
  });

  if (!result.success) {
    throw new AggregateError(result.logs, 'slashvibe-react: bundling failed');
  }
}

async function buildPage(dir: string, page: { html: string; entry: string }): Promise<void> {
  const pageDir = path.join(dir, 'page');
  mkdirSync(pageDir, { recursive: true });

  await bundle({
    entrypoints: [path.resolve(page.entry)],
    target: 'browser',
    format: 'iife',
    minify: true,
    outdir: pageDir,
    naming: 'main.js',
  });

  const html = readFileSync(page.html, 'utf8');

  if (/type=["']module["']/.test(html)) {
    throw new Error('slashvibe-react: the page html must load ./main.js as a classic script, not type="module"');
  }

  writeFileSync(path.join(pageDir, 'index.html'), html);
}

function copyAssets(dir: string, customFonts: FontSpec[] | undefined): void {
  const assetsDir = path.join(dir, 'assets');
  const fontsDir = path.join(assetsDir, 'fonts');

  const wasm = wasmPaths();
  cpSync(wasm.layout, path.join(assetsDir, 'layout.wasm'));
  cpSync(wasm.resvg, path.join(assetsDir, 'resvg.wasm'));

  const fonts = customFonts ?? DEFAULT_FONTS;

  // The index prefix keeps two fonts with the same file name apart.
  const entries: FontEntry[] = fonts.map((font, index) => {
    const file = `${index}-${path.basename(font.path)}`;
    cpSync(font.path, path.join(fontsDir, file));

    return { name: font.name, weight: font.weight, style: font.style, file };
  });

  writeFileSync(path.join(fontsDir, 'fonts.json'), `${JSON.stringify(entries, null, 2)}\n`);

  // Our default fonts ship with their license; custom fonts are the caller's business.
  if (!customFonts) {
    FONT_LICENSES.filter(existsSync).forEach((license, index) => {
      cpSync(license, path.join(fontsDir, `LICENSE-${index}.txt`));
    });
  }
}

function zipFolder(dir: string, outDir: string, name: string): string {
  const zip = path.join(outDir, `${name}.zip`);
  rmSync(zip, { force: true });

  // macOS `ditto` without resource forks or extended attributes, so the zip stays clean on other systems.
  const command = ['ditto', '-c', '-k', '--norsrc', '--noextattr', '--noqtn', '--keepParent', dir, zip];
  const result = Bun.spawnSync(command);

  if (result.exitCode !== 0) {
    throw new Error(`ditto: ${result.stderr.toString()}`);
  }

  return zip;
}

export type { Renderer } from '../render/screen-root';
export { DEFAULT_FONTS, type FontSpec } from './assets';
export { ALL_TARGETS, type Target } from './natives';
