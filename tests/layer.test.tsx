import { beforeAll, describe, expect, test } from 'bun:test';
import { useState } from 'react';
import { Box, KeyRouter, Text, useKeys } from '../src';
import { createHeadlessHost, initRasterForDev, renderHeadless } from '../src/tooling/dev';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('KeyRouter', () => {
  test('click, hold, push-to-talk, modal layers, binding captured at press', async () => {
    const keys = new KeyRouter();
    const log: string[] = [];
    const base = keys.register({
      KEY1: { onPress: () => log.push('stop'), onHold: () => log.push('hold'), holdMs: 30 },
      KEY3: { onDown: () => log.push('talk'), onUp: () => log.push('send') },
      LEFT: () => log.push('left'),
    });
    keys.press('KEY1');
    keys.release('KEY1');
    keys.press('KEY1');
    await sleep(50);
    keys.release('KEY1');
    keys.press('KEY3');
    keys.release('KEY3');
    keys.click('LEFT');
    expect(log).toEqual(['stop', 'hold', 'talk', 'send', 'left']);

    log.length = 0;
    const modal = keys.register({ KEY2: () => log.push('confirm') }, true);
    keys.press('KEY1');
    keys.release('KEY1');
    keys.press('KEY2');
    keys.release('KEY2');
    keys.unregister(modal);
    keys.click('LEFT');
    expect(log).toEqual(['confirm', 'left']);

    log.length = 0;
    keys.press('KEY3');
    keys.register({ KEY3: () => log.push('other') }, true);
    keys.release('KEY3');
    expect(log).toEqual(['talk', 'send']);
    keys.unregister(base);
  });
});

function Counter() {
  const [n, setN] = useState(0);
  useKeys({ KEY1: () => setN((x) => x + 1) });
  return (
    <Box style={{ width: 800, height: 480, background: '#000', color: '#fff', fontFamily: 'Geist' }}>
      <Text style={{ fontSize: 40 }}>{`count ${n}`}</Text>
    </Box>
  );
}

describe('device pipeline', () => {
  beforeAll(() => initRasterForDev());

  test('keys reach React state; a commit becomes a 480×800 baseline JPEG', async () => {
    const host = createHeadlessHost();
    const screen = renderHeadless(<Counter />, host);
    await sleep(10);
    host.keys.press('KEY1');
    host.keys.release('KEY1');
    await sleep(10);
    expect(screen.text()).toContain('count 1');

    const jpeg = await screen.jpeg({ rotated: true });
    expect(jpeg.readUInt16BE(0)).toBe(0xffd8);
    expect(jpeg.readUInt16BE(jpeg.length - 2)).toBe(0xffd9);
    const sof = jpeg.indexOf(Buffer.from([0xff, 0xc0]));
    expect(sof).toBeGreaterThan(0);
    expect(jpeg.indexOf(Buffer.from([0xff, 0xc2]))).toBe(-1);
    expect(jpeg.readUInt16BE(sof + 5)).toBe(800);
    expect(jpeg.readUInt16BE(sof + 7)).toBe(480);
    expect(jpeg[sof + 9]).toBe(3);
    expect(jpeg.length).toBeLessThan(512 * 1024);

    const upright = await screen.jpeg();
    expect(upright.readUInt16BE(upright.indexOf(Buffer.from([0xff, 0xc0])) + 5)).toBe(480);
    screen.unmount();
  });
});
