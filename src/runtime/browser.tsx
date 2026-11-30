import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, MIC_RATE, type SlashVibeHost, SPEAKER_RATE } from '../core/host';
import { type Key, KeyRouter } from '../core/keys';
import { SlashVibeProvider } from '../react';

const KEYBOARD: Record<string, Key> = {
  Digit1: 'KEY1',
  Digit2: 'KEY2',
  Digit3: 'KEY3',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
};

export function createBrowserHost(config: Record<string, unknown> = {}): SlashVibeHost {
  const keys = new KeyRouter();
  const configListeners = new Set<(key: string) => void>();
  const pageListeners = new Set<(m: unknown) => void>();
  let audio: AudioContext | null = null;

  window.addEventListener('keydown', (e) => {
    const key = KEYBOARD[e.code];
    if (!key || e.repeat) return;
    e.preventDefault();
    if (key.startsWith('KEY')) keys.press(key);
    else keys.click(key);
  });
  window.addEventListener('keyup', (e) => {
    const key = KEYBOARD[e.code];
    if (key?.startsWith('KEY')) keys.release(key);
  });

  return {
    keys,
    config: {
      get: (key) => config[key],
      onChange: (listener) => {
        configListeners.add(listener);
        return () => configListeners.delete(listener);
      },
    },
    log: (message, level = 'info') => console.log(`[${level}] ${message}`),
    setBadge: (text) => {
      document.title = text ? `(${text}) preview` : 'preview';
    },
    page: {
      post: (message) => console.debug('page.post', message),
      onMessage: (listener) => {
        pageListeners.add(listener);
        return () => pageListeners.delete(listener);
      },
    },
    playSpeaker(pcm) {
      audio ??= new AudioContext({ sampleRate: SPEAKER_RATE });
      const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
      const buffer = audio.createBuffer(1, samples.length, SPEAKER_RATE);
      buffer.getChannelData(0).set(Array.from(samples, (s) => s / 32768));
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.start();
    },
    listen(onFrame, onUnavailable) {
      let stopped = false;
      let cleanup = () => {};
      navigator.mediaDevices.getUserMedia({ audio: true }).then(
        (stream) => {
          if (stopped) return stream.getTracks().forEach((t) => t.stop());
          const ctx = new AudioContext({ sampleRate: MIC_RATE });
          const input = ctx.createMediaStreamSource(stream);
          const proc = ctx.createScriptProcessor(1024, 1, 1);
          proc.onaudioprocess = (e) => {
            const f = e.inputBuffer.getChannelData(0);
            const pcm = new Int16Array(f.length);
            for (let i = 0; i < f.length; i += 1) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 32767;
            onFrame(new Uint8Array(pcm.buffer));
          };
          input.connect(proc);
          proc.connect(ctx.destination);
          cleanup = () => {
            proc.disconnect();
            input.disconnect();
            stream.getTracks().forEach((t) => t.stop());
            ctx.close();
          };
        },
        (error) => onUnavailable?.(String(error)),
      );
      return () => {
        stopped = true;
        cleanup();
      };
    },
  };
}

export function mountPreview(element: ReactNode, container: HTMLElement, host: SlashVibeHost) {
  container.style.width = `${LOGICAL_WIDTH}px`;
  container.style.height = `${LOGICAL_HEIGHT}px`;
  container.style.overflow = 'hidden';
  container.style.position = 'relative';
  createRoot(container).render(<SlashVibeProvider host={host}>{element}</SlashVibeProvider>);
}
