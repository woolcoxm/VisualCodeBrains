import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agreeing, carried, placeMarker, short } from '../src/contract/place';
import { resolveLesson } from '../src/contract/resolve';
import type { HintKind, ResolvedHint, SpotRef } from '../src/contract/types';

/**
 * The file of the lesson as it stood when the instructor said to add a pause: an import,
 * a loop, an empty line under it, and the file's last line.
 */
const FILE = ['import time', '', 'for i in range(10):', '    print("The Matrix")', ''];
const lines = (file: string): string[] | undefined => (file === 'matrix.py' ? FILE : undefined);
const resolve = (spots: SpotRef[]): ResolvedHint[] =>
  resolveLesson({ title: 'Lesson', hints: [{ id: 'hint-1', kind: 'task', title: 'time.sleep(0.2)', body: 'Add the pause.', spots }] }, lines).hints;

test('a hint on a line marks that line, at its end, and says what to do on it', () => {
  const [hint] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4 }]);
  assert.equal(hint.where, 'on');
  assert.deepEqual(placeMarker(hint, FILE), { line: 4, label: 'Do this: time.sleep(0.2)', tooLong: false });
});

test('a hint for a new line under or above a line marks that line itself, at its end, and says which way the new line goes', () => {
  const [under] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4, where: 'below' }]);
  assert.equal(under.pin.line, 4, 'the line the hint hangs on');
  assert.equal(under.markerLine, 4, 'the marker sits on that line, whether or not an empty line has opened under it');
  assert.equal(placeMarker(under, FILE).label, 'New lines go under this one: time.sleep(0.2)');
  const [over] = resolve([{ file: 'matrix.py', text: 'for i in range(10):', line: 3, where: 'above' }]);
  assert.equal(placeMarker(over, FILE).label, 'New lines go above this one: time.sleep(0.2)');
});

test('nothing is ever put in front of a line of code, whatever is around it', () => {
  const read = (): string[] => ['for i in range(10):', '    print("The Matrix")', 'print("done")'];
  const at = (id: string, title: string, text: string, where: SpotRef['where']): ResolvedHint =>
    resolveLesson({ title: 'Lesson', hints: [{ id, kind: 'task', title, body: '', spots: [{ file: 'matrix.py', text, where }] }] }, read).hints[0] as ResolvedHint;
  // The first line of the file, with nothing above it to mark instead.
  assert.deepEqual(placeMarker(at('a', 'import time', 'for i in range(10):', 'above'), read()), { line: 1, label: 'New lines go above this one: import time', tooLong: false });
  // A line with code right under it.
  assert.deepEqual(placeMarker(at('b', 'time.sleep(0.2)', '    print("The Matrix")', 'below'), read()), { line: 2, label: 'New lines go under this one: time.sleep(0.2)', tooLong: false });
  // The same hint once the learner has opened a line under it and typed on it: still on the same line, still saying the same thing.
  assert.deepEqual(placeMarker(at('b', 'time.sleep(0.2)', '    print("The Matrix")', 'below'), read()), placeMarker(at('b', 'time.sleep(0.2)', '    print("The Matrix")', 'below'), [...read().slice(0, 2), '    time.sleep(0.2)', 'print("done")']));
});

test('the marker does not change while the learner types: it is the instruction, and they still need it halfway through', () => {
  const [under] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4, where: 'below' }]);
  const typed = ['import time', '', 'for i in range(10):', '    print("The Matrix")', '    time.sleep(0.2)'];
  assert.equal(placeMarker(under, typed).label, 'New lines go under this one: time.sleep(0.2)');
  const [on] = resolve([{ file: 'matrix.py', text: 'print("The Matrix")', line: 4 }]);
  const changed = ['import time', '', 'for i in range(10):', '    print("hello")', ''];
  assert.equal(placeMarker(on, changed).label, 'Do this: time.sleep(0.2)');
});

test('each kind of hint is named for what the learner does with it, and a long title is shortened for the label only', () => {
  const mk = (kind: HintKind, title: string): ResolvedHint =>
    ({ id: 'k', kind, title, body: '', spots: [], arrows: [], pin: { file: 'matrix.py', line: 1, endLine: 1 }, where: 'on', markerLine: 1 });
  assert.equal(placeMarker(mk('task', 'Add the pause'), FILE).label, 'Do this: Add the pause');
  assert.equal(placeMarker(mk('bug', 'Delete the - 1'), FILE).label, 'Fix this: Delete the - 1');
  assert.equal(placeMarker(mk('explain', 'Loading the time module'), FILE).label, 'What this does: Loading the time module');
  assert.equal(placeMarker(mk('better-way', 'Drop === false'), FILE).label, 'A better way: Drop === false');
  assert.equal(placeMarker(mk('security', 'Escape < and >'), FILE).label, 'Not safe: Escape < and >');
  assert.equal(placeMarker(mk('design', 'Two functions only for saving'), FILE).label, 'Think about: Two functions only for saving');
  assert.equal(placeMarker(mk('task', '`time.sleep(0.2)`  **inside**   the loop'), FILE).label, 'Do this: time.sleep(0.2) inside the loop', 'no Markdown in a label');
  assert.equal(placeMarker({ ...mk('task', 'new.js'), where: 'file' }, FILE).label, 'Create this file: new.js');
  assert.equal(short('x'.repeat(60)), `${'x'.repeat(35)}…`);
});

test('a label is left out on a line so long that it would run off the edge: the line is still tinted and signed in the margin', () => {
  const long = [`print("${'The Matrix '.repeat(12)}")`];
  const [hint] = resolveLesson({ title: 'Lesson', hints: [{ id: 'l', kind: 'task', title: 'Change the text', body: '', spots: [{ file: 'matrix.py', text: 'print(' }] }] }, () => long).hints;
  assert.equal(placeMarker(hint as ResolvedHint, long).tooLong, true);
  assert.equal(placeMarker(hint as ResolvedHint, ['print("short")']).tooLong, false);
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

test('a hint is carried with its line through the learner\'s edits, and is never lost for the line having been typed on', () => {
  const at = (line: number, character = 0) => ({ line, character });
  const change = (start: number, end: number, text: string, startCharacter = 0, endCharacter = 0) => ({ range: { start: at(start, startCharacter), end: at(end, endCharacter) }, text });
  // Enter at the very start of the line: its text goes down one line, and the hint with it.
  assert.equal(carried(4, [change(3, 3, '\n', 0, 0)]), 5);
  // Typing on the line itself: it stays where it is, whatever it now holds.
  assert.equal(carried(4, [change(3, 3, 'x', 10, 10)]), 4);
  assert.equal(carried(4, [change(3, 3, 'time.sleep(0.2)', 0, 27)]), 4, 'the whole line replaced');
  // A space typed in front of the line does not send it down: only a new line does.
  assert.equal(carried(4, [change(3, 3, ' ', 0, 0)]), 4);
  // Three lines opened above it, one after the other: down three.
  assert.equal(carried(4, [change(0, 0, '\n', 11, 11), change(1, 1, '\n', 0, 0), change(2, 2, '\n', 0, 0)]), 7);
  // Two lines above it deleted at once: up two.
  assert.equal(carried(7, [change(0, 2, '', 0, 0)]), 5);
  // Lines typed above it without a new line: nowhere.
  assert.equal(carried(5, [change(4, 4, 'x = 1', 0, 0)]), 5);
  // The hint's own line inside a run that was replaced from above: what replaced the run ends where its last new line is, and the hint goes there.
  assert.equal(carried(5, [change(3, 6, 'a\nb\nc\n', 0, 0)]), 7);
  // Edits below it change nothing.
  assert.equal(carried(5, [change(9, 9, '\n\n', 0, 0)]), 5);
  // Undoing the Enter at the start takes it back up.
  assert.equal(carried(5, [change(3, 4, '', 0, 0)]), 4);
});

test('the words of a hint carry the number of the line it is on now', () => {
  assert.equal(agreeing('On a new line above line 3, type the function.', 12), 'On a new line above line 12, type the function.');
  assert.equal(agreeing('Delete lines 3 to 6.', 12), 'Delete lines 3 to 6.', 'a range is about several lines');
});
