import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import { escapeHtml, freshState, langFor, tokenize } from '../src/display/highlight';
import type { Lang } from '../src/display/highlight';

const classes = (line: string, lang: 'clike' | 'python' = 'clike'): (string | null)[] =>
  tokenize(line, lang, freshState()).map((token) => token.cls);

test('every piece of a line joins back up to exactly that line', () => {
  const sample = readFileSync(path.join(__dirname, '..', '..', 'sample', 'todo.js'), 'utf8').split('\n');
  for (const line of [...sample, '', '  ', 'a "unterminated', 'x = `template ${y}`;', "it's", 'a/*b']) {
    assert.equal(tokenize(line, 'clike', freshState()).map((token) => token.text).join(''), line);
  }
});

test('comments, strings, numbers, keywords and calls are told apart', () => {
  assert.deepEqual(classes('  return items[0]; // done'), [null, 'kw', null, 'var', null, 'num', null, null, 'cmt']);
  assert.deepEqual(classes('const mark = todo.done === false ? " " : "x";'), [
    'kw', null, 'var', null, null, null, 'var', null, 'prop', null, null, null, 'kw', null, null, null, 'str', null, null, null, 'str', null,
  ]);
  // A method call is still a call, so it is coloured like one.
  assert.deepEqual(classes('const raw = fs.readFileSync(FILE, "utf8");').filter((cls) => cls), ['kw', 'var', 'var', 'fn', 'type', 'str']);
  assert.deepEqual(classes('if x > 1:  # note', 'python'), ['kw', null, 'var', null, null, null, 'num', null, null, 'cmt']);
});

test('a block comment carries on to the next line', () => {
  const state = freshState();
  const first = tokenize('/* start of a note', 'clike', state);
  const second = tokenize(' end of it */ let x = 1;', 'clike', state);
  assert.deepEqual(first.map((token) => [token.text, token.cls]), [['/* start of a note', 'cmt']]);
  assert.deepEqual(second.map((token) => token.cls), ['cmt', null, 'kw', null, 'var', null, null, null, 'num', null]);
  assert.equal(state.blockComment, false);
});

test('files pick their rules by extension, and unknown ones are left plain', () => {
  assert.equal(langFor('a.py'), 'python');
  assert.equal(langFor('x/y/app.ts'), 'clike');
  assert.equal(langFor('snake.html'), 'html');
  assert.equal(langFor('README.md'), 'plain');
  assert.deepEqual(tokenize('# not a comment here', 'plain', freshState()), [{ text: '# not a comment here', cls: null }]);
});

test('code in other languages is colored too, whatever the case of the file name', () => {
  for (const file of ['src/main.rs', 'snake.CPP', 'main.zig', 'game.cc', 'Main.Java', 'main.go', 'Program.cs', 'tool.swift', 'main.kt', 'main.mm']) {
    assert.equal(langFor(file), 'clike', file);
  }
  const colored = (line: string): string[] => tokenize(line, 'clike', freshState()).filter((token) => token.cls).map((token) => `${token.text}:${token.cls}`);
  assert.deepEqual(colored('fn step(&mut self) -> i32 { let n: i32 = 0xFF_u8; }'),
    ['fn:kw', 'step:fn', 'mut:kw', 'self:kw', 'i32:var', 'let:kw', 'n:var', 'i32:var', '0xFF_u8:num']);
  assert.deepEqual(colored('int main() { return 0x1F + 1_000ull; }'), ['int:kw', 'main:fn', 'return:kw', '0x1F:num', '1_000ull:num']);
  assert.deepEqual(colored('pub struct Player { name: String }'), ['pub:kw', 'struct:kw', 'Player:type', 'name:var', 'String:type']);
  assert.deepEqual(colored('for (let i = 0; i < 10; i++) x = 3.5e-3f;'), ['for:kw', 'let:kw', 'i:var', '0:num', 'i:var', '10:num', 'i:var', 'x:var', '3.5e-3f:num']);
});

test('HTML: tags, attributes and values are told apart, and the script inside is code', () => {
  const state = freshState();
  const pieces = (text: string, lang: Lang = 'clike'): (string | null)[][] =>
    tokenize(text, lang, state).map((token) => [token.text, token.cls]);

  assert.deepEqual(pieces('<canvas id="game" width="400"></canvas>', 'html'), [
    ['<', null], ['canvas', 'tag'], [' ', null], ['id', 'attr'], ['=', null], ['"game"', 'str'],
    [' ', null], ['width', 'attr'], ['=', null], ['"400"', 'str'], ['>', null],
    ['<', null], ['/', null], ['canvas', 'tag'], ['>', null],
  ]);
  assert.deepEqual(pieces('<h1 class=title>Snake &amp; friends</h1>', 'html'), [
    ['<', null], ['h1', 'tag'], [' ', null], ['class', 'attr'], ['=', null], ['title', 'attr'], ['>', null],
    ['Snake &amp; friends', null],
    ['<', null], ['/', null], ['h1', 'tag'], ['>', null],
  ]);
  assert.deepEqual(pieces('<!-- a note that runs', 'html'), [['<!-- a note that runs', 'cmt']]);
  assert.deepEqual(pieces(' over two lines -->', 'html'), [[' over two lines -->', 'cmt']]);

  assert.deepEqual(pieces('<script>', 'html'), [['<', null], ['script', 'tag'], ['>', null]]);
  assert.deepEqual(pieces('  const size = 20; // cells'), [
    ['  ', null], ['const', 'kw'], [' ', null], ['size', 'var'], [' ', null], ['=', null],
    [' ', null], ['20', 'num'], [';', null], [' ', null], ['// cells', 'cmt'],
  ]);
  assert.deepEqual(pieces('</script>', 'html'), [['<', null], ['/', null], ['script', 'tag'], ['>', null]]);

  assert.deepEqual(pieces('<style>', 'html'), [['<', null], ['style', 'tag'], ['>', null]]);
  assert.deepEqual(pieces('body { margin: 0; }', 'html'), [['body { margin: 0; }', null]], 'style sheets are left uncoloured rather than coloured wrongly');
  assert.deepEqual(pieces('</style>', 'html'), [['<', null], ['/', null], ['style', 'tag'], ['>', null]]);
});

test('HTML in code is escaped before it can be shown', () => {
  assert.equal(
    escapeHtml('<script a="b" c=\'d\'>&</script>'),
    '&lt;script a=&quot;b&quot; c=&#39;d&#39;&gt;&amp;&lt;/script&gt;',
  );
});
