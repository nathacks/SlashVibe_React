import { useEffect, useRef, useState } from 'react';
import type { Binding, Key, KeyMap } from '../core/keys';
import { useKeys } from './hooks';

export interface KeyPress {
  key: Key;
  at: number;
  holdMs?: number;
}

// The keys under the screen; the joystick has no key bar slot to light.
const KEYS: Key[] = ['KEY1', 'KEY2', 'KEY3'];

// A click lasts less than this: the hold fill only shows once the key is clearly held.
const FILL_DELAY_MS = 250;

// The key router's own default, for a binding that does not set holdMs.
const DEFAULT_HOLD_MS = 1000;

function withFlash(binding: Binding, mark: () => void): Binding {
  if (typeof binding === 'function') {
    return { onDown: mark, onPress: binding };
  }

  return {
    ...binding,
    onDown: () => {
      mark();
      binding.onDown?.();
    },
  };
}

function withHoldFill(binding: Binding, start: (holdMs: number) => void, end: () => void): Binding {
  if (typeof binding === 'function' || !binding.onHold) {
    return binding;
  }

  const holdMs = binding.holdMs ?? DEFAULT_HOLD_MS;

  return {
    ...binding,
    onDown: () => {
      start(holdMs);
      binding.onDown?.();
    },
    onUp: () => {
      end();
      binding.onUp?.();
    },
    onHold: () => {
      end();
      binding.onHold?.();
    },
  };
}

export function usePressedKeys(map: KeyMap, options?: { modal?: boolean }): KeyPress | null {
  const [pressed, setPressed] = useState<KeyPress | null>(null);
  const fillTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(fillTimer.current), []);

  // A key press is returned so the screen can show which key the device took. A hold key also gets holdMs while it
  // is held: the time left until the hold fires, to fill its button. It goes once the key is released or the hold fires.
  const marked: KeyMap = { ...map };

  for (const key of KEYS) {
    const binding = map[key];

    if (!binding) {
      continue;
    }

    const start = (holdMs: number) => {
      clearTimeout(fillTimer.current);

      // Keeps the press time of the key down, so the press feedback does not replay when the fill starts.
      const fill = () =>
        setPressed((current) => ({ key, at: current?.at ?? Date.now(), holdMs: holdMs - FILL_DELAY_MS }));
      fillTimer.current = setTimeout(fill, FILL_DELAY_MS);
    };

    const end = () => {
      clearTimeout(fillTimer.current);
      setPressed((current) => (current ? { key: current.key, at: current.at } : null));
    };

    const filling = withHoldFill(binding, start, end);
    marked[key] = withFlash(filling, () => setPressed({ key, at: Date.now() }));
  }

  useKeys(marked, options);

  return pressed;
}
