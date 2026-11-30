import { createContext, createElement, type ReactElement, type ReactNode } from 'react';
import Reconciler from 'react-reconciler';
import { DefaultEventPriority, LegacyRoot } from 'react-reconciler/constants';

export interface HostElement {
  type: string;
  props: Record<string, unknown>;
  children: HostNode[];
}

export interface HostText {
  text: string;
}

export type HostNode = HostElement | HostText;

export interface Container {
  children: HostNode[];
  onCommit: () => void;
}

function removeFrom(list: HostNode[], child: HostNode): void {
  const index = list.indexOf(child);

  if (index >= 0) {
    list.splice(index, 1);
  }
}

function appendTo(list: HostNode[], child: HostNode): void {
  removeFrom(list, child);
  list.push(child);
}

function insertBefore(list: HostNode[], child: HostNode, before: HostNode): void {
  removeFrom(list, child);

  const index = list.indexOf(before);
  list.splice(index, 0, child);
}

function ownProps(props: Record<string, unknown>): Record<string, unknown> {
  const { children, ...rest } = props;

  return rest;
}

let updatePriority = DefaultEventPriority;

const config: any = {
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: true,
  noTimeout: -1,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  supportsMicrotasks: true,
  scheduleMicrotask: queueMicrotask,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null),

  createInstance: (type: string, props: Record<string, unknown>): HostElement => ({
    type,
    props: ownProps(props),
    children: [],
  }),

  createTextInstance: (text: string): HostText => ({ text }),

  appendInitialChild: (parent: HostElement, child: HostNode) => {
    parent.children.push(child);
  },

  appendChild: (parent: HostElement, child: HostNode) => {
    appendTo(parent.children, child);
  },

  appendChildToContainer: (container: Container, child: HostNode) => {
    appendTo(container.children, child);
  },

  insertBefore: (parent: HostElement, child: HostNode, before: HostNode) => {
    insertBefore(parent.children, child, before);
  },

  insertInContainerBefore: (container: Container, child: HostNode, before: HostNode) => {
    insertBefore(container.children, child, before);
  },

  removeChild: (parent: HostElement, child: HostNode) => {
    removeFrom(parent.children, child);
  },

  removeChildFromContainer: (container: Container, child: HostNode) => {
    removeFrom(container.children, child);
  },

  clearContainer: (container: Container) => {
    container.children = [];
  },

  commitUpdate: (instance: HostElement, _type: string, _oldProps: unknown, newProps: Record<string, unknown>) => {
    instance.props = ownProps(newProps);
  },

  commitTextUpdate: (textInstance: HostText, _oldText: string, newText: string) => {
    textInstance.text = newText;
  },

  prepareForCommit: () => null,
  resetAfterCommit: (container: Container) => container.onCommit(),

  setCurrentUpdatePriority: (priority: number) => {
    updatePriority = priority;
  },
  getCurrentUpdatePriority: () => updatePriority,
  resolveUpdatePriority: () => updatePriority || DefaultEventPriority,

  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,
  getRootHostContext: () => ({}),
  getChildHostContext: (parentContext: object) => parentContext,
  getPublicInstance: (instance: HostNode) => instance,
  preparePortalMount: () => {},
  resetTextContent: () => {},
  commitMount: () => {},
  hideInstance: () => {},
  unhideInstance: () => {},
  hideTextInstance: () => {},
  unhideTextInstance: () => {},
  detachDeletedInstance: () => {},
  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur: () => {},
  afterActiveInstanceBlur: () => {},
  prepareScopeUpdate: () => {},
  getInstanceFromScope: () => null,
  resetFormInstance: () => {},
  requestPostPaintCallback: () => {},
  shouldAttemptEagerTransition: () => false,
  trackSchedulerEvent: () => {},
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => {},
  suspendInstance: () => {},
  waitForCommitToBeReady: () => null,
};

const renderer = Reconciler(config);

export function createRoot(onCommit: (children: HostNode[]) => void) {
  const container: Container = {
    children: [],
    onCommit: () => onCommit(container.children),
  };

  const reportError = (error: unknown) => console.error(error);

  const root = renderer.createContainer(
    container,
    LegacyRoot,
    null, // hydrationCallbacks
    false, // isStrictMode
    null, // concurrentUpdatesByDefaultOverride
    '', // identifierPrefix
    reportError, // onUncaughtError
    reportError, // onCaughtError
    reportError, // onRecoverableError
    () => {}, // onDefaultTransitionIndicator
    null, // transitionCallbacks
  );

  return {
    render(element: ReactNode) {
      renderer.updateContainer(element, root, null, null);
    },

    unmount() {
      renderer.updateContainer(null, root, null, null);
    },
  };
}

export function toElement(nodes: HostNode[]): ReactElement | null {
  if (nodes.length !== 1 || 'text' in nodes[0]) {
    return null;
  }

  return toReactNode(nodes[0]) as ReactElement;
}

function toReactNode(node: HostNode): ReactNode {
  if ('text' in node) {
    return node.text;
  }

  // Satori only reads plain data: leave out event handlers, `key` and `ref`.
  const props: Record<string, unknown> = {};

  for (const [name, value] of Object.entries(node.props)) {
    const isPlainData = typeof value !== 'function' && name !== 'key' && name !== 'ref';

    if (isPlainData) {
      props[name] = value;
    }
  }

  const children = node.children.map(toReactNode);

  return createElement(node.type, props, ...children);
}
