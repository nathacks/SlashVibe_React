import type { KeyRouter } from './keys';
import type { StateStore, Watched } from './signal';
import type { DeviceView } from './view';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export type Language = 'en' | 'zh-Hans';

export type MicOrigin = 'deviceMic' | 'systemMic';

export interface DisplayParameters {
  width: number;
  height: number;
  logicalWidth: number;
  logicalHeight: number;
  format: string;
  maxFrameBytes: number;
  fps: number;
}

export interface MicFormat {
  sampleRate: number;
  channels: number;
  encoding: string;
}

export interface MicStatus {
  subscribed: boolean;
  origin: MicOrigin | null;
  format: MicFormat | null;
}

export interface HostError {
  code: string;
  message: string;
}

export interface DeviceKeyClick {
  key: 'KEY1' | 'KEY2' | 'KEY3' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
  action: 'click';
}

export interface KeyEvent {
  key: number;
  pressed: boolean;
  sequence: number;
  eventTimeMs: number;
  generation: number;
}

export interface JoystickEvent {
  direction?: 'center' | 'left' | 'right' | 'up' | 'down';
  reset?: true;
  sequence: number;
  eventTimeMs: number;
  generation: number;
}

export type LinkMessage = { op: string } & Record<string, unknown>;

export interface SlashVibeHost {
  keys: KeyRouter;
  config: {
    get(key: string): unknown;
    onChange(listener: (key: string) => void): () => void;
  };
  state: StateStore;
  visible: Watched<boolean>;
  language: Watched<Language>;
  dataPath: string | null;
  configPath: string | null;
  ready: Watched<boolean>;
  capabilities: Watched<ReadonlySet<string>>;
  onHostError(listener: (error: HostError) => void): () => void;
  screen: {
    parameters: Watched<DisplayParameters | null>;
    start(): void;
    stop(): void;
  };
  view: DeviceView;
  input: {
    onKey(listener: (click: DeviceKeyClick) => void): () => void;
    onKeyEvent(listener: (event: KeyEvent) => void): () => void;
    onJoystick(listener: (event: JoystickEvent) => void): () => void;
  };
  link: {
    send(op: string, fields?: Record<string, unknown>): void;
    onMessage(listener: (message: LinkMessage) => void): () => void;
  };
  mic: Watched<MicStatus>;
  log(message: unknown, level?: LogLevel): void;
  setBadge(text: string | null): void;
  page: {
    post(message: unknown): void;
    onMessage(listener: (message: any) => void): () => void;
  };
  playSpeaker(pcm: Uint8Array): void;
  listen(
    onFrame: (pcm: Uint8Array, format: MicFormat) => void,
    onUnavailable?: (reason: string) => void,
    origin?: MicOrigin,
  ): () => void;
}

export const SPEAKER_RATE = 32000;
export const MIC_RATE = 16000;
export const SPEAKER_CHUNK_BYTES = 1280;
export const LOGICAL_WIDTH = 800;
export const LOGICAL_HEIGHT = 480;

export const MIC_FORMAT: MicFormat = { sampleRate: MIC_RATE, channels: 1, encoding: 'linear16' };

// What the app grants today; a simulated host reports these.
export const DEFAULT_DISPLAY: DisplayParameters = {
  width: LOGICAL_HEIGHT,
  height: LOGICAL_WIDTH,
  logicalWidth: LOGICAL_WIDTH,
  logicalHeight: LOGICAL_HEIGHT,
  format: 'jpeg',
  maxFrameBytes: 512 * 1024,
  fps: 30,
};

export const ALL_CAPABILITIES = ['display', 'input', 'mic', 'speaker', 'page', 'view'];
