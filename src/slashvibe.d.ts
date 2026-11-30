// shortcut: only the part of the SlashVibe_APP SDK (sdk/node/dist/types.d.ts) that runtime/node.tsx uses, copied by hand because the SDK is not published; re-sync it when the SDK changes or once it ships as a package.
declare module 'slashvibe' {
  type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

  type LogLevel = 'debug' | 'info' | 'warn' | 'error';

  interface Subscription {
    dispose(): void;
  }

  interface Extension {
    activate(context: unknown): void | Promise<void>;
    deactivate(): void | Promise<void>;
  }

  interface DeviceKeyClick {
    key: 'KEY1' | 'KEY2' | 'KEY3' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';
    action: 'click';
  }

  interface KeyEvent {
    key: number;
    pressed: boolean;
    sequence: number;
    eventTimeMs: number;
    generation: number;
  }

  interface JoystickEvent {
    direction?: string;
    reset?: true;
    sequence: number;
    eventTimeMs: number;
    generation: number;
  }

  interface ConfigChange {
    key: string;
    value: JsonValue | undefined;
  }

  interface SlashVibe {
    run(extension: Extension): void;

    device: {
      start(fps?: 15 | 30 | 45 | 60): void;
      sendFrame(jpeg: Uint8Array): void;
      sendSpeaker(pcm: Uint8Array): void;
      onKey(listener: (click: DeviceKeyClick) => void): Subscription;
      onKeyEvent(listener: (event: KeyEvent) => void): Subscription;
      onJoystick(listener: (event: JoystickEvent) => void): Subscription;
      onVisible(listener: () => void): Subscription;
      onHidden(listener: () => void): Subscription;
    };

    mic: {
      subscribe(origin: 'deviceMic' | 'systemMic'): void;
      unsubscribe(): void;
      onFrame(listener: (pcm: Buffer) => void): Subscription;
      onDenied(listener: (reason: string) => void): Subscription;
    };

    page: {
      post(data: JsonValue): void;
      onMessage(listener: (data: JsonValue) => void): Subscription;
    };

    sidebar: {
      setBadge(text: string | null): void;
    };

    config: {
      get(key: string): JsonValue | undefined;
      onChange(listener: (change: ConfigChange) => void): Subscription;
    };

    log(message: unknown, level?: LogLevel): void;
  }

  const slashvibe: SlashVibe;
  export = slashvibe;
}
