// Run: node --test scripts/
import test from 'node:test';
import assert from 'node:assert/strict';
import { dedupe, hiring, hostOf, inRupees, keepClosed, outbound, parseCtftime, parseDevpost, parseHackClub, parseHackerEarth, parseMlh, parseUnstop, takesSignups, unstopArt, unstopDetails, unstopPrize, website } from './sync-events.mjs';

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

test('links go straight to the sign-up form or the organiser', () => {
  const rec = c => unstopDetails({ data: { competition: c } }, '7');
  assert.deepEqual(rec({ web_url: 'hack.in', organisation: { name: 'Acme', organisation_type: '1' } }), { host: 'company', site: 'https://hack.in/', apply: 'https://unstop.com/competitions/7/register' });
  assert.equal(rec({ regn_url: 'https://acme.dev/join' }).apply, 'https://acme.dev/join');
  assert.deepEqual(['chat.whatsapp.com/abc', 'https://chat.whatsapp.com/abc-Join group', 'javascript:alert(1)', 'https://unstop.com/x', 'soon', null].map(website), ['', '', '', '', '', '']);
  assert.equal(outbound(`<a class="x" href="https://ad.dev">ad</a><a class="has-text-grey-light"\n  href="https://m.com/e?a=1&amp;b=2" target="_blank">`), 'https://m.com/e?a=1&b=2');
  assert.equal(outbound(`<iframe title="embedded event's website"\n sandbox="allow-forms"\n src="https://java.hr/en">`), 'https://java.hr/en');
  assert.equal(outbound('<p>nothing</p>'), '');
});

test('organiser site comes first only when it takes sign-ups itself', () => {
  assert.deepEqual(['<h1>DSA-WAR</h1> Register', '<h1>DSA War</h1> <a href="https://unstop.com/o/x">Register</a>', 'Our college. Admission registration open', 'DSA War, 5 Feb', ''].map(t => takesSignups(t, 'DSA War 2.0: Coding Hackathon')), [true, false, false, false, false]);
});

test('host, PPI/PPO and prize in rupees', () => {
  assert.deepEqual([['IIT, Delhi', 4], ['Army Institute of technology', 1], ['Honda India Private Ltd', 1], ['Code Community', 1], ['BuildX', 4], ['Amazon'], ['nill']].map(a => hostOf(...a)), ['college', 'college', 'company', '', '', 'company', '']);
  assert.equal(hiring([{ pre_placement_internship: 1 }, { pre_placement_opportunity: 1 }]), 'PPI, PPO');
  assert.equal(hiring(undefined), '');
  assert.deepEqual(['₹1,50,000', '$1,000', '$CAD 1,000', '€500', '', undefined].map(inRupees), [150000, 90000, 65000, 52500, 0, 0]);
});

test('new sources: dates, place and link', () => {
  const pick = ([e]) => [e.start, e.end, e.city, e.region, e.url];
  assert.deepEqual(pick(parseMlh([{ id: 1, slug: 'h', name: 'H', startsAt: '2027-01-09T13:00:00Z', endsAt: '2027-01-10T21:00:00Z', formatType: 'physical', location: 'Chennai, Tamil Nadu', websiteUrl: null, venueAddress: { city: 'Chennai', country: 'IN' } }])), ['2027-01-09', '2027-01-10', 'Chennai', 'in', 'https://www.mlh.com/events/h']);
  assert.deepEqual(pick(parseHackClub([{ id: 'a', name: 'H', website: 'https://h.org', start: '2027-01-29T23:00:00Z', end: '2027-02-01T22:00:00Z', virtual: true }])), ['2027-01-29', '2027-02-01', 'Online', 'online', 'https://h.org/']);
  assert.deepEqual(pick(parseCtftime([{ id: 1, title: 'C', url: '', ctftime_url: 'https://ctftime.org/event/1/', format: 'Jeopardy', onsite: false, start: '2027-01-02T18:00:00+00:00', finish: '2027-01-03T18:00:00+00:00' }])), ['2027-01-02', '2027-01-03', 'Online', 'online', 'https://ctftime.org/event/1/']);
  assert.deepEqual(pick(parseHackerEarth([{ title: 'F', url: 'https://www.hackerearth.com/challenges/hackathon/f/', start_tz: '2026-12-16 18:00:00+05:30', end_tz: '2027-02-14 23:00:00+05:30' }, { title: 'Quiz', url: 'https://www.hackerearth.com/challenges/competitive/q/', start_tz: '2027-01-01', end_tz: '2027-01-02' }])), ['2026-12-16', '2027-02-14', 'Online', 'online', 'https://www.hackerearth.com/challenges/hackathon/f/']);
});

test('the same event on two sites is listed once, versions on one site stay', () => {
  const e = (name, source, start = '2027-02-20') => ({ name, source, start, end: start });
  const out = dedupe([e('DotSlash 10.0 – Beyond the Binary', 'Unstop'), e('DotSlash 10.0', 'MLH', '2027-02-19'), e('Craft N Code (Bihar)', 'Unstop'), e('Craft N Code (Punjab)', 'Unstop'), e('Hack', 'Devpost'), e('Hack Canada', 'MLH'), e('DotSlash 10.0', 'MLH', '2027-08-01')], []);
  assert.deepEqual(out.map(x => x.name), ['Craft N Code (Bihar)', 'Craft N Code (Punjab)', 'DotSlash 10.0 – Beyond the Binary', 'Hack', 'Hack Canada', 'DotSlash 10.0']);
});
