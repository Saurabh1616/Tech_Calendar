/* Date rules, kept apart from the page so scripts/dates.test.mjs can check them. Dates are 'YYYY-MM-DD' strings. */
const YEAR = 2027;
const LONG = 7;
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const D = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate()+n); return ymd(d); };
const TODAY = ymd(new Date());
const mStart = m => `${YEAR}-${pad(m+1)}-01`;
const mEnd = m => `${YEAR}-${pad(m+1)}-${pad(new Date(YEAR, m+1, 0).getDate())}`;
const days = e => Math.round((D(e.end) - D(e.start)) / 864e5) + 1;
// Month-long submission windows would fill every week, so the calendar shows them on their last day.
const isLong = e => days(e) > LONG;
const from = e => isLong(e) ? e.end : e.start;
const inMonth = (e, m) => from(e) <= mEnd(m) && e.end >= mStart(m);
const onDay = (e, k) => from(e) <= k && e.end >= k;
// The closest later month with an event, else the closest earlier one, else -1. Events that began last year count as January.
function nearestMonth(list, m) {
  const at = list.filter(e => e.end >= mStart(0) && from(e) <= mEnd(11)).map(e => from(e) < mStart(0) ? mStart(0) : from(e)).sort();
  const k = at.find(x => x > mEnd(m)) || at.findLast(x => x < mStart(m));
  return k ? D(k).getMonth() : -1;
}
const left = (s, today = TODAY) => Math.round((D(s) - D(today)) / 864e5);
const until = (s, today = TODAY) => { const n = left(s, today); return n > 1 ? `in ${n} days` : n === 1 ? 'tomorrow' : n === 0 ? 'today' : ''; };
// Live: under way now. Open: you can still register. Upcoming: starts later.
function statusOf(e, today = TODAY) {
  if (e.end < today) return 'over';
  if (e.source === 'Unstop' && e.closes >= today) return 'open';
  return e.start <= today ? 'live' : 'soon';
}
// The one line that matters for an event right now, and the date it hangs on.
function countdown(e, today = TODAY) {
  if (e.end < today) return { text: 'Ended', at: '' };
  if (e.closes >= today) return e.source === 'Devpost' || e.source === 'HackerEarth'
    ? e.start > today ? { text: `Opens ${until(e.start, today)}`, at: e.closes } : { text: `Submissions close ${until(e.closes, today)}`, at: e.closes }
    : { text: `Registration closes ${until(e.closes, today)}`, at: e.closes };
  if (e.closes && e.start > today) return { text: 'Registration closed', at: '' };
  return e.start >= today ? { text: `Starts ${until(e.start, today)}`, at: e.start } : { text: 'On now', at: e.end };
}
