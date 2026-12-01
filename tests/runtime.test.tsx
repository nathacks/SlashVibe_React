import '../src/render/dom-globals';
import { afterAll, beforeAll, describe, expect, mock, test } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { useState } from 'react';
import type { SlashVibeHost } from '../src/core/host';
import { DEFAULT_FONTS, wasmPaths } from '../src/tooling/assets';

// A stand-in for the app's `slashvibe` library: records what the plugin sends, and lets the test play the app.
function createFakeLibrary() {
  const listeners = new Map<string, Set<(...values: unknown[]) => void>>();
  const sent = {
    frames: [] as Uint8Array[],
    trees: [] as unknown[],
    calls: [] as string[],
    logs: [] as string[],
    link: [] as unknown[],
  };

  const on = (name: string) => (listener: (...values: unknown[]) => void) => {
    const set = listeners.get(name) ?? new Set();
    set.add(listener);
    listeners.set(name, set);
    return { dispose: () => set.delete(listener) };
  };

  const fire = (name: string, ...values: unknown[]) => {
    for (const listener of listeners.get(name) ?? []) {
      listener(...values);
    }
  };

  const library = {
    extension: null as null | { activate(context: unknown): Promise<void>; deactivate(): Promise<void> },
    parameters: null as null | Record<string, unknown>,
    ready: false,
    capabilities: new Set<string>(),
    micOrigin: null as string | null,
    stored: new Map<string, unknown>(),

    run(extension: never) {
      library.extension = extension;
    },
    onReady: on('ready'),
    onHostError: on('hostError'),

    device: {
      start: (fps: number) => sent.calls.push(`start ${fps}`),
      render: (tree: unknown) => sent.trees.push(tree),
      stop: () => sent.calls.push('stop'),
      sendFrame: (jpeg: Uint8Array) => sent.frames.push(jpeg),
      sendSpeaker: () => {},
      get parameters() {
        return library.parameters;
      },
      onKey: on('key'),
      onKeyEvent: on('keyEvent'),
      onJoystick: on('joystick'),
      onVisible: on('visible'),
      onHidden: on('hidden'),
      onSelect: on('select'),
      onDenied: on('denied'),
      onStopped: on('stopped'),
      onFrameRejected: on('frameRejected'),
    },

    mic: {
      subscribe: (origin: string) => {
        library.micOrigin = origin;
        sent.calls.push(`mic ${origin}`);
      },
      unsubscribe: () => sent.calls.push('mic off'),
      get origin() {
        return library.micOrigin;
      },
      onSubscribed: on('micSubscribed'),
      onFrame: on('micFrame'),
      onDenied: on('micDenied'),
      onStopped: on('micStopped'),
    },

    page: { post: () => {}, onMessage: on('page') },
    sidebar: { setBadge: () => {} },
    config: { get: () => undefined, onChange: on('config') },
    env: { language: 'en', onLanguageChange: on('language'), configPath: '/config.json', dataPath: '/data' },
    link: { send: (op: string, fields: unknown) => sent.link.push({ op, fields }), onMessage: on('link') },
    log: (message: string) => sent.logs.push(message),
  };

  const context = {
    dataPath: '/data',
    state: {
      get: (key: string) => library.stored.get(key),
      set: (key: string, value: unknown) => library.stored.set(key, value),
    },
  };

  return { library, sent, fire, context };
}

const fake = createFakeLibrary();
mock.module('slashvibe', () => ({ default: fake.library, ...fake.library }));

const assetsDir = mkdtempSync(path.join(os.tmpdir(), 'slashvibe-react-runtime-'));

function writeAssets() {
  const wasm = wasmPaths();
  mkdirSync(path.join(assetsDir, 'fonts'), { recursive: true });
  cpSync(wasm.layout, path.join(assetsDir, 'layout.wasm'));
  cpSync(wasm.resvg, path.join(assetsDir, 'resvg.wasm'));

  const entries = DEFAULT_FONTS.map((font, index) => {
    const file = `${index}-${path.basename(font.path)}`;
    cpSync(font.path, path.join(assetsDir, 'fonts', file));
    return { name: font.name, weight: font.weight, file };
  });
  writeFileSync(path.join(assetsDir, 'fonts', 'fonts.json'), JSON.stringify(entries));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check() && Date.now() < deadline) {
    await sleep(5);
  }
}

const TREE = {
  type: 'stack',
  children: [
    { type: 'text', text: 'Builds' },
    { type: 'list', items: [{ title: 'one' }, { title: 'two' }] },
  ],
} as const;

let host: SlashVibeHost;
const log: string[] = [];
let showTree: (shown: boolean) => void = () => {};

beforeAll(async () => {
  writeAssets();

  const { runPlugin } = await import('../src/runtime/node');
  const { Box, DeviceView, useKeys } = await import('../src');

  function Screen() {
    const [tree, setTree] = useState(false);
    showTree = setTree;

    useKeys({
      KEY1: () => log.push('KEY1'),
      UP: () => log.push('UP'),
    });

    return (
      <Box style={{ width: 800, height: 480, background: '#000' }}>
        {tree ? <DeviceView tree={TREE as never} onSelect={(index) => log.push(`select ${index}`)} /> : null}
      </Box>
    );
  }

  runPlugin(
    (given) => {
      host = given;
      return { element: <Screen /> };
    },
    { assetsDir, fps: 30 },
  );

  await fake.library.extension!.activate(fake.context);
});

afterAll(() => rmSync(assetsDir, { recursive: true, force: true }));

describe('runPlugin with the app library', () => {
  test('asks for the screen, then draws frames at the size the session grants', async () => {
    expect(fake.sent.calls).toContain('start 30');

    fake.library.parameters = {
      width: 480,
      height: 800,
      logicalWidth: 800,
      logicalHeight: 480,
      format: 'jpeg',
      maxFrameBytes: 512 * 1024,
      fps: 30,
    };
    fake.fire('visible');
    await waitFor(() => fake.sent.frames.length > 0);

    const frame = Buffer.from(fake.sent.frames[0]);
    const header = frame.indexOf(Buffer.from([0xff, 0xc0]));
    expect(frame.readUInt16BE(header + 5)).toBe(800);
    expect(frame.readUInt16BE(header + 7)).toBe(480);
    expect(host.screen.parameters.get()?.maxFrameBytes).toBe(512 * 1024);
    expect(host.visible.get()).toBe(true);
  });

  test('a new input generation drops the keys held before it', async () => {
    fake.fire('keyEvent', { key: 1, pressed: true, sequence: 1, eventTimeMs: 0, generation: 1 });
    fake.fire('keyEvent', { key: 1, pressed: false, sequence: 1, eventTimeMs: 0, generation: 2 });
    fake.fire('keyEvent', { key: 1, pressed: true, sequence: 2, eventTimeMs: 0, generation: 2 });
    fake.fire('keyEvent', { key: 1, pressed: false, sequence: 3, eventTimeMs: 0, generation: 2 });

    expect(log).toEqual(['KEY1']);
    log.length = 0;
  });

  test('a DeviceView sends its tree, its list takes up and down, and leaving it asks for frames again', async () => {
    showTree(true);
    await waitFor(() => fake.sent.trees.length > 0);
    expect(fake.sent.trees[0]).toEqual(TREE);

    const framesBefore = fake.sent.frames.length;
    fake.fire('joystick', { direction: 'up', sequence: 4, eventTimeMs: 0, generation: 2 });
    fake.fire('joystick', { direction: 'center', sequence: 5, eventTimeMs: 0, generation: 2 });
    fake.fire('select', 1);
    expect(log).toEqual(['select 1']);

    await sleep(1100);
    expect(fake.sent.frames.length).toBe(framesBefore);

    fake.sent.calls.length = 0;
    showTree(false);
    await waitFor(() => fake.sent.calls.length >= 2);
    expect(fake.sent.calls).toEqual(['stop', 'start 30']);
  });

  test('microphone listeners share one subscription and see its status', () => {
    fake.sent.calls.length = 0;
    const frames: number[] = [];

    const first = host.listen((pcm) => frames.push(pcm.length), undefined, 'systemMic');
    const second = host.listen(() => {});
    fake.fire('micSubscribed', { sampleRate: 16000, channels: 1, encoding: 'linear16' });
    fake.fire('micFrame', Buffer.alloc(640), { sampleRate: 16000, channels: 1, encoding: 'linear16' });

    expect(frames).toEqual([640]);
    expect(host.mic.get()).toEqual({
      subscribed: true,
      origin: 'deviceMic',
      format: { sampleRate: 16000, channels: 1, encoding: 'linear16' },
    });

    first();
    expect(fake.sent.calls).not.toContain('mic off');
    second();
    expect(fake.sent.calls).toContain('mic off');
    expect(host.mic.get().subscribed).toBe(false);
  });

  test('ready, capabilities, host errors, raw input, link, paths and state pass through', () => {
    fake.library.capabilities = new Set(['display', 'view']);
    fake.fire('ready');
    expect(host.ready.get()).toBe(true);
    expect([...host.capabilities.get()]).toEqual(['display', 'view']);

    const seen: string[] = [];
    host.onHostError((error) => seen.push(error.code));
    host.input.onKey((click) => seen.push(click.key));
    host.link.onMessage((message) => seen.push(message.op));
    fake.fire('hostError', { code: 'unsupportedVersion', message: '' });
    fake.fire('key', { key: 'KEY2', action: 'click' });
    fake.fire('link', { op: 'custom' });
    expect(seen).toEqual(['unsupportedVersion', 'KEY2', 'custom']);

    host.link.send('custom', { a: 1 });
    expect(fake.sent.link).toEqual([{ op: 'custom', fields: { a: 1 } }]);

    expect(host.configPath).toBe('/config.json');
    expect(host.dataPath).toBe('/data');

    host.state.set('count', 3);
    expect(fake.library.stored.get('count')).toBe(3);
  });

  test('screen.stop releases the screen, screen.start asks for it again', () => {
    fake.sent.calls.length = 0;

    host.screen.stop();
    host.screen.start();

    expect(fake.sent.calls).toEqual(['stop', 'start 30']);
  });
});
