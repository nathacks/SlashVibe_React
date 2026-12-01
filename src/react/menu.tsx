import type { CSSProperties, ReactNode } from 'react';
import { Box, Text } from './components';
import { useKeys } from './hooks';
import { useWindowedList } from './list';

export interface MenuItem {
  key: string;
  label: string;
  detail?: string;
}

export interface MenuProps<T extends MenuItem> {
  items: T[];
  onSelect: (item: T) => void;
  onBack?: () => void;
  visible?: number;
  rowHeight?: number;
  active?: boolean;
  renderItem?: (item: T, selected: boolean) => ReactNode;
  style?: CSSProperties;
}

function DefaultRow({ item, selected }: { item: MenuItem; selected: boolean }) {
  const color = selected ? '#000' : '#fff';

  return (
    <Box style={{ flex: 1, alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
      <Text style={{ color, fontSize: 26 }}>{item.label}</Text>
      {item.detail ? <Text style={{ color: selected ? '#333' : '#8a8a8a', fontSize: 22 }}>{item.detail}</Text> : null}
    </Box>
  );
}

export function Menu<T extends MenuItem>({
  items,
  onSelect,
  onBack,
  visible = 6,
  rowHeight = 60,
  active = true,
  renderItem,
  style,
}: MenuProps<T>) {
  const list = useWindowedList(items, visible);

  const choose = () => {
    const item = items[list.index];

    if (item) {
      onSelect(item);
    }
  };

  // An inactive menu keeps its layer but binds nothing, so the keys reach the rest of the screen.
  useKeys(
    active
      ? {
          UP: { onPress: () => list.select(-1), repeat: true },
          DOWN: { onPress: () => list.select(1), repeat: true },
          KEY2: choose,
          ...(onBack ? { KEY3: onBack } : {}),
        }
      : {},
  );

  const row = (item: T, position: number) => {
    const selected = active && position === list.selected;

    return (
      <Box
        key={item.key}
        style={{
          height: rowHeight,
          alignItems: 'center',
          padding: '0 20px',
          borderRadius: 10,
          background: selected ? '#fff' : 'transparent',
        }}
      >
        {renderItem ? renderItem(item, selected) : <DefaultRow item={item} selected={selected} />}
      </Box>
    );
  };

  return <Box style={{ flexDirection: 'column', gap: 4, ...style }}>{list.rows.map(row)}</Box>;
}
