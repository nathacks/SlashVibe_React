import { createElement, type ReactElement, type ReactNode } from 'react';

interface Translated {
  node: ReactNode;
  inline: boolean;
}

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

const IGNORED_TAGS = new Set(['script', 'style', 'template', 'noscript', 'head', 'meta', 'link', 'title']);

const INLINE_TAGS = new Set([
  'a',
  'abbr',
  'b',
  'code',
  'em',
  'i',
  'label',
  'mark',
  's',
  'small',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
]);

const IMAGE_ATTRIBUTES = ['src', 'width', 'height', 'alt'];

const INHERITED_PROPERTIES = new Set([
  'color',
  'direction',
  'fontFamily',
  'fontSize',
  'fontStretch',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'textAlign',
  'textTransform',
  'visibility',
  'whiteSpace',
  'wordBreak',
]);

type Style = Record<string, string>;

export function toScreen(container: Element): ReactElement | null {
  if (container.children.length !== 1) {
    return null;
  }

  const root = translateElement(container.children[0], readStyle(container));

  return (root?.node as ReactElement | undefined) ?? null;
}

function translateNode(node: Node, parentStyle: Style): Translated | null {
  if (node.nodeType === TEXT_NODE) {
    const text = node.textContent ?? '';

    return text.trim() === '' ? null : { node: text, inline: true };
  }

  if (node.nodeType === ELEMENT_NODE) {
    return translateElement(node as Element, parentStyle);
  }

  return null;
}

function translateElement(element: Element, parentStyle: Style): Translated | null {
  const tag = element.localName;

  if (IGNORED_TAGS.has(tag)) {
    return null;
  }

  if (element.namespaceURI === SVG_NAMESPACE) {
    return { node: translateSvg(element), inline: true };
  }

  const computed = readStyle(element);
  const display = computed.display ?? '';

  if (display === 'none') {
    return null;
  }

  const style = withoutInheritedCopies(computed, parentStyle);
  const children = translateChildren(element, computed);
  const inline = display.startsWith('inline') || (display === '' && INLINE_TAGS.has(tag));
  Object.assign(style, flexLayout(display, inline, children));

  if (tag === 'img') {
    return { node: createElement('img', { ...readAttributes(element, IMAGE_ATTRIBUTES), style }), inline };
  }

  // Satori only knows a few tags; every other box is a div with the computed style.
  const node = createElement('div', { style }, ...children.map((child) => child.node));

  return { node, inline };
}

function translateChildren(element: Element, parentStyle: Style): Translated[] {
  const children: Translated[] = [];

  for (const child of Array.from(element.childNodes)) {
    const translated = translateNode(child, parentStyle);

    if (translated) {
      children.push(translated);
    }
  }

  return children;
}

// Satori only lays out flexbox: block flow becomes a column, inline flow a wrapping row.
function flexLayout(display: string, inline: boolean, children: Translated[]): Record<string, string> {
  if (display === 'flex' || display === 'inline-flex') {
    return { display: 'flex' };
  }

  const onlyInlineChildren = children.every((child) => child.inline);

  if (inline || onlyInlineChildren) {
    return { display: 'flex', flexDirection: 'row', flexWrap: 'wrap' };
  }

  return { display: 'flex', flexDirection: 'column' };
}

// Satori inherits these itself: repeating the parent's value on every node only makes it slower.
function withoutInheritedCopies(style: Style, parentStyle: Style): Style {
  const own: Style = {};

  for (const [name, value] of Object.entries(style)) {
    const inheritedCopy = INHERITED_PROPERTIES.has(name) && parentStyle[name] === value;

    if (!inheritedCopy) {
      own[name] = value;
    }
  }

  return own;
}

function readStyle(element: Element): Style {
  const computed = getComputedStyle(element);
  const style: Style = {};

  for (let index = 0; index < computed.length; index += 1) {
    const name = computed[index];
    const value = computed.getPropertyValue(name);
    const isUsable = value !== '' && !name.startsWith('--');

    if (isUsable) {
      style[camelCase(name)] = value;
    }
  }

  return style;
}

function translateSvg(element: Element): ReactNode {
  const children: ReactNode[] = [];

  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === ELEMENT_NODE) {
      children.push(translateSvg(child as Element));
    } else if (child.nodeType === TEXT_NODE) {
      children.push(child.textContent);
    }
  }

  const attributes: Record<string, unknown> = readAttributes(
    element,
    Array.from(element.attributes, (attribute) => attribute.name),
  );

  // The DOM keeps an inline style as text; Satori only reads a style object.
  if (typeof attributes.style === 'string') {
    attributes.style = parseInlineStyle(attributes.style);
  }

  return createElement(element.localName, attributes, ...children);
}

function parseInlineStyle(text: string): Style {
  const style: Style = {};

  for (const declaration of text.split(';')) {
    const colon = declaration.indexOf(':');

    if (colon > 0) {
      style[camelCase(declaration.slice(0, colon).trim())] = declaration.slice(colon + 1).trim();
    }
  }

  return style;
}

function readAttributes(element: Element, names: string[]): Record<string, string> {
  const attributes: Record<string, string> = {};

  for (const name of names) {
    const value = element.getAttribute(name);

    if (value !== null) {
      attributes[name] = value;
    }
  }

  return attributes;
}

function camelCase(name: string): string {
  return name.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}
