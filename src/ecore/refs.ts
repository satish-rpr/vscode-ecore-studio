import { childElements, xsiType, xsiTypeLocal, type XDocument, type XElement } from './dom';
import { ECORE_NS } from './model';

export interface ParsedRef {
  /** Document URI part before `#`, e.g. `http://www.eclipse.org/emf/2002/Ecore`, empty for local. */
  uri: string;
  /** Optional type hint token before the URI, e.g. `ecore:EDataType`. */
  typeHint?: string;
  /** Fragment after `#`, e.g. `//Foo`, `/0/1`, `//Foo/attr`. */
  fragment: string;
  /** True when the reference has no document part (local `#...`). */
  local: boolean;
}

export function parseRef(raw: string): ParsedRef {
  const trimmed = raw.trim();
  const hashIdx = trimmed.indexOf('#');
  const left = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed;
  const fragment = hashIdx >= 0 ? trimmed.slice(hashIdx + 1) : '';
  let uri = left.trim();
  let typeHint: string | undefined;
  const sp = uri.search(/\s/);
  if (sp >= 0) {
    typeHint = uri.slice(0, sp).trim();
    uri = uri.slice(sp + 1).trim();
  }
  return { uri, typeHint, fragment, local: uri === '' };
}

/** True when reference points into the Ecore metamodel namespace (built-in types). */
export function isEcoreBuiltin(ref: ParsedRef): boolean {
  return ref.uri === ECORE_NS;
}

/** Short display name for a raw type reference. */
export function shortTypeName(raw: string): string {
  const parsed = parseRef(raw);
  const { fragment } = parsed;
  if (!fragment) {
    const candidate = parsed.uri || parsed.typeHint || raw;
    const seg = candidate.split(/[/#]/).filter(Boolean).pop();
    return seg ?? raw;
  }
  const segments = fragment.split('/').filter((s) => s !== '');
  const last = segments[segments.length - 1] ?? fragment;
  return last.split('.').pop() ?? last;
}

function nameOf(el: XElement): string {
  return el.getAttribute('name') ?? '';
}

/** Parent element or null. */
export function parentElement(el: XElement | null | undefined): XElement | null {
  if (!el) {
    return null;
  }
  const p = (el as XElement & { parentElement?: XElement | null }).parentElement;
  if (p) {
    return p;
  }
  const parent = el.parentNode;
  return parent && parent.nodeType === 1 ? (parent as XElement) : null;
}

/** Ecore metaclass of an element: xsi:type local part, falling back to element name. */
export function ecoreClassOf(el: XElement): string {
  return xsiTypeLocal(xsiType(el)) ?? el.localName ?? el.tagName;
}

export function isClassifier(el: XElement | null | undefined): boolean {
  if (!el || el.nodeType !== 1) {
    return false;
  }
  const c = ecoreClassOf(el);
  return c === 'EClass' || c === 'EEnum' || c === 'EDataType';
}

export function isEPackage(el: XElement | null | undefined): boolean {
  if (!el || el.nodeType !== 1) {
    return false;
  }
  return ecoreClassOf(el) === 'EPackage';
}

function childrenForNumeric(el: XElement | XDocument): XElement[] {
  if (el.nodeType === 9) {
    return childElements((el as XDocument).documentElement);
  }
  return childElements(el as XElement);
}

function pickNumeric(start: XElement | XDocument, seg: string): XElement | null {
  const kids = childrenForNumeric(start);
  return kids[Number(seg)] ?? null;
}

function pickNamed(start: XElement | XDocument, seg: string): XElement | null {
  const scope: XElement = start.nodeType === 9 ? ((start as XDocument).documentElement as XElement) : (start as XElement);
  return findNamedChild(scope, seg) ?? null;
}

function walkNumeric(start: XElement | XDocument, segments: string[]): XElement | undefined {
  if (segments.length === 0) {
    return start.nodeType === 1 ? (start as XElement) : undefined;
  }
  const [seg, ...rest] = segments;
  const child: XElement | null = Number.isInteger(Number(seg)) ? pickNumeric(start, seg) : pickNamed(start, seg);
  if (child === null) {
    return undefined;
  }
  return walkNumeric(child, rest);
}

/**
 * Resolve an EMF-style reference to an element in this document.
 * Returns undefined for cross-document references or unresolvable fragments.
 */
export function resolveReference(root: XElement, raw: string, _fromEl?: XElement): XElement | undefined {
  const parsed = parseRef(raw);
  if (!parsed.local) {
    return undefined;
  }
  return resolveFragment(root, parsed.fragment);
}

export function resolveFragment(root: XElement, fragment: string): XElement | undefined {
  let frag = fragment.trim();
  if (frag === '' || frag === '.') {
    return root;
  }
  if (frag.startsWith('#')) {
    frag = frag.slice(1);
  }
  const doc: XDocument | null = root.ownerDocument ?? null;

  if (/^\/\d+/.test(frag)) {
    // XMI index syntax: `/0/1/...`. `#/0` addresses the root element.
    const segments = frag.split('/').filter((s) => s !== '');
    const start: XElement | XDocument = doc ?? root;
    return walkNumeric(start, segments);
  }

  // Name syntax: `//A/B/C` or `A/B/C`.
  const namePath = frag.startsWith('//') ? frag.slice(2) : frag;
  const segments = namePath.split('/').filter((s) => s !== '');
  let cur: XElement = root;
  for (const seg of segments) {
    const next = findNamedChild(cur, seg);
    if (!next) {
      return undefined;
    }
    cur = next;
  }
  return cur;
}

/** Find a named child/descendant element (checks direct kids first, then recurses). */
export function findNamedChild(el: XElement, name: string): XElement | undefined {
  const kids = childElements(el);
  for (const k of kids) {
    if (nameOf(k) === name) {
      return k;
    }
  }
  for (const k of kids) {
    const found = findNamedChild(k, name);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Build the local `#//...` fragment path for an element. */
export function fragmentForElement(el: XElement, root: XElement, renames?: Map<XElement, string>): string {
  const segments: string[] = [];
  let cur: XElement | null = el;
  const renamed = (e: XElement): string => (renames && renames.has(e) ? (renames.get(e) as string) : nameOf(e));
  while (cur && cur !== root) {
    const name = renamed(cur);
    if (name !== '') {
      segments.unshift(name);
    }
    cur = parentElement(cur);
  }
  return `#//${segments.join('/')}`;
}

export type ReferenceAttrName = 'eType' | 'eSuperTypes' | 'eOpposite';

/** All reference attributes present on an element. */
export function referenceAttributes(el: XElement): Array<{ name: ReferenceAttrName; value: string }> {
  const out: Array<{ name: ReferenceAttrName; value: string }> = [];
  for (const name of ['eType', 'eSuperTypes', 'eOpposite'] as const) {
    const v = el.getAttribute(name);
    if (v && v.trim() !== '') {
      out.push({ name, value: v });
    }
  }
  return out;
}

/** True if raw token resolves to `target`. */
export function refTargetsElement(rawToken: string, target: XElement, root: XElement): boolean {
  return resolveReference(root, rawToken) === target;
}

/**
 * Rebuild a reference token, re-resolving it and pointing at the (possibly renamed) element.
 * `renames` maps element -> new name. Preserves type hints. Returns original if unresolvable/non-local.
 */
export function rebuildToken(originalToken: string, root: XElement, renames: Map<XElement, string>): string {
  const resolved = resolveReference(root, originalToken);
  if (!resolved) {
    return originalToken;
  }
  const parsed = parseRef(originalToken);
  if (!parsed.local) {
    return originalToken;
  }
  const newFragment = fragmentForElement(resolved, root, renames).slice(1); // drop leading '#'
  const prefix = parsed.typeHint ? `${parsed.typeHint} ` : '';
  return `${prefix}#${newFragment}`;
}

/** Rewrite all local reference attributes in the document using `renames`. */
export function rewriteReferencesForRenames(doc: XDocument, root: XElement, renames: Map<XElement, string>): void {
  const all = doc.getElementsByTagName('*');
  const elements: XElement[] = [];
  for (let i = 0; i < all.length; i++) {
    const el = all.item(i);
    if (el) {
      elements.push(el as XElement);
    }
  }
  for (const el of elements) {
    for (const { name, value } of referenceAttributes(el)) {
      if (name === 'eSuperTypes') {
        const tokens = value.split(/\s+/).filter((t) => t !== '');
        const rebuilt = tokens.map((t) => rebuildToken(t, root, renames));
        const next = rebuilt.join(' ');
        if (next !== value) {
          el.setAttribute(name, next);
        }
      } else {
        const next = rebuildToken(value, root, renames);
        if (next !== value) {
          el.setAttribute(name, next);
        }
      }
    }
  }
}

/** Nearest enclosing classifier (itself if classifier). */
export function classifierOf(el: XElement): XElement | undefined {
  let cur: XElement | null = el;
  while (cur) {
    if (isClassifier(cur)) {
      return cur;
    }
    cur = parentElement(cur);
  }
  return undefined;
}

/**
 * One-pass reference index for a document. Built once; O(1) lookups.
 * Eliminates O(n^2) recursive scanning when resolving many references (large models).
 */
export class RefResolver {
  private readonly byFragment = new Map<string, XElement>();
  private readonly byName = new Map<string, XElement[]>();
  readonly root: XElement;

  constructor(root: XElement) {
    this.root = root;
    // Root package name is NOT part of `#//...` fragments (refs are relative to root).
    const rootName = nameOf(root);
    if (rootName) {
      this.byFragment.set(`#//${rootName}`, root);
      const list = this.byName.get(rootName) ?? [];
      list.push(root);
      this.byName.set(rootName, list);
    }
    // Index direct children and below WITHOUT the root package name prefix.
    for (const k of childElements(root)) {
      this.indexElement(k, []);
    }
  }

  private indexElement(el: XElement, path: string[]): void {
    const name = nameOf(el);
    const here = name ? [...path, name] : path;
    if (name) {
      const frag = `#//${here.join('/')}`;
      if (!this.byFragment.has(frag)) {
        this.byFragment.set(frag, el);
      }
      const list = this.byName.get(name) ?? [];
      list.push(el);
      this.byName.set(name, list);
    }
    for (const k of childElements(el)) {
      this.indexElement(k, here);
    }
  }

  /** Resolve a raw EMF reference; undefined for cross-document/unresolvable. */
  resolve(raw: string, _from?: XElement): XElement | undefined {
    const parsed = parseRef(raw);
    if (!parsed.local) {
      return undefined;
    }
    let frag = parsed.fragment.trim();
    if (frag === '' || frag === '.') {
      return this.root;
    }
    if (frag.startsWith('#')) {
      frag = frag.slice(1);
    }
    if (/^\/\d+/.test(frag)) {
      return resolveFragment(this.root, parsed.fragment);
    }
    const namePath = frag.startsWith('//') ? frag.slice(2) : frag;
    const key = `#//${namePath}`;
    const hit = this.byFragment.get(key);
    if (hit) {
      return hit;
    }
    const segs = namePath.split('/').filter((s) => s !== '');
    const last = segs[segs.length - 1]?.split('.').pop() ?? '';
    const candidates = this.byName.get(last);
    if (candidates && candidates.length > 0) {
      for (const c of candidates) {
        if (fragmentForElement(c, this.root).endsWith(namePath)) {
          return c;
        }
      }
      return candidates[0];
    }
    return undefined;
  }
}





