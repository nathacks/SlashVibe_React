import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { KeyMap } from '../core/keys';
import { useHost } from './context';

export function useKeys(map: KeyMap, { modal = false }: { modal?: boolean } = {}): void {
  const { keys } = useHost();
  const latest = useRef(map);
  latest.current = map;
  const id = useRef<number | null>(null);
  useEffect(() => {
    id.current = keys.register(latest.current, modal);
    return () => keys.unregister(id.current!);
  }, [keys, modal]);
  useEffect(() => {
    if (id.current != null) keys.update(id.current, map);
  });
}

export function useConfig<T = unknown>(key: string): T | undefined {
  const { config } = useHost();
  return useSyncExternalStore(
    (notify) => config.onChange((changed) => changed === key && notify()),
    () => config.get(key) as T | undefined,
  );
}

export function useBadge(text: string | null): void {
  const host = useHost();
  useEffect(() => host.setBadge(text), [host, text]);
}
