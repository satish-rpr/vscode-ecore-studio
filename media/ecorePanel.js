/* Shared "details" panel renderer. Usable in any webview. window.EcorePanel.render(container, opts). */
(function () {
  'use strict';

  const BUILTIN_TYPES = [
    'EString', 'EBoolean', 'EInt', 'ELong', 'EShort', 'EByte', 'EDouble', 'EFloat',
    'EBigInteger', 'EBigDecimal', 'EChar', 'EDate', 'EObject', 'EByteArray', 'EJavaObject', 'EJavaClass',
    'EResource', 'EFeatureMapEntry', 'EStringToStringMapEntry'
  ];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function typeOptions(model, selected) {
    const locals = model ? model.classifiers : [];
    let html = '';
    const sel = v => (v === selected ? ' selected' : '');
    html += '<optgroup label="Built-in Ecore">';
    for (const b of BUILTIN_TYPES) html += '<option value="builtin:' + esc(b) + '"' + sel('builtin:' + b) + '>' + esc(b) + '</option>';
    html += '</optgroup>';
    if (locals.length) {
      html += '<optgroup label="This model">';
      for (const c of locals) html += '<option value="typeId:' + esc(c.id) + '"' + sel('typeId:' + c.id) + '>' + esc(c.name) + '</option>';
      html += '</optgroup>';
    }
    return html;
  }

  function opTypeValue(t) {
    if (!t || !t.name) return '';
    if (t.typeId) return 'typeId:' + t.typeId;
    if (BUILTIN_TYPES.includes(t.name)) return 'builtin:' + t.name;
    return '';
  }
  function typeSelectValue(f) { return opTypeValue(f && f.type); }

  function parseTypeValue(v) {
    if (!v) return null;
    if (v.startsWith('builtin:')) return { builtin: v.slice(8) };
    if (v.startsWith('typeId:')) return { typeId: v.slice(7) };
    return { raw: v };
  }

  function flagCheck(id, flag, label, checked) {
    return '<div class="check-row"><input type="checkbox" class="f-flag" data-fid="' + esc(id) + '" data-flag="' + flag + '"' + (checked ? ' checked' : '') + ' /><label>' + label + '</label></div>';
  }

  function renderFeatureEditor(model, c, f, cls) {
    const id = f.id;
    let h = '<div class="feature" data-feature="' + esc(id) + '">';
    h += '<div class="feature-head"><span class="tag ' + cls + '">' + (f.kind === 'EAttribute' ? 'attr' : 'ref') + '</span>';
    h += '<input type="text" class="f-name" data-fid="' + esc(id) + '" value="' + esc(f.name) + '" />';
    h += '<button class="small danger f-del" data-fid="' + esc(id) + '" title="delete">×</button></div>';
    h += '<label>type</label><select class="f-type" data-fid="' + esc(id) + '">' + typeOptions(model, typeSelectValue(f)) + '</select>';
    h += '<div class="muted kv">' + esc(f.type.name || '(none)') + (f.type.raw && f.type.raw !== f.type.name ? ' &middot; ' + esc(f.type.raw) : '') + '</div>';
    h += '<label>cardinality [lower..upper]</label><div class="card-row">';
    h += '<input type="number" class="f-lower" data-fid="' + esc(id) + '" min="0" value="' + f.lowerBound + '" />';
    h += '<input type="text" class="f-upper" data-fid="' + esc(id) + '" value="' + (f.upperBound < 0 ? '*' : f.upperBound) + '" placeholder="*" /></div>';
    if (f.kind === 'EAttribute') {
      h += '<label>defaultValueLiteral</label><input type="text" class="f-default" data-fid="' + esc(id) + '" value="' + esc(f.defaultValueLiteral || '') + '" />';
      h += flagCheck(id, 'iD', 'iD', f.iD);
    } else {
      h += flagCheck(id, 'containment', 'containment', f.containment);
      h += flagCheck(id, 'resolveProxies', 'resolveProxies', f.resolveProxies);
      h += '<label>eOpposite</label><input type="text" class="f-opposite" data-fid="' + esc(id) + '" value="' + esc(f.eOppositeRaw || '') + '" placeholder="#//Other/ref" />';
    }
    h += '<details><summary class="muted">more flags</summary>';
    h += flagCheck(id, 'changeable', 'changeable', f.changeable);
    h += flagCheck(id, 'volatile', 'volatile', f.volatile);
    h += flagCheck(id, 'transient', 'transient', f.transient);
    h += flagCheck(id, 'unsettable', 'unsettable', f.unsettable);
    h += flagCheck(id, 'derived', 'derived', f.derived);
    h += flagCheck(id, 'ordered', 'ordered', f.ordered);
    h += flagCheck(id, 'unique', 'unique', f.unique);
    h += '</details></div>';
    return h;
  }

  function renderSuperTypes(model, c) {
    let h = '<h3>Super types</h3>';
    const supers = c.superTypeIds || [];
    if (supers.length === 0) h += '<p class="muted">none</p>';
    const byId = id => model.classifiers.find(x => x.id === id);
    for (const s of supers) {
      const name = byId(s) ? byId(s).name : s;
      h += '<div class="row"><span>' + esc(name) + '</span><button class="small secondary" data-remove-super="' + esc(s) + '">remove</button></div>';
    }
    const others = model.classifiers.filter(x => x.kind === 'EClass' && x.id !== c.id && !supers.includes(x.id));
    if (others.length) {
      h += '<div class="add-row"><select id="super-add">' + others.map(o => '<option value="' + esc(o.id) + '">' + esc(o.name) + '</option>').join('') + '</select><button class="small" id="super-add-btn">add</button></div>';
    }
    return h;
  }

  function renderFeatures(model, c) {
    let h = '<h3>Attributes</h3>';
    const attrs = c.features.filter(f => f.kind === 'EAttribute');
    const refs = c.features.filter(f => f.kind === 'EReference');
    if (attrs.length === 0) h += '<p class="muted">none</p>';
    for (const f of attrs) h += renderFeatureEditor(model, c, f, 'attr');
    h += '<div class="add-row"><input type="text" id="new-attr" placeholder="name" /><button class="small" id="add-attr">+ attribute</button></div>';
    h += '<h3>References</h3>';
    if (refs.length === 0) h += '<p class="muted">none</p>';
    for (const f of refs) h += renderFeatureEditor(model, c, f, 'ref');
    h += '<div class="add-row"><input type="text" id="new-ref" placeholder="name" /><button class="small" id="add-ref">+ reference</button></div>';
    return h;
  }

  function renderLiterals(c) {
    let h = '<h3>Literals</h3>';
    for (const l of c.literals) {
      h += '<div class="feature"><div class="feature-head"><input type="text" class="l-name" data-lid="' + esc(l.id) + '" value="' + esc(l.name) + '" /><button class="small danger l-del" data-lid="' + esc(l.id) + '">×</button></div>';
      h += '<div class="row"><div><label>value</label><input type="number" class="l-value" data-lid="' + esc(l.id) + '" value="' + (l.value == null ? '' : l.value) + '" /></div>';
      h += '<div><label>literal</label><input type="text" class="l-literal" data-lid="' + esc(l.id) + '" value="' + esc(l.literal || '') + '" /></div></div></div>';
    }
    h += '<div class="add-row"><input type="text" id="new-lit" placeholder="name" /><button class="small" id="add-lit">+ literal</button></div>';
    return h;
  }

  function renderOperations(model, c) {
    let h = '<h3>Operations</h3>';
    for (const op of (c.operations || [])) {
      h += '<div class="feature"><div class="feature-head"><input type="text" class="o-name" data-oid="' + esc(op.id) + '" value="' + esc(op.name) + '" /><button class="small danger o-del" data-oid="' + esc(op.id) + '">×</button></div>';
      h += '<label>return type</label><select class="o-type" data-oid="' + esc(op.id) + '"><option value="">(void)</option>' + typeOptions(model, opTypeValue(op.type)) + '</select>';
      h += '<div class="muted kv">' + esc(op.type.name || 'void') + '</div>';
      h += '<label>parameters</label>';
      for (const p of (op.parameters || [])) {
        h += '<div class="row"><input type="text" class="p-name" data-pid="' + esc(p.id) + '" data-oid="' + esc(op.id) + '" value="' + esc(p.name) + '" />';
        h += '<select class="p-type" data-pid="' + esc(p.id) + '" data-oid="' + esc(op.id) + '">' + typeOptions(model, opTypeValue(p.type)) + '</select>';
        h += '<button class="small danger p-del" data-pid="' + esc(p.id) + '" data-oid="' + esc(op.id) + '">×</button></div>';
      }
      h += '<div class="add-row"><input type="text" class="p-new-name" data-oid="' + esc(op.id) + '" placeholder="param name" /><button class="small p-add" data-oid="' + esc(op.id) + '">+ param</button></div>';
      h += '</div>';
    }
    h += '<div class="add-row"><input type="text" id="new-op" placeholder="name" /><button class="small" id="add-op">+ operation</button></div>';
    return h;
  }

  function render(container, opts) {
    const model = opts.model;
    const post = opts.post || (() => {});
    if (!container) return;
    if (!model) { container.innerHTML = '<p class="muted">Select a class, enum, or data type.</p>'; return; }
    const c = model.classifiers.find(x => x.id === opts.selectedId);
    if (typeof console !== 'undefined') console.log('[EcorePanel] render', JSON.stringify({ selectedId: opts.selectedId ?? null, cls: model.classifiers.length, firstIds: model.classifiers.slice(0,3).map(x=>x.id), matched: !!c }));
    if (!c) {
      // package panel
      const p = model.pkg || {};
      let h = '<h2>EPackage</h2>';
      h += '<label>name</label><input type="text" id="p-name" value="' + esc(p.name || '') + '" />';
      h += '<label>nsURI</label><input type="text" id="p-nsuri" value="' + esc(p.nsURI || '') + '" />';
      h += '<label>nsPrefix</label><input type="text" id="p-nsprefix" value="' + esc(p.nsPrefix || '') + '" />';
      h += '<p class="muted">Select a classifier to edit it.</p>';
      container.innerHTML = h;
      wirePackage(container, post);
      return;
    }

    let h = '';
    h += '<h2><span class="tag kind-' + c.kind + '">' + esc(c.kind) + '</span> ' + esc(c.name) + '</h2>';
    h += '<label>Name</label><input type="text" id="c-name" value="' + esc(c.name) + '" />';
    if (c.kind === 'EClass') {
      h += '<div class="check-row"><input type="checkbox" id="c-abstract"' + (c.abstract ? ' checked' : '') + ' /><label for="c-abstract">abstract</label></div>';
      h += '<div class="check-row"><input type="checkbox" id="c-interface"' + (c.interface ? ' checked' : '') + ' /><label for="c-interface">interface</label></div>';
      h += renderSuperTypes(model, c);
      h += renderFeatures(model, c);
      h += renderOperations(model, c);
    } else if (c.kind === 'EEnum') {
      h += renderLiterals(c);
    } else if (c.kind === 'EDataType') {
      h += '<label>instanceClassName</label><input type="text" id="c-instance" value="' + esc(c.instanceClassName || '') + '" />';
      h += '<div class="check-row"><input type="checkbox" id="c-serializable"' + (c.serializable ? ' checked' : '') + ' /><label for="c-serializable">serializable</label></div>';
    }
    h += '<div class="add-row"><button id="btn-delete-class" class="danger">Delete ' + esc(c.kind) + '</button></div>';
    container.innerHTML = h;
    wirePanel(container, model, c, post);
  }

  function wirePackage(container, post) {
    const on = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };
    const wire = (id, attr) => { const el = container.querySelector('#' + id); on(el, 'change', () => post({ type: 'setPackageAttr', attr, value: el.value })); };
    wire('p-name', 'name'); wire('p-nsuri', 'nsURI'); wire('p-nsprefix', 'nsPrefix');
  }

  function wirePanel(container, model, c, post) {
    const q = sel => container.querySelector(sel);
    const qa = sel => Array.from(container.querySelectorAll(sel));
    const on = (el, ev, fn) => { if (el) el.addEventListener(ev, fn); };
    const classId = () => c.id;

    const cname = q('#c-name');
    on(cname, 'change', () => { const v = cname.value.trim(); if (v && v !== c.name) post({ type: 'renameClassifier', id: c.id, name: v }); });
    on(q('#c-abstract'), 'change', e => post({ type: 'setClassifierFlag', id: c.id, flag: 'abstract', value: e.target.checked }));
    on(q('#c-interface'), 'change', e => post({ type: 'setClassifierFlag', id: c.id, flag: 'interface', value: e.target.checked }));
    on(q('#c-instance'), 'change', e => post({ type: 'setInstanceClassName', id: c.id, value: e.target.value }));
    on(q('#c-serializable'), 'change', e => post({ type: 'setClassifierFlag', id: c.id, flag: 'serializable', value: e.target.checked }));
    on(q('#btn-delete-class'), 'click', () => post({ type: 'deleteClassifier', id: c.id }));

    qa('[data-remove-super]').forEach(b => on(b, 'click', () => post({ type: 'removeSuperType', classId: c.id, superToken: b.getAttribute('data-remove-super') })));
    on(q('#super-add-btn'), 'click', () => { const sel = q('#super-add'); if (sel && sel.value) post({ type: 'addSuperType', classId: c.id, superToken: sel.value }); });

    qa('.f-name').forEach(el => on(el, 'change', () => { const v = el.value.trim(); if (v) post({ type: 'renameFeature', classId: classId(), featureId: el.getAttribute('data-fid'), name: v }); }));
    qa('.f-del').forEach(el => on(el, 'click', () => post({ type: 'deleteFeature', classId: classId(), featureId: el.getAttribute('data-fid') })));
    qa('.f-type').forEach(el => on(el, 'change', () => { const sel = parseTypeValue(el.value); if (sel) post({ type: 'setFeatureType', classId: classId(), featureId: el.getAttribute('data-fid'), sel }); }));
    qa('.f-lower').forEach(el => on(el, 'change', () => post({ type: 'setCardinality', classId: classId(), featureId: el.getAttribute('data-fid'), lowerBound: Math.max(0, parseInt(el.value || '0', 10) || 0) })));
    qa('.f-upper').forEach(el => on(el, 'change', () => { const raw = el.value.trim(); const up = raw === '*' ? -1 : Math.max(0, parseInt(raw || '1', 10) || 0); post({ type: 'setCardinality', classId: classId(), featureId: el.getAttribute('data-fid'), upperBound: up }); }));
    qa('.f-default').forEach(el => on(el, 'change', () => post({ type: 'setDefaultValueLiteral', classId: classId(), featureId: el.getAttribute('data-fid'), value: el.value === '' ? null : el.value })));
    qa('.f-opposite').forEach(el => on(el, 'change', () => post({ type: 'setEOpposite', classId: classId(), featureId: el.getAttribute('data-fid'), raw: el.value.trim() === '' ? null : el.value.trim() })));
    qa('.f-flag').forEach(el => on(el, 'change', () => post({ type: 'setFeatureFlag', classId: classId(), featureId: el.getAttribute('data-fid'), flag: el.getAttribute('data-flag'), value: el.checked })));

    on(q('#add-attr'), 'click', () => { const nameEl = q('#new-attr'); const n = (nameEl && nameEl.value.trim()) || 'newAttribute'; post({ type: 'addFeature', classId: classId(), kind: 'EAttribute', name: n }); });
    on(q('#add-ref'), 'click', () => { const nameEl = q('#new-ref'); const n = (nameEl && nameEl.value.trim()) || 'newReference'; post({ type: 'addFeature', classId: classId(), kind: 'EReference', name: n, typeSel: { typeId: classId() }, containment: false }); });

    qa('.l-name').forEach(el => on(el, 'change', () => { const v = el.value.trim(); if (v) post({ type: 'setLiteralProp', enumId: classId(), literalId: el.getAttribute('data-lid'), prop: 'name', value: v }); }));
    qa('.l-value').forEach(el => on(el, 'change', () => post({ type: 'setLiteralProp', enumId: classId(), literalId: el.getAttribute('data-lid'), prop: 'value', value: el.value })));
    qa('.l-literal').forEach(el => on(el, 'change', () => post({ type: 'setLiteralProp', enumId: classId(), literalId: el.getAttribute('data-lid'), prop: 'literal', value: el.value })));
    qa('.l-del').forEach(el => on(el, 'click', () => post({ type: 'deleteLiteral', enumId: classId(), literalId: el.getAttribute('data-lid') })));
    on(q('#add-lit'), 'click', () => { const n = (q('#new-lit') && q('#new-lit').value.trim()) || 'NEW_LITERAL'; post({ type: 'addLiteral', enumId: classId(), name: n }); });

    qa('.o-name').forEach(el => on(el, 'change', () => { const v = el.value.trim(); if (v) post({ type: 'setOperationName', classId: classId(), opId: el.getAttribute('data-oid'), name: v }); }));
    qa('.o-del').forEach(el => on(el, 'click', () => post({ type: 'deleteOperation', classId: classId(), opId: el.getAttribute('data-oid') })));
    qa('.o-type').forEach(el => on(el, 'change', () => { const sel = parseTypeValue(el.value); post({ type: 'setOperationType', classId: classId(), opId: el.getAttribute('data-oid'), sel }); }));
    on(q('#add-op'), 'click', () => { const n = (q('#new-op') && q('#new-op').value.trim()) || 'newOperation'; post({ type: 'addOperation', classId: classId(), name: n }); });

    qa('.p-name').forEach(el => on(el, 'change', () => { const v = el.value.trim(); if (v) post({ type: 'setParameterProp', classId: classId(), opId: el.getAttribute('data-oid'), paramId: el.getAttribute('data-pid'), prop: 'name', value: v }); }));
    qa('.p-type').forEach(el => on(el, 'change', () => { const sel = parseTypeValue(el.value); if (sel) post({ type: 'setParameterType', classId: classId(), opId: el.getAttribute('data-oid'), paramId: el.getAttribute('data-pid'), sel }); }));
    qa('.p-del').forEach(el => on(el, 'click', () => post({ type: 'deleteParameter', classId: classId(), opId: el.getAttribute('data-oid'), paramId: el.getAttribute('data-pid') })));
    qa('.p-add').forEach(el => on(el, 'click', () => { const container2 = el.parentElement; const nameEl = container2 && container2.querySelector('.p-new-name'); const n = (nameEl && nameEl.value.trim()) || 'param'; post({ type: 'addParameter', classId: classId(), opId: el.getAttribute('data-oid'), name: n }); }));
  }

  window.EcorePanel = { render, esc };
})();

