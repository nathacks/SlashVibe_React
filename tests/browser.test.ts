import { beforeAll, describe, expect, test } from 'bun:test';
import type { createBrowserHost as CreateBrowserHost } from '../src/runtime/browser';

// Bun has no DOM: the host only needs window events and document.title.
const fakeWindow = new EventTarget();
const fakeDocument = { title: '' };
Object.assign(globalThis, { window: fakeWindow, document: fakeDocument });

let createBrowserHost: typeof CreateBrowserHost;

beforeAll(async () => {
  ({ createBrowserHost } = await import('../src/runtime/browser'));
});

function sendKey(type: 'keydown' | 'keyup', code: string, repeat = false) {
  const event = Object.assign(new Event(type, { cancelable: true }), { code, repeat });
  fakeWindow.dispatchEvent(event);

  return event;
}

describe('createBrowserHost', () => {
  test('keyboard: 1-3 press and release, arrows click, repeats and other keys ignored', () => {
    const host = createBrowserHost();
    const log: string[] = [];

    host.keys.register({
      KEY1: { onDown: () => log.push('down'), onUp: () => log.push('up') },
      UP: () => log.push('up-click'),
    });

    const handled = sendKey('keydown', 'Digit1');
    sendKey('keydown', 'Digit1', true);
    sendKey('keyup', 'Digit1');
    sendKey('keydown', 'ArrowUp');
    sendKey('keyup', 'ArrowUp');
    const ignored = sendKey('keydown', 'KeyA');

    expect(log).toEqual(['down', 'up', 'up-click']);
    expect(handled.defaultPrevented).toBe(true);
    expect(ignored.defaultPrevented).toBe(false);
  });

  test('config: get, and onChange unsubscribe', () => {
    const host = createBrowserHost({ 'my.setting': 3 });

    expect(host.config.get('my.setting')).toBe(3);
    expect(host.config.get('missing')).toBeUndefined();

    const stop = host.config.onChange(() => {});
    expect(typeof stop).toBe('function');
    stop();
  });

  test('setBadge puts the text in the tab title', () => {
    const host = createBrowserHost();

    host.setBadge('3');
    expect(fakeDocument.title).toBe('(3) preview');

    host.setBadge('');
    expect(fakeDocument.title).toBe('preview');
  });

  test('page.onMessage unsubscribes', () => {
    const host = createBrowserHost();
    const stop = host.page.onMessage(() => {});

    expect(typeof stop).toBe('function');
    stop();
  });
});

describe('joystick tilt', () => {
  test('straight, diagonal at the same distance, opposite arrows cancel', async () => {
    const { tiltFor } = await import('../src/runtime/controls');

    expect(tiltFor([])).toEqual({ x: 0, y: 0 });
    expect(tiltFor(['ArrowUp'])).toEqual({ x: 0, y: -14 });

    const diagonal = tiltFor(['ArrowUp', 'ArrowRight']);
    expect(diagonal.x).toBeCloseTo(9.9, 1);
    expect(diagonal.y).toBeCloseTo(-9.9, 1);

    expect(tiltFor(['ArrowLeft', 'ArrowRight'])).toEqual({ x: 0, y: 0 });
  });
});
