import { vi } from "vitest";

export type DomNode = EventTarget & {
  nodeType: number;
  tagName?: string;
  textContent?: string;
  innerHTML?: string;
  attrs: Record<string, string>;
  childNodes: DomNode[];
  parentNode: DomNode | null;
  contains: (other: unknown) => boolean;
  focus: () => void;
};

const ATTR = /\[([\w-]+)(?:='([^']*)')?\]/g;
const matches = (n: DomNode, selector: string) =>
  n.nodeType === 1 &&
  selector.split(",").some((part) => {
    const [, tag, rest] = part.trim().match(/^([a-z]*)(.*)$/)!;
    const [must, not] = rest.split(":not(");
    const has = (attrs: string) =>
      [...attrs.matchAll(ATTR)].every(([, name, value]) =>
        value === undefined ? name in n.attrs : n.attrs[name] === value,
      );
    return (
      (!tag || n.tagName === tag.toUpperCase()) &&
      has(must) &&
      (not === undefined || !has(not))
    );
  });

export const descendants = (n: DomNode): DomNode[] =>
  n.childNodes.flatMap((c) => [c, ...descendants(c)]);

export function domNode(
  nodeType: number,
  tagName?: string,
  nodeValue?: string,
) {
  const self: DomNode = Object.assign(new EventTarget(), {
    nodeType,
    nodeName: tagName,
    tagName,
    nodeValue,
    ownerDocument: document,
    style: { setProperty() {}, removeProperty() {} },
    attrs: {} as Record<string, string>,
    childNodes: [] as DomNode[],
    parentNode: null,
    setAttribute: (name: string, value: unknown) =>
      void (self.attrs[name] = String(value)),
    removeAttribute: (name: string) => void delete self.attrs[name],
    appendChild(child: DomNode) {
      child.parentNode = self;
      self.childNodes.push(child);
      return child;
    },
    insertBefore(child: DomNode, before: DomNode) {
      child.parentNode = self;
      self.childNodes.splice(self.childNodes.indexOf(before), 0, child);
      return child;
    },
    removeChild(child: DomNode) {
      self.childNodes.splice(self.childNodes.indexOf(child), 1);
      return child;
    },
    contains: (other: unknown) =>
      other === self || descendants(self).includes(other as DomNode),
    querySelectorAll: (selector: string) =>
      descendants(self).filter((d) => matches(d, selector)),
    focus: () => Object.assign(document, { activeElement: self }),
  });
  return Object.defineProperties(self, {
    firstChild: { get: () => self.childNodes[0] ?? null },
    lastChild: { get: () => self.childNodes.at(-1) ?? null },
  });
}

export function stubDom(): DomNode {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), { HTMLIFrameElement: class {} }),
  );
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      activeElement: null,
      createElement: (tag: string) => domNode(1, tag.toUpperCase()),
      createElementNS: (_ns: string, tag: string) => domNode(1, tag),
      createTextNode: (text: string) => domNode(3, undefined, text),
    }),
  );
  return domNode(1, "DIV");
}
