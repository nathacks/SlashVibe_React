import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Language, MicFormat, MicOrigin } from '../core/host';
import type { KeyMap } from '../core/keys';
import { type Settings, type SettingValue, settingDefault } from '../core/settings';
import type { StateStore, Watched } from '../core/signal';
import { useHost } from './context';

export function useKeys(map: KeyMap, { modal = false }: { modal?: boolean } = {}): void {
  const { keys } = useHost();

  const latestMap = useRef(map);
  latestMap.current = map;

  const layerId = useRef<number | null>(null);

  useEffect(() => {
    layerId.current = keys.register(latestMap.current, modal);

    return () => keys.unregister(layerId.current!);
  }, [keys, modal]);

  // Runs after every render so the layer always calls the latest handlers.
  useEffect(() => {
    if (layerId.current != null) {
      keys.update(layerId.current, map);
    }
  });
}

function useKeyed(store: Pick<StateStore, 'get' | 'onChange'>, key: string): unknown {
  // A new subscribe makes React unsubscribe and subscribe again, and the plugin host forwards that to the SDK.
  const subscribe = useCallback(
    (notify: () => void) => {
      return store.onChange((changedKey) => {
        if (changedKey === key) {
          notify();
        }
      });
    },
    [store, key],
  );

  return useSyncExternalStore(subscribe, () => store.get(key));
}

export function useConfig<T = unknown>(key: string): T | undefined {
  const { config } = useHost();

  return useKeyed(config, key) as T | undefined;
}

export function useSetting<S extends Settings, K extends keyof S & string>(settings: S, key: K): SettingValue<S[K]> {
  const value = useConfig(key);

  // The app writes every declared key; the default only shows in the preview and in tests.
  return (value ?? settingDefault(settings[key])) as SettingValue<S[K]>;
}

export function usePersistentState<T>(key: string, initial: T) {
  const { state } = useHost();

  const stored = useKeyed(state, key) as T | undefined;
  const value = stored === undefined ? initial : stored;

  const save = (next: T | ((previous: T) => T)) => {
    const current = (state.get(key) as T | undefined) ?? initial;
    const resolved = typeof next === 'function' ? (next as (previous: T) => T)(current) : next;

    state.set(key, resolved);
  };

  return [value, save] as const;
}

export function useWatched<T>(watched: Watched<T>): T {
  return useSyncExternalStore(watched.onChange, watched.get);
}

export function useVisible(): boolean {
  return useWatched(useHost().visible);
}

export function useLanguage(): Language {
  return useWatched(useHost().language);
}

export function useMessages<T extends Record<string, string>>(
  messages: { en: T } & Partial<Record<Language, Partial<T>>>,
): T {
  const language = useLanguage();

  return { ...messages.en, ...messages[language] };
}

export function useBadge(text: string | null): void {
  const host = useHost();

  useEffect(() => {
    host.setBadge(text);
  }, [host, text]);
}

export interface MicOptions {
  origin?: MicOrigin;
  enabled?: boolean;
  onFrame?: (pcm: Uint8Array, format: MicFormat) => void;
}

function rms(pcm: Uint8Array): number {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2));

  if (samples.length === 0) {
    return 0;
  }

  let sum = 0;
  for (const value of samples) {
    sum += (value / 32768) ** 2;
  }

  return Math.sqrt(sum / samples.length);
}

export function useMic({ origin = 'deviceMic', enabled = true, onFrame }: MicOptions = {}) {
  const host = useHost();
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const status = useWatched(host.mic);

  const latestOnFrame = useRef(onFrame);
  latestOnFrame.current = onFrame;

  useEffect(() => {
    if (!enabled) {
      setLevel(0);
      return;
    }

    const receive = (pcm: Uint8Array, format: MicFormat) => {
      // A frame means the source works again: the library resubscribes on its own after a loss.
      setError(null);
      setLevel(rms(pcm));
      latestOnFrame.current?.(pcm, format);
    };

    return host.listen(receive, setError, origin);
  }, [host, origin, enabled]);

  return { level, error, ...status };
}
