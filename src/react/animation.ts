import { useEffect, useRef, useState } from 'react';

export function ease(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));

  return 1 - (1 - clamped) ** 3;
}

function useFrameWhile(running: boolean): void {
  const [, setFrame] = useState(0);

  // A re-render every animation frame while moving, none once settled. The plugin paces animation frames at
  // 60 Hz, in step with motion, so each device frame samples a fresh value.
  useEffect(() => {
    if (!running) {
      return;
    }

    const handle = requestAnimationFrame(() => setFrame((frame) => frame + 1));

    return () => cancelAnimationFrame(handle);
  });
}

export function useElapsed(trigger: unknown, totalMs: number): number {
  const start = useRef({ trigger, at: Date.now() });

  if (start.current.trigger !== trigger) {
    start.current = { trigger, at: Date.now() };
  }

  const elapsed = Math.min(totalMs, Date.now() - start.current.at);
  useFrameWhile(elapsed < totalMs);

  return elapsed;
}

export function useTween(target: number, durationMs: number, initial = target): number {
  const tween = useRef({ from: initial, to: target, at: Date.now() });

  const valueAt = (now: number) => {
    const { from, to, at } = tween.current;

    return from + (to - from) * ease((now - at) / durationMs);
  };

  const now = Date.now();

  if (tween.current.to !== target) {
    tween.current = { from: valueAt(now), to: target, at: now };
  }

  const done = now - tween.current.at >= durationMs;
  useFrameWhile(!done);

  return done ? target : valueAt(now);
}
