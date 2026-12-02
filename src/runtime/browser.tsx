import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-sans/400.css';
import '@fontsource/geist-sans/600.css';
import '@fontsource/geist-sans/700.css';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, MIC_FORMAT, MIC_RATE, type SlashVibeHost, SPEAKER_RATE } from '../core/host';
import { type Key, KeyRouter } from '../core/keys';
import { createStateStore } from '../core/signal';
import { createSimulatedServices, IDLE_MIC, type SimulatedHost } from '../core/simulated';
import { SlashVibeProvider, useWatched, ViewScreen } from '../react';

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

const STATE_PREFIX = 'slashvibe-state:';

export type PreviewHost = SimulatedHost;

function readSaved(key: string): unknown {
  const saved = localStorage.getItem(STATE_PREFIX + key);

  return saved === null ? undefined : JSON.parse(saved);
}

export function createBrowserHost(config: Record<string, unknown> = {}): PreviewHost {
  const keys = new KeyRouter();
  const configListeners = new Set<(key: string) => void>();
  const pageListeners = new Set<(message: unknown) => void>();
  let speakerContext: AudioContext | null = null;

  const services = createSimulatedServices(keys, {
    warn: (message) => console.warn(`[warn] ${message}`),
    onLinkSend: (message) => console.debug('link.send', message),
  });

  // Every key is held like on the device: press, hold, release. The router repeats, not the keyboard.
  window.addEventListener('keydown', (event) => {
    const key = KEYBOARD[event.code];
    if (!key || event.repeat) {
      return;
    }

    event.preventDefault();

    if (key.startsWith('KEY')) {
      keys.press(key);
    } else {
      keys.moveJoystick(key);
    }
  });

  window.addEventListener('keyup', (event) => {
    const key = KEYBOARD[event.code];
    if (!key) {
      return;
    }

    if (key.startsWith('KEY')) {
      keys.release(key);
    } else if (keys.joystick === key) {
      keys.moveJoystick(null);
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

    // Kept across reloads, like the plugin's state.json across restarts.
    state: createStateStore({
      get: readSaved,
      set: (key, value) => localStorage.setItem(STATE_PREFIX + key, JSON.stringify(value)),
    }),

    ...services,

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

    listen(onFrame, onUnavailable, origin = 'deviceMic') {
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
          onFrame(toPcm16(floats), MIC_FORMAT);
        };

        // The browser has one microphone: both origins listen to it.
        services.mic.set({ subscribed: true, origin, format: MIC_FORMAT });

        input.connect(processor);
        processor.connect(micContext.destination);

        cleanup = () => {
          services.mic.set(IDLE_MIC);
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

  // A hidden screen stays drawn in the preview, dimmed, so the change shows.
  const dim = () => {
    container.style.opacity = host.visible.get() ? '1' : '0.3';
  };
  host.visible.onChange(dim);
  dim();

  createRoot(container).render(
    <SlashVibeProvider host={host}>
      {element}
      <NativeView host={host} />
    </SlashVibeProvider>,
  );
}

function NativeView({ host }: { host: SlashVibeHost }) {
  const tree = useWatched(host.view.tree);

  if (!tree) {
    return null;
  }

  // Over the React screen, which stays mounted under it, as in the plugin.
  return (
    <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}>
      <ViewScreen tree={tree} />
    </div>
  );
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
