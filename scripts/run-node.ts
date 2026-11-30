import { mkdirSync } from 'node:fs';
import path from 'node:path';

// Plugins built for the node engine run on Node, not Bun: this bundles a file and runs it there.
const entry = process.argv[2];

if (!entry) {
  console.error('usage: bun scripts/run-node.ts <file>');
  process.exit(1);
}

const root = path.join(import.meta.dir, '..');
const outdir = path.join(root, 'node_modules', '.cache', 'run-node');
mkdirSync(outdir, { recursive: true });

// The output stays inside the repository so Node resolves the native packages from node_modules.
const result = await Bun.build({
  entrypoints: [path.resolve(entry)],
  outdir,
  naming: '[name].mjs',
  target: 'node',
  format: 'esm',
  external: ['@resvg/resvg-js', 'sharp', 'satori', '@fontsource/*'],
});

if (!result.success) {
  for (const log of result.logs) {
    console.error(log);
  }
  process.exit(1);
}

const node = Bun.spawnSync(['node', result.outputs[0].path], { stdout: 'inherit', stderr: 'inherit' });
process.exit(node.exitCode ?? 1);
