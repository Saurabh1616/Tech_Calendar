/* Tech Calendar 2027 — plain JavaScript, no build step. Data lives in data/events.json. */
(() => {
'use strict';

const YEAR = 2027;
const MN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const TYPES = { hackathon:['Hackathon','hk'], conference:['Conference','cf'], expo:['Expo','ex'], community:['Community','cm'] };
const TOPICS = { ai:'AI', security:'Security', cloud:'Cloud', web:'Web', data:'Data', hardware:'Hardware', gaming:'Gaming', startup:'Startups', research:'Research', opensource:'Open source', telecom:'Telecom', fintech:'Fintech', enterprise:'Enterprise', social:'Social good', health:'Health', policy:'Policy', testing:'Testing', energy:'Energy' };
const REGIONS = { all:'All', in:'India', intl:'International', online:'Online' };
const MAX_LANES = 6;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const D = s => { const [y,m,d] = s.split('-').map(Number); return new Date(y, m-1, d); };
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate()+n); return ymd(d); };
const TODAY = ymd(new Date());
const mStart = m => `${YEAR}-${pad(m+1)}-01`;
const mEnd = m => `${YEAR}-${pad(m+1)}-${pad(new Date(YEAR, m+1, 0).getDate())}`;
const inMonth = (e, m) => e.start <= mEnd(m) && e.end >= mStart(m);
const days = e => Math.round((D(e.end) - D(e.start)) / 864e5) + 1;
const fmt = e => {
  const a = D(e.start), b = D(e.end), M = x => MN[x.getMonth()].slice(0,3);
  if (e.start === e.end) return `${a.getDate()} ${M(a)}`;
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${M(a)}` : `${a.getDate()} ${M(a)} – ${b.getDate()} ${M(b)}`;
};
const until = s => { const n = Math.round((D(s) - D(TODAY)) / 864e5); return n > 1 ? `in ${n} days` : n === 1 ? 'tomorrow' : n === 0 ? 'today' : ''; };
const place = e => e.region === 'online' ? 'Online' : e.region === 'in' || !e.country || e.country === e.city ? e.city : `${e.city}, ${e.country}`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('tc27.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tc27.' + k, JSON.stringify(v)); } catch {} }
};

/* ---------- state ---------- */
let EV = [], TBA = [], UPDATED = '', AUTO_N = 0, AUTO_AT = '';
const st = {
  m: 0,
  v: store.get('v', innerWidth < 720 ? 'agenda' : 'month'),
  q: '',
  region: store.get('region', 'all'),
  city: store.get('city', ''),
  types: new Set(store.get('types', Object.keys(TYPES))),
  topics: new Set(store.get('topics', [])),
  starOnly: false,
  auto: store.get('auto', true),
  stars: new Set(store.get('stars', [])),
};
const save = () => { store.set('v', st.v); store.set('region', st.region); store.set('city', st.city); store.set('types', [...st.types]); store.set('topics', [...st.topics]); store.set('stars', [...st.stars]); store.set('auto', st.auto); };

const text = e => (e.name + ' ' + e.city + ' ' + e.country + ' ' + e.note + ' ' + (TYPES[e.type]?.[0] || '') + ' ' + e.tags.map(t => TOPICS[t] || t).join(' ')).toLowerCase();
const match = e =>
  (st.auto || e.status !== 'auto') &&
  st.types.has(e.type) &&
  (st.region === 'all' || e.region === st.region) &&
  (!st.city || e.city === st.city) &&
  (!st.topics.size || e.tags.some(t => st.topics.has(t))) &&
  (!st.starOnly || st.stars.has(e.id)) &&
  (!st.q || text(e).includes(st.q));
const filtersOn = () => !st.auto || st.region !== 'all' || st.city || st.types.size < 4 || st.topics.size || st.q || st.starOnly;

/* ---------- header ---------- */
function renderYear() {
  const ind = MN.map((_, m) => EV.filter(e => match(e) && inMonth(e, m) && e.region === 'in').length);
  const wld = MN.map((_, m) => EV.filter(e => match(e) && inMonth(e, m) && e.region !== 'in').length);
  const mx = Math.max(4, ...ind, ...wld);
  const h = n => n ? Math.max(6, n / mx * 100) : 0;
  $('year').innerHTML = MN.map((m, i) => `<button type="button" class="ym${i === st.m ? ' on' : ''}" data-m="${i}" aria-label="${m}: ${ind[i]} in India, ${wld[i]} elsewhere" ${i === st.m ? 'aria-current="true"' : ''}><span class="bar"><i class="a" style="height:${h(ind[i])}%"></i><i class="b" style="height:${h(wld[i])}%"></i></span><span class="lab">${m.slice(0,3)}<em>${(ind[i] + wld[i]) || ''}</em></span></button>`).join('')
    + '';
  if (!$('keys')) $('year').insertAdjacentHTML('afterend', '<div class="keys" id="keys"><span><i style="background:var(--lime)"></i>India</span><span><i style="background:#9fd3c0"></i>International and online</span></div>');
}
function renderNext() {
  const n = EV.find(e => match(e) && e.end >= TODAY);
  const b = $('next');
  b.dataset.id = n ? n.id : '';
  b.innerHTML = n
    ? `<small>Next up ${esc(until(n.start) || '· happening now')}</small><b>${esc(n.name)}</b><span>${esc(fmt(n))} · ${esc(place(n))} · ${TYPES[n.type][0]}</span>`
    : '<small>Next up</small><b>Nothing matches</b><span>Try clearing the filters</span>';
  const all = EV.filter(match);
  const c = t => all.filter(e => e.type === t).length;
  const parts = [['hackathon','hackathon'],['conference','conference'],['expo','expo'],['community','community event']].map(([t, w]) => [c(t), w]).filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`);
  const list = parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts.at(-1) : parts[0] || 'no events';
  const nc = new Set(all.filter(e => e.region !== 'online' && e.country).map(e => e.country)).size;
  $('sub').textContent = `${list} with dates${nc ? ` across ${nc} ${nc === 1 ? 'country' : 'countries'}` : ''}${filtersOn() ? ' match your filters' : `, plus ${TBA.length} big events still waiting on dates`}.`;
}

/* ---------- filter bar ---------- */
function renderControls() {
  document.querySelectorAll('[data-r]').forEach(b => b.setAttribute('aria-pressed', b.dataset.r === st.region));
  document.querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.v));
  $('prev').disabled = st.v === 'year' || st.m === 0;
  $('nextm').disabled = st.v === 'year' || st.m === 11;
  const cities = [...new Set(EV.filter(e => st.region === 'all' || e.region === st.region).map(e => e.city))].sort((a, b) => a === 'Online' ? 1 : b === 'Online' ? -1 : a.localeCompare(b));
  if (st.city && !cities.includes(st.city)) st.city = '';
  $('city').innerHTML = '<option value="">All cities</option>' + cities.map(c => `<option${c === st.city ? ' selected' : ''}>${esc(c)}</option>`).join('');
  const counts = {};
  EV.forEach(e => e.tags.forEach(t => counts[t] = (counts[t] || 0) + 1));
  const top = Object.keys(counts).filter(t => TOPICS[t]).sort((a, b) => counts[b] - counts[a]).slice(0, 10);
  $('chips').innerHTML =
    Object.entries(TYPES).map(([k, [l, c]]) => `<button type="button" class="chip t ${c}" data-t="${k}" aria-pressed="${st.types.has(k)}"><span class="d"></span>${l}</button>`).join('')
    + '<span class="sep"></span>'
    + top.map(t => `<button type="button" class="chip" data-tp="${t}" aria-pressed="${st.topics.has(t)}">${TOPICS[t]}</button>`).join('')
    + `<span class="sep"></span><button type="button" class="chip" data-star aria-pressed="${st.starOnly}">★ Starred (${st.stars.size})</button>`
    + (AUTO_N ? `<button type="button" class="chip t" data-auto aria-pressed="${st.auto}" title="Events pulled automatically from Unstop, Devpost and dev.events">Auto-imported (${AUTO_N})</button>` : '')
    + (filtersOn() ? '<button type="button" class="clear" data-clear>Clear filters</button>' : '');
}

/* ---------- views ---------- */
const chipBtn = (e, cls, label) => `<button type="button" class="ev ${TYPES[e.type][1]} ${cls}${st.stars.has(e.id) ? ' star' : ''}${match(e) ? '' : ' dim'}" data-id="${e.id}" title="${esc(e.name)} · ${esc(place(e))} · ${esc(fmt(e))}">${label ? esc(e.name) : '&nbsp;'}</button>`;

function renderMonth(list) {
  const m = st.m, first = new Date(YEAR, m, 1).getDay(), nd = new Date(YEAR, m+1, 0).getDate();
  const lane = {}, ends = [];
  list.forEach(e => { let l = 0; while (ends[l] && ends[l] >= e.start) l++; ends[l] = e.end; lane[e.id] = l; });
  let h = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => `<div class="dow">${d}</div>`).join('');
  const cells = Math.ceil((first + nd) / 7) * 7;
  for (let i = 0; i < cells; i++) {
    const d = i - first + 1;
    if (d < 1 || d > nd) { h += '<div class="cell out"></div>'; continue; }
    const k = `${YEAR}-${pad(m+1)}-${pad(d)}`, dow = i % 7;
    const on = list.filter(e => e.start <= k && e.end >= k);
    const shown = on.filter(e => lane[e.id] < MAX_LANES), hidden = on.length - shown.length;
    const top = shown.length ? Math.max(...shown.map(e => lane[e.id])) : -1;
    let s = '';
    for (let l = 0; l <= top; l++) {
      const e = shown.find(x => lane[x.id] === l);
      if (!e) { s += '<div class="sp"></div>'; continue; }
      const st0 = e.start === k || d === 1, en = e.end === k || d === nd;
      s += chipBtn(e, (st0 ? 's ' : '') + (en ? 'e' : ''), st0 || dow === 0);
    }
    if (hidden) s += `<button type="button" class="more" data-day="${k}">+${hidden} more</button>`;
    h += `<div class="cell${dow === 0 || dow === 6 ? ' we' : ''}${k === TODAY ? ' today' : ''}" aria-label="${d} ${MN[m]}: ${on.length} events"><span class="n">${d}</span>${s}</div>`;
  }
  return `<div class="grid">${h}</div>`;
}

const tags = e => (e.status === 'auto' ? `<span class="tag">Auto · ${esc(e.source)}</span>` : '') + (e.status === 'unconfirmed' ? '<span class="tag w">Unconfirmed</span>' : '') + (e.status === 'start' ? '<span class="tag">Start date only</span>' : '');
const item = e => `<button type="button" class="it ${TYPES[e.type][1]}" data-id="${e.id}"><span class="k"></span><span><h3>${st.stars.has(e.id) ? '★ ' : ''}${esc(e.name)}</h3><span class="meta"><span>${esc(fmt(e))}${days(e) > 1 ? ` · ${days(e)} days` : ''}</span><span>${esc(place(e))}</span><span>${TYPES[e.type][0]}</span>${tags(e)}</span><p>${esc(e.note)}</p></span></button>`;

function renderAgenda(list) {
  const by = {};
  list.forEach(e => { const k = e.start < mStart(st.m) ? mStart(st.m) : e.start; (by[k] = by[k] || []).push(e); });
  return `<div class="ag">${Object.keys(by).sort().map(k => {
    const d = D(k);
    return `<div class="day" id="d-${k}"><div class="dt"><b>${d.getDate()}</b><span>${d.toLocaleDateString('en-IN', { weekday: 'short' })}${k >= TODAY && until(k) ? ' · ' + until(k) : ''}</span></div><div>${by[k].map(item).join('')}</div></div>`;
  }).join('')}</div>`;
}

const row = e => `<button type="button" class="row1 ${TYPES[e.type][1]}" data-id="${e.id}"><span class="w"><i></i>${esc(fmt(e))}</span><span class="nm">${st.stars.has(e.id) ? '★ ' : ''}${esc(e.name)}<small>${esc(place(e))}${e.status === 'unconfirmed' ? ' · unconfirmed' : e.status === 'auto' ? ' · auto-imported from ' + esc(e.source) : ''}</small></span><span class="ty">${TYPES[e.type][0]}</span></button>`;
function renderYearView() {
  let h = '';
  MN.forEach((mn, m) => {
    const list = EV.filter(e => match(e) && e.start >= mStart(m) && e.start <= mEnd(m));
    const tb = TBA.filter(t => t.month === m+1 && tbaMatch(t));
    if (!list.length && !tb.length) return;
    h += `<div class="ymh" id="y-${m}"><h3>${mn}</h3><span>${list.length} event${list.length === 1 ? '' : 's'}${tb.length ? ` · ${tb.length} awaiting dates` : ''}</span></div>` + list.map(row).join('')
      + tb.map(t => `<button type="button" class="row1 ${TYPES[t.type][1]}" data-tba="${t.id}"><span class="w"><i></i>Date TBA</span><span class="nm">${esc(t.name)}<small>${esc(t.region === 'in' ? t.city : t.city + ', ' + t.country)} · expected</small></span><span class="ty">${TYPES[t.type][0]}</span></button>`).join('');
  });
  return h || emptyMsg();
}
const emptyMsg = () => `<div class="empty"><p>No events match these filters.</p><button type="button" class="btn" data-clear>Clear filters</button></div>`;

const tbaMatch = t => st.types.has(t.type) && (st.region === 'all' || t.region === st.region) && (!st.city || t.city === st.city) && (!st.topics.size || t.tags.some(x => st.topics.has(x))) && !st.starOnly && (!st.q || (t.name + ' ' + t.city + ' ' + t.note).toLowerCase().includes(st.q));
function renderTba() {
  const box = $('tba');
  const list = st.v === 'year' ? [] : TBA.filter(t => t.month === st.m+1 && tbaMatch(t));
  box.hidden = !list.length;
  if (!list.length) return;
  box.innerHTML = `<h3>Expected in ${MN[st.m]}, dates not announced</h3><p class="s">These usually happen this month. They will move onto the calendar once the organiser publishes dates.</p><ul>${list.map(t => `<li><button type="button" class="${TYPES[t.type][1]}" data-tba="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.region === 'in' ? t.city : t.city + ', ' + t.country)} · ${TYPES[t.type][0]}</span></button></li>`).join('')}</ul>`;
}

function render() {
  if (!EV.length) return;
  renderControls();
  const all = EV.filter(e => inMonth(e, st.m)), list = all.filter(match);
  let body;
  if (st.v === 'year') {
    const n = EV.filter(match).length;
    $('mt').textContent = '2027 at a glance';
    $('mc').textContent = filtersOn() ? `${n} of ${EV.length} events match` : `${n} events`;
    body = renderYearView();
  } else {
    $('mt').textContent = `${MN[st.m]} ${YEAR}`;
    $('mc').textContent = list.length === all.length ? `${all.length} event${all.length === 1 ? '' : 's'}` : `${list.length} of ${all.length} events match`;
    if (!list.length) {
      const nx = EV.find(e => match(e) && e.start > mEnd(st.m)), pv = [...EV].reverse().find(e => match(e) && e.end < mStart(st.m));
      const j = nx || pv;
      body = `<div class="empty"><p>No ${all.length ? 'matching ' : ''}events with dates in ${MN[st.m]}.</p>${j ? `<button type="button" class="btn" data-go="${D(j.start).getMonth()}">Go to ${MN[D(j.start).getMonth()]} (${esc(j.name)})</button>` : filtersOn() ? '<button type="button" class="btn" data-clear>Clear filters</button>' : ''}</div>`;
    } else body = st.v === 'month' ? renderMonth(filtersOn() ? all : list) : renderAgenda(list);
  }
  $('view').innerHTML = body;
  renderTba(); renderYear(); renderNext(); save();
}

/* ---------- calendar export ---------- */
const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, '\\$&');
const fold = l => { let o = ''; while (l.length > 74) { o += l.slice(0, 74) + '\r\n '; l = l.slice(74); } return o + l; };
function ics(list) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = list.flatMap(e => ['BEGIN:VEVENT', `UID:${e.id}-2027@techcal`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${e.start.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(e.end, 1).replace(/-/g, '')}`, `SUMMARY:${icsEsc(e.name)}`, `LOCATION:${icsEsc(place(e))}`, `DESCRIPTION:${icsEsc(e.note + (e.url ? '\n' + e.url : ''))}`, ...(e.url ? [`URL:${e.url}`] : []), 'END:VEVENT']);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tech Calendar 2027//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Tech Calendar 2027', ...ev, 'END:VCALENDAR'].map(fold).join('\r\n');
}
function download(name, body) {
  try {
    const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`Downloaded ${name}`);
  } catch {
    navigator.clipboard?.writeText(body).then(() => toast('Copied. Save it as a .ics file and open it.'), () => toast('Download was blocked here.'));
  }
}
const gcal = e => 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.name) + '&dates=' + e.start.replace(/-/g, '') + '/' + addDays(e.end, 1).replace(/-/g, '') + '&location=' + encodeURIComponent(place(e)) + '&details=' + encodeURIComponent(e.note + (e.url ? '\n' + e.url : ''));
let tt; function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------- drawer ---------- */
let lastFocus = null;
function openDrawer(html, cls) {
  lastFocus = document.activeElement;
  const dr = $('dr'); dr.className = 'dr on ' + cls; dr.setAttribute('aria-hidden', 'false'); dr.innerHTML = html;
  $('scrim').classList.add('on'); dr.querySelector('.x').focus();
}
function openEvent(id) {
  const e = EV.find(x => x.id === id); if (!e) return;
  const near = EV.filter(x => x.id !== e.id && x.city === e.city && x.city !== 'Online' && x.start <= addDays(e.end, 3) && x.end >= addDays(e.start, -3));
  const status = until(e.start) || (e.end >= TODAY ? 'happening now' : 'past');
  openDrawer(`<div class="dh"><button class="x" type="button" data-close aria-label="Close">✕</button><small>${TYPES[e.type][0]} · ${esc(status)}</small><h3>${esc(e.name)}</h3></div>
  <div class="db"><dl>
   <div class="row"><dt>When</dt><dd>${esc(fmt(e))} ${YEAR}${days(e) > 1 ? ` · ${days(e)} days` : ''}${e.status === 'start' ? ' (start date only)' : ''}</dd></div>
   <div class="row"><dt>Where</dt><dd>${esc(e.region === 'online' ? 'Online' : e.country && e.country !== e.city ? e.city + ', ' + e.country : e.city)}</dd></div>
   <div class="row"><dt>Details</dt><dd>${esc(e.note)}</dd></div>
   ${e.tags.length ? `<div class="row"><dt>Topics</dt><dd>${e.tags.map(t => esc(TOPICS[t] || t)).join(', ')}</dd></div>` : ''}
   <div class="row"><dt>Source</dt><dd>${e.url ? `<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${esc(host(e.url))}</a>` : 'No official link yet'}</dd></div>
  </dl>
  ${e.status === 'unconfirmed' ? '<p class="note">From organiser posts on social media. Confirm the dates with the organiser.</p>' : ''}
  ${e.status === 'auto' ? `<p class="note">Added automatically from ${esc(e.source)}${AUTO_AT ? ` on ${esc(AUTO_AT)}` : ''}. Check the event page for the exact schedule.</p>` : ''}
  <div class="acts">${e.url ? `<a class="btn p" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">Event page ↗</a>` : ''}<a class="btn" href="${gcal(e)}" target="_blank" rel="noopener noreferrer">Add to Google Calendar</a><button class="btn" type="button" data-ics="${e.id}">Download .ics</button><button class="btn" type="button" data-starid="${e.id}">${st.stars.has(e.id) ? '★ Starred' : '☆ Star'}</button><button class="btn" type="button" data-share="${e.id}">Copy link</button></div>
  ${near.length ? `<div><p class="note" style="margin-bottom:6px">Also in ${esc(e.city)} around then</p>${near.map(x => `<button type="button" class="it ${TYPES[x.type][1]}" data-id="${x.id}"><span class="k"></span><span><h3 style="font-size:16px">${esc(x.name)}</h3><span class="meta">${esc(fmt(x))} · ${TYPES[x.type][0]}</span></span></button>`).join('')}</div>` : ''}
  </div>`, TYPES[e.type][1]);
  if (location.hash !== '#' + e.id) history.replaceState(null, '', '#' + e.id);
}
function openTba(id) {
  const t = TBA.find(x => x.id === id); if (!t) return;
  openDrawer(`<div class="dh"><button class="x" type="button" data-close aria-label="Close">✕</button><small>${TYPES[t.type][0]} · dates not announced</small><h3>${esc(t.name)}</h3></div>
  <div class="db"><dl>
   <div class="row"><dt>Expected</dt><dd>${MN[t.month-1]} ${YEAR}</dd></div>
   <div class="row"><dt>Where</dt><dd>${esc(t.city === t.country ? t.city : t.city + ', ' + t.country)}</dd></div>
   <div class="row"><dt>Details</dt><dd>${esc(t.note)}</dd></div>
  </dl>
  <div class="acts">${t.url ? `<a class="btn p" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Official site ↗</a>` : ''}</div>
  <p class="note">This is an estimate from past editions, not a confirmed date.</p></div>`, TYPES[t.type][1]);
}
function closeDrawer() {
  const dr = $('dr'); if (!dr.classList.contains('on')) return;
  dr.classList.remove('on'); dr.setAttribute('aria-hidden', 'true'); $('scrim').classList.remove('on');
  if (EV.some(x => '#' + x.id === location.hash)) history.replaceState(null, '', '#' + MN[st.m].slice(0,3).toLowerCase());
  lastFocus?.focus?.();
}

/* ---------- navigation ---------- */
const go = m => { st.m = Math.max(0, Math.min(11, m)); if (st.v === 'year') st.v = 'month'; history.replaceState(null, '', '#' + MN[st.m].slice(0,3).toLowerCase()); render(); };
function fromHash() {
  const h = location.hash.slice(1).toLowerCase();
  const mi = MN.findIndex(m => m.slice(0,3).toLowerCase() === h);
  if (mi >= 0) { closeDrawer(); if (mi !== st.m) { st.m = mi; render(); } return; }
  const e = EV.find(x => x.id === h);
  if (e) { st.m = D(e.start).getMonth(); render(); openEvent(e.id); }
}

document.addEventListener('click', ev => {
  const t = ev.target.closest('button,[data-id]'); if (!t) return;
  const d = t.dataset;
  if (d.m != null && t.classList.contains('ym')) { st.v === 'year' ? document.getElementById('y-' + d.m)?.scrollIntoView({ behavior: 'smooth' }) : go(+d.m); }
  else if (d.go != null) go(+d.go);
  else if (d.v) { st.v = d.v; render(); }
  else if (d.r) { st.region = d.r; render(); }
  else if (t.id === 'prev') go(st.m - 1);
  else if (t.id === 'nextm') go(st.m + 1);
  else if (t.id === 'next' && d.id) { const e = EV.find(x => x.id === d.id); st.m = D(e.start).getMonth(); if (st.v === 'year') st.v = 'month'; render(); openEvent(e.id); }
  else if (t.id === 'export') { const list = st.v === 'year' ? EV.filter(match) : EV.filter(e => match(e) && inMonth(e, st.m)); if (!list.length) return toast('Nothing to export.'); download(st.v === 'year' ? 'tech-calendar-2027.ics' : `tech-calendar-${MN[st.m].toLowerCase()}-2027.ics`, ics(list)); }
  else if (d.t) { st.types.has(d.t) ? st.types.delete(d.t) : st.types.add(d.t); if (!st.types.size) st.types.add(d.t); render(); }
  else if (d.tp) { st.topics.has(d.tp) ? st.topics.delete(d.tp) : st.topics.add(d.tp); render(); }
  else if (d.star != null) { st.starOnly = !st.starOnly; render(); }
  else if (d.auto != null) { st.auto = !st.auto; render(); }
  else if (d.clear != null) { st.region = 'all'; st.city = ''; st.types = new Set(Object.keys(TYPES)); st.topics.clear(); st.auto = true; st.q = ''; $('q').value = ''; st.starOnly = false; render(); }
  else if (d.close != null) closeDrawer();
  else if (d.day) { st.v = 'agenda'; render(); document.getElementById('d-' + d.day)?.scrollIntoView({ behavior: 'smooth' }); }
  else if (d.starid) { const id = d.starid; st.stars.has(id) ? st.stars.delete(id) : st.stars.add(id); render(); openEvent(id); toast(st.stars.has(id) ? 'Starred' : 'Removed from starred'); }
  else if (d.ics) { const e = EV.find(x => x.id === d.ics); download(e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.ics', ics([e])); }
  else if (d.share) { const url = location.href.split('#')[0] + '#' + d.share; navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast(url)); }
  else if (d.tba) openTba(d.tba);
  else if (d.id) openEvent(d.id);
});
$('scrim').addEventListener('click', closeDrawer);
$('city').addEventListener('change', e => { st.city = e.target.value; render(); });
let qt;
$('q').addEventListener('input', e => {
  clearTimeout(qt);
  qt = setTimeout(() => {
    st.q = e.target.value.trim().toLowerCase();
    if (st.q && st.v !== 'year' && !EV.some(x => match(x) && inMonth(x, st.m))) { const f = EV.find(match); if (f) st.m = D(f.start).getMonth(); }
    render();
  }, 120);
});
document.addEventListener('keydown', e => {
  const open = $('dr').classList.contains('on');
  if (e.key === 'Escape') { if (open) closeDrawer(); else if (document.activeElement === $('q')) $('q').blur(); return; }
  if (e.target.matches('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); $('q').focus(); }
  else if (!open && e.key === 'ArrowLeft' && st.v !== 'year') go(st.m - 1);
  else if (!open && e.key === 'ArrowRight' && st.v !== 'year') go(st.m + 1);
});
addEventListener('hashchange', fromHash);

/* ---------- load ---------- */
Promise.all([
  fetch('data/events.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  fetch('data/auto-events.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
])
  .then(([data, auto]) => {
    const ids = new Set(data.events.map(e => e.id));
    const extra = (auto?.events || []).filter(e => e && e.id && e.start && e.end && TYPES[e.type] && !ids.has(e.id)).map(e => ({ tags: [], note: '', url: '', ...e, status: 'auto' }));
    EV = data.events.concat(extra).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    AUTO_N = extra.length;
    TBA = data.tba || []; UPDATED = data.updated || '';
    const fmtD = s => D(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (UPDATED) $('upd').textContent = fmtD(UPDATED);
    if (auto?.updated) { AUTO_AT = fmtD(auto.updated); $('auto-upd').textContent = ` New hackathons and conferences are pulled in daily from Unstop, Devpost and dev.events (last sync ${AUTO_AT}) and are marked Auto.`; }
    const now = new Date();
    if (now.getFullYear() === YEAR) st.m = now.getMonth();
    else { const n = EV.find(e => e.end >= TODAY); st.m = n && n.start.startsWith(String(YEAR)) ? D(n.start).getMonth() : 0; }
    render();
    if (location.hash) fromHash();
  })
  .catch(err => {
    $('view').innerHTML = `<div class="empty"><p>Could not load the events (${esc(err.message)}).</p><p>If you opened this file directly from disk, run a local server instead, for example <code>npx serve .</code></p></div>`;
    $('next').innerHTML = '<small>Next up</small><b>Events unavailable</b>';
  });
})();
