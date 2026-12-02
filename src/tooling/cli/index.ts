#!/usr/bin/env bun
import { readFileSync } from 'node:fs';
import { Command } from '@commander-js/extra-typings';
import { buildCommand } from './build';
import { initCommand } from './init';
import { previewCommand } from './preview';

if (process.env.NODE_ENV === 'production') {
  const child = Bun.spawn([process.execPath, ...process.argv.slice(1)], {
    env: { ...process.env, NODE_ENV: 'development' },
    stdio: ['inherit', 'inherit', 'inherit'],
  });

  process.exit(await child.exited);
}

function packageVersion(): string {
  const packageFile = new URL('../../../package.json', import.meta.url);

  return JSON.parse(readFileSync(packageFile, 'utf8')).version;
}

const program = new Command('slashvibe-react')
  .description('Preview, create and build SlashVibe plugins written in React.')
  .version(packageVersion())
  .addCommand(previewCommand())
  .addCommand(initCommand())
  .addCommand(buildCommand());

try {
  await program.parseAsync();
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
