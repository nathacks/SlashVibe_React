export type Key = 'KEY1' | 'KEY2' | 'KEY3' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type Binding =
  | (() => void)
  | {
      onPress?: () => void;
      onHold?: () => void;
      holdMs?: number;
      onDown?: () => void;
      onUp?: () => void;
      repeat?: boolean;
    };

export type KeyMap = Partial<Record<Key, Binding>>;

interface Layer {
  id: number;
  map: KeyMap;
  modal: boolean;
}

interface PressedKey {
  binding: Binding;
  layerId: number;
  holdTimer?: ReturnType<typeof setTimeout>;
  holdFired: boolean;
}

const DEFAULT_HOLD_MS = 1000;
const REPEAT_DELAY_MS = 400;
const REPEAT_EVERY_MS = 100;
const ARROWS: Key[] = ['UP', 'DOWN', 'LEFT', 'RIGHT'];

export type KeyInterceptor = (key: Key, pressed: boolean) => boolean;

export class KeyRouter {
  // Set by the host: a key it takes (the joystick moving a native list) reaches no layer.
  intercept: KeyInterceptor | null = null;

  private stick: Key | null = null;
  private layers: Layer[] = [];
  private nextId = 1;
  private pressed = new Map<Key, PressedKey>();
  private observers = new Set<(key: Key, pressed: boolean) => void>();

  onInput(listener: (key: Key, pressed: boolean) => void): () => void {
    this.observers.add(listener);

    return () => this.observers.delete(listener);
  }

  register(map: KeyMap, modal = false): number {
    const id = this.nextId;
    this.nextId += 1;

    this.layers.push({ id, map, modal });

    return id;
  }

  update(id: number, map: KeyMap): void {
    const layer = this.layers.find((candidate) => candidate.id === id);

    if (layer) {
      layer.map = map;
    }
  }

  unregister(id: number): void {
    this.layers = this.layers.filter((layer) => layer.id !== id);
  }

  press(key: Key): boolean {
    if (!this.admit(key, true)) {
      return false;
    }

    this.cancel(key);

    const found = this.findLayer(key);
    if (!found) {
      return true;
    }

    // Keep the binding found now: release() calls this one even if the layers change before it.
    const binding = found.map[key]!;
    const pressed: PressedKey = { binding, layerId: found.id, holdFired: false };
    this.pressed.set(key, pressed);

    if (typeof binding === 'function') {
      // The joystick moves on the push, like a click; a key waits for its release.
      if (ARROWS.includes(key)) {
        pressed.holdFired = true;
        binding();
      }
      return true;
    }

    binding.onDown?.();

    if (binding.repeat) {
      this.startRepeat(key, pressed, binding);
      return true;
    }

    if (binding.onHold) {
      const holdMs = binding.holdMs ?? DEFAULT_HOLD_MS;

      pressed.holdTimer = setTimeout(() => {
        pressed.holdFired = true;
        binding.onHold?.();
      }, holdMs);
    }

    return true;
  }

  release(key: Key): boolean {
    // A key taken by the host between its press and its release must not stay held, nor fire.
    if (!this.admit(key, false)) {
      this.cancel(key);
      return false;
    }

    const pressed = this.pressed.get(key);
    if (!pressed) {
      return true;
    }

    this.pressed.delete(key);
    clearTimeout(pressed.holdTimer);

    const { binding } = pressed;

    if (typeof binding === 'function') {
      if (!pressed.holdFired) {
        binding();
      }
      return true;
    }

    binding.onUp?.();

    if (!pressed.holdFired) {
      binding.onPress?.();
    }

    return true;
  }

  get joystick(): Key | null {
    return this.stick;
  }

  // The device's joystick reports one direction at a time, never a diagonal: a new one replaces the held one.
  moveJoystick(direction: Key | null): void {
    if (direction === this.stick) {
      return;
    }

    const previous = this.stick;
    this.stick = direction;

    if (previous) {
      this.release(previous);
    }

    if (direction) {
      this.press(direction);
    }
  }

  click(key: Key): boolean {
    if (this.intercept?.(key, true)) {
      return false;
    }

    const binding = this.findBinding(key);
    if (!binding) {
      return true;
    }

    if (typeof binding === 'function') {
      binding();
    } else {
      binding.onPress?.();
    }

    return true;
  }

  private admit(key: Key, pressed: boolean): boolean {
    for (const observer of this.observers) {
      observer(key, pressed);
    }

    return !this.intercept?.(key, pressed);
  }

  reset(): void {
    for (const pressed of this.pressed.values()) {
      clearTimeout(pressed.holdTimer);
    }

    this.pressed.clear();
    this.stick = null;
  }

  private findBinding(key: Key): Binding | null {
    return this.findLayer(key)?.map[key] ?? null;
  }

  private findLayer(key: Key): Layer | null {
    for (let i = this.layers.length - 1; i >= 0; i -= 1) {
      const layer = this.layers[i];

      if (layer.map[key]) {
        return layer;
      }

      if (layer.modal) {
        return null;
      }
    }

    return null;
  }

  private startRepeat(key: Key, pressed: PressedKey, binding: Exclude<Binding, () => void>): void {
    // Fires on the push, then again while held, like a key repeat; the release adds nothing.
    pressed.holdFired = true;
    binding.onPress?.();

    const tick = (delayMs: number) => {
      pressed.holdTimer = setTimeout(() => {
        // The latest handlers of the same layer: a screen re-renders between repeats and its closures change.
        const current = this.layers.find((layer) => layer.id === pressed.layerId)?.map[key];
        if (!current || typeof current === 'function' || !current.repeat) {
          return;
        }

        current.onPress?.();
        tick(REPEAT_EVERY_MS);
      }, delayMs);
    };

    tick(REPEAT_DELAY_MS);
  }

  private cancel(key: Key): void {
    const pressed = this.pressed.get(key);

    if (pressed) {
      clearTimeout(pressed.holdTimer);
    }

    this.pressed.delete(key);
  }
}
