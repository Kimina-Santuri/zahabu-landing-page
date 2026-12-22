// Staff calendar for admin.zahabu.co.ke/calendar (migration 0015): events and who's working them, staff-made
// categories with colours, repeating events with "this date only" changes, the Tracker's crew work dates shown
// alongside (read-only here), and a private .ics feed for phone calendars at zahabu.co.ke/api/calendar/<key>.ics.
// Dates are Nairobi dates and times (UTC+3 all year, no daylight saving).
// Google Calendar (migration 0016): one way, Google → here. Every 15 minutes (and on "Sync now") the Worker reads the
// calendar's private iCal address (secret GOOGLE_CALENDAR_ICS) and keeps its dates; they show read-only in the
// "Google Calendar" category, in every view, the day pop-up, the Tracker join and the phone feed.

import {parseIcs, expandIcs} from './google-ics.mjs';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const COLOR = /^#[0-9a-f]{6}$/i;
const REPEATS = ['none', 'weekly', 'fortnightly', 'monthly'];
const MAX_RANGE_DAYS = 400;
const GOOGLE_BACK = 90, GOOGLE_AHEAD = 400, GOOGLE_MAX = 4000;

export const realDate = s => typeof s === 'string' && DATE.test(s) && new Date(s + 'T12:00:00Z').toISOString().slice(0, 10) === s;
export const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400000);
export const nairobiToday = (now = Date.now()) => new Date(now + 3 * 3600000).toISOString().slice(0, 10);

// Every date a series happens on inside [from, to] (before skips and changes).
export function seriesDates(ev, from, to) {
  const out = [];
  const last = ev.repeat_until && ev.repeat_until < to ? ev.repeat_until : to;
  if (ev.repeat === 'none') {
    const end = ev.end_date || ev.start_date;
    if (ev.start_date <= to && end >= from) out.push(ev.start_date);
    return out;
  }
  if (ev.repeat === 'weekly' || ev.repeat === 'fortnightly') {
    const step = ev.repeat === 'weekly' ? 7 : 14;
    let d = ev.start_date;
    if (d < from) d = addDays(d, Math.ceil(daysBetween(d, from) / step) * step);
    for (; d <= last && out.length < 400; d = addDays(d, step)) out.push(d);
    return out;
  }
  if (ev.repeat === 'monthly') {  // same day of the month; months without that day are left out
    const day = Number(ev.start_date.slice(8));
    let y = Number(ev.start_date.slice(0, 4)), m = Number(ev.start_date.slice(5, 7));
    const fy = Number(from.slice(0, 4)), fm = Number(from.slice(5, 7));
    if (y * 12 + m < fy * 12 + fm) { y = fy; m = fm; }
    for (let i = 0; i < 40; i++, m++) {
      if (m > 12) { m = 1; y++; }
      const d = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      if (d > last) break;
      if (realDate(d) && d >= from && d >= ev.start_date) out.push(d);
    }
  }
  return out;
}

const parseCrew = s => { try { const c = JSON.parse(s || '[]'); return Array.isArray(c) ? c : []; } catch { return []; } };

// Occurrences inside [from, to], with "this date only" changes applied and skipped dates left out.
export function expand(events, changes, from, to) {
  const byKey = new Map(changes.map(c => [`${c.event_id}|${c.date}`, c]));
  const items = [];
  for (const ev of events) {
    for (const date of seriesDates(ev, from, to)) {
      const c = byKey.get(`${ev.id}|${date}`);
      if (c?.skipped) continue;
      const pick = (k) => c && c[k] !== null && c[k] !== undefined ? c[k] : ev[k];
      const allDay = Boolean(pick('all_day'));
      items.push({
        key: `${ev.id}|${date}`, eventId: ev.id, date, endDate: ev.repeat === 'none' && ev.end_date ? ev.end_date : null,
        title: pick('title'), categoryId: ev.category_id, allDay,
        startTime: allDay ? null : pick('start_time'), endTime: allDay ? null : pick('end_time'),
        place: pick('place') || '', notes: pick('notes') || '', crew: parseCrew(pick('crew')),
        repeat: ev.repeat, changed: Boolean(c),
      });
    }
  }
  return sortItems(items);
}
const sortItems = items => items.sort((a, b) => a.date.localeCompare(b.date) || (a.allDay === b.allDay ? (a.startTime || '').localeCompare(b.startTime || '') : a.allDay ? -1 : 1) || a.title.localeCompare(b.title));

// ---------- Google Calendar ----------
const fnv = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
export const googleUrls = env => String(env.GOOGLE_CALENDAR_ICS || '').split(/\s+/).map(u => u.replace(/^webcals?:\/\//i, 'https://')).filter(u => /^https:\/\/[^\s]+$/i.test(u));
// Occurrences (from expandIcs) → the stored form: events once each, dates as short rows.
export function packGoogle(occ) {
  const ev = [], idx = new Map(), o = [];
  for (const x of occ) {
    const id = fnv(x.uid), k = `${id}|${x.title}|${x.place}|${x.notes}`;
    if (!idx.has(k)) { idx.set(k, ev.length); ev.push([id, x.title, x.place, x.notes]); }
    o.push([idx.get(k), x.date, x.endDate || '', x.allDay ? 1 : 0, x.startTime || '', x.endTime || '']);
  }
  return {e: ev, o};
}
export function googleItems(data, categoryId, from, to) {
  const out = [];
  for (const [i, date, endDate, allDay, startTime, endTime] of data?.o || []) {
    if (date > to || (endDate || date) < from) continue;
    const [id, title, place, notes] = data.e[i];
    out.push({key: `g-${id}|${date}|${startTime}`, eventId: `g-${id}`, date, endDate: endDate || null, title, categoryId, allDay: Boolean(allDay),
      startTime: allDay ? null : startTime, endTime: allDay ? null : (endTime || null), place, notes, crew: [], repeat: 'none', changed: false, google: true});
  }
  return out;
}

// ---------- Checking what staff send ----------
const str = (v, max) => typeof v === 'string' ? v.trim().slice(0, max) : '';
function cleanCrew(list) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length > 40) return null;
  const out = [];
  for (const p of list) {
    const name = str(p?.name, 80), role = str(p?.role, 60);
    if (!name && !role) continue;
    if (!name) return null;
    out.push({name, role});
  }
  return out;
}
export function cleanEvent(b, categoryIds) {
  if (!b || typeof b !== 'object') return {error: 'Expected an event.'};
  const title = str(b.title, 120);
  if (!title) return {error: 'Give the event a name.'};
  const categoryId = Number(b.categoryId);
  if (!categoryIds.includes(categoryId)) return {error: 'Choose a category.'};
  if (!realDate(b.startDate)) return {error: 'Choose a real date.'};
  const repeat = REPEATS.includes(b.repeat) ? b.repeat : 'none';
  let endDate = null;
  if (b.endDate && repeat === 'none') {
    if (!realDate(b.endDate) || b.endDate < b.startDate) return {error: 'The last day can’t be before the first.'};
    if (daysBetween(b.startDate, b.endDate) > 31) return {error: 'An event can last up to a month. Use Repeat for regular dates.'};
    if (b.endDate !== b.startDate) endDate = b.endDate;
  }
  let repeatUntil = null;
  if (repeat !== 'none' && b.repeatUntil) {
    if (!realDate(b.repeatUntil) || b.repeatUntil < b.startDate) return {error: '“Repeat until” must be on or after the first date.'};
    repeatUntil = b.repeatUntil;
  }
  const allDay = b.allDay !== false;
  let startTime = null, endTime = null;
  if (!allDay) {
    if (!TIME.test(b.startTime || '')) return {error: 'Give a start time, or tick “All day”.'};
    startTime = b.startTime;
    if (b.endTime) { if (!TIME.test(b.endTime)) return {error: 'That end time isn’t a time.'}; endTime = b.endTime; }
  }
  const crew = cleanCrew(b.crew);
  if (!crew) return {error: 'Each person working needs a name (40 people at most).'};
  return {value: {title, categoryId, startDate: b.startDate, endDate, allDay, startTime, endTime,
    place: str(b.place, 120), notes: str(b.notes, 4000), crew, repeat, repeatUntil}};
}
function cleanChange(b) {
  if (b.skipped === true) return {value: {skipped: 1}};
  const v = {skipped: 0, title: null, all_day: null, start_time: null, end_time: null, place: null, notes: null, crew: null};
  if (b.title !== undefined) { v.title = str(b.title, 120); if (!v.title) return {error: 'Give the event a name.'}; }
  if (b.allDay !== undefined) {
    v.all_day = b.allDay === false ? 0 : 1;
    if (!v.all_day) {
      if (!TIME.test(b.startTime || '')) return {error: 'Give a start time, or tick “All day”.'};
      v.start_time = b.startTime;
      if (b.endTime) { if (!TIME.test(b.endTime)) return {error: 'That end time isn’t a time.'}; v.end_time = b.endTime; }
    }
  }
  if (b.place !== undefined) v.place = str(b.place, 120);
  if (b.notes !== undefined) v.notes = str(b.notes, 4000);
  if (b.crew !== undefined) { const c = cleanCrew(b.crew); if (!c) return {error: 'Each person working needs a name (40 people at most).'}; v.crew = JSON.stringify(c); }
  return {value: v};
}

// ---------- Phone feed (.ics) ----------
const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
function fold(line) {  // lines at most 75 bytes; continuation lines start with a space
  const enc = new TextEncoder(); const out = []; let cur = '';
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ''; }
    cur += ch;
  }
  out.push(cur);
  return out.join('\r\n ');
}
const compact = d => d.replace(/-/g, '');
function utcStamp(date, time, plusHours = 0) {  // Nairobi date + time → UTC 20261222T170000Z
  const t = Date.parse(`${date}T${time}:00Z`) - 3 * 3600000 + plusHours * 3600000;
  return new Date(t).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
}
// ---------- Tracker crew dates ----------
// Each Tracker work date (event name + lead + supports) is joined to the calendar event it belongs to: same date and
// a matching name ("RNB LIVE" ↔ "RnB Live", "Interludes" ↔ "Textures / Interlude", "Jirani + Munyu" ↔ "Jirani").
// Matched: the crew shows on that event. Not matched: it shows as its own entry, named after the Tracker's event,
// coloured like a calendar event with the same name on any date (e.g. past weekly nights), else in ink.
const BLANK = /^(n\/?a|none|-+|tbc|tba)$/i;
const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '').replace(/s$/, '');
const parts = t => [t, ...String(t || '').split(/[\/+&,]|\bx\b|\bw\//i)].map(norm).filter(p => p.length >= 3);
export const sameName = (a, b) => { const A = parts(a), B = parts(b); return A.some(x => B.some(y => x === y || (x.length >= 5 && y.length >= 5 && (x.includes(y) || y.includes(x))))); };
export function trackerPeople(w) {
  const lead = BLANK.test(String(w.lead || '').trim()) ? '' : String(w.lead || '').trim();
  return [...(lead ? [{name: lead, role: 'Lead tech'}] : []), ...(w.supports || []).map(n => String(n).trim()).filter(n => n && !BLANK.test(n)).map(name => ({name, role: 'Support'}))];
}
export function mergeTracker(items, crewDays, knownTitles = []) {
  const rest = [];
  // Every Tracker date in full (for the day pop-up), whether or not it joined an event.
  const tracker = crewDays.map(w => ({date: w.date, eventName: String(w.eventName || '').trim(), workType: w.workType, status: w.status,
    notes: w.notes || '', approvedBy: w.approvedBy || '', people: trackerPeople(w)}));
  for (const w of crewDays) {
    const people = trackerPeople(w);
    const name = String(w.eventName || '').trim();
    const match = name && items.find(it => it.date === w.date && !it.endDate && !it.tracker && sameName(it.title, name));
    if (match) { match.tracker = people; continue; }
    const like = name && knownTitles.find(k => sameName(k.title, name));
    rest.push({...w, eventName: name, people, categoryId: like ? like.categoryId : null});
  }
  return {items, crew: rest, tracker};
}

export function buildIcs(items, crewDays, categories, stamp = new Date()) {
  const cat = new Map(categories.map(c => [c.id, c.name]));
  const now = stamp.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Zahabu//Staff calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Zahabu staff', 'X-WR-TIMEZONE:Africa/Nairobi', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const it of items) {
    L.push('BEGIN:VEVENT', `UID:${it.eventId}-${compact(it.date)}${it.google && it.startTime ? '-' + it.startTime.replace(':', '') : ''}@zahabu.co.ke`, `DTSTAMP:${now}`);
    if (it.allDay) {
      L.push(`DTSTART;VALUE=DATE:${compact(it.date)}`, `DTEND;VALUE=DATE:${compact(addDays(it.endDate || it.date, 1))}`);
    } else {
      L.push(`DTSTART:${utcStamp(it.date, it.startTime)}`);
      let endDay = it.endDate || it.date;
      if (it.endTime) { if (it.endTime <= it.startTime && !it.endDate) endDay = addDays(endDay, 1); L.push(`DTEND:${utcStamp(endDay, it.endTime)}`); }
      else L.push(`DTEND:${utcStamp(it.date, it.startTime, 3)}`);  // no end time: shown as three hours
    }
    L.push(`SUMMARY:${icsText(it.title)}`);
    if (cat.get(it.categoryId)) L.push(`CATEGORIES:${icsText(cat.get(it.categoryId))}`);
    if (it.place) L.push(`LOCATION:${icsText(it.place)}`);
    const working = [...it.crew, ...(it.tracker || [])].map(p => p.role ? `${p.name} (${p.role})` : p.name).join(', ');
    if (working) L.push(`DESCRIPTION:${icsText('Working: ' + working)}`);
    L.push('END:VEVENT');
  }
  for (const w of crewDays) {
    const people = w.people || trackerPeople(w);
    const names = people.map(p => `${p.name} (${p.role === 'Lead tech' ? 'lead' : 'support'})`).join(', ');
    L.push('BEGIN:VEVENT', `UID:crew-${compact(w.date)}@zahabu.co.ke`, `DTSTAMP:${now}`,
      `DTSTART;VALUE=DATE:${compact(w.date)}`, `DTEND;VALUE=DATE:${compact(addDays(w.date, 1))}`,
      `SUMMARY:${icsText(w.eventName || 'Crew booked')}`, `CATEGORIES:${icsText((w.categoryId && cat.get(w.categoryId)) || 'Tracker')}`,
      `DESCRIPTION:${icsText(`Working: ${names || 'no names'}${w.status && w.status !== 'Completed' ? ' · ' + w.status : ''}`)}`, 'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  return L.map(fold).join('\r\n') + '\r\n';
}

export function createCalendar({json}) {
  const now = () => new Date().toISOString();
  const sameOrigin = (request, url) => request.headers.get('origin') === url.origin && request.headers.get('sec-fetch-site') !== 'cross-site';

  const categories = async env => (await env.DB.prepare('SELECT id, name, color, sort FROM cal_categories ORDER BY sort, id').all()).results;
  async function eventsIn(env, from, to) {
    // Candidates: anything starting by `to` that hasn't stopped repeating before `from` (one-offs filtered by expand).
    const events = (await env.DB.prepare(`SELECT * FROM cal_events WHERE start_date <= ? AND (repeat <> 'none' AND (repeat_until IS NULL OR repeat_until >= ?) OR repeat = 'none' AND COALESCE(end_date, start_date) >= ?)`).bind(to, from, from).all()).results;
    const changes = (await env.DB.prepare('SELECT * FROM cal_changes WHERE date BETWEEN ? AND ?').bind(from, to).all()).results;
    const items = expand(events, changes, from, to);
    const g = await settings(env, ['google_data', 'google_category']);
    if (!g.google_data || !g.google_category) return items;
    let data; try { data = JSON.parse(g.google_data); } catch { return items; }
    return sortItems(items.concat(googleItems(data, Number(g.google_category), from, to)));
  }
  async function settings(env, keys) {
    const rows = (await env.DB.prepare(`SELECT key, value FROM cal_settings WHERE key IN (${keys.map(() => '?').join(',')})`).bind(...keys).all()).results;
    return Object.fromEntries(rows.map(r => [r.key, r.value]));
  }
  async function ownCategoryIds(env) {  // categories staff can file events under (not Google's)
    const g = (await settings(env, ['google_category'])).google_category;
    return (await categories(env)).map(x => x.id).filter(id => String(id) !== g);
  }
  const putSetting = (env, key, value) => env.DB.prepare('INSERT INTO cal_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, String(value));
  async function googleStatus(env) {
    const s = await settings(env, ['google_synced_at', 'google_error', 'google_count', 'google_category', 'google_checked_at']);
    return {connected: googleUrls(env).length > 0, syncedAt: s.google_synced_at || null, checkedAt: s.google_checked_at || null,
      error: s.google_error || '', count: Number(s.google_count || 0), categoryId: s.google_category ? Number(s.google_category) : null};
  }
  // Reads the Google calendar(s). Unchanged since last time (same file, same day): nothing else to do. Never throws.
  async function googleSync(env) {
    const urls = googleUrls(env);
    if (!urls.length) return googleStatus(env);
    const t = now();
    try {
      const bodies = [];
      for (const u of urls) {
        let r;
        try { r = await fetch(u, {headers: {accept: 'text/calendar'}, redirect: 'follow', signal: AbortSignal.timeout(20000)}); }
        catch { throw new Error('Couldn’t reach Google Calendar.'); }
        if (!r.ok) throw new Error(r.status === 404 || r.status === 403 || r.status === 401 ? `Google said the address isn’t valid (${r.status}). It may have been reset: copy the new secret address.` : `Google Calendar answered ${r.status}.`);
        const text = await r.text();
        if (!text.slice(0, 4000).includes('BEGIN:VCALENDAR')) throw new Error('That address didn’t return a calendar. Use the “Secret address in iCal format”.');
        bodies.push(text);
      }
      const today = nairobiToday();
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(today + '\n' + bodies.join('\n').replace(/^DTSTAMP:.*$/gm, ''))));
      const hash = [...digest].map(b => b.toString(16).padStart(2, '0')).join('');
      const old = await settings(env, ['google_hash']);
      if (old.google_hash === hash) {
        await env.DB.batch([putSetting(env, 'google_checked_at', t), putSetting(env, 'google_error', '')]);
        return googleStatus(env);
      }
      const from = addDays(today, -GOOGLE_BACK), to = addDays(today, GOOGLE_AHEAD);
      let occ = [];
      for (const b of bodies) occ = occ.concat(expandIcs(parseIcs(b), from, to, GOOGLE_MAX));
      occ = occ.slice(0, GOOGLE_MAX);
      let packed = JSON.stringify(packGoogle(occ));
      if (packed.length > 1800000) packed = JSON.stringify(packGoogle(occ.map(x => ({...x, notes: ''}))));  // D1 values stop at 2 MB
      if (packed.length > 1800000) throw new Error('The Google calendar is too big to copy.');
      await env.DB.batch([putSetting(env, 'google_data', packed), putSetting(env, 'google_hash', hash), putSetting(env, 'google_count', occ.length),
        putSetting(env, 'google_synced_at', t), putSetting(env, 'google_checked_at', t), putSetting(env, 'google_error', '')]);
    } catch (e) {
      console.error('Google Calendar sync', e?.message || e);
      try { await env.DB.batch([putSetting(env, 'google_error', String(e?.message || 'Sync failed.').slice(0, 300)), putSetting(env, 'google_checked_at', t)]); } catch {}
    }
    return googleStatus(env);
  }
  async function crewIn(env, from, to) {
    try {
      const rows = (await env.DB.prepare('SELECT date, lead, supports, event_name AS eventName, work_type AS workType, status, notes, approved_by AS approvedBy FROM work_dates WHERE date BETWEEN ? AND ? ORDER BY date').bind(from, to).all()).results;
      return rows.map(r => ({...r, supports: parseCrew(r.supports)}));
    } catch { return []; }  // no Tracker table (tests): nothing to show
  }
  // Calendar events + Tracker crew dates for [from, to], joined (see mergeTracker).
  async function combined(env, from, to) {
    const items = await eventsIn(env, from, to), crew = await crewIn(env, from, to);
    if (!crew.length) return {items, crew, tracker: []};
    const known = (await env.DB.prepare('SELECT title, category_id AS categoryId FROM cal_events').all()).results;
    return mergeTracker(items, crew, known);
  }
  async function feedToken(env, renew = false) {
    const row = await env.DB.prepare("SELECT value FROM cal_settings WHERE key = 'feed_token'").first();
    if (row && !renew) return row.value;
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
    await env.DB.prepare("INSERT INTO cal_settings (key, value) VALUES ('feed_token', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(token).run();
    return token;
  }
  const feedUrl = (env, token) => `${(env.SITE_ORIGIN || 'https://zahabu.co.ke').replace(/\/$/, '')}/api/calendar/${token}.ics`;
  async function readJson(request) {
    if (!request.headers.get('content-type')?.includes('application/json')) return null;
    try { return JSON.parse(await request.text()); } catch { return null; }
  }

  // zahabu.co.ke/api/calendar/<key>.ics: anyone with the link can read it, so the link is the password.
  async function publicRoute(request, env, url) {
    const m = url.pathname.match(/^\/api\/calendar\/([0-9a-f]{64})\.ics$/);
    if (!m) return null;
    if (!['GET', 'HEAD'].includes(request.method)) return new Response('Method not allowed', {status: 405});
    const row = await env.DB.prepare("SELECT value FROM cal_settings WHERE key = 'feed_token'").first();
    if (!row || row.value !== m[1]) return new Response('Not found', {status: 404});
    const today = nairobiToday();
    const from = addDays(today, -60), to = addDays(today, 365);
    const {items, crew} = await combined(env, from, to);
    const body = buildIcs(items, crew, await categories(env));
    return new Response(request.method === 'HEAD' ? null : body, {headers: {
      'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'private, max-age=900',
      'Content-Disposition': 'inline; filename="zahabu-staff.ics"', 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff'}});
  }

  async function adminRoute(request, env, url, email) {
    const p = url.pathname;
    if (!p.startsWith('/admin/api/calendar')) return null;
    const write = request.method !== 'GET';
    if (write && !sameOrigin(request, url)) return json({error: 'Request blocked.'}, 403);

    if (p === '/admin/api/calendar' && request.method === 'GET') {
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      if (!realDate(from) || !realDate(to) || to < from || daysBetween(from, to) > MAX_RANGE_DAYS) return json({error: 'Choose a period of up to a year.'}, 400);
      return json({email, today: nairobiToday(), categories: await categories(env), google: await googleStatus(env), ...await combined(env, from, to)});  // items, crew (unjoined), tracker (all)
    }

    // ---- Google Calendar ----
    if (p === '/admin/api/calendar/google/sync' && request.method === 'POST') {
      if (!googleUrls(env).length) return json({error: 'Google Calendar isn’t connected yet.', google: await googleStatus(env)}, 400);
      return json({ok: true, google: await googleSync(env)});
    }

    // ---- categories ----
    if (p === '/admin/api/calendar/categories' && request.method === 'POST') {
      const b = await readJson(request) || {};
      const name = str(b.name, 40);
      if (!name || !COLOR.test(b.color || '')) return json({error: 'A category needs a name and a colour.'}, 400);
      const all = await categories(env);
      if (all.some(c => c.name.toLowerCase() === name.toLowerCase())) return json({error: 'There’s already a category with that name.'}, 409);
      if (all.length >= 30) return json({error: '30 categories at most.'}, 400);
      await env.DB.prepare('INSERT INTO cal_categories (name, color, sort) VALUES (?, ?, ?)').bind(name, b.color.toLowerCase(), Math.max(0, ...all.map(c => c.sort)) + 1).run();
      return json({ok: true, categories: await categories(env)});
    }
    const catMatch = p.match(/^\/admin\/api\/calendar\/categories\/(\d+)$/);
    if (catMatch) {
      const id = Number(catMatch[1]);
      const all = await categories(env);
      if (!all.some(c => c.id === id)) return json({error: 'That category no longer exists.'}, 404);
      if (request.method === 'PUT') {
        const b = await readJson(request) || {};
        const name = str(b.name, 40);
        if (!name || !COLOR.test(b.color || '')) return json({error: 'A category needs a name and a colour.'}, 400);
        if (all.some(c => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) return json({error: 'There’s already a category with that name.'}, 409);
        const sort = Number.isInteger(b.sort) ? b.sort : all.find(c => c.id === id).sort;
        await env.DB.prepare('UPDATE cal_categories SET name = ?, color = ?, sort = ? WHERE id = ?').bind(name, b.color.toLowerCase(), sort, id).run();
        return json({ok: true, categories: await categories(env)});
      }
      if (request.method === 'DELETE') {
        if (String(id) === (await settings(env, ['google_category'])).google_category) return json({error: 'Google Calendar dates use this category. You can rename it, recolour it or hide it, but not delete it.'}, 409);
        const used = (await env.DB.prepare('SELECT COUNT(*) AS n FROM cal_events WHERE category_id = ?').bind(id).first()).n;
        if (used) return json({error: `${used} event${used === 1 ? ' uses' : 's use'} this category. Move ${used === 1 ? 'it' : 'them'} to another category first.`}, 409);
        await env.DB.prepare('DELETE FROM cal_categories WHERE id = ?').bind(id).run();
        return json({ok: true, categories: await categories(env)});
      }
      return json({error: 'Method not allowed.'}, 405);
    }

    // ---- events ----
    if (p === '/admin/api/calendar/events' && request.method === 'POST') {
      const c = cleanEvent(await readJson(request), await ownCategoryIds(env));
      if (c.error) return json({error: c.error}, 400);
      const v = c.value, id = crypto.randomUUID(), t = now();
      await env.DB.prepare(`INSERT INTO cal_events (id, title, category_id, start_date, end_date, all_day, start_time, end_time, place, notes, crew, repeat, repeat_until, created_at, created_by, updated_at, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, v.title, v.categoryId, v.startDate, v.endDate, v.allDay ? 1 : 0, v.startTime, v.endTime, v.place, v.notes, JSON.stringify(v.crew), v.repeat, v.repeatUntil, t, email, t, email).run();
      return json({ok: true, id});
    }
    const evMatch = p.match(/^\/admin\/api\/calendar\/events\/([A-Za-z0-9-]{1,64})$/);
    if (evMatch) {
      const id = evMatch[1];
      const ev = await env.DB.prepare('SELECT * FROM cal_events WHERE id = ?').bind(id).first();
      if (!ev) return json({error: 'That event no longer exists.'}, 404);
      if (request.method === 'GET') {
        const changes = (await env.DB.prepare('SELECT date, skipped FROM cal_changes WHERE event_id = ? ORDER BY date').bind(id).all()).results;
        return json({event: {id: ev.id, title: ev.title, categoryId: ev.category_id, startDate: ev.start_date, endDate: ev.end_date, allDay: Boolean(ev.all_day),
          startTime: ev.start_time, endTime: ev.end_time, place: ev.place, notes: ev.notes, crew: parseCrew(ev.crew), repeat: ev.repeat, repeatUntil: ev.repeat_until,
          createdBy: ev.created_by, updatedAt: ev.updated_at, updatedBy: ev.updated_by,
          skipped: changes.filter(c => c.skipped).map(c => c.date), changed: changes.filter(c => !c.skipped).map(c => c.date)}});
      }
      if (request.method === 'PUT') {
        const c = cleanEvent(await readJson(request), await ownCategoryIds(env));
        if (c.error) return json({error: c.error}, 400);
        const v = c.value;
        await env.DB.prepare(`UPDATE cal_events SET title = ?, category_id = ?, start_date = ?, end_date = ?, all_day = ?, start_time = ?, end_time = ?, place = ?, notes = ?, crew = ?, repeat = ?, repeat_until = ?, updated_at = ?, updated_by = ? WHERE id = ?`)
          .bind(v.title, v.categoryId, v.startDate, v.endDate, v.allDay ? 1 : 0, v.startTime, v.endTime, v.place, v.notes, JSON.stringify(v.crew), v.repeat, v.repeatUntil, now(), email, id).run();
        return json({ok: true});
      }
      if (request.method === 'DELETE') {
        await env.DB.batch([env.DB.prepare('DELETE FROM cal_changes WHERE event_id = ?').bind(id), env.DB.prepare('DELETE FROM cal_events WHERE id = ?').bind(id)]);
        return json({ok: true});
      }
      return json({error: 'Method not allowed.'}, 405);
    }
    // "This date only": PUT changes (or {skipped:true}); DELETE undoes them (back to the series).
    const dateMatch = p.match(/^\/admin\/api\/calendar\/events\/([A-Za-z0-9-]{1,64})\/dates\/(\d{4}-\d{2}-\d{2})$/);
    if (dateMatch) {
      const [, id, date] = dateMatch;
      const ev = await env.DB.prepare('SELECT * FROM cal_events WHERE id = ?').bind(id).first();
      if (!ev) return json({error: 'That event no longer exists.'}, 404);
      if (!realDate(date) || !seriesDates(ev, date, date).includes(date)) return json({error: 'The event doesn’t happen on that date.'}, 400);
      if (request.method === 'DELETE') {
        await env.DB.prepare('DELETE FROM cal_changes WHERE event_id = ? AND date = ?').bind(id, date).run();
        return json({ok: true});
      }
      if (request.method === 'PUT') {
        const c = cleanChange(await readJson(request) || {});
        if (c.error) return json({error: c.error}, 400);
        const v = c.value;
        await env.DB.prepare(`INSERT INTO cal_changes (event_id, date, skipped, title, all_day, start_time, end_time, place, notes, crew, updated_at, updated_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id, date) DO UPDATE SET skipped = excluded.skipped, title = excluded.title, all_day = excluded.all_day,
          start_time = excluded.start_time, end_time = excluded.end_time, place = excluded.place, notes = excluded.notes, crew = excluded.crew, updated_at = excluded.updated_at, updated_by = excluded.updated_by`)
          .bind(id, date, v.skipped, v.title ?? null, v.all_day ?? null, v.start_time ?? null, v.end_time ?? null, v.place ?? null, v.notes ?? null, v.crew ?? null, now(), email).run();
        return json({ok: true});
      }
      return json({error: 'Method not allowed.'}, 405);
    }

    // ---- phone feed ----
    if (p === '/admin/api/calendar/feed' && request.method === 'GET') return json({url: feedUrl(env, await feedToken(env))});
    if (p === '/admin/api/calendar/feed/renew' && request.method === 'POST') return json({url: feedUrl(env, await feedToken(env, true))});

    return json({error: 'Not found.'}, 404);
  }

  return {publicRoute, adminRoute, googleSync};
}
