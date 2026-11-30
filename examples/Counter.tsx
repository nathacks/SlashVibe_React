import { Box, Text, useKeys } from '@nathacks/slashvibe-react';
import { useState } from 'react';

export default function Counter() {
  const [count, setCount] = useState(0);

  useKeys({
    KEY1: () => setCount(count + 1),
    KEY2: () => setCount(count - 1),
  });

  return (
    <Box style={{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff' }}>{`count: ${count} (KEY1 +, KEY2 -)`}</Text>
    </Box>
  );
}
