import { Window } from 'happy-dom';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { type Key, KeyRouter } from '../core/keys';

const WINDOW_KEY = Symbol.for('slashvibe-react.window');

// KEY3 is STOP (the leftmost key) and KEY2 is ENTER; VOICE (KEY1) has no keyboard equivalent.
const DOM_KEYS: Partial<Record<Key, string>> = {
  KEY3: 'Escape',
  KEY2: 'Enter',
  UP: 'ArrowUp',
  DOWN: 'ArrowDown',
  LEFT: 'ArrowLeft',
  RIGHT: 'ArrowRight',
};

// happy-dom's Web Animations are empty shells: a library that finds them hands them its animations and nothing moves.
const HIDDEN_GLOBALS = new Set(['Animation', 'KeyframeEffect']);

const FRAME_MS = 1000 / 60;

type Globals = Record<string | symbol, unknown>;

export function installDom(): Window {
  const globals = globalThis as unknown as Globals;
  const existing = globals[WINDOW_KEY] as Window | undefined;

  // Two copies of this module in one bundle must still share one document.
  if (existing) {
    return existing;
  }

  const window = new Window({ width: 800, height: 480 });
  globals[WINDOW_KEY] = window;

  installFrameClock(window, globals);
  exposeOnGlobal(window, globals);

  // motion hands opacity and colors to element.animate() when it exists: happy-dom's version rejects on cancel and kills the process.
  delete (window.Element.prototype as unknown as Globals).animate;

  return window;
}

function installFrameClock(window: Window, globals: Globals): void {
  const requestAnimationFrame = (callback: (time: number) => void) => {
    // happy-dom runs animation frames on setImmediate: motion then spins tens of thousands of times a second and
    // starves the frame pipeline. 60 Hz gives every device frame (30 to 40 fps over USB) a fresh value.
    return setTimeout(() => callback(performance.now()), FRAME_MS) as unknown as number;
  };
  const cancelAnimationFrame = (handle: number) => clearTimeout(handle);

  // Animation libraries capture requestAnimationFrame when they load: it must be in place before they are imported.
  Object.assign(window, { requestAnimationFrame, cancelAnimationFrame });
  globals.requestAnimationFrame = requestAnimationFrame;
  globals.cancelAnimationFrame = cancelAnimationFrame;
}

// Only names the runtime lacks: native timers, fetch, URL and events stay the runtime's own.
function exposeOnGlobal(window: Window, globals: Globals): void {
  globals.window = window;

  for (const name of windowPropertyNames(window)) {
    if (name in globals || HIDDEN_GLOBALS.has(name)) {
      continue;
    }

    const value = (window as unknown as Globals)[name];
    const isMethod = typeof value === 'function' && /^[a-z]/.test(name);

    // Methods need the window as `this`; classes stay unbound so `instanceof` keeps working.
    globals[name] = isMethod ? (value as (...args: unknown[]) => unknown).bind(window) : value;
  }
}

function windowPropertyNames(window: Window): Set<string> {
  const names = new Set<string>();
  let target: object | null = window;

  while (target && target !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(target)) {
      names.add(name);
    }

    target = Object.getPrototypeOf(target);
  }

  names.delete('constructor');

  return names;
}

export function createDomRoot(onChange: () => void) {
  const window = installDom();
  const document = window.document;

  const container = document.createElement('div');
  document.body.appendChild(container);

  // Animation libraries write styles straight into the DOM, behind React's back: watching it catches them too.
  const observer = new window.MutationObserver(() => onChange());
  const watchEverything = { subtree: true, childList: true, attributes: true, characterData: true };
  observer.observe(container, watchEverything);
  observer.observe(document.head, watchEverything);

  const root = createRoot(container as unknown as HTMLElement);

  return {
    container: container as unknown as Element,

    render(element: ReactNode) {
      root.render(element);
    },

    unmount() {
      observer.disconnect();
      root.unmount();
      container.remove();
    },
  };
}

export class DomKeyRouter extends KeyRouter {
  press(key: Key): boolean {
    const routed = super.press(key);

    if (routed) {
      dispatchKey(key, 'keydown');
    }

    return routed;
  }

  release(key: Key): boolean {
    const routed = super.release(key);

    if (routed) {
      dispatchKey(key, 'keyup');
    }

    return routed;
  }

  click(key: Key): boolean {
    const routed = super.click(key);

    if (routed) {
      dispatchKey(key, 'keydown');
      dispatchKey(key, 'keyup');
    }

    return routed;
  }
}

function dispatchKey(key: Key, type: 'keydown' | 'keyup'): void {
  const domKey = DOM_KEYS[key];

  if (!domKey) {
    return;
  }

  const window = installDom();
  const target = window.document.activeElement ?? window.document.body;
  const event = new window.KeyboardEvent(type, { key: domKey, code: domKey, bubbles: true, cancelable: true });

  target.dispatchEvent(event);
}
