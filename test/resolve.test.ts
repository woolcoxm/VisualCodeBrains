import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveLesson, resolveSpot } from '../src/contract/resolve';
import type { HintSpec, Lesson } from '../src/contract/types';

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
  assert.equal(placed.hints[0]?.arrows.length, 1, 'the arrow between them stays');
  // A line number given by the instructor is kept as it is.
  const said = { ...hint, spots: [{ file: 'a.js', text: 'draw();', line: 3 }, { file: 'a.js', text: 'draw();', line: 1 }] };
  assert.deepEqual(resolveLesson({ title: 'Lesson', hints: [said] }, read(['draw();', 'draw();', 'draw();'])).hints[0]?.spots.map((spot) => spot.line), [3, 1]);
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

test('arrows that point outside the hint are dropped', () => {
  const lesson: Lesson = {
    title: 'Lesson',
    hints: [{ ...spec('arrows', 'return text;'), arrows: [{ from: 0, to: 1 }, { from: 0, to: 0 }] }],
  };
  assert.deepEqual(resolveLesson(lesson, () => LINES).hints[0].arrows, []);
});
