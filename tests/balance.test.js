import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closing } from '../server/balance.js';

const r = (direction, amount, balance) => ({ direction, amount, balance });
test('the closing balance of a day is found whichever way round its rows come', () => {
  const day = [r('out', 100, 900), r('out', 300, 600), r('in', 500, 1100)];
  for (const [a, b, c] of [[0, 1, 2], [2, 1, 0], [1, 2, 0], [1, 0, 2]]) assert.equal(closing([day[a], day[b], day[c]]), 1100);
  assert.equal(closing([r('out', 100, 900)]), 900);
  // Two rows that do not follow each other: the later clock wins.
  assert.equal(closing([r('out', 100, 700), r('out', 50, 200)]), 700);
});
