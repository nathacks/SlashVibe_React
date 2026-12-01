import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, MIC_RATE, type SlashVibeHost, SPEAKER_RATE } from '../core/host';
import { type Key, KeyRouter } from '../core/keys';
import { SlashVibeProvider } from '../react';

export { DeviceControls, mountControls } from './controls';

const KEYBOARD: Record<string, Key> = {
  Digit1: 'KEY1',
  Digit2: 'KEY2',
  Digit3: 'KEY3',
  ArrowUp: 'UP',
  ArrowDown: 'DOWN',
  ArrowLeft: 'LEFT',
  ArrowRight: 'RIGHT',
};

const MIC_BUFFER_SIZE = 1024;

export function createBrowserHost(config: Record<string, unknown> = {}): SlashVibeHost {
  const keys = new KeyRouter();
  const configListeners = new Set<(key: string) => void>();
  const pageListeners = new Set<(message: unknown) => void>();
  let speakerContext: AudioContext | null = null;

  // Every key is held like on the device: press, hold, release. The router repeats, not the keyboard.
  window.addEventListener('keydown', (event) => {
    const key = KEYBOARD[event.code];
    if (!key || event.repeat) {
      return;
    }

    event.preventDefault();
    keys.press(key);
  });

  window.addEventListener('keyup', (event) => {
    const key = KEYBOARD[event.code];

    if (key) {
      keys.release(key);
    }
  });

  // A key released while the tab is in the background never sends its keyup, and would repeat forever.
  window.addEventListener('blur', () => {
    keys.reset();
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

    log: (message, level = 'info') => {
      console.log(`[${level}] ${message}`);
    },

    setBadge: (text) => {
      document.title = text ? `(${text}) preview` : 'preview';
    },

    page: {
      post: (message) => {
        console.debug('page.post', message);
      },

      onMessage: (listener) => {
        pageListeners.add(listener);
        return () => pageListeners.delete(listener);
      },
    },

    playSpeaker(pcm) {
      speakerContext ??= new AudioContext({ sampleRate: SPEAKER_RATE });

      const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
      const floats = Array.from(samples, (sample) => sample / 32768);

      const buffer = speakerContext.createBuffer(1, samples.length, SPEAKER_RATE);
      buffer.getChannelData(0).set(floats);

      const source = speakerContext.createBufferSource();
      source.buffer = buffer;
      source.connect(speakerContext.destination);
      source.start();
    },

    listen(onFrame, onUnavailable) {
      let stopped = false;
      let cleanup = () => {};

      const start = (stream: MediaStream) => {
        // listen() was already stopped while the browser was asking for the mic.
        if (stopped) {
          stopTracks(stream);
          return;
        }

        const micContext = new AudioContext({ sampleRate: MIC_RATE });
        const input = micContext.createMediaStreamSource(stream);
        const processor = micContext.createScriptProcessor(MIC_BUFFER_SIZE, 1, 1);

        processor.onaudioprocess = (event) => {
          const floats = event.inputBuffer.getChannelData(0);
          onFrame(toPcm16(floats));
        };

        input.connect(processor);
        processor.connect(micContext.destination);

        cleanup = () => {
          processor.disconnect();
          input.disconnect();
          stopTracks(stream);
          micContext.close();
        };
      };

      navigator.mediaDevices.getUserMedia({ audio: true }).then(start, (error) => {
        onUnavailable?.(String(error));
      });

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
  // The device draws on black with Geist; Satori's default text color is black, so screens set their own.
  container.style.background = '#000';
  container.style.fontFamily = "'Geist Sans', sans-serif";

  createRoot(container).render(<SlashVibeProvider host={host}>{element}</SlashVibeProvider>);
}

function toPcm16(floats: Float32Array): Uint8Array {
  const pcm = new Int16Array(floats.length);

  for (let i = 0; i < floats.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, floats[i]));
    pcm[i] = clamped * 32767;
  }

  return new Uint8Array(pcm.buffer);
}

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.stop();
  }
}
