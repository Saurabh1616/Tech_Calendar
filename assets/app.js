/* Tech Calendar 2027 — plain JavaScript, no build step. Data lives in data/events.json. */
(() => {
'use strict';

const MN = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const TYPES = { hackathon:['Hackathon','hk'], conference:['Conference','cf'], expo:['Expo','ex'], community:['Community','cm'] };
const TOPICS = { ai:'AI', security:'Security', cloud:'Cloud', web:'Web', data:'Data', hardware:'Hardware', gaming:'Gaming', startup:'Startups', research:'Research', opensource:'Open source', telecom:'Telecom', fintech:'Fintech', enterprise:'Enterprise', social:'Social good', health:'Health', policy:'Policy', testing:'Testing', energy:'Energy' };
const REGIONS = { all:'Everywhere', in:'India', intl:'International', online:'Online' };
const VIEWS = ['browse', 'month', 'agenda', 'year'];
const HOSTS = { college:'College', company:'Company' };
const PRIZES = [0, 5e3, 1e4, 25e3, 5e4, 1e5, 25e4, 5e5, 1e6, 25e5];
const prizeText = n => n ? `₹${n.toLocaleString('en-IN')} or more` : 'Any prize';
const MAX_LANES = 3, PAGE = 24;

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = e => {
  const a = D(e.start), b = D(e.end), M = x => MN[x.getMonth()].slice(0,3);
  if (e.start === e.end) return `${a.getDate()} ${M(a)}`;
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${M(a)}` : `${a.getDate()} ${M(a)} – ${b.getDate()} ${M(b)}`;
};
const longDay = k => D(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const plural = (n, w, many = w + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? w : many}`;
const place = e => e.region === 'online' ? 'Online' : e.region === 'in' || !e.country || e.country === e.city ? e.city : `${e.city}, ${e.country}`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// While sign-ups are open: the organiser's own site if it takes them, else the sign-up form. After that, the event's page.
const link = e => http(statusOf(e) === 'open' && (e.own ? e.site : e.apply)) || http(e.url);
const http = u => /^https?:\/\//i.test(u || '') ? u : '';
const STATUS = { live: 'Live', open: 'Registration open', soon: 'Upcoming' };
const short = n => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n);

/* ---------- storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('tc27.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tc27.' + k, JSON.stringify(v)); } catch {} }
};

/* ---------- state ---------- */
let EV = [], TBA = [], AUTO_N = 0, AUTO_AT = '';
const st = {
  m: 0, day: '', shown: PAGE, slide: 0, status: new Set(),
  v: VIEWS.includes(store.get('v')) ? store.get('v') : 'browse',
  sort: store.get('sort', 'popular'),
  q: '',
  region: store.get('region', 'all'),
  city: store.get('city', ''),
  types: new Set(store.get('types', Object.keys(TYPES))),
  topics: new Set(store.get('topics', [])),
  host: store.get('host', ''),
  cash: store.get('cash', 0),
  hiring: store.get('hiring', false),
  starOnly: false,
  auto: store.get('auto', true),
  stars: new Set(store.get('stars', [])),
};
const save = () => { ['v', 'sort', 'region', 'city', 'auto', 'host', 'cash', 'hiring'].forEach(k => store.set(k, st[k])); ['types', 'topics', 'stars'].forEach(k => store.set(k, [...st[k]])); };

const text = e => (e.name + ' ' + e.city + ' ' + e.country + ' ' + e.note + ' ' + (e.org || '') + ' ' + (TYPES[e.type]?.[0] || '') + ' ' + e.tags.map(t => TOPICS[t] || t).join(' ')).toLowerCase();
const match = e =>
  (st.auto || e.status !== 'auto') &&
  st.types.has(e.type) &&
  (st.region === 'all' || e.region === st.region) &&
  (!st.status.size || st.status.has(statusOf(e))) &&
  (!st.city || e.city === st.city) &&
  (!st.topics.size || e.tags.some(t => st.topics.has(t))) &&
  (!st.host || e.host === st.host) &&
  (!st.cash || e.cash >= st.cash) &&
  (!st.hiring || !!e.hiring) &&
  (!st.starOnly || st.stars.has(e.id)) &&
  (!st.q || text(e).includes(st.q));
const tbaMatch = t => !st.status.size && !st.host && !st.cash && !st.hiring && st.types.has(t.type) && (st.region === 'all' || t.region === st.region) && (!st.city || t.city === st.city) && (!st.topics.size || t.tags.some(x => st.topics.has(x))) && !st.starOnly && (!st.q || (t.name + ' ' + t.city + ' ' + t.note).toLowerCase().includes(st.q));
const allTypes = () => st.types.size === Object.keys(TYPES).length;
const filterCount = () => !st.auto + (st.region !== 'all') + !!st.city + !allTypes() + st.topics.size + st.status.size + !!st.host + !!st.cash + st.hiring + !!st.q + st.starOnly;

/* ---------- motion ---------- */
const still = matchMedia('(prefers-reduced-motion: reduce)');
// Runs a DOM update inside a view transition, so cards glide to their new place and months slide.
function swap(fn, dir = '') {
  if (!document.startViewTransition || still.matches) return fn();
  document.documentElement.dataset.dir = dir;
  document.startViewTransition(fn).ready.catch(() => {}); // rejects when a newer transition replaces it
}
const scrollTo = el => el?.scrollIntoView({ behavior: still.matches ? 'auto' : 'smooth' });

/* ---------- icons and artwork ---------- */
const ICON = {
  browse: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a4 4 0 0 0 3.5 4M17 6h3v1a4 4 0 0 1-3.5 4"/>',
  month: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  agenda: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  year: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  star: '<path d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z"/>',
  theme: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  export: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M16 10l-2 2 2 2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  down: '<path d="m6 9 6 6 6-6"/>', left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', check: '<path d="m5 12 5 5 9-10"/>',
  reset: '<path d="M4 4v6h6M4.5 14a8 8 0 1 0 1-7.5L4 10"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5a6.5 6.5 0 0 1 3.5 5.5"/>',
  pin: '<path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', prize: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7"/>',
};
const ic = (k, n = 20) => `<svg class="i" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
const initials = e => e.name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(w => w && !/^20\d\d$/.test(w)).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '27';
const photo = (src, e, cls) => `<img class="${cls}" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-ini="${esc(initials(e))}">`;
const logo = e => `<span class="logo ${TYPES[e.type][1]}">${http(e.img) ? photo(e.img, e, '') : `<b>${esc(initials(e))}</b>`}</span>`;
// The organiser's poster when there is one, then the logo on a blur of itself, then a plain title poster.
const poster = e => `<span class="ph ${TYPES[e.type][1]}"><strong>${esc(e.name)}</strong><span>${esc(fmt(e))}${e.region === 'online' ? '' : ', ' + esc(e.city)}</span></span>`;
const art = e => poster(e) + (http(e.art) ? photo(e.art, e, 'full') : http(e.img) ? `<span class="duo">${photo(e.img, e, 'blur')}${photo(e.img, e, 'mark')}</span>` : '');
// Images live on other sites' servers. When one is missing, show what sits underneath it.
document.addEventListener('error', ev => {
  const i = ev.target; if (!i.dataset?.ini) return;
  if (i.closest('.logo')) { const b = document.createElement('b'); b.textContent = i.dataset.ini; i.replaceWith(b); } else (i.closest('.duo') || i).remove();
}, true);
const badge = e => { const s = statusOf(e); return s === 'over' ? '' : `<span class="badge ${s}">${s === 'live' ? 'Live' : s === 'open' ? 'Open' : 'Upcoming'}</span>`; };

/* ---------- year graph ---------- */
const OFF = new Date(YEAR, 0, 1).getDay();
const DAYS = Array.from({ length: Math.round((new Date(YEAR + 1, 0, 1) - new Date(YEAR, 0, 1)) / 864e5) }, (_, i) => addDays(`${YEAR}-01-01`, i));
const col = i => Math.floor((i + OFF) / 7) + 1;
const graphHtml = () => `<div class="gwrap"><div class="graph" id="graph" role="group" aria-label="Events through 2027, by month">${MN.map((m, i) => `<button type="button" class="gm" data-m="${i}" style="grid-column:${col(DAYS.indexOf(mStart(i))) + (i ? 1 : 0)}/span 4">${m.slice(0,3)}</button>`).join('')}${DAYS.map((k, i) => `<button type="button" tabindex="-1" aria-hidden="true" class="gd" data-date="${k}" style="grid-area:${(i + OFF) % 7 + 2}/${col(i)};--w:${col(i) + (i + OFF) % 7}"></button>`).join('')}</div></div>`;
function renderGraph() {
  if (!$('graph')) return;
  const n = {};
  EV.filter(match).forEach(e => { for (let k = from(e); k <= e.end; k = addDays(k, 1)) n[k] = (n[k] || 0) + 1; });
  $('graph').querySelectorAll('.gd').forEach(c => {
    const v = n[c.dataset.date] || 0;
    c.dataset.l = v > 9 ? 4 : v > 4 ? 3 : v > 1 ? 2 : v;
    c.classList.toggle('today', c.dataset.date === TODAY);
  });
  $('graph').querySelectorAll('.gm').forEach((b, m) => {
    const c = EV.filter(e => match(e) && inMonth(e, m)).length;
    b.setAttribute('aria-label', `${MN[m]}: ${plural(c, 'event')}`);
  });
}

/* ---------- shell and filters ---------- */
const NAV = { browse: 'Browse', month: 'Calendar', agenda: 'Agenda', year: 'Year' };
$('export').innerHTML = ic('export', 18) + '<span>Download .ics</span>'; $('theme').innerHTML = ic('theme') + '<span>Theme</span>';
$('slim').innerHTML = ic('panel'); $('prev').innerHTML = ic('left'); $('nextm').innerHTML = ic('right'); $('searchw').insertAdjacentHTML('afterbegin', ic('search', 18));
const SORT_NAMES = { popular: 'Most registered', soon: 'Closing soon', date: 'Event date' };
const opt = (attr, on, label, n = '', extra = '') => `<button type="button" class="op" ${attr} aria-pressed="${!!on}"><i class="tick">${ic('check', 14)}</i>${extra}${label}${n !== '' ? `<small>${n}</small>` : ''}</button>`;
const menu = (id, label, n, body, icon = '') => `<details class="dd" name="dd" id="dd-${id}"><summary>${icon}${label}${n ? `<em>${n}</em>` : ''}${icon ? '' : ic('down', 16)}</summary><div class="pop">${body}</div></details>`;
function renderControls() {
  const dated = st.v === 'month' || st.v === 'agenda', open = document.querySelector('.dd[open]')?.id, live = EV.filter(e => e.end >= TODAY), stars = live.filter(e => st.stars.has(e.id)).length;
  $('nav').innerHTML = VIEWS.map(v => `<button type="button" class="nv" data-v="${v}" aria-pressed="${v === st.v && !st.starOnly}" title="${NAV[v]}">${ic(v)}<span>${NAV[v]}</span></button>`).join('')
    + `<button type="button" class="nv" data-staronly aria-pressed="${st.starOnly}" title="Starred">${ic('star')}<span>Starred</span>${stars ? `<small>${stars}</small>` : ''}</button>`;
  $('step').hidden = !dated; $('prev').disabled = st.m === 0; $('nextm').disabled = st.m === 11;
  const cities = [...new Set(EV.filter(e => st.region === 'all' || e.region === st.region).map(e => e.city))].filter(c => c !== 'Online').sort((a, b) => a.localeCompare(b));
  if (st.city && !cities.includes(st.city)) st.city = '';
  const by = f => { const o = {}; live.forEach(e => [].concat(f(e)).forEach(k => o[k] = (o[k] || 0) + 1)); return o; };
  const tc = by(e => e.type), pc = by(e => e.tags), sc = by(statusOf), rc = by(e => e.region), hc = by(e => e.host || '');
  const types = allTypes() ? [] : [...st.types];
  $('dds').innerHTML =
    menu('type', 'Type', types.length, Object.entries(TYPES).map(([k, [l, c]]) => opt(`data-t="${k}"`, types.includes(k), l, tc[k] || 0, `<i class="dot ${c}"></i>`)).join('') + (AUTO_N ? '<hr>' + opt('data-auto', !st.auto, 'Hand-checked only', EV.length - AUTO_N) : ''))
    + menu('status', 'Status', st.status.size, Object.entries(STATUS).map(([k, l]) => opt(`data-s="${k}"`, st.status.has(k), l, sc[k] || 0)).join(''))
    + menu('where', 'Location', (st.region !== 'all') + !!st.city, Object.entries(REGIONS).map(([k, l]) => opt(`data-r="${k}"`, k === st.region, l, k === 'all' ? live.length : rc[k] || 0)).join('') + `<select id="city" aria-label="City"><option value="">All cities</option>${cities.map(c => `<option${c === st.city ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>`)
    + menu('topic', 'Topic', st.topics.size, Object.keys(pc).filter(t => TOPICS[t]).sort((a, b) => pc[b] - pc[a]).map(t => opt(`data-tp="${t}"`, st.topics.has(t), TOPICS[t], pc[t])).join(''))
    + menu('host', 'Host', +!!st.host, Object.entries(HOSTS).map(([k, l]) => opt(`data-h="${k}"`, k === st.host, l, hc[k] || 0)).join(''))
    + menu('prize', 'Prize', !!st.cash + st.hiring, `<label class="rng"><span>Cash prize</span><output id="cashv">${prizeText(st.cash)}</output><input type="range" data-cash="" min="0" max="${PRIZES.length - 1}" value="${Math.max(0, PRIZES.indexOf(st.cash))}" aria-valuetext="${prizeText(st.cash)}"></label><p class="note">Other currencies are roughly converted to rupees.</p><hr>` + opt('data-hiring', st.hiring, 'PPI or PPO offered', live.filter(e => e.hiring).length));
  $('sortw').innerHTML = st.v !== 'browse' ? '' : menu('sort', 'Sort', 0, Object.entries(SORT_NAMES).map(([k, l]) => opt(`data-sort="${k}"`, k === st.sort, l)).join(''), ic('sort', 18));
  if (open && $(open)) $(open).open = true;
  const chip = (attr, l) => `<button type="button" class="chip" ${attr} aria-label="Remove ${l}">${l}${ic('x', 14)}</button>`;
  const chips = types.map(k => chip(`data-t="${k}"`, `Type: ${TYPES[k][0]}`)).concat([...st.status].map(k => chip(`data-s="${k}"`, `Status: ${STATUS[k]}`)), st.region !== 'all' ? chip('data-r="all"', `Location: ${REGIONS[st.region]}`) : [], st.city ? chip('data-nocity', `City: ${esc(st.city)}`) : [], [...st.topics].map(t => chip(`data-tp="${t}"`, `Topic: ${TOPICS[t] || esc(t)}`)), st.host ? chip(`data-h="${st.host}"`, `Host: ${HOSTS[st.host]}`) : [], st.cash ? chip('data-nocash', `Prize: ${prizeText(st.cash)}`) : [], st.hiring ? chip('data-hiring', 'PPI or PPO offered') : [], st.auto ? [] : chip('data-auto', 'Hand-checked only'), st.starOnly ? chip('data-staronly', 'Starred') : []);
  $('active').hidden = !chips.length;
  $('active').innerHTML = chips.join('') + `<button type="button" class="reset" data-clear>${ic('reset', 18)}Reset</button>`;
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('.dd')) document.querySelectorAll('.dd[open]').forEach(d => d.open = false); });

/* ---------- views ---------- */
const starBtn = e => `<button type="button" class="star" data-starid="${e.id}" aria-pressed="${st.stars.has(e.id)}" aria-label="Star ${esc(e.name)}">${ic('star', 18)}</button>`;
const flags = e => (e.status === 'unconfirmed' ? '<span class="flag">Unconfirmed</span>' : '') + (e.fee ? '<span class="flag">Entry fee</span>' : '');
const timeLeft = e => { const c = countdown(e); if (!c.at) return c.text; const n = left(c.at), d = n > 1 ? `${n} days` : n === 1 ? '1 day' : ''; return c.at === e.closes ? (d ? d + ' left' : 'Last day') : c.at === e.start && n > 0 ? `In ${d}` : n > 0 ? c.text : 'Today'; };
function card(e) {
  const c = countdown(e), hot = c.at && c.at === e.closes && left(c.at) <= 3;
  return `<article class="card" style="view-transition-name:c-${CSS.escape(e.id)}">
   <div class="art">${art(e)}${badge(e)}</div>
   <div class="who">${logo(e)}<div><h3><button type="button" data-id="${e.id}" title="${esc(e.name)}">${esc(e.name)}</button></h3><p>${esc(e.org || TYPES[e.type][0])}</p></div>${e.regs ? `<span class="regs" title="${(+e.regs).toLocaleString('en-IN')} registered">${ic('users', 18)}${short(e.regs)}</span>` : ''}</div>
   <div class="facts"><span class="pl">${ic('pin', 16)}<span>${esc(place(e))}</span></span>${e.prize ? `<span>${ic('prize', 16)}${esc(e.prize)}</span>` : `<span>${ic('month', 16)}${esc(fmt(e))}</span>`}<span class="left${hot ? ' hot' : ''}" title="${esc(c.text)}">${ic('clock', 16)}${esc(timeLeft(e))}</span></div>${starBtn(e)}</article>`;
}
const SORTS = {
  soon: (a, b) => (countdown(a).at || '9').localeCompare(countdown(b).at || '9'),
  popular: (a, b) => (b.regs || 0) - (a.regs || 0),
  date: (a, b) => from(a).localeCompare(from(b)),
};
function renderBrowse(list) {
  const rows = [...list].sort(SORTS[st.sort] || SORTS.popular);
  return `<div class="cards">${rows.slice(0, st.shown).map(card).join('')}</div>` + (rows.length > st.shown ? `<div class="morew"><button type="button" class="btn" data-more>Show ${Math.min(PAGE, rows.length - st.shown)} more</button></div>` : '');
}

const rowItem = e => `<button type="button" class="it ${TYPES[e.type][1]}" data-id="${e.id}">${logo(e)}<span class="tx"><b>${esc(e.name)}</b><span>${esc(place(e))}, ${esc(fmt(e))}</span><span>${esc(countdown(e).text)}</span></span></button>`;
function renderDay(list) {
  const on = list.filter(e => onDay(e, st.day)), open = EV.filter(e => match(e) && isLong(e) && e.start <= st.day && e.end > st.day);
  return `<section class="dayp" id="dayp"><h3>${longDay(st.day)}</h3><p>${on.length ? plural(on.length, 'event') : 'Nothing on this day. Pick another date.'}</p>
   <div class="scroll">${on.map(rowItem).join('')}${open.length ? `<details><summary>${open.length} more open for submissions</summary>${open.map(rowItem).join('')}</details>` : ''}</div></section>`;
}
function renderMonth(list) {
  const m = st.m, first = new Date(YEAR, m, 1).getDay(), nd = new Date(YEAR, m+1, 0).getDate();
  if (!st.day.startsWith(mStart(m).slice(0, 7))) st.day = TODAY.startsWith(mStart(m).slice(0, 7)) ? TODAY : [from(list[0]), mStart(m)].sort()[1];
  const lane = {}, ends = [];
  list.forEach(e => { let l = 0; while (ends[l] && ends[l] >= from(e)) l++; ends[l] = e.end; lane[e.id] = l; });
  let h = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d => `<div class="dow">${d}</div>`).join('');
  const cells = Math.ceil((first + nd) / 7) * 7;
  for (let i = 0; i < cells; i++) {
    const d = i - first + 1;
    if (d < 1 || d > nd) { h += '<div class="cell out"></div>'; continue; }
    const k = `${YEAR}-${pad(m+1)}-${pad(d)}`, dow = i % 7;
    const on = list.filter(e => onDay(e, k));
    const shown = on.filter(e => lane[e.id] < MAX_LANES), hidden = on.length - shown.length;
    const top = shown.length ? Math.max(...shown.map(e => lane[e.id])) : -1;
    let s = '';
    for (let l = 0; l <= top; l++) {
      const e = shown.find(x => lane[x.id] === l);
      if (!e) { s += '<div class="sp"></div>'; continue; }
      const a = from(e) === k || d === 1, z = e.end === k || d === nd;
      s += `<button type="button" class="ev ${TYPES[e.type][1]}${a ? ' s' : ''}${z ? ' e' : ''}" data-id="${e.id}"${a ? '' : ' tabindex="-1"'} aria-label="${esc(e.name)}">${a || dow === 0 ? `<span style="--len:${Math.min(7 - dow, nd - d + 1, Math.round((D(e.end) - D(k)) / 864e5) + 1)}">${st.stars.has(e.id) ? '★ ' : ''}${esc(e.name)}</span>` : ''}</button>`;
    }
    h += `<div class="cell${k === TODAY ? ' today' : ''}${k === st.day ? ' sel' : ''}${k < TODAY ? ' past' : ''}" data-day="${k}"><button type="button" class="n" data-day="${k}" aria-pressed="${k === st.day}" aria-label="${longDay(k)}, ${plural(on.length, 'event')}">${d}</button>${s}${hidden ? `<span class="more">+${hidden} more</span>` : ''}</div>`;
  }
  return `<div class="grid">${h}</div>`;
}

function renderAgenda(list) {
  const by = {};
  list.forEach(e => { const k = [from(e), mStart(st.m)].sort()[1]; (by[k] = by[k] || []).push(e); });
  return `<div class="ag">${Object.keys(by).sort().map(k => `<div class="day" id="d-${k}"><div class="dt"><b>${D(k).getDate()}</b><span>${D(k).toLocaleDateString('en-GB', { weekday: 'long' })}</span><span>${until(k)}</span></div><div>${by[k].map(rowItem).join('')}</div></div>`).join('')}</div>`;
}

const row = e => `<button type="button" class="row1 ${TYPES[e.type][1]}" data-id="${e.id}"><span class="w"><i class="dot"></i>${esc(fmt(e))}</span><span class="nm">${st.stars.has(e.id) ? '★ ' : ''}${esc(e.name)}<small>${esc(place(e))}${e.status === 'unconfirmed' ? ', unconfirmed' : ''}</small></span><span class="ty">${TYPES[e.type][0]}</span></button>`;
const tbaPlace = t => t.region === 'in' || t.city === t.country ? t.city : `${t.city}, ${t.country}`;
function renderYearView() {
  let h = '';
  MN.forEach((mn, m) => {
    const list = EV.filter(e => match(e) && [from(e), `${YEAR}-01-01`].sort()[1].startsWith(mStart(m).slice(0, 7)));
    const tb = TBA.filter(t => t.month === m+1 && tbaMatch(t));
    if (!list.length && !tb.length) return;
    h += `<section class="ymo" id="y-${m}"><h3>${mn}<small>${plural(list.length, 'event')}${tb.length ? `, ${tb.length} waiting on dates` : ''}</small></h3>` + list.map(row).join('')
      + tb.map(t => `<button type="button" class="row1 ${TYPES[t.type][1]}" data-tba="${t.id}"><span class="w"><i class="dot"></i>No date yet</span><span class="nm">${esc(t.name)}<small>${esc(tbaPlace(t))}</small></span><span class="ty">${TYPES[t.type][0]}</span></button>`).join('') + '</section>';
  });
  return graphHtml() + (h || emptyMsg('No events match these filters.'));
}
const emptyMsg = (msg, btn = '') => `<div class="empty"><p>${msg}</p>${btn || (filterCount() ? '<button type="button" class="btn" data-clear>Clear filters</button>' : '')}</div>`;

function renderTba() {
  const box = $('tba'), browse = st.v === 'browse';
  const list = st.v === 'year' ? [] : TBA.filter(t => (browse || t.month === st.m+1) && tbaMatch(t));
  box.hidden = !list.length;
  box.innerHTML = `<h3>${browse ? 'Big events still waiting on dates' : `Expected in ${MN[st.m]}, dates not announced`}</h3><ul>${list.map(t => `<li><button type="button" class="${TYPES[t.type][1]}" data-tba="${t.id}"><i class="dot"></i><b>${esc(t.name)}</b><span>${esc(tbaPlace(t))}, usually ${MN[t.month-1]}</span></button></li>`).join('')}</ul>`;
}

/* ---------- right rail ---------- */
let FEAT = [];
function miniCal() {
  const m = st.m, first = new Date(YEAR, m, 1).getDay(), nd = new Date(YEAR, m+1, 0).getDate(), list = EV.filter(e => match(e) && inMonth(e, m));
  return `<section class="box mini"><div class="mch"><h2>${MN[m]} ${YEAR}</h2><button type="button" class="icon" data-mini="-1" aria-label="Previous month"${m ? '' : ' disabled'}>${ic('left', 18)}</button><button type="button" class="icon" data-mini="1" aria-label="Next month"${m < 11 ? '' : ' disabled'}>${ic('right', 18)}</button></div>
   <div class="mg">${['S','M','T','W','T','F','S'].map(d => `<i>${d}</i>`).join('')}${Array.from({ length: nd }, (_, i) => { const k = `${YEAR}-${pad(m+1)}-${pad(i+1)}`, n = list.filter(e => onDay(e, k)).length; return `<button type="button" data-date="${k}" data-l="${n > 9 ? 3 : n > 3 ? 2 : n ? 1 : 0}"${i ? '' : ` style="grid-column:${first + 1}"`}${k === TODAY ? ' class="today"' : ''} aria-label="${longDay(k)}, ${plural(n, 'event')}">${i + 1}</button>`; }).join('')}</div></section>`;
}
function renderRail(list) {
  if (st.v === 'month') return void ($('rail').innerHTML = list.length ? renderDay(list) : '');
  const soon = EV.filter(e => match(e) && e.closes >= TODAY).sort(SORTS.soon).slice(0, 4);
  const slides = FEAT.map((e, i) => `<button type="button" class="sl" data-id="${e.id}" aria-label="${esc(e.name)}"${i === st.slide ? '' : ' tabindex="-1"'}>${art(e)}<span class="cap">${esc(e.name)}<small>${[e.prize, e.regs && `${short(e.regs)} registered`].filter(Boolean).map(esc).join(', ')}</small></span></button>`).join('');
  $('rail').innerHTML = (soon.length ? `<section class="box"><h2>Closing soon</h2>${soon.map(rowItem).join('')}</section>` : '')
    + (slides ? `<h2 class="rh">Featured</h2><section class="feat" id="feat" aria-label="Featured events"><div class="track" style="--n:${st.slide}">${slides}</div></section><div class="dots">${FEAT.map((e, i) => `<button type="button" data-slide="${i}" aria-label="Show ${esc(e.name)}" aria-pressed="${i === st.slide}"></button>`).join('')}</div>` : '')
    + miniCal();
}
function slide(i) {
  if (!$('feat')) return;
  st.slide = (i + FEAT.length) % FEAT.length;
  $('feat').firstElementChild.style.setProperty('--n', st.slide);
  document.querySelectorAll('.sl').forEach((x, n) => n === st.slide ? x.removeAttribute('tabindex') : x.tabIndex = -1);
  document.querySelectorAll('[data-slide]').forEach((x, n) => x.setAttribute('aria-pressed', n === st.slide));
}
setInterval(() => { if (!still.matches && !document.hidden && !$('rail').matches(':hover,:focus-within')) slide(st.slide + 1); }, 5000);

function render() {
  if (!EV.length) return;
  // The markup is replaced below, so remember which control had focus and give it back.
  const a = document.activeElement, key = a?.closest('#app') && [...a.attributes].filter(x => x.name.startsWith('data-')).map(x => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
  renderControls();
  let body, shown = [];
  if (st.v === 'browse') {
    const list = EV.filter(e => match(e) && e.end >= TODAY);
    $('mt').textContent = st.starOnly ? 'Starred' : 'Browse';
    $('mc').textContent = `${plural(list.length, 'hackathon and tech event', 'hackathons and tech events')} in India, worldwide and online`;
    body = list.length ? renderBrowse(list) : emptyMsg(st.starOnly && !st.stars.size ? 'You have no starred events yet. Use the star on any card to save it here.' : 'No upcoming events match these filters.');
  } else if (st.v === 'year') {
    $('mt').textContent = 'All of 2027';
    $('mc').textContent = plural(EV.filter(match).length, 'event');
    body = renderYearView();
  } else {
    const list = EV.filter(e => match(e) && inMonth(e, st.m)).sort((x, y) => from(x).localeCompare(from(y)) || y.end.localeCompare(x.end));
    shown = list;
    $('mt').textContent = `${MN[st.m]} ${YEAR}`;
    $('mc').textContent = plural(list.length, 'event');
    if (!list.length) {
      const jm = nearestMonth(EV.filter(match), st.m);
      body = emptyMsg(`No ${filterCount() ? 'matching ' : ''}events in ${MN[st.m]}.`, jm >= 0 ? `<button type="button" class="btn" data-go="${jm}">Go to ${MN[jm]}</button>` : '');
    } else body = st.v === 'month' ? renderMonth(list) : renderAgenda(list);
  }
  $('view').innerHTML = body;
  renderTba(); renderGraph(); renderRail(shown); save();
  if (key && !document.contains(a)) document.querySelector('#app ' + key)?.focus({ preventScroll: true });
}
const refilter = () => { st.shown = PAGE; swap(render); };

/* ---------- calendar export ---------- */
const icsEsc = s => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, '\\$&');
const fold = l => l.match(/.{1,70}/gu).join('\r\n '); // by character, so an emoji is never cut in half
function ics(list) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = list.flatMap(e => ['BEGIN:VEVENT', `UID:${e.id}-2027@techcal`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${from(e).replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(e.end, 1).replace(/-/g, '')}`, `SUMMARY:${icsEsc(e.name)}`, `LOCATION:${icsEsc(place(e))}`, `DESCRIPTION:${icsEsc(e.note + (link(e) ? '\n' + link(e) : ''))}`, ...(link(e) ? [`URL:${link(e)}`] : []), 'END:VEVENT']);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tech Calendar 2027//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Tech Calendar 2027', ...ev, 'END:VCALENDAR'].map(fold).join('\r\n');
}
function download(name, list) {
  const body = ics(list);
  try {
    const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`Downloaded ${plural(list.length, 'event')}. Open the file to add ${list.length === 1 ? 'it' : 'them'} to your calendar.`);
  } catch {
    navigator.clipboard?.writeText(body).then(() => toast('Copied. Save it as a .ics file and open it.'), () => toast('Download was blocked here.'));
  }
}
const gcal = e => 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.name) + '&dates=' + from(e).replace(/-/g, '') + '/' + addDays(e.end, 1).replace(/-/g, '') + '&location=' + encodeURIComponent(place(e)) + '&details=' + encodeURIComponent(e.note + (link(e) ? '\n' + link(e) : ''));
let tt; function toast(msg) { const t = $('toast'); t.textContent = msg; if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); clearTimeout(tt); tt = setTimeout(() => t.hidePopover(), 2600); }

/* ---------- hover preview ---------- */
const tip = $('tip');
const hideTip = () => tip.classList.remove('on');
function showTip(el) {
  const k = el.dataset.date;
  if (k) {
    const on = EV.filter(e => match(e) && onDay(e, k));
    tip.innerHTML = `<b>${longDay(k)}</b><span>${on.length ? plural(on.length, 'event') : 'Nothing listed'}</span>${on.slice(0, 3).map(e => `<span class="ln ${TYPES[e.type][1]}"><i class="dot"></i>${esc(e.name)}</span>`).join('')}`;
  } else {
    const e = EV.find(x => x.id === el.dataset.id); if (!e) return;
    tip.innerHTML = `<b>${esc(e.name)}</b><span>${esc(fmt(e))}, ${esc(place(e))}</span><span>${esc([countdown(e).text, e.prize && `${e.prize} in prizes`, e.regs && `${(+e.regs).toLocaleString('en-IN')} registered`].filter(Boolean).join(', '))}</span>`;
  }
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  tip.style.top = (r.top - h - 10 > 8 ? r.top - h - 10 : r.bottom + 10) + 'px';
  tip.classList.add('on');
}
document.addEventListener('pointerover', ev => {
  if (ev.pointerType !== 'mouse') return;
  const el = ev.target.closest('.gd,.ev,.mg button'); el ? showTip(el) : hideTip();
  document.querySelectorAll('.ev').forEach(x => x.classList.toggle('hov', el?.dataset.id === x.dataset.id));
});
addEventListener('scroll', hideTip, { passive: true });

/* ---------- details ---------- */
const dr = $('dr');
const setHash = h => history.replaceState(null, '', h ? '#' + h : location.pathname + location.search);
const viewHash = () => st.v === 'month' || st.v === 'agenda' ? MN[st.m].slice(0,3).toLowerCase() : '';
function openDrawer(html, cls) {
  hideTip(); dr.className = 'dr ' + cls; dr.innerHTML = html; dr.scrollTop = 0;
  if (!dr.open) dr.showModal();
}
const line = (k, v) => v ? `<div><dt>${k}</dt><dd>${v}</dd></div>` : '';
const X = `<button class="icon x" type="button" data-close aria-label="Close">${ic('x')}</button>`;
function openEvent(id) {
  const e = EV.find(x => x.id === id); if (!e) return;
  const near = EV.filter(x => x.id !== e.id && x.city === e.city && x.city !== 'Online' && x.start <= addDays(e.end, 3) && x.end >= addDays(e.start, -3));
  openDrawer(`<div class="dh">${X}<div class="art">${art(e)}${badge(e)}</div><div class="dt2">${logo(e)}<div><h2>${esc(e.name)}</h2><p>${esc(e.org || TYPES[e.type][0])}</p></div></div><p class="cd">${ic('clock', 18)}${esc(countdown(e).text)}</p></div>
  <div class="db">
  <div class="acts">${link(e) ? `<a class="btn p" href="${esc(link(e))}" target="_blank" rel="noopener noreferrer">${link(e) === e.apply ? 'Register now' : link(e) === e.site ? "Go to organiser's website" : 'Open event page'}</a>` : ''}${link(e) === e.site && http(e.apply) && e.apply !== e.site ? `<a class="btn" href="${esc(e.apply)}" target="_blank" rel="noopener noreferrer">Register on Unstop</a>` : ''}${http(e.site) && e.site !== link(e) ? `<a class="btn" href="${esc(e.site)}" target="_blank" rel="noopener noreferrer">Organiser's website</a>` : ''}<button class="btn sv" type="button" data-starid="${e.id}" aria-pressed="${st.stars.has(e.id)}">${ic('star', 18)}${st.stars.has(e.id) ? 'Starred' : 'Star'}</button></div>
  <dl>
   ${line('When', esc(fmt(e)) + ` ${YEAR}` + (days(e) > 1 ? `, ${days(e)} days` : '') + (e.status === 'start' ? ' (start date only)' : ''))}
   ${line('Where', esc(e.region !== 'online' && e.country && e.country !== e.city ? `${e.city}, ${e.country}` : place(e)))}
   ${line('Type', TYPES[e.type][0])}
   ${line('Prizes', esc(e.prize))}
   ${line('Hiring', esc(e.hiring) && `${esc(e.hiring)} for winners or top teams`)}
   ${line('Hosted by', HOSTS[e.host])}
   ${line('Registered', e.regs && (+e.regs).toLocaleString('en-IN'))}
   ${line('Entry', e.fee && 'Has an entry fee')}
   ${line('Details', esc(e.note))}
   ${line('Topics', e.tags.map(t => esc(TOPICS[t] || t)).join(', '))}
   ${line('Source', e.source ? esc(e.source) : e.url ? esc(host(e.url)) : 'No official link yet')}
  </dl>
  ${e.status === 'unconfirmed' ? '<p class="note">From organiser posts on social media. Confirm the dates with the organiser.</p>' : ''}
  ${e.status === 'auto' ? `<p class="note">Added automatically from ${esc(e.source)}${AUTO_AT ? ` on ${esc(AUTO_AT)}` : ''}. Check the event page for the exact schedule.</p>` : ''}
  <div class="acts"><a class="btn" href="${esc(gcal(e))}" target="_blank" rel="noopener noreferrer">Add to Google Calendar</a><button class="btn" type="button" data-ics="${e.id}">Download .ics</button><button class="btn" type="button" data-share="${e.id}">Copy link</button></div>
  ${near.length ? `<div><h3>Also in ${esc(e.city)} around then</h3>${near.slice(0, 6).map(rowItem).join('')}</div>` : ''}
  </div>`, TYPES[e.type][1]);
  setHash(e.id);
}
function openTba(id) {
  const t = TBA.find(x => x.id === id); if (!t) return;
  openDrawer(`<div class="dh">${X}<div class="dt2">${logo(t)}<div><h2>${esc(t.name)}</h2><p>${TYPES[t.type][0]}</p></div></div><p class="cd">${ic('clock', 18)}Dates not announced</p></div>
  <div class="db">${http(t.url) ? `<div class="acts"><a class="btn p" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Open official site</a></div>` : ''}
  <dl>${line('Expected', `${MN[t.month-1]} ${YEAR}`)}${line('Where', esc(t.city === t.country ? t.city : t.city + ', ' + t.country))}${line('Details', esc(t.note))}</dl>
  <p class="note">This is an estimate from past editions, not a confirmed date.</p></div>`, TYPES[t.type][1]);
}
// Browsers fire 'close' late (on the next painted frame), so tidy up at once and let the event cover Esc.
const shut = () => { dr.close(); tidy(); };
function tidy() {
  if (dr.open) return;
  const id = location.hash.slice(1); setHash(viewHash());
  if (id && (document.activeElement === document.body || dr.contains(document.activeElement))) document.querySelector(`#app [data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}
dr.addEventListener('close', tidy);
dr.addEventListener('click', e => { if (e.target === dr) shut(); }); // backdrop

/* ---------- navigation ---------- */
const setView = v => { st.v = v; st.shown = PAGE; setHash(viewHash()); render(); };
const go = (m, then) => { const d = m - st.m; st.m = Math.max(0, Math.min(11, m)); swap(() => { setView(st.v === 'agenda' ? 'agenda' : 'month'); then?.(); }, d > 0 ? 'next' : d < 0 ? 'prev' : ''); };
function fromHash() {
  const h = location.hash.slice(1).toLowerCase();
  const mi = MN.findIndex(m => m.slice(0,3).toLowerCase() === h);
  if (mi >= 0) { dr.close(); go(mi); return; }
  const e = EV.find(x => x.id === h);
  if (e) { if (e.end >= mStart(0)) st.m = D(e.end).getMonth(); render(); openEvent(e.id); }
}
const toApp = () => window.scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' });

document.addEventListener('click', ev => {
  const t = ev.target.closest('button,[data-day]'); if (!t) return;
  const d = t.dataset;
  if (d.date) { st.day = d.date; st.v = 'month'; go(D(d.date).getMonth(), toApp); }
  else if (d.m != null) scrollTo($('y-' + d.m));
  else if (d.mini) { st.m += +d.mini; if (st.v === 'agenda') go(st.m); else render(); }
  else if (d.slide != null) slide(+d.slide);
  else if (d.sort) { st.sort = d.sort; $('dd-sort').open = false; refilter(); }
  else if (d.s) { st.status.has(d.s) ? st.status.delete(d.s) : st.status.add(d.s); refilter(); }
  else if (d.nocity != null) { st.city = ''; refilter(); }
  else if (d.go != null) go(+d.go);
  else if (d.v) { st.starOnly = false; swap(() => { setView(d.v); window.scrollTo(0, 0); }); }
  else if (d.r) { st.region = d.r; refilter(); }
  else if (t.id === 'prev') go(st.m - 1);
  else if (t.id === 'nextm') go(st.m + 1);
  else if (t.id === 'slim') store.set('slim', document.documentElement.classList.toggle('slim'));
  else if (t.id === 'theme') { const next = getComputedStyle(document.documentElement).colorScheme === 'light' ? 'dark' : 'light'; store.set('theme', next); swap(() => { document.documentElement.style.colorScheme = next; }); }
  else if (t.id === 'export') { const list = EV.filter(e => match(e) && e.end >= TODAY); if (!list.length) return toast('No upcoming events match these filters.'); download('tech-calendar-2027.ics', list); }
  else if (d.t) { if (allTypes()) st.types = new Set([d.t]); else { st.types.has(d.t) ? st.types.delete(d.t) : st.types.add(d.t); if (!st.types.size) st.types = new Set(Object.keys(TYPES)); } refilter(); }
  else if (d.tp) { st.topics.has(d.tp) ? st.topics.delete(d.tp) : st.topics.add(d.tp); refilter(); }
  else if (d.staronly != null) { st.starOnly = !st.starOnly; if (st.starOnly) st.v = 'browse'; setHash(viewHash()); refilter(); }
  else if (d.h) { st.host = st.host === d.h ? '' : d.h; refilter(); }
  else if (d.nocash != null) { st.cash = 0; refilter(); }
  else if (d.hiring != null) { st.hiring = !st.hiring; refilter(); }
  else if (d.auto != null) { st.auto = !st.auto; refilter(); }
  else if (d.clear != null) { st.region = 'all'; st.city = ''; st.types = new Set(Object.keys(TYPES)); st.topics.clear(); st.status.clear(); st.host = ''; st.cash = 0; st.hiring = false; st.auto = true; st.q = ''; $('q').value = ''; st.starOnly = false; refilter(); }
  else if (d.more != null) { const n = st.shown; st.shown += PAGE; render(); document.querySelectorAll('.card h3 button')[n]?.focus({ preventScroll: true }); }
  else if (d.close != null) shut();
  else if (d.day) { st.day = d.day; render(); if (narrow.matches) scrollTo($('dayp')); }
  else if (d.starid) {
    const id = d.starid, on = !st.stars.has(id); on ? st.stars.add(id) : st.stars.delete(id); render();
    if (dr.open) { openEvent(id); dr.querySelector('[data-starid]').focus(); }
    if (on) document.querySelectorAll(`[data-starid="${CSS.escape(id)}"]`).forEach(b => b.classList.add('burst'));
    toast(on ? 'Starred' : 'Removed from starred');
  }
  else if (d.ics) { const e = EV.find(x => x.id === d.ics); download((e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || e.id) + '.ics', [e]); }
  else if (d.share) { const url = location.href.split('#')[0] + '#' + d.share; navigator.clipboard?.writeText(url).then(() => toast('Link copied'), () => toast(url)); }
  else if (d.tba) openTba(d.tba);
  else if (d.id) openEvent(d.id);
});
document.addEventListener('change', e => {
  if (e.target.id === 'city') { st.city = e.target.value; refilter(); }
  else if (e.target.dataset.cash != null) { st.cash = PRIZES[e.target.value]; refilter(); }
});
document.addEventListener('input', e => { if (e.target.dataset.cash != null) $('cashv').textContent = e.target.ariaValueText = prizeText(PRIZES[e.target.value]); });
let qt;
$('q').addEventListener('input', e => {
  clearTimeout(qt);
  qt = setTimeout(() => {
    st.q = e.target.value.trim().toLowerCase();
    if (st.q && (st.v === 'month' || st.v === 'agenda') && !EV.some(x => match(x) && inMonth(x, st.m))) { const m = nearestMonth(EV.filter(match), st.m); if (m >= 0) st.m = m; }
    refilter();
  }, 150);
});
$('q').addEventListener('keydown', e => { if (e.key === 'Enter') toApp(); });
document.addEventListener('keydown', e => {
  if (dr.open) return; // the dialog handles Esc and focus itself
  if (e.key === 'Escape') { hideTip(); const o = document.querySelector('.dd[open]'); if (o) { o.open = false; o.firstElementChild.focus(); } $('q').blur(); return; }
  if (e.target.matches('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); $('q').focus(); }
  else if (st.v !== 'month' && st.v !== 'agenda') return;
  else if (e.key === 'ArrowLeft' && st.m > 0) go(st.m - 1);
  else if (e.key === 'ArrowRight' && st.m < 11) go(st.m + 1);
});
addEventListener('hashchange', fromHash);

// On narrow screens the day panel belongs right under the calendar, not after the footer.
const narrow = matchMedia('(max-width: 1240px)');
const placeRail = () => narrow.matches ? $('tba').before($('rail')) : $('app').append($('rail'));
narrow.addEventListener('change', placeRail); placeRail();

/* ---------- load ---------- */
Promise.all([
  fetch('data/events.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
  fetch('data/auto-events.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null),
])
  .then(([data, auto]) => {
    const ids = new Set(data.events.map(e => e.id));
    const extra = (auto?.events || []).filter(e => e && e.id && e.start && e.end && TYPES[e.type] && !ids.has(e.id)).map(e => ({ tags: [], note: '', ...e, url: http(e.url), status: 'auto' }));
    EV = data.events.concat(extra).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
    AUTO_N = extra.length;
    TBA = data.tba || [];
    const fmtD = s => D(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (data.updated) $('upd').textContent = fmtD(data.updated);
    if (auto?.updated) { AUTO_AT = fmtD(auto.updated); $('auto-upd').innerHTML = ` New hackathons and conferences are pulled in daily from Unstop, Devpost, HackerEarth, MLH, <a href="https://hackathons.hackclub.com">Hack Club Hackathons</a>, CTFtime and dev.events (last sync ${esc(AUTO_AT)}).`; }
    if (new Date().getFullYear() === YEAR) st.m = new Date().getMonth();
    FEAT = EV.filter(e => e.closes >= TODAY && http(e.art)).sort((a, b) => (b.regs || 0) - (a.regs || 0)).slice(0, 5);
    render();
    if (location.hash) fromHash();
  })
  .catch(err => {
    console.error(err);
    $('view').innerHTML = `<div class="empty"><p>Could not load the events (${esc(err.message)}).</p><p>If you opened this file directly from disk, run a local server instead, for example <code>npx serve .</code></p></div>`;
  });
})();
