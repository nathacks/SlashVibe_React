export type Key = 'KEY1' | 'KEY2' | 'KEY3' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export type Binding =
  | (() => void)
  | {
      onPress?: () => void;
      onHold?: () => void;
      holdMs?: number;
      onDown?: () => void;
      onUp?: () => void;
    };

export type KeyMap = Partial<Record<Key, Binding>>;

interface Layer {
  id: number;
  map: KeyMap;
  modal: boolean;
}

interface PressedKey {
  binding: Binding;
  holdTimer?: ReturnType<typeof setTimeout>;
  holdFired: boolean;
}

const DEFAULT_HOLD_MS = 1000;

export class KeyRouter {
  private layers: Layer[] = [];
  private nextId = 1;
  private pressed = new Map<Key, PressedKey>();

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

  press(key: Key): void {
    this.cancel(key);

    const binding = this.findBinding(key);
    if (!binding) {
      return;
    }

    // Keep the binding found now: release() calls this one even if the layers change before it.
    const pressed: PressedKey = { binding, holdFired: false };
    this.pressed.set(key, pressed);

    if (typeof binding === 'function') {
      return;
    }

    binding.onDown?.();

    if (binding.onHold) {
      const holdMs = binding.holdMs ?? DEFAULT_HOLD_MS;

      pressed.holdTimer = setTimeout(() => {
        pressed.holdFired = true;
        binding.onHold?.();
      }, holdMs);
    }
  }

  release(key: Key): void {
    const pressed = this.pressed.get(key);
    if (!pressed) {
      return;
    }

    this.pressed.delete(key);
    clearTimeout(pressed.holdTimer);

    const { binding } = pressed;

    if (typeof binding === 'function') {
      binding();
      return;
    }

    binding.onUp?.();

    if (!pressed.holdFired) {
      binding.onPress?.();
    }
  }

  click(key: Key): void {
    const binding = this.findBinding(key);
    if (!binding) {
      return;
    }

    if (typeof binding === 'function') {
      binding();
    } else {
      binding.onPress?.();
    }
  }

  reset(): void {
    for (const pressed of this.pressed.values()) {
      clearTimeout(pressed.holdTimer);
    }

    this.pressed.clear();
  }

  private findBinding(key: Key): Binding | null {
    for (let i = this.layers.length - 1; i >= 0; i -= 1) {
      const layer = this.layers[i];
      const binding = layer.map[key];

      if (binding) {
        return binding;
      }

      if (layer.modal) {
        return null;
      }
    }

    return null;
  }

  private cancel(key: Key): void {
    const pressed = this.pressed.get(key);

    if (pressed) {
      clearTimeout(pressed.holdTimer);
    }

    this.pressed.delete(key);
  }
}
