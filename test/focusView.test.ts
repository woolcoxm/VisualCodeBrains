import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ResolvedHint, Spot } from '../src/contract/types';
import { freshState, tokenize } from '../src/display/highlight';
import { buildFocusModel, renderFocusHtml, renderMarkdown, renderTokens } from '../src/display/focusView';

const FILES: Record<string, string[]> = {
  'a.js': [
    'const fs = require("fs");',
    '',
    'function load() {',
    '  return [];',
    '}',
    'function save(todos) {',
    '  const text = "<b>";',
    '}',
    '',
    'let value = load();',
    'save(value);',
  ],
  'b.js': ['run();'],
};
const readLines = (file: string): string[] | undefined => FILES[file];

const PIN: Spot = { file: 'a.js', line: 10, endLine: 10, column: 13, endColumn: 17, tag: 'the call' };
const hint: ResolvedHint = {
  id: 'x',
  kind: 'explain',
  title: 'A <title>',
  body: 'Uses `code`, **bold** and <script>alert(1)</script>.\n\nSecond paragraph.',
  spots: [PIN, { file: 'a.js', line: 11, endLine: 11 }, { file: 'a.js', line: 3, endLine: 3, column: 10, endColumn: 14 }, { file: 'b.js', line: 1, endLine: 1 }],
  arrows: [{ from: 0, to: 2, label: 'a <script>' }],
  pin: PIN,
  where: 'on',
  markerLine: 10,
};

test('the popup shows each place with one line of context, and leaves the rest out', () => {
  const model = buildFocusModel(hint, readLines);
  assert.deepEqual(model.blocks.map((block) => [block.file, block.from, block.to, block.skipped]), [
    ['a.js', 2, 4, 1],
    ['a.js', 9, 11, 4],
    ['b.js', 1, 1, 0],
  ]);
  assert.deepEqual(model.blocks[0].lines.map((line) => line.ln), [2, 3, 4]);
});

test('places that are close together share one block', () => {
  const near: ResolvedHint = {
    ...hint,
    spots: [{ file: 'a.js', line: 3, endLine: 3 }, { file: 'a.js', line: 5, endLine: 5 }],
    pin: { file: 'a.js', line: 3, endLine: 3 },
  };
  assert.deepEqual(buildFocusModel(near, readLines).blocks.map((block) => [block.from, block.to, block.skipped]), [[2, 6, 1]]);
});

test('a place is marked on its exact token, and named after the line', () => {
  const call = buildFocusModel(hint, readLines).blocks[1].lines[1];
  assert.equal(call.ln, 10);
  assert.equal(call.spot, 0);
  assert.equal(call.entry, 0);
  // The line the learner works on says what to do there, the way it does in the editor.
  assert.equal(call.tag, 'What this does: A <title>');
  assert.equal(
    call.html,
    '<i class="start"></i><span class="t-kw">let</span> <span class="t-var">value</span> = ' +
      '<mark class="tok"><span class="t-fn">load</span></mark>();',
  );
});

test('a place without a token is shown by tinting its lines', () => {
  const save = buildFocusModel(hint, readLines).blocks[1].lines[2];
  assert.equal(save.spot, 1);
  assert.equal(save.entry, 1);
  assert.equal(save.tag, undefined);
  assert.equal(save.html, '<i class="start"></i><span class="t-fn">save</span>(<span class="t-var">value</span>);');
});

test('lines that are only context are not marked', () => {
  const blank = buildFocusModel(hint, readLines).blocks[1].lines[0];
  assert.equal(blank.ln, 9);
  assert.equal(blank.spot, null);
  assert.equal(blank.entry, null);
  assert.equal(blank.html, '<i class="start"></i>');
});

test('code that looks like HTML comes out escaped', () => {
  const html = renderTokens(tokenize('const text = "<b>";', 'clike', freshState()));
  assert.equal(html, '<span class="t-kw">const</span> <span class="t-var">text</span> = <span class="t-str">&quot;&lt;b&gt;&quot;</span>;');
});

test('a mark opens and closes at the exact positions, even inside a token', () => {
  // "a + b": the mark covers the characters at 1 to 3, so it stops just before the "b".
  const tokens = tokenize('a + b', 'clike', freshState());
  assert.equal(renderTokens(tokens, { mark: { start: 1, end: 4, html: '<mark>' } }),
    '<span class="t-var">a</span><mark> + </mark><span class="t-var">b</span>');
  // A mark that starts and ends in the middle of a token splits that token around it.
  // "return value": the mark covers "lu", the third and fourth characters of "value".
  const word = tokenize('return value', 'clike', freshState());
  assert.equal(renderTokens(word, { mark: { start: 9, end: 11, html: '<mark>' } }),
    '<span class="t-kw">return</span> <span class="t-var">va</span><mark><span class="t-var">lu</span></mark><span class="t-var">e</span>');
});

test('the little Markdown used by hints: paragraphs, code, bold, and nothing unescaped', () => {
  assert.equal(
    renderMarkdown('a <script>alert(1)</script> and `code`.\n\nnext **bold `x`** line\nbreak'),
    '<p>a &lt;script&gt;alert(1)&lt;/script&gt; and <code>code</code>.</p><p>next <strong>bold <code>x</code></strong> line<br>break</p>',
  );
});

test('the page carries what its script needs, and nothing that could break out of it', () => {
  const html = renderFocusHtml(buildFocusModel(hint, readLines), { css: 'body{}', client: 'post({})', nonce: 'abc' });
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="[^"]*'nonce-abc'/);
  assert.match(html, /<style nonce="abc">/);
  assert.match(html, /<script nonce="abc">post\(\{\}\)<\/script>/);
  assert.match(html, /data-spot="0" data-col="13"/);
  assert.match(html, /data-spot="1" data-col="1"/);
  assert.match(html, /data-file="a\.js"/);
  assert.match(html, /4 lines above, not shown/);
  assert.match(html, /<span class="focus-title">A &lt;title&gt;<\/span>/);
  assert.match(html, /<li><span class="num">1<\/span><span>a &lt;script&gt;<\/span><\/li>/);
  // Only "<" has to be hidden from the HTML parser; ">" can stay as it is.
  assert.match(html, /"label":"a \\u003Cscript>"/);
});

test('a label sits after its own line, inside the line, and context lines get none', () => {
  const html = renderFocusHtml(buildFocusModel(hint, readLines), { css: '', client: '' });
  assert.match(html, /<div class="ln spot work" data-ln="10"[^>]*><span class="no">10<\/span><span class="chan"><\/span><span class="tx"><i class="start"><\/i><span class="t-kw">let<\/span>.*\(\);<span class="tag">What this does: A &lt;title&gt;<\/span><\/span><\/div>/);
  assert.match(html, /<div class="ln" data-ln="9"><span class="no">9<\/span><span class="chan"><\/span><span class="tx"><i class="start"><\/i><\/span><\/div>/);
  // The two columns: the places in plain words, and what to do, with a way to the line.
  assert.match(html, /<h3>In plain words<\/h3><p>This is about line 10 of a\.js\.<\/p>/);
  assert.match(html, /<h3>What to do<\/h3>/);
  assert.match(html, /<button class="jump" data-file="a\.js" data-line="10">Go to line 10<\/button>/);
});

test('for a hint about a new line, the window marks the line it hangs on, says which way the new line goes, and shows the empty line it goes on', () => {
  const under: ResolvedHint = {
    ...hint,
    kind: 'task',
    title: 'save(value)',
    body: 'Under the function `save`, type `save(value)`.',
    spots: [{ file: 'a.js', line: 8, endLine: 8 }],
    arrows: [],
    pin: { file: 'a.js', line: 8, endLine: 8 },
    where: 'below',
    markerLine: 8,
  };
  const model = buildFocusModel(under, readLines);
  assert.equal(model.marker.line, 8, 'the line the hint hangs on, never in front of the code');
  assert.equal(model.marker.label, 'New lines go under this one: save(value)');
  assert.deepEqual(model.plain, ['The new line goes on line 9, the empty line under line 8 of a.js.']);
  const marked = model.blocks.flatMap((block) => block.lines).find((line) => line.ln === 9);
  assert.equal(marked?.tag, 'Type the new line here');
  // With code already under the line, the new line has to be opened: the window says how.
  const aboveCode: ResolvedHint = { ...under, pin: { file: 'a.js', line: 9, endLine: 9 }, spots: [{ file: 'a.js', line: 9, endLine: 9 }], markerLine: 9 };
  const opened = buildFocusModel(aboveCode, readLines);
  assert.equal(opened.marker.line, 9);
  assert.equal(opened.marker.label, 'New lines go under this one: save(value)');
  assert.deepEqual(opened.plain, ['The new line goes on a new line under line 9 of a.js: put the cursor at the end of line 9 of a.js and press Enter.']);
});

test('outside VS Code the page skips the security policy and brings its own theme', () => {
  const dark = renderFocusHtml(buildFocusModel(hint, readLines), { css: '', client: '', previewTheme: 'dark' });
  assert.doesNotMatch(dark, /Content-Security-Policy/);
  assert.match(dark, /<body class="vscode-dark">/);
  assert.match(dark, /--vscode-foreground: #cccccc;/);
});
