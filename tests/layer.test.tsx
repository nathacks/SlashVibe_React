import { beforeAll, describe, expect, test } from 'bun:test';
import jpeg from 'jpeg-js';
import { useState } from 'react';
import { Box, KEY_GLYPHS, KeyRouter, Text, useKeys, usePressedKeys, useTween, useWindowedList, windowed } from '../src';
import { createHeadlessHost, DEFAULT_FONTS, initRasterForDev, renderHeadless } from '../src/tooling/dev';

const JPEG_START = 0xffd8;
const JPEG_END = 0xffd9;
const BASELINE_FRAME = Buffer.from([0xff, 0xc0]);
const PROGRESSIVE_FRAME = Buffer.from([0xff, 0xc2]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check() && Date.now() < deadline) {
    await sleep(5);
  }
}

function jpegSize(image: Buffer) {
  const header = image.indexOf(BASELINE_FRAME);

  return {
    header,
    height: image.readUInt16BE(header + 5),
    width: image.readUInt16BE(header + 7),
    components: image[header + 9],
  };
}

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

  test('the joystick is held: moves on the push, hold and repeat work on every key', async () => {
    const keys = new KeyRouter();
    const log: string[] = [];
    let step = 1;

    const layer = keys.register({
      LEFT: () => log.push('left'),
      RIGHT: { onPress: () => log.push('right'), onHold: () => log.push('right held'), holdMs: 30 },
      DOWN: { onPress: () => log.push(`down ${step}`), repeat: true },
    });

    keys.press('LEFT');
    expect(log).toEqual(['left']);
    keys.release('LEFT');
    expect(log).toEqual(['left']);

    keys.press('RIGHT');
    await sleep(50);
    keys.release('RIGHT');
    expect(log).toEqual(['left', 'right held']);

    log.length = 0;
    keys.press('DOWN');
    expect(log).toEqual(['down 1']);

    // A re-render between repeats: the repeat calls the new handler.
    step = 2;
    keys.update(layer, {
      LEFT: () => log.push('left'),
      DOWN: { onPress: () => log.push(`down ${step}`), repeat: true },
    });
    await sleep(560);
    keys.release('DOWN');

    const count = log.length;
    expect(count).toBeGreaterThanOrEqual(2);
    expect(log.slice(1).every((entry) => entry === 'down 2')).toBe(true);

    await sleep(150);
    expect(log.length).toBe(count);

    keys.unregister(layer);
  });
});

function Counter() {
  const [count, setCount] = useState(0);

  useKeys({ KEY1: () => setCount((value) => value + 1) });

  return (
    <Box style={{ width: 800, height: 480, background: '#000', color: '#fff', fontFamily: 'Geist' }}>
      <Text style={{ fontSize: 40 }}>{`count ${count}`}</Text>
    </Box>
  );
}

describe.each([
  ['native', 'bun-image'],
  ['wasm', 'wasm'],
] as const)('device pipeline (%s)', (pipeline, backend) => {
  beforeAll(async () => {
    expect(await initRasterForDev(DEFAULT_FONTS, pipeline)).toBe(backend);
  });

  test('keys reach React state; a commit becomes a 480×800 baseline JPEG', async () => {
    const host = createHeadlessHost();
    const screen = renderHeadless(<Counter />, host);

    // useKeys binds in an effect after the first commit: a cold CI runner needs more than a fixed 10 ms.
    await waitFor(() => screen.text().includes('count 0'));
    await sleep(50);

    host.keys.press('KEY1');
    host.keys.release('KEY1');
    await waitFor(() => screen.text().includes('count 1'));

    expect(screen.text()).toContain('count 1');

    const rotated = await screen.jpeg({ rotated: true });
    const size = jpegSize(rotated);

    expect(rotated.readUInt16BE(0)).toBe(JPEG_START);
    expect(rotated.readUInt16BE(rotated.length - 2)).toBe(JPEG_END);
    expect(size.header).toBeGreaterThan(0);
    expect(rotated.indexOf(PROGRESSIVE_FRAME)).toBe(-1);
    expect(size.height).toBe(800);
    expect(size.width).toBe(480);
    expect(size.components).toBe(3);
    expect(rotated.length).toBeLessThan(512 * 1024);

    const upright = await screen.jpeg();
    expect(jpegSize(upright).height).toBe(480);

    screen.unmount();
  });

  test('rotation puts logical top-left at physical bottom-left; an unchanged screen reuses its JPEG', async () => {
    const screen = renderHeadless(
      <Box style={{ width: 800, height: 480, background: '#000' }}>
        <Box style={{ width: 100, height: 100, background: '#f00' }} />
      </Box>,
    );
    await sleep(10);

    const first = await screen.jpeg({ rotated: true });
    const { data, width } = jpeg.decode(first);

    const isRed = (x: number, y: number) => {
      const pixel = (y * width + x) * 4;
      return data[pixel] > 200 && data[pixel + 1] < 60;
    };

    expect(isRed(50, 750)).toBe(true);
    expect(isRed(50, 50)).toBe(false);

    const second = await screen.jpeg({ rotated: true });
    expect(second).toBe(first);

    screen.unmount();
  });
});

describe('device hooks', () => {
  test('a press is reported; the hold fill waits past a click, then fills for the rest of the hold', async () => {
    const host = createHeadlessHost();

    function Probe() {
      const pressed = usePressedKeys({ KEY3: { onPress: () => {}, onHold: () => {}, holdMs: 1200 }, KEY2: () => {} });

      return (
        <Box style={{ width: 800, height: 480 }}>{`${pressed?.key ?? 'none'}:${pressed?.holdMs ?? 'no-fill'}`}</Box>
      );
    }

    const screen = renderHeadless(<Probe />, host);
    await sleep(20);

    host.keys.press('KEY2');
    host.keys.release('KEY2');
    await waitFor(() => screen.text().includes('KEY2:no-fill'));
    expect(screen.text()).toContain('KEY2:no-fill');

    host.keys.press('KEY3');
    await sleep(100);
    host.keys.release('KEY3');
    await sleep(300);
    expect(screen.text()).toContain('KEY3:no-fill');

    host.keys.press('KEY3');
    await sleep(400);
    expect(screen.text()).toContain('KEY3:950');

    host.keys.release('KEY3');
    await waitFor(() => screen.text().includes('KEY3:no-fill'));
    expect(screen.text()).toContain('KEY3:no-fill');

    screen.unmount();
  });

  test('useTween eases to its target and settles on it exactly', async () => {
    const values: number[] = [];

    function Probe() {
      const value = useTween(1, 100, 0);
      values.push(value);

      return <Box style={{ width: 800, height: 480 }}>{value.toFixed(3)}</Box>;
    }

    const screen = renderHeadless(<Probe />);
    await waitFor(() => values.at(-1) === 1, 1000);

    expect(values.at(-1)).toBe(1);
    expect(values.some((value) => value > 0 && value < 1)).toBe(true);

    screen.unmount();
  });

  test('every key under the screen has its glyph', () => {
    expect(Object.keys(KEY_GLYPHS).sort()).toEqual(['enter', 'stop', 'voice']);
  });
});

describe('windowed lists', () => {
  const rows = Array.from({ length: 10 }, (_, index) => ({ key: String(index) }));

  test('windowed keeps the selection visible', () => {
    expect(windowed(rows, '7', 5)).toEqual({ rows: rows.slice(3, 8), selected: 4, start: 3 });
    expect(windowed(rows, '1', 5).selected).toBe(1);
    expect(windowed(rows.slice(0, 3), 'x', 5).selected).toBe(0);
  });

  test('windowed scrolls back only once the selection leaves the window', () => {
    expect(windowed(rows, '6', 5, 3).start).toBe(3);
    expect(windowed(rows, '3', 5, 3).start).toBe(3);
    expect(windowed(rows, '2', 5, 3).start).toBe(2);
    expect(windowed(rows, '8', 5, 3).start).toBe(4);
  });

  test('useWindowedList moves the selection, scrolls the window and stops at the last row', async () => {
    let list: ReturnType<typeof useWindowedList<{ key: string }>> | null = null;

    function Probe({ items }: { items: { key: string }[] }) {
      list = useWindowedList(items, 5);

      return <Box style={{ width: 800, height: 480 }}>{String(list.index)}</Box>;
    }

    const host = createHeadlessHost();
    const screen = renderHeadless(<Probe items={rows} />, host);
    await sleep(10);

    list!.select(7);
    await waitFor(() => list?.index === 7);
    expect(list!.start).toBe(3);

    list!.select(99);
    await waitFor(() => list?.index === 9);
    expect(list!.index).toBe(9);

    screen.unmount();
  });
});
