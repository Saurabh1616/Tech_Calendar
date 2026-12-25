#!/usr/bin/env node
/*
 * Pulls new 2027 tech events from public sources and writes data/auto-events.json.
 * Sources: Unstop (hackathons, mostly India), Devpost and HackerEarth (hackathons, global/online), MLH and Hack Club (student hackathons),
 * CTFtime (security contests), dev.events (conferences, RSS).
 * - Never touches data/events.json (the hand-checked list).
 * - Skips anything that duplicates a hand-checked event.
 * - If a source fails, its events from the last successful run are kept.
 * Run locally: node scripts/sync-events.mjs   (Node 21+)
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const YEAR = 2027;
const Y0 = `${YEAR}-01-01`, Y1 = `${YEAR}-12-31`;
const CURATED = new URL('../data/events.json', import.meta.url);
const OUT = new URL('../data/auto-events.json', import.meta.url);
const UA = 'Mozilla/5.0 (compatible; TechCalendar2027-sync/1.0; +https://github.com)';
const MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const INDIA = /\b(india|bengaluru|bangalore|mumbai|delhi|new delhi|noida|gurugram|gurgaon|hyderabad|chennai|pune|kolkata|ahmedabad|jaipur|kochi|goa|bhubaneswar|chandigarh|indore|lucknow|coimbatore|vizag|visakhapatnam|nagpur|mysuru|mysore|thiruvananthapuram|vellore|manipal|bhopal|surat|vadodara|patna|ranchi|dehradun|greater noida)\b/i;

const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const hash = s => createHash('sha1').update(String(s)).digest('hex').slice(0, 10);
const strip = s => String(s ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
const norm = s => strip(s).toLowerCase().replace(/\b(20\d\d|'?2[67])\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const overlaps2027 = e => e.start <= Y1 && e.end >= Y0;
const regionOf = (city, country) => /online/i.test(city) ? 'online' : (/india/i.test(country) || INDIA.test(city)) ? 'in' : 'intl';

const TAGS = [
  [/\b(ai|ml|machine learning|artificial intelligence|genai|llm|deep learning|agents?)\b/i, 'ai'],
  [/secur|cyber|ctf|hacker/i, 'security'], [/cloud|kubernetes|devops|serverless|aws|azure/i, 'cloud'],
  [/\bweb\b|frontend|javascript|react|php|wordpress|drupal|laravel/i, 'web'], [/data|analytics|database|postgres|sql/i, 'data'],
  [/hardware|iot|embedded|robot|electronics|semiconductor/i, 'hardware'], [/gam(e|ing)/i, 'gaming'],
  [/startup|entrepreneur|founder|product/i, 'startup'], [/open ?source|linux|python|rust|golang|\bgo\b/i, 'opensource'],
  [/fintech|blockchain|web3|crypto|defi/i, 'fintech'], [/health|medical/i, 'health'], [/social good|sustainab|climate|education/i, 'social'],
];
const tagsFor = text => [...new Set(TAGS.filter(([re]) => re.test(text)).map(([, t]) => t))].slice(0, 4);

// Optional card details. Empty values are left out so the JSON stays small.
const img = u => { const s = String(u || '').replace(/^\/\//, 'https://'); return s.startsWith('https://') ? s : ''; };
const extras = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
export function unstopPrize(prizes) {
  let cash = (prizes || []).filter(p => p.cash > 0 && p.currencyCode);
  const pool = cash.find(p => /total|pool/i.test(p.rank));
  if (pool) cash = [pool]; // a "total" row already includes the ranks
  if (!cash.length || new Set(cash.map(p => p.currencyCode)).size > 1) return '';
  const sum = cash.reduce((n, p) => n + Number(p.cash), 0), cur = cash[0].currencyCode;
  return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(sum);
}
// shortcut: fixed, rough rupee rates, good enough for a "prize above X" filter; fetch live rates if exact amounts ever matter.
const RATES = [[/CAD|CA\$/, 65], [/AUD|A\$/, 60], [/SGD|S\$/, 70], [/₹|INR/, 1], [/€|EUR/, 105], [/£|GBP/, 120], [/\$|USD/, 90]];
export const inRupees = prize => Math.round((RATES.find(([re]) => re.test(prize))?.[1] || 0) * Number(String(prize || '').replace(/[^\d.]/g, '')));

// Who runs it: 'college', 'company', or '' when the listing doesn't make it clear. `type` is Unstop's organisation_type.
const COLLEGE = /\b(colleges?|institut\w*|universit\w*|school|vidyapeeth|vidyalaya|polytechnic|iit|iiit|nit|iim|bits|vit|srm)\b/i;
const GROUP = /communit|society|association|foundation|\b(clubs?|squad|social|chapter)\b/i;
const COMPANY = /\b(inc|llc|ltd|limited|pvt|corp|technologies|networks|labs|amazon|aws|google|microsoft|cognizant|twilio|stripe|nebius)\b/i;
export const hostOf = (org, type) => COLLEGE.test(org) || [2, 3, 5, 7].includes(+type) ? 'college' : GROUP.test(org) ? '' : +type === 1 || COMPANY.test(org) ? 'company' : '';
// Unstop marks pre-placement interviews (PPI) and offers (PPO) on each prize.
export const hiring = prizes => [['pre_placement_internship', 'PPI'], ['pre_placement_opportunity', 'PPO']].filter(([k]) => (prizes || []).some(p => p[k])).map(([, l]) => l).join(', ');

async function get(url, as = 'json') {
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: as === 'json' ? 'application/json' : 'application/rss+xml, text/xml' }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
    return as === 'json' ? r.json() : r.text();
  } finally { clearTimeout(t); }
}

/* ---------------- Unstop ---------------- */
export function parseUnstop(items) {
  const out = [];
  for (const it of items || []) {
    const day = String(it.end_date || '').slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue;
    const reg = it.regnRequirements || {};
    const online = String(it.region || '').toLowerCase() === 'online';
    const addr = it.address_with_country_logo || {};
    const city = online ? 'Online' : strip(addr.city) || 'India';
    const country = online ? 'Online' : strip(addr.country?.name || addr.country) || 'India';
    const org = strip(it.organisation?.name);
    const bits = [org && `By ${org}.`, online ? 'Online.' : String(it.region).toLowerCase() === 'hybrid' ? 'Hybrid.' : '',
      reg.end_regn_dt ? `Registration closes ${String(reg.end_regn_dt).slice(0, 10)}.` : '',
      reg.min_team_size && reg.max_team_size ? `Teams of ${reg.min_team_size === reg.max_team_size ? reg.max_team_size : reg.min_team_size + ' to ' + reg.max_team_size}.` : '',
      'Date shown is the end date listed on Unstop.'].filter(Boolean);
    out.push({
      id: 'u' + (it.id || hash(it.title)), name: strip(it.title), city, country, region: regionOf(city, country),
      start: day, end: day, type: 'hackathon', tags: tagsFor(it.title + ' ' + (it.filters || []).map(f => f.name).join(' ')),
      note: bits.join(' '), url: it.seo_url || (it.public_url ? 'https://unstop.com/' + String(it.public_url).replace(/^\//, '') : 'https://unstop.com/hackathons'),
      status: 'auto', source: 'Unstop',
      ...extras({ img: img(it.logoUrl2), org, regs: it.registerCount, prize: unstopPrize(it.prizes), closes: String(reg.end_regn_dt || '').slice(0, 10), fee: it.isPaid, hiring: hiring(it.prizes) }),
    });
  }
  return out;
}
async function fromUnstop() {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const j = await get(`https://unstop.com/api/public/opportunity/search-result?opportunity=hackathons&oppstatus=open&per_page=50&page=${page}`);
    const items = j?.data?.data || [];
    all.push(...parseUnstop(items));
    if (!j?.data?.next_page_url || !items.length) break;
  }
  return all;
}

// The poster, the host's type and the organiser's website are only on each hackathon's own record.
export const unstopArt = j => img((j?.data?.competition?.banner_mobile || j?.data?.competition?.mobile_banner)?.image_url);
// Organisers type their website by hand, so accept only a plain web address and skip chat groups.
export function website(u) {
  const s = String(u || '').trim(); if (!s || /\s/.test(s)) return '';
  try { const x = new URL(/^https?:/i.test(s) ? s : 'https://' + s); return x.hostname.includes('.') && !/(^|\.)(unstop\.com|whatsapp\.com|t\.me|discord\.gg)$/.test(x.hostname) ? x.href : ''; } catch { return ''; }
}
export function unstopDetails(j, id) {
  const c = j?.data?.competition || {};
  // apply: the sign-up form itself. regn_url is set when the organiser takes sign-ups somewhere else.
  return extras({ art: unstopArt(j), host: hostOf(strip(c.organisation?.name), c.organisation?.organisation_type), site: website(c.web_url), apply: website(c.regn_url) || `https://unstop.com/competitions/${id}/register` });
}
// dev.events pages only link to the real event page, or show it in a frame, so use that address.
export const outbound = html => website(String(html).match(/(?:<a class="has-text-grey-light"|<iframe title="embedded event's website"[^>]*?)\s+(?:href|src)="(https?:[^"]+)"/)?.[1].replace(/&amp;/g, '&'));

// Both lookups are one request per event, so what the last run found is reused.
async function addDetails(events, prev) {
  const known = new Map(prev.map(e => [e.id, e]));
  const todo = [];
  for (const e of events) {
    const old = known.get(e.id) || {};
    if (e.source === 'Unstop') { const { art, host, site, apply } = old; Object.assign(e, extras({ art, host, site, apply })); if (!apply) todo.push(e); }
    if (e.source === 'dev.events') { if (old.url && !old.url.includes('//dev.events/')) e.url = old.url; else if (e.url.includes('//dev.events/')) todo.push(e); }
  }
  const total = todo.length; let failed = 0;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let e; (e = todo.pop());) {
      try {
        if (e.source === 'Unstop') Object.assign(e, unstopDetails(await get('https://unstop.com/api/public/competition/' + e.id.slice(1)), e.id.slice(1)));
        else e.url = outbound(await get(e.url, 'text')) || e.url;
      } catch { failed++; }
    }
  }));
  console.log(`Details: ${total} looked up, ${failed} failed`);
}

// Does the organiser's own site take sign-ups for this event? Not if it sends people back to Unstop, never mentions registering,
// or never names the event (a college's homepage, say). The name is compared without its subtitle and edition number.
const plain = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function takesSignups(text, name) {
  const short = plain(plain(name.split(/[–—:|(]| - /)[0]).replace(/( (\d+k?\d*|v\d+|season|edition|hackathon))+$/, ''));
  return !/unstop\.com/i.test(text) && /regist|sign[ -]?up|apply now/i.test(text) && short.length > 2 && ` ${plain(text)} `.includes(` ${short} `);
}
async function checkSites(events, prev) {
  const before = new Map(prev.map(e => [e.id, e.own])), bySite = Map.groupBy(events.filter(e => e.source === 'Unstop' && e.site), e => e.site);
  const todo = [...bySite.keys()], total = todo.length; let failed = 0;
  await Promise.all(Array.from({ length: 10 }, async () => {
    for (let site; (site = todo.pop());) {
      let text;
      try {
        // Many of these sites draw their links with JavaScript, so read the site's own scripts too.
        const html = await get(site, 'text');
        const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map(m => new URL(m[1], site)).filter(u => u.origin === new URL(site).origin).slice(0, 12);
        text = [html, ...await Promise.all(scripts.map(u => get(u, 'text')))].join('\n');
      } catch { failed++; }
      // Unreadable today: keep yesterday's answer.
      for (const e of bySite.get(site)) if (text === undefined ? before.get(e.id) : takesSignups(text, e.name)) e.own = true;
    }
  }));
  console.log(`Organiser sites: ${total} checked, ${failed} unreadable, ${events.filter(e => e.own).length} events link there first`);
}

/* ---------------- Devpost ---------------- */
const mon = s => MON.indexOf(String(s).slice(0, 3).toLowerCase()) + 1;
export function parseDevpostDates(s) {
  // "Dec 19, 2026 - Jan 18, 2027" | "Jan 25 - Feb 11, 2027" | "Mar 3 - 5, 2027" | "Feb 11, 2027"
  const [L, R] = String(s).split(/\s+[-–]\s+/);
  const r = (R || L).match(/(?:([A-Za-z]{3,9})\s+)?(\d{1,2}),\s*(\d{4})/);
  const l = L.match(/([A-Za-z]{3,9})\s+(\d{1,2})(?:,\s*(\d{4}))?/);
  if (!r || !l) return null;
  const ry = +r[3], rm = r[1] ? mon(r[1]) : mon(l[1]), lm = mon(l[1]);
  if (!rm || !lm) return null;
  const ly = l[3] ? +l[3] : (lm > rm ? ry - 1 : ry);
  return { start: iso(ly, lm, +l[2]), end: iso(ry, rm, +r[2]) };
}
export function parseDevpost(list) {
  const out = [];
  for (const h of list || []) {
    const d = parseDevpostDates(h.submission_period_dates); if (!d) continue;
    const raw = strip(h.displayed_location?.location) || 'Online';
    const hybrid = /\+\s*online/i.test(raw);
    const loc = raw.replace(/\s*\+\s*online/i, '').trim() || 'Online';
    const online = /^online$/i.test(loc);
    const parts = loc.split(',').map(x => x.trim()).filter(Boolean);
    const city = online ? 'Online' : parts[0];
    const country = online ? 'Online' : INDIA.test(loc) ? 'India' : parts.length > 1 ? parts[parts.length - 1] : '';
    const themes = (h.themes || []).map(t => t.name).join(', ');
    const prize = strip(h.prize_amount);
    out.push({
      id: 'd' + (h.id || hash(h.url)), name: strip(h.title), city, country, region: regionOf(city, country),
      start: d.start, end: d.end, type: 'hackathon', tags: tagsFor(h.title + ' ' + themes),
      note: [online ? 'Online.' : `${loc}${hybrid ? ' and online' : ''}.`, 'Dates are the submission period.', prize && prize !== '$0' ? `Prizes ${prize}.` : '', themes && `Themes: ${themes}.`].filter(Boolean).join(' '),
      url: h.url, status: 'auto', source: 'Devpost',
      ...extras({ img: img(h.thumbnail_url), org: strip(h.organization_name), host: hostOf(strip(h.organization_name)), regs: h.registrations_count, prize: /[1-9]/.test(prize) ? prize : '', closes: d.end }),
    });
  }
  return out;
}
async function fromDevpost() {
  const all = [];
  for (let page = 1; page <= 40; page++) {
    const j = await get(`https://devpost.com/api/hackathons?status[]=upcoming&status[]=open&page=${page}`);
    const list = j?.hackathons || [];
    all.push(...parseDevpost(list));
    if (list.length < (j?.meta?.per_page || 9)) break;
  }
  return all;
}

/* ---------------- HackerEarth ---------------- */
export const parseHackerEarth = list => (list || []).filter(h => /\/hackathon\//.test(h.url) && h.start_tz && h.end_tz).map(h => ({
  id: 'h' + hash(h.url), name: strip(h.title), city: 'Online', country: 'Online', region: 'online', start: h.start_tz.slice(0, 10), end: h.end_tz.slice(0, 10),
  type: 'hackathon', tags: tagsFor(h.title + ' ' + h.description), note: 'Online. Dates are the submission period.', url: h.url, status: 'auto', source: 'HackerEarth',
  ...extras({ img: img(h.thumbnail), art: img(h.cover_image), closes: h.end_tz.slice(0, 10), host: h.college ? 'college' : 'company' }),
}));
const fromHackerEarth = async () => parseHackerEarth((await get('https://www.hackerearth.com/chrome-extension/events/')).response);

/* ---------------- MLH ---------------- */
const countryName = new Intl.DisplayNames('en', { type: 'region' });
export const parseMlh = list => (list || []).filter(h => h.startsAt && h.endsAt).map(h => {
  const online = h.formatType === 'digital', a = h.venueAddress || {};
  const city = online ? 'Online' : strip(a.city) || strip(h.location).split(',')[0], country = online ? 'Online' : /^[A-Z]{2}$/.test(a.country) ? countryName.of(a.country) : strip(a.country);
  return {
    id: 'm' + hash(h.id), name: strip(h.name), city, country, region: regionOf(city, country), start: h.startsAt.slice(0, 10), end: h.endsAt.slice(0, 10),
    type: 'hackathon', tags: tagsFor(h.name), note: `Student hackathon in the MLH ${YEAR} season. ${online ? 'Online' : 'In person'}.`,
    url: website(h.websiteUrl) || 'https://www.mlh.com/events/' + h.slug, status: 'auto', source: 'MLH', ...extras({ img: img(h.logoUrl), art: img(h.backgroundUrl), host: 'college' }),
  };
});
async function fromMlh() {
  const all = [];
  for (let page = 1; page <= 10; page++) {
    const html = await get(`https://www.mlh.com/seasons/${YEAR}/events?upcoming_page=${page}`, 'text');
    const list = JSON.parse(html.match(/<script data-page="app" type="application\/json">([\s\S]*?)<\/script>/)[1]).props.upcomingEvents;
    all.push(...parseMlh(list));
    if (list.length < 24) break;
  }
  return all;
}

/* ---------------- Hack Club ---------------- */
export const parseHackClub = list => (list || []).filter(h => h.start && h.end && (h.virtual || h.city)).map(h => {
  const city = h.virtual ? 'Online' : strip(h.city), country = h.virtual ? 'Online' : strip(h.country);
  return {
    id: 'c' + hash(h.id), name: strip(h.name), city, country, region: regionOf(city, country), start: h.start.slice(0, 10), end: h.end.slice(0, 10),
    type: 'hackathon', tags: tagsFor(h.name), note: `High school hackathon. ${h.virtual ? 'Online' : 'In person'}.`,
    url: website(h.website), status: 'auto', source: 'Hack Club', ...extras({ img: img(h.logo), art: img(h.banner) }),
  };
});
const fromHackClub = async () => parseHackClub(await get('https://hackathons.hackclub.com/api/events/upcoming'));

/* ---------------- CTFtime ---------------- */
export const parseCtftime = list => (list || []).map(h => {
  const org = (h.organizers || []).map(o => strip(o.name)).join(', ');
  const place = h.onsite ? strip(h.location) : '', city = place || (h.onsite ? 'In person' : 'Online');
  return {
    id: 'f' + h.id, name: strip(h.title), city, country: h.onsite ? '' : 'Online', region: regionOf(city, place), start: h.start.slice(0, 10), end: h.finish.slice(0, 10),
    type: 'hackathon', tags: ['security'], note: `${h.format} security contest (CTF). ${h.onsite ? 'In person' : 'Online'}.${h.restrictions && h.restrictions !== 'Open' ? ` Entry: ${h.restrictions}.` : ''}`,
    url: website(h.url) || h.ctftime_url, status: 'auto', source: 'CTFtime', ...extras({ img: img(h.logo), org, host: hostOf(org) }),
  };
});
const fromCtftime = async () => parseCtftime(await get(`https://ctftime.org/api/v1/events/?limit=300&start=${Date.parse(Y0) / 1000}&finish=${Date.parse(Y1) / 1000}`));

/* ---------------- dev.events (RSS) ---------------- */
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
export function parseDevEvents(xml) {
  const out = [];
  const items = String(xml).match(/<item>[\s\S]*?<\/item>/g) || [];
  for (const it of items) {
    const tag = n => { const m = it.match(new RegExp(`<${n}>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</${n}>`)); return m ? strip(m[1]) : ''; };
    const cats = [...it.matchAll(/<category>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/category>/g)].map(m => strip(m[1]));
    const title = tag('title'), link = tag('link'), desc = tag('description');
    if (!title || /masterclass|crash course|workshop/i.test(title + ' ' + cats.join(' '))) continue;
    const m = desc.match(new RegExp(`happening on (${MONTHS}) (\\d{1,2}), (\\d{4})(?: in ([^.]+?))?(?:, Online)?\\.`));
    if (!m) continue;
    const day = iso(+m[3], MONTHS.split('|').indexOf(m[1]) + 1, +m[2]);
    const parts = (m[4] || 'Online').split(',').map(s => s.trim()).filter(Boolean);
    const city = parts[0] || 'Online';
    const country = city === 'Online' ? 'Online' : parts.length >= 3 ? parts[parts.length - 2] : parts[1] || '';
    out.push({
      id: 'v' + hash(link || title), name: title, city, country, region: regionOf(city, country),
      start: day, end: day, type: /meetup|community|devfest|wordcamp|global .* nights/i.test(title + ' ' + cats.join(' ')) ? 'community' : 'conference',
      tags: tagsFor(title + ' ' + cats.join(' ')), note: `${cats.join(', ')}${cats.length ? '. ' : ''}Start date from dev.events; check the event page for the full schedule.`,
      url: link.startsWith('http') ? link : 'https://dev.events/conferences/' + link, status: 'auto', source: 'dev.events',
    });
  }
  return out;
}
const fromDevEvents = async () => parseDevEvents(await get('https://dev.events/rss.xml', 'text'));

/* ---------------- merge ---------------- */
export function dedupe(list, curated) {
  const curatedKeys = curated.map(e => ({ k: norm(e.name), s: e.start, e: e.end }));
  const near = (a, b) => Math.abs(new Date(a) - new Date(b)) <= 45 * 864e5;
  const isCurated = e => { const k = norm(e.name); return k.length > 3 && curatedKeys.some(c => (c.k === k || (k.length > 8 && (c.k.includes(k) || k.includes(c.k)))) && (near(c.s, e.start) || near(c.e, e.end))); };
  // The same event on two sites ("DotSlash 10.0" and "DotSlash 10.0 – Beyond the Binary"): the source read first wins.
  const same = (a, b) => a === b || (Math.min(a.length, b.length) > 9 && (a.startsWith(b + ' ') || b.startsWith(a + ' ')));
  const elsewhere = e => out.some(o => o.source !== e.source && same(norm(o.name), norm(e.name)) && (near(o.start, e.start) || near(o.end, e.end)));
  const seen = new Set(), out = [];
  for (const e of list) {
    if (!e.name || !overlaps2027(e) || e.start > e.end || isCurated(e)) continue;
    const k = norm(e.name) + '|' + e.start.slice(0, 7);
    if (seen.has(k) || elsewhere(e)) continue;
    seen.add(k); out.push(e);
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name));
}

// Unstop only lists hackathons that still take sign-ups. Keep the ones that closed until they are over.
export const keepClosed = (prev, got, today) => {
  const ids = new Set(got.map(e => e.id));
  return prev.filter(e => e.source === 'Unstop' && !ids.has(e.id) && e.closes <= today && e.end >= today);
};

async function main() {
  const curated = JSON.parse(await readFile(CURATED, 'utf8')).events;
  let prev = { events: [], sources: {} };
  try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch {}
  const sources = { Unstop: fromUnstop, Devpost: fromDevpost, HackerEarth: fromHackerEarth, MLH: fromMlh, 'Hack Club': fromHackClub, CTFtime: fromCtftime, 'dev.events': fromDevEvents };
  const collected = [], report = {};
  for (const [name, fn] of Object.entries(sources)) {
    try {
      const got = await fn();
      collected.push(...got);
      if (name === 'Unstop') collected.push(...keepClosed(prev.events || [], got, new Date().toISOString().slice(0, 10)));
      report[name] = { ok: true, fetched: got.length, at: new Date().toISOString() };
      console.log(`✓ ${name}: ${got.length} events`);
    } catch (err) {
      const kept = (prev.events || []).filter(e => e.source === name);
      collected.push(...kept);
      report[name] = { ok: false, error: String(err.message || err), kept: kept.length, lastOk: prev.sources?.[name]?.lastOk || prev.sources?.[name]?.at || null };
      console.warn(`✗ ${name} failed (${err.message}); kept ${kept.length} from last run`);
    }
    if (report[name].ok) report[name].lastOk = report[name].at;
  }
  const events = dedupe(collected, curated);
  await addDetails(events, prev.events || []);
  await checkSites(events, prev.events || []);
  for (const e of events) { const n = inRupees(e.prize); if (n) e.cash = n; }
  const body = { updated: new Date().toISOString().slice(0, 10), sources: report, events };
  // Only rewrite when the events changed, so the daily run doesn't make empty commits.
  if (JSON.stringify(prev.events) === JSON.stringify(events)) { console.log('No changes to events.'); return; }
  await writeFile(OUT, JSON.stringify(body, null, 1) + '\n');
  console.log(`Wrote ${events.length} auto-imported events for ${YEAR}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(e => { console.error(e); process.exit(1); });
