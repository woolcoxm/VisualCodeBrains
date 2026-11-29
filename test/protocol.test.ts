import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseReply, visibleText } from '../src/instructor/protocol';

const block = (hints: unknown): string => `\`\`\`brain\n${JSON.stringify({ hints })}\n\`\`\``;
const spot = { file: 'sample/todo.js', text: 'saveTodos(todos);', token: 'saveTodos' };

test('a reply is split into the explanation and the hints it carries', () => {
  const raw = `First, make a **new file** called \`storage.js\`.\n\nIt is right when the list still saves.\n\n${block([
    { kind: 'task', title: 'Move saving out', body: 'Cut these two functions.', spots: [spot], arrows: [] },
  ])}`;
  const reply = parseReply(raw);
  assert.equal(reply.text, 'First, make a **new file** called `storage.js`.\n\nIt is right when the list still saves.');
  assert.deepEqual(reply.warnings, []);
  assert.equal(reply.hints.length, 1);
  assert.deepEqual(reply.hints[0], {
    id: 'hint-1',
    kind: 'task',
    title: 'Move saving out',
    body: 'Cut these two functions.',
    spots: [{ file: 'sample/todo.js', text: 'saveTodos(todos);', token: 'saveTodos' }],
    arrows: [],
  });
});

test('hints carry on counting from where the lesson left off, so that names never repeat', () => {
  const reply = parseReply(block([{ title: 'A', spots: [spot] }, { title: 'B', spots: [spot] }]), 4);
  assert.deepEqual(reply.hints.map((hint) => hint.id), ['hint-4', 'hint-5']);
});

test('a reply without hints is only text', () => {
  assert.deepEqual(parseReply('Just keep going.'), { text: 'Just keep going.', hints: [], warnings: [] });
});

test('JSON with no block around it is still understood', () => {
  const raw = 'Do this next.\n\n{"hints":[{"kind":"bug","title":"Loop","body":"Look here","spots":[{"file":"a.js","text":"x"}]}]}\nThat is all.';
  const reply = parseReply(raw);
  assert.equal(reply.text, 'Do this next.\n\nThat is all.');
  assert.equal(reply.hints[0].kind, 'bug');
});

test('what makes no sense is dropped and reported, and the rest is kept', () => {
  const reply = parseReply(block([
    { title: 'No places', spots: [] },
    { title: 'Wrong kind', kind: 'nonsense', spots: [{ file: 'a.js', text: 'x' }] },
    { title: 'Bad arrow', spots: [{ file: 'a.js', text: 'x' }, { file: 'b.js', text: 'y' }], arrows: [{ from: 0, to: 5 }, { from: 0, to: 1, label: 'calls' }, { from: 'a' }] },
    { title: 'No file', spots: [{ text: 'x' }] },
    'not a hint',
  ]));
  assert.deepEqual(reply.hints.map((hint) => hint.title), ['Wrong kind', 'Bad arrow']);
  assert.equal(reply.hints[0].kind, 'explain');
  assert.deepEqual(reply.hints[1].arrows, [{ from: 0, to: 1, label: 'calls' }]);
  assert.equal(reply.warnings.length, 3);
});

test('a block that was cut off before its end is reported, and the explanation survives', () => {
  const raw = `Start here.\n\n\`\`\`brain\n{"hints":[{"title":"Cut","spots":[{"file":"a.js","te`;
  const reply = parseReply(raw);
  assert.equal(reply.text, 'Start here.');
  assert.deepEqual(reply.hints, []);
  assert.equal(reply.warnings.length, 1);
});

test('while a reply is arriving, only the part before the hints block is for showing', () => {
  assert.equal(visibleText('Step one.'), 'Step one.');
  assert.equal(visibleText('Step one.\n\n```bra'), 'Step one.');
  assert.equal(visibleText(`Step one.\n\n${block([{ title: 'A', spots: [spot] }]).slice(0, 40)}`), 'Step one.');
});
