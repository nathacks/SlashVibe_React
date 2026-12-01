import { type CSSProperties, useEffect, useRef } from 'react';
import type { ListNode, ViewNode, ViewTone } from '../core/view';
import { Box, Text } from './components';
import { useHost } from './context';
import { windowed } from './list';

export function DeviceView({ tree, onSelect }: { tree: ViewNode; onSelect?: (index: number) => void }) {
  const { view } = useHost();

  // By content, not identity: a screen rebuilds its tree on every render, the device only needs changes.
  const json = JSON.stringify(tree);

  useEffect(() => {
    view.render(JSON.parse(json));
  }, [view, json]);

  useEffect(() => () => view.render(null), [view]);

  const latestOnSelect = useRef(onSelect);
  latestOnSelect.current = onSelect;

  useEffect(() => view.onSelect((index) => latestOnSelect.current?.(index)), [view]);

  return null;
}

// The app's native style, as close as the preview can draw it: the app uses Space Grotesk and its own icons.
const TONES: Record<ViewTone, string> = {
  normal: '#FCFCFB',
  accent: '#72FF47',
  warning: '#FEE62A',
  error: '#FF5473',
};

const GRAY = '#8E8E8E';
const CARD = '#1C1C1E';
const MARGIN = 30;
const LIST_ROWS = 4;
const TEXT_SIZES = { title: 44, body: 28, caption: 22 };

function toneColor(tone: ViewTone | undefined, muted = false): string {
  if (!tone || !(tone in TONES) || tone === 'normal') {
    return muted ? GRAY : TONES.normal;
  }

  return TONES[tone];
}

function clock(node: { until?: string; since?: string }): string {
  const target = Date.parse(node.until ?? node.since ?? '');

  if (Number.isNaN(target)) {
    return '00:00';
  }

  const seconds = Math.max(0, Math.floor((node.until ? target - Date.now() : Date.now() - target) / 1000));
  const minutes = String(Math.floor(seconds / 60)).padStart(2, '0');

  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

function ListView({ node }: { node: ListNode }) {
  const items = (node.items ?? []).map((item, index) => ({ ...item, key: String(index) }));
  const list = windowed(items, String(node.selected ?? 0), LIST_ROWS);

  const row = (item: (typeof items)[number], position: number) => {
    const selected = position === list.selected;
    const color = toneColor(item.tone, true);

    return (
      <Box
        key={item.key}
        style={{
          height: 80,
          alignItems: 'center',
          gap: 16,
          padding: '0 24px',
          borderRadius: 16,
          background: CARD,
          border: `2px solid ${selected ? TONES.normal : CARD}`,
        }}
      >
        {item.caption ? (
          <Box style={{ alignItems: 'center', gap: 10, width: 170 }}>
            <Box style={{ width: 12, height: 12, borderRadius: 6, background: color }} />
            <Text style={{ color, fontSize: 18, textTransform: 'uppercase' }}>{item.caption}</Text>
          </Box>
        ) : null}
        <Text style={{ color: TONES.normal, fontSize: 28, fontWeight: selected ? 700 : 400 }}>{item.title ?? ''}</Text>
      </Box>
    );
  };

  return <Box style={{ alignSelf: 'stretch', flexDirection: 'column', gap: 18 }}>{list.rows.map(row)}</Box>;
}

function Ring({ value }: { value: number }) {
  const radius = 60;
  const length = 2 * Math.PI * radius;

  return (
    <svg width="140" height="140" viewBox="0 0 140 140" aria-hidden="true">
      <circle cx="70" cy="70" r={radius} fill="none" stroke="#2A2A2A" strokeWidth="14" />
      <circle
        cx="70"
        cy="70"
        r={radius}
        fill="none"
        stroke={TONES.accent}
        strokeWidth="14"
        strokeDasharray={`${length * value} ${length}`}
        transform="rotate(-90 70 70)"
      />
    </svg>
  );
}

function NodeView({ node }: { node: ViewNode }) {
  switch (node.type) {
    case 'stack': {
      const horizontal = node.axis === 'horizontal';
      const style: CSSProperties = {
        flexDirection: horizontal ? 'row' : 'column',
        alignItems: horizontal ? 'center' : 'flex-start',
        gap: Math.min(200, Math.max(0, node.spacing ?? 12)),
      };

      return (
        <Box style={style}>
          {(node.children ?? []).map((child, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a tree has no ids; position is its identity.
            <NodeView key={index} node={child} />
          ))}
        </Box>
      );
    }

    case 'text': {
      const size = TEXT_SIZES[node.style ?? 'body'];
      const color = toneColor(node.tone, node.style === 'caption');

      return (
        <Text style={{ color, fontSize: size, whiteSpace: 'normal', maxHeight: size * 2.6 }}>{node.text ?? ''}</Text>
      );
    }

    case 'list':
      return <ListView node={node} />;

    case 'stat':
      return (
        <Box style={{ alignItems: 'flex-end', gap: 12 }}>
          <Text style={{ color: TONES.normal, fontSize: 72 }}>{String(node.value ?? '')}</Text>
          <Text style={{ color: GRAY, fontSize: 24, marginBottom: 12 }}>{node.label ?? ''}</Text>
        </Box>
      );

    case 'progress': {
      const value = Math.min(1, Math.max(0, node.value ?? 0));

      if (node.style === 'ring') {
        return <Ring value={value} />;
      }

      return (
        <Box style={{ alignSelf: 'stretch', height: 14, borderRadius: 7, background: '#2A2A2A' }}>
          <Box style={{ width: `${value * 100}%`, height: 14, borderRadius: 7, background: TONES.accent }} />
        </Box>
      );
    }

    case 'timer':
      return <Text style={{ color: TONES.normal, fontSize: node.style === 'large' ? 120 : 56 }}>{clock(node)}</Text>;

    case 'icon':
      return (
        <Box
          style={{
            width: 48,
            height: 48,
            alignItems: 'center',
            justifyContent: 'center',
            border: `2px dashed ${TONES.normal}`,
            borderRadius: 8,
          }}
        >
          <Text style={{ color: TONES.normal, fontSize: 16 }}>{(node.name ?? '?').slice(0, 2)}</Text>
        </Box>
      );

    case 'image':
      return (
        <Box
          style={{
            width: 728,
            height: 300,
            alignItems: 'center',
            justifyContent: 'center',
            border: `2px dashed ${GRAY}`,
            borderRadius: 12,
          }}
        >
          <Text style={{ color: GRAY, fontSize: 20 }}>{node.path}</Text>
        </Box>
      );

    case 'hints':
      return (
        <Box style={{ position: 'absolute', left: MARGIN, right: MARGIN, bottom: MARGIN, gap: 28 }}>
          {(node.items ?? []).map((hint, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: hints have no ids; position is their identity.
            <Box key={index} style={{ alignItems: 'center', gap: 10 }}>
              <Box style={{ padding: '4px 10px', borderRadius: 6, background: TONES.accent }}>
                <Text style={{ color: '#000', fontSize: 18, fontWeight: 700 }}>{hint.key ?? ''}</Text>
              </Box>
              <Text style={{ color: TONES.normal, fontSize: 22 }}>{hint.label ?? ''}</Text>
            </Box>
          ))}
        </Box>
      );

    default:
      return null;
  }
}

export function ViewScreen({ tree }: { tree: ViewNode }) {
  return (
    <Box
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        boxSizing: 'border-box',
        padding: MARGIN,
        flexDirection: 'column',
        background: '#000',
      }}
    >
      <NodeView node={tree} />
    </Box>
  );
}
