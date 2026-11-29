import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';

/**
 * Writes what changed in one version, taken from its own section of CHANGELOG.md, to
 * build/release-notes.md: the file a GitHub release is described by. So that a release
 * needs only its tag, and its notes are never written in a second place.
 *
 *   node out/tools/releaseNotes.js v0.4.1
 */
const [tag] = process.argv.slice(2);
const version = (tag ?? '').replace(/^v/, '');
if (!/^\d+\.\d+\.\d+/.test(version)) {
  console.error('Usage: node out/tools/releaseNotes.js <version, such as v0.4.1>');
  process.exit(2);
}

const changelog = readFileSync(path.join(__dirname, '..', '..', 'CHANGELOG.md'), 'utf8');
const start = changelog.search(new RegExp(`^## \\[${version.replace(/\./g, '\\.')}\\][^\\n]*\\n`, 'm'));
if (start < 0) {
  console.error(`CHANGELOG.md has no section for ${version}. What changed goes there first.`);
  process.exit(1);
}
const rest = changelog.slice(start);
const end = rest.indexOf('\n## [');
const section = (end < 0 ? rest : rest.slice(0, end)).trim();
// The heading says which version; the notes are everything after it.
const notes = section.replace(/^## \[[^\]]+\][^\n]*\n/, '').trim();

const file = path.join(__dirname, '..', '..', 'build', 'release-notes.md');
mkdirSync(path.dirname(file), { recursive: true });
writeFileSync(file, `${notes}\n`);
console.log(`The notes for ${version} are in ${file} (${notes.length} characters).`);
