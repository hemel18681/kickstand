import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEMO_PASSWORD as API_DEMO_PASSWORD, DEMO_PEOPLE as API_PEOPLE, DEMO_SIGN_IN } from '../../api/src/demo.ts';
import { shouldRetry, toApiError, ApiError } from './api.ts';
import { DEMO_PASSWORD, DEMO_PEOPLE } from './demo.ts';
import { cents, describeActivity, deviceLabel, expiresLabel, placeLabel, plural, sortMembers } from './format.ts';
import type { Member } from './types.ts';

test('plural says "1 person" and "2 people", never "1 people"', () => {
  assert.equal(plural(1, 'person', 'people'), '1 person');
  assert.equal(plural(2, 'person', 'people'), '2 people');
  assert.equal(plural(0, 'invitation'), '0 invitations');
  assert.equal(plural(1, 'invitation'), '1 invitation');
});

test('cents turns cents into dollars, keeping the sign', () => {
  assert.equal(cents(1900), '$19.00');
  assert.equal(cents(-650), '-$6.50');
  assert.equal(cents(0), '$0.00');
  assert.equal(cents(123456), '$1,234.56');
});

test('deviceLabel names the browser and system in plain words', () => {
  const chromeWin = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  const edge = chromeWin + ' Edg/131.0';
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
  assert.equal(deviceLabel(chromeWin), 'Chrome on Windows');
  assert.equal(deviceLabel(edge), 'Edge on Windows');
  assert.equal(deviceLabel(iphone), 'Safari on iOS');
  assert.equal(deviceLabel('curl/8.5.0'), 'A script');
  assert.equal(deviceLabel(null), 'Unknown device');
});

test('expiresLabel counts down in days, then hours', () => {
  const now = new Date('2026-01-10T12:00:00Z');
  assert.equal(expiresLabel('2026-01-13T13:00:00Z', now), 'Expires in 3 days');
  assert.equal(expiresLabel('2026-01-11T13:00:00Z', now), 'Expires tomorrow');
  assert.equal(expiresLabel('2026-01-10T15:30:00Z', now), 'Expires in 3 hours');
  assert.equal(expiresLabel('2026-01-17T11:59:00Z', now), 'Expires in 7 days');
  assert.equal(expiresLabel('2026-01-10T12:10:00Z', now), 'Expires in 1 hour');
  assert.equal(expiresLabel('2026-01-10T11:00:00Z', now), 'Expired');
});

test('sortMembers keeps join order, so a row stays put when its role changes', () => {
  const m = (name: string, role: Member['role'], joinedAt: string) => ({ userId: name, name, email: `${name}@x.example`, role, joinedAt }) as Member;
  const before = [
    m('Bob', 'owner', '2026-01-01T00:00:00Z'),
    m('Zed', 'member', '2026-01-03T00:00:00Z'),
    m('Ann', 'admin', '2026-01-05T00:00:00Z'),
    m('Cat', 'member', '2026-01-05T00:00:00Z'),
  ];
  assert.deepEqual(sortMembers(before).map((x) => x.name), ['Bob', 'Zed', 'Ann', 'Cat']);
  const after = before.map((x) => (x.name === 'Zed' ? { ...x, role: 'admin' as const } : x));
  assert.deepEqual(sortMembers(after).map((x) => x.name), ['Bob', 'Zed', 'Ann', 'Cat']);
});

test('busy servers and dropped connections get a friendly message and one retry', () => {
  assert.equal(toApiError(429, { message: 'ThrottlerException: Too Many Requests' }, '12').message, 'Too many tries. Try again in 12 seconds.');
  assert.equal(toApiError(500, { message: 'TypeError: x is undefined' }).message, 'Something went wrong on our side. Try again in a moment.');
  assert.equal(shouldRetry(new ApiError(0, 'offline', {})), true);
  assert.equal(shouldRetry(new ApiError(503, 'down', {})), true);
  assert.equal(shouldRetry(new ApiError(400, 'bad', {})), false);
});

test('new activity entries read as sentences', () => {
  const e = (action: string, target: string | null, metadata: Record<string, unknown> = {}) =>
    ({ id: '1', action, target, metadata, createdAt: '2026-01-01T00:00:00Z', actor: { id: 'u', name: 'Maya Chen', email: 'maya@x.example' } }) as never;
  for (const action of ['org.ownership_transferred', 'apikey.created', 'apikey.revoked', 'webhook.created', 'webhook.deleted', 'admin.org_suspended', 'admin.org_unsuspended']) {
    const text = describeActivity(e(action, 'something'));
    assert.ok(!text.includes(action), `${action} should be described in words, got "${text}"`);
  }
});

test('the demo sign-in list matches the people the API seeds', () => {
  assert.equal(DEMO_PASSWORD, API_DEMO_PASSWORD);
  const offered = DEMO_SIGN_IN.map((key) => API_PEOPLE.find((p) => p.key === key)!);
  assert.deepEqual(
    DEMO_PEOPLE.map((p) => ({ email: p.email, name: p.name, label: p.label })),
    offered.map((p) => ({ email: p.email, name: p.name, label: p.label })),
  );
});

test('placeLabel hides loopback addresses and the IPv4-in-IPv6 prefix', () => {
  assert.equal(placeLabel('::1'), 'This computer, ');
  assert.equal(placeLabel('::ffff:127.0.0.1'), 'This computer, ');
  assert.equal(placeLabel('::ffff:203.0.113.7'), '203.0.113.7, ');
  assert.equal(placeLabel(null), '');
});
