import * as path from 'node:path';
import { runTests } from '@vscode/test-electron';

async function main(): Promise<void> {
  const extensionDevelopmentPath = path.resolve(__dirname, '../../');
  const extensionTestsPath = path.resolve(__dirname, './extension.test.js');
  try {
    await runTests({
      extensionDevelopmentPath,
      extensionTestsPath,
      launchArgs: ['--disable-extensions', '--user-data-dir', path.resolve(__dirname, '../../.vscode-test/user-data')],
      // open a sample workspace
      extensionTestsEnv: {},
    });
  } catch (err) {
    console.error('Extension integration test failed:', err);
    process.exit(1);
  }
}

void main();
