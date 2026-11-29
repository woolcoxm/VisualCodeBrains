import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placeMarker, short } from '../src/contract/place';
import { resolveLesson } from '../src/contract/resolve';
import type { HintKind, ResolvedHint, SpotRef } from '../src/contract/types';

/**
 * The file of the lesson as it stood when the instructor said to add a pause: an import,
 * a loop, and an empty line at the end.
 */
const FILE = ['import time', '', 'for i in range(10):', '    print("The Matrix")', ''];
const lines = (file: string): string[] | undefined => (file === 'matrix.py' ? FILE : undefined);
const resolve = (spots: SpotRef[]): ResolvedHint[] =>
  resolveLesson({ title: 'Lesson', hints: [{ id: 'hint-1', kind: 'task', title: 'time.sleep(0.2)', body: 'Add the pause.', spots }] }, lines).hints;

test('a hint on a line marks that line, and says what to do on it', () => {
  const [hint] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4 }]);
  assert.equal(hint.where, 'on');
  const marker = placeMarker(hint, FILE);
  assert.equal(marker.line, 4);
  assert.equal(marker.side, 'end');
  assert.equal(marker.label, 'Do this: time.sleep(0.2)');
  assert.equal(marker.tooLong, false);
});

test('a hint for a new line under a line marks the empty line under it, not the line itself', () => {
  const [hint] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4, where: 'below' }]);
  assert.equal(hint.where, 'below');
  assert.equal(hint.pin.line, 4, 'the line the hint hangs on');
  assert.equal(hint.markerLine, 5, 'the line the learner will type on');
  assert.deepEqual(placeMarker(hint, FILE), { line: 5, side: 'end', label: 'Add a new line here: time.sleep(0.2)', tooLong: false, held: '' });
});

test('a hint for a new line above a line marks the empty line above it when there is one', () => {
  const [hint] = resolve([{ file: 'matrix.py', text: 'for i in range(10):', line: 3, where: 'above' }]);
  assert.equal(hint.markerLine, 2, 'the empty line above the loop');
  assert.equal(placeMarker(hint, FILE).label, 'Add a new line here: time.sleep(0.2)');
});

test('with no empty line to type on, the marker stays on the line the hint hangs on and says which way the new line goes', () => {
  const noLine = ['for i in range(10):', '    print("The Matrix")'];
  const read = (): string[] => noLine;
  const top = resolveLesson({ title: 'Lesson', hints: [{ id: 'a', kind: 'task', title: 'import time', body: '', spots: [{ file: 'matrix.py', text: 'for i in range(10):', where: 'above' }] }] }, read).hints[0];
  const above = placeMarker(top as ResolvedHint, noLine);
  assert.equal(above.line, 1);
  assert.equal(above.side, 'start', 'the label goes in front of the code');
  assert.equal(above.label, 'Add a new line above this one: import time');

  const last = resolveLesson({ title: 'Lesson', hints: [{ id: 'b', kind: 'task', title: 'time.sleep(0.2)', body: '', spots: [{ file: 'matrix.py', text: 'print("The Matrix")', where: 'below' }] }] }, read).hints[0];
  const below = placeMarker(last as ResolvedHint, noLine);
  assert.equal(below.line, 2, 'the last line of the file');
  assert.equal(below.side, 'end');
  assert.equal(below.label, 'Add a new line below this one: time.sleep(0.2)');

  // With code already under the line, the new line goes in front of that code.
  const codeUnder = ['for i in range(10):', '    print("The Matrix")', 'print("done")'];
  const middle = resolveLesson({ title: 'Lesson', hints: [{ id: 'c', kind: 'task', title: 'time.sleep(0.2)', body: '', spots: [{ file: 'matrix.py', text: 'print("The Matrix")', where: 'below' }] }] }, () => codeUnder).hints[0];
  const inFront = placeMarker(middle as ResolvedHint, codeUnder);
  assert.equal(inFront.line, 3);
  assert.equal(inFront.side, 'start');
  assert.equal(inFront.label, 'Add a new line above this one: time.sleep(0.2)');
});

test('once the learner has typed on the marked line, it says so and what to press, instead of asking for the line again', () => {
  const [hint] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4, where: 'below' }]);
  const was = FILE[4];
  assert.equal(was, '', 'the line was empty when the hint arrived');
  assert.equal(placeMarker(hint, FILE, was).label, 'Add a new line here: time.sleep(0.2)', 'unchanged, so still to do');
  const typed = ['import time', '', 'for i in range(10):', '    print("The Matrix")', '    time.sleep(0.2)'];
  assert.equal(placeMarker(hint, typed, was).label, 'Added. Press Check my work.');
  // Taken off again, it is a line to add again.
  assert.equal(placeMarker(hint, FILE, was).label, 'Add a new line here: time.sleep(0.2)');
  // A line that had code on it when the hint arrived is "done" once that code has changed.
  const [on] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4 }]);
  const changed = ['import time', '', 'for i in range(10):', '    print("hello")', ''];
  assert.equal(placeMarker(on, changed, '    print("The Matrix")').label, 'Changed. Press Check my work.');
  assert.equal(placeMarker(on, FILE, '    print("The Matrix")').label, 'Do this: time.sleep(0.2)');
});

test('a hint for a line above another one also knows when that line has been typed on', () => {
  const [over] = resolveLesson({ title: 'Lesson', hints: [{ id: 'over', kind: 'task', title: 'import random', body: '', spots: [{ file: 'matrix.py', text: 'for i in range(10):', line: 3, where: 'above' }] }] }, lines).hints;
  assert.equal(over.markerLine, 2, 'the empty line above the loop');
  // The learner types on that empty line: it is still the line the change was for, even though it is no longer empty.
  const typed = ['import time', 'import random', 'for i in range(10):', '    print("The Matrix")', ''];
  const marker = placeMarker(over, typed, '');
  assert.equal(marker.line, 2);
  assert.equal(marker.label, 'Added. Press Check my work.');
});

test('while a hint is waiting for its line, it is only asked for once per press of Enter', () => {
  const [last] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', where: 'below' }]);
  const two = ['import time', '', 'for i in range(10):', '    print("The Matrix")'];
  // Under the last line of a file that ends there: the new line goes below it.
  const before = placeMarker(last, two, '');
  assert.equal(before.line, 4);
  assert.equal(before.label, 'Add a new line below this one: time.sleep(0.2)');
  // Enter is pressed at the end of that line: the empty line is there, and is where to type.
  const opened = placeMarker(last, [...two, ''], '');
  assert.equal(opened.line, 5);
  assert.equal(opened.label, 'Add a new line here: time.sleep(0.2)');
});

test('each kind of hint is named for what the learner does with it, and a long title is shortened for the label only', () => {
  const mk = (kind: HintKind, title: string): ResolvedHint =>
    ({ id: 'k', kind, title, body: '', spots: [], arrows: [], pin: { file: 'matrix.py', line: 1, endLine: 1 }, where: 'on', markerLine: 1, held: '' });
  assert.equal(placeMarker(mk('bug', 'Delete the - 1'), FILE).label, 'Fix this: Delete the - 1');
  assert.equal(placeMarker(mk('explain', 'Loading the time module'), FILE).label, 'What this does: Loading the time module');
  assert.equal(placeMarker(mk('better-way', 'Drop === false'), FILE).label, 'A better way: Drop === false');
  assert.equal(placeMarker(mk('security', 'Escape < and >'), FILE).label, 'Not safe: Escape < and >');
  assert.equal(placeMarker(mk('design', 'Two functions only for saving'), FILE).label, 'Think about: Two functions only for saving');
  assert.equal(placeMarker(mk('task', '`time.sleep(0.2)`  **inside**   the loop'), FILE).label, 'Do this: time.sleep(0.2) inside the loop', 'no Markdown in a label');
  assert.equal(short('x'.repeat(60)), `${'x'.repeat(35)}…`);
});

test('a label is left out on a line so long that it would run off the edge: the note under the line says it all', () => {
  const long = [`print("${'The Matrix '.repeat(10)}")`];
  const [hint] = resolveLesson({ title: 'Lesson', hints: [{ id: 'l', kind: 'task', title: 'Change the text', body: '', spots: [{ file: 'matrix.py', text: 'print(' }] }] }, () => long).hints;
  assert.equal(placeMarker(hint as ResolvedHint, long).tooLong, true);
});

test('a hint for a file that is not there yet waits for it, and one about a missing line says which', () => {
  const lesson = resolveLesson({ title: 'Lesson', hints: [
    { id: 'new', kind: 'task', title: 'matrix.py', body: 'Create the file.', spots: [{ file: 'matrix.py', text: '', where: 'file' }] },
    { id: 'gone', kind: 'task', title: 'render()', body: '', spots: [{ file: 'matrix.py', text: 'function render() {' }] },
  ] }, (): string[] | undefined => undefined);
  assert.equal(lesson.lost[0]?.newFile, true);
  assert.equal(lesson.lost[0]?.missingFile, true);
  // The same hint once the file is there: nothing is left to point at, so nothing is marked and nothing waits.
  assert.deepEqual(resolveLesson({ title: 'Lesson', hints: [{ id: 'new', kind: 'task', title: 'matrix.py', body: '', spots: [{ file: 'matrix.py', text: '', where: 'file' }] }] }, lines), { hints: [], lost: [] });
});
