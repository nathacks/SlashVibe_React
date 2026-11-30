import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { KeyMap } from '../core/keys';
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

export function useConfig<T = unknown>(key: string): T | undefined {
  const { config } = useHost();

  const subscribe = (notify: () => void) => {
    return config.onChange((changedKey) => {
      if (changedKey === key) {
        notify();
      }
    });
  };

  const read = () => config.get(key) as T | undefined;

  return useSyncExternalStore(subscribe, read);
}

export function useBadge(text: string | null): void {
  const host = useHost();

  useEffect(() => {
    host.setBadge(text);
  }, [host, text]);
}
