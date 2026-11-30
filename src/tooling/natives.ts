import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);

export type Target = 'darwin-arm64' | 'darwin-x64' | 'linux-x64' | 'linux-arm64' | 'win32-x64';

export const ALL_TARGETS: Target[] = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'linux-arm64', 'win32-x64'];

interface TargetInfo {
  os: string;
  cpu: string;
  bunTarget: Bun.Build.CompileTarget;
  resvgBinding: string;
  executable: string;
}

const TARGETS: Record<Target, TargetInfo> = {
  'darwin-arm64': {
    os: 'darwin',
    cpu: 'arm64',
    bunTarget: 'bun-darwin-arm64',
    resvgBinding: '@resvg/resvg-js-darwin-arm64/resvgjs.darwin-arm64.node',
    executable: 'plugin',
  },
  'darwin-x64': {
    os: 'darwin',
    cpu: 'x64',
    bunTarget: 'bun-darwin-x64',
    resvgBinding: '@resvg/resvg-js-darwin-x64/resvgjs.darwin-x64.node',
    executable: 'plugin',
  },
  'linux-x64': {
    os: 'linux',
    cpu: 'x64',
    bunTarget: 'bun-linux-x64',
    resvgBinding: '@resvg/resvg-js-linux-x64-gnu/resvgjs.linux-x64-gnu.node',
    executable: 'plugin',
  },
  'linux-arm64': {
    os: 'linux',
    cpu: 'arm64',
    bunTarget: 'bun-linux-arm64',
    resvgBinding: '@resvg/resvg-js-linux-arm64-gnu/resvgjs.linux-arm64-gnu.node',
    executable: 'plugin',
  },
  'win32-x64': {
    os: 'win32',
    cpu: 'x64',
    bunTarget: 'bun-windows-x64',
    resvgBinding: '@resvg/resvg-js-win32-x64-msvc/resvgjs.win32-x64-msvc.node',
    executable: 'plugin.exe',
  },
};

export const NATIVE_PACKAGES = ['@resvg/resvg-js', 'sharp'];

export function targetInfo(target: Target): TargetInfo {
  return TARGETS[target];
}

export function hostTarget(): Target {
  const target = `${process.platform}-${process.arch}`;

  if (!(target in TARGETS)) {
    throw new Error(`slashvibe-react: no native build for ${target}; pass targets explicitly`);
  }

  return target as Target;
}

export function stageNatives(target: Target): string {
  const info = TARGETS[target];

  // Pinned to the versions installed here, so every plugin draws with what the tests ran.
  const packages = NATIVE_PACKAGES.map((name) => `${name}@${installedVersion(name)}`);

  const stageKey = `${target}-${packages.join('-').replace(/[^a-z0-9.-]+/gi, '_')}`;
  const stageDir = path.join(os.tmpdir(), 'slashvibe-react-natives', stageKey);
  const nodeModules = path.join(stageDir, 'node_modules');
  const doneMarker = path.join(stageDir, '.complete');

  if (existsSync(doneMarker)) {
    return nodeModules;
  }

  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(stageDir, { recursive: true });
  writeFileSync(path.join(stageDir, 'package.json'), '{ "private": true }\n');

  // Hoisted, so the folder copies into a plugin as-is, without the symlinks of the isolated linker.
  const command = [process.execPath, 'add', ...packages, `--os=${info.os}`, `--cpu=${info.cpu}`, '--linker=hoisted'];
  const result = Bun.spawnSync(command, { cwd: stageDir });

  if (result.exitCode !== 0) {
    throw new Error(`slashvibe-react: could not fetch the ${target} native packages: ${result.stderr.toString()}`);
  }

  writeFileSync(doneMarker, '');

  return nodeModules;
}

function installedVersion(name: string): string {
  // sharp does not export its package.json: walk up from its entry point instead.
  let dir = path.dirname(require.resolve(name));

  while (dir !== path.dirname(dir)) {
    const manifest = path.join(dir, 'package.json');

    if (existsSync(manifest)) {
      const pkg = JSON.parse(readFileSync(manifest, 'utf8'));

      if (pkg.name === name) {
        return pkg.version;
      }
    }

    dir = path.dirname(dir);
  }

  throw new Error(`slashvibe-react: ${name} is not installed`);
}
