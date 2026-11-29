/* Bottom-panel "Ecore Details" webview. */
(function () {
  'use strict';
  const vscode = acquireVsCodeApi();
  const root = document.getElementById('details-root');

  function render(msg) {
    if (!window.EcorePanel) return;
    window.EcorePanel.render(root, {
      model: msg.model,
      selectedId: msg.selectedId,
      post: (m) => vscode.postMessage(m),
    });
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'details') render(msg);
  });

  vscode.postMessage({ type: 'ready' });
})();
