import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseFiles, diffLines, isShareable, MAX_FILE_LINES, renderChanges, renderSnapshot, renderTerminal } from '../src/instructor/context';
import type { CandidateFile } from '../src/instructor/context';
import { textOf } from '../src/instructor/model';
import { INSTRUCTOR_PROMPT, learnerContent, learnerMessage, renderRun, renderTools } from '../src/instructor/prompt';
import { Screen } from '../src/instructor/screen';

const file = (path: string, text = 'line\n', flags: Partial<CandidateFile> = {}): CandidateFile =>
  ({ path, text, open: false, changed: false, ...flags });

test('what the model may be shown: code in any language yes; secrets, installed packages, what tools make and everything that is not text, no', () => {
  // Whatever the language, its files are shown, with whatever ending they have.
  for (const path of ['sample/todo.js', 'src/app.py', 'README.md', 'package.json', 'Dockerfile', '.gitignore', '.env.example',
    'main.rs', 'src/lib.rs', 'Cargo.toml', 'snake.cpp', 'snake.hpp', 'main.cc', 'main.zig', 'Main.java', 'Program.cs', 'main.go',
    'tool.swift', 'app.kt', 'main.fs', 'main.ex', 'main.clj', 'main.hs', 'main.ml', 'main.jl', 'main.v', 'main.dart', 'main.php',
    'main.rb', 'main.lua', 'main.sql', 'main.proto', 'shader.glsl', 'main.nim', 'main.scala', 'index.html', 'style.css', 'logo.svg',
    'script.ps1', 'run.sh', 'Makefile', 'CMakeLists.txt', 'build.gradle', 'notes.textfile']) {
    assert.equal(isShareable(path), true, path);
  }
  for (const path of ['.env', '.env.local', 'secrets.json', 'credentials.json', 'server.key', 'id_rsa', '.npmrc', 'package-lock.json',
    'app.min.js', 'app.js.map', 'pnpm-lock.yaml', 'Cargo.lock',
    'snake.exe', 'snake.obj', 'snake.o', 'snake.class', 'a.dll', 'logo.png', 'song.mp3', 'archive.zip', 'font.ttf', 'data.db', 'app.pyc']) {
    assert.equal(isShareable(path), false, path);
  }
  assert.equal(isShareable('node_modules/express/index.js'), false);
  assert.equal(isShareable('src\\node_modules\\x.js'), false, 'paths written the Windows way count too');
  // What a build leaves, wherever the learner put the build.
  for (const folder of ['target/debug', 'build/CMakeFiles', 'CMakeFiles', 'snake.dir/Release', '.vs', 'obj/Debug', '.zig-cache', 'zig-out', '.gradle', '.cache', '__pycache__']) {
    assert.equal(isShareable(`${folder}/thing.txt`), false, folder);
  }
  assert.equal(isShareable('bin/run.sh'), true, 'a folder named bin can hold scripts the learner wrote');
});

test('the open file comes first, then what changed, then the rest', () => {
  const { files } = chooseFiles([
    file('c.js'), file('a.js'), file('d.js', 'x', { changed: true }), file('b.js', 'x', { open: true }),
  ]);
  assert.deepEqual(files.map((entry) => entry.path), ['b.js', 'd.js', 'a.js', 'c.js']);
  assert.deepEqual(files.map((entry) => [entry.open, entry.changed]), [[true, false], [false, true], [false, false], [false, false]]);
});

test('a long file is cut, and the rest of the project is left out once the budget is spent', () => {
  // The first file (5000 characters) always goes in; the budget then leaves room for one more small one.
  const { files, omitted } = chooseFiles(
    [file('huge.js', 'line\n'.repeat(1000), { open: true }), file('small.js', 'tiny'), file('other.js', 'other')],
    5004,
  );
  assert.equal(files.length, 2);
  assert.equal(files[0].lines.length, MAX_FILE_LINES);
  assert.equal(files[0].truncated, true);
  assert.equal(files[1].path, 'small.js');
  assert.deepEqual(omitted, ['other.js']);
});

test('the first file is always shown, however big, and an empty workspace says so', () => {
  const { files } = chooseFiles([file('only.js', 'x'.repeat(50_000))], 10);
  assert.equal(files.length, 1);
  assert.equal(files[0].truncated, false);
  assert.match(renderSnapshot({ files: [], omitted: [], terminal: [], changes: [] }), /no files to show/);
});

test('files are listed with line numbers, so that the model can copy text from them', () => {
  const text = renderSnapshot({
    files: [{ path: 'sample/todo.js', lines: ['const a = 1;', '', '// done'], open: true, changed: true, truncated: false }],
    omitted: ['x.js'],
    terminal: [],
    changes: [],
  });
  assert.equal(text, [
    '--- sample/todo.js (3 lines; open in the editor, changed since the last reply) ---',
    '   1|const a = 1;',
    '   2|',
    '   3|// done',
    '(Left out to stay within budget: x.js.)',
  ].join('\n'));
});

test('what a command printed is kept short, with its ending, where errors usually are', () => {
  const short = renderTerminal([{ command: 'node app.js', output: 'ok', exitCode: 0 }]);
  assert.equal(short, '$ node app.js\nok\n(exit code 0)');
  assert.equal(renderTerminal([{ command: 'ls', output: '   ', exitCode: undefined }]), '$ ls\n(it printed nothing)');
  const long = renderTerminal([{ command: 'x', output: `${'a'.repeat(2000)}ERROR at the end`, exitCode: 1 }]);
  assert.match(long, /characters left out/);
  assert.match(long, /ERROR at the end\n\(exit code 1\)$/);
});

test('what changed in a file is found place by place, with the unchanged lines left out', () => {
  const before = ['const a = 1;', 'const b = 2;', '// end'];
  const plain = { created: false, truncated: false };

  // A line put in at the top.
  assert.deepEqual(diffLines('a.js', before, ['// new', ...before]), { path: 'a.js', hunks: [{ at: 1, removed: [], added: ['// new'] }], ...plain });
  // A line changed in the middle: the old one taken out, the new one put in.
  assert.deepEqual(diffLines('a.js', before, ['const a = 1;', 'const b = 3;', '// end']),
    { path: 'a.js', hunks: [{ at: 2, removed: ['const b = 2;'], added: ['const b = 3;'] }], ...plain });
  // The last line taken out.
  assert.deepEqual(diffLines('a.js', before, before.slice(0, 2)), { path: 'a.js', hunks: [{ at: 3, removed: ['// end'], added: [] }], ...plain });

  assert.equal(diffLines('a.js', before, before), undefined, 'nothing changed gives nothing');
  assert.deepEqual(diffLines('new.js', undefined, ['one', 'two']),
    { path: 'new.js', created: true, truncated: false, hunks: [{ at: 1, removed: [], added: ['one', 'two'] }] });
  assert.equal(diffLines('empty.js', undefined, []), undefined);

  // Two separate edits are two separate places, not one block from the first to the last.
  const twice = diffLines('a.js', ['a', 'b', 'c', 'd', 'e'], ['A', 'b', 'c', 'd', 'E']);
  assert.deepEqual(twice?.hunks, [{ at: 1, removed: ['a'], added: ['A'] }, { at: 5, removed: ['e'], added: ['E'] }]);

  // A long change is cut, and says so.
  const long = diffLines('a.js', [], Array.from({ length: 50 }, (_, index) => `line ${index}`), 10);
  assert.equal(long?.hunks[0].added.length, 10);
  assert.equal(long?.truncated, true);
});

test('changes are shown as lines taken out and lines put in, place by place', () => {
  const text = renderChanges([
    {
      path: 'a.js', created: false, truncated: false,
      hunks: [
        { at: 2, removed: ['const b = 2;'], added: ['const b = 3;', 'const c = 4;'] },
        { at: 9, removed: ['// end'], added: [] },
      ],
    },
    { path: 'new.js', created: true, truncated: false, hunks: [{ at: 1, removed: [], added: ['one'] }] },
  ]);
  assert.equal(text, [
    'a.js, from line 2: 2 lines put in, 1 line taken out',
    '-const b = 2;',
    '+const b = 3;',
    '+const c = 4;',
    '',
    'a.js, from line 9: 1 line taken out',
    '-// end',
    '',
    'new.js: a new file, 1 line',
    '+one',
  ].join('\n'));
});

test('the model is told what changed since its last reply, and to trust that over guessing', () => {
  const changes = [{ path: 'a.js', created: false, truncated: false, hunks: [{ at: 1, removed: [], added: ['// hello'] }] }];
  const message = learnerMessage({ text: 'The learner edited a.js.', snapshot: { files: [], omitted: [], terminal: [], changes }, onScreen: [] });
  assert.match(message, /<changes since the last reply>\na\.js, from line 1: 1 line put in\n\+\/\/ hello\n<\/changes>/);
  const without = learnerMessage({ text: 'x', snapshot: { files: [], omitted: [], terminal: [], changes: [] }, onScreen: [] });
  assert.doesNotMatch(without, /changes since the last reply/);
  assert.match(INSTRUCTOR_PROMPT, /do not describe anything else as new/);
});

test('the instructor is told to teach someone who is new, in small explained steps', () => {
  assert.match(INSTRUCTOR_PROMPT, /new to programming until they show otherwise/);
  assert.match(INSTRUCTOR_PROMPT, /say what each new line does, in order/);
  assert.match(INSTRUCTOR_PROMPT, /Each step adds one new idea and at most a few lines/);
  assert.match(INSTRUCTOR_PROMPT, /what the learner should see when the step is right/);
  assert.match(INSTRUCTOR_PROMPT, /You never write the program for the learner/);
  // The shape of something new is shown as it should be typed, and layout is taught.
  assert.match(INSTRUCTOR_PROMPT, /never squeezed onto one line/);
  assert.match(INSTRUCTOR_PROMPT, /how far to indent what sits inside something else/);
});

test('the instructor is told to look at a picture before it answers, and to trust what it sees over its reading of the code', () => {
  assert.match(INSTRUCTOR_PROMPT, /look at it before you answer/);
  assert.match(INSTRUCTOR_PROMPT, /It shows what the learner sees, which the code alone cannot/);
  assert.match(INSTRUCTOR_PROMPT, /taken the moment the page opens, with nothing typed or clicked into it/);
  assert.match(INSTRUCTOR_PROMPT, /A fault you can see is never "harmless"/);
  assert.match(INSTRUCTOR_PROMPT, /do not praise it/);
});

test('the instructor is told to say how to run the work, to use what is on the computer, and nothing about it depends on one language', () => {
  assert.match(INSTRUCTOR_PROMPT, /## Tools on this computer[\s\S]*use only what is in the list/);
  assert.match(INSTRUCTOR_PROMPT, /## Running their program[\s\S]*"run": \{"commands": \[/);
  assert.match(INSTRUCTOR_PROMPT, /never install, download, or change anything else/);
  assert.match(INSTRUCTOR_PROMPT, /ended with any code other than 0 failed/);
  assert.match(INSTRUCTOR_PROMPT, /Whatever the language, the same rules hold/);
  assert.equal(renderTools(['- Python (3.12). Run with: python file.py']), '<tools on this computer>\n- Python (3.12). Run with: python file.py\n</tools on this computer>');
  assert.equal(renderTools([]), '<tools on this computer>\n(Brain could not find out what is installed.)\n</tools on this computer>');
  // The one place a language was assumed is gone: no tag, no page, as the only thing a learner might be making.
  assert.doesNotMatch(INSTRUCTOR_PROMPT, /an HTML tag|<files>, not from what you assume\. Before advising, read it\. If/);
  assert.match(INSTRUCTOR_PROMPT, /A picture of their program is taken a few seconds after it starts/);
});

test('a picture is named in the words it goes with, and goes after them', () => {
  const base = { text: 'Look.', snapshot: { files: [], omitted: [], terminal: [], changes: [] }, onScreen: [] };
  const page = { mime: 'image/png' as const, base64: 'cGFnZQ==', name: 'site/index.html', of: 'page' as const };
  const sent = { mime: 'image/jpeg' as const, base64: 'cw==' };
  // With no picture, the message is words alone, as it always was.
  assert.equal(typeof learnerContent(base), 'string');
  assert.doesNotMatch(textOf(learnerContent(base)), /picture/);

  assert.deepEqual(learnerContent({ ...base, pictures: [page] }), [
    { type: 'text', text: learnerMessage({ ...base, pictures: [page] }) },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,cGFnZQ==' } },
  ]);
  const text = textOf(learnerContent({ ...base, pictures: [page] }));
  assert.match(text, /<hints_on_screen>[\s\S]*<picture of their page>\nThe attached picture is the learner's page, site\/index\.html, as a browser shows it the moment it opens\.\n<\/picture of their page>\n\n<files>/);

  assert.deepEqual(learnerContent({ ...base, pictures: [page], sent }), [
    { type: 'text', text: learnerMessage({ ...base, pictures: [page], sent }) },
    { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,cw==' } },
    { type: 'image_url', image_url: { url: 'data:image/png;base64,cGFnZQ==' } },
  ]);
  assert.match(learnerMessage({ ...base, sent }), /<picture from the learner>\nThe attached picture came with the learner's words\.[\s\S]*<\/picture from the learner>/);

  // A picture of the program is told apart from one of the page.
  const program = { ...page, of: 'window' as const, name: 'the window your program opened' };
  assert.match(learnerMessage({ ...base, pictures: [program] }), /<picture of their program>\nThe attached picture is the window the learner's program opened, a few seconds after it started\.\n<\/picture of their program>/);
});

test('what happened when the program was run is told plainly: each command, how it ended, what it printed, and the screen', () => {
  const base = { text: 'Check.', snapshot: { files: [], omitted: [], terminal: [], changes: [] }, onScreen: [] };
  const clean = learnerMessage(base);
  assert.doesNotMatch(clean, /<run>/, 'nothing is said about running when nothing was run');
  const built = learnerMessage({ ...base, run: { steps: [{ command: 'cl /EHsc snake.cpp', exitCode: 0, output: 'snake.cpp' }] } });
  assert.match(built, /<terminal>|<hints_on_screen>[\s\S]*?<run>\nBrain ran the program for the learner, in the folder of the project, and changed none of their files\.\n\$ cl \/EHsc snake\.cpp\nsnake\.cpp\n\(ended with code 0\)\n<\/run>\n\n<files>/);

  const played = learnerMessage({
    ...base,
    run: {
      steps: [{ command: 'snake.exe', stopped: true, output: 'Score: 3' }],
      // As a program prints it on Windows: a new line comes with a carriage return, or the next row would start where the last ended.
      screen: Screen.of('\u001b[2J\u001b[H+--+\r\n|::|\r\n+--+'),
      problem: undefined,
    },
  });
  assert.match(played, /\$ snake\.exe\nScore: 3\n\(stopped on purpose after it had run for a while, as a program that keeps running is\)\n/);
  assert.match(played, /The terminal as the program left it, with its blank edges cut off:\n```\n\+--\+\n\|::\|\n\+--\+\n```\n<\/run>/);

  const failed = learnerMessage({ ...base, run: { steps: [{ command: 'cargo build', exitCode: 101, output: 'error: expected `;`' }], problem: 'the build failed.' } });
  assert.match(failed, /\(ended with code 101\)\nIt stopped early: the build failed\.\n<\/run>/);

  // A long output keeps its beginning and its end, and says how much was left out.
  const long = renderRun({ steps: [{ command: 'x', exitCode: 0, output: 'a'.repeat(4000) + 'THE END' }] });
  assert.match(long, /characters left out\)\na{10}/);
  assert.ok(long.endsWith(`${'a'.repeat(10)}THE END\n(ended with code 0)\n</run>`));
});
