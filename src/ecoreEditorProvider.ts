import * as vscode from 'vscode';
import { parseEcore } from './ecore/parse';
import { EcoreStudioController } from './controller';
import { LayoutStore } from './layoutStore';
import type { ExtensionMessage, WebviewMessage } from './protocol';

export class EcoreEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = 'ecoreStudio.editor';

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly controller: EcoreStudioController
  ) {}

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const webview = webviewPanel.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webview.html = this.getHtml(webview);

    const docUri = document.uri.toString();
    const layoutStore = new LayoutStore(document.uri);
    await layoutStore.load();

    const send = (msg: ExtensionMessage) => webview.postMessage(msg);

    // debounce model rebuilds (large docs + frequent changes)
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;

    const updateWebview = () => {
      const text = document.getText();
      const { model, error } = parseEcore(text);
      if (error || !model) {
        void send({ type: 'error', message: error ?? 'Could not parse ecore', docUri });
        return;
      }
      this.controller.setModel(docUri, model);
      void send({
        type: 'model',
        model,
        layout: layoutStore.get(),
        docUri,
        sidecarUri: layoutStore.sidecarUri.toString(),
      });
    };

    const scheduleUpdate = () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(updateWebview, 120);
    };

    const changeSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== docUri) {
        return;
      }
      scheduleUpdate();
    });

    const msgSub = webview.onDidReceiveMessage((msg: WebviewMessage) => {
      void this.handleMessage(msg, docUri, layoutStore, send, scheduleUpdate);
    });

    const selSub = this.controller.onDidChangeSelection((sel) => {
      if (sel.docUri === docUri) void send({ type: 'select', id: sel.id });
    });

    const focusSub = webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.active) {
        this.controller.setActiveDoc(docUri);
      }
    });

    webviewPanel.onDidDispose(() => {
      changeSub.dispose();
      msgSub.dispose();
      selSub.dispose();
      focusSub.dispose();
      if (debounceTimer) {
        clearTimeout(debounceTimer);
      }
    });

    this.controller.setActiveDoc(docUri);
    updateWebview();
  }

  private async handleMessage(
    msg: WebviewMessage,
    docUri: string,
    layoutStore: LayoutStore,
    send: (m: ExtensionMessage) => Thenable<boolean>,
    scheduleUpdate: () => void
  ): Promise<void> {
    switch (msg.type) {
      case 'ready':
      case 'requestModel':
        scheduleUpdate();
        return;
      case 'select':
        console.log('[ecoreStudio] canvas select', JSON.stringify(msg.id));
        this.controller.setSelection(docUri, msg.id);
        // ensure the Ecore Details view exists + is revealed (only for a real selection; don't steal keyboard on deselect)
        if (msg.id) { void vscode.commands.executeCommand('ecoreStudio.details.focus').then(undefined, () => undefined); }
        return;
      // layout-only
      case 'moveNode':
        layoutStore.moveNode(msg.id, msg.x, msg.y);
        return;
      case 'setView':
        layoutStore.setView(msg.scale, msg.tx, msg.ty);
        return;
      case 'setLayout':
        layoutStore.setLayout(msg.layout);
        return;
      case 'autoLayout':
        layoutStore.setLayout(msg.layout);
        void send({ type: 'layout', layout: layoutStore.get() });
        return;
      default: {
        // model edit -> shared router\s*\n        await this.controller.handleEdit(docUri, msg);
        // keep layout key in sync on rename / remove
        if (msg.type === 'renameClassifier') {
          const parts = msg.id.split('/');
          parts[parts.length - 1] = msg.name;
          layoutStore.renameNode(msg.id, parts.join('/'));
        } else if (msg.type === 'deleteClassifier') {
          layoutStore.removeNode(msg.id);
        }
        scheduleUpdate();
      }
    }
  }

  private getHtml(webview: vscode.Webview): string {
    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'main.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'style.css'));
    const nonce = getNonce();
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `font-src ${webview.cspSource}`,
    ].join('; ');
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link href="${styleUri}" rel="stylesheet" />
  <title>Ecore Diagram</title>
</head>
<body>
  <div id="app">
    <header id="toolbar">
      <div class="tb-group">
        <button id="btn-add-class" title="Add EClass">+ Class</button>
        <button id="btn-add-enum" title="Add EEnum">+ Enum</button>
        <button id="btn-add-datatype" title="Add EDataType">+ DataType</button>
      </div>
      <div class="tb-group">
        <button id="btn-layout" title="Re-run auto layout">Auto Layout</button>
        <button id="btn-fit" title="Fit diagram to view">Fit</button>
        <button id="btn-zoom-in" title="Zoom in">+</button>
        <button id="btn-zoom-out" title="Zoom out">&minus;</button>
        <button id="btn-zoom-reset" title="Reset zoom">100%</button>
      </div>
      <span id="status" class="status"></span>
    </header>
    <div id="main">
      <svg id="canvas" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <marker id="arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" class="marker-open" />
          </marker>
          <marker id="arrow-triangle" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
            <path d="M0,0 L12,6 L0,12 z" class="marker-triangle" />
          </marker>
          <marker id="diamond-filled" viewBox="0 0 14 10" refX="0" refY="5" markerWidth="12" markerHeight="9" orient="auto-start-reverse">
            <path d="M0,5 L7,0 L14,5 L7,10 z" class="marker-diamond" />
          </marker>
        </defs>
        <g id="viewport"></g>
      </svg>
    </div>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}








