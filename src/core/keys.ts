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

const DEFAULT_HOLD_MS = 1000;

export class KeyRouter {
  private layers: Layer[] = [];
  private nextId = 1;
  private active = new Map<Key, { binding: Binding; timer?: ReturnType<typeof setTimeout>; fired: boolean }>();

  register(map: KeyMap, modal = false): number {
    const id = this.nextId++;
    this.layers.push({ id, map, modal });
    return id;
  }

  update(id: number, map: KeyMap): void {
    const layer = this.layers.find((l) => l.id === id);
    if (layer) layer.map = map;
  }

  unregister(id: number): void {
    this.layers = this.layers.filter((l) => l.id !== id);
  }

  private binding(key: Key): Binding | null {
    for (let i = this.layers.length - 1; i >= 0; i -= 1) {
      const layer = this.layers[i];
      if (layer.map[key]) return layer.map[key];
      if (layer.modal) return null;
    }
    return null;
  }

  press(key: Key): void {
    this.cancel(key);
    const binding = this.binding(key);
    if (!binding) return;
    const entry: { binding: Binding; timer?: ReturnType<typeof setTimeout>; fired: boolean } = {
      binding,
      fired: false,
    };
    this.active.set(key, entry);
    if (typeof binding === 'function') return;
    binding.onDown?.();
    if (binding.onHold) {
      entry.timer = setTimeout(() => {
        entry.fired = true;
        binding.onHold?.();
      }, binding.holdMs ?? DEFAULT_HOLD_MS);
    }
  }

  release(key: Key): void {
    const entry = this.active.get(key);
    if (!entry) return;
    this.active.delete(key);
    clearTimeout(entry.timer);
    const { binding } = entry;
    if (typeof binding === 'function') return binding();
    binding.onUp?.();
    if (!entry.fired) binding.onPress?.();
  }

  click(key: Key): void {
    const binding = this.binding(key);
    if (!binding) return;
    if (typeof binding === 'function') binding();
    else binding.onPress?.();
  }

  reset(): void {
    for (const entry of this.active.values()) clearTimeout(entry.timer);
    this.active.clear();
  }

  private cancel(key: Key): void {
    const entry = this.active.get(key);
    if (entry) clearTimeout(entry.timer);
    this.active.delete(key);
  }
}
