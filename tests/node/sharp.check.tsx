// Run with `bun run test:node`: the sharp pipeline only exists on Node.
import assert from 'node:assert/strict';
import jpeg from 'jpeg-js';
import { Box } from '../../src';
import { DEFAULT_FONTS, initRasterForDev, renderHeadless } from '../../src/tooling/dev';

const BASELINE_FRAME = Buffer.from([0xff, 0xc0]);

const backend = await initRasterForDev(DEFAULT_FONTS);
assert.equal(backend, 'sharp');

const screen = renderHeadless(
  <Box style={{ width: 800, height: 480, background: '#000' }}>
    <Box style={{ width: 100, height: 100, background: '#f00' }} />
  </Box>,
);
await new Promise((resolve) => setTimeout(resolve, 10));

const frame = await screen.jpeg({ rotated: true });
const { data, width, height } = jpeg.decode(frame);

const isRed = (x: number, y: number) => {
  const pixel = (y * width + x) * 4;
  return data[pixel] > 200 && data[pixel + 1] < 60;
};

assert.ok(frame.indexOf(BASELINE_FRAME) > 0, 'baseline JPEG');
assert.equal(width, 480);
assert.equal(height, 800);
assert.ok(isRed(50, 750), 'logical top-left lands at physical bottom-left');
assert.ok(!isRed(50, 50));
assert.equal(await screen.jpeg({ rotated: true }), frame, 'an unchanged screen reuses its JPEG');

screen.unmount();
console.log('sharp pipeline: ok');
