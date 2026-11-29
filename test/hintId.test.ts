import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hintIdFrom } from '../src/display/noteContext';

test("the id is read from a bare string (a hover link), a note's context value, or a note", () => {
  assert.equal(hintIdFrom('loop-stops-early'), 'loop-stops-early');
  assert.equal(hintIdFrom({ contextValue: 'brain-hint:loop-stops-early' }), 'loop-stops-early');
  assert.equal(hintIdFrom({ hintId: 'loop-stops-early' }), 'loop-stops-early');
});

test('anything else is no id, so that the learner is asked instead', () => {
  assert.equal(hintIdFrom(undefined), undefined);
  assert.equal(hintIdFrom({ uri: 'file:///x' }), undefined);
  assert.equal(hintIdFrom(['loop-stops-early']), undefined);
});
