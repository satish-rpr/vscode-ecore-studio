import * as vscode from 'vscode';
import type { EcoreStudioController } from './controller';
import type { WebviewMessage } from './protocol';

export class EcoreDetailsViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'ecoreStudio.details';
  private view: vscode.WebviewView | undefined;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly controller: EcoreStudioController
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg: WebviewMessage) => {
      if (msg.type === 'ready') {
        this.push();
        return;
      }
      const docUri = this.controller.selection?.docUri ?? this.controller.activeDocUri;
      if (!docUri) {
        return;
      }
      if (msg.type === 'select') {
        this.controller.setSelection(docUri, msg.id);
        return;
      }
      await this.controller.handleEdit(docUri, msg);
      this.push();
    });

    const modelSub = this.controller.onDidChangeModel(() => this.push());
    const selSub = this.controller.onDidChangeSelection(() => this.push());
    const activeSub = this.controller.onDidChangeActiveDoc(() => this.push());
    webviewView.onDidDispose(() => {
      modelSub.dispose();
      selSub.dispose();
      activeSub.dispose();
    });

    this.push();
  }

  private push(): void {
    if (!this.view) {
      return;
    }
    console.log('[ecoreStudio] details push', JSON.stringify({ sel: this.controller.selection ?? null, cls: this.controller.activeModel()?.classifiers.length ?? 0 }));
    const docUri = this.controller.activeDocUri;
    const model = this.controller.activeModel();
    const sel = this.controller.selection;
    void this.view.webview.postMessage({
      type: 'details',
      model: model ?? null,
      selectedId: sel?.id ?? null,
      selectedDocUri: sel?.docUri ?? docUri ?? null,
    });
  }

  private getHtml(webview: vscode.Webview): string {
    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    const panelUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'ecorePanel.js'));
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'details.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'style.css'));
    const nonce = getNonce();
    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `font-src ${webview.cspSource}`,
    ].join('; ');
    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <link href="${styleUri}" rel="stylesheet" />
</head>
<body class="panel-body">
  <div id="details-root"><p class="muted">Select a class, enum, or data type.</p></div>
  <script nonce="${nonce}" src="${panelUri}"></script>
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






