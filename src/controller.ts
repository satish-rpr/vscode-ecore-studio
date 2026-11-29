import * as vscode from 'vscode';
import type { DiagramModel } from './ecore/model';
import { applyEcoreEdit } from './editing';
import type { WebviewMessage } from './protocol';

export interface Selection {
  docUri: string;
  id: string | null;
}

/**
 * Shared state across the diagram editor, tree view, and bottom-panel details view.
 */
export class EcoreStudioController {
  readonly _onDidChangeModel = new vscode.EventEmitter<{ docUri: string; model: DiagramModel }>();
  readonly onDidChangeModel = this._onDidChangeModel.event;
  readonly _onDidChangeSelection = new vscode.EventEmitter<Selection>();
  readonly onDidChangeSelection = this._onDidChangeSelection.event;
  readonly _onDidChangeActiveDoc = new vscode.EventEmitter<string | undefined>();
  readonly onDidChangeActiveDoc = this._onDidChangeActiveDoc.event;

  private readonly models = new Map<string, DiagramModel>();
  private _selection: Selection | null = null;
  private _activeDocUri: string | undefined;

  /** doc uri currently providing a model (active ecore editor). */
  get activeDocUri(): string | undefined {
    return this._activeDocUri;
  }

  get selection(): Selection | null {
    return this._selection;
  }

  modelFor(docUri: string | undefined): DiagramModel | undefined {
    return docUri ? this.models.get(docUri) : undefined;
  }

  activeModel(): DiagramModel | undefined {
    return this.modelFor(this._activeDocUri);
  }

  setActiveDoc(docUri: string | undefined): void {
    if (this._activeDocUri !== docUri) {
      this._activeDocUri = docUri;
      this._onDidChangeActiveDoc.fire(docUri);
      this._onDidChangeModel.fire({ docUri: docUri ?? '', model: this.activeModel() ?? emptyModel() });
    }
  }

  setModel(docUri: string, model: DiagramModel): void {
    this.models.set(docUri, model);
    if (this._activeDocUri === undefined) {
      this._activeDocUri = docUri;
    }
    this._onDidChangeModel.fire({ docUri, model });
  }

  setSelection(docUri: string, id: string | null): void {
    this._selection = { docUri, id };
    this._onDidChangeSelection.fire(this._selection);
  }

  clearSelection(): void {
    if (this._selection) {
      this._selection = null;
      this._onDidChangeSelection.fire({ docUri: this._activeDocUri ?? '', id: null });
    }
  }

  /** Route a model-edit message (from diagram or details webview) to the document. */
  async handleEdit(docUri: string, msg: WebviewMessage): Promise<void> {
    try {
      await applyEcoreEdit(docUri, msg);
      // onDidChangeTextDocument will trigger model refresh + broadcast
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      void vscode.window.showErrorMessage(`Ecore Studio: ${message}`);
    }
  }

  dispose(): void {
    this._onDidChangeModel.dispose();
    this._onDidChangeSelection.dispose();
    this._onDidChangeActiveDoc.dispose();
  }
}

function emptyModel(): DiagramModel {
  return { pkg: { name: '', nsURI: '', nsPrefix: '' }, packages: [], classifiers: [], warnings: [] };
}
