// shortcut: the SlashVibe_APP SDK's types (sdk/node/dist/types.d.ts and protocol.d.ts) copied by hand because the SDK is not published; re-sync it when the SDK changes or once it ships as a package.
declare module 'slashvibe' {
  import type {
    DeviceKeyClick,
    DisplayParameters,
    HostError,
    JoystickEvent,
    KeyEvent,
    Language,
    LinkMessage,
    LogLevel,
    MicFormat,
    MicOrigin,
  } from './core/host';
  import type { ViewNode } from './core/view';

  type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

  interface Subscription {
    dispose(): void;
  }

  interface PluginContext {
    dataPath: string | null;
    state: {
      get(key: string): unknown;
      set(key: string, value: unknown): void;
    };
  }

  interface Extension {
    activate(context: PluginContext): void | Promise<void>;
    deactivate(): void | Promise<void>;
  }

  interface ConfigChange {
    key: string;
    value: JsonValue | undefined;
  }

  interface SlashVibe {
    run(extension: Extension): void;
    readonly ready: boolean;
    readonly capabilities: ReadonlySet<string>;
    onReady(listener: () => void): Subscription;
    onHostError(listener: (error: HostError) => void): Subscription;

    device: {
      start(fps?: 15 | 30 | 45 | 60): void;
      render(tree: ViewNode): void;
      sendFrame(jpeg: Uint8Array): void;
      sendSpeaker(pcm: Uint8Array): void;
      stop(): void;
      readonly parameters: DisplayParameters | null;
      onKey(listener: (click: DeviceKeyClick) => void): Subscription;
      onKeyEvent(listener: (event: KeyEvent) => void): Subscription;
      onJoystick(listener: (event: JoystickEvent) => void): Subscription;
      onVisible(listener: () => void): Subscription;
      onHidden(listener: () => void): Subscription;
      onSelect(listener: (index: number) => void): Subscription;
      onDenied(listener: (reason: string) => void): Subscription;
      onStopped(listener: (reason: string) => void): Subscription;
      onFrameRejected(listener: (reason: string) => void): Subscription;
    };

    mic: {
      subscribe(origin: MicOrigin): void;
      unsubscribe(): void;
      readonly subscribed: boolean;
      readonly origin: MicOrigin | null;
      readonly format: MicFormat | null;
      onSubscribed(listener: (format: MicFormat) => void): Subscription;
      onFrame(listener: (pcm: Buffer, format: MicFormat) => void): Subscription;
      onDenied(listener: (reason: string) => void): Subscription;
      onStopped(listener: (reason: string) => void): Subscription;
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

    env: {
      readonly language: Language;
      onLanguageChange(listener: (language: Language) => void): Subscription;
      readonly configPath: string | null;
      readonly dataPath: string | null;
    };

    link: {
      onMessage(listener: (message: LinkMessage) => void): Subscription;
      send(op: string, fields?: Record<string, unknown>): void;
    };

    log(message: unknown, level?: LogLevel): void;
  }

  const slashvibe: SlashVibe;
  export = slashvibe;
}
