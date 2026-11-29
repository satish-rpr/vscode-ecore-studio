import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import type { Document, Element } from '@xmldom/xmldom';
import { ECORE_NS, XSI_NS } from './model';

export type XDocument = Document;
export type XElement = Element;

export interface ParseResult {
  doc?: XDocument;
  error?: string;
}

/** Parse XML; never throws. */
export function parseXml(text: string): ParseResult {
  let error: string | undefined;
  const parser = new DOMParser({
    onError: (level: string, msg: string) => {
      if (level === 'error' || level === 'fatalError') {
        error = error ?? msg;
      }
    },
  } as ConstructorParameters<typeof DOMParser>[0]);
  try {
    const doc = parser.parseFromString(text, 'text/xml');
    const root = doc.documentElement;
    if (!root) {
      return { error: 'Empty document' };
    }
    if (error) {
      return { error };
    }
    if (root.localName === 'parsererror' || root.tagName === 'parsererror') {
      return { error: root.textContent ?? 'XML parse error' };
    }
    return { doc };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export function serializeXml(doc: XDocument): string {
  return new XMLSerializer().serializeToString(doc);
}

export function childElements(el: XElement | null | undefined): XElement[] {
  const out: XElement[] = [];
  if (!el) {
    return out;
  }
  const nodes = el.childNodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes.item(i);
    if (n && n.nodeType === 1) {
      out.push(n as XElement);
    }
  }
  return out;
}

/** Child elements filtered by local name. */
export function childrenNamed(el: XElement | null | undefined, localName: string): XElement[] {
  return childElements(el).filter((c) => c.localName === localName || c.tagName === localName);
}

export function firstChildNamed(el: XElement | null | undefined, localName: string): XElement | undefined {
  return childrenNamed(el, localName)[0];
}

export function boolAttr(el: XElement, name: string, dflt = false): boolean {
  const v = el.getAttribute(name);
  if (v === null || v === '') {
    return dflt;
  }
  return v === 'true' || v === '1';
}

export function numAttr(el: XElement, name: string, dflt: number): number {
  const v = el.getAttribute(name);
  if (v === null || v === '') {
    return dflt;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}

export function setBoolAttr(el: XElement, name: string, value: boolean): void {
  if (value) {
    el.setAttribute(name, 'true');
  } else {
    el.removeAttribute(name);
  }
}

export function setNumAttr(el: XElement, name: string, value: number, dflt: number): void {
  if (value === dflt) {
    el.removeAttribute(name);
  } else {
    el.setAttribute(name, String(value));
  }
}

export function setAttrOrRemove(el: XElement, name: string, value: string | undefined): void {
  if (value === undefined || value === '') {
    el.removeAttribute(name);
  } else {
    el.setAttribute(name, value);
  }
}

/** Read xsi:type, tolerant of namespace prefix variations. */
export function xsiType(el: XElement): string | undefined {
  try {
    const direct = el.getAttributeNS(XSI_NS, 'type');
    if (direct) {
      return direct;
    }
  } catch {
    /* ignore */
  }
  const attrs = el.attributes;
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs.item(i);
    if (!a) {
      continue;
    }
    const local = a.localName ?? a.name.split(':').pop();
    if (local === 'type' && (a.namespaceURI === XSI_NS || a.name === 'xsi:type')) {
      return a.value;
    }
  }
  const raw = el.getAttribute('xsi:type');
  return raw || undefined;
}

/** Local part of an xsi:type value like `ecore:EAttribute`. */
export function xsiTypeLocal(v: string | undefined): string | undefined {
  if (!v) {
    return undefined;
  }
  const idx = v.indexOf(':');
  return idx >= 0 ? v.slice(idx + 1) : v;
}

/** Find a namespace prefix bound to `ns` on `el`, walking up ancestors. Returns '' for default ns. */
export function findPrefixForNs(el: XElement, ns: string): string | undefined {
  let cur: XElement | null = el;
  while (cur) {
    const attrs = cur.attributes;
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs.item(i);
      if (!a) {
        continue;
      }
      if (a.name === 'xmlns' && a.value === ns) {
        return '';
      }
      if (a.name.startsWith('xmlns:') && a.value === ns) {
        return a.name.slice('xmlns:'.length);
      }
    }
    cur = cur.parentNode && cur.parentNode.nodeType === 1 ? (cur.parentNode as XElement) : null;
  }
  return undefined;
}

/** Prefix used for Ecore-namespace elements in this document ('' = default ns). */
export function ecorePrefix(root: XElement): string {
  return findPrefixForNs(root, ECORE_NS) ?? 'ecore';
}

export function xsiPrefix(root: XElement): string {
  return findPrefixForNs(root, XSI_NS) ?? 'xsi';
}

/** Create an element in the Ecore namespace matching document prefix style. */
export function createEcoreElement(doc: XDocument, root: XElement, localName: string): XElement {
  const prefix = ecorePrefix(root);
  const qname = prefix ? `${prefix}:${localName}` : localName;
  return doc.createElementNS(ECORE_NS, qname);
}

/** Ensure root binds `xmlns:<prefix>` for `ns`, adding it if missing. */
export function ensureNsDeclared(root: XElement, ns: string, prefix: string): void {
  if (findPrefixForNs(root, ns) !== undefined) {
    return;
  }
  root.setAttribute(`xmlns:${prefix}`, ns);
}

/** Attribute name for xsi:type in this document. */
export function xsiTypeAttrName(root: XElement): string {
  return `${xsiPrefix(root)}:type`;
}
