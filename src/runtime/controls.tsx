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

const ARROW_DIRECTION: Record<string, { x: number; y: number }> = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
};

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

export function tiltFor(heldArrows: string[]) {
  let x = 0;
  let y = 0;

  for (const code of heldArrows) {
    x += ARROW_DIRECTION[code].x;
    y += ARROW_DIRECTION[code].y;
  }

  // A diagonal goes as far as a straight push, like a round joystick gate.
  const length = Math.hypot(x, y) || 1;

  return { x: (x / length) * KNOB_TRAVEL, y: (y / length) * KNOB_TRAVEL };
}

// sin(22.5°): splits the gate into 8 sectors, so a diagonal push holds both of its directions.
const DIAGONAL_RATIO = Math.sin(Math.PI / 8);

const NO_DIRECTIONS: Key[] = [];

export interface DragStep {
  tilt: { x: number; y: number };
  clicks: Key[];
  fired: Key[];
}

export function dragStep(offsetX: number, offsetY: number, fired: Key[]): DragStep {
  const distance = Math.hypot(offsetX, offsetY);
  const scale = distance > KNOB_TRAVEL ? KNOB_TRAVEL / distance : 1;
  const tilt = { x: offsetX * scale, y: offsetY * scale };

  // Back near the center re-arms the joystick; half the travel avoids a double click from jitter at the edge.
  if (distance < KNOB_TRAVEL / 2) {
    return { tilt, clicks: NO_DIRECTIONS, fired: NO_DIRECTIONS };
  }

  if (distance < KNOB_TRAVEL) {
    return { tilt, clicks: NO_DIRECTIONS, fired };
  }

  const directions = directionsAt(offsetX, offsetY, distance);
  const clicks = directions.filter((direction) => !fired.includes(direction));

  return { tilt, clicks, fired: directions };
}

function directionsAt(offsetX: number, offsetY: number, distance: number): Key[] {
  const directions: Key[] = [];
  const threshold = distance * DIAGONAL_RATIO;

  if (Math.abs(offsetY) >= threshold) {
    directions.push(offsetY > 0 ? 'DOWN' : 'UP');
  }

  if (Math.abs(offsetX) >= threshold) {
    directions.push(offsetX > 0 ? 'RIGHT' : 'LEFT');
  }

  return directions;
}

function useKnobDrag(keys: KeyRouter) {
  const [dragTilt, setDragTilt] = useState<{ x: number; y: number } | null>(null);
  const fired = useRef<Key[]>(NO_DIRECTIONS);
  const dragging = useRef(false);

  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const ring = event.currentTarget.getBoundingClientRect();
    const offsetX = event.clientX - (ring.left + ring.width / 2);
    const offsetY = event.clientY - (ring.top + ring.height / 2);

    const step = dragStep(offsetX, offsetY, fired.current);
    const released = fired.current.filter((direction) => !step.fired.includes(direction));
    fired.current = step.fired;
    setDragTilt(step.tilt);

    // A direction stays held while the knob stays at the edge, so hold and repeat work as with the stick.
    for (const direction of released) {
      keys.release(direction);
    }
    for (const direction of step.clicks) {
      keys.press(direction);
    }
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    follow(event);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) {
      follow(event);
    }
  };

  const release = () => {
    for (const direction of fired.current) {
      keys.release(direction);
    }

    dragging.current = false;
    fired.current = NO_DIRECTIONS;
    setDragTilt(null);
  };

  return { dragTilt, handlers: { onPointerDown, onPointerMove, onPointerUp: release, onPointerCancel: release } };
}

function useArrowTilt() {
  const [heldArrows, setHeldArrows] = useState<string[]>([]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (ARROW_DIRECTION[event.code]) {
        setHeldArrows((held) => (held.includes(event.code) ? held : [...held, event.code]));
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      setHeldArrows((held) => held.filter((code) => code !== event.code));
    };

    // A key released while the tab is in the background never sends its keyup.
    const onBlur = () => {
      setHeldArrows([]);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  return tiltFor(heldArrows);
}

function Joystick({ keys }: ControlsProps) {
  const arrowTilt = useArrowTilt();
  const { dragTilt, handlers } = useKnobDrag(keys);
  const tilt = dragTilt ?? arrowTilt;

  const arrow = (keyName: Key, label: string, symbol: string, position: CSSProperties) => (
    <button
      type="button"
      aria-label={label}
      style={{ ...ARROW_STYLE, ...position }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        keys.press(keyName);
      }}
      onPointerUp={() => {
        keys.release(keyName);
      }}
      onPointerCancel={() => {
        keys.release(keyName);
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
