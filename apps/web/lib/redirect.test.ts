import assert from 'node:assert/strict';
import { test } from 'node:test';
import { safeNext } from './redirect.ts';

test('safeNext keeps in-app paths and refuses everything else', () => {
  assert.equal(safeNext('/app/team'), '/app/team');
  assert.equal(safeNext(null), '/app');
  assert.equal(safeNext('https://evil.example'), '/app');
  assert.equal(safeNext('//evil.example/path'), '/app');
  assert.equal(safeNext('/\\evil.example'), '/app');
  assert.equal(safeNext('/sign-in?next=/app'), '/app');
});
