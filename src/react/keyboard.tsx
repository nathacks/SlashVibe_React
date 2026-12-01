import { useState } from 'react';
import { Box, Text } from './components';
import { useKeys } from './hooks';

export type KeyboardAction = 'shift' | 'space' | 'delete' | 'done';

export type KeyboardCell = string | KeyboardAction;

export interface KeyboardCursor {
  row: number;
  column: number;
}

const ACTIONS: KeyboardAction[] = ['shift', 'space', 'delete', 'done'];

export const KEYBOARD_ROWS: KeyboardCell[][] = [
  [...'1234567890'],
  [...'qwertyuiop'],
  [...'asdfghjkl-'],
  [...'zxcvbnm_.@'],
  ACTIONS,
];

const ACTION_LABELS: Record<KeyboardAction, string> = {
  shift: 'ABC',
  space: 'space',
  delete: 'del',
  done: 'OK',
};

export function moveCursor(cursor: KeyboardCursor, rowStep: number, columnStep: number): KeyboardCursor {
  const row = Math.min(KEYBOARD_ROWS.length - 1, Math.max(0, cursor.row + rowStep));
  const fromLength = KEYBOARD_ROWS[cursor.row].length;
  const toLength = KEYBOARD_ROWS[row].length;

  // Rows have different widths: going up or down lands on the cell under the middle of the current one.
  const middle = (cursor.column + 0.5) / fromLength;
  const column = row === cursor.row ? cursor.column : Math.floor(middle * toLength);
  const moved = Math.min(toLength - 1, Math.max(0, column + columnStep));

  return { row, column: moved };
}

function isAction(cell: KeyboardCell): cell is KeyboardAction {
  return (ACTIONS as string[]).includes(cell);
}

export interface OnScreenKeyboardProps {
  initial?: string;
  title?: string;
  maxLength?: number;
  onSubmit: (text: string) => void;
  onCancel?: () => void;
}

export function OnScreenKeyboard({ initial = '', title, maxLength = 256, onSubmit, onCancel }: OnScreenKeyboardProps) {
  const [text, setText] = useState(initial);
  const [cursor, setCursor] = useState<KeyboardCursor>({ row: 1, column: 0 });
  const [upper, setUpper] = useState(false);

  const type = (character: string) => {
    if (text.length < maxLength) {
      setText(text + character);
    }
  };

  const erase = () => setText(text.slice(0, -1));

  const activate = () => {
    const cell = KEYBOARD_ROWS[cursor.row][cursor.column];

    if (cell === 'shift') {
      setUpper(!upper);
    } else if (cell === 'space') {
      type(' ');
    } else if (cell === 'delete') {
      erase();
    } else if (cell === 'done') {
      onSubmit(text);
    } else {
      type(upper ? cell.toUpperCase() : cell);
    }
  };

  const step = (rowStep: number, columnStep: number) => ({
    onPress: () => setCursor((current) => moveCursor(current, rowStep, columnStep)),
    repeat: true,
  });

  // STOP erases like a backspace; held, it leaves the keyboard.
  const stop = onCancel ? { onPress: erase, onHold: onCancel } : erase;

  useKeys(
    { UP: step(-1, 0), DOWN: step(1, 0), LEFT: step(0, -1), RIGHT: step(0, 1), KEY2: activate, KEY3: stop },
    { modal: true },
  );

  const cell = (value: KeyboardCell, row: number, column: number) => {
    const selected = row === cursor.row && column === cursor.column;
    const label = isAction(value) ? ACTION_LABELS[value] : upper ? value.toUpperCase() : value;

    return (
      <Box
        key={`${row}-${column}`}
        style={{
          flex: 1,
          height: 58,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 8,
          background: selected ? '#fff' : '#1e1e1e',
        }}
      >
        <Text style={{ color: selected ? '#000' : '#fff', fontSize: isAction(value) ? 22 : 28 }}>{label}</Text>
      </Box>
    );
  };

  const row = (cells: KeyboardCell[], index: number) => (
    <Box key={index} style={{ gap: 6 }}>
      {cells.map((value, column) => cell(value, index, column))}
    </Box>
  );

  return (
    <Box style={{ width: '100%', height: '100%', flexDirection: 'column', gap: 6, padding: 16, background: '#000' }}>
      {title ? <Text style={{ color: '#8a8a8a', fontSize: 20 }}>{title}</Text> : null}
      <Box style={{ height: 56, alignItems: 'center', padding: '0 16px', borderRadius: 8, background: '#161616' }}>
        <Text style={{ color: '#fff', fontSize: 28 }}>{`${text}|`}</Text>
      </Box>
      {KEYBOARD_ROWS.map(row)}
    </Box>
  );
}
