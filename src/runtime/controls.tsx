import { type CSSProperties, type PointerEvent, type ReactNode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { SlashVibeHost } from '../core/host';
import type { Key, KeyRouter } from '../core/keys';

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

export function mountControls(container: HTMLElement, host: SlashVibeHost) {
  createRoot(container).render(<DeviceControls keys={host.keys} />);
}

export function DeviceControls({ keys }: ControlsProps) {
  return (
    <div style={PANEL_STYLE}>
      <KeyButton keys={keys} keyName="KEY1" label="STOP" icon={STOP_ICON} />
      <KeyButton keys={keys} keyName="KEY2" label="ENTER" icon={ENTER_ICON} />
      <KeyButton keys={keys} keyName="KEY3" label="VOICE" icon={VOICE_ICON} />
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
  const tilt = useArrowTilt();

  const arrow = (keyName: Key, label: string, symbol: string, position: CSSProperties) => (
    <button
      type="button"
      aria-label={label}
      style={{ ...ARROW_STYLE, ...position }}
      onClick={() => {
        keys.click(keyName);
      }}
    >
      {symbol}
    </button>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginLeft: 24 }}>
      <div style={{ position: 'relative', width: 150, height: 150 }}>
        <div
          style={{
            position: 'absolute',
            inset: 25,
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
              transition: 'transform 80ms ease-out',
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
