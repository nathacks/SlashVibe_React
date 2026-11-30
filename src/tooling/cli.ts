#!/usr/bin/env bun
import { startPreview } from './preview';

// NODE_ENV=production would give the dev server React's production build: restart in development.
if (process.env.NODE_ENV === 'production') {
  const child = Bun.spawn([process.execPath, ...process.argv.slice(1)], {
    env: { ...process.env, NODE_ENV: 'development' },
    stdio: ['inherit', 'inherit', 'inherit'],
  });

  process.exit(await child.exited);
}

const [command, entry, ...flags] = process.argv.slice(2);

if (command !== 'preview' || !entry) {
  console.error('usage: slashvibe-react preview <entry.tsx> [--port 5173]');
  process.exit(1);
}

const portIndex = flags.indexOf('--port');
const port = portIndex === -1 ? undefined : Number(flags[portIndex + 1]);

await startPreview({ entry, port });
