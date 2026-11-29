# Compiling & Installing the Ecore Studio plugin in VS Code

Ecore Studio is a **VS Code extension**. You compile it with **TypeScript**, package it as a **`.vsix`**, and install that `.vsix` in VS Code. No runtime network access is needed once installed; the only runtime dependency (`@xmldom/xmldom`) is bundled.

> Regenerate the animated GIFs in this page with `npm run wiki:gifs`. They are produced programmatically (not fabricated screenshots).

---

## Prerequisites

- **Node.js 18+** (LTS recommended; Node 20/22/24 fine) and **npm** — check `node --version`, `npm --version`.
- **VS Code 1.85+** — check `code --version` (the `code` CLI must be on `PATH`; in VS Code run `Ctrl+Shift+P` → **`Shell Command: Install 'code' command in PATH`**).
- **Git**.

---

## 1. Clone & install dependencies

![Clone and install](assets/01-clone-and-install.gif)

```sh
git clone https://github.com/satish-rpr/vscode-ecore-studio.git
cd vscode-ecore-studio
npm install
```

---

## 2. Compile (build `out/`)

![Compile](assets/02-compile.gif)

```sh
npm run compile          # tsc -p ./   ->  out/extension.js + out/...
# or: npm run watch      # rebuild on change
```

No output = success. Confirm `C:\GIT\vscode-ecore-studio\out\extension.js` (or `<repo>/out/extension.js`) exists.

**Sanity checks (optional):**
```sh
npm run test:all         # tsc + unit (ecore round-trip) + jsdom rendering + panel rendering
npm run test:extension   # real VS Code integration test (@vscode/test-electron)
```

---

## 3. Package a `.vsix`

![Package vsix](assets/03-package-vsix.gif)

```sh
npm run package          # npx @vscode/vsce package
# produces: vscode-ecore-studio-0.1.0.vsix  (version from package.json)
```

`npm run package` runs `npm run compile` first (`vscode:prepublish`).

---

## 4. Install in VS Code

### 4a. From the Extensions view (GUI)

![Install from VSIX](assets/04-install-from-vsix.gif)

1. `Ctrl+Shift+X` → **Extensions**.
2. Click **`···` (Views and More Actions)** → **Install from VSIX…**.
3. Pick `vscode-ecore-studio-0.1.0.vsix`. Accept the reload prompt.

### 4b. From the command line

![CLI install](assets/04b-install-cli.gif)

```sh
# Linux/macOS
code --install-extension ./vscode-ecore-studio-0.1.0.vsix --force

# Windows PowerShell
code --install-extension .\vscode-ecore-studio-0.1.0.vsix --force
```

`--force` reinstalls even though `version` is unchanged (`0.1.0`). List/uninstall:
```sh
code --list-extensions | findstr ecore                 # (Windows; use `grep ecore` on sh)
code --uninstall-extension ecore-studio.vscode-ecore-studio
```
(Extension id = `publisher.name` = `ecore-studio.vscode-ecore-studio`.)

---

## 5. Reload & open an `.ecore`

![Reload and open](assets/05-reload-and-open.gif)

1. `Ctrl+Shift+P` → **`Developer: Reload Window`**. *(Restarting VS Code isn't enough for a re-installed `.vsix`.)*
2. Open any **`.ecore`** file → it opens in **`Ecore Diagram`** by default. Switch with right-click → **Open With…**, or `Ctrl+Shift+P` → **`Ecore Studio: Open Ecore as Diagram`** / **`…as Text`**.
3. **`Ecore Studio: Show Ecore Tree + Details`** reveals the **Ecore Model** tree + **Ecore Details** panel.

**Quick test:** open `examples/library.ecore`, or `C:\GIT\go-arxml\artop\metamodel\R22-11\AUTOSAR.ecore` (large).

---

## 6. Development mode (F5 — no packaging)

For iterating on the extension itself:

```sh
npm install && npm run compile        # or npm run watch
# open this repo in VS Code, press F5  (Run Extension)
```

`.vscode/launch.json` + `.vscode/tasks.json` are included (`preLaunchTask: npm compile`). A second **Extension Development Host** window opens; open your `.ecore` **there**. It reloads on recompile.

---

## Updating / uninstalling

```sh
# update
npm run compile && npm run package
code --install-extension .\vscode-ecore-studio-0.1.0.vsix --force
```
Then `Ctrl+Shift+P` → **`Developer: Reload Window`**. Uninstall from Extensions view, or `code --uninstall-extension ecore-studio.vscode-ecore-studio`.

---

## Troubleshooting

- **Can't see changes / old version:** `version` stays `0.1.0`. **`npm run compile`**, **`npm run package`**, **uninstall + `code --install-extension … --force`**, **`Ctrl+Shift+P` → `Developer: Reload Window`.** Confirm no stale `ecore-studio.vscode-ecore-studio` in `code --list-extensions` and in `…/.vscode/extensions`.
- **`command 'workbench.view.panel' not found`:** old build; reinstall + reload. Current build uses `workbench.action.focusPanel`.
- **Which console?** `Ctrl+Shift+P` → **`Developer: Show Running Extensions`**; **extension host** log = `Ctrl+Shift+U`. **`Ctrl+Shift+P` → `Developer: Open Webview Developer Tools`** for the **canvas / `Ecore Details`** webviews (these are separate iframes; use it with the view focused). Extension logs are prefixed `[ecoreStudio]`.
- **`TreeError [ecoreStudio.modelTree] Invalid tree location`:** fixed (stable tree ids + `getParent` + coalesced refresh); reinstall + reload.
- **PowerShell 5.1 can **display** UTF-8-no-BOM as ANSI (misleading glyphs); the **file is valid UTF-8**. VS Code reads UTF-8. (Set-Content in PS5.1 can *re-write* files with a legacy encoding; prefer Set-Content -Encoding utf8 or edit in VS Code.)
- **`@xmldom/xmldom` / native build errors:** runtime dep is pure JS; `npm install` again. (No `sharp`/`canvas` needed to *use* the extension; `@napi-rs/canvas`+`omggif` are only for `npm run wiki:gifs`.)
- **`node-pre-gyp`/`sharp` errors when building wiki GIFs:** only `scripts/make-wiki-gifs.cjs` needs `@napi-rs/canvas`; the extension itself doesn't.

---

## What gets packaged

`npm run package` bundles `out/`, `media/`, `package.json`, `README.md`, `LICENSE`, and runtime `node_modules` (`@xmldom/xmldom`); excludes `src/`, `test/`, `.vscode/`, source maps (`.vscodeignore`). The diagram layout sidecar `<name>.ecorestudio.json` is written next to your `.ecore`, not inside the package.
