import {
  childrenNamed,
  createEcoreElement,
  ecorePrefix,
  ensureNsDeclared,
  setAttrOrRemove,
  setBoolAttr,
  setNumAttr,
  xsiPrefix,
  xsiTypeAttrName,
  type XDocument,
  type XElement,
} from './dom';
import { ECORE_NS, XSI_NS, type TypeSelection } from './model';
import {
  classifierOf,
  ecoreClassOf,
  fragmentForElement,
  isClassifier,
  isEPackage,
  resolveReference,
  rewriteReferencesForRenames,
} from './refs';

export function rootPackage(doc: XDocument): XElement {
  const root = doc.documentElement;
  if (!root || !isEPackage(root)) {
    throw new Error('Document root is not an EPackage');
  }
  return root;
}

function estringRaw(root: XElement): string {
  return `${ecorePrefix(root)}:EDataType ${ECORE_NS}#//EString`;
}

function prepareForCreation(doc: XDocument, root: XElement): void {
  ensureNsDeclared(root, ECORE_NS, ecorePrefix(root));
  ensureNsDeclared(root, XSI_NS, xsiPrefix(root));
  void doc;
}

function setXsiType(root: XElement, el: XElement, ecoreClass: string): void {
  el.setAttribute(xsiTypeAttrName(root), `${ecorePrefix(root)}:${ecoreClass}`);
}

// ---------- package ----------

export function setPackageAttr(doc: XDocument, attr: 'name' | 'nsURI' | 'nsPrefix', value: string): void {
  setAttrOrRemove(rootPackage(doc), attr, value);
}

// ---------- classifier ----------

export type ClassifierKindToAdd = 'EClass' | 'EEnum' | 'EDataType';

export function addClassifier(doc: XDocument, kind: ClassifierKindToAdd, name: string): XElement {
  const root = rootPackage(doc);
  prepareForCreation(doc, root);
  const el = createEcoreElement(doc, root, 'eClassifiers');
  setXsiType(root, el, kind);
  el.setAttribute('name', name);
  if (kind === 'EDataType') {
    // instanceClassName optional; leave unset
  }
  root.appendChild(el);
  return el;
}

export function findClassifier(doc: XDocument, id: string): XElement | undefined {
  const root = rootPackage(doc);
  const el = resolveReference(root, id);
  return el && isClassifier(el) ? el : undefined;
}

export function removeClassifier(doc: XDocument, el: XElement): void {
  const root = rootPackage(doc);
  // Remove incoming references & supertypes.
  const all = doc.getElementsByTagName('*');
  const elements: XElement[] = [];
  for (let i = 0; i < all.length; i++) {
    const e = all.item(i);
    if (e) {
      elements.push(e as XElement);
    }
  }
  const removeList: XElement[] = [];
  for (const e of elements) {
    // eSuperTypes
    const st = e.getAttribute('eSuperTypes');
    if (st && st.trim() !== '') {
      const kept = st
        .split(/\s+/)
        .filter((t) => t !== '' && resolveReference(root, t) !== el);
      if (kept.length === 0) {
        e.removeAttribute('eSuperTypes');
      } else {
        e.setAttribute('eSuperTypes', kept.join(' '));
      }
    }
    // eOpposite pointing inside removed classifier
    const opp = e.getAttribute('eOpposite');
    if (opp) {
      const r = resolveReference(root, opp);
      if (r && (r === el || classifierOf(r) === el)) {
        e.removeAttribute('eOpposite');
      }
    }
    // eType referencing removed classifier
    if (e !== el && !isInside(e, el)) {
      const et = e.getAttribute('eType');
      if (et && resolveReference(root, et) === el) {
        const ln = ecoreClassOf(e);
        if (ln === 'EReference') {
          removeList.push(e); // reference to removed type -> drop reference
        } else {
          e.setAttribute('eType', estringRaw(root)); // attribute -> reset to EString
        }
      }
    }
  }
  for (const e of removeList) {
    e.parentNode?.removeChild(e);
  }
  el.parentNode?.removeChild(el);
}

function isInside(el: XElement, ancestor: XElement): boolean {
  let cur: XElement | null = el;
  while (cur) {
    if (cur === ancestor) {
      return true;
    }
    cur = cur.parentNode && cur.parentNode.nodeType === 1 ? (cur.parentNode as XElement) : null;
  }
  return false;
}

/** Rename classifier + rewrite all local references (eType/eSuperTypes/eOpposite). */
export function renameClassifier(doc: XDocument, el: XElement, newName: string): void {
  const root = rootPackage(doc);
  const name = newName.trim();
  if (name === '') {
    return;
  }
  rewriteReferencesForRenames(doc, root, new Map([[el, name]]));
  el.setAttribute('name', name);
}

export function setClassifierFlag(el: XElement, flag: 'abstract' | 'interface' | 'serializable' | 'iD', value: boolean): void {
  setBoolAttr(el, flag, value);
}

export function setDataTypeInstanceClassName(el: XElement, value: string): void {
  setAttrOrRemove(el, 'instanceClassName', value);
}

// ---------- type construction ----------

export function buildTypeToken(root: XElement, sel: TypeSelection): string {
  if ('raw' in sel) {
    return sel.raw;
  }
  if ('typeId' in sel) {
    return sel.typeId;
  }
  const p = ecorePrefix(root);
  return `${p}:EDataType ${ECORE_NS}#//${sel.builtin}`;
}

// ---------- structural features ----------

function featureTypeAttr(root: XElement): string {
  return estringRaw(root);
}

export function addAttribute(doc: XDocument, classEl: XElement, name: string, typeSel?: TypeSelection): XElement {
  const root = rootPackage(doc);
  prepareForCreation(doc, root);
  const el = createEcoreElement(doc, root, 'eStructuralFeatures');
  setXsiType(root, el, 'EAttribute');
  el.setAttribute('name', name);
  el.setAttribute('eType', typeSel ? buildTypeToken(root, typeSel) : featureTypeAttr(root));
  classEl.appendChild(el);
  return el;
}

export function addReference(
  doc: XDocument,
  classEl: XElement,
  name: string,
  typeSel: TypeSelection,
  containment = false
): XElement {
  const root = rootPackage(doc);
  prepareForCreation(doc, root);
  const el = createEcoreElement(doc, root, 'eStructuralFeatures');
  setXsiType(root, el, 'EReference');
  el.setAttribute('name', name);
  el.setAttribute('eType', buildTypeToken(root, typeSel));
  if (containment) {
    el.setAttribute('containment', 'true');
  }
  classEl.appendChild(el);
  return el;
}

export function findFeature(classEl: XElement, featureId: string): XElement | undefined {
  // featureId = classifierId + '/' + name ; match last segment within this classifier
  const name = featureId.split('/').pop() ?? '';
  return childrenNamed(classEl, 'eStructuralFeatures').find((f) => (f.getAttribute('name') ?? '') === name);
}

export function findOperation(classEl: XElement, opId: string): XElement | undefined {
  const name = opId.split('/').pop() ?? '';
  return childrenNamed(classEl, 'eOperations').find((o) => (o.getAttribute('name') ?? '') === name);
}

export function findLiteral(enumEl: XElement, litId: string): XElement | undefined {
  const name = litId.split('/').pop() ?? '';
  return childrenNamed(enumEl, 'eLiterals').find((l) => (l.getAttribute('name') ?? '') === name);
}

export function removeFeature(classEl: XElement, featureEl: XElement): void {
  classEl.removeChild(featureEl);
}

/** Remove a feature and clean up eOpposite references pointing at it. */
export function removeFeatureDeep(doc: XDocument, classEl: XElement, featureEl: XElement): void {
  const root = rootPackage(doc);
  // capture this feature's own opposite before removing
  const ownOppositeRaw = featureEl.getAttribute('eOpposite') || undefined;
  // scan for references pointing to this feature
  const all = doc.getElementsByTagName('*');
  const elements: XElement[] = [];
  for (let i = 0; i < all.length; i++) {
    const e = all.item(i);
    if (e) {
      elements.push(e as XElement);
    }
  }
  for (const e of elements) {
    if (e === featureEl) {
      continue;
    }
    const opp = e.getAttribute('eOpposite');
    if (opp && resolveReference(root, opp) === featureEl) {
      e.removeAttribute('eOpposite');
    }
  }
  classEl.removeChild(featureEl);
  // unlink reverse direction on the opposite feature
  if (ownOppositeRaw) {
    const oppEl = resolveReference(root, ownOppositeRaw);
    if (oppEl && oppEl.getAttribute('eOpposite') && resolveReference(root, oppEl.getAttribute('eOpposite') || '') === featureEl) {
      oppEl.removeAttribute('eOpposite');
    }
  }
}

/** Rename feature + rewrite eOpposite references to it. */
export function renameFeature(doc: XDocument, featureEl: XElement, newName: string): void {
  const root = rootPackage(doc);
  const name = newName.trim();
  if (name === '') {
    return;
  }
  rewriteReferencesForRenames(doc, root, new Map([[featureEl, name]]));
  featureEl.setAttribute('name', name);
}

export type FeatureFlag =
  | 'changeable'
  | 'volatile'
  | 'transient'
  | 'unsettable'
  | 'derived'
  | 'ordered'
  | 'unique'
  | 'containment'
  | 'resolveProxies'
  | 'iD';

export function setFeatureFlag(featureEl: XElement, flag: FeatureFlag, value: boolean): void {
  // EMF omits attributes equal to defaults; write explicit true/false pairs carefully.
  const defaults: Record<FeatureFlag, boolean> = {
    changeable: true,
    volatile: false,
    transient: false,
    unsettable: false,
    derived: false,
    ordered: true,
    unique: true,
    containment: false,
    resolveProxies: true,
    iD: false,
  };
  if (value === defaults[flag]) {
    featureEl.removeAttribute(flag);
  } else {
    featureEl.setAttribute(flag, String(value));
  }
}

export function setFeatureType(doc: XDocument, featureEl: XElement, sel: TypeSelection): void {
  const root = rootPackage(doc);
  featureEl.setAttribute('eType', buildTypeToken(root, sel));
}

export function setCardinality(el: XElement, lowerBound?: number, upperBound?: number): void {
  if (lowerBound !== undefined) {
    const lo = Math.max(0, Math.trunc(lowerBound));
    setNumAttr(el, 'lowerBound', lo, 0);
  }
  if (upperBound !== undefined) {
    const up = Math.trunc(upperBound);
    setNumAttr(el, 'upperBound', up < 0 ? -1 : up, 1);
  }
}

export function setDefaultValueLiteral(featureEl: XElement, value: string | undefined): void {
  setAttrOrRemove(featureEl, 'defaultValueLiteral', value);
}

export function setEOpposite(doc: XDocument, featureEl: XElement, raw: string | undefined): void {
  void doc;
  setAttrOrRemove(featureEl, 'eOpposite', raw);
}

// ---------- supertypes ----------

export function addSuperType(doc: XDocument, classEl: XElement, superToken: string): void {
  const root = rootPackage(doc);
  const selfFrag = fragmentForElement(classEl, root);
  const tok = superToken.trim();
  if (tok === '' || tok === selfFrag) {
    return;
  }
  const target = resolveReference(root, tok);
  if (target === classEl) {
    return;
  }
  const current = (classEl.getAttribute('eSuperTypes') ?? '').split(/\s+/).filter((t) => t !== '');
  if (current.some((t) => resolveReference(root, t) === target || t === tok)) {
    return;
  }
  current.push(tok);
  classEl.setAttribute('eSuperTypes', current.join(' '));
}

export function removeSuperType(doc: XDocument, classEl: XElement, superToken: string): void {
  const root = rootPackage(doc);
  const current = (classEl.getAttribute('eSuperTypes') ?? '').split(/\s+/).filter((t) => t !== '');
  const kept = current.filter((t) => t !== superToken && resolveReference(root, t) !== resolveReference(root, superToken));
  if (kept.length === 0) {
    classEl.removeAttribute('eSuperTypes');
  } else {
    classEl.setAttribute('eSuperTypes', kept.join(' '));
  }
}

// ---------- enum literals ----------

export function addLiteral(doc: XDocument, enumEl: XElement, name: string): XElement {
  const root = rootPackage(doc);
  prepareForCreation(doc, root);
  const el = createEcoreElement(doc, root, 'eLiterals');
  el.setAttribute('name', name);
  enumEl.appendChild(el);
  return el;
}

export function setLiteralProp(literalEl: XElement, prop: 'name' | 'literal' | 'value', value: string): void {
  if (prop === 'value') {
    if (value.trim() === '') {
      literalEl.removeAttribute('value');
    } else {
      const n = Number(value);
      literalEl.setAttribute('value', String(Number.isFinite(n) ? Math.trunc(n) : 0));
    }
  } else {
    setAttrOrRemove(literalEl, prop, value);
  }
}

export function removeLiteral(enumEl: XElement, literalEl: XElement): void {
  enumEl.removeChild(literalEl);
}

// ---------- operations ----------

export function addOperation(doc: XDocument, classEl: XElement, name: string): XElement {
  const root = rootPackage(doc);
  prepareForCreation(doc, root);
  const el = createEcoreElement(doc, root, 'eOperations');
  el.setAttribute('name', name);
  // void return type by default; leave eType unset
  classEl.appendChild(el);
  return el;
}

export function removeOperation(classEl: XElement, opEl: XElement): void {
  classEl.removeChild(opEl);
}

export function setOperationName(opEl: XElement, name: string): void {
  setAttrOrRemove(opEl, 'name', name.trim());
}

export function setOperationType(doc: XDocument, opEl: XElement, sel: TypeSelection | null): void {
  if (sel === null) {
    opEl.removeAttribute('eType');
    return;
  }
  const root = rootPackage(doc);
  opEl.setAttribute('eType', buildTypeToken(root, sel));
}

export function addParameter(doc: XDocument, opEl: XElement, name: string, typeSel?: TypeSelection): XElement {
  const root = rootPackage(doc);
  prepareForCreation(doc, root);
  const el = createEcoreElement(doc, root, 'eParameters');
  el.setAttribute('name', name);
  el.setAttribute('eType', typeSel ? buildTypeToken(root, typeSel) : estringRaw(root));
  opEl.appendChild(el);
  return el;
}

export function removeParameter(opEl: XElement, paramEl: XElement): void {
  opEl.removeChild(paramEl);
}

export function setParameterProp(paramEl: XElement, prop: 'name', value: string): void {
  setAttrOrRemove(paramEl, prop, value.trim());
}

export function setParameterType(doc: XDocument, paramEl: XElement, sel: TypeSelection): void {
  const root = rootPackage(doc);
  paramEl.setAttribute('eType', buildTypeToken(root, sel));
}




