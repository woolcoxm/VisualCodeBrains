import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveLesson, resolveSpot } from '../src/contract/resolve';
import type { HintSpec, Lesson, SpotRef } from '../src/contract/types';

const LINES = [
  'const fs = require("fs");',
  '',
  'function save(todos) {',
  '  const text = JSON.stringify(todos);',
  '  return text;',
  '}',
  '',
  'let value = load();',
];

const spec = (id: string, text: string): HintSpec => ({
  id,
  kind: 'bug',
  title: 'A title',
  body: 'A body',
  spots: [{ file: 'a.js', text }],
});

test('a spot is found by its text, and its token by column', () => {
  const found = resolveSpot({ file: 'a.js', text: 'let value = load();', token: 'load' }, LINES);
  assert.deepEqual(found, { spot: { file: 'a.js', line: 8, endLine: 8, column: 13, endColumn: 17 } });
});

test('a spot follows its line when lines are added above it', () => {
  const withHeader = ['// a new comment', '', ...LINES];
  const found = resolveSpot({ file: 'a.js', text: 'let value = load();' }, withHeader);
  assert.ok('spot' in found);
  assert.equal(found.spot.line, 10);
});

test('a spot whose text is gone is an error, not a guess', () => {
  const found = resolveSpot({ file: 'a.js', text: 'let value = fetch();' }, LINES);
  assert.ok('error' in found);
});

test('text found on several lines needs a line number to choose, and then takes the nearest', () => {
  const twice = [...LINES, 'let value = load();'];
  const unsure = resolveSpot({ file: 'a.js', text: 'let value = load();' }, twice);
  assert.ok('error' in unsure);
  const near = resolveSpot({ file: 'a.js', text: 'let value = load();', line: 10 }, twice);
  assert.ok('spot' in near);
  assert.equal(near.spot.line, 9);
});

test('the same words pointed at twice, when they are on two lines, are those two lines in order', () => {
  const read = (lines: string[]) => (file: string) => (file === 'a.js' ? lines : undefined);
  const hint: HintSpec = {
    id: 'twice',
    kind: 'bug',
    title: 'Compare the two fills',
    body: 'One sets the color the other uses.',
    spots: [{ file: 'a.js', text: 'draw();' }, { file: 'a.js', text: 'draw();' }],
    arrows: [{ from: 0, to: 1, label: 'compare' }],
  };
  const lesson = (): Lesson => ({ title: 'Lesson', hints: [hint] });
  // Three lines and two places: nothing says which two, so the hint waits rather than guesses.
  const unsure = resolveLesson(lesson(), read(['draw();', 'const a = 1;', 'draw();', 'draw();']));
  assert.equal(unsure.hints.length, 0);
  assert.match(unsure.lost[0]?.reason ?? '', /appears on 3 lines/);
  // Two lines and two places: the first is the first of them, the second the second.
  const placed = resolveLesson(lesson(), read(['const a = 1;', 'draw();', 'const b = 2;', 'draw();']));
  assert.deepEqual(placed.hints[0]?.spots.map((spot) => spot.line), [2, 4]);
  assert.equal(placed.hints[0]?.arrows.length, 0, 'two lines apart, they are seen together: there is nothing for an arrow to show');
  // A line number given by the instructor is kept as it is.
  const said = { ...hint, spots: [{ file: 'a.js', text: 'draw();', line: 3 }, { file: 'a.js', text: 'draw();', line: 1 }] };
  assert.deepEqual(resolveLesson({ title: 'Lesson', hints: [said] }, read(['draw();', 'draw();', 'draw();'])).hints[0]?.spots.map((spot) => spot.line), [3, 1]);
});

test('an arrow is kept only between places that are far apart, or in different files', () => {
  const read = (file: string): string[] | undefined => (file === 'a.js' ? ['a();', ...Array(9).fill('x'), 'b();'] : file === 'b.js' ? ['c();'] : undefined);
  const hint: HintSpec = {
    id: 'arrows',
    kind: 'explain',
    title: 'Compare',
    body: '',
    spots: [{ file: 'a.js', text: 'a();' }, { file: 'a.js', text: 'b();' }, { file: 'b.js', text: 'c();' }],
    arrows: [{ from: 0, to: 1, label: 'ten lines apart' }, { from: 1, to: 0, label: 'the same two, the other way' }, { from: 0, to: 2, label: 'another file' }],
  };
  const lesson = (): Lesson => ({ title: 'Lesson', hints: [hint] });
  assert.deepEqual(resolveLesson(lesson(), read).hints[0]?.arrows, [
    { from: 0, to: 1, label: 'ten lines apart' },
    { from: 1, to: 0, label: 'the same two, the other way' },
    { from: 0, to: 2, label: 'another file' },
  ]);
  // Neighbours, five lines apart or less, share a block in the Show me window, so no arrow is drawn between them.
  const near = { ...hint, spots: [{ file: 'a.js', text: 'a();' }, { file: 'a.js', text: 'x;' }], arrows: [{ from: 0, to: 1, label: 'next to each other' }] };
  assert.deepEqual(resolveLesson({ title: 'Lesson', hints: [near] }, read).hints[0]?.arrows, []);
});

test('a place a hint only refers to can be lost on its own: the hint keeps its line, and the arrow that led there goes', () => {
  const hint: HintSpec = {
    id: 'one-gone',
    kind: 'bug',
    title: 'Delete the - 1',
    body: '',
    spots: [{ file: 'a.js', text: 'return text;', token: 'text' }, { file: 'a.js', text: 'nothing like this' }, { file: 'b.js', text: 'other();' }],
    arrows: [{ from: 0, to: 1, label: 'to the lost one' }, { from: 0, to: 2, label: 'to the one that stays' }],
  };
  const result = resolveLesson({ title: 'Lesson', hints: [hint] }, (file) => (file === 'a.js' ? LINES : file === 'b.js' ? ['other();'] : undefined));
  assert.equal(result.hints.length, 1, 'the hint is still placed');
  assert.deepEqual(result.hints[0]?.spots.map((spot) => `${spot.file}:${spot.line}`), ['a.js:5', 'b.js:1']);
  assert.deepEqual(result.hints[0]?.arrows, [{ from: 0, to: 1, label: 'to the one that stays' }], 'renumbered to the places that are left');
  assert.deepEqual(result.lost, []);
});

test('a token that is not on the line leaves the spot pointing at the whole line', () => {
  const found = resolveSpot({ file: 'a.js', text: 'return text;', token: 'missing' }, LINES);
  assert.deepEqual(found, { spot: { file: 'a.js', line: 5, endLine: 5 } });
});

test('a hint that no longer fits is dropped and reported while the others stay', () => {
  const lesson: Lesson = { title: 'Lesson', hints: [spec('gone', 'nothing like this'), spec('keeps', 'return text;')] };
  const result = resolveLesson(lesson, (file) => (file === 'a.js' ? LINES : undefined));
  assert.deepEqual(result.hints.map((hint) => hint.id), ['keeps']);
  assert.equal(result.lost.length, 1);
  assert.equal(result.lost[0].id, 'gone');
  assert.match(result.lost[0].reason, /no longer anywhere in a\.js/);
  assert.equal(result.hints[0].pin.line, 5);
});

test('a hint on a file that does not exist yet is reported, as waiting rather than lost', () => {
  const lesson: Lesson = {
    title: 'Lesson',
    hints: [{ ...spec('elsewhere', 'x'), spots: [{ file: 'missing.js', text: 'x' }] }],
  };
  const [lost] = resolveLesson(lesson, () => undefined).lost;
  assert.equal(lost.id, 'elsewhere');
  assert.equal(lost.missingFile, true);
  assert.equal(lost.file, 'missing.js');
  assert.match(lost.reason, /"missing.js" does not exist yet/);
});

test('a new-line hint whose text is the new line itself hangs on the line the instructor names', () => {
  const read = (file: string): string[] | undefined => (file === 'a.js' ? LINES : undefined);
  const hint: HintSpec = { id: 'new', kind: 'task', title: 'import time', body: '', spots: [{ file: 'a.js', text: 'import time', line: 1, where: 'above' }] };
  const [resolved] = resolveLesson({ title: 'Lesson', hints: [hint] }, read).hints;
  assert.equal(resolved?.pin.line, 1, 'line 1 is where the new line goes above');
  assert.equal(resolved?.where, 'above');
  assert.equal(resolved?.markerLine, 1, 'nothing above it yet, so the label sits in front of line 1');
  // Without a line to go by, it waits like any hint whose line is not there yet.
  assert.equal(resolveLesson({ title: 'Lesson', hints: [{ ...hint, spots: [{ file: 'a.js', text: 'import time', where: 'above' }] }] }, read).hints.length, 0);
  // A line number past the end of the file is not trusted.
  assert.equal(resolveLesson({ title: 'Lesson', hints: [{ ...hint, spots: [{ file: 'a.js', text: 'import time', line: 99, where: 'below' }] }] }, read).hints.length, 0);
  // A hint about the line itself is never guessed at: its text has to be found.
  assert.equal(resolveLesson({ title: 'Lesson', hints: [{ ...hint, spots: [{ file: 'a.js', text: 'import time', line: 1 }] }] }, read).hints.length, 0);
});

test('arrows that point outside the hint are dropped', () => {
  const lesson: Lesson = {
    title: 'Lesson',
    hints: [{ ...spec('arrows', 'return text;'), arrows: [{ from: 0, to: 1 }, { from: 0, to: 0 }] }],
  };
  assert.deepEqual(resolveLesson(lesson, () => LINES).hints[0].arrows, []);
});

test('the words of a hint about one line carry the number of the line it hangs on, and follow it as lines are added', () => {
  const read = (file: string): string[] | undefined => (file === 'a.js' ? LINES : undefined);
  const hint: HintSpec = {
    id: 'keys',
    kind: 'task',
    title: 'Arrow-key checks above line 59',
    body: 'On four new lines above line 59, inside the loop, indented 8 spaces, add the arrow-key checks.',
    spots: [{ file: 'a.js', text: 'let value = load();', where: 'above', say: 'Above line 59' }],
  };
  const [resolved] = resolveLesson({ title: 'Lesson', hints: [hint] }, read).hints;
  assert.equal(resolved?.pin.line, 8, 'the line the pin hangs on');
  assert.equal(resolved?.title, 'Arrow-key checks above line 8');
  assert.equal(resolved?.body, 'On four new lines above line 8, inside the loop, indented 8 spaces, add the arrow-key checks.');
  assert.equal(resolved?.pin.say, 'Above line 8');
  // Two lines added above, and the words follow the pin.
  const later = resolveLesson({ title: 'Lesson', hints: [hint] }, (file) => (file === 'a.js' ? ['', '// added', ...LINES] : undefined)).hints[0];
  assert.equal(later?.pin.line, 10);
  assert.match(later?.body ?? '', /above line 10, inside the loop/);
  // A range, or several numbers, are about several lines, and are left as they are.
  const several: HintSpec = { ...spec('several', 'return text;'), body: 'Delete lines 3 through 6, then look at line 8.' };
  assert.equal(resolveLesson({ title: 'Lesson', hints: [several] }, read).hints[0]?.body, several.body);
  // So are the words of a hint with more than one place.
  const twoPlaces: HintSpec = { ...hint, spots: [hint.spots[0] as SpotRef, { file: 'a.js', text: 'return text;' }] };
  assert.equal(resolveLesson({ title: 'Lesson', hints: [twoPlaces] }, read).hints[0]?.body, hint.body);
});
