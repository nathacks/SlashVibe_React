export interface Watched<T> {
  get(): T;
  onChange(listener: () => void): () => void;
}

export interface Signal<T> extends Watched<T> {
  set(value: T): void;
}

export function createSignal<T>(initial: T): Signal<T> {
  let value = initial;
  const listeners = new Set<() => void>();

  return {
    get: () => value,

    set(next) {
      if (Object.is(next, value)) {
        return;
      }

      value = next;
      for (const listener of listeners) {
        listener();
      }
    },

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export interface StateStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  onChange(listener: (key: string) => void): () => void;
}

export function createStateStore(backing: { get(key: string): unknown; set(key: string, value: unknown): void }) {
  // React compares snapshots by reference: a backing that parses JSON on every read would re-render forever.
  const cache = new Map<string, unknown>();
  const listeners = new Set<(key: string) => void>();

  const store: StateStore = {
    get(key) {
      if (!cache.has(key)) {
        cache.set(key, backing.get(key));
      }

      return cache.get(key);
    },

    set(key, value) {
      cache.set(key, value);
      backing.set(key, value);

      for (const listener of listeners) {
        listener(key);
      }
    },

    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  return store;
}
