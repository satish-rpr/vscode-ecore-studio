import * as assert from 'node:assert';
import * as vscode from 'vscode';
import type { EcoreStudioController } from '../controller';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function run(): Promise<void> {
  const ext = vscode.extensions.all.find((e) => e.packageJSON?.name === 'vscode-ecore-studio');
  assert.ok(ext, 'extension vscode-ecore-studio is present');
  await ext.activate();

  const pkg = ext.packageJSON as { contributes?: { customEditors?: unknown[]; views?: Record<string, unknown[]>; viewsContainers?: { panel?: unknown[]; activitybar?: unknown[] } } };
  assert.ok(pkg.contributes?.customEditors?.length, 'customEditor contributed');
  assert.ok(pkg.contributes?.views?.['ecoreStudio']?.length, 'tree view contributed');
  assert.ok(pkg.contributes?.views?.['ecoreStudioPanel']?.length, 'panel view contributed');
  assert.ok(pkg.contributes?.viewsContainers?.panel?.length, 'panel viewsContainer contributed');
  assert.ok(pkg.contributes?.viewsContainers?.activitybar?.length, 'activitybar viewsContainer contributed');

  const cmds = await vscode.commands.getCommands(true);
  for (const c of ['ecoreStudio.openAsDiagram', 'ecoreStudio.openAsText', 'ecoreStudio.revealClassifier', 'ecoreStudio.show']) {
    assert.ok(cmds.includes(c), `command ${c} registered`);
  }
  // our focus command must not reference a nonexistent command; just ensure it runs without throwing
  await vscode.commands.executeCommand('ecoreStudio.show').then(undefined, (e) => { throw new Error('ecoreStudio.show failed: ' + e); });

  const uri = vscode.Uri.file('C:\\GIT\\vscode-ecore-studio\\examples\\library.ecore');
  await vscode.commands.executeCommand('vscode.openWith', uri, 'ecoreStudio.editor');
  await sleep(1500);

  const controller = ext.exports as EcoreStudioController;
  assert.ok(controller, 'controller exported from activate');
  assert.ok(controller.activeDocUri === uri.toString(), 'active doc tracked');
  const model = controller.activeModel();
  assert.ok(model && model.classifiers.length >= 5, 'model parsed + cached in controller');

  // selection sync (tree -> controller -> diagram + details)
  const first = model!.classifiers[0];
  await vscode.commands.executeCommand('ecoreStudio.revealClassifier', { kind: 'classifier', docUri: uri.toString(), classifier: first });
  await sleep(200);
  assert.equal(controller.selection?.id, first.id, 'selection synced to controller');
  assert.equal(controller.activeModel()!.classifiers.length, model!.classifiers.length, 'model intact after selection');

  // simulate clicking empty canvas (diagram posts select null) -> model must NOT clear
  controller.setSelection(uri.toString(), null);
  await sleep(50);
  assert.ok(controller.activeModel()!.classifiers.length >= 5, 'model NOT emptied after clearing selection');
  assert.equal(controller.activeDocUri, uri.toString(), 'active doc NOT cleared');

  // simulate re-focusing the same doc (canvas click) -> no-op, model intact
  controller.setActiveDoc(uri.toString());
  await sleep(50);
  assert.ok(controller.activeModel()!.classifiers.length >= 5, 'model intact after re-focus same doc');

  // clicking a class again -> selection set, model intact
  controller.setSelection(uri.toString(), first.id);
  await sleep(50);
  assert.equal(controller.selection?.id, first.id);
  assert.ok(controller.activeModel()!.classifiers.length >= 5);

  console.log('EXTENSION INTEGRATION TEST PASSED');
}
