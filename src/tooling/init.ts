import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

function pluginName(dir: string): string {
  // The name becomes part of the manifest id and the setting keys: only the characters the app accepts there.
  const name = path
    .basename(path.resolve(dir))
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!name) {
    throw new Error(`slashvibe-react: cannot make a plugin name from "${dir}"`);
  }

  return name;
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function templates(name: string): Record<string, string> {
  const packageJson = {
    name,
    private: true,
    type: 'module',
    scripts: {
      preview: 'slashvibe-react preview src/Screen.tsx',
      build: 'bun scripts/build.ts',
      package: 'bun scripts/build.ts --zip',
      test: 'bun test',
      typecheck: 'tsc',
    },
  };

  const manifest = {
    id: `com.example.${name}`,
    displayName: name,
    entry: 'main.js',
    version: '0.1.0',
  };

  const tsconfig = {
    compilerOptions: {
      target: 'ES2023',
      lib: ['ES2023', 'DOM', 'DOM.Iterable'],
      module: 'ESNext',
      moduleResolution: 'bundler',
      jsx: 'react-jsx',
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ['bun'],
    },
    include: ['src', 'scripts', 'tests'],
  };

  return {
    'package.json': json(packageJson),
    'manifest.json': json(manifest),
    'tsconfig.json': json(tsconfig),
    '.gitignore': 'node_modules\ndist\n.slashvibe-preview\n',
    // npm and Bun expand ${GITHUB_TOKEN} themselves when they read the file: it is not a template placeholder.
    // biome-ignore lint/suspicious/noTemplateCurlyInString: see above
    '.npmrc': '@nathacks:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}\n',

    'src/settings.ts': `import { defineSettings } from '@nathacks/slashvibe-react';

export const settings = defineSettings({
  '${name}.greeting': { title: 'Greeting', type: 'string', defaultValue: 'Hello' },
});
`,

    'src/Screen.tsx': `import { Box, Text, useKeys, usePersistentState, useSetting } from '@nathacks/slashvibe-react';
import { settings } from './settings';

export default function Screen() {
  const greeting = useSetting(settings, '${name}.greeting');
  const [count, setCount] = usePersistentState('count', 0);

  useKeys({
    KEY2: () => setCount((current) => current + 1),
    KEY3: { onHold: () => setCount(0) },
  });

  return (
    <Box style={{ width: 800, height: 480, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Text style={{ color: '#fff', fontSize: 48 }}>{greeting}</Text>
      <Text style={{ color: '#8a8a8a', fontSize: 28 }}>{\`ENTER: \${count}  ·  hold STOP: reset\`}</Text>
    </Box>
  );
}
`,

    'src/plugin.tsx': `import { runPlugin } from '@nathacks/slashvibe-react/node';
import Screen from './Screen';

runPlugin(() => ({ element: <Screen /> }), { fps: 15 });
`,

    'scripts/build.ts': `import { buildPlugin } from '@nathacks/slashvibe-react/build';
import { settings } from '../src/settings';

const plugins = await buildPlugin({
  name: '${name}',
  entry: 'src/plugin.tsx',
  manifest: 'manifest.json',
  settings,
  engine: 'bun',
  zip: process.argv.includes('--zip'),
});

for (const plugin of plugins) {
  console.log(\`built \${plugin.dir}\${plugin.zip ? \` and \${plugin.zip}\` : ''}\`);
}
`,

    'tests/Screen.test.tsx': `import { expect, test } from 'bun:test';
import { renderHeadless } from '@nathacks/slashvibe-react/dev';
import Screen from '../src/Screen';

test('shows the greeting', async () => {
  const screen = renderHeadless(<Screen />);
  await Bun.sleep(10);

  expect(screen.text()).toContain('Hello');

  screen.unmount();
});
`,
  };
}

export function initPlugin(dir: string): string[] {
  const root = path.resolve(dir);

  if (existsSync(root) && readdirSync(root).length > 0) {
    throw new Error(`slashvibe-react: ${root} is not empty`);
  }

  const files = templates(pluginName(dir));

  for (const [file, content] of Object.entries(files)) {
    const target = path.join(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, content);
  }

  return Object.keys(files);
}
