import assert from 'node:assert/strict';
import test from 'node:test';
import { isRefreshPull, REFRESH_PULL_THRESHOLD } from '../lib/pullToRefresh';

test('pull to refresh requires a deliberate downward release', () => {
  assert.equal(isRefreshPull(0, 7), false);
  assert.equal(isRefreshPull(0, -95), false);
  assert.equal(isRefreshPull(84, 85, REFRESH_PULL_THRESHOLD), false);
  assert.equal(isRefreshPull(9, 79, REFRESH_PULL_THRESHOLD), false);
  assert.equal(isRefreshPull(12, 80, REFRESH_PULL_THRESHOLD), true);
  assert.equal(isRefreshPull(-12, 110, REFRESH_PULL_THRESHOLD), true);
});
