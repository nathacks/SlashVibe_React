import { createContext, type ReactNode, useContext } from 'react';
import type { SlashVibeHost } from '../core/host';

const HostContext = createContext<SlashVibeHost | null>(null);

export function SlashVibeProvider({ host, children }: { host: SlashVibeHost; children: ReactNode }) {
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>;
}

export function useHost(): SlashVibeHost {
  const host = useContext(HostContext);

  if (!host) {
    throw new Error('useHost: render inside <SlashVibeProvider>');
  }

  return host;
}
