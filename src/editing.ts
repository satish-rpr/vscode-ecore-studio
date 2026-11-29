import * as vscode from 'vscode';
import { serializeXml, type XDocument, type XElement } from './ecore/dom';
import { parseXml } from './ecore/dom';
import * as M from './ecore/mutate';
import type { WebviewMessage } from './protocol';

/**
 * Apply a model-editing message to a document. Returns true if the document was modified.
 * Layout messages (moveNode/setView/setLayout/autoLayout) and 'ready'/'requestModel' are NOT handled here.
 */
export async function applyEcoreEdit(docUri: string, msg: WebviewMessage): Promise<boolean> {
  switch (msg.type) {
    case 'setPackageAttr':
      await mutate(docUri, (doc) => M.setPackageAttr(doc, msg.attr, msg.value));
      return true;
    case 'addClassifier':
      await mutate(docUri, (doc) => {
        M.addClassifier(doc, msg.kind, msg.name);
      });
      return true;
    case 'deleteClassifier':
      await mutate(docUri, (doc) => {
        const el = M.findClassifier(doc, msg.id);
        if (el) {
          M.removeClassifier(doc, el);
        }
      });
      return true;
    case 'renameClassifier':
      await mutate(docUri, (doc) => {
        const el = M.findClassifier(doc, msg.id);
        if (el) {
          M.renameClassifier(doc, el, msg.name);
        }
      });
      return true;
    case 'setClassifierFlag':
      await mutate(docUri, (doc) => {
        const el = M.findClassifier(doc, msg.id);
        if (el) {
          M.setClassifierFlag(el, msg.flag, msg.value);
        }
      });
      return true;
    case 'setInstanceClassName':
      await mutate(docUri, (doc) => {
        const el = M.findClassifier(doc, msg.id);
        if (el) {
          M.setDataTypeInstanceClassName(el, msg.value);
        }
      });
      return true;
    case 'addFeature':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        if (!cls) {
          return;
        }
        if (msg.kind === 'EAttribute') {
          M.addAttribute(doc, cls, msg.name, msg.typeSel);
        } else {
          M.addReference(doc, cls, msg.name, msg.typeSel ?? { typeId: msg.classId }, msg.containment ?? false);
        }
      });
      return true;
    case 'deleteFeature':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (cls && feat) {
          M.removeFeatureDeep(doc, cls, feat);
        }
      });
      return true;
    case 'renameFeature':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (feat) {
          M.renameFeature(doc, feat, msg.name);
        }
      });
      return true;
    case 'setFeatureFlag':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (feat) {
          M.setFeatureFlag(feat, msg.flag, msg.value);
        }
      });
      return true;
    case 'setFeatureType':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (feat) {
          M.setFeatureType(doc, feat, msg.sel);
        }
      });
      return true;
    case 'setCardinality':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (feat) {
          M.setCardinality(feat, msg.lowerBound, msg.upperBound);
        }
      });
      return true;
    case 'setDefaultValueLiteral':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (feat) {
          M.setDefaultValueLiteral(feat, msg.value ?? undefined);
        }
      });
      return true;
    case 'setEOpposite':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const feat = cls ? M.findFeature(cls, msg.featureId) : undefined;
        if (feat) {
          M.setEOpposite(doc, feat, msg.raw ?? undefined);
        }
      });
      return true;
    case 'addSuperType':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        if (cls) {
          M.addSuperType(doc, cls, msg.superToken);
        }
      });
      return true;
    case 'removeSuperType':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        if (cls) {
          M.removeSuperType(doc, cls, msg.superToken);
        }
      });
      return true;
    case 'addLiteral':
      await mutate(docUri, (doc) => {
        const e = M.findClassifier(doc, msg.enumId);
        if (e) {
          M.addLiteral(doc, e, msg.name);
        }
      });
      return true;
    case 'setLiteralProp':
      await mutate(docUri, (doc) => {
        const e = M.findClassifier(doc, msg.enumId);
        const lit = e ? M.findLiteral(e, msg.literalId) : undefined;
        if (lit) {
          M.setLiteralProp(lit, msg.prop, msg.value);
        }
      });
      return true;
    case 'deleteLiteral':
      await mutate(docUri, (doc) => {
        const e = M.findClassifier(doc, msg.enumId);
        const lit = e ? M.findLiteral(e, msg.literalId) : undefined;
        if (e && lit) {
          M.removeLiteral(e, lit);
        }
      });
      return true;
    case 'addOperation':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        if (cls) {
          M.addOperation(doc, cls, msg.name);
        }
      });
      return true;
    case 'deleteOperation':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        if (cls && op) {
          M.removeOperation(cls, op);
        }
      });
      return true;
    case 'setOperationName':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        if (op) {
          M.setOperationName(op, msg.name);
        }
      });
      return true;
    case 'setOperationType':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        if (op) {
          M.setOperationType(doc, op, msg.sel);
        }
      });
      return true;
    case 'setOperationCardinality':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        if (op) {
          M.setCardinality(op, msg.lowerBound, msg.upperBound);
        }
      });
      return true;
    case 'addParameter':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        if (op) {
          M.addParameter(doc, op, msg.name, msg.typeSel);
        }
      });
      return true;
    case 'deleteParameter':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        if (op) {
          const param = findParam(op, msg.paramId);
          if (param) {
            M.removeParameter(op, param);
          }
        }
      });
      return true;
    case 'setParameterProp':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        const param = op ? findParam(op, msg.paramId) : undefined;
        if (param) {
          M.setParameterProp(param, msg.prop, msg.value);
        }
      });
      return true;
    case 'setParameterType':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        const param = op ? findParam(op, msg.paramId) : undefined;
        if (param) {
          M.setParameterType(doc, param, msg.sel);
        }
      });
      return true;
    case 'setParameterCardinality':
      await mutate(docUri, (doc) => {
        const cls = M.findClassifier(doc, msg.classId);
        const op = cls ? M.findOperation(cls, msg.opId) : undefined;
        const param = op ? findParam(op, msg.paramId) : undefined;
        if (param) {
          M.setCardinality(param, msg.lowerBound, msg.upperBound);
        }
      });
      return true;
    default:
      return false;
  }
}

async function mutate(docUri: string, fn: (doc: XDocument, root: XElement) => void): Promise<void> {
  const uri = vscode.Uri.parse(docUri);
  const document = await vscode.workspace.openTextDocument(uri);
  const text = document.getText();
  const { doc, error } = parseXml(text);
  if (!doc || error) {
    throw new Error(`Cannot edit: XML is not well-formed (${error ?? 'unknown'})`);
  }
  const root = doc.documentElement;
  if (!root) {
    throw new Error('Cannot edit: empty document');
  }
  fn(doc, root);
  const newText = serializeXml(doc);
  if (newText === text) {
    return;
  }
  const fullRange = new vscode.Range(document.positionAt(0), document.positionAt(text.length));
  const edit = new vscode.WorkspaceEdit();
  edit.replace(document.uri, fullRange, newText);
  await vscode.workspace.applyEdit(edit);
}

function findParam(op: XElement, paramId: string): XElement | undefined {
  const pname = paramId.split('/').pop() ?? '';
  const kids: XElement[] = [];
  const nodes = op.childNodes;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes.item(i);
    if (n && n.nodeType === 1) {
      kids.push(n as XElement);
    }
  }
  return kids.find((n) => (n.localName ?? n.tagName) === 'eParameters' && (n.getAttribute('name') ?? '') === pname);
}
