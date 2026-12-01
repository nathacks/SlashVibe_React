import '../src/render/dom-globals';
import type { ReactElement } from 'react';
import { Box, Text } from '../src';
import { createDomRoot } from '../src/render/dom';
import { toScreen } from '../src/render/translate';
import { DEFAULT_FONTS, initRasterForDev, rasterize } from '../src/tooling/dev';

const ROWS = ['api', 'web', 'db', 'cache', 'queue', 'worker', 'proxy', 'cron'];
const WARMUP_FRAMES = 5;

function Screen({ n }: { n: number }) {
  return (
    <Box
      style={{
        width: 800,
        height: 480,
        flexDirection: 'column',
        background: '#0b0b0f',
        color: '#eee',
        fontFamily: 'Geist',
        padding: 24,
      }}
    >
      <Text style={{ fontSize: 36, fontWeight: 700 }}>{`Containers ${n}`}</Text>

      {ROWS.map((name, i) => (
        <Box
          key={name}
          style={{
            justifyContent: 'space-between',
            padding: 8,
            background: i === n % 8 ? '#223' : 'transparent',
            borderRadius: 8,
          }}
        >
          <Text style={{ fontSize: 22 }}>{name}</Text>
          <Box style={{ width: (i * 25 + n) % 200, height: 12, background: '#4af', borderRadius: 6 }} />
        </Box>
      ))}
    </Box>
  );
}

async function time(label: string, frame: (i: number) => Promise<Buffer>, count = 60) {
  for (let i = 0; i < WARMUP_FRAMES; i += 1) {
    await frame(i);
  }

  const start = performance.now();
  let bytes = 0;

  for (let i = 0; i < count; i += 1) {
    const output = await frame(i);
    bytes += output.length;
  }

  const msPerFrame = (performance.now() - start) / count;
  const kbPerFrame = bytes / count / 1024;

  console.log(`${label.padEnd(20)} ${msPerFrame.toFixed(1)} ms  ${kbPerFrame.toFixed(1)} KB`);
}

const engine = typeof Bun !== 'undefined' ? `Bun ${Bun.version}` : `Node ${process.versions.node}`;
console.log(`${engine}, ${process.platform}-${process.arch}`);

for (const pipeline of ['wasm', 'native'] as const) {
  const backend = await initRasterForDev(DEFAULT_FONTS, pipeline);

  await time(`${backend} changed`, (i) => rasterize(<Screen n={i} />));
  await time(`${backend} unchanged`, () => rasterize(<Screen n={1} />));
}

let onChange: () => void = () => {};
const root = createDomRoot(() => onChange());

function renderAndWaitForDom(n: number): Promise<void> {
  return new Promise((resolve) => {
    onChange = resolve;
    root.render(<Screen n={n} />);
  });
}

function translate(): ReactElement {
  const screen = toScreen(root.container);

  if (!screen) {
    throw new Error('no root element');
  }

  return screen;
}

await time('React DOM commit', async (i) => {
  await renderAndWaitForDom(i);
  return Buffer.from('');
});

await time('DOM -> Satori tree', async () => {
  translate();
  return Buffer.from('');
});

await time('React + frame', async (i) => {
  await renderAndWaitForDom(i + 1000);
  return rasterize(translate());
});

function sdkTree(n: number) {
  return {
    type: 'stack',
    children: [
      { type: 'text', text: `Containers ${n}`, style: 'title' },
      { type: 'list', items: ROWS.map((title) => ({ title })), selected: n % 8 },
    ],
  };
}

await time('SDK ViewNode JSON', async (i) => {
  const message = { op: 'displayView', tree: sdkTree(i) };
  return Buffer.from(JSON.stringify(message));
});
