import { beforeAll, describe, expect, test } from 'bun:test';
import type { createBrowserHost as CreateBrowserHost } from '../src/runtime/browser';

// Bun has no DOM: the host only needs window events and document.title.
const fakeWindow = new EventTarget();
const fakeDocument = { title: '' };
const fakeStorage = new Map<string, string>();
const localStorage = {
  getItem: (key: string) => fakeStorage.get(key) ?? null,
  setItem: (key: string, value: string) => fakeStorage.set(key, value),
};
Object.assign(globalThis, { window: fakeWindow, document: fakeDocument, localStorage });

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

  test('state survives a new host, like a reload; visible and language switch and notify', () => {
    createBrowserHost().state.set('count', 4);
    const host = createBrowserHost();

    expect(host.state.get('count')).toBe(4);
    expect(host.state.get('missing')).toBeUndefined();

    let changes = 0;
    host.visible.onChange(() => {
      changes += 1;
    });
    host.visible.set(false);
    host.visible.set(false);
    host.language.set('zh-Hans');

    expect(changes).toBe(1);
    expect(host.visible.get()).toBe(false);
    expect(host.language.get()).toBe('zh-Hans');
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

describe('joystick drag', () => {
  test('clicks once at the edge, re-arms near the center, clamps the knob', async () => {
    const { dragStep } = await import('../src/runtime/controls');

    const small = dragStep(3, 0, []);
    expect(small.clicks).toEqual([]);
    expect(small.tilt).toEqual({ x: 3, y: 0 });

    const edge = dragStep(40, -5, []);
    expect(edge.clicks).toEqual(['RIGHT']);
    expect(edge.tilt.x).toBeCloseTo(13.9, 1);

    const held = dragStep(45, 0, edge.fired);
    expect(held.clicks).toEqual([]);

    const between = dragStep(10, 0, held.fired);
    expect(between.fired).toEqual(['RIGHT']);

    const center = dragStep(2, 0, between.fired);
    expect(center.fired).toEqual([]);

    expect(dragStep(0, 30, []).clicks).toEqual(['DOWN']);
    expect(dragStep(0, -30, []).clicks).toEqual(['UP']);
  });

  test('a diagonal sends both directions, sliding into it sends only the new one', async () => {
    const { dragStep } = await import('../src/runtime/controls');

    expect(dragStep(-30, -30, []).clicks).toEqual(['UP', 'LEFT']);
    expect(dragStep(30, 30, []).clicks).toEqual(['DOWN', 'RIGHT']);

    const up = dragStep(0, -30, []);
    const upLeft = dragStep(-30, -30, up.fired);
    expect(upLeft.clicks).toEqual(['LEFT']);

    expect(dragStep(-30, -30, upLeft.fired).clicks).toEqual([]);
  });
});
