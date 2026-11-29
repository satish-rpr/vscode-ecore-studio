import * as vscode from 'vscode';
import type { DiagramLayout } from './protocol';

export function sidecarUriFor(docUri: vscode.Uri): vscode.Uri {
  const s = docUri.toString();
  // model.ecore -> model.ecore.ecorestudio.json
  const mapped = s.endsWith('.ecore') ? s.slice(0, -'.ecore'.length) + '.ecorestudio.json' : s + '.ecorestudio.json';
  return vscode.Uri.parse(mapped);
}

/** Per-document diagram layout persisted in a sidecar JSON file. */
export class LayoutStore {
  private layout: DiagramLayout = { nodes: {} };
  readonly sidecarUri: vscode.Uri;

  constructor(docUri: vscode.Uri) {
    this.sidecarUri = sidecarUriFor(docUri);
  }

  async load(): Promise<DiagramLayout> {
    try {
      const bytes = await vscode.workspace.fs.readFile(this.sidecarUri);
      const text = Buffer.from(bytes).toString('utf8');
      const parsed = JSON.parse(text) as DiagramLayout;
      if (parsed && typeof parsed === 'object' && parsed.nodes && typeof parsed.nodes === 'object') {
        this.layout = { nodes: parsed.nodes, view: parsed.view };
      }
    } catch {
      // no sidecar yet
    }
    return this.get();
  }

  get(): DiagramLayout {
    return { nodes: { ...this.layout.nodes }, view: this.layout.view ? { ...this.layout.view } : undefined };
  }

  setLayout(layout: DiagramLayout): void {
    this.layout = { nodes: { ...layout.nodes }, view: layout.view };
    void this.save();
  }

  moveNode(id: string, x: number, y: number): void {
    this.layout.nodes[id] = { ...this.layout.nodes[id], x, y };
    void this.save();
  }

  setView(scale: number, tx: number, ty: number): void {
    this.layout.view = { scale, tx, ty };
    void this.save();
  }

  renameNode(oldId: string, newId: string): void {
    if (oldId !== newId && this.layout.nodes[oldId]) {
      this.layout.nodes[newId] = this.layout.nodes[oldId];
      delete this.layout.nodes[oldId];
      void this.save();
    }
  }

  removeNode(id: string): void {
    if (this.layout.nodes[id]) {
      delete this.layout.nodes[id];
      void this.save();
    }
  }

  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  async save(): Promise<void> { await this.saveDebounced(); }
  private saveDebounced(): void {
    if (this.saveTimer) { clearTimeout(this.saveTimer); }
    this.saveTimer = setTimeout(() => { void this.flush(); }, 200);
  }
  async flush(): Promise<void> {
    try {
      const data = Buffer.from(JSON.stringify(this.layout, null, 2), 'utf8');
      await vscode.workspace.fs.writeFile(this.sidecarUri, data);
    } catch { /* best-effort; ignore write failures (e.g. read-only fs) */ }
  }
}


