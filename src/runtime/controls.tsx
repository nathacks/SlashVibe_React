import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Language, SlashVibeHost } from '../core/host';
import type { Key, KeyRouter } from '../core/keys';
import type { Signal } from '../core/signal';

const PANEL_STYLE: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 24,
  padding: '20px 32px',
  background: '#e8e8e8',
  border: '3px solid #222',
  borderRadius: 20,
  fontFamily: "'Geist Sans', sans-serif",
  userSelect: 'none',
};

const BUTTON_STYLE: CSSProperties = {
  width: 96,
  height: 96,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: '#fafafa',
  border: '3px solid #222',
  borderRadius: 10,
  cursor: 'pointer',
  touchAction: 'none',
};

const LABEL_STYLE: CSSProperties = {
  marginTop: 10,
  textAlign: 'center',
  fontSize: 13,
  fontWeight: 700,
  color: '#222',
  letterSpacing: 1,
};

const ARROW_STYLE: CSSProperties = {
  position: 'absolute',
  width: 28,
  height: 28,
  padding: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'transparent',
  border: 'none',
  color: '#555',
  fontSize: 18,
  cursor: 'pointer',
  touchAction: 'none',
};

const KNOB_TRAVEL = 14;

// Screen angles (y points down), in the order of the four 90° sectors from 0.
const SECTORS: Key[] = ['RIGHT', 'DOWN', 'LEFT', 'UP'];

const DIRECTION_ANGLE: Record<string, number> = {
  RIGHT: 0,
  DOWN: Math.PI / 2,
  LEFT: Math.PI,
  UP: -Math.PI / 2,
};

// 15° past the sector border before the direction changes: a push on the 45° line does not flicker between two.
const SECTOR_STICKINESS = Math.PI / 12;

const STOP_ICON = (
  <svg aria-hidden="true" width="44" height="44" viewBox="0 0 44 44" fill="none" stroke="#e05545" strokeWidth="4">
    <circle cx="22" cy="22" r="16" />
    <line x1="11" y1="33" x2="33" y2="11" />
  </svg>
);

const ENTER_ICON = (
  <svg
    aria-hidden="true"
    width="48"
    height="40"
    viewBox="0 0 48 40"
    fill="none"
    stroke="#4caf50"
    strokeWidth="4"
    strokeLinecap="round"
  >
    <polyline points="40,6 40,26 8,26" />
    <polyline points="18,16 8,26 18,36" />
  </svg>
);

const VOICE_ICON = (
  <svg
    aria-hidden="true"
    width="48"
    height="40"
    viewBox="0 0 48 40"
    stroke="#5b9cf0"
    strokeWidth="3"
    strokeLinecap="round"
  >
    <line x1="6" y1="16" x2="6" y2="24" />
    <line x1="14" y1="10" x2="14" y2="30" />
    <line x1="22" y1="4" x2="22" y2="36" />
    <line x1="30" y1="10" x2="30" y2="30" />
    <line x1="38" y1="14" x2="38" y2="26" />
  </svg>
);

interface ControlsProps {
  keys: KeyRouter;
}

interface Simulated {
  visible: Signal<boolean>;
  language: Signal<Language>;
}

function isSimulated(host: SlashVibeHost): host is SlashVibeHost & Simulated {
  return 'set' in host.visible && 'set' in host.language;
}

export function mountControls(container: HTMLElement, host: SlashVibeHost) {
  createRoot(container).render(
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      <DeviceControls keys={host.keys} />
      {isSimulated(host) ? <HostSwitches host={host} /> : null}
    </div>,
  );
}

const SWITCH_STYLE: CSSProperties = {
  padding: '6px 14px',
  border: '2px solid #222',
  borderRadius: 8,
  fontFamily: "'Geist Sans', sans-serif",
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
};

function useSignal<T>(signal: Signal<T>): T {
  const [value, setValue] = useState(signal.get());

  useEffect(() => signal.onChange(() => setValue(signal.get())), [signal]);

  return value;
}

function HostSwitches({ host }: { host: Simulated }) {
  const visible = useSignal(host.visible);
  const language = useSignal(host.language);

  const switchStyle = (on: boolean): CSSProperties => ({
    ...SWITCH_STYLE,
    background: on ? '#222' : '#e8e8e8',
    color: on ? '#fff' : '#222',
  });

  // What the app does on its own: hide the screen (KEY4, another plugin) and switch its language.
  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <button type="button" style={switchStyle(visible)} onClick={() => host.visible.set(!visible)}>
        {visible ? 'SCREEN SHOWN' : 'SCREEN HIDDEN'}
      </button>
      <button type="button" style={switchStyle(language === 'en')} onClick={() => host.language.set('en')}>
        EN
      </button>
      <button type="button" style={switchStyle(language === 'zh-Hans')} onClick={() => host.language.set('zh-Hans')}>
        中文
      </button>
    </div>
  );
}

export function DeviceControls({ keys }: ControlsProps) {
  return (
    <div style={PANEL_STYLE}>
      {/* The device numbers its keys from the right: STOP is KEY3, VOICE is KEY1. */}
      <KeyButton keys={keys} keyName="KEY3" label="STOP" icon={STOP_ICON} />
      <KeyButton keys={keys} keyName="KEY2" label="ENTER" icon={ENTER_ICON} />
      <KeyButton keys={keys} keyName="KEY1" label="VOICE" icon={VOICE_ICON} />
      <Joystick keys={keys} />
    </div>
  );
}

interface KeyButtonProps extends ControlsProps {
  keyName: Key;
  label: string;
  icon: ReactNode;
}

function KeyButton({ keys, keyName, label, icon }: KeyButtonProps) {
  // Pointer capture keeps the release on this button even if the pointer slides off it while held.
  const press = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    keys.press(keyName);
  };

  const release = () => {
    keys.release(keyName);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <button
        type="button"
        aria-label={label}
        style={BUTTON_STYLE}
        onPointerDown={press}
        onPointerUp={release}
        onPointerCancel={release}
      >
        {icon}
      </button>
      <div style={LABEL_STYLE}>{label}</div>
    </div>
  );
}

export function tiltFor(direction: Key | null) {
  if (!direction) {
    return { x: 0, y: 0 };
  }

  const angle = DIRECTION_ANGLE[direction];

  return { x: Math.cos(angle) * KNOB_TRAVEL, y: Math.sin(angle) * KNOB_TRAVEL };
}

function angleBetween(first: number, second: number) {
  return Math.abs(Math.atan2(Math.sin(first - second), Math.cos(first - second)));
}

function nearestDirection(angle: number): Key {
  const quarter = Math.round(angle / (Math.PI / 2));

  return SECTORS[((quarter % 4) + 4) % 4];
}

export function joystickAt(offsetX: number, offsetY: number, current: Key | null): Key | null {
  const distance = Math.hypot(offsetX, offsetY);

  // Back near the center re-centers; between half and full travel keeps the direction, so jitter at the edge cannot click twice.
  if (distance < KNOB_TRAVEL / 2) {
    return null;
  }

  if (distance < KNOB_TRAVEL) {
    return current;
  }

  const angle = Math.atan2(offsetY, offsetX);
  const fromCurrent = current ? angleBetween(angle, DIRECTION_ANGLE[current]) : Math.PI;

  if (fromCurrent < Math.PI / 4 + SECTOR_STICKINESS) {
    return current;
  }

  return nearestDirection(angle);
}

function clampTilt(offsetX: number, offsetY: number) {
  const distance = Math.hypot(offsetX, offsetY);
  const scale = distance > KNOB_TRAVEL ? KNOB_TRAVEL / distance : 1;

  return { x: offsetX * scale, y: offsetY * scale };
}

function useJoystickDirection(keys: KeyRouter) {
  const [direction, setDirection] = useState(keys.joystick);

  useEffect(() => {
    const sync = () => {
      setDirection(keys.joystick);
    };

    // reset() on blur moves the joystick back to center without an input event.
    window.addEventListener('blur', sync);
    const stop = keys.onInput(sync);

    return () => {
      window.removeEventListener('blur', sync);
      stop();
    };
  }, [keys]);

  return direction;
}

function useKnobDrag(keys: KeyRouter) {
  const [dragTilt, setDragTilt] = useState<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const ring = event.currentTarget.getBoundingClientRect();
    const offsetX = event.clientX - (ring.left + ring.width / 2);
    const offsetY = event.clientY - (ring.top + ring.height / 2);

    setDragTilt(clampTilt(offsetX, offsetY));
    keys.moveJoystick(joystickAt(offsetX, offsetY, keys.joystick));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    event.currentTarget.setPointerCapture(event.pointerId);
    follow(event);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) {
      follow(event);
    }
  };

  const release = () => {
    dragging.current = false;
    setDragTilt(null);
    keys.moveJoystick(null);
  };

  return { dragTilt, handlers: { onPointerDown, onPointerMove, onPointerUp: release, onPointerCancel: release } };
}

function Joystick({ keys }: ControlsProps) {
  const direction = useJoystickDirection(keys);
  const { dragTilt, handlers } = useKnobDrag(keys);
  const tilt = dragTilt ?? tiltFor(direction);

  const arrow = (keyName: Key, label: string, symbol: string, position: CSSProperties) => (
    <button
      type="button"
      aria-label={label}
      style={{ ...ARROW_STYLE, ...position }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        keys.moveJoystick(keyName);
      }}
      onPointerUp={() => {
        keys.moveJoystick(null);
      }}
      onPointerCancel={() => {
        keys.moveJoystick(null);
      }}
    >
      {symbol}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginLeft: 24 }}>
      <div style={{ position: 'relative', width: 150, height: 150 }}>
        <div
          {...handlers}
          style={{
            position: 'absolute',
            inset: 25,
            cursor: 'grab',
            touchAction: 'none',
            border: '3px solid #222',
            borderRadius: '50%',
            background: '#f2f2f2',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: '50%',
              border: '3px solid #222',
              background: '#d8d8d8',
              transform: `translate(${tilt.x}px, ${tilt.y}px)`,
              transition: dragTilt ? 'none' : 'transform 80ms ease-out',
            }}
          />
        </div>
        {arrow('UP', 'up', '▲', { top: 0, left: 61 })}
        {arrow('DOWN', 'down', '▼', { bottom: 0, left: 61 })}
        {arrow('LEFT', 'left', '◀', { left: 0, top: 61 })}
        {arrow('RIGHT', 'right', '▶', { right: 0, top: 61 })}
      </div>
      <div style={LABEL_STYLE}>JOYSTICK</div>
    </div>
  );
}
