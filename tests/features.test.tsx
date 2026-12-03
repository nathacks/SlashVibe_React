import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { useState } from 'react';
import {
  Box,
  Confirm,
  createSignal,
  DeviceView,
  defineSettings,
  FocusGroup,
  findList,
  type Key,
  type Language,
  Menu,
  moveCursor,
  OnScreenKeyboard,
  type SlashVibeHost,
  SPEAKER_RATE,
  tone,
  useFocus,
  useKeys,
  useMessages,
  useMic,
  usePersistentState,
  useSetting,
  useVisible,
  type ViewNode,
  viewProblems,
} from '../src';
import { rasterizeWithin } from '../src/render/raster';
import { manifestConfig } from '../src/tooling/build';
import { createHeadlessHost, DEFAULT_FONTS, initRasterForDev, renderHeadless } from '../src/tooling/dev';
import { initPlugin } from '../src/tooling/init';

const SCREEN = { width: 800, height: 480 };

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(check: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!check() && Date.now() < deadline) {
    await sleep(5);
  }
}

function click(host: SlashVibeHost, key: Key) {
  host.keys.press(key);
  host.keys.release(key);
}

// useKeys binds in an effect after the first commit.
async function mount(element: React.ReactElement, host: SlashVibeHost = createHeadlessHost()) {
  const screen = renderHeadless(element, host);
  await sleep(30);

  return screen;
}

describe('host services', () => {
  test('usePersistentState starts from its initial value, saves, and keeps two readers in step', async () => {
    const host = createHeadlessHost();

    function Counter({ label }: { label: string }) {
      const [count, setCount] = usePersistentState('count', 0);
      useKeys(label === 'a' ? { KEY2: () => setCount((current) => current + 1) } : {});

      return <Box>{`${label}=${count}`}</Box>;
    }

    const screen = await mount(
      <Box style={SCREEN}>
        <Counter label="a" />
        <Counter label="b" />
      </Box>,
      host,
    );
    expect(screen.text()).toContain('a=0');

    click(host, 'KEY2');
    click(host, 'KEY2');
    await waitFor(() => screen.text().includes('b=2'));

    expect(screen.text()).toContain('a=2');
    expect(host.state.get('count')).toBe(2);

    screen.unmount();
  });

  test('a re-render keeps the store subscription instead of subscribing again', async () => {
    const host = createHeadlessHost();
    const subscribe = host.state.onChange;
    let subscriptions = 0;
    host.state.onChange = (listener) => {
      subscriptions += 1;
      return subscribe(listener);
    };

    function Counter() {
      const [count, setCount] = usePersistentState('count', 0);
      useKeys({ KEY2: () => setCount((current) => current + 1) });

      return <Box>{`count=${count}`}</Box>;
    }

    const screen = await mount(<Counter />, host);
    const afterMount = subscriptions;

    click(host, 'KEY2');
    click(host, 'KEY2');
    await waitFor(() => screen.text().includes('count=2'));

    expect(subscriptions).toBe(afterMount);

    screen.unmount();
  });

  test('useVisible and useMessages follow the host', async () => {
    const visible = createSignal(true);
    const language = createSignal<Language>('en');
    const host = createHeadlessHost({}, { visible, language });

    function Probe() {
      const text = useMessages({ en: { hello: 'hello', bye: 'bye' }, 'zh-Hans': { hello: '你好' } });

      return <Box>{`${useVisible() ? 'shown' : 'hidden'} ${text.hello} ${text.bye}`}</Box>;
    }

    const screen = await mount(<Probe />, host);
    expect(screen.text()).toContain('shown hello bye');

    visible.set(false);
    language.set('zh-Hans');
    await waitFor(() => screen.text().includes('hidden'));

    // A missing translation falls back to English.
    expect(screen.text()).toContain('hidden 你好 bye');

    screen.unmount();
  });

  test('useSetting reads the config, and the declared default before the app writes it', async () => {
    const settings = defineSettings({
      'demo.mode': { title: 'Mode', type: 'choice', options: ['fast', 'slow'] },
      'demo.limit': { title: 'Limit', type: 'number', defaultValue: 5 },
    });

    function Probe() {
      return <Box>{`${useSetting(settings, 'demo.mode')} ${useSetting(settings, 'demo.limit')}`}</Box>;
    }

    const screen = await mount(<Probe />, createHeadlessHost({ 'demo.limit': 9 }));
    expect(screen.text()).toContain('fast 9');

    screen.unmount();
  });

  test('useMic reports the level of each frame and the reason it stopped', async () => {
    let send: (pcm: Uint8Array) => void = () => {};
    let fail: (reason: string) => void = () => {};
    let origin: string | undefined;

    const host = createHeadlessHost(
      {},
      {
        listen(onFrame, onUnavailable, requested) {
          send = onFrame;
          fail = onUnavailable ?? fail;
          origin = requested;
          return () => {};
        },
      },
    );

    function Probe() {
      const { level, error } = useMic({ origin: 'systemMic' });

      return <Box>{`level=${level.toFixed(2)} error=${error}`}</Box>;
    }

    const screen = await mount(<Probe />, host);
    expect(origin).toBe('systemMic');

    send(new Uint8Array(new Int16Array([16384, -16384]).buffer));
    await waitFor(() => screen.text().includes('level=0.50'));
    expect(screen.text()).toContain('error=null');

    fail('interrupted');
    await waitFor(() => screen.text().includes('error=interrupted'));
    expect(screen.text()).toContain('error=interrupted');

    screen.unmount();
  });

  test('tone: one sample per tick at the speaker rate, silent at each edge', () => {
    const pcm = tone([
      [880, 0.1],
      [0, 0.05],
    ]);
    const samples = new Int16Array(pcm.buffer);

    expect(samples.length).toBe(Math.round(0.15 * SPEAKER_RATE));
    expect(samples[0]).toBe(0);
    expect(Math.max(...samples)).toBeGreaterThan(10000);
    expect(samples.at(-1)).toBe(0);
  });
});

describe('components', () => {
  const items = ['one', 'two', 'three'].map((label) => ({ key: label, label }));

  test('Menu moves with the joystick and picks with ENTER; an inactive menu takes no key', async () => {
    const host = createHeadlessHost();
    const picked: string[] = [];

    function Probe() {
      const [active, setActive] = useState(true);
      useKeys({ KEY1: () => setActive(!active) });

      return (
        <Box style={SCREEN}>
          <Menu items={items} active={active} onSelect={(item) => picked.push(item.label)} />
        </Box>
      );
    }

    const screen = await mount(<Probe />, host);

    click(host, 'DOWN');
    await sleep(20);
    click(host, 'KEY2');
    expect(picked).toEqual(['two']);

    click(host, 'KEY1');
    await sleep(20);
    click(host, 'KEY2');
    expect(picked).toEqual(['two']);

    screen.unmount();
  });

  test('Confirm is modal: its keys answer, the screen under it gets none', async () => {
    const host = createHeadlessHost();
    const log: string[] = [];

    function Probe() {
      const [open, setOpen] = useState(false);
      useKeys({
        KEY1: () => {
          log.push('open');
          setOpen(true);
        },
        KEY2: () => log.push('screen'),
      });

      return (
        <Box style={SCREEN}>
          {open ? (
            <Confirm
              title="Delete?"
              onConfirm={() => {
                log.push('confirm');
                setOpen(false);
              }}
              onCancel={() => log.push('cancel')}
            />
          ) : null}
        </Box>
      );
    }

    const screen = await mount(<Probe />, host);

    click(host, 'KEY1');
    await waitFor(() => screen.text().includes('Delete?'));
    await sleep(20);

    click(host, 'KEY1');
    click(host, 'KEY2');
    await waitFor(() => !screen.text().includes('Delete?'));
    await sleep(20);
    click(host, 'KEY2');

    expect(log).toEqual(['open', 'confirm', 'screen']);

    screen.unmount();
  });

  test('FocusGroup walks its parts in render order and stops at the ends', async () => {
    const host = createHeadlessHost();

    function Part({ id }: { id: string }) {
      const { focused } = useFocus(id);

      return <Box>{focused ? `[${id}]` : id}</Box>;
    }

    const screen = await mount(
      <Box style={SCREEN}>
        <FocusGroup>
          <Part id="left" />
          <Part id="right" />
        </FocusGroup>
      </Box>,
      host,
    );
    expect(screen.text()).toContain('[left]');

    click(host, 'RIGHT');
    await waitFor(() => screen.text().includes('[right]'));
    click(host, 'RIGHT');
    await sleep(20);

    expect(screen.text()).toContain('[right]');
    expect(screen.text()).not.toContain('[left]');

    screen.unmount();
  });

  test('moveCursor keeps the column in a row and lands under the middle of a wider cell', () => {
    expect(moveCursor({ row: 1, column: 0 }, 0, -1)).toEqual({ row: 1, column: 0 });
    expect(moveCursor({ row: 3, column: 9 }, 1, 0)).toEqual({ row: 4, column: 3 });
    expect(moveCursor({ row: 4, column: 1 }, -1, 0)).toEqual({ row: 3, column: 3 });
    expect(moveCursor({ row: 0, column: 4 }, -1, 0)).toEqual({ row: 0, column: 4 });
  });

  test('OnScreenKeyboard types, shifts, erases with STOP and submits with OK', async () => {
    const host = createHeadlessHost();
    let submitted: string | null = null;

    const screen = await mount(<OnScreenKeyboard onSubmit={(text) => (submitted = text)} />, host);

    // Starts on "q": type q, then w.
    click(host, 'KEY2');
    click(host, 'RIGHT');
    await sleep(20);
    click(host, 'KEY2');
    await sleep(20);
    click(host, 'KEY3');
    await sleep(20);

    // Down to the action row, onto "shift", then back up to "w" in capitals.
    for (const key of ['DOWN', 'DOWN', 'DOWN', 'LEFT', 'LEFT', 'LEFT'] as Key[]) {
      click(host, key);
      await sleep(10);
    }
    click(host, 'KEY2');
    await sleep(20);
    for (const key of ['UP', 'UP', 'UP'] as Key[]) {
      click(host, key);
      await sleep(10);
    }
    click(host, 'KEY2');
    await sleep(20);

    for (const key of ['DOWN', 'DOWN', 'DOWN', 'RIGHT', 'RIGHT', 'RIGHT'] as Key[]) {
      click(host, key);
      await sleep(10);
    }
    click(host, 'KEY2');

    expect(submitted as string | null).toBe('qW');

    screen.unmount();
  });
});

// Many colors that change from cell to cell: a frame JPEG cannot compress well.
const CELLS = Array.from({ length: 400 }, (_, index) => ({ id: `cell-${index}`, hue: index * 37 }));

describe('frames', () => {
  beforeAll(async () => {
    await initRasterForDev(DEFAULT_FONTS);
  });

  test('rasterizeWithin keeps the quality when the frame fits, lowers it when it does not', async () => {
    const busy = (
      <div style={{ display: 'flex', flexWrap: 'wrap', width: 800, height: 480, background: '#000' }}>
        {CELLS.map((cell) => (
          <div key={cell.id} style={{ width: 40, height: 24, background: `hsl(${cell.hue}, 80%, 50%)` }} />
        ))}
      </div>
    );

    const roomy = await rasterizeWithin(busy, { maxBytes: Number.POSITIVE_INFINITY });
    expect(roomy.quality).toBe(80);

    const tight = await rasterizeWithin(busy, { maxBytes: roomy.jpeg.length - 1 });
    expect(tight.quality).toBeLessThan(80);
    expect(tight.jpeg.length).toBeLessThan(roomy.jpeg.length);
  });
});

describe('tooling', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'slashvibe-react-init-'));

  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test('manifestConfig writes the app format and rejects what the app would reject', () => {
    const config = manifestConfig(
      defineSettings({ 'demo.sort': { title: 'Sort', type: 'choice', options: ['new', 'old'], defaultValue: 'new' } }),
    );
    expect(config).toEqual([
      { key: 'demo.sort', title: 'Sort', type: 'choice', options: ['new', 'old'], defaultValue: 'new' },
    ]);

    expect(() => manifestConfig({ 'bad/key': { title: 'x', type: 'string' } })).toThrow('setting key');
    expect(() => manifestConfig({ k: { title: 'x', type: 'choice', options: [] } })).toThrow('without options');
    expect(() => manifestConfig({ k: { title: 'x', type: 'choice', options: ['a'], defaultValue: 'b' } })).toThrow(
      'not one of its options',
    );
  });

  test('initPlugin writes a project, names it after the folder, and refuses a folder in use', () => {
    const target = path.join(dir, 'My Plugin');
    const files = initPlugin(target);

    expect(files).toContain('src/Screen.tsx');

    const manifest = JSON.parse(readFileSync(path.join(target, 'manifest.json'), 'utf8'));
    expect(manifest.id).toBe('com.example.my-plugin');
    expect(readFileSync(path.join(target, 'src/settings.ts'), 'utf8')).toContain("'my-plugin.greeting'");

    const owned = path.join(dir, 'owned');
    initPlugin(owned, { id: 'com.acme.owned' });
    expect(JSON.parse(readFileSync(path.join(owned, 'manifest.json'), 'utf8')).id).toBe('com.acme.owned');

    writeFileSync(path.join(dir, 'used.txt'), '');
    expect(() => initPlugin(dir)).toThrow('not empty');
  });
});

describe('component tree in the preview and in tests', () => {
  const tree = (selected?: number): ViewNode => ({
    type: 'stack',
    children: [{ type: 'list', selected, items: [{ title: 'a' }, { title: 'b' }, { title: 'c' }] }],
  });

  const selectedOf = (host: ReturnType<typeof createHeadlessHost>) => findList(host.view.tree.get())?.node.selected;

  test('the joystick moves the list like the device: onSelect, no key for the screen, plugin value wins', async () => {
    const host = createHeadlessHost();
    const log: string[] = [];

    function Probe() {
      const [shown, setShown] = useState(true);
      const [selected, setSelected] = useState<number | undefined>(undefined);

      useKeys({
        UP: () => log.push('UP'),
        LEFT: () => log.push('LEFT'),
        KEY1: () => setShown(!shown),
        KEY2: () => setSelected(0),
      });

      return (
        <Box style={SCREEN}>
          {shown ? <DeviceView tree={tree(selected)} onSelect={(index) => log.push(`select ${index}`)} /> : null}
        </Box>
      );
    }

    const screen = await mount(<Probe />, host);
    expect(selectedOf(host)).toBe(0);

    click(host, 'DOWN');
    click(host, 'DOWN');
    click(host, 'DOWN');
    click(host, 'LEFT');
    expect(log).toEqual(['select 1', 'select 2', 'LEFT']);
    expect(selectedOf(host)).toBe(2);

    // The plugin sets its own row: it wins over the joystick's.
    click(host, 'KEY2');
    await waitFor(() => selectedOf(host) === 0);
    expect(selectedOf(host)).toBe(0);

    // Without the tree, up reaches the screen again.
    click(host, 'KEY1');
    await waitFor(() => host.view.tree.get() === null);
    click(host, 'UP');
    expect(log.at(-1)).toBe('UP');

    screen.unmount();
  });

  test('a tree the app would reject is reported', () => {
    const items = Array.from({ length: 51 }, () => ({ title: 'x' }));

    expect(viewProblems({ type: 'list', items })).toEqual(['a list has 51 items (at most 50)']);
    expect(viewProblems({ type: 'image', path: '../secret.png' })).toEqual([
      'the image "../secret.png" leaves the plugin directory',
    ]);
    expect(viewProblems({ type: 'text', text: 'ok' })).toEqual([]);
  });

  test('raw input events are rebuilt from the keys, with clicks like the app library', () => {
    const host = createHeadlessHost();
    const seen: string[] = [];

    host.input.onKeyEvent((event) => seen.push(`key ${event.key} ${event.pressed}`));
    host.input.onJoystick((event) => seen.push(`stick ${event.direction}`));
    host.input.onKey((event) => seen.push(`click ${event.key}`));

    host.keys.press('KEY2');
    host.keys.release('KEY2');
    host.keys.press('LEFT');
    host.keys.release('LEFT');

    expect(seen).toEqual(['key 2 true', 'key 2 false', 'click KEY2', 'stick left', 'click LEFT', 'stick center']);
  });

  test('screen.stop hides the screen, screen.start shows it again', () => {
    const host = createHeadlessHost();

    host.screen.stop();
    expect(host.visible.get()).toBe(false);
    expect(host.screen.parameters.get()).toBeNull();

    host.screen.start();
    expect(host.visible.get()).toBe(true);
    expect(host.screen.parameters.get()?.logicalWidth).toBe(800);
  });
});
