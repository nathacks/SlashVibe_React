import { rmSync } from 'node:fs';
import path from 'node:path';

const root = path.join(import.meta.dir, '..');
rmSync(path.join(root, 'dist'), { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: ['index.ts', 'runtime/node.tsx', 'runtime/browser.tsx', 'tooling/build.ts', 'tooling/dev.ts'].map((f) =>
    path.join(root, 'src', f),
  ),
  outdir: path.join(root, 'dist'),
  target: 'node',
  format: 'esm',
  splitting: true,
  packages: 'external',
});
if (!result.success) {
  result.logs.forEach((l) => console.error(l));
  process.exit(1);
}

const tsc = Bun.spawnSync(['bunx', 'tsc', '-p', root], { stdout: 'inherit', stderr: 'inherit' });
if (tsc.exitCode !== 0) process.exit(tsc.exitCode ?? 1);
console.log('built dist/');
