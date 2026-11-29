import * as vscode from 'vscode';
import type { ClassifierView, FeatureView } from './ecore/model';
import type { EcoreStudioController } from './controller';

type Node =
  | { kind: 'group'; group: 'classes' | 'enums' | 'datatypes'; docUri: string; id: string; parent?: Node }
  | { kind: 'classifier'; classifier: ClassifierView; docUri: string; id: string; parent?: Node }
  | { kind: 'feature'; feature: FeatureView; classifierId: string; docUri: string; id: string; parent?: Node }
  | { kind: 'operation'; name: string; classifierId: string; docUri: string; id: string; parent?: Node };

export class EcoreModelTreeProvider implements vscode.TreeDataProvider<Node> {
  private readonly _onDidChangeTreeData = new vscode.EventEmitter<Node | undefined | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;
  private treeView: vscode.TreeView<Node> | undefined;
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly controller: EcoreStudioController) {
    // Rebuild only on model/active-doc changes. Selection highlight is handled by VS Code,
    // and rebuilding on selection churn is what corrupts large trees (Invalid tree location).
    controller.onDidChangeModel(() => this.refresh());
    controller.onDidChangeActiveDoc(() => this.refresh());
  }

  attach(view: vscode.TreeView<Node>): void {
    this.treeView = view;
  }

  /** Coalesced refresh (one rebuild per burst; large models get many events at once). */
  refresh(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      this._onDidChangeTreeData.fire(undefined);
    }, 40);
  }

  getTreeItem(node: Node): vscode.TreeItem {
    if (node.kind === 'group') {
      const titles = { classes: 'Classes', enums: 'Enumerations', datatypes: 'Data Types' } as const;
      const icons = { classes: 'symbol-class', enums: 'symbol-enum', datatypes: 'symbol-structure' } as const;
      const hasKids = this.groupHasKids(node);
      const item = new vscode.TreeItem(titles[node.group], hasKids ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
      item.id = node.id;
      item.iconPath = new vscode.ThemeIcon(icons[node.group]);
      item.contextValue = 'group';
      return item;
    }
    if (node.kind === 'classifier') {
      const c = node.classifier;
      const item = new vscode.TreeItem(c.name, vscode.TreeItemCollapsibleState.Collapsed);
      item.id = node.id;
      const hasKids =
        (c.kind === 'EClass' && (c.features.length > 0 || c.operations.length > 0)) ||
        (c.kind === 'EEnum' && c.literals.length > 0);
      item.collapsibleState = hasKids ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None;
      item.iconPath = new vscode.ThemeIcon(c.kind === 'EClass' ? 'symbol-class' : c.kind === 'EEnum' ? 'symbol-enum' : 'symbol-structure');
      item.description =
        c.kind === 'EClass' ? [c.abstract ? 'abstract' : '', c.interface ? 'interface' : ''].filter(Boolean).join(' ') || c.kind : c.kind;
      item.tooltip = `${c.kind} ${c.name}\n${c.id}`;
      item.contextValue = 'classifier';
      item.command = { command: 'ecoreStudio.revealClassifier', title: 'Reveal', arguments: [node] };
      return item;
    }
    if (node.kind === 'feature') {
      const f = node.feature;
      const item = new vscode.TreeItem(f.name, vscode.TreeItemCollapsibleState.None);
      item.id = node.id;
      item.iconPath = new vscode.ThemeIcon(f.kind === 'EAttribute' ? 'symbol-field' : 'symbol-reference');
      item.description = `: ${f.type.name || '?'}`;
      item.tooltip = `${f.kind} ${f.name}`;
      item.contextValue = f.kind === 'EAttribute' ? 'attribute' : 'reference';
      item.command = { command: 'ecoreStudio.revealClassifier', title: 'Reveal', arguments: [node] };
      return item;
    }
    const item = new vscode.TreeItem(node.name, vscode.TreeItemCollapsibleState.None);
    item.id = node.id;
    item.iconPath = new vscode.ThemeIcon('symbol-method');
    item.contextValue = 'operation';
    return item;
  }

  getParent(node: Node): Node | undefined {
    return node.parent;
  }

  getChildren(element?: Node): Node[] {
    const docUri = this.controller.activeDocUri;
    const model = this.controller.activeModel();
    if (!docUri || !model) {
      return [];
    }
    if (!element) {
      const classes = model.classifiers.filter((c) => c.kind === 'EClass');
      const enums = model.classifiers.filter((c) => c.kind === 'EEnum');
      const dts = model.classifiers.filter((c) => c.kind === 'EDataType');
      const groups: Node[] = [];
      if (classes.length) groups.push({ kind: 'group', group: 'classes', docUri, id: `${docUri}::group:classes` });
      if (enums.length) groups.push({ kind: 'group', group: 'enums', docUri, id: `${docUri}::group:enums` });
      if (dts.length) groups.push({ kind: 'group', group: 'datatypes', docUri, id: `${docUri}::group:datatypes` });
      return groups;
    }
    if (element.kind === 'group') {
      const cls = model.classifiers;
      let filtered: ClassifierView[];
      if (element.group === 'classes') filtered = cls.filter((c) => c.kind === 'EClass');
      else if (element.group === 'enums') filtered = cls.filter((c) => c.kind === 'EEnum');
      else filtered = cls.filter((c) => c.kind === 'EDataType');
      filtered = filtered.slice().sort((a, b) => a.name.localeCompare(b.name));
      return filtered.map((classifier) => ({ kind: 'classifier', classifier, docUri, id: `${docUri}::${classifier.id}`, parent: element }));
    }
    if (element.kind === 'classifier') {
      const c = element.classifier;
      const kids: Node[] = [];
      if (c.kind === 'EClass') {
        for (const f of c.features) kids.push({ kind: 'feature', feature: f, classifierId: c.id, docUri, id: `${docUri}::${f.id}`, parent: element });
        for (const op of c.operations) kids.push({ kind: 'operation', name: op.name, classifierId: c.id, docUri, id: `${docUri}::op:${c.id}:${op.name}`, parent: element });
      } else if (c.kind === 'EEnum') {
        for (const l of c.literals) kids.push({ kind: 'operation', name: l.name, classifierId: c.id, docUri, id: `${docUri}::lit:${c.id}:${l.name}`, parent: element });
      }
      return kids;
    }
    return [];
  }

  private groupHasKids(node: Node & { kind: 'group' }): boolean {
    const cls = this.controller.activeModel()?.classifiers ?? [];
    if (node.group === 'classes') return cls.some((c) => c.kind === 'EClass');
    if (node.group === 'enums') return cls.some((c) => c.kind === 'EEnum');
    return cls.some((c) => c.kind === 'EDataType');
  }

  /** reveal + select a classifier/feature in the diagram. */
  reveal(node: Node): void {
    const docUri = node.docUri;
    const id = node.kind === 'classifier' ? node.classifier.id : node.kind === 'feature' ? node.classifierId : null;
    if (docUri && id) {
      this.controller.setSelection(docUri, id);
    }
  }

  get view(): vscode.TreeView<Node> | undefined {
    return this.treeView;
  }
}
