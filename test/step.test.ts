import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { StepReply } from '../src/contract/step';
import { placesOf, stepIn, stepRole } from '../src/contract/step';
import { resolveLesson } from '../src/contract/resolve';

/** A step as an instructor wrote it to a learner on 2026-11-30: where to click, what to press, the lines to type, then the reason and the explanations. */
const CODE = ['import time', '', 'int WINAPI WinMain()', '{', '    return 0;', '}', ''];
const STEP: StepReply = {
  text: [
    'Both indents are fixed: ShowWindow and Sleep now start with 4 spaces, like `return 0;`.',
    '',
    '## Step 4 of 25 — in hand, the function left',
    '',
    '**What to do**',
    '',
    '1. main.cpp: click just in front of the word `int` on the WinMain line (line 3) and press **Enter** once.',
    '2. Type these lines there:',
    '',
    '```cpp',
    'LRESULT CALLBACK WindowProc()',
    '{',
    '}',
    '```',
    '',
    '**Why**',
    '',
    'Windows tells a window everything that happens to it by calling that window\'s procedure.',
    '',
    '**What each new thing means**',
    '',
    '- **LRESULT** — the type of the number this function hands back to Windows.',
    '',
    '**How to check it**',
    '',
    'The build is clean.',
  ].join('\n'),
  hints: [{ id: 'hint-4', kind: 'task', title: 'WindowProc', body: 'On new lines immediately above the WinMain line, type the three lines of the window procedure.', spots: [{ file: 'main.cpp', text: 'int WINAPI WinMain', where: 'above' }] }],
};
const placed = () => resolveLesson({ title: 'Lesson', hints: STEP.hints }, (file) => (file === 'main.cpp' ? CODE : undefined));

test('the step in a reply is its title and its "What to do" part, whole, and nothing of what comes after', () => {
  const card = stepIn(STEP, placed());
  assert.ok(card);
  assert.equal(card.title, 'Step 4 of 25: the function left');
  assert.equal(card.body, [
    '1. main.cpp: click just in front of the word `int` on the WinMain line (line 3) and press **Enter** once.',
    '2. Type these lines there:',
    '',
    '```cpp',
    'LRESULT CALLBACK WindowProc()',
    '{',
    '}',
    '```',
  ].join('\n'));
  assert.deepEqual(card.places, [{ id: 'hint-4', kind: 'task', file: 'main.cpp', title: 'WindowProc', where: 'above', line: 3 }]);
});

test('the step stops at a section of its own after it, and takes its title from the heading above it, whatever its form', () => {
  const last = { ...STEP, text: `${STEP.text}\n\n## How to play it\n\n- Arrow keys move you.` };
  assert.ok(!stepIn(last, placed())?.body.includes('How to play it'));
  assert.equal(stepIn({ ...STEP, text: STEP.text.replace('## Step 4 of 25 — in hand, the function left', '## Next step: add an enemy and draw it') }, placed())?.title, 'Add an enemy and draw it');
  assert.equal(stepIn({ ...STEP, text: STEP.text.replace('## Step 4 of 25 — in hand, the function left', '**Fix the horizon**') }, placed())?.title, 'Fix the horizon');
  // Bold headings for the parts, as some models write them, and no heading above: the part still stands on its own.
  const bare = { ...STEP, text: STEP.text.replace(/^## .*\n/m, '').replace(/\*\*(What to do|Why|What each new thing means|How to check it)\*\*/g, '**$1:**') };
  assert.equal(stepIn(bare, placed())?.title, 'Do this');
});

test('a reply with no step has none, and one that marks places without writing the part has what its hints say', () => {
  assert.equal(stepIn({ text: 'A loop repeats the lines inside it.', hints: [] }, { hints: [], lost: [] }), undefined);
  const marks: StepReply = { text: 'Line 2 is the right start.', hints: [{ id: 'a', kind: 'task', title: 'Finish the first line', body: 'Type `LBACK` after `CAL`.', spots: [{ file: 'main.cpp', text: 'int WINAPI WinMain' }] }] };
  assert.equal(stepIn(marks, placed())?.body, '1. **Finish the first line** Type `LBACK` after `CAL`.');
  // An explanation that points at a line is not a step.
  assert.equal(stepIn({ text: 'Look here.', hints: [{ id: 'e', kind: 'explain', title: 'WinMain', body: '', spots: [{ file: 'main.cpp', text: 'int WINAPI WinMain' }] }] }, { hints: [], lost: [] }), undefined);
});

test('a reply is a step when it has a step in it, unless it was a hint that was asked for: then it is said beside the step in hand', () => {
  assert.equal(stepRole(STEP, false), 'step');
  assert.equal(stepRole({ text: 'A loop repeats the lines inside it.', hints: [] }, false), 'note');
  assert.equal(stepRole(STEP, true), 'note', 'a hint is never a new step');
});

test('a place that waits for its file is among the places, as one that cannot be gone to', () => {
  const lesson = resolveLesson({ title: 'Lesson', hints: [
    ...STEP.hints,
    { id: 'new', kind: 'task', title: 'draw.h', body: '', spots: [{ file: 'draw.h', text: '', where: 'file' }] },
  ] }, (file) => (file === 'main.cpp' ? CODE : undefined));
  assert.deepEqual(placesOf(lesson).map((place) => [place.id, place.line, place.newFile]), [['hint-4', 3, undefined], ['new', undefined, true]]);
});
