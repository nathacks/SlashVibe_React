import fs from 'node:fs';
import path from 'node:path';

export interface PreviewOptions {
  entry: string;
  port?: number;
  config?: Record<string, unknown>;
}

const PREVIEW_DIR = '.slashvibe-preview';

export async function startPreview(options: PreviewOptions) {
  // The dev server compiles JSX to jsxDEV, which React's production build does not have, and Bun reads NODE_ENV at startup.
  if (process.env.NODE_ENV === 'production') {
    throw new Error('slashvibe-react: the preview needs NODE_ENV=development (it is production)');
  }

  const entry = path.resolve(options.entry);

  if (!fs.existsSync(entry)) {
    throw new Error(`slashvibe-react: entry not found: ${entry}`);
  }

  // Inside the project, so Bun resolves react and this package from its node_modules.
  const directory = path.resolve(PREVIEW_DIR);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, '.gitignore'), '*\n');

  const importPath = path.relative(directory, entry).split(path.sep).join('/');
  const config = JSON.stringify(options.config ?? {});

  fs.writeFileSync(
    path.join(directory, 'main.tsx'),
    [
      `import { createBrowserHost, mountControls, mountPreview } from '@nathacks/slashvibe-react/browser';`,
      `import Screen from '${importPath}';`,
      ``,
      `const host = createBrowserHost(${config});`,
      `mountPreview(<Screen />, document.getElementById('device')!, host);`,
      `mountControls(document.getElementById('controls')!, host);`,
      ``,
    ].join('\n'),
  );

  fs.writeFileSync(
    path.join(directory, 'index.html'),
    [
      `<!doctype html>`,
      `<html lang="en">`,
      `  <head><meta charset="utf-8" /><title>preview</title></head>`,
      `  <body style="margin: 0; background: #111; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; min-height: 100vh">`,
      `    <div id="device"></div>`,
      `    <div id="controls"></div>`,
      `    <script type="module" src="./main.tsx"></script>`,
      `  </body>`,
      `</html>`,
      ``,
    ].join('\n'),
  );

  const page = (await import(path.join(directory, 'index.html'))).default;

  const server = Bun.serve({
    port: options.port ?? 5173,
    development: true,
    routes: { '/': page },
  });

  console.log(`slashvibe-react preview: ${server.url}`);

  return server;
}
