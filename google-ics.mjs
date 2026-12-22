// Reads a calendar in iCalendar (.ics) form, e.g. a Google Calendar's "Secret address in iCal format", and turns it
// into dated occurrences in Nairobi time for the staff calendar (calendar.mjs). Handles: time zones (TZID, UTC "Z",
// floating), all-day and multi-day events, DURATION, repeating events (RRULE: DAILY/WEEKLY/MONTHLY/YEARLY with
// INTERVAL, COUNT, UNTIL, BYDAY incl. "1FR"/"-1SU", BYMONTHDAY, BYMONTH, BYSETPOS), EXDATE, RDATE, one-off changes
// (RECURRENCE-ID) and cancelled events. No dependencies.

const pad = n => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const DAY = 86400000;
const WD = {SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6};

// ---------- reading the text ----------
export function unfold(text) { return String(text).replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '').split('\n'); }
const WANTED = new Set(['BEGIN', 'END', 'UID', 'SUMMARY', 'LOCATION', 'DESCRIPTION', 'STATUS', 'RRULE', 'DTSTART', 'DTEND', 'DURATION', 'RECURRENCE-ID', 'EXDATE', 'RDATE', 'X-WR-TIMEZONE']);
function parseLine(line) {
  // NAME;PARAM=a;PARAM="b:c":value  (the value starts at the first ':' outside quotes). Unwanted names: null.
  let i = line.indexOf(':');
  if (i < 0) return null;
  const semi = line.indexOf(';');
  const name = (semi >= 0 && semi < i ? line.slice(0, semi) : line.slice(0, i)).toUpperCase();
  if (!WANTED.has(name)) return null;
  if (semi < 0 || semi > i) return {name, params: {}, value: line.slice(i + 1)};
  const q0 = line.indexOf('"');
  if (q0 >= 0 && q0 < i) { let q = false; for (i = semi; i < line.length; i++) { const c = line[i]; if (c === '"') q = !q; else if (c === ':' && !q) break; } }
  const params = {};
  for (const b of line.slice(semi + 1, i).split(';')) { const k = b.indexOf('='); if (k > 0) params[b.slice(0, k).toUpperCase()] = b.slice(k + 1).replace(/^"|"$/g, ''); }
  return {name, params, value: line.slice(i + 1)};
}
export const unescapeText = s => String(s).replace(/\\([\\;,nN])/g, (m, c) => (c === 'n' || c === 'N') ? '\n' : c);
// Google descriptions can hold a little HTML.
export function plainText(s) {
  return unescapeText(s).replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim();
}

// ---------- time zones ----------
const fmts = new Map(), fixed = new Map();
function rawOffset(f, utc) {
  const p = {}; for (const x of f.formatToParts(new Date(utc))) p[x.type] = +x.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(utc / 1000) * 1000;
}
function offsetMs(tz, utc) {  // tz's offset from UTC at that moment
  if (tz === 'UTC' || tz === 'Etc/UTC' || tz === 'GMT') return 0;
  if (fixed.has(tz)) return fixed.get(tz);
  let f = fmts.get(tz);
  if (f === undefined) {
    try { f = new Intl.DateTimeFormat('en-US', {timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric'}); }
    catch { f = null; }
    fmts.set(tz, f);
    // Zones with the same offset all year (Nairobi and most of Africa) are worked out once.
    if (f) { const a = rawOffset(f, Date.UTC(2026, 0, 15)), b = rawOffset(f, Date.UTC(2026, 6, 15)), c = rawOffset(f, utc); if (a === b && b === c) fixed.set(tz, a); }
    else fixed.set(tz, 3 * 3600000);  // unknown zone name (e.g. a Windows one): assume Nairobi
    if (fixed.has(tz)) return fixed.get(tz);
  }
  return rawOffset(f, utc);
}
// wall-clock time in tz → UTC ms
export function wallToUtc(y, m, d, hh, mm, ss, tz) {
  const guess = Date.UTC(y, m - 1, d, hh, mm, ss);
  if (!tz) return guess - 3 * 3600000;  // floating time: read as Nairobi
  let utc = guess - offsetMs(tz, guess);
  const again = guess - offsetMs(tz, utc);
  if (again !== utc) utc = again;
  return utc;
}
const nbo = utc => { const d = new Date(utc + 3 * 3600000); return {date: ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()), time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`}; };

// A DTSTART/DTEND/EXDATE/RECURRENCE-ID value → {allDay, y, m, d, hh, mm, ss, tz, utc}
function parseWhen(value, params, fallbackTz) {
  const v = String(value).trim();
  const md = v.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (md || params.VALUE === 'DATE') {
    const [, y, m, d] = (md || v.match(/^(\d{4})(\d{2})(\d{2})/)).map(Number);
    return {allDay: true, y, m, d, hh: 0, mm: 0, ss: 0, tz: null, utc: Date.UTC(y, m - 1, d)};
  }
  const mt = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!mt) return null;
  const [y, m, d, hh, mm, ss] = mt.slice(1, 7).map(x => +(x || 0));
  const tz = mt[7] ? 'UTC' : (params.TZID || fallbackTz || null);
  return {allDay: false, y, m, d, hh, mm, ss, tz, utc: mt[7] ? Date.UTC(y, m - 1, d, hh, mm, ss) : wallToUtc(y, m, d, hh, mm, ss, tz)};
}
function durationMs(v) {
  const m = String(v).match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  const ms = ((+m[2] || 0) * 7 + (+m[3] || 0)) * DAY + (+m[4] || 0) * 3600000 + (+m[5] || 0) * 60000 + (+m[6] || 0) * 1000;
  return m[1] === '-' ? -ms : ms;
}

// ---------- events ----------
export function parseIcs(text) {
  const events = [];
  let ev = null, calTz = null, depth = 0;
  for (const line of unfold(text)) {
    if (!line) continue;
    const pl = parseLine(line);
    if (!pl) continue;
    const {name, params, value} = pl;
    if (name === 'BEGIN') { if (value.toUpperCase() === 'VEVENT' && !ev) { ev = {exdate: [], rdate: []}; depth = 0; } else if (ev) depth++; continue; }
    if (name === 'END') { if (ev && depth > 0) { depth--; continue; } if (ev && value.toUpperCase() === 'VEVENT') { events.push(ev); ev = null; } continue; }
    if (!ev) { if (name === 'X-WR-TIMEZONE') calTz = value.trim(); continue; }
    if (depth > 0) continue;  // inside a VALARM
    switch (name) {
      case 'UID': ev.uid = value.trim(); break;
      case 'SUMMARY': ev.titleRaw = value; break;
      case 'LOCATION': ev.placeRaw = value; break;
      case 'DESCRIPTION': ev.notesRaw = value; break;
      case 'STATUS': ev.status = value.trim().toUpperCase(); break;
      case 'RRULE': ev.rrule = value.trim(); break;
      case 'DTSTART': ev.startRaw = [value, params]; break;
      case 'DTEND': ev.endRaw = [value, params]; break;
      case 'DURATION': ev.duration = durationMs(value); break;
      case 'RECURRENCE-ID': ev.recurRaw = [value, params]; break;
      case 'EXDATE': for (const x of value.split(',')) ev.exdate.push([x, params]); break;
      case 'RDATE': if (params.VALUE !== 'PERIOD') for (const x of value.split(',')) ev.rdate.push([x, params]); break;
    }
  }
  for (const e of events) {
    e.start = e.startRaw ? parseWhen(e.startRaw[0], e.startRaw[1], calTz) : null;
    e.end = e.endRaw ? parseWhen(e.endRaw[0], e.endRaw[1], calTz) : null;
    e.recur = e.recurRaw ? parseWhen(e.recurRaw[0], e.recurRaw[1], calTz) : null;
    e.exdate = e.exdate.map(([v, p]) => parseWhen(v, p, calTz)).filter(Boolean);
    e.rdate = e.rdate.map(([v, p]) => parseWhen(v, p, calTz)).filter(Boolean);
    e.length = !e.start ? 0 : e.end ? e.end.utc - e.start.utc : e.duration ?? (e.start.allDay ? DAY : 0);
    delete e.startRaw; delete e.endRaw; delete e.recurRaw;
  }
  return events.filter(e => e.start && e.uid);
}

// ---------- repeating ----------
function parseRule(s) {
  const r = {};
  for (const part of String(s).split(';')) { const [k, v] = part.split('='); if (k && v !== undefined) r[k.toUpperCase()] = v; }
  return r;
}
const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dow = (y, m, d) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
function nthWeekdays(y, m, wd, n) {  // all (n = 0) or the nth (±) given weekday in a month
  const all = [];
  for (let d = 1; d <= daysIn(y, m); d++) if (dow(y, m, d) === wd) all.push(d);
  if (!n) return all;
  const k = n > 0 ? all[n - 1] : all[all.length + n];
  return k ? [k] : [];
}
// Dates (as [y, m, d] in the event's own calendar) of a repeating event, in order, until `stopUtc`.
function* ruleDates(e, rule, stopUtc, fromUtc = -Infinity) {
  const s = e.start, freq = rule.FREQ, interval = Math.max(1, +rule.INTERVAL || 1);
  const byday = rule.BYDAY ? rule.BYDAY.split(',').map(x => { const m = x.match(/^([+-]?\d+)?([A-Z]{2})$/); return m ? {n: +(m[1] || 0), wd: WD[m[2]]} : null; }).filter(Boolean) : null;
  const bymd = rule.BYMONTHDAY ? rule.BYMONTHDAY.split(',').map(Number) : null;
  const bymonth = rule.BYMONTH ? rule.BYMONTH.split(',').map(Number) : null;
  const setpos = rule.BYSETPOS ? rule.BYSETPOS.split(',').map(Number) : null;
  const startDay = Date.UTC(s.y, s.m - 1, s.d), stopDay = stopUtc + 2 * DAY;
  const pick = list => {
    list = [...new Set(list)].sort((a, b) => a - b);
    if (!setpos) return list;
    return setpos.map(p => p > 0 ? list[p - 1] : list[list.length + p]).filter(x => x !== undefined).sort((a, b) => a - b);
  };
  let i0 = 0;
  if (!rule.COUNT && fromUtc > startDay + 40 * DAY) {
    const span = freq === 'DAILY' ? DAY : freq === 'WEEKLY' ? 7 * DAY : freq === 'MONTHLY' ? 28 * DAY : 365 * DAY;
    i0 = Math.max(0, Math.floor((fromUtc - startDay) / (span * interval)) - 2);
    if (freq === 'MONTHLY') i0 = Math.max(0, Math.floor(((new Date(fromUtc).getUTCFullYear() - s.y) * 12 + new Date(fromUtc).getUTCMonth() - (s.m - 1)) / interval) - 1);
    if (freq === 'YEARLY') i0 = Math.max(0, Math.floor((new Date(fromUtc).getUTCFullYear() - s.y) / interval) - 1);
  }
  for (let i = i0; i < i0 + 20000; i++) {
    let days = [];  // UTC-midnight ms of each candidate date in this period
    if (freq === 'DAILY') {
      const t = startDay + i * interval * DAY;
      const d = new Date(t);
      if ((!bymonth || bymonth.includes(d.getUTCMonth() + 1)) && (!byday || byday.some(b => b.wd === d.getUTCDay())) && (!bymd || bymd.includes(d.getUTCDate()))) days = [t];
      if (t > stopDay) return;
    } else if (freq === 'WEEKLY') {
      const wkst = WD[rule.WKST] ?? 1;
      const weekStart = startDay - ((new Date(startDay).getUTCDay() - wkst + 7) % 7) * DAY + i * interval * 7 * DAY;
      if (weekStart > stopDay) return;
      const wds = byday ? byday.map(b => b.wd) : [new Date(startDay).getUTCDay()];
      days = pick(wds.map(wd => weekStart + ((wd - wkst + 7) % 7) * DAY)).filter(t => !bymonth || bymonth.includes(new Date(t).getUTCMonth() + 1));
    } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
      const months = [];
      if (freq === 'MONTHLY') { const k = (s.m - 1) + i * interval; months.push([s.y + Math.floor(k / 12), k % 12 + 1]); }
      else { const y = s.y + i * interval; for (const m of (bymonth || [s.m])) months.push([y, m]); }
      if (Date.UTC(months[0][0], months[0][1] - 1, 1) > stopDay) return;
      for (const [y, m] of months) {
        if (freq === 'MONTHLY' && bymonth && !bymonth.includes(m)) continue;
        let ds = [];
        if (byday) for (const b of byday) ds.push(...nthWeekdays(y, m, b.wd, b.n));
        if (bymd) { const md = bymd.map(x => x > 0 ? x : daysIn(y, m) + x + 1).filter(x => x >= 1 && x <= daysIn(y, m)); ds = byday ? ds.filter(x => md.includes(x)) : md; }
        if (!byday && !bymd) ds = s.d <= daysIn(y, m) ? [s.d] : [];
        days.push(...pick(ds).map(x => Date.UTC(y, m - 1, x)));
      }
    } else return;  // HOURLY etc.: not used for venue calendars
    for (const t of days) if (t >= startDay) { const d = new Date(t); yield [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }
  }
}

// Every occurrence overlapping [from, to] (Nairobi dates), as calendar items.
export function expandIcs(events, from, to, max = 5000) {
  const fromUtc = Date.parse(from + 'T00:00:00Z') - 3 * 3600000, toUtc = Date.parse(to + 'T23:59:59Z') - 3 * 3600000;
  const overrides = new Map();  // uid → Map(original start utc → override event)
  for (const e of events) if (e.recur) { if (!overrides.has(e.uid)) overrides.set(e.uid, new Map()); overrides.get(e.uid).set(e.recur.allDay ? e.recur.utc : e.recur.utc, e); }
  const out = [];
  const add = (e, startUtc, allDayDate) => {
    if (e.status === 'CANCELLED') return;
    let item;
    if (e.start.allDay) {
      const first = allDayDate, days = Math.max(1, Math.round(e.length / DAY));
      const last = new Date(Date.parse(first + 'T00:00:00Z') + (days - 1) * DAY).toISOString().slice(0, 10);
      if (last < from || first > to) return;
      item = {date: first, endDate: last !== first ? last : null, allDay: true, startTime: null, endTime: null};
    } else {
      const endUtc = startUtc + Math.max(0, e.length);
      if (endUtc < fromUtc || startUtc > toUtc) return;
      const a = nbo(startUtc), b = nbo(endUtc);
      const hours = (endUtc - startUtc) / 3600000;
      item = {date: a.date, endDate: hours > 24 && b.date !== a.date ? b.date : null, allDay: false, startTime: a.time, endTime: endUtc > startUtc ? b.time : null};
    }
    if (e.title === undefined) { e.title = e.titleRaw ? unescapeText(e.titleRaw).trim().slice(0, 200) : ''; e.place = e.placeRaw ? unescapeText(e.placeRaw).trim().slice(0, 200) : ''; e.notes = e.notesRaw ? plainText(e.notesRaw).slice(0, 1000) : ''; }
    out.push({uid: e.uid, ...item, title: e.title || '(no title)', place: e.place, notes: e.notes});
  };
  for (const e of events) {
    if (out.length >= max) break;
    if (e.recur) {  // a changed single occurrence: shown as itself
      if (e.start.allDay) add(e, e.start.utc, ymd(e.start.y, e.start.m, e.start.d)); else add(e, e.start.utc);
      continue;
    }
    const changed = overrides.get(e.uid);
    const ex = new Set(e.exdate.map(x => x.allDay ? `d${ymd(x.y, x.m, x.d)}` : `t${x.utc}`));
    const one = (y, m, d) => {
      const date = ymd(y, m, d);
      const utc = e.start.allDay ? Date.UTC(y, m - 1, d) : wallToUtc(y, m, d, e.start.hh, e.start.mm, e.start.ss, e.start.tz === 'UTC' ? 'UTC' : e.start.tz);
      if (ex.has(e.start.allDay ? `d${date}` : `t${utc}`) || ex.has(`d${date}`)) return;
      if (changed && changed.has(utc)) return;  // the override is added on its own
      if (e.start.allDay) add(e, utc, date); else add(e, utc);
    };
    if (!e.rrule) { if (e.start.utc + Math.max(0, e.length) + DAY >= fromUtc && e.start.utc - DAY <= toUtc) one(e.start.y, e.start.m, e.start.d); }
    else {
      const rule = parseRule(e.rrule);
      const until = rule.UNTIL ? parseWhen(rule.UNTIL, {}, e.start.tz)?.utc : null;
      const count = rule.COUNT ? +rule.COUNT : null;
      let n = 0;
      for (const [y, m, d] of ruleDates(e, rule, Math.min(toUtc, until ?? Infinity), fromUtc - 40 * DAY)) {
        const utc = e.start.allDay ? Date.UTC(y, m - 1, d) : wallToUtc(y, m, d, e.start.hh, e.start.mm, e.start.ss, e.start.tz);
        if (utc < e.start.utc) continue;
        if (until !== null && utc > until + (e.start.allDay ? DAY - 1 : 0)) break;
        if (count !== null && ++n > count) break;
        if (utc > toUtc) break;
        one(y, m, d);
        if (out.length >= max) break;
      }
    }
    for (const r of e.rdate) one(r.y, r.m, r.d);
  }
  // one per uid + date (a repeat and an RDATE can coincide)
  const seen = new Set();
  return out.filter(it => { const k = `${it.uid}|${it.date}|${it.startTime}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || '').localeCompare(b.startTime || ''));
}
