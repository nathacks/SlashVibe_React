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

describe('joystick', () => {
  test('the knob tilts the full travel toward the held direction', async () => {
    const { tiltFor } = await import('../src/runtime/controls');

    expect(tiltFor(null)).toEqual({ x: 0, y: 0 });
    expect(tiltFor('UP').y).toBeCloseTo(-14, 5);
    expect(tiltFor('RIGHT').x).toBeCloseTo(14, 5);
  });

  test('a drag holds one direction like the device, never a diagonal', async () => {
    const { joystickAt } = await import('../src/runtime/controls');

    expect(joystickAt(3, 0, null)).toBeNull();
    expect(joystickAt(40, -5, null)).toBe('RIGHT');
    expect(joystickAt(0, -30, null)).toBe('UP');
    expect(joystickAt(-30, 2, null)).toBe('LEFT');
    expect(joystickAt(2, 30, null)).toBe('DOWN');

    // Between half and full travel keeps what is held; near the center re-centers.
    expect(joystickAt(10, 0, 'RIGHT')).toBe('RIGHT');
    expect(joystickAt(10, 0, null)).toBeNull();
    expect(joystickAt(2, 0, 'RIGHT')).toBeNull();
  });

  test('the direction sticks 15° past the sector border, so a 45° push does not flicker', async () => {
    const { joystickAt } = await import('../src/runtime/controls');
    const at = (degrees: number) => [
      Math.cos((degrees * Math.PI) / 180) * 30,
      Math.sin((degrees * Math.PI) / 180) * 30,
    ];

    const [x45, y45] = at(-45);
    expect(joystickAt(x45, y45, 'UP')).toBe('UP');
    expect(joystickAt(x45, y45, 'RIGHT')).toBe('RIGHT');

    const [x55, y55] = at(-55);
    expect(joystickAt(x55, y55, 'RIGHT')).toBe('RIGHT');

    const [x65, y65] = at(-65);
    expect(joystickAt(x65, y65, 'RIGHT')).toBe('UP');

    // A fast spin skips sectors between two pointer moves: it lands on the nearest one.
    const [x180, y180] = at(180);
    expect(joystickAt(x180, y180, 'RIGHT')).toBe('LEFT');
  });

  test('moveJoystick holds one arrow and reports a slide without passing through center', async () => {
    const host = createBrowserHost();
    const seen: string[] = [];
    host.input.onJoystick((event) => seen.push(event.direction ?? ''));

    host.keys.moveJoystick('UP');
    host.keys.moveJoystick('RIGHT');
    host.keys.moveJoystick('RIGHT');
    host.keys.moveJoystick(null);

    expect(seen).toEqual(['up', 'right', 'center']);
    expect(host.keys.joystick).toBeNull();
  });
});
