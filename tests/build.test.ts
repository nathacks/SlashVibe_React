import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildPlugin } from '../src/tooling/build';

// The first run downloads the native packages of every target into a cache.
const BUILD_TIMEOUT_MS = 180_000;

const fixture = path.join(import.meta.dir, 'fixtures', 'plugin');
const outDir = mkdtempSync(path.join(os.tmpdir(), 'slashvibe-react-build-'));

afterAll(() => rmSync(outDir, { recursive: true, force: true }));

function build(engine: 'node' | 'bun', targets?: Parameters<typeof buildPlugin>[0]['targets']) {
  return buildPlugin({
    name: `fixture-${engine}`,
    entry: path.join(fixture, 'entry.tsx'),
    manifest: path.join(fixture, 'manifest.json'),
    outDir,
    engine,
    targets,
  });
}

function readManifest(dir: string) {
  return JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
}

function runPlugin(command: string[]) {
  const result = Bun.spawnSync(command, { cwd: os.tmpdir() });

  expect(result.stderr.toString()).not.toContain('[warn]');
  expect(result.exitCode).toBe(0);

  return JSON.parse(result.stdout.toString());
}

describe('buildPlugin', () => {
  test(
    'bun engine: a self-contained executable that draws with Bun.Image',
    async () => {
      const [plugin] = await build('bun');
      const manifest = readManifest(plugin.dir);

      expect(manifest.entry).toBe('plugin');
      expect(manifest.engine).toBeUndefined();
      expect(existsSync(path.join(plugin.dir, 'node_modules'))).toBe(false);

      const output = runPlugin([path.join(plugin.dir, 'plugin')]);
      expect(output.backend).toBe('bun-image');
      expect(output.bytes).toBeGreaterThan(1000);
    },
    BUILD_TIMEOUT_MS,
  );

  test(
    'node engine: main.js with its native packages, drawing with sharp',
    async () => {
      const [plugin] = await build('node');
      const manifest = readManifest(plugin.dir);

      expect(manifest.entry).toBe('main.js');
      expect(manifest.engine).toEqual({ type: 'node', version: '22.4' });

      const output = runPlugin(['node', path.join(plugin.dir, 'main.js')]);
      expect(output.backend).toBe('sharp');
      expect(output.bytes).toBeGreaterThan(1000);
    },
    BUILD_TIMEOUT_MS,
  );

  test(
    'cross builds: one folder per target with that platform’s binaries',
    async () => {
      const bunPlugins = await build('bun', ['win32-x64', 'linux-x64']);
      const nodePlugins = await build('node', ['linux-arm64']);

      expect(bunPlugins.map((plugin) => path.basename(plugin.dir))).toEqual([
        'fixture-bun-win32-x64',
        'fixture-bun-linux-x64',
      ]);
      expect(readManifest(bunPlugins[0].dir).entry).toBe('plugin.exe');
      expect(existsSync(path.join(bunPlugins[0].dir, 'plugin.exe'))).toBe(true);
      expect(existsSync(path.join(bunPlugins[1].dir, 'plugin'))).toBe(true);

      const nodeModules = path.join(nodePlugins[0].dir, 'node_modules');
      expect(existsSync(path.join(nodeModules, '@img', 'sharp-linux-arm64'))).toBe(true);
      expect(existsSync(path.join(nodeModules, '@resvg', 'resvg-js-linux-arm64-gnu'))).toBe(true);
      expect(existsSync(path.join(nodeModules, '@img', 'sharp-darwin-arm64'))).toBe(false);
    },
    BUILD_TIMEOUT_MS,
  );
});
