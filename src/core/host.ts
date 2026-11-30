import type { KeyRouter } from './keys';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface SlashVibeHost {
  keys: KeyRouter;
  config: {
    get(key: string): unknown;
    onChange(listener: (key: string) => void): () => void;
  };
  log(message: string, level?: LogLevel): void;
  setBadge(text: string | null): void;
  page: {
    post(message: unknown): void;
    onMessage(listener: (message: any) => void): () => void;
  };
  playSpeaker(pcm: Uint8Array): void;
  listen(onFrame: (pcm: Uint8Array) => void, onUnavailable?: (reason: string) => void): () => void;
}

export const SPEAKER_RATE = 32000;
export const MIC_RATE = 16000;
export const SPEAKER_CHUNK_BYTES = 1280;
export const LOGICAL_WIDTH = 800;
export const LOGICAL_HEIGHT = 480;
