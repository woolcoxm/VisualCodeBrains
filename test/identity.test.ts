import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';

const project = path.join(__dirname, '..', '..');
const read = (file: string): string => readFileSync(path.join(project, file), 'utf8');

test('the extension keeps the name it was installed under', () => {
  const manifest = JSON.parse(read('package.json')) as { publisher: string; name: string };
  // Changing the publisher or the name makes VS Code treat the next version as a different
  // extension, which leaves the installed one behind along with the key saved for it.
  assert.equal(`${manifest.publisher}.${manifest.name}`, 'woolc.brain');
});

test('everything that looks the extension up uses the name from the manifest', () => {
  const manifest = JSON.parse(read('package.json')) as { publisher: string; name: string };
  const id = `${manifest.publisher}.${manifest.name}`;
  for (const file of ['smoke/run.ts', 'demo/run.ts']) {
    assert.ok(read(file).includes(`'${id}'`), `${file} does not name the extension ${id}`);
  }
  assert.ok(read('tools/smoke.ts').includes(`${id}-\${version()}`), 'the launcher looks for the installed folder under another name');
});
