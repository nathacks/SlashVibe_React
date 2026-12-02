import { rmSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dir, '..');
const outdir = path.join(root, 'dist');

const source = (file: string) => path.join(root, 'src', file);

const entrypoints = [
  source('index.ts'),
  source('runtime/node.tsx'),
  source('render/dom-globals.ts'),
  source('runtime/browser.tsx'),
  source('tooling/build.ts'),
  source('tooling/dev.ts'),
  source('tooling/preview.ts'),
  source('tooling/cli/index.ts'),
];

rmSync(outdir, { recursive: true, force: true });

const result = await Bun.build({
  entrypoints,
  outdir,
  target: 'node',
  format: 'esm',
  splitting: true,
  // One level deep like tooling/: shared code moved into a chunk keeps its `../render/...` paths from import.meta.url.
  naming: { entry: '[dir]/[name].[ext]', chunk: 'chunks/[name]-[hash].[ext]' },
  packages: 'external',
  // Bun inlines the NODE_ENV of the shell that builds: built under production, the CLI's restart check became
  // `if (true)` and the CLI restarted itself forever. It is the user's NODE_ENV, read when the code runs.
  define: { 'process.env.NODE_ENV': 'process.env.NODE_ENV' },
  // Without it Bun follows NODE_ENV and emits jsxDEV, which the production React bundled into plugins does not have.
  jsx: { development: false },
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

const tsc = Bun.spawnSync(['bunx', 'tsc', '-p', root], {
  stdout: 'inherit',
  stderr: 'inherit',
});

if (tsc.exitCode !== 0) {
  process.exit(tsc.exitCode ?? 1);
}

console.log('built dist/');
