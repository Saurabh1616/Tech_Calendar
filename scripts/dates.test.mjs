// Run: node --test scripts/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// dates.js is a plain page script, so load it the way a page would.
const src = readFileSync(new URL('../assets/dates.js', import.meta.url), 'utf8');
const { statusOf, countdown, nearestMonth, inMonth } = new Function(src + '; return { statusOf, countdown, nearestMonth, inMonth };')();
const ev = (start, end = start, more = {}) => ({ start, end, ...more });

test('status: before, on and after an event', () => {
  const u = ev('2027-02-06', '2027-02-06', { source: 'Unstop', closes: '2027-01-31' });
  assert.deepEqual(['2027-01-31', '2027-02-01', '2027-02-06', '2027-02-07'].map(d => statusOf(u, d)), ['open', 'soon', 'live', 'over']);
  assert.deepEqual(['2027-01-31', '2027-02-01', '2027-02-06', '2027-02-07'].map(d => countdown(u, d).text), ['Registration closes today', 'Registration closed', 'Starts today', 'Ended']);
  const c = ev('2027-02-06', '2027-02-08');
  assert.deepEqual(['2027-02-05', '2027-02-06', '2027-02-08', '2027-02-09'].map(d => statusOf(c, d)), ['soon', 'live', 'live', 'over']);
});

test('nearest month: later first, then earlier, and never last year', () => {
  const newYear = ev('2026-12-27', '2027-01-02');
  assert.equal(nearestMonth([newYear], 1), 0);
  assert.equal(inMonth(newYear, 0), true);
  // A long window sits on its last day, so April beats the one that started first.
  assert.equal(nearestMonth([ev('2026-11-01', '2027-06-10'), ev('2027-04-03')], 2), 3);
  assert.equal(nearestMonth([ev('2027-01-05'), ev('2027-03-05')], 5), 2);
  assert.equal(nearestMonth([ev('2026-12-01', '2026-12-05')], 0), -1);
});
