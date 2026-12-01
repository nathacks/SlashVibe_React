import { useRef, useState } from 'react';

export interface ListWindow<T> {
  rows: T[];
  selected: number;
  start: number;
}

export function windowed<T extends { key: string }>(
  rows: T[],
  selectedKey: string | null,
  visible: number,
  previousStart = 0,
): ListWindow<T> {
  const selectedIndex = rows.findIndex((row) => row.key === selectedKey);
  const selected = Math.max(0, selectedIndex);

  if (rows.length <= visible) {
    return { rows, selected, start: 0 };
  }

  // The window stays put while the selection moves inside it, and scrolls only once the selection leaves it.
  const lastStart = rows.length - visible;
  const followed = Math.max(Math.min(previousStart, selected), selected - visible + 1);
  const start = Math.min(Math.max(0, followed), lastStart);

  return { rows: rows.slice(start, start + visible), selected: selected - start, start };
}

export function useWindowedList<T extends { key: string }>(rows: T[], visible: number) {
  // Kept by key, not index: the selection follows its row when the rows refresh.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const start = useRef(0);

  const view = windowed(rows, selectedKey, visible, start.current);
  start.current = view.start;
  const index = view.start + view.selected;

  const select = (by: number) => {
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + by))];

    if (next) {
      setSelectedKey(next.key);
    }
  };

  return { ...view, index, select };
}
