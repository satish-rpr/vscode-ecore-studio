import type { DiagramModel, TypeSelection } from './ecore/model';

// Re-export for webview consumers.
export type { DiagramModel, TypeSelection };

/** Persisted diagram layout (sidecar file). */
export interface NodeLayout {
  x: number;
  y: number;
  /** Optional user-resized width/height. */
  width?: number;
  height?: number;
}

export interface DiagramLayout {
  /** classifier id -> layout */
  nodes: Record<string, NodeLayout>;
  /** zoom/pan state */
  view?: { scale: number; tx: number; ty: number };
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

/** Messages sent from webview -> extension. */
export type WebviewMessage =
  | { type: 'ready' }
  | { type: 'select'; id: string | null }
  | { type: 'requestModel' }
  | { type: 'setPackageAttr'; attr: 'name' | 'nsURI' | 'nsPrefix'; value: string }
  | { type: 'addClassifier'; kind: 'EClass' | 'EEnum' | 'EDataType'; name: string }
  | { type: 'deleteClassifier'; id: string }
  | { type: 'renameClassifier'; id: string; name: string }
  | { type: 'setClassifierFlag'; id: string; flag: 'abstract' | 'interface' | 'serializable'; value: boolean }
  | { type: 'setInstanceClassName'; id: string; value: string }
  | { type: 'addFeature'; classId: string; kind: 'EAttribute' | 'EReference'; name: string; typeSel?: TypeSelection; containment?: boolean }
  | { type: 'deleteFeature'; classId: string; featureId: string }
  | { type: 'renameFeature'; classId: string; featureId: string; name: string }
  | { type: 'setFeatureFlag'; classId: string; featureId: string; flag: FeatureFlag; value: boolean }
  | { type: 'setFeatureType'; classId: string; featureId: string; sel: TypeSelection }
  | { type: 'setCardinality'; classId: string; featureId: string; lowerBound?: number; upperBound?: number }
  | { type: 'setDefaultValueLiteral'; classId: string; featureId: string; value: string | null }
  | { type: 'setEOpposite'; classId: string; featureId: string; raw: string | null }
  | { type: 'addSuperType'; classId: string; superToken: string }
  | { type: 'removeSuperType'; classId: string; superToken: string }
  | { type: 'addLiteral'; enumId: string; name: string }
  | { type: 'setLiteralProp'; enumId: string; literalId: string; prop: 'name' | 'literal' | 'value'; value: string }
  | { type: 'deleteLiteral'; enumId: string; literalId: string }
  | { type: 'addOperation'; classId: string; name: string }
  | { type: 'deleteOperation'; classId: string; opId: string }
  | { type: 'setOperationName'; classId: string; opId: string; name: string }
  | { type: 'setOperationType'; classId: string; opId: string; sel: TypeSelection | null }
  | { type: 'setOperationCardinality'; classId: string; opId: string; lowerBound?: number; upperBound?: number }
  | { type: 'addParameter'; classId: string; opId: string; name: string; typeSel?: TypeSelection }
  | { type: 'deleteParameter'; classId: string; opId: string; paramId: string }
  | { type: 'setParameterProp'; classId: string; opId: string; paramId: string; prop: 'name'; value: string }
  | { type: 'setParameterType'; classId: string; opId: string; paramId: string; sel: TypeSelection }
  | { type: 'setParameterCardinality'; classId: string; opId: string; paramId: string; lowerBound?: number; upperBound?: number }
  // layout (sidecar only, no document change)
  | { type: 'moveNode'; id: string; x: number; y: number }
  | { type: 'setView'; scale: number; tx: number; ty: number }
  | { type: 'setLayout'; layout: DiagramLayout }
  | { type: 'autoLayout'; layout: DiagramLayout };

/** Messages sent from extension -> webview. */
export type ExtensionMessage =
  | { type: 'model'; model: DiagramModel; layout: DiagramLayout; docUri: string; sidecarUri?: string }
  | { type: 'error'; message: string; docUri?: string }
  | { type: 'layout'; layout: DiagramLayout }
  | { type: 'select'; id: string | null };


