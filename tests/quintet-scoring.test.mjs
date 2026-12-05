// Run with: node --test tests/quintet-scoring.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseScore, options, totals, CATS } from '../src/quintet-scoring.js';

test('upper boxes count matching dice', () => {
  assert.equal(baseScore('threes', [3, 3, 1, 3, 6]), 9);
  assert.equal(baseScore('sixes', [1, 2, 3, 4, 5]), 0);
});

test('of-a-kind boxes total all dice', () => {
  assert.equal(baseScore('three', [4, 4, 4, 2, 1]), 15);
  assert.equal(baseScore('three', [4, 4, 3, 2, 1]), 0);
  assert.equal(baseScore('four', [6, 6, 6, 6, 2]), 26);
  assert.equal(baseScore('four', [6, 6, 6, 5, 2]), 0);
  assert.equal(baseScore('four', [2, 2, 2, 2, 2]), 10);
});

test('full house needs three and a pair', () => {
  assert.equal(baseScore('house', [2, 5, 2, 5, 5]), 25);
  assert.equal(baseScore('house', [2, 2, 2, 2, 5]), 0);
  assert.equal(baseScore('house', [3, 3, 3, 3, 3]), 0);
});

test('straights', () => {
  assert.equal(baseScore('small', [1, 2, 3, 4, 6]), 30);
  assert.equal(baseScore('small', [3, 4, 5, 6, 3]), 30);
  assert.equal(baseScore('small', [1, 2, 3, 5, 6]), 0);
  assert.equal(baseScore('large', [2, 3, 4, 5, 6]), 40);
  assert.equal(baseScore('large', [1, 2, 3, 4, 6]), 0);
  assert.equal(baseScore('small', [1, 2, 3, 4, 5]), 30);
});

test('quintet and chance', () => {
  assert.equal(baseScore('quintet', [4, 4, 4, 4, 4]), 50);
  assert.equal(baseScore('quintet', [4, 4, 4, 4, 1]), 0);
  assert.equal(baseScore('chance', [1, 2, 3, 4, 6]), 16);
});

test('first quintet is an ordinary hand', () => {
  const o = options([5, 5, 5, 5, 5], {});
  assert.equal(o.joker, false);
  assert.equal(o.cells.quintet.score, 50);
  assert.equal(o.cells.house.score, 0);
  assert.ok(Object.values(o.cells).every((c) => c.allowed));
});

test('joker: matching upper box is forced when open', () => {
  const o = options([5, 5, 5, 5, 5], { quintet: 50 });
  assert.equal(o.joker, true);
  assert.equal(o.bonus, true);
  assert.equal(o.cells.fives.allowed, true);
  assert.equal(o.cells.fives.score, 25);
  assert.equal(o.cells.house.allowed, false);
  assert.equal(o.cells.ones.allowed, false);
});

test('joker: lower boxes at full value once the upper box is used', () => {
  const o = options([5, 5, 5, 5, 5], { quintet: 50, fives: 15 });
  assert.equal(o.cells.house.score, 25);
  assert.equal(o.cells.small.score, 30);
  assert.equal(o.cells.large.score, 40);
  assert.equal(o.cells.three.score, 25);
  assert.equal(o.cells.house.allowed, true);
  assert.equal(o.cells.ones.allowed, false);
});

test('joker: no bonus when the quintet box was zeroed', () => {
  const o = options([2, 2, 2, 2, 2], { quintet: 0 });
  assert.equal(o.joker, true);
  assert.equal(o.bonus, false);
});

test('joker: only upper boxes left score zero', () => {
  const scores = { quintet: 50, fives: 15, three: 1, four: 1, house: 1, small: 1, large: 1, chance: 1 };
  const o = options([5, 5, 5, 5, 5], scores);
  assert.equal(o.cells.ones.allowed, true);
  assert.equal(o.cells.ones.score, 0);
});

test('totals: upper bonus at 63, extra quintets at 100 each', () => {
  const scores = { ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18, quintet: 50, chance: 20 };
  assert.deepEqual(totals(scores, 2), { upper: 63, upperBonus: 35, upperDone: true, lower: 70, quintetBonus: 200, total: 368 });
  assert.equal(totals({ ones: 2, sixes: 30 }, 0).upperBonus, 0);
});

test('thirteen boxes', () => assert.equal(CATS.length, 13));
