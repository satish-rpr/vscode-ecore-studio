import * as vscode from 'vscode';
import { EcoreEditorProvider } from './ecoreEditorProvider';
import { EcoreStudioController } from './controller';
import { EcoreModelTreeProvider } from './treeProvider';
import { EcoreDetailsViewProvider } from './detailsView';

export function activate(context: vscode.ExtensionContext): EcoreStudioController {
  const controller = new EcoreStudioController();
  context.subscriptions.push({ dispose: () => controller.dispose() });

  const provider = new EcoreEditorProvider(context, controller);

  context.subscriptions.push(
    vscode.window.registerCustomEditorProvider(EcoreEditorProvider.viewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
      supportsMultipleEditorsPerDocument: false,
    })
  );

  // ----- tree view (model explorer) -----
  const treeProvider = new EcoreModelTreeProvider(controller);
  const treeView = vscode.window.createTreeView('ecoreStudio.modelTree', { treeDataProvider: treeProvider, showCollapseAll: true });
  treeProvider.attach(treeView);
  context.subscriptions.push(treeView);

  // ----- details view in the bottom panel -----
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(EcoreDetailsViewProvider.viewType, new EcoreDetailsViewProvider(context, controller), { webviewOptions: { retainContextWhenHidden: true } })
  );

  // ----- selection sync + commands -----
  context.subscriptions.push(
    vscode.commands.registerCommand('ecoreStudio.revealClassifier', (node: unknown) => {
      // tree item node
      const n = node as { kind?: string; docUri?: string; classifier?: { id: string }; classifierId?: string };
      const docUri = n?.docUri;
      const id = n?.kind === 'classifier' ? n.classifier?.id : n?.classifierId ?? null;
      if (docUri) {
        controller.setSelection(docUri, id ?? null);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('ecoreStudio.openAsDiagram', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) {
        void vscode.window.showInformationMessage('Open a .ecore file first.');
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', target, EcoreEditorProvider.viewType);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('ecoreStudio.openAsText', async (uri?: vscode.Uri) => {
      const target = uri ?? vscode.window.activeTextEditor?.document.uri;
      if (!target) {
        void vscode.window.showInformationMessage('Open a .ecore file first.');
        return;
      }
      await vscode.commands.executeCommand('vscode.openWith', target, 'default');
    })
  );


  // focus commands (VS Code also auto-creates <viewId>.focus for registered views)
  context.subscriptions.push(
    vscode.commands.registerCommand('ecoreStudio.show', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.ecoreStudio'); // reveal activity-bar container
      await vscode.commands.executeCommand('ecoreStudio.modelTree.focus');
      // reveal bottom panel + focus details view (correct command ids; guarded)
      await vscode.commands.executeCommand('workbench.action.focusPanel').then(undefined, () => undefined);
      await vscode.commands.executeCommand('ecoreStudio.details.focus').then(undefined, () => undefined);
    })
  );

  // track active ecore document for tree + details
  const updateActive = () => {
    const editor = vscode.window.activeTextEditor;
    if (editor && editor.document.languageId === 'xml' && editor.document.uri.path.endsWith('.ecore')) {
      controller.setActiveDoc(editor.document.uri.toString());
    }
  };
  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(updateActive));
  updateActive();

  return controller;
}

export function deactivate(): void {
  // nothing to clean up
}



