/* Ecore Studio diagram webview. Performant SVG renderer for large models. Plain JS, no deps.
   Layout computed once per model change; rAF-scheduled draw; viewport culling; LOD. */
(function () {
  'use strict';
  const vscode = acquireVscodeApiShim();
  const SVGNS = 'http://www.w3.org/2000/svg';

  function acquireVscodeApiShim() { return window.acquireVsCodeApi ? window.acquireVsCodeApi() : { postMessage() {}, getState() {}, setState() {} }; }

  const LINE_H = 16, PAD = 8, HEADER_H = 24, MIN_W = 150, CHAR_W = 7.2;
  const LOD_HIDE_MEMBERS = 0.4, CULL_MARGIN = 600;

  // ---------- state ----------
  let model = null;
  let layout = { nodes: {} };
  let selectedId = null;
  let scale = 1, tx = 0, ty = 0;
  let sizes = {}, positions = {};
  let edges = [];
  let lastError = null;
  let drawScheduled = false;

  // layout cache
  let layoutCache = null, layoutCacheKey = ''; let autoFitPending = false;
  let sizeKey = '';

  const svg = document.getElementById('canvas');
  const viewport = document.getElementById('viewport');
  const statusEl = document.getElementById('status');

  // ---------- helpers ----------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function post(msg) { vscode.postMessage(msg); }
  function classifierById(id) { return model && model.classifiers.find(c => c.id === id) || null; }
  function card(l, u) { const lo = l < 0 ? 0 : l; const hi = u < 0 ? '*' : String(u); return lo === u && u >= 0 ? String(lo) : lo + '..' + hi; }
  function showCard(l, u) { return !(l === 0 && u === 1); }
  function attrLabel(f) { return f.name + ' : ' + (f.type.name || '?') + (showCard(f.lowerBound, f.upperBound) ? ' [' + card(f.lowerBound, f.upperBound) + ']' : ''); }
  function opLabel(op) { const params = (op.parameters || []).map(p => p.name + ' : ' + (p.type.name || '?')).join(', '); const ret = op.type && op.type.name ? ' : ' + op.type.name : ''; return op.name + '(' + params + ')' + ret; }
  function keywordFor(c) { if (c.kind === 'EEnum') return '«enumeration»'; if (c.kind === 'EDataType') return '«dataType»'; if (c.kind === 'EClass' && c.interface) return '«interface»'; if (c.kind === 'EClass' && c.abstract) return '«abstract»'; return ''; }
  function kindClass(c) { return 'node-kind-' + c.kind; }

  function memberLines(c) {
    let lines = []; let attrCount = 0;
    if (c.kind === 'EClass') { const a = (c.features || []).filter(f => f.kind === 'EAttribute').map(attrLabel); attrCount = a.length; lines = a.concat((c.operations || []).map(opLabel)); }
    else if (c.kind === 'EEnum') { lines = (c.literals || []).map(l => l.name); }
    else if (c.kind === 'EDataType') { if (c.instanceClassName) lines = [c.instanceClassName]; }
    return { lines, attrCount };
  }

  // ---------- sizing (memoized per model) ----------
  function modelKey() {
    if (!model) return '';
    // cheap structural signature
    let s = model.classifiers.length + '|';
    for (const c of model.classifiers) s += c.id + ':' + (c.features ? c.features.length : 0) + ':' + (c.operations ? c.operations.length : 0) + ';';
    return s;
  }

  function computeSizes() {
    const k = modelKey();
    if (k === sizeKey && Object.keys(sizes).length) return;
    sizeKey = k;
    sizes = {};
    for (const c of model.classifiers) {
      const titleLines = [keywordFor(c), c.name].filter(Boolean);
      const members = memberLines(c);
      let maxLen = 0;
      for (const l of titleLines) maxLen = Math.max(maxLen, l.length);
      for (const l of members.lines) maxLen = Math.max(maxLen, l.length);
      const w = Math.max(MIN_W, Math.ceil(maxLen * CHAR_W) + 2 * PAD + 4);
      let h = HEADER_H + PAD;
      h += members.attrCount * LINE_H + (members.attrCount ? 4 : 0);
      const other = members.lines.length - members.attrCount;
      if (other > 0) h += 1 + other * LINE_H + 4;
      sizes[c.id] = { w, h, attrCount: members.attrCount, otherCount: other };
    }
  }

  // ---------- auto layout: O(n + e), memoized ----------
  function computeAutoLayout() {
    const key = modelKey() + '|' + Object.keys(sizes).length;
    if (layoutCacheKey === key && layoutCache) return layoutCache;
    const ids = model.classifiers.map(c => c.id);
    const idSet = new Set(ids);
    const supers = {}; ids.forEach(id => supers[id] = []);
    for (const c of model.classifiers) if (c.kind === 'EClass') for (const s of (c.superTypeIds || [])) if (idSet.has(s)) supers[c.id].push(s);
    // inheritance depth via DFS memo, cycle-safe, O(n + e)
    const depth = {}; const visiting = new Set();
    function depthOf(id) { if (depth[id] != null) return depth[id]; if (visiting.has(id)) return 0; visiting.add(id); let d = 0; for (const s of supers[id]) d = Math.max(d, depthOf(s) + 1); visiting.delete(id); depth[id] = d; return d; }
    for (const id of ids) depthOf(id);
    const maxDepth = ids.reduce((m, id) => Math.max(m, depth[id]), 0);
    const rows = []; for (let r = 0; r <= maxDepth; r++) rows.push([]);
    ids.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b)) || a.localeCompare(b)).forEach(id => rows[maxDepth - depth[id]].push(id));
    const GAP_X = 70, GAP_Y = 60;
    const pos = {}; let y = 20;
    for (const row of rows) {
      let x = 20, rowH = 0;
      for (const id of row) { const s = sizes[id] || { w: MIN_W, h: HEADER_H + PAD }; pos[id] = { x, y }; x += s.w + GAP_X; rowH = Math.max(rowH, s.h); }
      y += rowH + GAP_Y;
    }
    layoutCache = pos; layoutCacheKey = key; return pos;
  }
  function nameOf(id) { return id.split('/').pop() || id; }

  // ---------- edges ----------
  function buildEdges() {
    const list = []; const idSet = new Set(model.classifiers.map(c => c.id));
    for (const c of model.classifiers) {
      if (c.kind !== 'EClass') continue;
      for (const s of (c.superTypeIds || [])) if (idSet.has(s)) list.push({ kind: 'inherit', from: c.id, to: s });
      for (const f of (c.features || [])) {
        if (f.kind !== 'EReference') continue;
        const t = f.type && f.type.typeId; if (!t || !idSet.has(t)) continue;
        list.push({ kind: 'reference', from: c.id, to: t, name: f.name, containment: !!f.containment, card: card(f.lowerBound, f.upperBound), showCard: showCard(f.lowerBound, f.upperBound) });
      }
    }
    return list;
  }

  function rectOf(id) { const p = positions[id] || { x: 0, y: 0 }; const s = sizes[id] || { w: MIN_W, h: HEADER_H + PAD }; return { x: p.x, y: p.y, w: s.w, h: s.h, cx: p.x + s.w / 2, cy: p.y + s.h / 2 }; }
  function borderPoint(r, tx, ty) { const dx = tx - r.cx, dy = ty - r.cy; if (dx === 0 && dy === 0) return { x: r.cx, y: r.cy }; const sx = dx !== 0 ? Math.abs((r.w / 2) / dx) : Infinity; const sy = dy !== 0 ? Math.abs((r.h / 2) / dy) : Infinity; const s = Math.min(sx, sy); return { x: r.cx + dx * s, y: r.cy + dy * s }; }
  function edgeGeom(e) {
    const a = rectOf(e.from), b = rectOf(e.to);
    if (e.from === e.to) { const x = a.x + a.w, y = a.cy, w = 40, h = 30; return { d: 'M ' + x + ' ' + (y - h / 2) + ' C ' + (x + w) + ' ' + (y - h) + ', ' + (x + w) + ' ' + (y + h) + ', ' + x + ' ' + (y + h / 2), mid: { x: x + 28, y: y }, fromPt: { x, y: y - h / 2 }, toPt: { x, y: y + h / 2 } }; }
    const p1 = borderPoint(a, b.cx, b.cy), p2 = borderPoint(b, a.cx, a.cy);
    return { d: 'M ' + p1.x + ' ' + p1.y + ' L ' + p2.x + ' ' + p2.y, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, fromPt: p1, toPt: p2 };
  }

  // ---------- visible rect + LOD ----------
  function visibleWorldRect() { const r = svg.getBoundingClientRect(); if (!r.width || !r.height) return { x: -1e9, y: -1e9, w: 2e9, h: 2e9 }; const w = r.width / scale, h = r.height / scale; return { x: -tx / scale - CULL_MARGIN, y: -ty / scale - CULL_MARGIN, w: w + 2 * CULL_MARGIN, h: h + 2 * CULL_MARGIN }; }
  function intersects(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

  // ---------- draw (culling + LOD, string batching) ----------
  function draw() {
    if (!model) { viewport.innerHTML = ''; return; }
    const hideMembers = scale < LOD_HIDE_MEMBERS;
    const vis = visibleWorldRect();
    let out = '';

    // edges (always rendered; culling bounds cost)
    if (true) {
      let edgeSvg = '';
      for (const e of edges) {
        const g = edgeGeom(e);
        // cull edges: skip if both endpoints outside visible
        const a = rectOf(e.from), b = rectOf(e.to);
        if (!intersects(vis, a) && !intersects(vis, b)) continue;
        const markerEnd = e.kind === 'inherit' ? 'url(#arrow-triangle)' : 'url(#arrow-open)';
        const markerStart = e.kind === 'reference' && e.containment ? ' marker-start="url(#diamond-filled)"' : '';
        edgeSvg += '<path class="edge' + (e.kind === 'inherit' ? ' inherit' : '') + '" d="' + g.d + '" marker-end="' + markerEnd + '"' + markerStart + '/>';
        if (e.kind === 'reference' && !hideMembers) {
          const label = esc(e.name + (e.showCard ? ' ' + e.card : ''));
          const tw = (e.name.length + (e.showCard ? e.card.length + 1 : 0)) * 6 + 6;
          edgeSvg += '<rect class="edge-label-bg" x="' + (g.mid.x - tw / 2) + '" y="' + (g.mid.y - 9) + '" width="' + tw + '" height="14" rx="2"/>';
          edgeSvg += '<text class="edge-label" x="' + g.mid.x + '" y="' + (g.mid.y + 2) + '" text-anchor="middle">' + label + '</text>';
        }
      }
      out += '<g class="edges">' + edgeSvg + '</g>';
    }

    // nodes (culled)
    let nodeSvg = '';
    for (const c of model.classifiers) {
      const s = sizes[c.id]; const p = positions[c.id] || { x: 0, y: 0 };
      const rect = { x: p.x, y: p.y, w: s.w, h: s.h };
      if (!intersects(vis, rect)) continue;
      nodeSvg += renderNodeSvg(c, s, p, hideMembers);
    }
    out += '<g class="nodes">' + nodeSvg + '</g>';

    viewport.innerHTML = out;
  }

  function renderNodeSvg(c, s, p, hideMembers) {
    const kw = keywordFor(c);
    let g = '<g class="node ' + kindClass(c) + (selectedId === c.id ? ' selected' : '') + '" data-id="' + esc(c.id) + '" transform="translate(' + p.x + ',' + p.y + ')">';
    g += '<rect class="node-body" x="0" y="0" width="' + s.w + '" height="' + s.h + '" rx="4"/>';
    g += '<rect class="header" x="0.7" y="0.7" width="' + (s.w - 1.4) + '" height="' + (HEADER_H - 1) + '" rx="3"/>';
    if (kw) g += '<text class="keyword" x="' + PAD + '" y="11">' + esc(kw) + '</text>';
    g += '<text class="title' + (c.kind === 'EClass' && c.abstract ? ' abstract-title' : '') + '" x="' + PAD + '" y="' + (kw ? 20 : 16) + '">' + esc(c.name) + '</text>';
    g += '<line class="sep" x1="0" y1="' + HEADER_H + '" x2="' + s.w + '" y2="' + HEADER_H + '"/>';
    if (!hideMembers) {
      const members = memberLines(c); let y = HEADER_H + LINE_H - 3;
      const attr = members.lines.slice(0, members.attrCount), other = members.lines.slice(members.attrCount);
      for (const l of attr) { g += '<text class="member" x="' + PAD + '" y="' + y + '">' + esc(l) + '</text>'; y += LINE_H; }
      if (members.attrCount > 0) y += 4;
      if (other.length > 0) { const sepY = y - LINE_H + 4; g += '<line class="sep" x1="0" y1="' + sepY + '" x2="' + s.w + '" y2="' + sepY + '"/>'; for (const l of other) { g += '<text class="member" x="' + PAD + '" y="' + y + '">' + esc(l) + '</text>'; y += LINE_H; } }
    }
    g += '</g>';
    return g;
  }

  function applyTransform() { viewport.setAttribute('transform', 'translate(' + tx + ',' + ty + ') scale(' + scale + ')'); }

  // ---------- render pipeline ----------
  function rebuild() {
    if (!model) { viewport.innerHTML = ''; renderStatus(); return; }
    computeSizes();
    // positions: saved + auto for missing
    const saved = layout.nodes || {}; const auto = computeAutoLayout(); positions = {}; let needPersist = false;
    for (const c of model.classifiers) {
      const s = saved[c.id];
      if (s && typeof s.x === 'number' && typeof s.y === 'number') positions[c.id] = { x: s.x, y: s.y };
      else { positions[c.id] = auto[c.id] || { x: 20, y: 20 }; needPersist = true; }
    }
    edges = buildEdges();
    scheduleDraw();
    if (needPersist) { persistLayout(); if (autoFitPending) { autoFitPending = false; requestAnimationFrame(() => requestAnimationFrame(fit)); } }
    renderStatus();
  }

  function scheduleDraw() { if (drawScheduled) return; drawScheduled = true; requestAnimationFrame(() => { drawScheduled = false; applyTransform(); draw(); }); }

  function renderStatus() {
    if (!statusEl) return;
    if (lastError) { statusEl.textContent = lastError; statusEl.style.color = 'var(--error)'; return; }
    statusEl.style.color = ''; const n = model ? model.classifiers.length : 0;
    statusEl.textContent = (model && model.pkg.name ? model.pkg.name + ' · ' : '') + n + ' classifier' + (n === 1 ? '' : 's');
  }

  // ---------- layout persistence ----------
  function persistLayout() {
    const nodes = {}; for (const id in positions) nodes[id] = { x: Math.round(positions[id].x), y: Math.round(positions[id].y) };
    layout = { nodes, view: { scale, tx, ty } }; post({ type: 'setLayout', layout });
  }
  function autoLayout() {
    layoutCache = null; layoutCacheKey = ''; const auto = computeAutoLayout(); const nodes = {};
    for (const id in auto) nodes[id] = { x: Math.round(auto[id].x), y: Math.round(auto[id].y) };
    layout = { nodes, view: layout.view }; post({ type: 'autoLayout', layout }); rebuild(); fit();
  }

  // ---------- selection ----------
  function select(id) { selectedId = id; post({ type: 'select', id }); scheduleDraw(); }

  // ---------- transform ----------
  function setView(s, x, y, persist) { scale = s; tx = x; ty = y; applyTransform(); if (persist) post({ type: 'setView', scale, tx, ty }); scheduleDraw(); }
  function zoomBy(factor) { const r = svg.getBoundingClientRect(); const mx = r.width / 2, my = r.height / 2; const ns = Math.min(4, Math.max(0.1, scale * factor)); const k = ns / scale; tx = mx - (mx - tx) * k; ty = my - (my - ty) * k; scale = ns; applyTransform(); post({ type: 'setView', scale, tx, ty }); scheduleDraw(); }
  function fit() {
    if (!model || model.classifiers.length === 0) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of model.classifiers) { const r = rectOf(c.id); minX = Math.min(minX, r.x); minY = Math.min(minY, r.y); maxX = Math.max(maxX, r.x + r.w); maxY = Math.max(maxY, r.y + r.h); }
    const rect = svg.getBoundingClientRect(); if (!rect.width || !rect.height) return; const pad = 40; const w = maxX - minX + pad * 2, h = maxY - minY + pad * 2;
    const s = Math.min(rect.width / w, rect.height / h, 1.5); const ns = s > 0 ? s : 1;
    setView(ns, pad - minX * ns + (rect.width - w * ns) / 2, pad - minY * ns + (rect.height - h * ns) / 2, true);
  }

  // ---------- interaction ----------
  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    const nodeEl = e.target.closest ? e.target.closest('.node') : null;
    if (nodeEl && e.button === 0) { const id = nodeEl.getAttribute('data-id'); const p = positions[id] || { x: 0, y: 0 }; drag = { kind: 'node', id, startX: e.clientX, startY: e.clientY, origX: p.x, origY: p.y, moved: false, nodeEl }; try { svg.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); }
    else if (e.button === 0 || e.button === 1) { drag = { kind: 'pan', startX: e.clientX, startY: e.clientY, origTx: tx, origTy: ty, moved: false }; svg.classList.add('panning'); try { svg.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return; const dx = e.clientX - drag.startX, dy = e.clientY - drag.startY; if (Math.abs(dx) > 2 || Math.abs(dy) > 2) drag.moved = true;
    if (drag.kind === 'node') { const nx = drag.origX + dx / scale, ny = drag.origY + dy / scale; positions[drag.id] = { x: nx, y: ny }; drag.nodeEl.setAttribute('transform', 'translate(' + nx + ',' + ny + ')'); }
    else { tx = drag.origTx + dx; ty = drag.origTy + dy; applyTransform(); }
  });
  svg.addEventListener('pointerup', (e) => {
    if (!drag) return; svg.classList.remove('panning'); try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
    if (drag.kind === 'node') {
      if (!drag.moved) { select(drag.id); }
      else { const p = positions[drag.id]; post({ type: 'moveNode', id: drag.id, x: Math.round(p.x), y: Math.round(p.y) }); const nodes = {}; for (const id in positions) nodes[id] = { x: Math.round(positions[id].x), y: Math.round(positions[id].y) }; layout = { nodes, view: layout.view }; scheduleDraw(); }
    } else {
      // pan: a no-move press on empty canvas OR on a relationship edge -> clear selection (package)
      if (!drag.moved) select(null);
    }
    drag = null;
  });
  svg.addEventListener('dblclick', (e) => {
    const nodeEl = e.target.closest ? e.target.closest('.node') : null; if (!nodeEl) return; const id = nodeEl.getAttribute('data-id'); const c = classifierById(id); if (!c) return;
    const r = nodeEl.getBoundingClientRect(); const input = document.createElement('input'); input.className = 'rename-input'; input.value = c.name;
    input.style.left = (r.left + PAD) + 'px'; input.style.top = (r.top + (keywordFor(c) ? 18 : 4)) + 'px'; input.style.width = Math.max(80, r.width - 2 * PAD) + 'px';
    document.body.appendChild(input); input.focus(); input.select(); let done = false;
    const commit = (ok) => { if (done) return; done = true; const v = input.value.trim(); if (ok && v && v !== c.name) post({ type: 'renameClassifier', id, name: v }); input.remove(); };
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') commit(true); else if (ev.key === 'Escape') commit(false); }); input.addEventListener('blur', () => commit(true));
  });
  svg.addEventListener('wheel', (e) => {
    e.preventDefault(); const rect = svg.getBoundingClientRect(); const mx = e.clientX - rect.left, my = e.clientY - rect.top; const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const ns = Math.min(4, Math.max(0.1, scale * factor)); const k = ns / scale; tx = mx - (mx - tx) * k; ty = my - (my - ty) * k; scale = ns; applyTransform(); post({ type: 'setView', scale, tx, ty }); scheduleDraw();
  }, { passive: false });


  // ---------- toolbar ----------
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
  on('btn-add-class', () => post({ type: 'addClassifier', kind: 'EClass', name: uniqueName('NewClass') }));
  on('btn-add-enum', () => post({ type: 'addClassifier', kind: 'EEnum', name: uniqueName('NewEnum') }));
  on('btn-add-datatype', () => post({ type: 'addClassifier', kind: 'EDataType', name: uniqueName('NewDataType') }));
  on('btn-layout', autoLayout); on('btn-fit', fit);
  on('btn-zoom-in', () => zoomBy(1.2)); on('btn-zoom-out', () => zoomBy(1 / 1.2)); on('btn-zoom-reset', () => setView(1, 0, 0, true));
  function uniqueName(base) { if (!model) return base; const names = new Set(model.classifiers.map(c => c.name)); if (!names.has(base)) return base; let i = 1; while (names.has(base + i)) i++; return base + i; }

  // ---------- messages ----------
  window.addEventListener('message', (event) => {
    const msg = event.data; if (!msg) return;
    if (msg.type === 'model') {
      lastError = null; model = msg.model; layout = msg.layout || { nodes: {} }; layoutCache = null; layoutCacheKey = ''; sizeKey = '';
      if (layout.view) { scale = layout.view.scale || 1; tx = layout.view.tx || 0; ty = layout.view.ty || 0; }
      if (selectedId && !classifierById(selectedId)) selectedId = null;
      autoFitPending = !layout.nodes || Object.keys(layout.nodes).length === 0;
      rebuild();
    } else if (msg.type === 'layout') { layout = msg.layout || layout; rebuild(); }
    else if (msg.type === 'error') { lastError = msg.message || 'error'; renderStatus(); }
    // selection changes pushed by controller are reflected via re-render on model; external select sync:
  });

  // expose selection sync hook for external (tree) selection
  window.addEventListener('message', (event) => { const msg = event.data; if (msg && msg.type === 'select') { selectedId = msg.id; scheduleDraw(); } });

  post({ type: 'ready' });
})();







