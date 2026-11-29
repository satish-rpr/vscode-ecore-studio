# Ecore Studio — WYSIWYG ecore editor for VS Code

A VS Code extension that lets you **view and edit [Eclipse EMF](https://www.eclipse.org/modeling/emf/) `.ecore` files diagrammatically**, with a WYSIWYG experience similar to [Eclipse Ecore Tools](https://www.eclipse.org/ecoretools/).

The `.ecore` XML file remains the single source of truth. The diagram is a live view onto it: every edit you make in the diagram is applied back to the XML (and vice‑versa — raw text edits re-render the diagram). Undo/redo, dirty state, and saving are handled by VS Code.

## Features

- **Custom diagram editor** registered for `*.ecore`. Open any `.ecore` file and you get the diagram; use *Reopen With → Text Editor* to see raw XML, or the **Ecore Studio: Open Ecore as Text / as Diagram** commands.
- **Faithful rendering**
  - `EClass` boxes with attributes and operations compartments (abstract = italic, `«interface»`/`«abstract»` keyword)
  - `EEnum` (`«enumeration»`) with literals, `EDataType` (`«dataType»`) with `instanceClassName`
  - **Inheritance** edges (hollow triangle) from `eSuperTypes`
  - **References** (open arrow) with name + cardinality; **containment** (filled diamond); opposite pairs; self references
  - Nested packages (flattened with package path), built-in Ecore datatypes, `EString`/`EInt`/… 
- **WYSIWYG editing** (all applied as minimal `WorkspaceEdit`s; unknown XML is preserved)
  - Rename classifiers and features — **references are rewritten automatically** (`eType`, `eSuperTypes`, `eOpposite`)
  - Add / delete `EClass`, `EEnum`, `EDataType`
  - Add / delete **attributes** and **references**; set type (built-in Ecore datatype or local classifier), cardinality `[lower..upper]`, `defaultValueLiteral`, `iD`, containment, `resolveProxies`, `eOpposite`, `ordered`, `unique`, `changeable`, `volatile`, `transient`, `unsettable`, `derived`
  - Add / remove **supertypes**, **operations** (+ return type + parameters), **enum literals** (+ value/literal), edit **package** `name` / `nsURI` / `nsPrefix`, `abstract`, `interface`, `serializable`
- **Diagram layout**
  - Deterministic **auto-layout** (inheritance-aware layering); *Auto Layout* re-runs it
  - **Drag** nodes to move them; **pan** (drag empty space) and **zoom** (wheel / buttons); *Fit* to view
  - Layout persisted in a **sidecar** `<name>.ecorestudio.json` next to the `.ecore` file (like Eclipse's separate `.aird`); the model XML stays clean. Safe to delete the sidecar to reset layout.
- **Fast on large models** (e.g. a 3.3 MB, ~3k-classifier AUTOSAR metamodel): one-pass reference index (O(1) type/opposite/supertype resolution instead of O(n^2) recursive scanning; `parseEcore` ~2.2 s -> ~0.37 s), layout computed **once per model change** with O(n+e) inheritance-depth, **requestAnimationFrame**-scheduled redraw, **viewport culling**, **level-of-detail** (members/edges hidden when zoomed out), **HTML-string batching**, debounced document refresh, no double re-render, memoized sizing. No latency/sluggishness.
- **Per-kind contrasting colors**: `EClass` vs `EEnum` vs `EDataType` each have a distinct contrasting color (stroke + header tint + title), separate in light / dark / high-contrast themes.
- **Model tree view** (`Ecore Studio` activity-bar container, `Ecore Model` tree): Classes / Enumerations / Data Types groups; expand a classifier to see **attributes + references** (+ operations / enum literals); click to select + reveal in diagram; synced selection.
- **Details in the bottom panel**: `Ecore Details` webview view in VS Code's panel (alongside Debug Console / Terminal / Ports / Output); shows the selected classifier + editing UI; selection synced across diagram / tree / panel; replaces the in-editor right-side panel.
- **Theme-aware, high-contrast rendering**: explicit contrasting palettes keyed to VS Code's `vscode-dark` / `vscode-light` / `vscode-high-contrast` modes (all SVG text/edges/labels/markers have solid, high-contrast fills + `prefers-color-scheme` fallback); nothing renders dark-on-dark.
- **Robust**: malformed XML or a non-`EPackage` root shows a clear error instead of breaking; raw XML editing stays available; no runtime network access.

## Wiki

**[Compiling & Installing (with animated GIFs)](wiki/Compiling-and-Installing.md)** · [Wiki home](wiki/Home.md) · regenerate GIFs with `npm run wiki:gifs`.

## Getting started (development)

Requires Node.js 18+ and VS Code 1.85+.

```sh
npm install
npm run compile        # tsc -> out/
npm test               # XML/ecore round-trip + editing smoke tests
```

Press **F5** (or *Run Extension*) in VS Code to launch an Extension Development Host, then open `examples/library.ecore`.

Package a `.vsix`:

```sh
npm run package        # npx @vscode/vsce package
```

## Architecture

```
src/
  extension.ts              activation + commands
  ecoreEditorProvider.ts    CustomTextEditorProvider; webview host; message router; WorkspaceEdit application
  ecore/
    model.ts                shared view-model types (DiagramModel, ClassifierView, FeatureView, ...)
    dom.ts                  @xmldom/xmldom helpers; namespace handling; parse/serialize
    refs.ts                 EMF reference parsing/resolution (`#//Foo`, `#//Pkg/Foo`, `#/0/1`, `ecore:EDataType ns#//EString`, `xsi:type`, ...)
    parse.ts                XML -> DiagramModel
    mutate.ts               editing operations on the DOM (rename + reference rewriting, add/remove, ...)
  layoutStore.ts            sidecar layout persistence
  protocol.ts               webview <-> extension message protocol
media/
  main.js                   webview: SVG renderer, auto-layout, drag/pan/zoom, properties panel
  style.css
src/test/runTests.ts        smoke tests
examples/library.ecore      sample model
```

### Key design decisions

- **`CustomTextEditorProvider`** keeps a real `TextDocument` as source of truth; edits are applied as a single full-document `WorkspaceEdit`, so undo/redo and save come for free and text/diagram stay in sync.
- **Minimal mutation + faithful re-serialization**: we parse to a DOM, change only what changed, re-serialize; comments, CDATA, unknown attributes/elements, namespace prefixes, and XML declaration survive. Namespaces are matched by URI (not prefix) and new elements follow the document's existing prefix style (`ecore:` vs default ns; `xsi:type` prefix).
- **Name-based references**: EMF references are name/fragment based (`#//Foo`, `eOpposite="#//A/r"`), so renaming rewrites all local references to stay consistent. Cross-document references are read and preserved but not rewritten.
- **Layout separation**: diagram geometry never pollutes the model file.
- **No bundler required for the webview**: plain JS + CSS; the extension host uses `tsc`. The only runtime dependency is `@xmldom/xmldom`.

## Known limitations / roadmap

- Cross-document (`href`) references are displayed and preserved but not resolved across files or rewritten.
- eOpposite pairs are edited as raw reference strings; no automatic creation of the matching opposite feature.
- Reference editing for `EOperation`/`EParameter` cardinality in the panel is partial (operations are fully supported in XML; panel exposes common fields).
- Layout is not shared with Eclipse's `.aird` files.
- No Sirius/EMF runtime integration; this is a pure XML/webview editor.

## License

MIT (see [LICENSE](LICENSE)).



