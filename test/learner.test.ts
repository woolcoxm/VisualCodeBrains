import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentAfter, formFor, inTurn, leftOut, lineChanges, offKeyAnswer, onlyAPress, problemWith, readLearnerMoves, unfaithful, withMove, type Files, type LearnerMove } from '../demo/learner';

/** The one change in an answer that holds one. */
const move = (answer: string, previousFile = ''): unknown => readLearnerMoves(answer, previousFile)[0];
/** The learner's files: a name and its content, then the next, and so on. */
const files = (...names: string[]): Files => {
  const result: Files = new Map();
  for (let at = 0; at < names.length; at += 2) {
    result.set(names[at] as string, names[at + 1] as string);
  }
  return result;
};

test('a learner that changed a file gives its name and the whole file', () => {
  assert.deepEqual(
    move('FILE: index.html\n```html\n<!DOCTYPE html>\n<html></html>\n```'),
    { kind: 'file', file: 'index.html', content: '<!DOCTYPE html>\n<html></html>\n' },
  );
  // Line endings are evened out, and the file ends with exactly one newline.
  assert.deepEqual(move('FILE: a.js\n```\r\n  x = 1;\r\n\r\n```'), { kind: 'file', file: 'a.js', content: '  x = 1;\n' });
});

test('a learner that forgot the fence still gives the file, and one that forgot the name keeps the file it has', () => {
  assert.deepEqual(move('FILE: notes.txt\ntoday I made a page'), { kind: 'file', file: 'notes.txt', content: 'today I made a page\n' });
  assert.deepEqual(move('```\nline\n```', 'index.html'), { kind: 'file', file: 'index.html', content: 'line\n' });
  assert.deepEqual(move('FILE: `index.html`\n```\n<html></html>\n```'), { kind: 'file', file: 'index.html', content: '<html></html>\n' });
});

test('a learner that was only asked a question answers instead of editing', () => {
  assert.deepEqual(move('SAY: I think the new head moves into the second part of the page.', 'index.html'),
    { kind: 'say', text: 'I think the new head moves into the second part of the page.' });
  assert.deepEqual(move('SAY:\nI cannot see anything yet.'), { kind: 'say', text: 'I cannot see anything yet.' });
});

test('an answer with nothing usable in it is nothing, not a guess', () => {
  assert.deepEqual(readLearnerMoves('', 'index.html'), []);
  assert.deepEqual(readLearnerMoves('```\n   \n```', ''), []);
  assert.deepEqual(readLearnerMoves('I am not sure what to do.', ''), []);
});

test('a first file that is to be empty is a file, however the empty block is written', () => {
  assert.deepEqual(move('FILE: matrix.py\n```\n```'), { kind: 'file', file: 'matrix.py', content: '' });
  // A model asked for an empty file gives the label alone, or opens a block it never closes.
  assert.deepEqual(move('FILE: matrix.py'), { kind: 'file', file: 'matrix.py', content: '' });
  assert.deepEqual(move('FILE: matrix.py\n```\n'), { kind: 'file', file: 'matrix.py', content: '' });
  // An empty block is never allowed to empty a file the learner already has, and an empty block with no name is nothing.
  assert.match(problemWith(move('FILE: index.html\n```\n   \n```') as never, files('index.html', '<html></html>\n')) ?? '', /would empty index\.html/);
  assert.deepEqual(readLearnerMoves('```\n   \n```', 'index.html'), []);
  assert.deepEqual(readLearnerMoves('EDIT: index.html\nFIND:\n```\nREPLACE:\n', 'index.html'), [], 'a block with nothing in it changes nothing');
});

test('a label the learner wrote inside the block is not part of the file', () => {
  // A model often wraps its whole answer in the block, label and all.
  assert.deepEqual(move('```\nFILE: matrix.py\nprint("hello")\n```'), { kind: 'file', file: 'matrix.py', content: 'print("hello")\n' });
  assert.deepEqual(move('FILE: matrix.py\n```\nFILE: matrix.py\n```'), { kind: 'file', file: 'matrix.py', content: '' });
});

test('one answer may hold several changes, on several files, and they come in the order given', () => {
  const answer = [
    'I will do the two things.',
    '',
    'FILE: player.h',
    '```',
    'class Player {',
    '};',
    '```',
    '',
    'EDIT: main.cpp',
    '```',
    'FIND:',
    'int main() {',
    'REPLACE:',
    '#include "player.h"',
    'int main() {',
    '```',
    '',
    'SAY: that is both of them',
  ].join('\n');
  assert.deepEqual(readLearnerMoves(answer, 'main.cpp'), [
    { kind: 'file', file: 'player.h', content: 'class Player {\n};\n' },
    { kind: 'edit', file: 'main.cpp', find: ['int main() {'], replace: ['#include "player.h"', 'int main() {'] },
    { kind: 'say', text: 'that is both of them' },
  ]);
});

test('line numbers the learner copied from the listing of its files are taken off again', () => {
  const listed = ['FILE: a.cpp', '```', '   1|int x = 1;', '   2|int y = 2;', '```'].join('\n');
  assert.deepEqual(move(listed), { kind: 'file', file: 'a.cpp', content: 'int x = 1;\nint y = 2;\n' });
  assert.deepEqual(
    readLearnerMoves(['EDIT: a.cpp', 'FIND:', ' 12|int y = 2;', 'REPLACE:', ' 12|int y = 3;', ' 13|int z = 4;'].join('\n'), 'a.cpp'),
    [{ kind: 'edit', file: 'a.cpp', find: ['int y = 2;'], replace: ['int y = 3;', 'int z = 4;'] }],
  );
  // A line that happens to start with digits and a bar is not a number when the others have none.
  assert.deepEqual(move('FILE: a.txt\n```\n12|34 is a string\nand another line\n```'), { kind: 'file', file: 'a.txt', content: '12|34 is a string\nand another line\n' });
});

test('the line about running is not taken for an answer when nothing was asked about it', () => {
  const line = [{ kind: 'say' as const, text: 'I ran it with Check my work. I cannot see the screen myself.' }];
  assert.match(offKeyAnswer(line, 'Click New File, type matrix.py and press Enter.') ?? '', /did not ask you to run anything/);
  assert.equal(offKeyAnswer(line, 'Run it and tell me what you see.'), undefined, 'that is what the line is for');
  assert.equal(offKeyAnswer(line, 'Do you see the characters in green?'), undefined);
  assert.equal(offKeyAnswer([{ kind: 'say', text: 'I think the loop stops too early.' }], 'Run it.'), undefined, 'an ordinary answer is always an answer');
  assert.equal(offKeyAnswer([{ kind: 'edit', file: 'a', find: ['x'], replace: ['y'] }, ...line], 'Run it.'), undefined, 'an answer with a change in it is a change');
  // A description of the learner's situation is not a step done.
  assert.match(offKeyAnswer([{ kind: 'say', text: 'I have no file yet.' }], '**What to do**\n1. Click New File.') ?? '', /gave you a step to do/);
  assert.equal(offKeyAnswer([{ kind: 'say', text: 'I have no file yet.' }], 'Do you have a file yet?'), undefined, 'that was a question');
  assert.equal(offKeyAnswer([{ kind: 'say', text: 'The background is red.' }], '**What to do**\n1. Look at the page. What color is it?\n2. Tell me.'), undefined, 'a step can end in a question');
});

test('a change to a file the learner already has is one place in it: the lines found, and the lines that take their place', () => {
  assert.deepEqual(
    move(['EDIT: index.html', 'FIND:', '  </body>', 'REPLACE:', '    <h1>Snake</h1>', '  </body>'].join('\n')),
    { kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['    <h1>Snake</h1>', '  </body>'] },
  );
  // A fence around it, a fence language, blank lines around the blocks and the name left out are all allowed.
  const fenced = ['EDIT: `index.html`', '```html', 'FIND:', '', '  </body>', '', 'REPLACE:', '', '  </body>', '', '```', 'Done.'].join('\n');
  assert.deepEqual(move(fenced, 'index.html'), { kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['  </body>'] });
  assert.deepEqual(move('EDIT: index.html\nFIND:\n  </body>\nREPLACE:', 'index.html'),
    { kind: 'edit', file: 'index.html', find: ['  </body>'], replace: [] });
  // A block with nothing under FIND and something under REPLACE is read as taking those lines out, wherever they are.
  assert.deepEqual(readLearnerMoves('EDIT: index.html\nFIND:\nREPLACE:\nx', 'index.html'), [{ kind: 'edit', file: 'index.html', find: ['x'], replace: [] }]);
  assert.deepEqual(readLearnerMoves('EDIT: index.html\nFIND:\nREPLACE:', 'index.html'), [], 'nothing at all is nothing');
});

test('a change can be written in muddled ways and still be read aright', () => {
  // The label for a whole file around a change.
  const muddled = ['FILE: main.cpp', 'FIND:', '   4|   return 0;', 'REPLACE:', '    draw();', '    return 0;'].join('\n');
  assert.deepEqual(readLearnerMoves(muddled, ''), [{ kind: 'edit', file: 'main.cpp', find: ['  return 0;'], replace: ['    draw();', '    return 0;'] }]);
  // Lines to remove written under REPLACE with nothing under FIND.
  const backwards = ['EDIT: main.cpp', 'FIND:', 'REPLACE:', 'REPLACE:', '    leftover();'].join('\n');
  assert.deepEqual(readLearnerMoves(backwards, ''), [{ kind: 'edit', file: 'main.cpp', find: ['REPLACE:', '    leftover();'], replace: [] }]);
  // The lines are still checked against the file, so a block that is not there is sent back and not guessed at.
  assert.match(problemWith(readLearnerMoves(backwards, '')[0] as never, files('main.cpp', 'int main() {\n}\n')) ?? '', /not in your file/);
});

const page = '<!DOCTYPE html>\n<html>\n  <body>\n  </body>\n</html>\n';

test('an edit changes only the place it points at, wherever the lines are indented to', () => {
  const heading = { kind: 'edit' as const, file: 'index.html', find: ['  </body>'], replace: ['    <h1>Snake</h1>', '  </body>'] };
  assert.equal(contentAfter(heading, page), '<!DOCTYPE html>\n<html>\n  <body>\n    <h1>Snake</h1>\n  </body>\n</html>\n');
  // Lines copied without their indentation are moved in to where the line they replace is.
  assert.equal(contentAfter({ ...heading, find: ['</body>'], replace: ['  <h1>Snake</h1>', '</body>'] }, page),
    '<!DOCTYPE html>\n<html>\n  <body>\n    <h1>Snake</h1>\n  </body>\n</html>\n');
  // A line kept as it is, but copied in with too little indentation, keeps the indentation it has in the file.
  assert.equal(contentAfter({ kind: 'edit', file: 'a.js', find: ['x = 1;'], replace: ['  x = 1;', '  y = 2;'] }, 'if (a) {\n      x = 1;\n    }\n'),
    'if (a) {\n      x = 1;\n      y = 2;\n    }\n');
  // Removing, and changing a line in the middle.
  const script = '<script>\n  let x = 1;\n  let y = 2;\n</script>\n';
  assert.equal(contentAfter({ kind: 'edit', file: 'index.html', find: ['let y = 2;'], replace: [] }, script), '<script>\n  let x = 1;\n</script>\n');
  assert.equal(contentAfter({ kind: 'edit', file: 'index.html', find: ['let x = 1;'], replace: ['let x = 3;'] }, script),
    '<script>\n  let x = 3;\n  let y = 2;\n</script>\n');
  // Lines that are not in the file cannot be changed.
  assert.equal(contentAfter({ kind: 'edit', file: 'index.html', find: ['<canvas>'], replace: ['x'] }, script), undefined);
});

test('an answer that would lose the work of the lesson is flagged, and told why', () => {
  const current = files('index.html', page);
  const grown = { file: 'index.html', content: page.replace('  </body>', '    <h1>Snake</h1>\n  </body>') };
  // A whole file that is a new one is fine; one that is a fraction of the file the learner has is a slip.
  assert.equal(problemWith({ kind: 'file', ...grown }, current), undefined);
  assert.match(problemWith({ kind: 'file', file: 'index.html', content: 'let snakeY = 20;\n' }, current) ?? '', /only a small part of index.html/);
  assert.equal(problemWith({ kind: 'file', file: 'game.js', content: 'let y = 20;\n' }, current), undefined, 'another file has nothing to lose');
  assert.equal(problemWith({ kind: 'file', file: 'a.js', content: 'x\n' }, files('a.js', 'one\ntwo\n')), undefined, 'nor has a short one');
  assert.match(problemWith({ kind: 'file', file: 'index.html', content: 'FILE: index.html\n<html></html>\n' }, current) ?? '', /wrote "FILE:" inside the file/);
  // An edit that points at lines that are not there, that changes nothing, or that names a file the learner does not have, is sent back.
  assert.match(problemWith({ kind: 'edit', file: 'index.html', find: ['<canvas>'], replace: ['x'] }, current) ?? '', /not in your file/);
  assert.match(problemWith({ kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['  </body>'] }, current) ?? '', /would change nothing/);
  assert.match(problemWith({ kind: 'edit', file: 'engine.cpp', find: ['x'], replace: ['y'] }, current) ?? '', /no file named engine\.cpp yet/);
  assert.equal(problemWith({ kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['    <h1>Snake</h1>', '  </body>'] }, current), undefined);
  // Writing about a change, made or only planned, is not making it; answering a question is fine.
  assert.match(problemWith({ kind: 'say', text: 'I added the line after line 9.' }, current) ?? '', /instead of making it/);
  assert.match(problemWith({ kind: 'say', text: 'I need to add a direction variable next.' }, current) ?? '', /instead of making it/);
  assert.equal(problemWith({ kind: 'say', text: 'The snake stops at the wall.' }, current), undefined);
  assert.equal(problemWith({ kind: 'say', text: 'I think it will disappear off the edge.' }, current), undefined);
});

test('a change is made in the learner\'s files without touching any other, and an answer changes nothing', () => {
  const before = files('main.cpp', 'int main() {\n}\n', 'engine.h', 'class Engine;\n');
  const next = withMove({ kind: 'edit', file: 'main.cpp', find: ['int main() {'], replace: ['#include "engine.h"', 'int main() {'] }, before);
  assert.equal(next.get('main.cpp'), '#include "engine.h"\nint main() {\n}\n');
  assert.equal(next.get('engine.h'), 'class Engine;\n');
  assert.equal(before.get('main.cpp'), 'int main() {\n}\n', 'the files as they stood are left as they were');
  assert.equal(withMove({ kind: 'say', text: 'ok' }, before), before);
  assert.deepEqual([...withMove({ kind: 'file', file: 'map.h', content: '' }, before).keys()], ['main.cpp', 'engine.h', 'map.h']);
});

test('whole lines are removed by number, the way a beginner selects them and presses Delete', () => {
  const file = ['#include <windows.h>', 'int main() {', '    return 0;', '}', '}', 'REPLACE:', '    leftover();', ''].join('\n');
  const before = files('main.cpp', file);
  // The form as it is given, on two lines; and written on one line.
  assert.deepEqual(readLearnerMoves('DELETE: main.cpp\nLINES: 5 to 7', 'main.cpp'), [{ kind: 'delete', file: 'main.cpp', from: 5, to: 7 }]);
  assert.deepEqual(readLearnerMoves('DELETE: `main.cpp` lines 5 to 7', ''), [{ kind: 'delete', file: 'main.cpp', from: 5, to: 7 }]);
  assert.deepEqual(readLearnerMoves('DELETE:\nLINES: 7', 'main.cpp'), [{ kind: 'delete', file: 'main.cpp', from: 7, to: 7 }]);
  assert.equal(problemWith({ kind: 'delete', file: 'main.cpp', from: 5, to: 7 }, before), undefined);
  assert.equal(withMove({ kind: 'delete', file: 'main.cpp', from: 5, to: 7 }, before).get('main.cpp'), '#include <windows.h>\nint main() {\n    return 0;\n}\n');
  // A range that runs past the end of the file stops at the last line, and the file keeps its last line break.
  assert.equal(withMove({ kind: 'delete', file: 'main.cpp', from: 5, to: 99 }, before).get('main.cpp'), '#include <windows.h>\nint main() {\n    return 0;\n}\n');
  assert.equal(withMove({ kind: 'delete', file: 'main.cpp', from: 7, to: 7 }, before).get('main.cpp'), file.replace('    leftover();\n', ''));
  assert.match(problemWith({ kind: 'delete', file: 'main.cpp', from: 9, to: 12 }, before) ?? '', /has only 7 lines/);
  assert.match(problemWith({ kind: 'delete', file: 'main.cpp', from: 1, to: 99 }, before) ?? '', /would delete all of main\.cpp/);
  assert.match(problemWith({ kind: 'delete', file: 'other.cpp', from: 1, to: 2 }, before) ?? '', /no file named other\.cpp yet/);
  assert.deepEqual(readLearnerMoves('DELETE: main.cpp', 'main.cpp'), [], 'no lines named is nothing');
});

test('the instructor\'s reply handed back as the answer is never written into a file', () => {
  // No label at all: only a bare block of code, and nothing else, is taken for a file the learner already has.
  assert.deepEqual(readLearnerMoves('## Next step: draw a wall\n\n**What to do**\n1. Add these lines:\n\n```cpp\n    draw();\n```\n\n**Why**\nIt is a wall.', 'main.cpp'), []);
  assert.deepEqual(readLearnerMoves('```\nint main() {\n}\n```', 'main.cpp'), [{ kind: 'file', file: 'main.cpp', content: 'int main() {\n}\n' }]);
  // And with the label for a whole file, the instructor's words are still refused, whatever their length.
  const pasted = ['FILE: main.cpp', '## Next step: draw a wall', '', '**What to do**', '1. Add these lines:', '- `draw` draws', '```cpp', '    draw();', '```'].join('\n');
  assert.match(problemWith(readLearnerMoves(pasted, '')[0] as never, files('main.cpp', Array.from({ length: 80 }, () => 'x();').join('\n'))) ?? '', /your instructor's text, not code/);
});

test('the learner types what it was given, all of it, and changes nothing the instructor did not name', () => {
  const given = ['    while (true) {', '        MSG msg;', '        if (PeekMessage(&msg, NULL, 0, 0, 0)) {', '            if (msg.message == WM_QUIT) break;', '            TranslateMessage(&msg);', '            DispatchMessage(&msg);', '        }', '        drawRoom(dc, r, playerX, playerY);', '        Sleep(50);', '    }'];
  const step = ['**What to do**', '1. In `main.cpp`, above line 67 (`return 0;`), indented 4 spaces, add this loop:', '', '```cpp', ...given, '```'].join('\n');
  const typing = (code: string[]): LearnerMove[] => readLearnerMoves(['EDIT: main.cpp', '```', 'FIND:', '    return 0;', 'REPLACE:', ...code, '    return 0;', '```'].join('\n'), '') as LearnerMove[];
  const standing = files('main.cpp', '#include <windows.h>\nint main() {\n    return 0;\n}\n');
  // Typed as given, it is what was asked.
  assert.equal(unfaithful(typing(given), step, standing), undefined);
  // Improved on the quiet: a word the instructor never used is in the learner's line.
  const improved = [...given];
  improved[2] = '        if (PeekMessage(&msg, window, 0, 0, PM_REMOVE)) {';
  assert.match(unfaithful(typing(improved), step, standing) ?? '', /changed code your instructor gave you[\s\S]*PeekMessage\(&msg, window, 0, 0, PM_REMOVE\)/);
  // Changed only in what the instructor named: typed as told.
  const quicker = [...given];
  quicker[8] = '        Sleep(20);';
  assert.equal(unfaithful(typing(quicker), step.replace('add this loop:', 'add this loop, with 20 in place of 50:'), standing), undefined);
  // Only the first part of the step: the rest is left for the instructor to ask for, and is only noted.
  const partial = [...given];
  partial.splice(7, 2);
  assert.equal(unfaithful(typing(partial), step, standing), undefined);
  assert.deepEqual(leftOut(typing(partial), step, standing), ['drawRoom(dc, r, playerX, playerY);', 'Sleep(50);'], 'what is left');
  // A shape with ... in it is not something to type.
  const shape = ['Its shape is:', '', '```cpp', 'while (true) {', '    ...', '}', '```'].join('\n');
  assert.equal(unfaithful(typing(['    x();']), shape, standing), undefined);
  // A line that already stands in the file is not demanded again.
  const top = ['2. In `main.cpp`, at the top of the file, type:', '', '```cpp', '#include <windows.h>', '#pragma comment(lib, "user32.lib")', '```'].join('\n');
  assert.deepEqual(leftOut(typing(['#pragma comment(lib, "user32.lib")']), top, standing), []);
  assert.deepEqual(leftOut(typing(['#pragma comment(lib, "user32.lib")']), top, files('main.cpp', 'int main() {\n    return 0;\n}\n')), ['#include <windows.h>']);
  // Said instead of typed.
  assert.match(unfaithful([{ kind: 'say', text: 'I do not know how' }], step, standing) ?? '', /code to type/);
  // A file with work in it is never given whole again from memory, unless the whole of that file was asked for.
  const again = readLearnerMoves('FILE: main.cpp\n```\nint main() {\n    return 0;\n}\n```', '') as LearnerMove[];
  const withWork = files('main.cpp', Array.from({ length: 40 }, (_, index) => `line ${index};`).join('\n'));
  assert.match(unfaithful(again, '## Next step: delete the duplicate line\n\n**What to do**\n1. In `main.cpp`, delete line 36 (`int horizon = playerY;`).', withWork) ?? '', /never give the whole of a file you already have/i);
  assert.equal(unfaithful(again, '1. Create a new file called `main.cpp` with the whole file.', files()), undefined);
});

test('when all the step asks is a press of Check my work, that is all the learner does, and a learner that lost its way is told the form to answer in', () => {
  const press = ['**What to do**', '1. Press Check my work. The program will be built and started again.', '', '**Why**', 'The code is finished.'].join('\n');
  assert.equal(onlyAPress(press), true);
  assert.equal(onlyAPress(press.replace('1. Press Check my work.', '1. In `main.cpp`, on line 5, type `x = 1;`.')), false, 'a change to make is not a press');
  assert.equal(onlyAPress(press.replace('**What to do**', '**What to do**\n1. Open the file `main.cpp`.')), false, 'something else to do first');
  assert.equal(onlyAPress('**Why**\nThe code is finished.'), false, 'nothing to do');
  assert.match(formFor('In `main.cpp`, delete line 36 (`int horizon = playerY;`).'), /DELETE:/);
  assert.match(formFor('Create a new file called `draw.h`.'), /FILE:/);
  assert.match(formFor('In `main.cpp`, on line 7, change `70` to `0`.'), /EDIT:/);
  const lost = [{ kind: 'say', text: 'I cannot press Check my work because I do not know what a button is.' }] as LearnerMove[];
  assert.match(offKeyAnswer(lost, '## Next step\n\n**What to do**\n1. In `main.cpp`, delete line 36.\n\n**Why**\nIt is twice.') ?? '', /You never run the program or press anything/);
});

test('the changes of one answer are checked one after another, each against the files as the ones before left them', () => {
  const page = files('main.cpp', ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].join('\n'));
  const answer = readLearnerMoves(['DELETE: main.cpp', 'LINES: 1 to 2', '', 'DELETE: main.cpp', 'LINES: 1 to 2', '', 'DELETE: main.cpp', 'LINES: 30 to 31'].join('\n'), '') as LearnerMove[];
  const turn = inTurn(answer, page);
  // The second deletion takes the lines that are 1 and 2 once the first is made, as a learner would see them.
  assert.deepEqual(turn.made.map((move) => (move.kind === 'delete' ? `${move.from}-${move.to}` : move.kind)), ['1-2', '1-2']);
  assert.equal(turn.problems.length, 1, 'the last names lines that are not there');
  assert.match(turn.problems[0]?.[1] ?? '', /only 4 lines/);
  assert.equal(withMove(turn.made[1] as LearnerMove, withMove(turn.made[0] as LearnerMove, page)).get('main.cpp'), 'e\nf\ng\nh');
});

test('the runs of lines that turn one text into another, from the top of the text down', () => {
  assert.deepEqual(lineChanges('a\nb\nc\nd\n', 'a\nx\ny\nb\nw\nd\n'), [
    { at: 1, remove: 0, insert: ['x', 'y'] },
    { at: 2, remove: 1, insert: ['w'] },
  ]);
  assert.deepEqual(lineChanges('int a;\nint b;\n', 'int c;\n'), [{ at: 0, remove: 2, insert: ['int c;'] }]);
  assert.deepEqual(lineChanges('a\n', 'a\nb\n'), [{ at: 1, remove: 0, insert: ['b'] }], 'a line added at the end');
  assert.deepEqual(lineChanges('a\n', 'a\n'), []);
  assert.deepEqual(lineChanges('', 'x\n'), [{ at: 0, remove: 0, insert: ['x'] }]);
});
