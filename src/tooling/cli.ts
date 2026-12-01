#!/usr/bin/env bun
import { initPlugin } from './init';
import { startPreview } from './preview';

// NODE_ENV=production would give the dev server React's production build: restart in development.
if (process.env.NODE_ENV === 'production') {
  const child = Bun.spawn([process.execPath, ...process.argv.slice(1)], {
    env: { ...process.env, NODE_ENV: 'development' },
    stdio: ['inherit', 'inherit', 'inherit'],
  });

  process.exit(await child.exited);
}

const [command, target, ...flags] = process.argv.slice(2);

const USAGE = ['usage:', '  slashvibe-react preview <entry.tsx> [--port 5173]', '  slashvibe-react init <dir>'].join(
  '\n',
);

if (!target || (command !== 'preview' && command !== 'init')) {
  console.error(USAGE);
  process.exit(1);
}

if (command === 'init') {
  const files = initPlugin(target);

  console.log(`created ${target}: ${files.join(', ')}`);
  console.log(
    [
      '',
      'next:',
      `  cd ${target}`,
      '  export GITHUB_TOKEN=<a token with read:packages>',
      '  bun add react react-dom @nathacks/slashvibe-react',
      '  bun add slashvibe@file:<your SlashVibe_APP checkout>/sdk/node',
      '  bun add -d typescript @types/bun @types/react',
      '  bun run preview',
      '',
      'Change the manifest id (com.example.…) to a domain you own before you release: it can never change after.',
    ].join('\n'),
  );
  process.exit(0);
}

const portIndex = flags.indexOf('--port');
const port = portIndex === -1 ? undefined : Number(flags[portIndex + 1]);

await startPreview({ entry: target, port });
