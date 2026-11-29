import {
  boolAttr,
  childElements,
  childrenNamed,
  firstChildNamed,
  numAttr,
  parseXml,
  type XDocument,
  type XElement,
} from './dom';
import {
  ECORE_NS,
  type AttributeView,
  type ClassifierView,
  type ClassView,
  type DataTypeView,
  type DiagramModel,
  type EnumView,
  type FeatureView,
  type LiteralView,
  type OperationView,
  type PackageInfo,
  type ParameterView,
  type ReferenceView,
  type TypeRefView,
} from './model';
import { ecoreClassOf, isClassifier, isEPackage, parseRef, RefResolver } from './refs';

export interface ParsedEcore {
  doc?: XDocument;
  model?: DiagramModel;
  error?: string;
}

/** Parse ecore XML text into a DOM + diagram model. Never throws. */
export function parseEcore(text: string): ParsedEcore {
  const { doc, error } = parseXml(text);
  if (!doc) {
    return { error: error ?? 'Unknown XML error' };
  }
  const root = doc.documentElement;
  if (!root) {
    return { error: 'Empty document' };
  }
  if (!isEPackage(root)) {
    return { doc, error: `Root element is <${root.localName ?? root.tagName}>, expected an EPackage` };
  }
  try {
    const model = buildModel(root);
    return { doc, model };
  } catch (e) {
    return { doc, error: e instanceof Error ? e.message : String(e) };
  }
}

function pkgInfo(el: XElement): PackageInfo {
  return {
    name: el.getAttribute('name') ?? '',
    nsURI: el.getAttribute('nsURI') ?? '',
    nsPrefix: el.getAttribute('nsPrefix') ?? '',
  };
}

/** eType attribute, with fallback to a child <eType href=...> element. */
function readEType(el: XElement): string {
  const attr = el.getAttribute('eType');
  if (attr && attr.trim() !== '') {
    return attr.trim();
  }
  const child = firstChildNamed(el, 'eType');
  if (child) {
    const href = child.getAttribute('href');
    if (href) {
      return href;
    }
    const nm = child.getAttribute('name');
    if (nm) {
      return nm;
    }
  }
  return '';
}

function typeRef(raw: string, root: XElement, fromEl: XElement, resolver: RefResolver): TypeRefView {
  if (!raw) {
    return { raw: '', name: '' };
  }
  const name = shortTypeName(raw);
  const parsed = parseRef(raw);
  let typeId: string | undefined;
  if (parsed.local) {
    const target = resolver.resolve(raw, fromEl);
    if (target && isClassifier(target)) {
      typeId = classifierId(target, root);
    }
  }
  return { raw, name, typeId };
}

// local short name (kept independent of resolution)
function shortTypeName(raw: string): string {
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

/** Stable id for a classifier: `#//Pkg/Name`. */
export function classifierId(el: XElement, root: XElement): string {
  const segments: string[] = [];
  let cur: XElement | null = el;
  while (cur && cur !== root) {
    const name = cur.getAttribute('name') ?? '';
    if (name !== '') {
      segments.unshift(name);
    }
    cur = cur.parentNode && cur.parentNode.nodeType === 1 ? (cur.parentNode as XElement) : null;
  }
  return `#//${segments.join('/')}`;
}

function featureId(ownerId: string, name: string): string {
  return `${ownerId}/${name}`;
}

function readCardinality(el: XElement): { lowerBound: number; upperBound: number } {
  let lowerBound = numAttr(el, 'lowerBound', 0);
  let upperBound = numAttr(el, 'upperBound', 1);
  if (el.getAttribute('upperBound') === '*') {
    upperBound = -1;
  }
  if (lowerBound < 0) {
    lowerBound = 0;
  }
  return { lowerBound, upperBound };
}

function readFlags(el: XElement, f: FeatureView): void {
  f.changeable = boolAttr(el, 'changeable', true);
  f.volatile = boolAttr(el, 'volatile', false);
  f.transient = boolAttr(el, 'transient', false);
  f.unsettable = boolAttr(el, 'unsettable', false);
  f.derived = boolAttr(el, 'derived', false);
  f.ordered = boolAttr(el, 'ordered', true);
  f.unique = boolAttr(el, 'unique', true);
}

function buildFeature(el: XElement, ownerId: string, root: XElement, resolver: RefResolver): FeatureView | undefined {
  const kind = ecoreClassOf(el);
  const name = el.getAttribute('name') ?? '';
  const id = featureId(ownerId, name);
  const rawType = readEType(el);
  const { lowerBound, upperBound } = readCardinality(el);
  const base = {
    id,
    name,
    lowerBound,
    upperBound,
    changeable: true,
    volatile: false,
    transient: false,
    unsettable: false,
    derived: false,
    ordered: true,
    unique: true,
  };
  if (kind === 'EAttribute') {
    const f: AttributeView = {
      ...base,
      kind: 'EAttribute',
      type: typeRef(rawType, root, el, resolver),
      defaultValueLiteral: el.getAttribute('defaultValueLiteral') ?? undefined,
      iD: boolAttr(el, 'iD', false),
    };
    readFlags(el, f);
    return f;
  }
  if (kind === 'EReference') {
    const eOppositeRaw = el.getAttribute('eOpposite') || undefined;
    let eOppositeId: string | undefined;
    if (eOppositeRaw) {
      const target = resolver.resolve(eOppositeRaw, el);
      if (target) {
        const owner = enclosingClassifierId(target, root);
        const targetName = target.getAttribute('name') ?? '';
        eOppositeId = owner ? `${owner}/${targetName}` : undefined;
      }
    }
    const f: ReferenceView = {
      ...base,
      kind: 'EReference',
      type: typeRef(rawType, root, el, resolver),
      containment: boolAttr(el, 'containment', false),
      resolveProxies: boolAttr(el, 'resolveProxies', true),
      eOppositeRaw,
      eOppositeId,
    };
    readFlags(el, f);
    return f;
  }
  return undefined;
}

function enclosingClassifierId(target: XElement, root: XElement): string | undefined {
  let cur: XElement | null = target;
  while (cur && cur !== root) {
    if (isClassifier(cur)) {
      return classifierId(cur, root);
    }
    cur = cur.parentNode && cur.parentNode.nodeType === 1 ? (cur.parentNode as XElement) : null;
  }
  return undefined;
}

function buildOperation(el: XElement, ownerId: string, root: XElement, resolver: RefResolver): OperationView {
  const name = el.getAttribute('name') ?? '';
  const rawType = readEType(el);
  const { lowerBound, upperBound } = readCardinality(el);
  const parameters: ParameterView[] = childrenNamed(el, 'eParameters').map((p, i) => ({
    id: `${ownerId}/${name}/${p.getAttribute('name') ?? `p${i}`}`,
    name: p.getAttribute('name') ?? '',
    type: typeRef(readEType(p), root, p, resolver),
    ...readCardinality(p),
  }));
  return {
    id: featureId(ownerId, name),
    name,
    type: typeRef(rawType, root, el, resolver),
    lowerBound,
    upperBound,
    parameters,
  };
}

function buildClassifier(el: XElement, root: XElement, packagePath: string[], resolver: RefResolver): ClassifierView | undefined {
  const kind = ecoreClassOf(el);
  const name = el.getAttribute('name') ?? '';
  const id = classifierId(el, root);
  if (kind === 'EClass') {
    const superTokens = readSuperTypes(el);
    const superTypeIds: string[] = [];
    for (const tok of superTokens) {
      const target = resolver.resolve(tok, el);
      if (target && ecoreClassOf(target) === 'EClass') {
        const tid = classifierId(target, root);
        if (!superTypeIds.includes(tid)) {
          superTypeIds.push(tid);
        }
      }
    }
    const features: FeatureView[] = [];
    for (const fel of childrenNamed(el, 'eStructuralFeatures')) {
      const f = buildFeature(fel, id, root, resolver);
      if (f) {
        features.push(f);
      }
    }
    const operations = childrenNamed(el, 'eOperations').map((o) => buildOperation(o, id, root, resolver));
    const cls: ClassView = {
      kind: 'EClass',
      id,
      name,
      packagePath,
      abstract: boolAttr(el, 'abstract', false),
      interface: boolAttr(el, 'interface', false),
      superTypes: superTokens,
      superTypeIds,
      features,
      operations,
    };
    return cls;
  }
  if (kind === 'EEnum') {
    const literals: LiteralView[] = childrenNamed(el, 'eLiterals').map((l, i) => ({
      id: `${id}/${l.getAttribute('name') ?? `lit${i}`}`,
      name: l.getAttribute('name') ?? '',
      value: l.hasAttribute('value') ? numAttr(l, 'value', i) : undefined,
      literal: l.getAttribute('literal') ?? undefined,
    }));
    const e: EnumView = { kind: 'EEnum', id, name, packagePath, literals };
    return e;
  }
  if (kind === 'EDataType') {
    const dt: DataTypeView = {
      kind: 'EDataType',
      id,
      name,
      packagePath,
      instanceClassName: el.getAttribute('instanceClassName') ?? undefined,
      serializable: boolAttr(el, 'serializable', true),
    };
    return dt;
  }
  return undefined;
}

function readSuperTypes(el: XElement): string[] {
  const tokens: string[] = [];
  const attr = el.getAttribute('eSuperTypes');
  if (attr && attr.trim() !== '') {
    tokens.push(...attr.split(/\s+/).filter((t) => t !== ''));
  }
  for (const child of childrenNamed(el, 'eSuperTypes')) {
    const href = child.getAttribute('href');
    if (href) {
      tokens.push(href);
    }
  }
  return tokens;
}

function buildModel(root: XElement): DiagramModel {
  const classifiers: ClassifierView[] = [];
  const packages: PackageInfo[] = [];
  const warnings: string[] = [];
  const resolver = new RefResolver(root);

  const visitPackage = (pkgEl: XElement, path: string[]): void => {
    packages.push(pkgInfo(pkgEl));
    for (const kid of childElements(pkgEl)) {
      if (isClassifier(kid)) {
        const c = buildClassifier(kid, root, path, resolver);
        if (c) {
          classifiers.push(c);
        } else {
          warnings.push(`Skipped unknown classifier <${kid.localName ?? kid.tagName} name="${kid.getAttribute('name') ?? ''}">`);
        }
      }
    }
    for (const sub of childrenNamed(pkgEl, 'eSubpackages')) {
      visitPackage(sub, [...path, sub.getAttribute('name') ?? '']);
    }
  };

  visitPackage(root, []);

  return { pkg: pkgInfo(root), packages, classifiers, warnings };
}

void ECORE_NS;
