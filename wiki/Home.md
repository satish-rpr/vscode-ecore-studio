# Ecore Studio — Wiki

WYSIWYG VS Code plugin to **view and edit Eclipse EMF `.ecore` files diagrammatically**, similar to Eclipse Ecore Tools. The `.ecore` XML stays the source of truth; edits are applied as `WorkspaceEdit`s (undo/redo + save via VS Code); layout is kept in a sidecar `<name>.ecorestudio.json`.

## Pages

- **[Compiling & Installing](Compiling-and-Installing.md)** — prerequisites, `npm run compile`, `npm run package`, install `.vsix` (GUI + CLI), reload, F5 dev mode, update/uninstall, troubleshooting. *(with animated GIFs)*
- **Project README** — `../README.md` (features, architecture, key design decisions, roadmap).

## Features at a glance

- **`Ecore Diagram`** custom editor for `*.ecore`.
- Per-kind contrasting colors; inheritance + reference + containment edges; cardinality; operations; enums; datatypes; readable in light/dark/high-contrast.
- **Ecore Model** tree view (classes / enumerations / data types → attributes + references + operations).
- **Ecore Details** webview in the **bottom panel**; auto-populates on canvas/tree selection; falls back to `EPackage`; **scrollbars**; editing.
- WYSIWYG editing + automatic **reference rewriting on rename**; unknown XML preserved; **fast on large models** (e.g. AUTOSAR).

## Build / test / package

```sh
npm install
npm run compile          # tsc -> out/
npm run test:all         # unit + jsdom rendering
npm run test:extension   # real VS Code integration test
npm run package          # -> .vsix
npm run wiki:gifs        # regenerate animated GIFs in wiki/assets
```

## Publishing this wiki to GitHub

This `wiki/` folder mirrors the repo's GitHub Wiki. To publish:

```sh
git clone https://github.com/satish-rpr/vscode-ecore-studio.wiki.git
# copy wiki/Home.md + wiki/Compiling-and-Installing.md + wiki/assets/*.gif into it, commit, push
```
(Requires push access to the repo's Wiki.)
