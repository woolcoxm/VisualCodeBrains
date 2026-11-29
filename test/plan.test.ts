import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepPlan, progressOf, readPlan, stepInHand, withStepInHand } from '../src/contract/plan';

const STEPS = ['Create the file', 'Print one line', 'Make it repeat'];

test('a plan is read out of the block, keeping only steps that are words', () => {
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 1 }), { steps: ['one', 'two'], done: 1 });
  assert.deepEqual(readPlan({ steps: ['only one'] }), { steps: ['only one'], done: 0 });
  assert.equal(readPlan({ steps: [] }), undefined, 'no steps is no plan');
  assert.equal(readPlan({ steps: Array.from({ length: 41 }, (_, index) => `step ${index}`) }), undefined, 'too many to be steps of one project');
  assert.equal(readPlan(undefined), undefined);
  assert.equal(readPlan('steps'), undefined);
});

test('how many steps are done stays within the steps, and is a whole number', () => {
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 9 }), { steps: ['one', 'two'], done: 2 });
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: -3 }), { steps: ['one', 'two'], done: 0 });
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 1.7 }), { steps: ['one', 'two'], done: 1 });
  assert.deepEqual(readPlan({ steps: ['one', 'two'], done: 'one' }), { steps: ['one', 'two'], done: 0 });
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
