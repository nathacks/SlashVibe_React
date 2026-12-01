import type { KeyRouter } from './keys';
import { createSignal, type Watched } from './signal';

export type ViewTone = 'normal' | 'accent' | 'warning' | 'error';

export interface StackNode {
  type: 'stack';
  axis?: 'vertical' | 'horizontal';
  spacing?: number;
  children?: ViewNode[];
}

export interface TextNode {
  type: 'text';
  text?: string;
  style?: 'title' | 'body' | 'caption';
  tone?: ViewTone;
}

export interface ListItem {
  title?: string;
  caption?: string;
  tone?: ViewTone;
}

export interface ListNode {
  type: 'list';
  items?: ListItem[];
  selected?: number;
}

export interface StatNode {
  type: 'stat';
  value?: string | number;
  label?: string;
}

export interface ProgressNode {
  type: 'progress';
  value?: number;
  style?: 'ring';
}

export interface TimerNode {
  type: 'timer';
  until?: string;
  since?: string;
  style?: 'large';
}

export interface IconNode {
  type: 'icon';
  name?: string;
}

export interface ImageNode {
  type: 'image';
  path: string;
}

export interface KeyHint {
  key?: string;
  label?: string;
}

export interface HintsNode {
  type: 'hints';
  items?: KeyHint[];
}

export type ViewNode =
  | StackNode
  | TextNode
  | ListNode
  | StatNode
  | ProgressNode
  | TimerNode
  | IconNode
  | ImageNode
  | HintsNode;

// The app's limits: past one it rejects the whole tree with `invalidView`.
export const VIEW_LIMITS = { nodes: 200, listItems: 50, textLength: 500 } as const;

const VIEW_TYPES = ['stack', 'text', 'list', 'stat', 'progress', 'timer', 'icon', 'image', 'hints'];

export function findList(node: ViewNode | null, trail: number[] = []): { node: ListNode; key: string } | null {
  if (!node) {
    return null;
  }

  if (node.type === 'list') {
    return { node, key: trail.join('.') };
  }

  if (node.type !== 'stack') {
    return null;
  }

  const children = node.children ?? [];

  for (let index = 0; index < children.length; index += 1) {
    const found = findList(children[index], [...trail, index]);

    if (found) {
      return found;
    }
  }

  return null;
}

function withSelected(tree: ViewNode, list: ListNode, selected: number): ViewNode {
  if (tree === list) {
    return { ...list, selected };
  }

  if (tree.type === 'stack' && tree.children) {
    return { ...tree, children: tree.children.map((child) => withSelected(child, list, selected)) };
  }

  return tree;
}

function strings(node: ViewNode): string[] {
  switch (node.type) {
    case 'text':
      return [node.text ?? ''];
    case 'list':
      return (node.items ?? []).flatMap((item) => [item.title ?? '', item.caption ?? '']);
    case 'stat':
      return [String(node.value ?? ''), node.label ?? ''];
    case 'hints':
      return (node.items ?? []).flatMap((item) => [item.key ?? '', item.label ?? '']);
    default:
      return [];
  }
}

export function viewProblems(tree: ViewNode): string[] {
  const problems: string[] = [];
  let nodes = 0;

  const visit = (node: ViewNode) => {
    nodes += 1;

    if (!VIEW_TYPES.includes(node.type)) {
      problems.push(`unknown component "${node.type}"`);
      return;
    }

    const items = node.type === 'list' || node.type === 'hints' ? (node.items ?? []) : [];
    if (items.length > VIEW_LIMITS.listItems) {
      problems.push(`a ${node.type} has ${items.length} items (at most ${VIEW_LIMITS.listItems})`);
    }

    for (const text of strings(node)) {
      if (text.length > VIEW_LIMITS.textLength) {
        problems.push(`a text has ${text.length} characters (at most ${VIEW_LIMITS.textLength})`);
      }
    }

    if (node.type === 'image' && (node.path.startsWith('/') || node.path.startsWith('~') || node.path.includes('..'))) {
      problems.push(`the image "${node.path}" leaves the plugin directory`);
    }

    if (node.type === 'stack') {
      node.children?.forEach(visit);
    }
  };

  visit(tree);

  if (nodes > VIEW_LIMITS.nodes) {
    problems.push(`the tree has ${nodes} nodes (at most ${VIEW_LIMITS.nodes})`);
  }

  return problems;
}

export interface DeviceView {
  tree: Watched<ViewNode | null>;
  render(tree: ViewNode | null): void;
  onSelect(listener: (index: number) => void): () => void;
}

export function createViewEmulator(
  keys: KeyRouter,
  warn: (message: string) => void,
): DeviceView & { hasList(): boolean } {
  // What the device draws: the plugin's tree with the row the joystick picked, as the app's library sends it.
  const shown = createSignal<ViewNode | null>(null);
  const listeners = new Set<(index: number) => void>();

  let source: ViewNode | null = null;
  const selected = new Map<string, number>();
  const declared = new Map<string, number>();

  const show = () => {
    const found = findList(source);

    if (!source || !found) {
      shown.set(source);
      return;
    }

    const count = found.node.items?.length ?? 0;
    const current = Math.min(Math.max(selected.get(found.key) ?? 0, 0), Math.max(0, count - 1));
    selected.set(found.key, current);

    shown.set(found.node.selected === current ? source : withSelected(source, found.node, current));
  };

  const move = (by: number) => {
    const found = findList(source);

    if (!found) {
      return;
    }

    const count = found.node.items?.length ?? 0;
    const current = selected.get(found.key) ?? 0;
    const next = Math.min(Math.max(current + by, 0), Math.max(0, count - 1));

    if (next !== current) {
      selected.set(found.key, next);
      show();

      for (const listener of listeners) {
        listener(next);
      }
    }
  };

  // Up and down move the list and never reach the screen's keys, like on the device.
  keys.intercept = (key, pressed) => {
    if ((key !== 'UP' && key !== 'DOWN') || !findList(source)) {
      return false;
    }

    if (pressed) {
      move(key === 'UP' ? -1 : 1);
    }

    return true;
  };

  return {
    tree: shown,

    render(tree) {
      source = tree;

      for (const problem of tree ? viewProblems(tree) : []) {
        warn(`view rejected on the device: ${problem}`);
      }

      // A new `selected` from the plugin moves the selection; the same one resent keeps the joystick's row.
      const found = findList(tree);
      const value = found?.node.selected;
      if (found && typeof value === 'number' && value !== declared.get(found.key)) {
        declared.set(found.key, value);
        selected.set(found.key, value);
      }

      show();
    },

    onSelect(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    hasList: () => findList(source) !== null,
  };
}
