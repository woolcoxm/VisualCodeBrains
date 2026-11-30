import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decisionsAfter, keepPlan, progressOf, readPlan, stepInHand, withStepInHand } from '../src/contract/plan';

const STEPS = ['Create the file', 'Print one line', 'Make it repeat'];

test('a plan is read out of the block, keeping only steps that are words', () => {
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 1 }), { steps: ['one', 'two'], done: 1, decisions: [] });
  assert.deepEqual(readPlan({ steps: ['only one'] }), { steps: ['only one'], done: 0, decisions: [] });
  assert.equal(readPlan({ steps: [] }), undefined, 'no steps is no plan');
  assert.equal(readPlan({ steps: Array.from({ length: 81 }, (_, index) => `step ${index}`) }), undefined, 'too many to be the steps of one project');
  assert.equal(readPlan({ steps: Array.from({ length: 80 }, (_, index) => `step ${index}`) })?.steps.length, 80, 'a long project can have eighty steps');
  assert.equal(readPlan(undefined), undefined);
  assert.equal(readPlan('steps'), undefined);
});

test('how many steps are done stays within the steps, and is a whole number', () => {
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 9 }), { steps: ['one', 'two'], done: 2, decisions: [] });
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: -3 }), { steps: ['one', 'two'], done: 0, decisions: [] });
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 1.7 }), { steps: ['one', 'two'], done: 1, decisions: [] });
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 'one' }), { steps: ['one', 'two'], done: 0, decisions: [] });
});

test('the step in hand is the first one not finished, and how far that is gets said in a few words', () => {
  const plan = { steps: STEPS, done: 1 };
  assert.equal(stepInHand(plan), 'Print one line');
  assert.equal(stepInHand({ steps: STEPS, done: 3 }), undefined);
  assert.equal(progressOf(plan), 'Step 2 of 3');
  assert.equal(progressOf({ steps: STEPS, done: 0 }), 'Step 1 of 3');
  assert.equal(progressOf({ steps: STEPS, done: 3 }), 'Finished: all 3 steps done');
});

test('a reply that brings no plan leaves the steps as they were', () => {
  const plan = { steps: STEPS, done: 2 };
  assert.equal(keepPlan(plan, undefined), plan);
  assert.deepEqual(keepPlan(plan, { steps: ['other'], done: 0 }), { steps: ['other'], done: 0 });
});

test('the step in hand is also read from the step a reply announces, going forward only and never past the last', () => {
  const plan = { steps: STEPS, done: 0 };
  assert.deepEqual(withStepInHand(plan, 'All good.\n\n## Step 2: Print one line'), { steps: STEPS, done: 1 });
  assert.deepEqual(withStepInHand(plan, '**Step 3: Make it repeat**'), { steps: STEPS, done: 2 });
  assert.equal(withStepInHand(plan, 'Go on.'), plan, 'nothing announced changes nothing');
  assert.equal(withStepInHand(plan, '## Step 1: Create the file'), plan, 'it never goes back');
  assert.deepEqual(withStepInHand(plan, '## Step 9: Far ahead'), { steps: STEPS, done: 3 }, 'and never past the last step');
  const spoken = { steps: STEPS, done: 2 };
  assert.equal(withStepInHand(spoken, 'Go back to step 1 and look again'), spoken, 'a step spoken of in a sentence is not a step announced');
  assert.equal(withStepInHand(undefined, '## Step 2'), undefined);
});

test('a decision that restates an earlier one takes its place, so that the list stays short and a newer value wins', () => {
  const earlier = [
    'Graphics will use the built-in Windows window API for graphics because no game library is installed',
    'The window is titled DOOM Clone',
    'The window size is 640 by 480',
    'The background color is black',
    'The ceiling is dark gray and the floor is lighter gray',
  ];
  // Said again in other words, said again word for word, and said with newer numbers.
  assert.deepEqual(decisionsAfter(earlier, [
    'Graphics use the built-in Windows API',
    'Window titled DOOM Clone',
    'The window size is 800 by 600',
    'Background black',
    'Ceiling dark gray, floor lighter gray',
    'The walls are medium gray',
  ]), [
    'Graphics use the built-in Windows API',
    'Window titled DOOM Clone',
    'The window size is 800 by 600',
    'Background black',
    'Ceiling dark gray, floor lighter gray',
    'The walls are medium gray',
  ]);
  // Things that merely share a word are not the same decision.
  assert.equal(decisionsAfter(['Add a crosshair in the middle'], ['Add enemies in the middle of the map']).length, 2);
  assert.equal(decisionsAfter(['The walls are medium gray'], ['The ceiling is dark gray, the floor is lighter gray']).length, 2);
  // When the list is full, the newest are the ones kept.
  const letter = (index: number): string => String.fromCharCode(97 + (index % 26)) + String.fromCharCode(97 + Math.floor(index / 26)) + 'x';
  const many = Array.from({ length: 45 }, (_, index) => `The door marked ${letter(index)} is the way out`);
  const kept = decisionsAfter([], many);
  assert.equal(kept.length, 40);
  assert.equal(kept[0], 'The door marked fax is the way out', 'the first five give way');
  assert.equal(kept.at(-1), 'The door marked sbx is the way out');
  // A list that was saved with the same thing said twice comes back with it once.
  assert.deepEqual(decisionsAfter([], ['Walls medium gray', 'Background black', 'Walls are medium gray']), ['Walls are medium gray', 'Background black']);
  // Said again beside an entry that says more: the fuller one stays where it is.
  assert.deepEqual(decisionsAfter(['Ceiling black, floor lighter gray, walls medium gray', 'Walls medium gray'], ['Walls medium gray']),
    ['Ceiling black, floor lighter gray, walls medium gray', 'Walls medium gray']);
});

test('what the learner asked for is kept from plan to plan, each thing once and with its newest value', () => {
  const before = { steps: STEPS, done: 1, decisions: ['The window size is 640 by 480', 'The walls are red'] };
  assert.deepEqual(keepPlan(before, { steps: STEPS, done: 2, decisions: ['The window size is 800 by 600'] }),
    { steps: STEPS, done: 2, decisions: ['The window size is 800 by 600', 'The walls are red'] });
  const next = { steps: STEPS, done: 2, decisions: ['Window size 800 by 600', 'Walls red'] };
  assert.deepEqual(keepPlan(before, next), { steps: STEPS, done: 2, decisions: ['Window size 800 by 600', 'Walls red'] });
});
