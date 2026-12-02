import { Box, Text, useKeys } from '@nathacks/slashvibe-react';
import { useState } from 'react';

export default function Counter() {
  const [count, setCount] = useState(0);
  const [joystick, setJoystick] = useState('-');

  useKeys({
    KEY1: () => setCount(count + 1),
    KEY2: () => setCount(count - 1),
    UP: () => setJoystick('UP'),
    DOWN: () => setJoystick('DOWN'),
    LEFT: () => setJoystick('LEFT'),
    RIGHT: () => setJoystick('RIGHT'),
  });

  return (
    <Box
      style={{ width: '100%', height: '100%', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: '#fff' }}>{`count: ${count} (KEY1 +, KEY2 -)`}</Text>
      <Text style={{ color: '#fff' }}>{`joystick: ${joystick}`}</Text>
    </Box>
  );
}
