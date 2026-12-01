import type { ReactElement, ReactNode } from 'react';
import { KeyRouter } from '../core/keys';
import { createDomRoot, DomKeyRouter } from './dom';
import { createRoot, type HostNode, toElement } from './reconciler';
import { toScreen } from './translate';

export type Renderer = 'dom' | 'reconciler';

export const RENDERER_KEY = Symbol.for('slashvibe-react.renderer');

export interface ScreenRoot {
  render(element: ReactNode): void;
  unmount(): void;
  screen(): ReactElement | null;
  text(): string;
}

export function builtRenderer(): Renderer {
  const chosen = (globalThis as Record<symbol, unknown>)[RENDERER_KEY];

  return chosen === 'reconciler' ? 'reconciler' : 'dom';
}

export function createKeyRouter(renderer: Renderer): KeyRouter {
  // Only the DOM runtime turns device keys into keyboard events: the reconciler has no document to send them to.
  return renderer === 'dom' ? new DomKeyRouter() : new KeyRouter();
}

export function createScreenRoot(renderer: Renderer, onChange: () => void): ScreenRoot {
  if (renderer === 'reconciler') {
    return reconcilerRoot(onChange);
  }

  return domRoot(onChange);
}

function domRoot(onChange: () => void): ScreenRoot {
  const root = createDomRoot(onChange);

  return {
    render: (element) => root.render(element),
    unmount: () => root.unmount(),
    screen: () => toScreen(root.container),
    text: () => root.container.innerHTML,
  };
}

function reconcilerRoot(onChange: () => void): ScreenRoot {
  let latest: HostNode[] = [];

  const root = createRoot((children) => {
    latest = children;
    onChange();
  });

  return {
    render: (element) => root.render(element),
    unmount: () => root.unmount(),
    screen: () => toElement(latest),
    text: () => JSON.stringify(latest),
  };
}
