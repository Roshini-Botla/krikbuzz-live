import test from 'node:test';
import assert from 'node:assert/strict';
import { points, addBall } from '../src/score.js';

test('prediction points', () => {
  assert.equal(points('0-5', 5), 10);
  assert.equal(points('0-5', 6), 3);
  assert.equal(points('0-5', 11), 0);
});
test('a wide adds a run but not a legal ball', () => {
  assert.deepEqual(addBall({ runs: 0, wickets: 0, legal: 0 }, { runs: 1, wide: true }), { runs: 1, wickets: 0, legal: 0 });
});
