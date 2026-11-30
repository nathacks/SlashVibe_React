import { Box, Text, useKeys } from '@nathacks/slashvibe-react';
import { useRef, useState } from 'react';

// Clicks this close together are one gesture: a diagonal sends two directions at once.
const GESTURE_MS = 250;

export default function Counter() {
  const [count, setCount] = useState(0);
  const [joystick, setJoystick] = useState<string[]>([]);
  const lastClickAt = useRef(0);

  const onDirection = (direction: string) => {
    const now = Date.now();
    const sameGesture = now - lastClickAt.current < GESTURE_MS;
    lastClickAt.current = now;

    setJoystick((previous) => {
      if (sameGesture && !previous.includes(direction)) {
        return [...previous, direction];
      }

      return [direction];
    });
  };

  useKeys({
    KEY1: () => setCount(count + 1),
    KEY2: () => setCount(count - 1),
    UP: () => onDirection('UP'),
    DOWN: () => onDirection('DOWN'),
    LEFT: () => onDirection('LEFT'),
    RIGHT: () => onDirection('RIGHT'),
  });

  const joystickText = joystick.length > 0 ? joystick.join(' + ') : '-';

  return (
    <Box
      style={{ width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: '#fff' }}>{`count: ${count} (KEY1 +, KEY2 -)`}</Text>
      <Text style={{ color: '#fff' }}>{`joystick: ${joystickText}`}</Text>
    </Box>
  );
}
