// Run: node --test scripts/
import test from 'node:test';
import assert from 'node:assert/strict';
import { keepClosed, parseDevpost, parseUnstop, unstopArt, unstopPrize } from './sync-events.mjs';

test('unstop prizes: sums ranks, trusts a total row, skips mixed currencies', () => {
  const inr = (rank, cash) => ({ rank, cash, currencyCode: 'INR' });
  assert.equal(unstopPrize([inr('1st', 100000), inr('2nd', 50000)]), '₹1,50,000');
  assert.equal(unstopPrize([inr('Total Cash Prize Pool', 30000), inr('1st', 20000)]), '₹30,000');
  assert.equal(unstopPrize([inr('1st', 100), { rank: '2nd', cash: 5, currencyCode: 'USD' }]), '');
  assert.equal(unstopPrize(undefined), '');
});

test('card details are carried through, and left out when missing', () => {
  const [u] = parseUnstop([{ id: 1, title: 'Hack', end_date: '2027-02-10T00:00', logoUrl2: 'https://x.y/a.png', registerCount: 12, regnRequirements: { end_regn_dt: '2027-02-01T00:00' } }]);
  assert.deepEqual([u.img, u.regs, u.closes, 'prize' in u], ['https://x.y/a.png', 12, '2027-02-01', false]);
  const [d] = parseDevpost([{ id: 2, title: 'Dev', url: 'https://d.devpost.com', submission_period_dates: 'Jan 1 - 5, 2027', thumbnail_url: '//c.net/a.png', prize_amount: '$<span>0</span>' }]);
  assert.deepEqual([d.img, d.closes, 'prize' in d], ['https://c.net/a.png', '2027-01-05', false]);
});

test('poster: read from the event record, https only, empty when absent', () => {
  const rec = u => ({ data: { competition: { banner_mobile: { image_url: u } } } });
  assert.equal(unstopArt(rec('https://x.y/p.png')), 'https://x.y/p.png');
  assert.equal(unstopArt(rec('javascript:alert(1)')), '');
  assert.equal(unstopArt({}), '');
});

test('closed Unstop events stay until they are over', () => {
  const e = (id, closes, end, source = 'Unstop') => ({ id, closes, end, source });
  const prev = [e('listed', '2027-01-01', '2027-02-06'), e('closed', '2027-01-09', '2027-02-06'), e('closes-today', '2027-01-10', '2027-02-06'), e('ends-today', '2027-01-01', '2027-01-10'), e('over', '2027-01-01', '2027-01-09'), e('withdrawn', '2027-01-20', '2027-02-06'), e('other', '2027-01-01', '2027-02-06', 'Devpost')];
  assert.deepEqual(keepClosed(prev, [prev[0]], '2027-01-10').map(x => x.id), ['closed', 'closes-today', 'ends-today']);
});
