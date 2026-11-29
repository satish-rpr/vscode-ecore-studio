/** Types shared between the extension host and the webview. */

export const ECORE_NS = 'http://www.eclipse.org/emf/2002/Ecore';
export const XSI_NS = 'http://www.w3.org/2001/XMLSchema-instance';
export const XMI_NS = 'http://www.omg.org/XMI';
export const ECORE_PKG_NS = ECORE_NS;

export type ClassifierKind = 'EClass' | 'EEnum' | 'EDataType';

/** A reference to a type (classifier) as it appears in the XML. */
export interface TypeRefView {
  /** Raw attribute value, e.g. `ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString`. */
  raw: string;
  /** Short display name, e.g. `EString`, `Book`. */
  name: string;
  /** Resolved local classifier id (`#//Foo`), if the reference points inside this document. */
  typeId?: string;
}

export interface PackageInfo {
  name: string;
  nsURI: string;
  nsPrefix: string;
}

export interface FeatureBase {
  /** Stable id: classifier id + feature name, e.g. `#//Book/title`. */
  id: string;
  name: string;
  lowerBound: number;
  /** -1 = unbounded (`*`). */
  upperBound: number;
  changeable: boolean;
  volatile: boolean;
  transient: boolean;
  unsettable: boolean;
  derived: boolean;
  ordered: boolean;
  unique: boolean;
}

export interface AttributeView extends FeatureBase {
  kind: 'EAttribute';
  type: TypeRefView;
  defaultValueLiteral?: string;
  iD: boolean;
}

export interface ReferenceView extends FeatureBase {
  kind: 'EReference';
  type: TypeRefView;
  containment: boolean;
  resolveProxies: boolean;
  /** Raw eOpposite attribute, e.g. `#//Author/books`. */
  eOppositeRaw?: string;
  /** Resolved local feature id of the opposite reference. */
  eOppositeId?: string;
}

export type FeatureView = AttributeView | ReferenceView;

export interface ParameterView {
  id: string;
  name: string;
  type: TypeRefView;
  lowerBound: number;
  upperBound: number;
}

export interface OperationView {
  id: string;
  name: string;
  type: TypeRefView;
  lowerBound: number;
  upperBound: number;
  parameters: ParameterView[];
}

export interface LiteralView {
  id: string;
  name: string;
  value?: number;
  literal?: string;
}

export interface ClassView {
  kind: 'EClass';
  id: string;
  name: string;
  /** Nested package path segments (empty for root package). */
  packagePath: string[];
  abstract: boolean;
  interface: boolean;
  /** Raw eSuperTypes tokens. */
  superTypes: string[];
  /** Resolved local classifier ids. */
  superTypeIds: string[];
  /** Structural features in document order. */
  features: FeatureView[];
  operations: OperationView[];
}

export interface EnumView {
  kind: 'EEnum';
  id: string;
  name: string;
  packagePath: string[];
  literals: LiteralView[];
}

export interface DataTypeView {
  kind: 'EDataType';
  id: string;
  name: string;
  packagePath: string[];
  instanceClassName?: string;
  serializable: boolean;
}

export type ClassifierView = ClassView | EnumView | DataTypeView;

export interface DiagramModel {
  pkg: PackageInfo;
  /** Root package + nested packages (for reference info). */
  packages: PackageInfo[];
  classifiers: ClassifierView[];
  /** Non-fatal parse warnings. */
  warnings: string[];
}

/** A chosen type for a feature/operation/parameter. */
export type TypeSelection = { typeId: string } | { builtin: string } | { raw: string };

/** Cardinality text, e.g. `0..1`, `1..*`. */
export function cardinality(lower: number, upper: number): string {
  const lo = lower < 0 ? 0 : lower;
  const hi = upper < 0 ? '*' : String(upper);
  if (lo === upper && upper >= 0) {
    return String(lo);
  }
  return `${lo}..${hi}`;
}

/** Attribute/reference line rendered inside a class, e.g. `name : EString [0..1]`. */
export function featureLabel(f: FeatureView): string {
  const typeName = f.kind === 'EAttribute' || f.kind === 'EReference' ? f.type.name : '';
  const card = cardinality(f.lowerBound, f.upperBound);
  const showCard = !(f.lowerBound === 0 && f.upperBound === 1);
  return `${f.name} : ${typeName}${showCard ? ` [${card}]` : ''}`;
}

export function attributesOf(c: ClassView): AttributeView[] {
  return c.features.filter((f): f is AttributeView => f.kind === 'EAttribute');
}

export function referencesOf(c: ClassView): ReferenceView[] {
  return c.features.filter((f): f is ReferenceView => f.kind === 'EReference');
}
