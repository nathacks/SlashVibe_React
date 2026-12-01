import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Box, Text } from './components';
import { useKeys } from './hooks';

export type Tone = 'normal' | 'accent' | 'success' | 'warning' | 'error';

export const TONE_COLORS: Record<Tone, string> = {
  normal: '#ffffff',
  accent: '#5b9cf0',
  success: '#4caf50',
  warning: '#f5a623',
  error: '#e05545',
};

const MUTED = '#8a8a8a';
const TRACK = '#2a2a2a';
const PANEL = '#161616';

export function ProgressBar({ value, tone = 'accent', style }: { value: number; tone?: Tone; style?: CSSProperties }) {
  const clamped = Math.min(1, Math.max(0, value));

  return (
    <Box style={{ width: '100%', height: 12, borderRadius: 6, background: TRACK, overflow: 'hidden', ...style }}>
      <Box style={{ width: `${clamped * 100}%`, height: '100%', background: TONE_COLORS[tone] }} />
    </Box>
  );
}

function useStep(everyMs: number, steps: number): number {
  const [step, setStep] = useState(0);

  // A timer, not animation frames: three dots need a few frames per second, not sixty.
  useEffect(() => {
    const timer = setInterval(() => setStep((current) => (current + 1) % steps), everyMs);

    return () => clearInterval(timer);
  }, [everyMs, steps]);

  return step;
}

export function Spinner({ size = 16, tone = 'normal' }: { size?: number; tone?: Tone }) {
  const step = useStep(250, 3);

  const dot = (index: number) => (
    <Box
      key={index}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        background: TONE_COLORS[tone],
        opacity: index === step ? 1 : 0.3,
      }}
    />
  );

  return <Box style={{ gap: size / 2, alignItems: 'center' }}>{[0, 1, 2].map(dot)}</Box>;
}

export function StatusMessage({ tone = 'normal', children }: { tone?: Tone; children: ReactNode }) {
  const color = TONE_COLORS[tone];

  return (
    <Box
      style={{
        alignItems: 'center',
        gap: 14,
        padding: '12px 20px',
        borderRadius: 12,
        background: PANEL,
        borderLeft: `6px solid ${color}`,
      }}
    >
      <Text style={{ color: '#fff', fontSize: 24 }}>{children}</Text>
    </Box>
  );
}

export interface Toast {
  text: string;
  tone: Tone;
}

export function useToast(durationMs = 2000) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  const show = (text: string, tone: Tone = 'normal') => {
    clearTimeout(timer.current);
    setToast({ text, tone });
    timer.current = setTimeout(() => setToast(null), durationMs);
  };

  return { toast, show };
}

export interface ConfirmProps {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: Tone;
  onConfirm: () => void;
  onCancel: () => void;
}

function Hint({ keyName, label, color }: { keyName: string; label: string; color: string }) {
  return (
    <Box style={{ alignItems: 'center', gap: 10 }}>
      <Text style={{ color, fontSize: 18, fontWeight: 700, letterSpacing: 1 }}>{keyName}</Text>
      <Text style={{ color: '#fff', fontSize: 22 }}>{label}</Text>
    </Box>
  );
}

export function Confirm({
  title,
  message,
  confirmLabel = 'OK',
  cancelLabel = 'Cancel',
  tone = 'normal',
  onConfirm,
  onCancel,
}: ConfirmProps) {
  // Modal: the screen underneath gets no key while the question is open.
  useKeys({ KEY2: onConfirm, KEY3: onCancel }, { modal: true });

  return (
    <Box
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.7)',
      }}
    >
      <Box
        style={{
          flexDirection: 'column',
          gap: 18,
          width: 560,
          padding: 32,
          borderRadius: 20,
          background: PANEL,
          border: `2px solid ${TONE_COLORS[tone]}`,
        }}
      >
        <Text style={{ color: '#fff', fontSize: 32, fontWeight: 700 }}>{title}</Text>
        {message ? <Text style={{ color: MUTED, fontSize: 22, whiteSpace: 'normal' }}>{message}</Text> : null}
        <Box style={{ justifyContent: 'flex-end', gap: 32, marginTop: 8 }}>
          <Hint keyName="STOP" label={cancelLabel} color={TONE_COLORS.error} />
          <Hint keyName="ENTER" label={confirmLabel} color={TONE_COLORS.success} />
        </Box>
      </Box>
    </Box>
  );
}
