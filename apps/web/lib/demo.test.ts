import assert from 'node:assert/strict';
import test from 'node:test';
import { DEMO_PEOPLE as API_PEOPLE } from '../../api/src/demo.ts';
import { DEMO_PEOPLE, isSeededPerson, SEEDED_EMAILS } from './demo.ts';

test('the seeded email list matches every person the API seeds', () => {
  assert.deepEqual([...SEEDED_EMAILS].sort(), API_PEOPLE.map((p) => p.email).sort());
});

test('isSeededPerson tells the sample people from someone with their own account', () => {
  for (const p of DEMO_PEOPLE) assert.equal(isSeededPerson(p.email), true);
  assert.equal(isSeededPerson('sam@northwind.example'), true);
  assert.equal(isSeededPerson(' Maya@Northwind.example '), true);
  assert.equal(isSeededPerson('hemel@example.com'), false);
  assert.equal(isSeededPerson('maya@northwind.example.evil'), false);
  assert.equal(isSeededPerson(''), false);
  assert.equal(isSeededPerson(undefined), false);
});
