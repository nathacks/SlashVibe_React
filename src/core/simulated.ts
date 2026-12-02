import {
  ALL_CAPABILITIES,
  DEFAULT_DISPLAY,
  type DeviceKeyClick,
  type DisplayParameters,
  type JoystickEvent,
  type KeyEvent,
  type Language,
  type LinkMessage,
  type MicStatus,
  type SlashVibeHost,
} from './host';
import type { Key, KeyRouter } from './keys';
import { createSignal, type Signal } from './signal';
import { createViewEmulator } from './view';

export const IDLE_MIC: MicStatus = { subscribed: false, origin: null, format: null };

type Listeners<T> = Set<(value: T) => void>;

function emit<T>(listeners: Listeners<T>, value: T): void {
  for (const listener of listeners) {
    listener(value);
  }
}

function subscribe<T>(listeners: Listeners<T>) {
  return (listener: (value: T) => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
}

function simulatedInput(keys: KeyRouter, listTakesArrows: () => boolean): SlashVibeHost['input'] {
  const clicks: Listeners<DeviceKeyClick> = new Set();
  const keyEvents: Listeners<KeyEvent> = new Set();
  const joystick: Listeners<JoystickEvent> = new Set();
  let sequence = 0;

  // The device's raw events, rebuilt from the keys: KEY1-3 click on release, the joystick on the push.
  keys.onInput((key: Key, pressed: boolean) => {
    sequence += 1;
    const stamp = { sequence, eventTimeMs: Date.now(), generation: 0 };

    if (key.startsWith('KEY')) {
      emit(keyEvents, { key: Number(key.slice(3)), pressed, ...stamp });

      if (!pressed) {
        emit(clicks, { key: key as DeviceKeyClick['key'], action: 'click' });
      }
      return;
    }

    // Sliding from one direction to the next, the device reports the new one without passing through center.
    if (!pressed && keys.joystick && keys.joystick !== key) {
      return;
    }

    const direction = pressed ? (key.toLowerCase() as JoystickEvent['direction']) : 'center';
    emit(joystick, { direction, ...stamp });

    const vertical = key === 'UP' || key === 'DOWN';
    if (pressed && !(vertical && listTakesArrows())) {
      emit(clicks, { key: key as DeviceKeyClick['key'], action: 'click' });
    }
  });

  return { onKey: subscribe(clicks), onKeyEvent: subscribe(keyEvents), onJoystick: subscribe(joystick) };
}

export interface SimulatedServices
  extends Pick<
    SlashVibeHost,
    | 'dataPath'
    | 'configPath'
    | 'ready'
    | 'capabilities'
    | 'onHostError'
    | 'screen'
    | 'view'
    | 'input'
    | 'link'
    | 'visible'
    | 'language'
    | 'mic'
  > {
  visible: Signal<boolean>;
  language: Signal<Language>;
  mic: Signal<MicStatus>;
  ready: Signal<boolean>;
  capabilities: Signal<ReadonlySet<string>>;
  screen: SlashVibeHost['screen'] & { parameters: Signal<DisplayParameters | null> };
  hostError: (error: { code: string; message: string }) => void;
  linkMessage: (message: LinkMessage) => void;
}

export function createSimulatedServices(
  keys: KeyRouter,
  { warn, onLinkSend }: { warn: (message: string) => void; onLinkSend: (message: LinkMessage) => void },
): SimulatedServices {
  const visible = createSignal(true);
  const parameters = createSignal<DisplayParameters | null>(DEFAULT_DISPLAY);
  const hostErrors: Listeners<{ code: string; message: string }> = new Set();
  const linkMessages: Listeners<LinkMessage> = new Set();
  const view = createViewEmulator(keys, warn);

  return {
    dataPath: null,
    configPath: null,
    visible,
    language: createSignal<Language>('en'),
    ready: createSignal(true),
    capabilities: createSignal<ReadonlySet<string>>(new Set(ALL_CAPABILITIES)),
    mic: createSignal<MicStatus>(IDLE_MIC),

    onHostError: subscribe(hostErrors),
    hostError: (error) => emit(hostErrors, error),

    screen: {
      parameters,

      start() {
        parameters.set(DEFAULT_DISPLAY);
        visible.set(true);
      },

      stop() {
        parameters.set(null);
        visible.set(false);
      },
    },

    view,
    input: simulatedInput(keys, view.hasList),

    link: {
      send: (op, fields = {}) => onLinkSend({ ...fields, op }),
      onMessage: subscribe(linkMessages),
    },
    linkMessage: (message) => emit(linkMessages, message),
  };
}

export type SimulatedHost = SlashVibeHost & SimulatedServices;
