/* Lightweight smoke tests for the ecore XML layer (no test framework). Run: npm test */
import assert from 'node:assert';
import { parseEcore } from '../ecore/parse';
import { parseXml, serializeXml } from '../ecore/dom';
import * as M from '../ecore/mutate';
import { resolveReference, fragmentForElement } from '../ecore/refs';

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<ecore:EPackage xmi:version="2.0" xmlns:xmi="http://www.omg.org/XMI" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
    xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore" name="library" nsURI="http://www.example.org/library" nsPrefix="library">
  <eClassifiers xsi:type="ecore:EClass" name="Book">
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="title" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="pages" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EInt" lowerBound="1"/>
    <eStructuralFeatures xsi:type="ecore:EReference" name="author" eType="#//Author" eOpposite="#//Author/books"/>
    <eOperations name="format" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString">
      <eParameters name="style" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
    </eOperations>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Author" abstract="true">
    <eStructuralFeatures xsi:type="ecore:EReference" name="books" upperBound="-1" eType="#//Book" containment="true" eOpposite="#//Book/author"/>
    <eStructuralFeatures xsi:type="ecore:EAttribute" name="name" eType="ecore:EDataType http://www.eclipse.org/emf/2002/Ecore#//EString"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EClass" name="Magazine" eSuperTypes="#//Book"/>
  <eClassifiers xsi:type="ecore:EEnum" name="Genre">
    <eLiterals name="SCIFI" value="0"/>
    <eLiterals name="MYSTERY" value="1"/>
  </eClassifiers>
  <eClassifiers xsi:type="ecore:EDataType" name="ISBN" instanceClassName="java.lang.String"/>
</ecore:EPackage>`;

function testParse() {
  const { model, error } = parseEcore(SAMPLE);
  assert.ifError(error);
  assert.ok(model);
  assert.equal(model!.pkg.name, 'library');
  assert.equal(model!.pkg.nsURI, 'http://www.example.org/library');
  assert.equal(model!.classifiers.length, 5);
  const book = model!.classifiers.find((c) => c.name === 'Book');
  assert.ok(book && book.kind === 'EClass');
  if (book && book.kind === 'EClass') {
    assert.equal(book.features.length, 3);
    const title = book.features.find((f) => f.name === 'title');
    assert.ok(title && title.kind === 'EAttribute');
    if (title && title.kind === 'EAttribute') {
      assert.equal(title.type.name, 'EString');
      assert.equal(title.lowerBound, 0);
      assert.equal(title.upperBound, 1);
    }
    const pages = book.features.find((f) => f.name === 'pages');
    if (pages && pages.kind === 'EAttribute') {
      assert.equal(pages.type.name, 'EInt');
      assert.equal(pages.lowerBound, 1);
    }
    const author = book.features.find((f) => f.name === 'author');
    assert.ok(author && author.kind === 'EReference');
    if (author && author.kind === 'EReference') {
      assert.equal(author.type.name, 'Author');
      assert.equal(author.type.typeId, '#//Author');
      assert.equal(author.eOppositeRaw, '#//Author/books');
      assert.equal(author.eOppositeId, '#//Author/books');
    }
    assert.equal(book.operations.length, 1);
    assert.equal(book.operations[0].name, 'format');
    assert.equal(book.operations[0].parameters.length, 1);
    assert.equal(book.operations[0].type.name, 'EString');
  }
  const author = model!.classifiers.find((c) => c.name === 'Author');
  if (author && author.kind === 'EClass') {
    assert.equal(author.abstract, true);
    const books = author.features.find((f) => f.name === 'books');
    if (books && books.kind === 'EReference') {
      assert.equal(books.containment, true);
      assert.equal(books.upperBound, -1);
      assert.equal(books.eOppositeId, '#//Book/author');
    }
  }
  const mag = model!.classifiers.find((c) => c.name === 'Magazine');
  if (mag && mag.kind === 'EClass') {
    assert.deepEqual(mag.superTypeIds, ['#//Book']);
  }
  const genre = model!.classifiers.find((c) => c.name === 'Genre');
  if (genre && genre.kind === 'EEnum') {
    assert.equal(genre.literals.length, 2);
    assert.equal(genre.literals[1].name, 'MYSTERY');
    assert.equal(genre.literals[1].value, 1);
  }
  const isbn = model!.classifiers.find((c) => c.name === 'ISBN');
  if (isbn && isbn.kind === 'EDataType') {
    assert.equal(isbn.instanceClassName, 'java.lang.String');
  }
  console.log('ok parse');
}

function testRoundTrip() {
  const { doc, error } = parseXml(SAMPLE);
  assert.ifError(error);
  const out = serializeXml(doc!);
  // re-parse serialized output
  const again = parseEcore(out);
  assert.ifError(again.error);
  assert.equal(again.model!.classifiers.length, 5);
  console.log('ok roundtrip');
}

function testRenameRewritesReferences() {
  const { doc } = parseXml(SAMPLE);
  const root = doc!.documentElement!;
  const book = M.findClassifier(doc!, '#//Book')!;
  M.renameClassifier(doc!, book, 'Novel');
  const out = serializeXml(doc!);
  // references to #//Book rewritten
  assert.ok(out.includes('eType="#//Novel"'), 'eType rewritten');
  assert.ok(out.includes('eSuperTypes="#//Novel"'), 'eSuperTypes rewritten');
  assert.ok(out.includes('#//Novel/author'), 'eOpposite class segment rewritten');
  assert.ok(!out.includes('#//Book'), 'no dangling #//Book');
  // reference inside renamed class to feature name kept
  assert.ok(out.includes('eOpposite="#//Author/books"'));
  // resolution works
  const novel = M.findClassifier(doc!, '#//Novel')!;
  assert.ok(novel);
  assert.equal(resolveReference(root, '#//Novel/author')!.getAttribute('name'), 'author');
  console.log('ok rename-classifier');
}

function testRenameFeatureRewritesOpposite() {
  const { doc } = parseXml(SAMPLE);
  const book = M.findClassifier(doc!, '#//Book')!;
  const authorRef = M.findFeature(book, '#//Book/author')!;
  M.renameFeature(doc!, authorRef, 'writer');
  const out = serializeXml(doc!);
  assert.ok(out.includes('eOpposite="#//Book/writer"'), 'opposite rewritten: ' + out);
  assert.ok(out.includes('eOpposite="#//Author/books"'));
  console.log('ok rename-feature');
}

function testAddAndRemove() {
  const { doc } = parseXml(SAMPLE);
  const root = doc!.documentElement!;
  // add class
  const added = M.addClassifier(doc!, 'EClass', 'Publisher');
  assert.equal(fragmentForElement(added, root), '#//Publisher');
  // add attribute + reference
  M.addAttribute(doc!, added, 'name');
  const book = M.findClassifier(doc!, '#//Book')!;
  M.addReference(doc!, book, 'publisher', { typeId: '#//Publisher' }, true);
  let model = parseEcore(serializeXml(doc!)).model!;
  const b = model.classifiers.find((c) => c.name === 'Book');
  assert.ok(b && b.kind === 'EClass');
  if (b && b.kind === 'EClass') {
    const pub = b.features.find((f) => f.name === 'publisher');
    assert.ok(pub && pub.kind === 'EReference');
    if (pub && pub.kind === 'EReference') {
      assert.equal(pub.containment, true);
      assert.equal(pub.type.typeId, '#//Publisher');
    }
  }
  // add supertype
  M.addSuperType(doc!, added, '#//Book');
  // add literal
  const genre = M.findClassifier(doc!, '#//Genre')!;
  M.addLiteral(doc!, genre, 'FANTASY');
  // add operation + parameter
  const op = M.addOperation(doc!, book, 'summarize');
  M.setOperationType(doc!, op, { builtin: 'EString' });
  M.addParameter(doc!, op, 'maxLength', { builtin: 'EInt' });
  model = parseEcore(serializeXml(doc!)).model!;
  const b2 = model.classifiers.find((c) => c.name === 'Book')!;
  if (b2.kind === 'EClass') {
    const op2 = b2.operations.find((o) => o.name === 'summarize')!;
    assert.equal(op2.type.name, 'EString');
    assert.equal(op2.parameters.length, 1);
    assert.equal(op2.parameters[0].type.name, 'EInt');
  }
  // remove classifier removes incoming references
  M.removeClassifier(doc!, added);
  model = parseEcore(serializeXml(doc!)).model!;
  const b3 = model.classifiers.find((c) => c.name === 'Book')!;
  if (b3.kind === 'EClass') {
    assert.ok(!b3.features.find((f) => f.name === 'publisher'), 'reference to removed type dropped');
  }
  assert.ok(!model.classifiers.find((c) => c.name === 'Publisher'));
  console.log('ok add/remove');
}

function testMalformed() {
  const r = parseEcore('<ecore:EPackage xmlns:ecore="http://www.eclipse.org/emf/2002/Ecore"><eClassifiers');
  assert.ok(r.error, 'malformed XML reports error');
  const r2 = parseEcore('<foo/>');
  assert.ok(r2.error, 'non-EPackage root reports error');
  console.log('ok malformed');
}

function testDefaultNamespace() {
  const DEFAULT_NS = `<?xml version="1.0" encoding="UTF-8"?>
<EPackage xmlns="http://www.eclipse.org/emf/2002/Ecore" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" name="p" nsURI="http://x" nsPrefix="p">
  <eClassifiers xsi:type="EClass" name="A"/>
</EPackage>`;
  const { doc, error } = parseXml(DEFAULT_NS);
  assert.ifError(error);
  const model = parseEcore(DEFAULT_NS).model!;
  assert.equal(model.classifiers.length, 1);
  assert.equal(model.classifiers[0].name, 'A');
  // add class in default-ns doc
  const added = M.addClassifier(doc!, 'EClass', 'B');
  const out = serializeXml(doc!);
  assert.ok(out.includes('name="B"'), out);
  assert.ok(!out.includes('xsi:type="ecore:'), 'uses no-prefix xsi:type in default-ns doc');
  assert.ok(out.includes('xsi:type="EClass"') || added.getAttribute('xsi:type') === 'EClass');
  console.log('ok default-ns');
}

testParse();
testRoundTrip();
testRenameRewritesReferences();
testRenameFeatureRewritesOpposite();
testAddAndRemove();
testMalformed();
testDefaultNamespace();
console.log('\nAll tests passed.');
