import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { resolveLesson } from '../src/contract/resolve';
import { SAMPLE_FILE, sampleLesson } from '../src/instructor/sampleLesson';

const lines = readFileSync(path.join(__dirname, '..', '..', SAMPLE_FILE), 'utf8').split(/\r\n|\r|\n/);
const readLines = (file: string): string[] | undefined => (file === SAMPLE_FILE ? lines : undefined);

test('every hint of the sample lesson still fits the sample file', () => {
  const result = resolveLesson(sampleLesson, readLines);
  assert.deepEqual(result.lost, []);
  assert.equal(result.hints.length, sampleLesson.hints.length);
});

test('every arrow in the sample lesson joins two places that were found', () => {
  const result = resolveLesson(sampleLesson, readLines);
  sampleLesson.hints.forEach((spec, index) => {
    const resolved = result.hints.find((hint) => hint.id === spec.id);
    assert.ok(resolved, `hint "${spec.id}" did not resolve`);
    assert.equal(resolved.arrows.length, spec.arrows?.length ?? 0, `arrows of "${spec.id}"`);
    for (const arrow of resolved.arrows) {
      assert.notEqual(arrow.from, arrow.to);
      assert.ok(resolved.spots[arrow.from].column, `arrow start of "${spec.id}" has no token`);
      assert.ok(resolved.spots[arrow.to].column, `arrow end of "${spec.id}" has no token`);
    }
    assert.equal(resolved.pin, resolved.spots[0]);
    assert.equal(resolved.kind, spec.kind);
    assert.ok(index >= 0);
  });
});
