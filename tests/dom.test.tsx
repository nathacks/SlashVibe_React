import '../src/render/dom-globals';
import { beforeAll, describe, expect, test } from 'bun:test';
import jpeg from 'jpeg-js';
import { motion } from 'motion/react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { createDomRoot } from '../src/render/dom';
import { toScreen } from '../src/render/translate';
import { createHeadlessHost, DEFAULT_FONTS, initRasterForDev, renderHeadless } from '../src/tooling/dev';

const SCREEN = { width: 800, height: 480, background: '#000' };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function pixelAt(screen: ReturnType<typeof renderHeadless>, x: number, y: number) {
  const { data, width } = jpeg.decode(await screen.jpeg());
  const offset = (y * width + x) * 4;

  return { red: data[offset], green: data[offset + 1], blue: data[offset + 2] };
}

function isRed(pixel: { red: number; green: number; blue: number }) {
  return pixel.red > 200 && pixel.green < 60 && pixel.blue < 60;
}

beforeAll(async () => {
  await initRasterForDev(DEFAULT_FONTS);
});

describe('DOM runtime', () => {
  test('styles from a stylesheet class reach the frame', async () => {
    const screen = renderHeadless(
      <div style={SCREEN}>
        <style>{'.box { width: 100px; height: 100px; background-color: #ff0000; }'}</style>
        <div className="box" />
      </div>,
    );
    await sleep(10);

    expect(isRed(await pixelAt(screen, 50, 50))).toBe(true);
    expect(isRed(await pixelAt(screen, 150, 150))).toBe(false);

    screen.unmount();
  });

  test('block flow without display: flex stacks children like a browser', async () => {
    const screen = renderHeadless(
      <div style={SCREEN}>
        <div style={{ width: 100, height: 50, background: '#00ff00' }} />
        <div style={{ width: 100, height: 50, background: '#ff0000' }} />
        <p style={{ color: '#fff' }}>
          plain <b>html</b> text
        </p>
      </div>,
    );
    await sleep(10);

    expect(isRed(await pixelAt(screen, 50, 75))).toBe(true);
    expect(isRed(await pixelAt(screen, 150, 25))).toBe(false);

    screen.unmount();
  });

  test('a motion animation is drawn frame after frame until its target', async () => {
    const screen = renderHeadless(
      <div style={SCREEN}>
        <motion.div
          style={{ width: 100, height: 100, background: '#ff0000' }}
          initial={{ x: 0 }}
          animate={{ x: 300 }}
          transition={{ duration: 0.2, ease: 'linear' }}
        />
      </div>,
    );
    await sleep(10);

    expect(isRed(await pixelAt(screen, 50, 50))).toBe(true);

    await sleep(400);

    expect(isRed(await pixelAt(screen, 50, 50))).toBe(false);
    expect(isRed(await pixelAt(screen, 350, 50))).toBe(true);

    screen.unmount();
  });

  test('a reused computed style follows its style attribute and what it inherits', async () => {
    const root = createDomRoot(() => {});
    const childStyle = () => {
      const parent = toScreen(root.container) as { props: { children: { props: { style: Record<string, string> } } } };
      return parent.props.children.props.style;
    };
    const render = (color: string, width: number) => {
      root.render(
        <div style={{ ...SCREEN, display: 'flex', color }}>
          <div style={{ display: 'flex', width }}>text</div>
        </div>,
      );
    };

    render('#ff0000', 100);
    await sleep(10);
    expect(childStyle().width).toBe('100px');

    render('#0000ff', 100);
    await sleep(10);
    // The child inherits the new color: a stale cached style would keep the old one as its own.
    expect(childStyle().color).toBeUndefined();

    render('#0000ff', 200);
    await sleep(10);
    expect(childStyle().width).toBe('200px');

    root.unmount();
  });

  test('a motion opacity animation is drawn, and cancelling it does not throw', async () => {
    const fade = (
      <div style={SCREEN}>
        <motion.div
          style={{ width: 100, height: 100, background: '#ff0000' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: 'linear' }}
        />
      </div>
    );
    const finished = renderHeadless(fade);
    await sleep(400);

    expect(isRed(await pixelAt(finished, 50, 50))).toBe(true);

    finished.unmount();

    const cancelled = renderHeadless(fade);
    await sleep(20);
    cancelled.unmount();
    await sleep(50);
  });

  test('inline svg is drawn', async () => {
    const screen = renderHeadless(
      <div style={SCREEN}>
        <svg width="200" height="200" viewBox="0 0 200 200">
          <title>dot</title>
          <circle cx="100" cy="100" r="80" fill="#ff0000" />
        </svg>
      </div>,
    );
    await sleep(10);

    expect(isRed(await pixelAt(screen, 100, 100))).toBe(true);
    expect(isRed(await pixelAt(screen, 5, 5))).toBe(false);

    screen.unmount();
  });

  test('an svg positioned by its style lands where the style says', async () => {
    const screen = renderHeadless(
      <div style={{ ...SCREEN, display: 'flex', position: 'relative' }}>
        <svg width="100" height="100" viewBox="0 0 100 100" style={{ position: 'absolute', left: 400, top: 200 }}>
          <title>square</title>
          <rect width="100" height="100" fill="#ff0000" />
        </svg>
      </div>,
    );
    await sleep(10);

    expect(isRed(await pixelAt(screen, 450, 250))).toBe(true);
    expect(isRed(await pixelAt(screen, 50, 50))).toBe(false);

    screen.unmount();
  });

  test('the reconciler renderer draws the same screen without the DOM runtime', async () => {
    const element = (
      <div style={{ ...SCREEN, display: 'flex' }}>
        <div style={{ display: 'flex', width: 100, height: 100, background: '#ff0000', marginLeft: 300 }} />
      </div>
    );

    for (const renderer of ['dom', 'reconciler'] as const) {
      const screen = renderHeadless(element, createHeadlessHost(), { renderer });
      await sleep(10);

      expect(isRed(await pixelAt(screen, 350, 50))).toBe(true);
      expect(isRed(await pixelAt(screen, 50, 50))).toBe(false);

      screen.unmount();
    }
  });

  test('device keys arrive as keyboard events on the focused element', async () => {
    const received: string[] = [];

    function Focused() {
      const ref = useRef<HTMLButtonElement>(null);
      const [last, setLast] = useState('-');

      useEffect(() => ref.current?.focus(), []);

      const onKeyDown = (event: KeyboardEvent) => {
        received.push(event.key);
        setLast(event.key);
      };

      return (
        <button ref={ref} type="button" onKeyDown={onKeyDown} style={SCREEN}>
          {last}
        </button>
      );
    }

    const host = createHeadlessHost();
    const screen = renderHeadless(<Focused />, host);
    await sleep(10);

    host.keys.click('DOWN');
    host.keys.press('KEY2');
    host.keys.release('KEY2');
    host.keys.click('KEY3');
    host.keys.click('KEY1');
    await sleep(10);

    expect(received).toEqual(['ArrowDown', 'Enter', 'Escape']);
    expect(screen.text()).toContain('Escape');

    screen.unmount();
  });
});
