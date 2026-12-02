import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Command, Option } from '@commander-js/extra-typings';
import type { Settings } from '../../core/settings';
import { ALL_TARGETS, buildPlugin } from '../build';

function packageName(): string {
  const packageFile = path.resolve('package.json');

  if (!existsSync(packageFile)) {
    throw new Error('slashvibe-react: no package.json here, pass --name');
  }

  const name = JSON.parse(readFileSync(packageFile, 'utf8')).name;

  if (typeof name !== 'string' || !name) {
    throw new Error('slashvibe-react: package.json has no name, pass --name');
  }

  return name;
}

async function loadSettings(file: string | undefined): Promise<Settings | undefined> {
  const source = path.resolve(file ?? 'src/settings.ts');

  // The default file is optional: a plugin without settings has none.
  if (!file && !existsSync(source)) {
    return undefined;
  }

  const module = await import(source);

  if (!module.settings) {
    throw new Error(`slashvibe-react: ${source} does not export "settings"`);
  }

  return module.settings;
}

export function buildCommand() {
  return new Command('build')
    .description('build the plugin into an importable folder')
    .argument('[entry]', 'plugin entry, which calls runPlugin', 'src/plugin.tsx')
    .option('-m, --manifest <file>', 'manifest to complete', 'manifest.json')
    .option('-n, --name <name>', 'output folder name (default: the name in package.json)')
    .option('-s, --settings <module>', 'module exporting "settings" (default: src/settings.ts when it exists)')
    .option('-o, --out-dir <dir>', 'output folder', 'dist')
    .addOption(
      new Option('-e, --engine <engine>', 'runtime of the plugin').choices(['node', 'bun'] as const).default('node'),
    )
    .addOption(
      new Option('-r, --renderer <renderer>', 'React renderer').choices(['dom', 'reconciler'] as const).default('dom'),
    )
    .addOption(
      new Option('-t, --target <targets...>', 'platforms to build for (default: this machine)').choices(ALL_TARGETS),
    )
    .option('-z, --zip', 'also write a zip of each folder', false)
    .option('--minify', 'minify the bundle', false)
    .action(async (entry, options) => {
      const plugins = await buildPlugin({
        entry,
        manifest: options.manifest,
        name: options.name ?? packageName(),
        settings: await loadSettings(options.settings),
        outDir: options.outDir,
        engine: options.engine,
        renderer: options.renderer,
        targets: options.target,
        zip: options.zip,
        minify: options.minify,
      });

      for (const plugin of plugins) {
        const zip = plugin.zip ? ` and ${plugin.zip}` : '';
        console.log(`built ${plugin.dir}${zip}`);
      }
    });
}
