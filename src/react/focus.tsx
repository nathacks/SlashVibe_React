import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { useKeys } from './hooks';

interface FocusContextValue {
  focused: string | null;
  register(id: string): () => void;
  focus(id: string): void;
}

const FocusContext = createContext<FocusContextValue | null>(null);

export function FocusGroup({
  axis = 'horizontal',
  children,
}: {
  axis?: 'horizontal' | 'vertical';
  children: ReactNode;
}) {
  // In registration order, which is render order: the joystick walks them like the screen reads.
  const [ids, setIds] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);

  const focused = chosen !== null && ids.includes(chosen) ? chosen : (ids[0] ?? null);

  const move = (by: number) => {
    const index = focused === null ? 0 : ids.indexOf(focused);
    const next = ids[Math.min(ids.length - 1, Math.max(0, index + by))];

    if (next !== undefined) {
      setChosen(next);
    }
  };

  const previous = { onPress: () => move(-1), repeat: true };
  const next = { onPress: () => move(1), repeat: true };
  useKeys(axis === 'horizontal' ? { LEFT: previous, RIGHT: next } : { UP: previous, DOWN: next });

  const register = useCallback((id: string) => {
    setIds((current) => (current.includes(id) ? current : [...current, id]));

    return () => setIds((current) => current.filter((candidate) => candidate !== id));
  }, []);

  return <FocusContext.Provider value={{ focused, register, focus: setChosen }}>{children}</FocusContext.Provider>;
}

export function useFocus(id: string) {
  const group = useContext(FocusContext);

  if (!group) {
    throw new Error('useFocus: render inside <FocusGroup>');
  }

  const { register } = group;

  useEffect(() => register(id), [register, id]);

  return { focused: group.focused === id, focus: () => group.focus(id) };
}
