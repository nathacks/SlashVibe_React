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

const insert = (list: HostNode[], child: HostNode, before: HostNode) => {
  const at = list.indexOf(child);
  if (at >= 0) list.splice(at, 1);
  list.splice(list.indexOf(before), 0, child);
};
const remove = (list: HostNode[], child: HostNode) => {
  const at = list.indexOf(child);
  if (at >= 0) list.splice(at, 1);
};
const append = (list: HostNode[], child: HostNode) => {
  remove(list, child);
  list.push(child);
};
const ownProps = ({ children, ...rest }: Record<string, unknown>) => rest;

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
  appendInitialChild: (parent: HostElement, child: HostNode) => parent.children.push(child),
  appendChild: (parent: HostElement, child: HostNode) => append(parent.children, child),
  appendChildToContainer: (c: Container, child: HostNode) => append(c.children, child),
  insertBefore: (parent: HostElement, child: HostNode, before: HostNode) => insert(parent.children, child, before),
  insertInContainerBefore: (c: Container, child: HostNode, before: HostNode) => insert(c.children, child, before),
  removeChild: (parent: HostElement, child: HostNode) => remove(parent.children, child),
  removeChildFromContainer: (c: Container, child: HostNode) => remove(c.children, child),
  clearContainer: (c: Container) => {
    c.children = [];
  },
  commitUpdate: (instance: HostElement, _type: string, _old: unknown, next: Record<string, unknown>) => {
    instance.props = ownProps(next);
  },
  commitTextUpdate: (text: HostText, _old: string, next: string) => {
    text.text = next;
  },
  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,
  getRootHostContext: () => ({}),
  getChildHostContext: (parent: object) => parent,
  getPublicInstance: (instance: HostNode) => instance,
  prepareForCommit: () => null,
  resetAfterCommit: (c: Container) => c.onCommit(),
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
  setCurrentUpdatePriority: (p: number) => {
    updatePriority = p;
  },
  getCurrentUpdatePriority: () => updatePriority,
  resolveUpdatePriority: () => updatePriority || DefaultEventPriority,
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
  const container: Container = { children: [], onCommit: () => onCommit(container.children) };
  const report = (error: unknown) => console.error(error);
  const root = renderer.createContainer(
    container,
    LegacyRoot,
    null,
    false,
    null,
    '',
    report,
    report,
    report,
    () => {},
    null,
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
  const convert = (node: HostNode): ReactNode => {
    if ('text' in node) return node.text;
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.props))
      if (typeof v !== 'function' && k !== 'key' && k !== 'ref') props[k] = v;
    return createElement(node.type, props, ...node.children.map(convert));
  };
  if (nodes.length !== 1 || 'text' in nodes[0]) return null;
  return convert(nodes[0]) as ReactElement;
}
