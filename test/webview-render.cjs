/* Smoke test: render media/main.js in jsdom with a stubbed VS Code API. Run: npm run test:webview */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');

const html = `<!DOCTYPE html><html><body>
<div id="app"><header id="toolbar">
<button id="btn-add-class"></button><button id="btn-add-enum"></button><button id="btn-add-datatype"></button>
<button id="btn-layout"></button><button id="btn-fit"></button><button id="btn-zoom-in"></button><button id="btn-zoom-out"></button><button id="btn-zoom-reset"></button>
<span id="status"></span></header>
<div id="main"><svg id="canvas"><defs></defs><g id="viewport"></g></svg>
<aside id="panel"><div id="panel-empty"></div><div id="panel-content" hidden></div></aside></div></div>
</body></html>`;

const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
const { window } = dom;

const posted = [];
window.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(m), getState: () => undefined, setState: () => {} });

window.eval(fs.readFileSync(path.join(root, 'media', 'main.js'), 'utf8'));

const model = {
  pkg: { name: 'library', nsURI: 'http://x', nsPrefix: 'lib' },
  packages: [{ name: 'library', nsURI: 'http://x', nsPrefix: 'lib' }],
  warnings: [],
  classifiers: [
    {
      kind: 'EClass', id: '#//Book', name: 'Book', packagePath: [], abstract: false, interface: false, superTypes: [], superTypeIds: [],
      features: [
        { kind: 'EAttribute', id: '#//Book/title', name: 'title', lowerBound: 0, upperBound: 1, changeable: true, volatile: false, transient: false, unsettable: false, derived: false, ordered: true, unique: true, type: { raw: 'x', name: 'EString' }, iD: false },
        { kind: 'EReference', id: '#//Book/author', name: 'author', lowerBound: 0, upperBound: 1, changeable: true, volatile: false, transient: false, unsettable: false, derived: false, ordered: true, unique: true, type: { raw: '#//Author', name: 'Author', typeId: '#//Author' }, containment: false, resolveProxies: true },
      ],
      operations: [{ id: '#//Book/format', name: 'format', lowerBound: 0, upperBound: 1, type: { raw: 'x', name: 'EString' }, parameters: [] }],
    },
    { kind: 'EClass', id: '#//Author', name: 'Author', packagePath: [], abstract: true, interface: false, superTypes: [], superTypeIds: [], features: [], operations: [] },
    { kind: 'EClass', id: '#//Magazine', name: 'Magazine', packagePath: [], abstract: false, interface: false, superTypes: ['#//Book'], superTypeIds: ['#//Book'], features: [], operations: [] },
    { kind: 'EEnum', id: '#//Genre', name: 'Genre', packagePath: [], literals: [{ id: '#//Genre/SCIFI', name: 'SCIFI', value: 0 }] },
    { kind: 'EDataType', id: '#//ISBN', name: 'ISBN', packagePath: [], instanceClassName: 'java.lang.String', serializable: true },
  ],
};

window.dispatchEvent(new window.MessageEvent('message', { data: { type: 'model', model, layout: { nodes: {} }, docUri: 'file:///x.ecore' } }));

async function main() {
  await new Promise(r => setTimeout(r, 40)); // allow rAF-scheduled draw
  const viewport = window.document.getElementById('viewport');
const nodes = viewport.querySelectorAll('.node');
const edges = viewport.querySelectorAll('.edge');
const inheritEdges = Array.from(edges).filter((e) => e.classList.contains('inherit'));

console.log('nodes rendered:', nodes.length);
console.log('edges rendered:', edges.length);
console.log('inherit edges:', inheritEdges.length);
console.log('posted ready:', posted.some((m) => m.type === 'ready'));

const failures = [];
if (nodes.length < 5) failures.push('expected >=5 nodes');
if (inheritEdges.length < 1) failures.push('expected inheritance edge');
if (!posted.some((m) => m.type === 'ready')) failures.push('expected ready message');
if (!Array.from(viewport.querySelectorAll('.member')).some((t) => t.textContent.includes('title : EString'))) failures.push('expected attribute member');

if (failures.length) { console.error('FAIL:', failures.join('; ')); process.exit(1); }
console.log('WEBVIEW RENDER TEST PASSED');

}
main().catch(e => { console.error(e); process.exit(1); });

