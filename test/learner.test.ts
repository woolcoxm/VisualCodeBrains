import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contentAfter, offKeyAnswer, problemWith, readLearnerMove } from '../demo/learner';

test('a learner that changed a file gives its name and the whole file', () => {
  assert.deepEqual(
    readLearnerMove('FILE: index.html\n```html\n<!DOCTYPE html>\n<html></html>\n```', ''),
    { kind: 'file', file: 'index.html', content: '<!DOCTYPE html>\n<html></html>\n' },
  );
  // Line endings are evened out, and the file ends with exactly one newline.
  const windows = readLearnerMove('FILE: a.js\n```\r\n  x = 1;\r\n\r\n```', '');
  assert.deepEqual(windows, { kind: 'file', file: 'a.js', content: '  x = 1;\n' });
});

test('a learner that forgot the fence still gives the file, and one that forgot the name keeps the file it has', () => {
  assert.deepEqual(readLearnerMove('FILE: notes.txt\ntoday I made a page', ''), { kind: 'file', file: 'notes.txt', content: 'today I made a page\n' });
  assert.deepEqual(readLearnerMove('```\nline\n```', 'index.html'), { kind: 'file', file: 'index.html', content: 'line\n' });
  assert.deepEqual(readLearnerMove('FILE: `index.html`\n```\n<html></html>\n```', ''), { kind: 'file', file: 'index.html', content: '<html></html>\n' });
});

test('a learner that was only asked a question answers instead of editing', () => {
  assert.deepEqual(readLearnerMove('SAY: I think the new head moves into the second part of the snake.', 'index.html'),
    { kind: 'say', text: 'I think the new head moves into the second part of the snake.' });
});

test('an answer with nothing usable in it is nothing, not a guess', () => {
  assert.equal(readLearnerMove('', 'index.html'), undefined);
  assert.equal(readLearnerMove('```\n   \n```', ''), undefined);
  assert.equal(readLearnerMove('I am not sure what to do.', ''), undefined);
});

test('a first file that is to be empty is a file, however the empty block is written, and an empty block is never taken for a file the learner already has', () => {
  assert.deepEqual(readLearnerMove('FILE: matrix.py\n```\n```', ''), { kind: 'file', file: 'matrix.py', content: '' });
  // A model asked for an empty file gives the label alone, or opens a block it never closes.
  assert.deepEqual(readLearnerMove('FILE: matrix.py', ''), { kind: 'file', file: 'matrix.py', content: '' });
  assert.deepEqual(readLearnerMove('FILE: matrix.py\n```\n', ''), { kind: 'file', file: 'matrix.py', content: '' });
  assert.equal(readLearnerMove('```\n   \n```', 'index.html'), undefined, 'taking it for the file would empty that file');
  assert.equal(readLearnerMove('EDIT: index.html\nFIND:\n```\nREPLACE:\n', 'index.html'), undefined, 'a block with nothing in it changes nothing');
});

test('a label the learner wrote inside the block is not part of the file', () => {
  // A model often wraps its whole answer in the block, label and all.
  assert.deepEqual(readLearnerMove('```\nFILE: matrix.py\nprint("hello")\n```', ''), { kind: 'file', file: 'matrix.py', content: 'print("hello")\n' });
  assert.deepEqual(readLearnerMove('FILE: matrix.py\n```\nFILE: matrix.py\n```', ''), { kind: 'file', file: 'matrix.py', content: '' });
});

test('the line about running is not taken for an answer when nothing was asked about it', () => {
  const line = { kind: 'say' as const, text: 'I ran it with Check my work. I cannot see the screen myself.' };
  assert.match(offKeyAnswer(line, 'Click New File, type matrix.py and press Enter.') ?? '', /did not ask you to run anything/);
  assert.equal(offKeyAnswer(line, 'Run it and tell me what you see.'), undefined, 'that is what the line is for');
  assert.equal(offKeyAnswer(line, 'Do you see the characters in green?'), undefined);
  assert.equal(offKeyAnswer({ kind: 'say', text: 'I think the loop stops too early.' }, 'Run it.'), undefined, 'an ordinary answer is always an answer');
  // A description of the learner's situation is not a step done.
  assert.match(offKeyAnswer({ kind: 'say', text: 'I have no file yet.' }, '**What to do**\n1. Click New File.') ?? '', /gave you a step to do/);
  assert.equal(offKeyAnswer({ kind: 'say', text: 'I have no file yet.' }, 'Do you have a file yet?'), undefined, 'that was a question');
  assert.equal(offKeyAnswer({ kind: 'say', text: 'The background is red.' }, '**What to do**\n1. Look at the page. What color is it?\n2. Tell me.'), undefined, 'a step can end in a question');
});

test('a change to a file the learner already has is one place in it: the lines found, and the lines that take their place', () => {
  assert.deepEqual(
    readLearnerMove(['EDIT: index.html', 'FIND:', '  </body>', 'REPLACE:', '    <h1>Snake</h1>', '  </body>'].join('\n'), ''),
    { kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['    <h1>Snake</h1>', '  </body>'] },
  );
  // A fence around it, a fence language, blank lines around the blocks and the name left out are all allowed.
  const fenced = ['EDIT: `index.html`', '```html', 'FIND:', '', '  </body>', '', 'REPLACE:', '', '  </body>', '', '```', 'Done.'].join('\n');
  assert.deepEqual(readLearnerMove(fenced, 'index.html'), { kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['  </body>'] });
  assert.deepEqual(readLearnerMove('EDIT: index.html\nFIND:\n  </body>\nREPLACE:', 'index.html'),
    { kind: 'edit', file: 'index.html', find: ['  </body>'], replace: [] });
  // Without lines to find, it is nothing.
  assert.equal(readLearnerMove('EDIT: index.html\nFIND:\nREPLACE:\nx', 'index.html'), undefined);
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
  const current = { file: 'index.html', content: page };
  const grown = { file: 'index.html', content: page.replace('  </body>', '    <h1>Snake</h1>\n  </body>') };
  // A whole file that is a new one is fine; one that is a fraction of the file the learner has is a slip.
  assert.equal(problemWith({ kind: 'file', ...grown }, current), undefined);
  assert.match(problemWith({ kind: 'file', file: 'index.html', content: 'let snakeY = 20;\n' }, current) ?? "", /only a small part of the file/);
  assert.equal(problemWith({ kind: 'file', file: 'game.js', content: 'let y = 20;\n' }, current), undefined, 'another file has nothing to lose');
  assert.equal(problemWith({ kind: 'file', file: 'a.js', content: 'x\n' }, { file: 'a.js', content: 'one\ntwo\n' }), undefined, 'nor has a short one');
  // A model that turns the file into a listing of itself, with line numbers in front, is sent back.
  const listed = `${grown.content.replace(/\n$/, '').split('\n').map((line, index) => `${index + 1}: ${line}`).join('\n')}\n`;
  assert.match(problemWith({ kind: 'file', file: 'index.html', content: listed }, current) ?? "", /line numbers in front/);
  assert.match(problemWith({ kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['6:   </body>'] }, current) ?? "", /line numbers in front/);
  assert.equal(problemWith({ kind: 'file', file: 'index.html', content: listed }, { file: 'index.html', content: listed }), undefined, 'a file that is already a listing is left alone');
  // An edit that points at lines that are not there, or that changes nothing, is sent back.
  assert.match(problemWith({ kind: 'edit', file: 'index.html', find: ['<canvas>'], replace: ['x'] }, current) ?? "", /not in your file/);
  assert.match(problemWith({ kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['  </body>'] }, current) ?? "", /would change nothing/);
  assert.equal(problemWith({ kind: 'edit', file: 'index.html', find: ['  </body>'], replace: ['    <h1>Snake</h1>', '  </body>'] }, current), undefined);
  // Writing about a change, made or only planned, is not making it; answering a question is fine.
  assert.match(problemWith({ kind: 'say', text: 'I added the line after line 9.' }, current) ?? "", /instead of making it/);
  assert.match(problemWith({ kind: 'say', text: 'I need to add a direction variable next.' }, current) ?? "", /instead of making it/);
  assert.equal(problemWith({ kind: 'say', text: 'The snake stops at the wall.' }, current), undefined);
  assert.equal(problemWith({ kind: 'say', text: 'I think it will disappear off the edge.' }, current), undefined);
});
